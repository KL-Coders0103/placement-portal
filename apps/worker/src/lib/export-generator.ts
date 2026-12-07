import mongoose, { Types } from 'mongoose';
import { pino } from 'pino';
import { getEnv } from '../env.js';
import { uploadBuffer } from './storage.js';

const env = getEnv();
const logger = pino({ name: 'worker:export-gen', level: env.LOG_LEVEL });

/**
 * Field allowlist mirrored from the API. Duplicated here so the worker
 * doesn't need to import API code.
 */
const ALLOWLIST: Record<string, readonly string[]> = {
  placements: ['studentNumber', 'firstName', 'lastName', 'program', 'department', 'graduationYear', 'company', 'roleTitle', 'opportunityType', 'placedAt', 'verified'],
  funnel: ['stage', 'count'],
  applications: ['applicationId', 'studentNumber', 'firstName', 'lastName', 'opportunityTitle', 'company', 'currentStatus', 'submittedAt'],
  students: ['studentNumber', 'firstName', 'lastName', 'program', 'department', 'graduationYear', 'cgpa', 'activeBacklogs'],
};

const MAX_ROWS = 10_000;

function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return '';
  const s = String(value);
  // CSV injection defense: leading =, +, -, @ get prefixed with '
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function toCsv(rows: Record<string, unknown>[], fields: string[]): string {
  const header = fields.join(',');
  const body = rows
    .map((row) => fields.map((f) => csvEscape(row[f])).join(','))
    .join('\n');
  return `${header}\n${body}\n`;
}

/**
 * Generate the CSV for the given report, upload to S3, mark job completed.
 * Called by the export worker processor.
 */
export async function generateAndUploadExport(input: {
  exportJobId: string;
  institutionId: string;
  reportType: string;
  filters: Record<string, unknown>;
  fields: string[];
}): Promise<void> {
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(env.MONGODB_URI);
  }
  const db = mongoose.connection.db;
  if (!db) throw new Error('Mongo not connected');

  // Validate fields against allowlist
  const allowlist = ALLOWLIST[input.reportType] ?? [];
  const bad = input.fields.filter((f) => !allowlist.includes(f));
  if (bad.length > 0) {
    throw new Error(`Fields not allowed: ${bad.join(', ')}`);
  }

  // Mark running
  await db.collection('exportJobs').updateOne(
    { _id: new Types.ObjectId(input.exportJobId) },
    { $set: { status: 'running' } },
  );

  try {
    let rows: Record<string, unknown>[] = [];

    if (input.reportType === 'placements') {
      const match: Record<string, unknown> = {
        institutionId: new Types.ObjectId(input.institutionId),
      };
      if (input.filters.cohortId) match.cohortId = new Types.ObjectId(String(input.filters.cohortId));
      if (input.filters.programId) match.programId = new Types.ObjectId(String(input.filters.programId));
      if (input.filters.departmentId) match.departmentId = new Types.ObjectId(String(input.filters.departmentId));
      if (input.filters.graduationYear) match.graduationYear = input.filters.graduationYear;
      if (input.filters.companyId) match.companyId = new Types.ObjectId(String(input.filters.companyId));

      const outcomes = await db
        .collection('placementOutcomes')
        .find(match)
        .limit(MAX_ROWS)
        .toArray();

      const profileIds = outcomes.map((o) => o.studentProfileId).filter(Boolean);
      const profiles = await db
        .collection('studentProfiles')
        .find({ _id: { $in: profileIds } })
        .toArray();
      const profileMap = new Map(profiles.map((p) => [String(p._id), p]));

      rows = outcomes.map((o) => {
        const p = profileMap.get(String(o.studentProfileId));
        return {
          studentNumber: p?.studentNumber ?? '',
          firstName: p?.personal?.firstName ?? '',
          lastName: p?.personal?.lastName ?? '',
          program: String(o.programId ?? ''),
          department: String(o.departmentId ?? ''),
          graduationYear: o.graduationYear ?? '',
          company: String(o.companyId ?? ''),
          roleTitle: o.roleTitle ?? '',
          opportunityType: o.opportunityType ?? '',
          placedAt: o.placedAt?.toISOString?.() ?? '',
          verified: o.verified ? 'yes' : 'no',
        };
      });
    } else if (input.reportType === 'funnel') {
      const apps = await db
        .collection('applications')
        .aggregate([
          { $match: { institutionId: new Types.ObjectId(input.institutionId) } },
          { $group: { _id: '$currentStatus', count: { $sum: 1 } } },
        ])
        .toArray();
      rows = apps.map((r) => ({ stage: r._id, count: r.count }));
    } else if (input.reportType === 'applications') {
      const apps = await db
        .collection('applications')
        .find({ institutionId: new Types.ObjectId(input.institutionId) })
        .limit(MAX_ROWS)
        .toArray();
      rows = apps.map((a) => ({
        applicationId: String(a._id),
        studentNumber: a.profileSnapshot?.studentNumber ?? '',
        firstName: a.profileSnapshot?.personal?.firstName ?? '',
        lastName: a.profileSnapshot?.personal?.lastName ?? '',
        opportunityTitle: '',
        company: String(a.companyId ?? ''),
        currentStatus: a.currentStatus ?? '',
        submittedAt: a.submittedAt?.toISOString?.() ?? '',
      }));
    } else if (input.reportType === 'students') {
      const students = await db
        .collection('studentProfiles')
        .find({ institutionId: new Types.ObjectId(input.institutionId) })
        .limit(MAX_ROWS)
        .toArray();
      rows = students.map((s) => ({
        studentNumber: s.studentNumber ?? '',
        firstName: s.personal?.firstName ?? '',
        lastName: s.personal?.lastName ?? '',
        program: String(s.academic?.programId ?? ''),
        department: String(s.academic?.departmentId ?? ''),
        graduationYear: s.academic?.graduationYear ?? '',
        cgpa: s.academic?.cgpa?.value ?? '',
        activeBacklogs: s.academic?.backlogs?.active ?? 0,
      }));
    }

    const csv = toCsv(rows, input.fields);
    const objectKey = `exports/${input.institutionId}/${input.exportJobId}.csv`;
    const buffer = Buffer.from(csv, 'utf8');
    await uploadBuffer(objectKey, buffer, 'text/csv');

    await db.collection('exportJobs').updateOne(
      { _id: new Types.ObjectId(input.exportJobId) },
      {
        $set: {
          status: 'completed',
          objectKey,
          rowCount: rows.length,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      },
    );
    logger.info({ exportJobId: input.exportJobId, rows: rows.length }, 'export generated');
  } catch (err) {
    await db.collection('exportJobs').updateOne(
      { _id: new Types.ObjectId(input.exportJobId) },
      { $set: { status: 'failed', errorMessage: (err as Error).message } },
    );
    throw err;
  }
}