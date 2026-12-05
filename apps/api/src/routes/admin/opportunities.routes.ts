import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validateBody } from '../../middleware/validate.js';
import { reviewDecisionSchema } from '../../modules/opportunities/opportunity.schemas.js';
import {
  listPendingOpportunities,
  listAllInstitutionOpportunities,
  reviewOpportunity,
  publishOpportunity,
  changeOpportunityStatus,
} from '../../modules/opportunities/opportunity.service.js';
import { recordAudit } from '../../lib/audit.js';

export function adminOpportunitiesRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requirePermission('opportunities.approve' as never)];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const items = status
        ? await listAllInstitutionOpportunities(institutionId, status)
        : await listPendingOpportunities(institutionId);
      res.json({
        success: true,
        data: { opportunities: items },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:id/decision',
    ...guard,
    validateBody(reviewDecisionSchema),
    async (req, res, next) => {
      try {
        const institutionId = String(req.membership?.institutionId ?? '');
        const reviewerId = req.auth?.sub;
        if (!reviewerId) {
          throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
        }
        const id = req.params.id;
        if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
          throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
        }
        const opp = await reviewOpportunity(
          institutionId,
          id,
          reviewerId,
          req.body.decision,
          req.body.comments ?? null,
        );
        await recordAudit(req, {
          action: `opportunity.review.${req.body.decision}`,
          resourceType: 'opportunity',
          resourceId: id,
          outcome: 'success',
          reason: req.body.comments ?? null,
        });
        res.json({
          success: true,
          data: { opportunity: opp.toObject() },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post('/:id/publish', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const opp = await publishOpportunity(institutionId, id);
      await recordAudit(req, {
        action: 'opportunity.publish',
        resourceType: 'opportunity',
        resourceId: id,
        outcome: 'success',
      });
      res.json({
        success: true,
        data: { opportunity: opp.toObject() },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/status', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const targetStatus = req.body?.status;
      if (targetStatus !== 'paused' && targetStatus !== 'published' && targetStatus !== 'closed') {
        throw new AppError(
          ErrorCode.VALIDATION_ERROR,
          'status must be paused, published, or closed.',
          HttpStatus.BAD_REQUEST,
        );
      }
      const opp = await changeOpportunityStatus(institutionId, id, targetStatus);
      await recordAudit(req, {
        action: `opportunity.${targetStatus}`,
        resourceType: 'opportunity',
        resourceId: id,
        outcome: 'success',
      });
      res.json({
        success: true,
        data: { opportunity: opp.toObject() },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}