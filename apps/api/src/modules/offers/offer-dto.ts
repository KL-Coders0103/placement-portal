import type { OfferDocument } from './offer.model.js';

/**
 * Full offer DTO — for company, admin, and the owning student.
 * Includes compensation.
 */
export function toFullOfferDTO(offer: OfferDocument) {
  return {
    id: String(offer._id),
    applicationId: String(offer.applicationId),
    roleTitle: offer.roleTitle,
    compensation: offer.compensation,
    joiningDate: offer.joiningDate,
    location: offer.location,
    documentObjectKey: offer.documentObjectKey,
    status: offer.status,
    statusVersion: offer.statusVersion,
    issuedAt: offer.issuedAt,
    expiresAt: offer.expiresAt,
    respondedAt: offer.respondedAt,
    revokedAt: offer.revokedAt,
    revokedReason: offer.revokedReason,
    declinedReason: offer.declinedReason,
    createdAt: offer.createdAt,
  };
}