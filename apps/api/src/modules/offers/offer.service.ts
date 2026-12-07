import { Types, type HydratedDocument } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { OfferModel, type OfferDocument } from './offer.model.js';
import { ApplicationModel } from '../applications/application.model.js';
import { ApplicationStatusEventModel } from '../applications/application-status-event.model.js';
import { OpportunityModel } from '../opportunities/opportunity.model.js';
import { StudentProfileModel } from '../students/student-profile.model.js';
import { PlacementOutcomeModel } from '../placements/placement-outcome.model.js';
import { getActivePolicy } from '../policies/policy.service.js';
import type { CreateOfferInput } from './offer.schemas.js';
import { notify } from '../notifications/notification.service.js';
import { randomUUID } from 'node:crypto';
import { presignUpload, headObject } from '../../lib/storage.js';


/**
 * Lazily expire an offer if it's past `expiresAt` and still 'issued'.
 * Returns the (possibly updated) offer.
 */
async function applyExpiry(offer: HydratedDocument<OfferDocument>): Promise<HydratedDocument<OfferDocument>> {
  if (offer.status === 'issued' && offer.expiresAt < new Date()) {
    const updated = await OfferModel.findOneAndUpdate(
      { _id: offer._id, status: 'issued' },
      { $set: { status: 'expired', respondedAt: new Date() }, $inc: { statusVersion: 1 } },
      { new: true },
    ).exec();
    if (updated) return updated;
  }
  return offer;
}

/**
 * Create a draft offer for an application.
 * Requires the application to be at SHORTLISTED or INTERVIEW or OFFERED stage.
 */
export async function createOffer(
  companyId: string,
  institutionId: string,
  userId: string,
  applicationId: string,
  input: CreateOfferInput,
): Promise<HydratedDocument<OfferDocument>> {
  if (input.expiresAt <= new Date()) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'Offer expiry must be in the future.',
      HttpStatus.BAD_REQUEST,
    );
  }

  const application = await ApplicationModel.findOne({
    _id: new Types.ObjectId(applicationId),
    companyId: new Types.ObjectId(companyId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (!application) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Application not found.', HttpStatus.NOT_FOUND);
  }

  // No existing active offer for this application
  const existing = await OfferModel.findOne({
    applicationId: application._id,
    status: { $in: ['draft', 'issued'] },
  }).exec();
  if (existing) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'An active offer already exists for this application.',
      HttpStatus.CONFLICT,
    );
  }

  return OfferModel.create({
    institutionId: application.institutionId,
    companyId: application.companyId,
    applicationId: application._id,
    studentUserId: application.studentUserId,
    roleTitle: input.roleTitle,
    compensation: input.compensation,
    joiningDate: input.joiningDate ?? null,
    location: input.location ?? null,
    documentObjectKey: input.documentObjectKey ?? null,
    status: 'draft',
    statusVersion: 1,
    issuedAt: null,
    expiresAt: input.expiresAt,
    respondedAt: null,
    revokedAt: null,
    revokedReason: null,
    declinedReason: null,
    createdBy: new Types.ObjectId(userId),
  });
}

/**
 * Issue a draft offer — becomes visible to the student.
 * Also transitions the application to OFFERED (not ACCEPTED).
 */
