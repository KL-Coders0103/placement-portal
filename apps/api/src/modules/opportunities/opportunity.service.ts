import { Types, type HydratedDocument } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import {
  OpportunityModel,
  type OpportunityDocument,
} from './opportunity.model.js';
import { OpportunityReviewModel } from './opportunity-review.model.js';
import { CohortModel } from '../academic/cohort.model.js';
import type {
  CreateOpportunityInput,
  UpdateOpportunityInput,
} from './opportunity.schemas.js';

/**
 * Validate that all visibilityCohortIds belong to the institution.
 */
async function validateCohorts(
  institutionId: string,
  cohortIds: string[],
): Promise<void> {
  if (cohortIds.length === 0) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'At least one visibility cohort is required.',
      HttpStatus.BAD_REQUEST,
    );
  }
  const count = await CohortModel.countDocuments({
    _id: { $in: cohortIds.map((id) => new Types.ObjectId(id)) },
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (count !== cohortIds.length) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'One or more cohorts are invalid or belong to another institution.',
      HttpStatus.BAD_REQUEST,
    );
  }
}

/**
 * Validate date range.
 */
function validateDates(opensAt: Date, closesAt: Date): void {
  if (closesAt <= opensAt) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'applicationClosesAt must be after applicationOpensAt.',
      HttpStatus.BAD_REQUEST,
    );
  }
}

// ── Recruiter operations ──────────────────────────────────

/**
 * Create a new opportunity (draft).
 */
export async function createOpportunity(
  institutionId: string,
  companyId: string,
  userId: string,
  input: CreateOpportunityInput,
): Promise<HydratedDocument<OpportunityDocument>> {
  validateDates(input.applicationOpensAt, input.applicationClosesAt);
  await validateCohorts(institutionId, input.visibilityCohortIds);

  return OpportunityModel.create({
    institutionId: new Types.ObjectId(institutionId),
    companyId: new Types.ObjectId(companyId),
    createdBy: new Types.ObjectId(userId),
    title: input.title,
    type: input.type,
    description: input.description,
    responsibilities: input.responsibilities,
    skills: input.skills,
    location: input.location,
    workMode: input.workMode,
    compensation: input.compensation ?? null,
    openings: input.openings,
    visibilityCohortIds: input.visibilityCohortIds.map((id) => new Types.ObjectId(id)),
    applicationOpensAt: input.applicationOpensAt,
    applicationClosesAt: input.applicationClosesAt,
    eligibilityCriteria: {
      programIds: input.eligibilityCriteria.programIds.map((id) => new Types.ObjectId(id)),
      departmentIds: input.eligibilityCriteria.departmentIds.map((id) => new Types.ObjectId(id)),
      graduationYears: input.eligibilityCriteria.graduationYears,
      minimumCgpa: input.eligibilityCriteria.minimumCgpa,
      cgpaScale: input.eligibilityCriteria.cgpaScale,
      allowActiveBacklogs: input.eligibilityCriteria.allowActiveBacklogs,
      maximumActiveBacklogs: input.eligibilityCriteria.maximumActiveBacklogs,
    },
    status: 'draft',
    reviewVersion: 1,
    publishedAt: null,
    closedAt: null,
  });
}

/**
 * Update a draft opportunity. Only drafts and changes_requested can be edited.
 */
