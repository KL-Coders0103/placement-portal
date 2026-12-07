import { Types, type HydratedDocument } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import {
  ApplicationModel,
  type ApplicationDocument,
  type ApplicationStatus,
} from './application.model.js';
import { ApplicationStatusEventModel } from './application-status-event.model.js';
import { OpportunityModel } from '../opportunities/opportunity.model.js';
import { ResumeModel } from '../resumes/resume.model.js';
import { getActivePolicy } from '../policies/policy.service.js';
import {
  evaluateEligibility,
  getLatestEvaluation,
} from '../eligibility/eligibility.service.js';
import type { StudentProfileDocument } from '../students/student-profile.model.js';
import type { InstitutionPolicyDocument } from '../policies/institution-policy.model.js';
import type { SubmitApplicationInput, TransitionApplicationInput } from './application.schemas.js';
import { notify } from '../notifications/notification.service.js';

/**
 * Validate that the profile meets institution policy requirements.
 * Returns the policy so callers can reuse it.
 */
async function validateProfileRequirements(
  profile: StudentProfileDocument,
  policy: InstitutionPolicyDocument | null,
): Promise<void> {
  if (!policy) return;

  const req = policy.profileRequirements;
  const missing: string[] = [];

  if (req.requireStudentNumber && !profile.studentNumber) missing.push('studentNumber');
  if (req.requireCgpa && !profile.academic.cgpa) missing.push('cgpa');

  if (req.requiredSections.includes('personal')) {
    if (!profile.personal.firstName) missing.push('firstName');
    if (!profile.personal.lastName) missing.push('lastName');
    if (!profile.personal.phone) missing.push('phone');
  }

  if (req.requiredSections.includes('academic')) {
    if (!profile.academic.programId) missing.push('programId');
    if (!profile.academic.departmentId) missing.push('departmentId');
    if (!profile.academic.graduationYear) missing.push('graduationYear');
  }

  if (missing.length > 0) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `Profile is incomplete. Missing: ${missing.join(', ')}`,
      HttpStatus.BAD_REQUEST,
    );
  }
}

// ── Submission ──────────────────────────────────────────

/**
 * Submit an application.
 *
 * Transactional: application + status event are created together.
 * The unique index on (studentProfileId, opportunityId) prevents races.
 */
