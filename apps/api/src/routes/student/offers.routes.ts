import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requireOwnStudentProfile } from '../../middleware/requireOwnStudentProfile.js';
import { validateBody } from '../../middleware/validate.js';
import { respondToOfferSchema } from '../../modules/offers/offer.schemas.js';
import {
  listStudentOffers,
  getStudentOffer,
  respondToOffer,
} from '../../modules/offers/offer.service.js';
import { toFullOfferDTO } from '../../modules/offers/offer-dto.js';
import { recordAudit } from '../../lib/audit.js';

export function studentOffersRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requireOwnStudentProfile()];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const offers = await listStudentOffers(userId);
      res.json({
        success: true,
        data: { offers: offers.map(toFullOfferDTO) },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', ...guard, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const offer = await getStudentOffer(userId, id);
      res.json({
        success: true,
        data: { offer: toFullOfferDTO(offer) },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/respond', ...guard, validateBody(respondToOfferSchema), async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const offer = await respondToOffer(userId, id, req.body.response, req.body.reason ?? null, userId);
      await recordAudit(req, {
        action: `offer.${req.body.response}`,
        resourceType: 'offer',
        resourceId: id,
        outcome: 'success',
        reason: req.body.reason ?? null,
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