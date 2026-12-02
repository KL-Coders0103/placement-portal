import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validateBody } from '../../middleware/validate.js';
import { decideReviewRequestSchema } from '../../modules/students/profile-review-request.schemas.js';
import {
  listPendingReviewRequests,
  decideReviewRequest,
} from '../../modules/students/profile-review-request.service.js';
import { recordAudit } from '../../lib/audit.js';

export function adminReviewRequestsRouter(): Router {
  const router = Router();

  const guard = [
    requireAuth,
    requireMembership(),
    requirePermission('students.update_verified' as never),
  ];

  /**
   * GET /admin/profile-review-requests — pending queue for this institution.
   */
  router.get('/', ...guard, async (req, res, next) => {
    try {
      const institutionId = req.membership?.institutionId;
      if (!institutionId) {
        throw new AppError(ErrorCode.FORBIDDEN, 'Institution context required.', HttpStatus.FORBIDDEN);
      }
      const requests = await listPendingReviewRequests(String(institutionId));
      res.json({
        success: true,
        data: { requests },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /admin/profile-review-requests/:id/decision — approve or reject.
   */
  router.post(
    '/:id/decision',
    ...guard,
    validateBody(decideReviewRequestSchema),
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
        const decided = await decideReviewRequest(
          institutionId,
          id,
          reviewerId,
          req.body,
        );
        await recordAudit(req, {
          action: `profileReviewRequest.${req.body.decision}`,
          resourceType: 'profileReviewRequest',
          resourceId: id,
          outcome: 'success',
          reason: req.body.decisionReason,
        });
        res.json({
          success: true,
          data: { request: decided.toObject() },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}