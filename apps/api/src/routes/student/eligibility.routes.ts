import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requireOwnStudentProfile } from '../../middleware/requireOwnStudentProfile.js';
import { OpportunityModel } from '../../modules/opportunities/opportunity.model.js';
import { getActivePolicy } from '../../modules/policies/policy.service.js';
import {
  evaluateAndRecord,
  getLatestEvaluation,
} from '../../modules/eligibility/eligibility.service.js';

export function studentEligibilityRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requireOwnStudentProfile()];

  /**
   * GET /student/opportunities/:id/eligibility
   * Computes eligibility on-the-fly, persists the evaluation, and returns it.
   */
  router.get('/:id/eligibility', ...guard, async (req, res, next) => {
    try {
      const profile = req.studentProfile!;
      const institutionId = String(req.membership?.institutionId ?? '');
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }

      // Student can only see published opportunities
      const opportunity = await OpportunityModel.findOne({
        _id: new Types.ObjectId(id),
        institutionId: new Types.ObjectId(institutionId),
        status: 'published',
      }).exec();
      if (!opportunity) {
        throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Opportunity not found.', HttpStatus.NOT_FOUND);
      }

      const policy = await getActivePolicy(institutionId);
      const record = await evaluateAndRecord(institutionId, opportunity, profile, policy);

      res.json({
        success: true,
        data: {
          eligibility: {
            result: record.result,
            criteria: record.breakdown,
            evaluatedAt: record.createdAt,
            criteriaVersion: record.criteriaVersion,
            profileVersion: record.profileVersion,
            policyVersion: record.policyVersion,
            override: record.override,
          },
        },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /student/opportunities/:id/eligibility/latest
   * Returns the most recent evaluation without recomputing.
   */
  router.get('/:id/eligibility/latest', ...guard, async (req, res, next) => {
    try {
      const profile = req.studentProfile!;
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const latest = await getLatestEvaluation(String(profile._id), id);
      if (!latest) {
        throw new AppError(
          ErrorCode.RESOURCE_NOT_FOUND,
          'No evaluation exists yet.',
          HttpStatus.NOT_FOUND,
        );
      }
      res.json({
        success: true,
        data: {
          eligibility: {
            result: latest.result,
            criteria: latest.breakdown,
            evaluatedAt: latest.createdAt,
            criteriaVersion: latest.criteriaVersion,
            profileVersion: latest.profileVersion,
            policyVersion: latest.policyVersion,
            override: latest.override,
          },
        },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}