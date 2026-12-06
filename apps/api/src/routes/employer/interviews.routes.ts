import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requireActiveCompany } from '../../middleware/requireActiveCompany.js';
import { validateBody } from '../../middleware/validate.js';
import { recordAttendanceSchema } from '../../modules/interviews/interview.schemas.js';
import {
  listCompanyInterviews,
  getCompanyInterview,
  recordAttendance,
} from '../../modules/interviews/interview.service.js';
import { recordAudit } from '../../lib/audit.js';

export function employerInterviewsRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requireActiveCompany()];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const companyId = String(req.membership?.companyId ?? '');
      const interviews = await listCompanyInterviews(companyId);
      res.json({ success: true, data: { interviews }, meta: { requestId: req.requestId ?? 'unknown' } });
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
      const interview = await getCompanyInterview(companyId, id);
      res.json({ success: true, data: { interview: interview.toObject() }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/attendance', ...guard, validateBody(recordAttendanceSchema), async (req, res, next) => {
    try {
      const companyId = String(req.membership?.companyId ?? '');
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const interview = await getCompanyInterview(companyId, id);
      const updated = await recordAttendance(String(interview.institutionId), id, req.body);
      await recordAudit(req, {
        action: `interview.employer_attendance.${req.body.status}`,
        resourceType: 'interview',
        resourceId: id,
        outcome: 'success',
      });
      res.json({ success: true, data: { interview: updated.toObject() }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}