import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requireOwnStudentProfile } from '../../middleware/requireOwnStudentProfile.js';
import { validateBody } from '../../middleware/validate.js';
import {
  submitApplicationSchema,
  withdrawApplicationSchema,
} from '../../modules/applications/application.schemas.js';
import {
  submitApplication,
  withdrawApplication,
  listOwnApplications,
  getOwnApplication,
  getApplicationTimeline,
} from '../../modules/applications/application.service.js';
import { toStudentApplicationDTO } from '../../modules/applications/application-dto.js';
import { recordAudit } from '../../lib/audit.js';

export function studentApplicationsRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requireOwnStudentProfile()];

  // POST /student/opportunities/:id/applications
  router.post(
    '/opportunities/:id/applications',
    ...guard,
    validateBody(submitApplicationSchema),
    async (req, res, next) => {
      try {
        const profile = req.studentProfile!;
        const id = req.params.id;
        if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
          throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
        }
        const application = await submitApplication(profile, id, req.body);
        await recordAudit(req, {
          action: 'application.submit',
          resourceType: 'application',
          resourceId: String(application._id),
          outcome: 'success',
        });
        res.status(HttpStatus.CREATED).json({
          success: true,
          data: { application: toStudentApplicationDTO(application) },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // GET /student/applications
  router.get('/applications', ...guard, async (req, res, next) => {
    try {
      const profile = req.studentProfile!;
      const applications = await listOwnApplications(profile);
      res.json({
        success: true,
        data: { applications: applications.map(toStudentApplicationDTO) },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /student/applications/:id
  router.get('/applications/:id', ...guard, async (req, res, next) => {
    try {
      const profile = req.studentProfile!;
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const application = await getOwnApplication(profile, id);
      const timeline = await getApplicationTimeline(id);
      const visibleEvents = timeline.filter(
        (e) => e.visibility === 'candidate_visible' || e.toStatus !== 'UNDER_REVIEW',
      );
      res.json({
        success: true,
        data: {
          application: toStudentApplicationDTO(application),
          timeline: visibleEvents,
        },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /student/applications/:id/withdraw
  router.post(
    '/applications/:id/withdraw',
    ...guard,
    validateBody(withdrawApplicationSchema),
    async (req, res, next) => {
      try {
        const profile = req.studentProfile!;
        const id = req.params.id;
        if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
          throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
        }
        const application = await withdrawApplication(profile, id, req.body.reason ?? null);
        await recordAudit(req, {
          action: 'application.withdraw',
          resourceType: 'application',
          resourceId: String(application._id),
          outcome: 'success',
        });
        res.json({
          success: true,
          data: { application: toStudentApplicationDTO(application) },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}