export async function updateOpportunity(
  companyId: string,
  opportunityId: string,
  input: UpdateOpportunityInput,
): Promise<HydratedDocument<OpportunityDocument>> {
  const opp = await OpportunityModel.findOne({
    _id: new Types.ObjectId(opportunityId),
    companyId: new Types.ObjectId(companyId),
  }).exec();
  if (!opp) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Opportunity not found.', HttpStatus.NOT_FOUND);
  }
  if (opp.status !== 'draft' && opp.status !== 'changes_requested') {
    throw new AppError(
      ErrorCode.INVALID_TRANSITION,
      'Only draft or changes-requested opportunities can be edited.',
      HttpStatus.CONFLICT,
    );
  }

  // Apply partial update
  if (input.title !== undefined) opp.title = input.title;
  if (input.type !== undefined) opp.type = input.type;
  if (input.description !== undefined) opp.description = input.description;
  if (input.responsibilities !== undefined) opp.responsibilities = input.responsibilities;
  if (input.skills !== undefined) opp.skills = input.skills;
  if (input.location !== undefined) opp.location = input.location;
  if (input.workMode !== undefined) opp.workMode = input.workMode;
  if (input.compensation !== undefined) opp.compensation = input.compensation;
  if (input.openings !== undefined) opp.openings = input.openings;
  if (input.applicationOpensAt !== undefined) opp.applicationOpensAt = input.applicationOpensAt;
  if (input.applicationClosesAt !== undefined) opp.applicationClosesAt = input.applicationClosesAt;
  if (input.visibilityCohortIds !== undefined) {
    await validateCohorts(String(opp.institutionId), input.visibilityCohortIds);
    opp.visibilityCohortIds = input.visibilityCohortIds.map((id) => new Types.ObjectId(id));
  }
  if (input.eligibilityCriteria !== undefined) {
    opp.eligibilityCriteria = {
      programIds: input.eligibilityCriteria.programIds.map((id) => new Types.ObjectId(id)),
      departmentIds: input.eligibilityCriteria.departmentIds.map((id) => new Types.ObjectId(id)),
      graduationYears: input.eligibilityCriteria.graduationYears,
      minimumCgpa: input.eligibilityCriteria.minimumCgpa,
      cgpaScale: input.eligibilityCriteria.cgpaScale,
      allowActiveBacklogs: input.eligibilityCriteria.allowActiveBacklogs,
      maximumActiveBacklogs: input.eligibilityCriteria.maximumActiveBacklogs,
    };
  }

  validateDates(opp.applicationOpensAt, opp.applicationClosesAt);
  await opp.save();
  return opp;
}

/**
 * Submit a draft for review.
 */
export async function submitOpportunity(
  companyId: string,
  opportunityId: string,
): Promise<HydratedDocument<OpportunityDocument>> {
  const opp = await OpportunityModel.findOne({
    _id: new Types.ObjectId(opportunityId),
    companyId: new Types.ObjectId(companyId),
  }).exec();
  if (!opp) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Opportunity not found.', HttpStatus.NOT_FOUND);
  }
  if (opp.status !== 'draft' && opp.status !== 'changes_requested') {
    throw new AppError(
      ErrorCode.INVALID_TRANSITION,
      `Cannot submit from status '${opp.status}'.`,
      HttpStatus.CONFLICT,
    );
  }
  opp.status = 'submitted';
  // Increment version if resubmitting after changes_requested
  if (opp.reviewVersion > 0) {
    opp.reviewVersion += 1;
  }
  await opp.save();
  return opp;
}

/**
 * List opportunities for a recruiter's company.
 */
export async function listCompanyOpportunities(companyId: string) {
  return OpportunityModel.find({ companyId: new Types.ObjectId(companyId) })
    .sort({ createdAt: -1 })
    .lean()
    .exec();
}

/**
 * Get one opportunity (recruiter view).
 */
export async function getCompanyOpportunity(companyId: string, opportunityId: string) {
  const opp = await OpportunityModel.findOne({
    _id: new Types.ObjectId(opportunityId),
    companyId: new Types.ObjectId(companyId),
  })
    .lean()
    .exec();
  if (!opp) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Opportunity not found.', HttpStatus.NOT_FOUND);
  }
  return opp;
}

// ── Admin operations ──────────────────────────────────────

/**
 * List opportunities pending review for an institution.
 */
export async function listPendingOpportunities(institutionId: string) {
  return OpportunityModel.find({
    institutionId: new Types.ObjectId(institutionId),
    status: 'submitted',
  })
    .sort({ createdAt: 1 })
    .lean()
    .exec();
}

/**
 * List all opportunities for an institution (admin view).
 */
export async function listAllInstitutionOpportunities(institutionId: string, status?: string) {
  const filter: Record<string, unknown> = { institutionId: new Types.ObjectId(institutionId) };
  if (status) filter.status = status;
  return OpportunityModel.find(filter)
    .sort({ createdAt: -1 })
    .limit(200)
    .lean()
    .exec();
}

/**
 * Review decision: approve, reject, or request changes.
 */