export async function issueOffer(
  companyId: string,
  offerId: string,
  actorUserId: string,
): Promise<HydratedDocument<OfferDocument>> {
  // First load the offer and verify it belongs to this company
  const existing = await OfferModel.findOne({
    _id: new Types.ObjectId(offerId),
    companyId: new Types.ObjectId(companyId),
  }).exec();
    console.log('[DEBUG issueOffer] companyId from request:', companyId, 'offerId:', offerId);
  if (!existing) {
    console.log('[DEBUG issueOffer] no offer found with this companyId');
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Offer not found.', HttpStatus.NOT_FOUND);
  }
  if (existing.status !== 'draft') {
    throw new AppError(
      ErrorCode.INVALID_TRANSITION,
      `Cannot issue offer from status ${existing.status}.`,
      HttpStatus.CONFLICT,
    );
  }

  const offer = await OfferModel.findOneAndUpdate(
    { _id: existing._id, status: 'draft' },
    { $set: { status: 'issued', issuedAt: new Date() }, $inc: { statusVersion: 1 } },
    { new: true },
  ).exec();
  if (!offer) {
    throw new AppError(
      ErrorCode.INVALID_TRANSITION,
      'Offer could not be issued (concurrent update).',
      HttpStatus.CONFLICT,
    );
  }

  // Transition the application to OFFERED
  const application = await ApplicationModel.findOneAndUpdate(
    { _id: offer.applicationId, currentStatus: { $in: ['SHORTLISTED', 'INTERVIEW'] } },
    { $set: { currentStatus: 'OFFERED' }, $inc: { statusVersion: 1 } },
    { new: true },
  ).exec();

  if (application) {
    await ApplicationStatusEventModel.create({
      institutionId: application.institutionId,
      applicationId: application._id,
      fromStatus: 'INTERVIEW',
      toStatus: 'OFFERED',
      actorUserId: new Types.ObjectId(actorUserId),
      actorRole: 'employer',
      reason: 'Offer issued',
      visibility: 'candidate_visible',
      metadata: { offerId: String(offer._id) },
    });
  }

  void notify({
    userId: String(offer.studentUserId),
    institutionId: String(offer.institutionId),
    eventType: 'offer.issued',
    title: 'Offer received',
    body: `You have received an offer: ${offer.roleTitle}`,
    safeLink: `/student/offers/${offer._id}`,
    dedupeKey: `offer:${offer._id}:issued`,
  });

  return offer;
}

/**
 * Student accepts or declines an issued offer.
 * Accepting creates a placementOutcome record and (if policy says so)
 * rejects other applications.
 */
