import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requireActiveCompany } from '../../middleware/requireActiveCompany.js';
import { validateBody } from '../../middleware/validate.js';
import {
  createOfferSchema,
  revokeOfferSchema,
} from '../../modules/offers/offer.schemas.js';
import {
  createOffer,
  issueOffer,
  revokeOffer,
  listCompanyOffers,
} from '../../modules/offers/offer.service.js';
import { toFullOfferDTO } from '../../modules/offers/offer-dto.js';
import { recordAudit } from '../../lib/audit.js';

export function employerOffersRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requireActiveCompany()];

  // GET /employer/offers
  router.get('/offers', ...guard, async (req, res, next) => {
    try {
      const companyId = String(req.membership?.companyId ?? '');
      const offers = await listCompanyOffers(companyId);
      res.json({
        success: true,
        data: { offers: offers.map(toFullOfferDTO) },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /employer/applications/:applicationId/offers
  router.post(
    '/applications/:applicationId/offers',
    ...guard,
    validateBody(createOfferSchema),
    async (req, res, next) => {
      try {
        const companyId = String(req.membership?.companyId ?? '');
        const userId = req.auth?.sub;
        if (!userId) {
          throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
        }
        const appId = req.params.applicationId;
        if (typeof appId !== 'string' || !Types.ObjectId.isValid(appId)) {
          throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid application id.', HttpStatus.BAD_REQUEST);
        }
        const { ApplicationModel } = await import('../../modules/applications/application.model.js');
        const app = await ApplicationModel.findById(new Types.ObjectId(appId)).lean();
        if (!app) {
          throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Application not found.', HttpStatus.NOT_FOUND);
        }
        const offer = await createOffer(companyId, String(app.institutionId), userId, appId, req.body);
        await recordAudit(req, {
          action: 'offer.create',
          resourceType: 'offer',
          resourceId: String(offer._id),
          outcome: 'success',
        });
        res.status(HttpStatus.CREATED).json({
          success: true,
          data: { offer: toFullOfferDTO(offer) },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // POST /employer/offers/:id/issue
  router.post('/offers/:id/issue', ...guard, async (req, res, next) => {
    try {
      const companyId = String(req.membership?.companyId ?? '');
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const offer = await issueOffer(companyId, id, userId);
      await recordAudit(req, {
        action: 'offer.issue',
        resourceType: 'offer',
        resourceId: id,
        outcome: 'success',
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

  // POST /employer/offers/:id/revoke
  router.post('/offers/:id/revoke', ...guard, validateBody(revokeOfferSchema), async (req, res, next) => {
    try {
      const companyId = String(req.membership?.companyId ?? '');
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const offer = await revokeOffer(id, userId, { companyId }, req.body.reason);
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