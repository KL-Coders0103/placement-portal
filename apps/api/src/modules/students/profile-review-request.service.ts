import { Types, type HydratedDocument } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import {
  ProfileReviewRequestModel,
  type ProfileReviewRequestDocument,
  type ReviewRequestFieldGroup,
} from './profile-review-request.model.js';
import { StudentProfileModel } from './student-profile.model.js';
import { StudentVerificationModel } from './student-verification.model.js';

/**
 * Create a correction request for a verified field group.
 * The student must own the profile.
 */
export async function createReviewRequest(
  institutionId: string,
  studentProfileId: string,
  studentUserId: string,
  input: {
    fieldGroup: ReviewRequestFieldGroup;
    affectedFields: string[];
    requestedChanges: Record<string, unknown>;
    studentNote?: string | null;
  },
) {
  // Verify ownership
  const profile = await StudentProfileModel.findOne({
    _id: new Types.ObjectId(studentProfileId),
    userId: new Types.ObjectId(studentUserId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (!profile) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Profile not found.', HttpStatus.NOT_FOUND);
  }

  // Verify the field group has been verified (otherwise student can just edit)
  const verification = await StudentVerificationModel.findOne({
    studentProfileId: profile._id,
    fieldGroup: input.fieldGroup,
  }).exec();
  if (!verification) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'This field group is not verified yet. Edit it directly instead.',
      HttpStatus.BAD_REQUEST,
    );
  }

  // Reject if a pending request already exists
  const existing = await ProfileReviewRequestModel.findOne({
    studentProfileId: profile._id,
    fieldGroup: input.fieldGroup,
    status: 'pending',
  }).exec();
  if (existing) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'A pending correction request already exists for this field group.',
      HttpStatus.CONFLICT,
    );
  }

  return ProfileReviewRequestModel.create({
    institutionId: profile.institutionId,
    studentProfileId: profile._id,
    studentUserId: profile.userId,
    fieldGroup: input.fieldGroup,
    affectedFields: input.affectedFields,
    requestedChanges: input.requestedChanges,
    studentNote: input.studentNote ?? null,
    status: 'pending',
    reviewerId: null,
    decisionReason: null,
    decidedAt: null,
  });
}

export async function listOwnReviewRequests(studentProfileId: string) {
  return ProfileReviewRequestModel.find({
    studentProfileId: new Types.ObjectId(studentProfileId),
  })
    .sort({ createdAt: -1 })
    .lean()
    .exec();
}

export async function listPendingReviewRequests(institutionId: string) {
  return ProfileReviewRequestModel.find({
    institutionId: new Types.ObjectId(institutionId),
    status: 'pending',
  })
    .sort({ createdAt: 1 })
    .lean()
    .exec();
}

/**
 * Admin decides on a review request.
 * On approval: applies requestedChanges to the profile and bumps version.
 * On rejection: nothing changes on the profile.
 */
export async function decideReviewRequest(
  institutionId: string,
  requestId: string,
  reviewerUserId: string,
  input: { decision: 'approved' | 'rejected'; decisionReason: string },
): Promise<HydratedDocument<ProfileReviewRequestDocument>> {
  const request = await ProfileReviewRequestModel.findOne({
    _id: new Types.ObjectId(requestId),
    institutionId: new Types.ObjectId(institutionId),
    status: 'pending',
  }).exec();
  if (!request) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Review request not found.', HttpStatus.NOT_FOUND);
  }

  const profile = await StudentProfileModel.findById(request.studentProfileId).exec();
  if (!profile) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Profile not found.', HttpStatus.NOT_FOUND);
  }

  if (input.decision === 'approved') {
    // Apply changes under the field group
    const updates: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(request.requestedChanges)) {
      updates[`${request.fieldGroup}.${key}`] = value;
    }
    updates.profileVersion = profile.profileVersion + 1;
    await StudentProfileModel.updateOne({ _id: profile._id }, { $set: updates }).exec();

    // Refresh the verification record to mark these fields as verified with the new values
    await StudentVerificationModel.findOneAndUpdate(
      { studentProfileId: profile._id, fieldGroup: request.fieldGroup },
      {
        $set: {
          verifiedFields: request.affectedFields,
          verifiedBy: new Types.ObjectId(reviewerUserId),
          status: 'verified',
          reason: `Corrected: ${input.decisionReason}`,
          verifiedAt: new Date(),
        },
      },
    ).exec();
  }

  request.status = input.decision;
  request.reviewerId = new Types.ObjectId(reviewerUserId);
  request.decisionReason = input.decisionReason;
  request.decidedAt = new Date();
  await request.save();
  return request;
}