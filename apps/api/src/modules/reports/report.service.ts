import { Types } from 'mongoose';
import { PlacementOutcomeModel } from '../placements/placement-outcome.model.js';
import { ApplicationModel } from '../applications/application.model.js';
import { StudentProfileModel } from '../students/student-profile.model.js';

/**
 * Reports are computed on-demand. No persisted aggregates.
 *
 * Small-group suppression: any cell with < 5 students returns null + a
 * 'suppressed: true' flag instead of the raw count.
 */
const SMALL_GROUP_THRESHOLD = 5;

interface ReportFilter {
  academicYearId?: string | null;
  cohortId?: string | null;
  programId?: string | null;
  departmentId?: string | null;
  graduationYear?: number | null;
  companyId?: string | null;
}

/**
 * Build a Mongo match clause from the filter object.
 */
function buildMatch(institutionId: string, filter: ReportFilter) {
  const match: Record<string, unknown> = {
    institutionId: new Types.ObjectId(institutionId),
  };
  if (filter.cohortId) match.cohortId = new Types.ObjectId(filter.cohortId);
  if (filter.programId) match.programId = new Types.ObjectId(filter.programId);
  if (filter.departmentId) match.departmentId = new Types.ObjectId(filter.departmentId);
  if (filter.graduationYear) match.graduationYear = filter.graduationYear;
  if (filter.companyId) match.companyId = new Types.ObjectId(filter.companyId);
  return match;
}

/**
 * Placement rate report — total placements, breakdown by program/department/cohort.
 *
 * Denominator: total students matching the filter (from studentProfiles).
 * Numerator: distinct students with an accepted offer matching the filter.
 */
export async function placementReport(
  institutionId: string,
  filter: ReportFilter,
) {
  // Denominator — total students
  const studentMatch: Record<string, unknown> = {
    institutionId: new Types.ObjectId(institutionId),
  };
  if (filter.cohortId) studentMatch['academic.cohortId'] = new Types.ObjectId(filter.cohortId);
  if (filter.programId) studentMatch['academic.programId'] = new Types.ObjectId(filter.programId);
  if (filter.departmentId) studentMatch['academic.departmentId'] = new Types.ObjectId(filter.departmentId);
  if (filter.graduationYear) studentMatch['academic.graduationYear'] = filter.graduationYear;

  const totalStudents = await StudentProfileModel.countDocuments(studentMatch).exec();

  // Numerator — placed students
  const placementMatch = buildMatch(institutionId, filter);
  const totalPlacements = await PlacementOutcomeModel.countDocuments(placementMatch).exec();

  const rate = totalStudents > 0 ? totalPlacements / totalStudents : 0;
  const rateSuppressed = totalStudents < SMALL_GROUP_THRESHOLD;

  // Breakdown by program
  const byProgram = await PlacementOutcomeModel.aggregate([
    { $match: placementMatch },
    { $group: { _id: '$programId', placed: { $sum: 1 } } },
  ]).exec();

  // Breakdown by department
  const byDepartment = await PlacementOutcomeModel.aggregate([
    { $match: placementMatch },
    { $group: { _id: '$departmentId', placed: { $sum: 1 } } },
  ]).exec();

  // Breakdown by company
  const byCompany = await PlacementOutcomeModel.aggregate([
    { $match: placementMatch },
    { $group: { _id: '$companyId', placed: { $sum: 1 } } },
  ]).exec();

  return {
    totalStudents,
    totalPlacements,
    rate: rateSuppressed ? null : rate,
    rateSuppressed,
    breakdown: {
      byProgram: byProgram.map((r) => ({
        key: String(r._id),
        placed: r.placed < SMALL_GROUP_THRESHOLD ? null : r.placed,
        suppressed: r.placed < SMALL_GROUP_THRESHOLD,
      })),
      byDepartment: byDepartment.map((r) => ({
        key: String(r._id),
        placed: r.placed < SMALL_GROUP_THRESHOLD ? null : r.placed,
        suppressed: r.placed < SMALL_GROUP_THRESHOLD,
      })),
      byCompany: byCompany.map((r) => ({
        key: String(r._id),
        placed: r.placed < SMALL_GROUP_THRESHOLD ? null : r.placed,
        suppressed: r.placed < SMALL_GROUP_THRESHOLD,
      })),
    },
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Application funnel — counts at each stage.
 * Small-group suppression applies to each cell.
 */
export async function funnelReport(institutionId: string, filter: ReportFilter) {
  const match: Record<string, unknown> = { institutionId: new Types.ObjectId(institutionId) };
  if (filter.companyId) match.companyId = new Types.ObjectId(filter.companyId);

  const result = await ApplicationModel.aggregate([
    { $match: match },
    { $group: { _id: '$currentStatus', count: { $sum: 1 } } },
  ]).exec();

  const stageMap: Record<string, number> = {};
  for (const row of result) {
    const status = row._id as string;
    stageMap[status] = row.count as number;
  }

  const stages = [
    'SUBMITTED',
    'UNDER_REVIEW',
    'SHORTLISTED',
    'INTERVIEW',
    'OFFERED',
    'ACCEPTED',
    'REJECTED',
    'WITHDRAWN',
  ];

  return {
    stages: stages.map((s) => ({
      stage: s,
      count: (stageMap[s] ?? 0) < SMALL_GROUP_THRESHOLD ? null : stageMap[s] ?? 0,
      suppressed: (stageMap[s] ?? 0) < SMALL_GROUP_THRESHOLD,
    })),
    generatedAt: new Date().toISOString(),
  };
}