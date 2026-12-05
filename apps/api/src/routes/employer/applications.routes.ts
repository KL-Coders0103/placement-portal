import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requireActiveCompany } from '../../middleware/requireActiveCompany.js';
import { validateBody } from '../../middleware/validate.js';
import { transitionApplicationSchema } from '../../modules/applications/application.schemas.js';
import {
  listCompanyApplications,
  getCompanyApplication,
  transitionApplication,
  getApplicationTimeline,
} from '../../modules/applications/application.service.js';
import { toRecruiterApplicationDTO } from '../../modules/applications/application-dto.js';
import { getActivePolicy } from '../../modules/policies/policy.service.js';
import { recordAudit } from '../../lib/audit.js';

/**
 * For a company-side application, the institution comes from the application
 * itself (application.institutionId) — NOT from the company membership, which
 * has institutionId: null.
 */
async function resolveVisibilityFromApplication(institutionId: string) {
  const policy = await getActivePolicy(institutionId);
  return policy?.recruiterVisibility ?? {
    canSeeContact: false,
    canSeeCgpa: true,
    canSeeBacklogs: true,
    canSeeResume: true,
  };
}

export function employerApplicationsRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requireActiveCompany()];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const companyId = String(req.membership?.companyId ?? '');
      const opportunityId = typeof req.query.opportunityId === 'string' ? req.query.opportunityId : undefined;
      const apps = await listCompanyApplications(companyId, opportunityId);

      // Determine visibility from the first application's institution.
      // All applications for one company's opportunities belong to the same institution.
      const firstApp = apps[0];
      const visibility = firstApp
        ? await resolveVisibilityFromApplication(String(firstApp.institutionId))
        : { canSeeContact: false, canSeeCgpa: true, canSeeBacklogs: true, canSeeResume: true };

      res.json({
        success: true,
        data: { applications: apps.map((a) => toRecruiterApplicationDTO(a, visibility)) },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', ...guard, async (req, res, next) => {
    try {
      const companyId = String(req.membership?.companyId ?? '');
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const application = await getCompanyApplication(companyId, id);
      const visibility = await resolveVisibilityFromApplication(String(application.institutionId));
      const timeline = await getApplicationTimeline(id);
      const visibleEvents = timeline.filter((e) => e.visibility === 'candidate_visible');
      res.json({
        success: true,
        data: {
          application: toRecruiterApplicationDTO(application, visibility),
          timeline: visibleEvents,
        },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:id/transitions',
    ...guard,
    validateBody(transitionApplicationSchema),
    async (req, res, next) => {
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

        const application = await getCompanyApplication(companyId, id);

        const updated = await transitionApplication(
          id,
          String(application.institutionId),
          userId,
          'recruiter',
          req.body,
        );

        await recordAudit(req, {
          action: `application.recruiter_transition.${req.body.toStatus}`,
          resourceType: 'application',
          resourceId: id,
          outcome: 'success',
          reason: req.body.reason ?? null,
        });

        const visibility = await resolveVisibilityFromApplication(String(application.institutionId));
        res.json({
          success: true,
          data: { application: toRecruiterApplicationDTO(updated, visibility) },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}