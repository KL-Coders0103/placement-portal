import { parse } from 'csv-parse/sync';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import {
  StudentImportModel,
  type StudentImportDocument,
  type ImportRow,
} from './import.model.js';
import { importRowSchema, CSV_REQUIRED_COLUMNS } from './import.schemas.js';
import { UserModel, normalizeEmail } from '../users/user.model.js';
import { MembershipModel } from '../memberships/membership.model.js';
import { StudentProfileModel } from './student-profile.model.js';
import { ProgramModel } from '../academic/program.model.js';
import { DepartmentModel } from '../academic/department.model.js';
import { hashPassword } from '../../lib/password.js';

const MAX_ROWS = 1000;
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Sanitize a cell value to prevent CSV injection on later export.
 * Strips leading =, +, -, @ which spreadsheet apps treat as formula starters.
 * The data itself is preserved; only used if we ever export this data back.
 */
function sanitizeCell(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const first = trimmed[0];
  if (first === '=' || first === '+' || first === '-' || first === '@') {
    return `'${trimmed}`; // Prepend apostrophe — spreadsheets treat as text
  }
  return trimmed;
}

/**
 * Parse and validate a CSV upload.
 * Creates a StudentImport record with status='pending' and per-row outcomes.
 * Nothing is persisted to users/memberships/profiles at this stage.
 */
export async function stageImport(
  institutionId: string,
  uploadedBy: string,
  fileName: string,
  csvContent: string,
): Promise<StudentImportDocument> {
  if (Buffer.byteLength(csvContent, 'utf8') > MAX_FILE_BYTES) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `File exceeds ${MAX_FILE_BYTES / 1024 / 1024} MB limit.`,
      HttpStatus.BAD_REQUEST,
    );
  }

  // Parse CSV
  let records: Array<Record<string, string>>;
  try {
    records = parse(csvContent, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
    }) as Array<Record<string, string>>;
  } catch (err) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `Could not parse CSV: ${(err as Error).message}`,
      HttpStatus.BAD_REQUEST,
    );
  }

  if (records.length === 0) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'CSV has no data rows.', HttpStatus.BAD_REQUEST);
  }
  if (records.length > MAX_ROWS) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `CSV exceeds ${MAX_ROWS} row limit (got ${records.length}).`,
      HttpStatus.BAD_REQUEST,
    );
  }

  // Check required columns
  const headers = Object.keys(records[0] ?? {});
  const missingColumns = CSV_REQUIRED_COLUMNS.filter((c) => !headers.includes(c));
  if (missingColumns.length > 0) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `Missing required columns: ${missingColumns.join(', ')}`,
      HttpStatus.BAD_REQUEST,
    );
  }

  // Preload reference data (once)
  const [programs, departments, existingUsers] = await Promise.all([
    ProgramModel.find({ institutionId: new Types.ObjectId(institutionId) }).lean().exec(),
    DepartmentModel.find({ institutionId: new Types.ObjectId(institutionId) }).lean().exec(),
    UserModel.find({
      normalizedEmail: { $in: records.map((r) => normalizeEmail(r.email ?? '')) },
    })
      .lean()
      .exec(),
  ]);
  const programByCode = new Map(programs.map((p) => [p.code, p]));
  const departmentByCode = new Map(departments.map((d) => [d.code, d]));
  const existingEmails = new Set(existingUsers.map((u) => u.normalizedEmail));

  // Validate each row
  const rows: ImportRow[] = [];
  let validCount = 0;
  let invalidCount = 0;

  for (let i = 0; i < records.length; i += 1) {
    const raw = records[i]!;
    const rowNumber = i + 2; // +1 for header, +1 for 1-indexed
    const errors: string[] = [];
    const data: Record<string, string> = {};

    // Sanitize all cells
    for (const key of Object.keys(raw)) {
      data[key] = sanitizeCell(String(raw[key] ?? ''));
    }

    // Schema validation
    const parsed = importRowSchema.safeParse({
      email: data.email,
      firstName: data.firstName,
      lastName: data.lastName,
      studentNumber: data.studentNumber,
      programCode: data.programCode?.toUpperCase(),
      departmentCode: data.departmentCode?.toUpperCase(),
      graduationYear: data.graduationYear,
      cgpaValue: data.cgpaValue,
      cgpaScale: data.cgpaScale,
      activeBacklogs: data.activeBacklogs,
      historicalBacklogs: data.historicalBacklogs,
    });

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push(`${issue.path.join('.')}: ${issue.message}`);
      }
    } else {
      // Cross-reference checks
      const row = parsed.data;
      const normalizedEmail = normalizeEmail(row.email);

      if (existingEmails.has(normalizedEmail)) {
        errors.push('email: Already exists');
      }
      if (!programByCode.has(row.programCode)) {
        errors.push(`programCode: '${row.programCode}' not found in institution`);
      }
      if (!departmentByCode.has(row.departmentCode)) {
        errors.push(`departmentCode: '${row.departmentCode}' not found in institution`);
      }

      // Check student number uniqueness within this import
      const studentNumberDup = rows.find(
        (r) => r.outcome === 'valid' && r.data.studentNumber === row.studentNumber,
      );
      if (studentNumberDup) {
        errors.push(`studentNumber: Duplicate in this file (row ${studentNumberDup.rowNumber})`);
      }
    }

    const row: ImportRow = {
      rowNumber,
      data,
      outcome: errors.length === 0 ? 'valid' : 'invalid',
      errors,
    };
    rows.push(row);
    if (errors.length === 0) validCount += 1;
    else invalidCount += 1;
  }

  return StudentImportModel.create({
    institutionId: new Types.ObjectId(institutionId),
    uploadedBy: new Types.ObjectId(uploadedBy),
    fileName,
    totalRows: records.length,
    validRows: validCount,
    invalidRows: invalidCount,
    rows,
    status: 'pending',
    committedAt: null,
  });
}

