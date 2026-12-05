import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requireOwnStudentProfile } from '../../middleware/requireOwnStudentProfile.js';
import { validateBody } from '../../middleware/validate.js';
import {
  requestUploadIntentSchema,
  completeUploadSchema,
} from '../../modules/resumes/resume.schemas.js';
import {
  createUploadIntent,
  completeUpload,
  listOwnResumes,
  getDownloadUrl,
  deleteOwnResume,
  setDefaultResume,
  scanResume,
} from '../../modules/resumes/resume.service.js';
import { scanQueue } from '../../lib/queues.js';
import { recordAudit } from '../../lib/audit.js';

export function studentResumesRouter(): Router {
  const router = Router();

  const guard = [
    requireAuth,
    requireMembership(),
    requireOwnStudentProfile(),
  ];

  /**
   * POST /student/resumes/upload-intents — request a presigned PUT URL.
   */
  router.post(
    '/upload-intents',
    ...guard,
    validateBody(requestUploadIntentSchema),
    async (req, res, next) => {
      try {
        const userId = req.auth?.sub;
        if (!userId) {
          throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
        }
        const institutionId = String(req.membership?.institutionId ?? '');
        const result = await createUploadIntent(userId, institutionId, req.body);
        res.status(HttpStatus.OK).json({
          success: true,
          data: result,
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  /**
   * POST /student/resumes/:id/complete — confirm upload, queue scan.
   */
  router.post(
    '/:id/complete',
    ...guard,
    validateBody(completeUploadSchema),
    async (req, res, next) => {
      try {
        const userId = req.auth?.sub;
        if (!userId) {
          throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
        }
        const institutionId = String(req.membership?.institutionId ?? '');
        const id = req.params.id;
        if (typeof id !== 'string' || id.length === 0) {
          throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
        }

        // :id here is actually the objectKey, URL-encoded
        const objectKey = decodeURIComponent(id);
        const resume = await completeUpload(userId, institutionId, objectKey, req.body);

        // Queue the scan job
        await scanQueue.add(
          'scan',
          { resumeId: String(resume._id) },
          { jobId: `scan:${resume._id}` },
        );

        // Also run the scan inline in dev to avoid waiting on worker
        if (process.env.NODE_ENV !== 'production') {
          void scanResume(String(resume._id));
        }

        await recordAudit(req, {
          action: 'resume.upload',
          resourceType: 'resume',
          resourceId: String(resume._id),
          outcome: 'success',
        });

        res.status(HttpStatus.CREATED).json({
          success: true,
          data: { resume: serializeResume(resume) },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  /**
   * GET /student/resumes — list own resumes.
   */
  router.get('/', ...guard, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const resumes = await listOwnResumes(userId);
      res.status(HttpStatus.OK).json({
        success: true,
        data: { resumes: resumes.map(serializeResume) },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /student/resumes/:id/download — signed URL.
   */
  router.get('/:id/download', ...guard, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const result = await getDownloadUrl(userId, id);
      res.status(HttpStatus.OK).json({
        success: true,
        data: result,
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * PATCH /student/resumes/:id/default — set as default.
   */
  router.patch('/:id/default', ...guard, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const resume = await setDefaultResume(userId, id);
      res.status(HttpStatus.OK).json({
        success: true,
        data: { resume: serializeResume(resume) },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * DELETE /student/resumes/:id — soft delete + storage delete.
   */
  router.delete('/:id', ...guard, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      await deleteOwnResume(userId, id);
      await recordAudit(req, {
        action: 'resume.delete',
        resourceType: 'resume',
        resourceId: id,
        outcome: 'success',
      });
      res.status(HttpStatus.NO_CONTENT).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}

function serializeResume(r: {
  _id: unknown;
  version: number;
  label: string | null;
  isDefault: boolean;
  scanStatus: string;
  scanReason: string | null;
  sizeBytes: number;
  uploadedAt: Date;
  scannedAt: Date | null;
}) {
  return {
    id: String(r._id),
    version: r.version,
    label: r.label,
    isDefault: r.isDefault,
    scanStatus: r.scanStatus,
    scanReason: r.scanReason,
    sizeBytes: r.sizeBytes,
    uploadedAt: r.uploadedAt,
    scannedAt: r.scannedAt,
  };
}