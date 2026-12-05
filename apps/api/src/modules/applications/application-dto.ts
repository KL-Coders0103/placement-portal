import type { ApplicationDocument } from './application.model.js';
import type { RecruiterVisibility } from '../policies/institution-policy.model.js';

/**
 * Recruiter-visible application DTO.
 *
 * Applies the institution policy's recruiterVisibility flags to redact
 * fields the recruiter is not allowed to see.
 *
 * CRITICAL: This is a server-side function. Never send the raw application
 * to a recruiter — always pass through this function first.
 */
export function toRecruiterApplicationDTO(
  application: ApplicationDocument,
  visibility: RecruiterVisibility,
) {
  const snap = application.profileSnapshot;

  const personal = {
    firstName: snap.personal.firstName,
    lastName: snap.personal.lastName,
    ...(visibility.canSeeContact
      ? { phone: snap.personal.phone, address: snap.personal.address, dateOfBirth: snap.personal.dateOfBirth }
      : {}),
  };

  const academic = {
    programId: snap.academic.programId,
    departmentId: snap.academic.departmentId,
    cohortId: snap.academic.cohortId,
    graduationYear: snap.academic.graduationYear,
    ...(visibility.canSeeCgpa ? { cgpa: snap.academic.cgpa } : {}),
    ...(visibility.canSeeBacklogs ? { backlogs: snap.academic.backlogs } : {}),
  };

  return {
    id: String(application._id),
    opportunityId: String(application.opportunityId),
    studentProfileId: String(application.studentProfileId),
    currentStatus: application.currentStatus,
    statusVersion: application.statusVersion,
    submittedAt: application.submittedAt,
    withdrawnAt: application.withdrawnAt,
    coverLetter: application.coverLetter,
    profile: {
      studentNumber: snap.studentNumber,
      personal,
      academic,
      skills: snap.skills,
      projects: snap.projects,
      experiences: snap.experiences,
      certifications: snap.certifications,
    },
    resume: visibility.canSeeResume && application.resumeSnapshot
      ? {
          documentId: application.resumeDocumentId,
          version: application.resumeSnapshot.version,
          label: application.resumeSnapshot.label,
          uploadedAt: application.resumeSnapshot.uploadedAt,
        }
      : null,
    eligibility: {
      result: application.eligibilitySnapshot.result,
      evaluatedAt: application.eligibilitySnapshot.evaluatedAt,
      overrideApplied: application.eligibilitySnapshot.overrideApplied,
    },
    assignedReviewerIds: application.assignedReviewerIds.map((id) => String(id)),
  };
}

/**
 * Student-visible application DTO — the student sees their own data fully.
 */
export function toStudentApplicationDTO(application: ApplicationDocument) {
  return {
    id: String(application._id),
    opportunityId: String(application.opportunityId),
    currentStatus: application.currentStatus,
    statusVersion: application.statusVersion,
    submittedAt: application.submittedAt,
    withdrawnAt: application.withdrawnAt,
    coverLetter: application.coverLetter,
    resume: application.resumeSnapshot
      ? {
          documentId: application.resumeDocumentId,
          version: application.resumeSnapshot.version,
          label: application.resumeSnapshot.label,
          uploadedAt: application.resumeSnapshot.uploadedAt,
        }
      : null,
    eligibility: {
      result: application.eligibilitySnapshot.result,
      evaluatedAt: application.eligibilitySnapshot.evaluatedAt,
    },
  };
}

/**
 * Admin-visible application DTO — full data, no redaction.
 */
export function toAdminApplicationDTO(application: ApplicationDocument) {
  return {
    id: String(application._id),
    opportunityId: String(application.opportunityId),
    companyId: String(application.companyId),
    studentProfileId: String(application.studentProfileId),
    studentUserId: String(application.studentUserId),
    currentStatus: application.currentStatus,
    statusVersion: application.statusVersion,
    submittedAt: application.submittedAt,
    withdrawnAt: application.withdrawnAt,
    coverLetter: application.coverLetter,
    profile: application.profileSnapshot,
    resume: application.resumeSnapshot
      ? {
          documentId: application.resumeDocumentId,
          version: application.resumeSnapshot.version,
          label: application.resumeSnapshot.label,
          uploadedAt: application.resumeSnapshot.uploadedAt,
        }
      : null,
    eligibility: application.eligibilitySnapshot,
    assignedReviewerIds: application.assignedReviewerIds.map((id) => String(id)),
  };
}