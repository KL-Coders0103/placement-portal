import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validateBody } from '../../middleware/validate.js';
import {
  transitionApplicationSchema,
  assignReviewerSchema,
} from '../../modules/applications/application.schemas.js';
import {
  listInstitutionApplications,
  getApplicationTimeline,
  transitionApplication,
  assignReviewer,
} from '../../modules/applications/application.service.js';
import { ApplicationModel } from '../../modules/applications/application.model.js';
import { toAdminApplicationDTO } from '../../modules/applications/application-dto.js';
import { recordAudit } from '../../lib/audit.js';

export function adminApplicationsRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requirePermission('applications.read' as never)];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const opportunityId = typeof req.query.opportunityId === 'string' ? req.query.opportunityId : undefined;
      const apps = await listInstitutionApplications(institutionId, opportunityId);
      res.json({
        success: true,
        data: { applications: apps.map(toAdminApplicationDTO) },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const application = await ApplicationModel.findOne({
        _id: new Types.ObjectId(id),
        institutionId: new Types.ObjectId(institutionId),
      }).exec();
      if (!application) {
        throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Application not found.', HttpStatus.NOT_FOUND);
      }
      const timeline = await getApplicationTimeline(id);
      res.json({
        success: true,
        data: { application: toAdminApplicationDTO(application), timeline },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:id/transitions',
    ...guard,
    requirePermission('applications.transition' as never),
    validateBody(transitionApplicationSchema),
    async (req, res, next) => {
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
        const application = await transitionApplication(id, institutionId, userId, req.membership?.role ?? 'unknown', req.body);
        await recordAudit(req, {
          action: `application.transition.${req.body.toStatus}`,
          resourceType: 'application',
          resourceId: id,
          outcome: 'success',
          reason: req.body.reason ?? null,
        });
        res.json({
          success: true,
          data: { application: toAdminApplicationDTO(application) },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/assign-reviewer',
    ...guard,
    requirePermission('applications.assign' as never),
    validateBody(assignReviewerSchema),
    async (req, res, next) => {
      try {
        const institutionId = String(req.membership?.institutionId ?? '');
        const id = req.params.id;
        if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
          throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
        }
        const application = await assignReviewer(id, institutionId, req.body.reviewerUserId);
        await recordAudit(req, {
          action: 'application.assign_reviewer',
          resourceType: 'application',
          resourceId: id,
          outcome: 'success',
          reason: `reviewer=${req.body.reviewerUserId}`,
        });
        res.json({
          success: true,
          data: { application: toAdminApplicationDTO(application) },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}