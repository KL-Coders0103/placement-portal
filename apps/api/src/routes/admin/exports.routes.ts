import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validateBody } from '../../middleware/validate.js';
import { createExportSchema } from '../../modules/reports/export.schemas.js';
import {
  createExportJob,
  getExportJob,
  listExportJobs,
} from '../../modules/reports/export.service.js';
import { recordAudit } from '../../lib/audit.js';

export function adminExportsRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requirePermission('exports.create' as never)];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const jobs = await listExportJobs(institutionId);
      res.json({ success: true, data: { exports: jobs }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', ...guard, validateBody(createExportSchema), async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const job = await createExportJob(institutionId, userId, req.body);
      await recordAudit(req, {
        action: 'export.create',
        resourceType: 'exportJob',
        resourceId: String(job._id),
        outcome: 'success',
        reason: `reportType=${req.body.reportType} fields=${req.body.fields.join(',')}`,
      });
      res.status(HttpStatus.CREATED).json({
        success: true,
        data: { export: job.toObject() },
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
      const result = await getExportJob(institutionId, id);
      if (result.downloadUrl) {
        await recordAudit(req, {
          action: 'export.download',
          resourceType: 'exportJob',
          resourceId: id,
          outcome: 'success',
        });
      }
      res.json({
        success: true,
        data: result,
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}