import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validateBody } from '../../middleware/validate.js';
import { advanceCandidateSchema } from '../../modules/drives/drive.schemas.js';
import {
  listInstitutionDrives,
  getDriveWithStages,
  activateDrive,
  closeDrive,
  advanceCandidate,
  listDriveCandidates,
} from '../../modules/drives/drive.service.js';
import { recordAudit } from '../../lib/audit.js';

export function adminDrivesRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requirePermission('interviews.manage' as never)];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const drives = await listInstitutionDrives(institutionId);
      res.json({ success: true, data: { drives }, meta: { requestId: req.requestId ?? 'unknown' } });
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
      const data = await getDriveWithStages(id, institutionId);
      res.json({ success: true, data, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/activate', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const drive = await activateDrive(id, institutionId);
      await recordAudit(req, { action: 'drive.activate', resourceType: 'drive', resourceId: id, outcome: 'success' });
      res.json({ success: true, data: { drive: drive.toObject() }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/close', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const drive = await closeDrive(id, institutionId);
      await recordAudit(req, { action: 'drive.close', resourceType: 'drive', resourceId: id, outcome: 'success' });
      res.json({ success: true, data: { drive: drive.toObject() }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/candidates', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const candidates = await listDriveCandidates(id, institutionId);
      res.json({ success: true, data: { candidates }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/candidates/:applicationId/advance', ...guard, validateBody(advanceCandidateSchema), async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const id = req.params.id;
      const appId = req.params.applicationId;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id) || typeof appId !== 'string' || !Types.ObjectId.isValid(appId)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const candidate = await advanceCandidate(id, appId, institutionId, userId, req.body);
      await recordAudit(req, {
        action: `drive.candidate.${req.body.status}`,
        resourceType: 'driveCandidate',
        resourceId: String(candidate._id),
        outcome: 'success',
        reason: req.body.notes ?? null,
      });
      res.json({ success: true, data: { candidate: candidate.toObject() }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}