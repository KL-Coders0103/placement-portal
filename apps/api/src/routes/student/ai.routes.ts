import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requireOwnStudentProfile } from '../../middleware/requireOwnStudentProfile.js';
import {
  parseResumeForStudent,
  matchSkillsForOpportunity,
  acceptSuggestion,
  rejectSuggestion,
  listOwnSuggestions,
} from '../../modules/ai/ai.service.js';
import { recordAudit } from '../../lib/audit.js';

export function studentAiRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requireOwnStudentProfile()];

  router.get('/suggestions', ...guard, async (req, res, next) => {
    try {
      const profile = req.studentProfile!;
      const suggestions = await listOwnSuggestions(String(profile._id));
      res.json({ success: true, data: { suggestions }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/resume-parse', ...guard, async (req, res, next) => {
    try {
      const profile = req.studentProfile!;
      const userId = req.auth?.sub;
      const institutionId = String(req.membership?.institutionId ?? '');
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const resumeId = req.body?.resumeId;
      if (typeof resumeId !== 'string' || !Types.ObjectId.isValid(resumeId)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'resumeId required.', HttpStatus.BAD_REQUEST);
      }
      const suggestion = await parseResumeForStudent(String(profile._id), userId, institutionId, resumeId);
      await recordAudit(req, {
        action: 'ai.resume_parse.request',
        resourceType: 'aiSuggestion',
        resourceId: String(suggestion._id),
        outcome: 'success',
      });
      res.status(HttpStatus.CREATED).json({
        success: true,
        data: { suggestion: suggestion.toObject() },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/opportunities/:id/skill-match', ...guard, async (req, res, next) => {
    try {
      const profile = req.studentProfile!;
      const userId = req.auth?.sub;
      const institutionId = String(req.membership?.institutionId ?? '');
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const oppId = req.params.id;
      if (typeof oppId !== 'string' || !Types.ObjectId.isValid(oppId)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const suggestion = await matchSkillsForOpportunity(String(profile._id), userId, institutionId, oppId);
      res.status(HttpStatus.CREATED).json({
        success: true,
        data: { suggestion: suggestion.toObject() },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/suggestions/:id/accept', ...guard, async (req, res, next) => {
    try {
      const profile = req.studentProfile!;
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const suggestion = await acceptSuggestion(id, String(profile._id), userId);
      await recordAudit(req, {
        action: 'ai.suggestion.accept',
        resourceType: 'aiSuggestion',
        resourceId: id,
        outcome: 'success',
      });
      res.json({ success: true, data: { suggestion }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/suggestions/:id/reject', ...guard, async (req, res, next) => {
    try {
      const profile = req.studentProfile!;
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const suggestion = await rejectSuggestion(id, String(profile._id), userId, req.body?.reason ?? null);
      await recordAudit(req, {
        action: 'ai.suggestion.reject',
        resourceType: 'aiSuggestion',
        resourceId: id,
        outcome: 'success',
      });
      res.json({ success: true, data: { suggestion }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}