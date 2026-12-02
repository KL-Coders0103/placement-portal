import { Router } from 'express';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requireOwnStudentProfile } from '../../middleware/requireOwnStudentProfile.js';
import { validateBody } from '../../middleware/validate.js';
import { createReviewRequestSchema } from '../../modules/students/profile-review-request.schemas.js';
import {
  createReviewRequest,
  listOwnReviewRequests,
} from '../../modules/students/profile-review-request.service.js';
import { recordAudit } from '../../lib/audit.js';

export function studentReviewRequestsRouter(): Router {
  const router = Router();

  /**
   * GET /student/profile/review-requests — own requests.
   */
  router.get(
    '/',
    requireAuth,
    requireMembership(),
    requireOwnStudentProfile(),
    async (req, res, next) => {
      try {
        const profile = req.studentProfile!;
        const requests = await listOwnReviewRequests(String(profile._id));
        res.json({
          success: true,
          data: { requests },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  /**
   * POST /student/profile/review-requests — create a correction request.
   */
  router.post(
    '/',
    requireAuth,
    requireMembership(),
    requireOwnStudentProfile(),
    validateBody(createReviewRequestSchema),
    async (req, res, next) => {
      try {
        const userId = req.auth?.sub;
        const profile = req.studentProfile!;
        if (!userId) {
          throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
        }
        const created = await createReviewRequest(
          String(profile.institutionId),
          String(profile._id),
          userId,
          req.body,
        );
        await recordAudit(req, {
          action: 'profileReviewRequest.create',
          resourceType: 'profileReviewRequest',
          resourceId: String(created._id),
          outcome: 'success',
        });
        res.status(HttpStatus.CREATED).json({
          success: true,
          data: { request: created.toObject() },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}