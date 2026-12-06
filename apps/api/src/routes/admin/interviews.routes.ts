import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validateBody } from '../../middleware/validate.js';
import { scheduleInterviewSchema, rescheduleInterviewSchema, recordAttendanceSchema } from '../../modules/interviews/interview.schemas.js';
import {
  listInstitutionInterviews,
  scheduleInterview,
  rescheduleInterview,
  recordAttendance,
} from '../../modules/interviews/interview.service.js';
import { recordAudit } from '../../lib/audit.js';

export function adminInterviewsRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requirePermission('interviews.manage' as never)];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const interviews = await listInstitutionInterviews(institutionId);
      res.json({ success: true, data: { interviews }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', ...guard, validateBody(scheduleInterviewSchema), async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const interview = await scheduleInterview(institutionId, userId, req.body);
      await recordAudit(req, {
        action: 'interview.schedule',
        resourceType: 'interview',
        resourceId: String(interview._id),
        outcome: 'success',
      });
      res.status(HttpStatus.CREATED).json({ success: true, data: { interview: interview.toObject() }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/reschedule', ...guard, validateBody(rescheduleInterviewSchema), async (req, res, next) => {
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
      const interview = await rescheduleInterview(institutionId, id, userId, req.body);
      await recordAudit(req, {
        action: 'interview.reschedule',
        resourceType: 'interview',
        resourceId: id,
        outcome: 'success',
        reason: req.body.reason,
      });
      res.json({ success: true, data: { interview: interview.toObject() }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/attendance', ...guard, validateBody(recordAttendanceSchema), async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const interview = await recordAttendance(institutionId, id, req.body);
      await recordAudit(req, {
        action: `interview.attendance.${req.body.status}`,
        resourceType: 'interview',
        resourceId: id,
        outcome: 'success',
      });
      res.json({ success: true, data: { interview: interview.toObject() }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}