export async function respondToOffer(
  studentUserId: string,
  offerId: string,
  response: 'accept' | 'decline',
  reason: string | null,
  actorUserId: string,
): Promise<HydratedDocument<OfferDocument>> {
  const targetStatus = response === 'accept' ? 'accepted' : 'declined';

  // Atomic transition — only from 'issued' and only before expiresAt
  const offer = await OfferModel.findOneAndUpdate(
    {
      _id: new Types.ObjectId(offerId),
      studentUserId: new Types.ObjectId(studentUserId),
      status: 'issued',
      expiresAt: { $gt: new Date() },
    },
    {
      $set: {
        status: targetStatus,
        respondedAt: new Date(),
        declinedReason: response === 'decline' ? reason : null,
      },
      $inc: { statusVersion: 1 },
    },
    { new: true },
  ).exec();

  if (!offer) {
    // Distinguish: expired vs already responded vs not found
    const existing = await OfferModel.findOne({
      _id: new Types.ObjectId(offerId),
      studentUserId: new Types.ObjectId(studentUserId),
    }).exec();
    if (!existing) {
      throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Offer not found.', HttpStatus.NOT_FOUND);
    }
    if (existing.status === 'issued' && existing.expiresAt <= new Date()) {
      // Lazy expire
      await OfferModel.updateOne(
        { _id: existing._id, status: 'issued' },
        { $set: { status: 'expired', respondedAt: new Date() }, $inc: { statusVersion: 1 } },
      ).exec();
      throw new AppError(
        ErrorCode.INVALID_TRANSITION,
        'This offer has expired and cannot be accepted.',
        HttpStatus.CONFLICT,
      );
    }
    throw new AppError(
      ErrorCode.INVALID_TRANSITION,
      `Offer is already ${existing.status}.`,
      HttpStatus.CONFLICT,
    );
  }

  const application = await ApplicationModel.findById(offer.applicationId).exec();
  if (!application) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Application not found.', HttpStatus.NOT_FOUND);
  }

  if (response === 'accept') {
    // Transition application to ACCEPTED
    const updatedApp = await ApplicationModel.findOneAndUpdate(
      { _id: application._id, currentStatus: 'OFFERED' },
      { $set: { currentStatus: 'ACCEPTED' }, $inc: { statusVersion: 1 } },
      { new: true },
    ).exec();
    if (updatedApp) {
      await ApplicationStatusEventModel.create({
        institutionId: updatedApp.institutionId,
        applicationId: updatedApp._id,
        fromStatus: 'OFFERED',
        toStatus: 'ACCEPTED',
        actorUserId: new Types.ObjectId(actorUserId),
        actorRole: 'student',
        reason: 'Offer accepted',
        visibility: 'candidate_visible',
        metadata: { offerId: String(offer._id) },
      });

      // Create placement outcome
      const profile = await StudentProfileModel.findOne({
        userId: updatedApp.studentUserId,
        institutionId: updatedApp.institutionId,
      }).exec();
      const opportunity = await OpportunityModel.findById(updatedApp.opportunityId).exec();

      if (profile && opportunity) {
        try {
          await PlacementOutcomeModel.create({
            institutionId: updatedApp.institutionId,
            companyId: updatedApp.companyId,
            applicationId: updatedApp._id,
            offerId: offer._id,
            studentProfileId: profile._id,
            studentUserId: profile.userId,
            opportunityId: updatedApp.opportunityId,
            academicYearId: null, // populated from cohort in Phase 12
            programId: profile.academic.programId,
            departmentId: profile.academic.departmentId,
            cohortId: profile.academic.cohortId,
            graduationYear: profile.academic.graduationYear,
            roleTitle: offer.roleTitle,
            opportunityType: opportunity.type,
            compensation: offer.compensation,
            placedAt: new Date(),
            verified: false,
            verifiedAt: null,
            verifiedBy: null,
          });
        } catch (err) {
          if ((err as { code?: number }).code !== 11000) {
            // Ignore duplicate (already placed)
            throw err;
          }
        }
      }

      // If policy says accepting closes other applications, reject them
      const policy = await getActivePolicy(String(updatedApp.institutionId));
      if (policy?.applicationRules.offerAcceptanceClosesOtherApplications) {
        const otherApps = await ApplicationModel.find({
          studentUserId: updatedApp.studentUserId,
          institutionId: updatedApp.institutionId,
          _id: { $ne: updatedApp._id },
          currentStatus: { $in: ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'OFFERED'] },
        }).exec();

        for (const other of otherApps) {
          const fromStatus = other.currentStatus;
          const rejected = await ApplicationModel.findOneAndUpdate(
            { _id: other._id, currentStatus: fromStatus },
            { $set: { currentStatus: 'REJECTED' }, $inc: { statusVersion: 1 } },
            { new: true },
          ).exec();
          if (rejected) {
            await ApplicationStatusEventModel.create({
              institutionId: rejected.institutionId,
              applicationId: rejected._id,
              fromStatus,
              toStatus: 'REJECTED',
              actorUserId: new Types.ObjectId(actorUserId),
              actorRole: 'system',
              reason: 'Automatically rejected — student accepted another offer.',
              visibility: 'candidate_visible',
              metadata: { autoRejected: true, dueToOfferId: String(offer._id) },
            });
          }
        }
      }
    }
  } else {
    // Decline — leave application at OFFERED? Or reject?
    // Institution policy could apply here, but for Phase 10 we keep
    // application at OFFERED and just mark offer declined.
    // Phase 12 can add a policy-driven transition to REJECTED.
  }

  void notify({
    userId: String(offer.studentUserId),
    institutionId: String(offer.institutionId),
    eventType: response === 'accept' ? 'offer.accepted' : 'offer.declined',
    title: `Offer ${response === 'accept' ? 'accepted' : 'declined'}`,
    body: `Your offer for ${offer.roleTitle} was ${response === 'accept' ? 'accepted' : 'declined'}.`,
    safeLink: `/student/offers/${offer._id}`,
    dedupeKey: `offer:${offer._id}:${response}`,
  });

  return offer;
}

/**
 * Revoke an issued offer (company or admin).
 */
export async function revokeOffer(
  offerId: string,
  actorUserId: string,
  scope: { companyId?: string; institutionId?: string },
  reason: string,
): Promise<HydratedDocument<OfferDocument>> {
  const filter: Record<string, unknown> = {
    _id: new Types.ObjectId(offerId),
    status: 'issued',
  };
  if (scope.companyId) filter.companyId = new Types.ObjectId(scope.companyId);
  if (scope.institutionId) filter.institutionId = new Types.ObjectId(scope.institutionId);

  const offer = await OfferModel.findOneAndUpdate(
    filter,
    {
      $set: { status: 'revoked', revokedAt: new Date(), revokedReason: reason },
      $inc: { statusVersion: 1 },
    },
    { new: true },
  ).exec();
  if (!offer) {
    throw new AppError(
      ErrorCode.INVALID_TRANSITION,
      'Offer not found or not in issued status.',
      HttpStatus.CONFLICT,
    );
  }

  // Return application to INTERVIEW status
  const application = await ApplicationModel.findOneAndUpdate(
    { _id: offer.applicationId, currentStatus: 'OFFERED' },
    { $set: { currentStatus: 'INTERVIEW' }, $inc: { statusVersion: 1 } },
    { new: true },
  ).exec();

  if (application) {
    await ApplicationStatusEventModel.create({
      institutionId: application.institutionId,
      applicationId: application._id,
      fromStatus: 'OFFERED',
      toStatus: 'INTERVIEW',
      actorUserId: new Types.ObjectId(actorUserId),
      actorRole: scope.companyId ? 'employer' : 'admin',
      reason: `Offer revoked: ${reason}`,
      visibility: 'candidate_visible',
      metadata: { offerId: String(offer._id) },
    });
  }

  return offer;
}