/**
 * Commit a staged import — creates users/memberships/profiles for valid rows only.
 * Safe to call multiple times (already-created rows are skipped).
 */
export async function commitImport(
  institutionId: string,
  importId: string,
): Promise<StudentImportDocument> {
  const doc = await StudentImportModel.findOne({
    _id: new Types.ObjectId(importId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (!doc) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Import not found.', HttpStatus.NOT_FOUND);
  }
  if (doc.status === 'committed') {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'Import already committed.',
      HttpStatus.BAD_REQUEST,
    );
  }
  if (doc.status === 'cancelled') {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'Import was cancelled.',
      HttpStatus.BAD_REQUEST,
    );
  }

  const [programs, departments] = await Promise.all([
    ProgramModel.find({ institutionId: doc.institutionId }).lean().exec(),
    DepartmentModel.find({ institutionId: doc.institutionId }).lean().exec(),
  ]);
  const programByCode = new Map(programs.map((p) => [p.code, p]));
  const departmentByCode = new Map(departments.map((d) => [d.code, d]));

  let created = 0;

  for (const row of doc.rows) {
    if (row.outcome !== 'valid') continue;

    const email = row.data.email;
    const programCode = row.data.programCode;
    const departmentCode = row.data.departmentCode;
    if (!email || !programCode || !departmentCode) {
      row.outcome = 'invalid';
      row.errors = ['Missing required fields'];
      continue;
    }

    const normalizedEmail = normalizeEmail(email);
    const existing = await UserModel.findOne({ normalizedEmail }).exec();
    if (existing) {
      row.outcome = 'skipped';
      row.errors = ['User already exists'];
      continue;
    }

    // Create user with a temporary password (email verification will set real password)
    const tempPassword = `Temp${Math.random().toString(36).slice(2, 10)}!Aa1`;
    const passwordHash = await hashPassword(tempPassword);

    const user = await UserModel.create({
      email: row.data.email,
      normalizedEmail,
      passwordHash,
      displayName: `${row.data.firstName} ${row.data.lastName}`,
      emailVerifiedAt: null,
      accountStatus: 'active',
      lastLoginAt: null,
    });

    const membership = await MembershipModel.create({
      userId: user._id,
      scope: 'institution',
      institutionId: doc.institutionId,
      companyId: null,
      role: 'student',
      status: 'active',
    });

    const program = programByCode.get(programCode.toUpperCase());
    const department = departmentByCode.get(departmentCode.toUpperCase());
    if (!program || !department) {
      // Should not happen — validated at staging
      row.outcome = 'invalid';
      row.errors = ['Program or department no longer exists'];
      continue;
    }

    await StudentProfileModel.create({
      userId: user._id,
      institutionId: doc.institutionId,
      membershipId: membership._id,
      studentNumber: row.data.studentNumber,
      personal: {
        firstName: row.data.firstName,
        lastName: row.data.lastName,
        phone: null,
        dateOfBirth: null,
        address: null,
      },
      academic: {
        programId: program._id,
        departmentId: department._id,
        cohortId: null,
        graduationYear: Number(row.data.graduationYear),
        cgpa: {
          value: Number(row.data.cgpaValue),
          scale: row.data.cgpaScale as '10' | '4' | '100',
        },
        backlogs: {
          active: Number(row.data.activeBacklogs),
          historical: Number(row.data.historicalBacklogs),
        },
      },
      skills: [],
      projects: [],
      experiences: [],
      certifications: [],
      preferences: { opportunityTypes: [], preferredLocations: [], workModes: [] },
      profileVersion: 1,
      recruiterVisibleFieldsVersion: 1,
      status: 'active',
    });

    row.outcome = 'created';
    created += 1;
  }

  doc.status = 'committed';
  doc.committedAt = new Date();
  doc.validRows = created;
  doc.invalidRows = doc.rows.filter((r) => r.outcome === 'invalid').length;
  await doc.save();

  return doc;
}

export async function getImport(institutionId: string, importId: string) {
  const doc = await StudentImportModel.findOne({
    _id: new Types.ObjectId(importId),
    institutionId: new Types.ObjectId(institutionId),
  })
    .lean()
    .exec();
  if (!doc) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Import not found.', HttpStatus.NOT_FOUND);
  }
  return doc;
}

export async function listImports(institutionId: string) {
  return StudentImportModel.find({ institutionId: new Types.ObjectId(institutionId) })
    .select('-rows') // Skip the heavy rows array in list view
    .sort({ createdAt: -1 })
    .limit(50)
    .lean()
    .exec();
}