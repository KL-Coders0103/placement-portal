import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requireOwnStudentProfile } from '../../middleware/requireOwnStudentProfile.js';
import { validateBody } from '../../middleware/validate.js';
import { candidateResponseSchema } from '../../modules/interviews/interview.schemas.js';
import { listOwnApplications } from '../../modules/applications/application.service.js';
import {
  listApplicationInterviews,
  candidateRespond,
} from '../../modules/interviews/interview.service.js';
import { recordAudit } from '../../lib/audit.js';

export function studentInterviewsRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requireOwnStudentProfile()];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const profile = req.studentProfile!;
      const applications = await listOwnApplications(profile);
      const allInterviews = [];
      for (const app of applications) {
        const interviews = await listApplicationInterviews(String(app._id));
        for (const interview of interviews) {
          allInterviews.push({
            ...interview,
            applicationStatus: app.currentStatus,
          });
        }
      }
      allInterviews.sort((a, b) => new Date(b.scheduledStartAt).getTime() - new Date(a.scheduledStartAt).getTime());
      res.json({ success: true, data: { interviews: allInterviews }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/respond', ...guard, validateBody(candidateResponseSchema), async (req, res, next) => {
    try {
      const profile = req.studentProfile!;
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      // Verify the interview belongs to one of this student's applications
      const applications = await listOwnApplications(profile);
      const appIds = applications.map((a) => String(a._id));

      const { InterviewModel } = await import('../../modules/interviews/interview.model.js');
      const interview = await InterviewModel.findById(new Types.ObjectId(id)).lean().exec();
      if (!interview || !appIds.includes(String(interview.applicationId))) {
        throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Interview not found.', HttpStatus.NOT_FOUND);
      }

      const updated = await candidateRespond(String(interview.applicationId), id, req.body);
      await recordAudit(req, {
        action: `interview.respond.${req.body.response}`,
        resourceType: 'interview',
        resourceId: id,
        outcome: 'success',
        reason: req.body.reason ?? null,
      });
      res.json({ success: true, data: { interview: updated.toObject() }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}