import { Router } from 'express';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requireOwnStudentProfile } from '../../middleware/requireOwnStudentProfile.js';
import { validateBody } from '../../middleware/validate.js';
import { updateStudentProfileSchema } from '../../modules/students/student-profile.schemas.js';
import {
  getOwnProfile,
  updateOwnProfile,
  getRecruiterVisibleProfile,
  getVerifications,
} from '../../modules/students/student-profile.service.js';
import { computeCompleteness } from '../../modules/students/profile-completeness.service.js';
import { getActivePolicy } from '../../modules/policies/policy.service.js';

export function studentProfileRouter(): Router {
  const router = Router();

  router.get('/', requireAuth, requireMembership(), async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      const membership = req.membership;
      if (!userId || !membership) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      if (membership.scope !== 'institution' || membership.role !== 'student') {
        throw new AppError(ErrorCode.FORBIDDEN, 'Students only.', HttpStatus.FORBIDDEN);
      }
      if (!membership.institutionId) {
        throw new AppError(ErrorCode.FORBIDDEN, 'Institution context required.', HttpStatus.FORBIDDEN);
      }
      const profile = await getOwnProfile(
        userId,
        String(membership.institutionId),
        String(membership._id),
      );
      const verifications = await getVerifications(String(profile._id));
      res.json({
        success: true,
        data: { profile: profile.toObject(), verifications },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/',
    requireAuth,
    requireMembership(),
    requireOwnStudentProfile(),
    validateBody(updateStudentProfileSchema),
    async (req, res, next) => {
      try {
        const profile = req.studentProfile!;
        const updated = await updateOwnProfile(String(profile._id), req.body);
        res.json({
          success: true,
          data: { profile: updated.toObject() },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/preview',
    requireAuth,
    requireMembership(),
    requireOwnStudentProfile(),
    async (req, res, next) => {
      try {
        const profile = req.studentProfile!;
        const preview = await getRecruiterVisibleProfile(profile, String(profile.institutionId));
        res.json({
          success: true,
          data: { preview },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  /**
   * GET /student/profile/completeness — profile completeness breakdown.
   */
  router.get(
    '/completeness',
    requireAuth,
    requireMembership(),
    requireOwnStudentProfile(),
    async (req, res, next) => {
      try {
        const profile = req.studentProfile!;
        const policy = await getActivePolicy(String(profile.institutionId));
        const completeness = computeCompleteness(profile.toObject(), policy);
        res.json({
          success: true,
          data: { completeness },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}