export async function reviewOpportunity(
  institutionId: string,
  opportunityId: string,
  reviewerUserId: string,
  decision: 'approved' | 'rejected' | 'changes_requested',
  comments: string | null,
): Promise<HydratedDocument<OpportunityDocument>> {
  const opp = await OpportunityModel.findOne({
    _id: new Types.ObjectId(opportunityId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (!opp) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Opportunity not found.', HttpStatus.NOT_FOUND);
  }
  if (opp.status !== 'submitted') {
    throw new AppError(
      ErrorCode.INVALID_TRANSITION,
      `Cannot review from status '${opp.status}'.`,
      HttpStatus.CONFLICT,
    );
  }

  // Append review record
  await OpportunityReviewModel.create({
    institutionId: opp.institutionId,
    opportunityId: opp._id,
    version: opp.reviewVersion,
    reviewerId: new Types.ObjectId(reviewerUserId),
    decision,
    comments,
  });

  opp.status = decision;
  await opp.save();
  return opp;
}

/**
 * Publish an approved opportunity.
 */
export async function publishOpportunity(
  institutionId: string,
  opportunityId: string,
): Promise<HydratedDocument<OpportunityDocument>> {
  const opp = await OpportunityModel.findOne({
    _id: new Types.ObjectId(opportunityId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (!opp) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Opportunity not found.', HttpStatus.NOT_FOUND);
  }
  if (opp.status !== 'approved') {
    throw new AppError(
      ErrorCode.INVALID_TRANSITION,
      'Only approved opportunities can be published.',
      HttpStatus.CONFLICT,
    );
  }
  opp.status = 'published';
  opp.publishedAt = new Date();
  await opp.save();
  return opp;
}

/**
 * Pause / resume / close an opportunity.
 */
export async function changeOpportunityStatus(
  institutionId: string,
  opportunityId: string,
  targetStatus: 'paused' | 'published' | 'closed',
): Promise<HydratedDocument<OpportunityDocument>> {
  const opp = await OpportunityModel.findOne({
    _id: new Types.ObjectId(opportunityId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (!opp) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Opportunity not found.', HttpStatus.NOT_FOUND);
  }

  const allowed: Record<string, string[]> = {
    paused: ['published'],
    published: ['paused'],
    closed: ['published', 'paused'],
  };

  if (!allowed[targetStatus]?.includes(opp.status)) {
    throw new AppError(
      ErrorCode.INVALID_TRANSITION,
      `Cannot transition from '${opp.status}' to '${targetStatus}'.`,
      HttpStatus.CONFLICT,
    );
  }

  opp.status = targetStatus;
  if (targetStatus === 'closed') {
    opp.closedAt = new Date();
  }
  await opp.save();
  return opp;
}

// ── Student operations ────────────────────────────────────

/**
 * List published opportunities visible to a student's cohort.
 *
 * Filters:
 *   - status = 'published'
 *   - applicationClosesAt > now (or opensAt <= now <= closesAt)
 *   - student's cohort is in visibilityCohortIds
 */
export async function listStudentOpportunities(
  institutionId: string,
  studentCohortId: string | null,
) {
  const now = new Date();
  const filter: Record<string, unknown> = {
    institutionId: new Types.ObjectId(institutionId),
    status: 'published',
    applicationClosesAt: { $gte: now },
  };
  if (studentCohortId) {
    filter.visibilityCohortIds = new Types.ObjectId(studentCohortId);
  }
  return OpportunityModel.find(filter)
    .sort({ applicationClosesAt: 1 })
    .limit(100)
    .lean()
    .exec();
}

/**
 * Get one opportunity detail (student view — must be published + visible).
 */
export async function getStudentOpportunity(
  institutionId: string,
  studentCohortId: string | null,
  opportunityId: string,
) {
  const now = new Date();
  const filter: Record<string, unknown> = {
    _id: new Types.ObjectId(opportunityId),
    institutionId: new Types.ObjectId(institutionId),
    status: 'published',
    applicationClosesAt: { $gte: now },
  };
  if (studentCohortId) {
    filter.visibilityCohortIds = new Types.ObjectId(studentCohortId);
  }
  const opp = await OpportunityModel.findOne(filter).lean().exec();
  if (!opp) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Opportunity not found.', HttpStatus.NOT_FOUND);
  }
  return opp;
}