// ── Queries ────────────────────────────────────────────

export async function listCompanyOffers(companyId: string) {
  const offers = await OfferModel.find({ companyId: new Types.ObjectId(companyId) })
    .sort({ createdAt: -1 })
    .exec();
  return Promise.all(offers.map((o) => applyExpiry(o)));
}

export async function listStudentOffers(studentUserId: string) {
  // Students must NOT see draft offers — those are still being prepared
  // by the recruiter. Only issued (or later) statuses are visible.
  const offers = await OfferModel.find({
    studentUserId: new Types.ObjectId(studentUserId),
    status: { $in: ['issued', 'accepted', 'declined', 'revoked', 'expired'] },
  })
    .sort({ createdAt: -1 })
    .exec();
  return Promise.all(offers.map((o) => applyExpiry(o)));
}

export async function getStudentOffer(studentUserId: string, offerId: string) {
  const offer = await OfferModel.findOne({
    _id: new Types.ObjectId(offerId),
    studentUserId: new Types.ObjectId(studentUserId),
    status: { $in: ['issued', 'accepted', 'declined', 'revoked', 'expired'] },
  }).exec();
  if (!offer) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Offer not found.', HttpStatus.NOT_FOUND);
  }
  return applyExpiry(offer);
}

export async function listInstitutionOffers(institutionId: string) {
  const offers = await OfferModel.find({ institutionId: new Types.ObjectId(institutionId) })
    .sort({ createdAt: -1 })
    .exec();
  return Promise.all(offers.map((o) => applyExpiry(o)));
}

/**
 * Generate a presigned upload URL for an offer letter PDF.
 * Company owner or admin can attach a document to a draft offer.
 */
export async function createOfferDocumentUploadIntent(
  companyId: string,
  offerId: string,
): Promise<{ objectKey: string; uploadUrl: string; expiresIn: number }> {
  const offer = await OfferModel.findOne({
    _id: new Types.ObjectId(offerId),
    companyId: new Types.ObjectId(companyId),
    status: 'draft',
  }).exec();
  if (!offer) {
    throw new AppError(
      ErrorCode.RESOURCE_NOT_FOUND,
      'Offer not found or not in draft status.',
      HttpStatus.NOT_FOUND,
    );
  }

  const objectKey = `offers/${companyId}/${offerId}/${randomUUID()}.pdf`;
  const uploadUrl = await presignUpload(objectKey, 'application/pdf', 5 * 1024 * 1024);
  return { objectKey, uploadUrl, expiresIn: 300 };
}

export async function attachOfferDocument(
  companyId: string,
  offerId: string,
  objectKey: string,
): Promise<HydratedDocument<OfferDocument>> {
  const expectedPrefix = `offers/${companyId}/${offerId}/`;
  if (!objectKey.startsWith(expectedPrefix)) {
    throw new AppError(ErrorCode.FORBIDDEN, 'Invalid object key.', HttpStatus.FORBIDDEN);
  }
  const head = await headObject(objectKey);
  if (!head) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'File not uploaded.', HttpStatus.BAD_REQUEST);
  }
  if (head.size > 5 * 1024 * 1024) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'File exceeds 5 MB.', HttpStatus.BAD_REQUEST);
  }

  const updated = await OfferModel.findOneAndUpdate(
    {
      _id: new Types.ObjectId(offerId),
      companyId: new Types.ObjectId(companyId),
      status: 'draft',
    },
    { $set: { documentObjectKey: objectKey } },
    { new: true },
  ).exec();
  if (!updated) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Offer not found.', HttpStatus.NOT_FOUND);
  }
  return updated;
}