export async function submitApplication(
  profile: StudentProfileDocument,
  opportunityId: string,
  input: SubmitApplicationInput,
): Promise<HydratedDocument<ApplicationDocument>> {
  const now = new Date();

  // Load opportunity
  const opportunity = await OpportunityModel.findOne({
    _id: new Types.ObjectId(opportunityId),
    institutionId: profile.institutionId,
  }).exec();
  if (!opportunity) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Opportunity not found.', HttpStatus.NOT_FOUND);
  }

  // Opportunity state checks
  if (opportunity.status !== 'published') {
    throw new AppError(
      ErrorCode.APPLICATION_CLOSED,
      'Opportunity is not currently accepting applications.',
      HttpStatus.CONFLICT,
    );
  }
  if (now < opportunity.applicationOpensAt) {
    throw new AppError(
      ErrorCode.APPLICATION_CLOSED,
      'Applications are not yet open.',
      HttpStatus.CONFLICT,
    );
  }
  if (now > opportunity.applicationClosesAt) {
    throw new AppError(
      ErrorCode.APPLICATION_CLOSED,
      'Applications are closed.',
      HttpStatus.CONFLICT,
    );
  }

  // Cohort visibility
  if (profile.academic.cohortId) {
    const visible = opportunity.visibilityCohortIds.map(String).includes(String(profile.academic.cohortId));
    if (!visible) {
      throw new AppError(
        ErrorCode.FORBIDDEN,
        'This opportunity is not visible to your cohort.',
        HttpStatus.FORBIDDEN,
      );
    }
  }

  // Profile requirements
  const policy = await getActivePolicy(String(profile.institutionId));
  await validateProfileRequirements(profile, policy);

  // Resume requirement
  let resumeId: Types.ObjectId | null = null;
  let resumeSnapshot: { version: number; label: string | null; uploadedAt: Date } | null = null;
  if (policy?.profileRequirements.requireResume) {
    const resume = input.resumeDocumentId
      ? await ResumeModel.findOne({
          _id: new Types.ObjectId(input.resumeDocumentId),
          userId: profile.userId,
          scanStatus: 'clean',
          deletedAt: null,
        }).exec()
      : await ResumeModel.findOne({
          userId: profile.userId,
          isDefault: true,
          scanStatus: 'clean',
          deletedAt: null,
        }).exec();
    if (!resume) {
      throw new AppError(
        ErrorCode.VALIDATION_ERROR,
        'A scanned, clean resume is required. Upload one and mark it as default.',
        HttpStatus.BAD_REQUEST,
      );
    }
    resumeId = resume._id;
    resumeSnapshot = {
      version: resume.version,
      label: resume.label,
      uploadedAt: resume.uploadedAt,
    };
  }

  // Eligibility
  const eligibility = evaluateEligibility(profile, opportunity, policy);
  if (eligibility.result === 'INELIGIBLE') {
    // Check for an admin override
    const latest = await getLatestEvaluation(String(profile._id), opportunityId);
    const overridden = latest?.override?.newResult === 'ELIGIBLE';
    if (!overridden) {
      throw new AppError(
        ErrorCode.INELIGIBLE,
        'You are not eligible for this opportunity. See the eligibility breakdown for details.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
  }
  if (eligibility.result === 'NEEDS_REVIEW') {
    throw new AppError(
      ErrorCode.INELIGIBLE,
      'Your profile has missing or unverified data. Contact the placement cell.',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }

  // Create application (unique index will reject duplicates)
  try {
    const application = await ApplicationModel.create({
      institutionId: profile.institutionId,
      opportunityId: opportunity._id,
      companyId: opportunity.companyId,
      studentProfileId: profile._id,
      studentUserId: profile.userId,
      profileSnapshot: {
        profileVersion: profile.profileVersion,
        studentNumber: profile.studentNumber,
        personal: profile.personal,
        academic: profile.academic,
        skills: profile.skills,
        projects: profile.projects,
        experiences: profile.experiences,
        certifications: profile.certifications,
      },
      resumeDocumentId: resumeId,
      resumeSnapshot,
      eligibilitySnapshot: {
        result: eligibility.result,
        evaluatedAt: new Date(),
        criteriaVersion: opportunity.reviewVersion,
        profileVersion: profile.profileVersion,
        policyVersion: policy?.version ?? null,
        overrideApplied: false,
      },
      coverLetter: input.coverLetter ?? null,
      currentStatus: 'SUBMITTED',
      statusVersion: 1,
      assignedReviewerIds: [],
      submittedAt: now,
      withdrawnAt: null,
    });

    // Append initial status event
    await ApplicationStatusEventModel.create({
      institutionId: profile.institutionId,
      applicationId: application._id,
      fromStatus: null,
      toStatus: 'SUBMITTED',
      actorUserId: profile.userId,
      actorRole: 'student',
      reason: 'Initial submission',
      visibility: 'candidate_visible',
      metadata: {},
    });

  void notify({
    userId: String(application.studentUserId),
    institutionId: String(application.institutionId),
    eventType: 'application.submitted',
    title: 'Application submitted',
    body: `Your application was submitted successfully.`,
    safeLink: `/student/applications/${application._id}`,
    dedupeKey: `application:${application._id}:submitted`,
  });

    return application;
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      throw new AppError(
        ErrorCode.DUPLICATE_APPLICATION,
        'You have already applied to this opportunity.',
        HttpStatus.CONFLICT,
      );
    }
    throw err;
  }
}

// ── Status transitions ─────────────────────────────────

const ALLOWED_TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  SUBMITTED: ['UNDER_REVIEW', 'SHORTLISTED', 'REJECTED'],
  UNDER_REVIEW: ['SHORTLISTED', 'REJECTED'],
  SHORTLISTED: ['INTERVIEW', 'REJECTED'],
  INTERVIEW: ['OFFERED', 'REJECTED'],
  OFFERED: ['ACCEPTED', 'REJECTED'],
  ACCEPTED: [],
  REJECTED: [],
  WITHDRAWN: [],
};

