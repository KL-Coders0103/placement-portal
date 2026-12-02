import { Router } from 'express';
import multer from 'multer';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import {
  stageImport,
  commitImport,
  getImport,
  listImports,
} from '../../modules/students/import.service.js';
import { recordAudit } from '../../lib/audit.js';

// Memory storage — we only need the CSV text, not the raw file
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

export function adminImportsRouter(): Router {
  const router = Router();

  const guard = [
    requireAuth,
    requireMembership(),
    requirePermission('students.invite' as never),
  ];

  /**
   * POST /admin/imports — upload and stage a CSV.
   */
  router.post('/', ...guard, upload.single('file'), async (req, res, next) => {
    try {
      if (!req.file) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'CSV file required.', HttpStatus.BAD_REQUEST);
      }
      const institutionId = req.membership?.institutionId;
      const userId = req.auth?.sub;
      if (!institutionId || !userId) {
        throw new AppError(ErrorCode.FORBIDDEN, 'Institution context required.', HttpStatus.FORBIDDEN);
      }

      const csvContent = req.file.buffer.toString('utf8');
      const staged = await stageImport(
        String(institutionId),
        userId,
        req.file.originalname || 'upload.csv',
        csvContent,
      );

      await recordAudit(req, {
        action: 'studentImport.stage',
        resourceType: 'studentImport',
        resourceId: String(staged._id),
        outcome: 'success',
      });

      res.status(HttpStatus.CREATED).json({
        success: true,
        data: {
          import: {
            _id: staged._id,
            fileName: staged.fileName,
            totalRows: staged.totalRows,
            validRows: staged.validRows,
            invalidRows: staged.invalidRows,
            status: staged.status,
            rows: staged.rows,
          },
        },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /admin/imports — list recent imports (without rows).
   */
  router.get('/', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const imports = await listImports(institutionId);
      res.json({
        success: true,
        data: { imports },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /admin/imports/:id — full preview including rows.
   */
  router.get('/:id', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const doc = await getImport(institutionId, id);
      res.json({
        success: true,
        data: { import: doc },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /admin/imports/:id/commit — create students from valid rows.
   */
  router.post('/:id/commit', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const doc = await commitImport(institutionId, id);
      await recordAudit(req, {
        action: 'studentImport.commit',
        resourceType: 'studentImport',
        resourceId: id,
        outcome: 'success',
        reason: `created=${doc.validRows} invalid=${doc.invalidRows}`,
      });
      res.json({
        success: true,
        data: {
          import: {
            _id: doc._id,
            status: doc.status,
            totalRows: doc.totalRows,
            validRows: doc.validRows,
            invalidRows: doc.invalidRows,
            committedAt: doc.committedAt,
            rows: doc.rows,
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