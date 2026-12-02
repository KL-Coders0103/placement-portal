import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import {
  StudentProfileModel,
  type StudentProfileDocument,
} from './student-profile.model.js';
import { StudentVerificationModel, type FieldGroup } from './student-verification.model.js';
import { getActivePolicy } from '../policies/policy.service.js';
import type { UpdateStudentProfileInput } from './student-profile.schemas.js';

/**
 * Ensure a student profile exists for the given membership.
 * Called after student activation/import. Idempotent.
 */
export async function ensureStudentProfile(
  userId: string,
  institutionId: string,
  membershipId: string,
  defaults: { firstName: string; lastName: string },
) {
  const existing = await StudentProfileModel.findOne({
    userId: new Types.ObjectId(userId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (existing) return existing;

  return StudentProfileModel.create({
    userId: new Types.ObjectId(userId),
    institutionId: new Types.ObjectId(institutionId),
    membershipId: new Types.ObjectId(membershipId),
    studentNumber: null,
    personal: {
      firstName: defaults.firstName,
      lastName: defaults.lastName,
      phone: null,
      dateOfBirth: null,
      address: null,
    },
    academic: {
      programId: null,
      departmentId: null,
      cohortId: null,
      graduationYear: null,
      cgpa: null,
      backlogs: { active: 0, historical: 0 },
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
}

/**
 * Get own profile. Auto-creates if missing.
 */
export async function getOwnProfile(
  userId: string,
  institutionId: string,
  membershipId: string,
) {
  const existing = await StudentProfileModel.findOne({
    userId: new Types.ObjectId(userId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (existing) return existing;

  // Fallback: derive name from membership → user
  const membershipDoc = await StudentProfileModel.db
    .collection('memberships')
    .findOne({ _id: new Types.ObjectId(membershipId) });
  const userDoc = membershipDoc
    ? await StudentProfileModel.db
        .collection('users')
        .findOne({ _id: membershipDoc.userId })
    : null;
  const displayName =
    (userDoc?.displayName as string | undefined) ?? 'Student';
  const parts = displayName.split(' ');
  return ensureStudentProfile(userId, institutionId, membershipId, {
    firstName: parts[0] ?? 'Student',
    lastName: parts.slice(1).join(' ') || '',
  });
}

/**
 * Update own profile — self-reported fields only.
 */
export async function updateOwnProfile(
  profileId: string,
  input: UpdateStudentProfileInput,
) {
  const current = await StudentProfileModel.findById(new Types.ObjectId(profileId)).exec();
  if (!current) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Profile not found.', HttpStatus.NOT_FOUND);
  }

  const updates: Record<string, unknown> = {};
  if (input.studentNumber !== undefined) updates.studentNumber = input.studentNumber;
  if (input.personal !== undefined) {
    for (const [key, value] of Object.entries(input.personal)) {
      if (value !== undefined) updates[`personal.${key}`] = value;
    }
  }
  if (input.skills !== undefined) updates.skills = input.skills;
  if (input.projects !== undefined) updates.projects = input.projects;
  if (input.experiences !== undefined) updates.experiences = input.experiences;
  if (input.certifications !== undefined) updates.certifications = input.certifications;
  if (input.preferences !== undefined) {
    for (const [key, value] of Object.entries(input.preferences)) {
      if (value !== undefined) updates[`preferences.${key}`] = value;
    }
  }

  updates.profileVersion = current.profileVersion + 1;

  const updated = await StudentProfileModel.findByIdAndUpdate(
    current._id,
    { $set: updates },
    { new: true },
  ).exec();

  if (!updated) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Profile not found.', HttpStatus.NOT_FOUND);
  }
  return updated;
}

/**
 * Get recruiter-visible projection.
 */
export async function getRecruiterVisibleProfile(
  profile: StudentProfileDocument,
  institutionId: string,
): Promise<Record<string, unknown>> {
  const policy = await getActivePolicy(institutionId);
  const visibility = policy?.recruiterVisibility ?? {
    canSeeContact: false,
    canSeeCgpa: true,
    canSeeBacklogs: true,
    canSeeResume: true,
  };

  return {
    id: String(profile._id),
    studentNumber: profile.studentNumber,
    personal: {
      firstName: profile.personal.firstName,
      lastName: profile.personal.lastName,
      ...(visibility.canSeeContact
        ? { phone: profile.personal.phone, address: profile.personal.address }
        : {}),
    },
    academic: {
      programId: profile.academic.programId,
      departmentId: profile.academic.departmentId,
      cohortId: profile.academic.cohortId,
      graduationYear: profile.academic.graduationYear,
      ...(visibility.canSeeCgpa ? { cgpa: profile.academic.cgpa } : {}),
      ...(visibility.canSeeBacklogs ? { backlogs: profile.academic.backlogs } : {}),
    },
    skills: profile.skills,
    projects: profile.projects,
    experiences: profile.experiences,
    certifications: profile.certifications,
  };
}

/**
 * Admin: set academic facts.
 */
export async function setAcademicFacts(
  profileId: string,
  input: { academic: Record<string, unknown> },
) {
  const current = await StudentProfileModel.findById(new Types.ObjectId(profileId)).exec();
  if (!current) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Profile not found.', HttpStatus.NOT_FOUND);
  }

  const updates: Record<string, unknown> = { profileVersion: current.profileVersion + 1 };
  for (const [key, value] of Object.entries(input.academic)) {
    if (value !== undefined) updates[`academic.${key}`] = value;
  }

  const updated = await StudentProfileModel.findByIdAndUpdate(
    current._id,
    { $set: updates },
    { new: true },
  ).exec();

  if (!updated) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Profile not found.', HttpStatus.NOT_FOUND);
  }
  return updated;
}

/**
 * Admin: verify a field group.
 */
export async function verifyFieldGroup(
  institutionId: string,
  profileId: string,
  adminUserId: string,
  input: {
    fieldGroup: FieldGroup;
    verifiedFields: string[];
    status: 'verified' | 'rejected';
    reason?: string | null;
  },
): Promise<void> {
  const profile = await StudentProfileModel.findOne({
    _id: new Types.ObjectId(profileId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (!profile) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Profile not found.', HttpStatus.NOT_FOUND);
  }

  await StudentVerificationModel.findOneAndUpdate(
    {
      studentProfileId: profile._id,
      fieldGroup: input.fieldGroup,
    },
    {
      institutionId: profile.institutionId,
      studentProfileId: profile._id,
      fieldGroup: input.fieldGroup,
      verifiedFields: input.verifiedFields,
      verifiedBy: new Types.ObjectId(adminUserId),
      status: input.status,
      reason: input.reason ?? null,
      verifiedAt: new Date(),
    },
    { upsert: true, new: true },
  ).exec();
}

/**
 * Get all verification records for a profile.
 */
export async function getVerifications(profileId: string) {
  const docs = await StudentVerificationModel.find({
    studentProfileId: new Types.ObjectId(profileId),
  })
    .lean()
    .exec();
  return docs;
}