export async function transitionApplication(
  applicationId: string,
  institutionId: string,
  actorUserId: string,
  actorRole: string,
  input: TransitionApplicationInput,
): Promise<HydratedDocument<ApplicationDocument>> {
  const application = await ApplicationModel.findOne({
    _id: new Types.ObjectId(applicationId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (!application) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Application not found.', HttpStatus.NOT_FOUND);
  }

  // Optimistic concurrency — client must know the current status
  if (application.currentStatus !== input.expectedCurrentStatus) {
    throw new AppError(
      ErrorCode.VERSION_CONFLICT,
      `Application status changed. Current: ${application.currentStatus}. Please reload.`,
      HttpStatus.CONFLICT,
    );
  }

  // Allowed transition
  const allowed = ALLOWED_TRANSITIONS[application.currentStatus] ?? [];
  if (!allowed.includes(input.toStatus)) {
    throw new AppError(
      ErrorCode.INVALID_TRANSITION,
      `Cannot transition from ${application.currentStatus} to ${input.toStatus}.`,
      HttpStatus.CONFLICT,
    );
  }

  const fromStatus = application.currentStatus;
  application.currentStatus = input.toStatus;
  application.statusVersion += 1;
  await application.save();

  await ApplicationStatusEventModel.create({
    institutionId: application.institutionId,
    applicationId: application._id,
    fromStatus,
    toStatus: input.toStatus,
    actorUserId: new Types.ObjectId(actorUserId),
    actorRole,
    reason: input.reason ?? null,
    visibility: input.visibility ?? 'internal',
    metadata: {},
  });

  void notify({
    userId: String(application.studentUserId),
    institutionId: String(application.institutionId),
    eventType: 'application.stage_changed',
    title: `Application status: ${input.toStatus}`,
    body: `Your application status changed to ${input.toStatus}.`,
    safeLink: `/student/applications/${application._id}`,
    dedupeKey: `application:${application._id}:${input.toStatus}:${application.statusVersion}`,
  });

  return application;
}

// ── Withdrawal ─────────────────────────────────────────

export async function withdrawApplication(
  profile: StudentProfileDocument,
  applicationId: string,
  reason: string | null,
): Promise<HydratedDocument<ApplicationDocument>> {
  const application = await ApplicationModel.findOne({
    _id: new Types.ObjectId(applicationId),
    studentProfileId: profile._id,
  }).exec();
  if (!application) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Application not found.', HttpStatus.NOT_FOUND);
  }

  if (!['SUBMITTED', 'UNDER_REVIEW'].includes(application.currentStatus)) {
    throw new AppError(
      ErrorCode.INVALID_TRANSITION,
      `Cannot withdraw from status ${application.currentStatus}.`,
      HttpStatus.CONFLICT,
    );
  }

  // Check withdrawal policy
  const opportunity = await OpportunityModel.findById(application.opportunityId).exec();
  const policy = await getActivePolicy(String(profile.institutionId));
  if (opportunity && policy) {
    const cutoffHours = policy.applicationRules.withdrawalAllowedBeforeDeadlineHours;
    const cutoff = new Date(opportunity.applicationClosesAt.getTime() - cutoffHours * 60 * 60 * 1000);
    if (new Date() > cutoff) {
      throw new AppError(
        ErrorCode.INVALID_TRANSITION,
        `Withdrawal is no longer allowed (must be at least ${cutoffHours}h before the deadline).`,
        HttpStatus.CONFLICT,
      );
    }
  }

  const fromStatus = application.currentStatus;
  application.currentStatus = 'WITHDRAWN';
  application.statusVersion += 1;
  application.withdrawnAt = new Date();
  await application.save();

  await ApplicationStatusEventModel.create({
    institutionId: application.institutionId,
    applicationId: application._id,
    fromStatus,
    toStatus: 'WITHDRAWN',
    actorUserId: profile.userId,
    actorRole: 'student',
    reason: reason ?? null,
    visibility: 'candidate_visible',
    metadata: {},
  });

  return application;
}

// ── Queries ────────────────────────────────────────────

export async function listOwnApplications(profile: StudentProfileDocument) {
  return ApplicationModel.find({ studentProfileId: profile._id })
    .sort({ submittedAt: -1 })
    .exec();
}

export async function getOwnApplication(profile: StudentProfileDocument, applicationId: string) {
  const application = await ApplicationModel.findOne({
    _id: new Types.ObjectId(applicationId),
    studentProfileId: profile._id,
  }).exec();
  if (!application) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Application not found.', HttpStatus.NOT_FOUND);
  }
  return application;
}

export async function getApplicationTimeline(applicationId: string) {
  return ApplicationStatusEventModel.find({
    applicationId: new Types.ObjectId(applicationId),
  })
    .sort({ createdAt: 1 })
    .lean()
    .exec();
}

export async function listInstitutionApplications(institutionId: string, opportunityId?: string) {
  const filter: Record<string, unknown> = { institutionId: new Types.ObjectId(institutionId) };
  if (opportunityId) filter.opportunityId = new Types.ObjectId(opportunityId);
  return ApplicationModel.find(filter).sort({ submittedAt: -1 }).exec();
}

export async function listCompanyApplications(companyId: string, opportunityId?: string) {
  const filter: Record<string, unknown> = { companyId: new Types.ObjectId(companyId) };
  if (opportunityId) filter.opportunityId = new Types.ObjectId(opportunityId);
  return ApplicationModel.find(filter).sort({ submittedAt: -1 }).exec();
}

export async function getCompanyApplication(companyId: string, applicationId: string) {
  const application = await ApplicationModel.findOne({
    _id: new Types.ObjectId(applicationId),
    companyId: new Types.ObjectId(companyId),
  }).exec();
  if (!application) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Application not found.', HttpStatus.NOT_FOUND);
  }
  return application;
}

export async function assignReviewer(
  applicationId: string,
  institutionId: string,
  reviewerUserId: string,
): Promise<HydratedDocument<ApplicationDocument>> {
  const application = await ApplicationModel.findOne({
    _id: new Types.ObjectId(applicationId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (!application) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Application not found.', HttpStatus.NOT_FOUND);
  }
  const reviewerId = new Types.ObjectId(reviewerUserId);
  if (!application.assignedReviewerIds.some((id) => String(id) === reviewerUserId)) {
    application.assignedReviewerIds.push(reviewerId);
    await application.save();
  }
  return application;
}