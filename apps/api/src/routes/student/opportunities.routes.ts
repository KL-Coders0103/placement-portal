import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requireOwnStudentProfile } from '../../middleware/requireOwnStudentProfile.js';
import {
  listStudentOpportunities,
  getStudentOpportunity,
} from '../../modules/opportunities/opportunity.service.js';

export function studentOpportunitiesRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requireOwnStudentProfile()];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const cohortId = req.studentProfile?.academic.cohortId
        ? String(req.studentProfile.academic.cohortId)
        : null;
      const items = await listStudentOpportunities(institutionId, cohortId);
      res.json({
        success: true,
        data: { opportunities: items },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const cohortId = req.studentProfile?.academic.cohortId
        ? String(req.studentProfile.academic.cohortId)
        : null;
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const opp = await getStudentOpportunity(institutionId, cohortId, id);
      res.json({
        success: true,
        data: { opportunity: opp },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}