import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validateBody } from '../../middleware/validate.js';
import { revokeOfferSchema } from '../../modules/offers/offer.schemas.js';
import { listInstitutionOffers, revokeOffer } from '../../modules/offers/offer.service.js';
import { toFullOfferDTO } from '../../modules/offers/offer-dto.js';
import { recordAudit } from '../../lib/audit.js';

export function adminOffersRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requirePermission('offers.issue' as never)];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const offers = await listInstitutionOffers(institutionId);
      res.json({
        success: true,
        data: { offers: offers.map(toFullOfferDTO) },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/revoke', ...guard, validateBody(revokeOfferSchema), async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const offer = await revokeOffer(id, userId, { institutionId }, req.body.reason);
      await recordAudit(req, {
        action: 'offer.revoke',
        resourceType: 'offer',
        resourceId: id,
        outcome: 'success',
        reason: req.body.reason,
      });
      res.json({
        success: true,
        data: { offer: toFullOfferDTO(offer) },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}