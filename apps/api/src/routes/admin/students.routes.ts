import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validateBody } from '../../middleware/validate.js';
import {
  verifyFieldGroupSchema,
  setAcademicFactsSchema,
} from '../../modules/students/student-profile.schemas.js';
import {
  setAcademicFacts,
  verifyFieldGroup,
  getVerifications,
} from '../../modules/students/student-profile.service.js';
import { StudentProfileModel } from '../../modules/students/student-profile.model.js';
import { recordAudit } from '../../lib/audit.js';

export function adminStudentsRouter(): Router {
  const router = Router();

  const guard = [
    requireAuth,
    requireMembership(),
    requirePermission('students.read' as never),
  ];

  /**
   * GET /admin/students — list students in the active institution.
   * Pagination-friendly with cursor.
   */
  router.get('/', ...guard, async (req, res, next) => {
    try {
      const institutionId = req.membership?.institutionId;
      if (!institutionId) {
        throw new AppError(ErrorCode.FORBIDDEN, 'Institution context required.', HttpStatus.FORBIDDEN);
      }
      const limit = Math.min(Number(req.query.limit ?? 25), 100);
      const q = req.query.q;
      const cohortId = req.query.cohortId;

      const filter: Record<string, unknown> = { institutionId };

      if (typeof q === 'string' && q.trim().length > 0) {
        const term = q.trim();
        // Case-insensitive search across name + student number
        filter.$or = [
          { 'personal.firstName': { $regex: term, $options: 'i' } },
          { 'personal.lastName': { $regex: term, $options: 'i' } },
          { studentNumber: { $regex: term, $options: 'i' } },
        ];
      }

      if (typeof cohortId === 'string' && Types.ObjectId.isValid(cohortId)) {
        filter['academic.cohortId'] = new Types.ObjectId(cohortId);
      }

      const docs = await StudentProfileModel.find(filter)
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean()
        .exec();

      res.json({
        success: true,
        data: { students: docs },
        meta: {
          requestId: req.requestId ?? 'unknown',
          pagination: { nextCursor: null, hasMore: docs.length === limit },
        },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /admin/students/:id — full profile + verifications.
   */
  router.get('/:id', ...guard, async (req, res, next) => {
    try {
      const institutionId = req.membership?.institutionId;
      if (!institutionId) {
        throw new AppError(ErrorCode.FORBIDDEN, 'Institution context required.', HttpStatus.FORBIDDEN);
      }
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const profile = await StudentProfileModel.findOne({
        _id: new Types.ObjectId(id),
        institutionId,
      }).lean().exec();
      if (!profile) {
        throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Student not found.', HttpStatus.NOT_FOUND);
      }
      const verifications = await getVerifications(String(profile._id));
      res.json({
        success: true,
        data: { profile, verifications },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * PATCH /admin/students/:id/academic — set academic facts.
   */
  router.patch(
    '/:id/academic',
    ...guard,
    requirePermission('students.update_verified' as never),
    validateBody(setAcademicFactsSchema),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
          throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
        }
        // Verify the profile belongs to the admin's institution
        const institutionId = req.membership?.institutionId;
        const existing = await StudentProfileModel.findOne({ _id: new Types.ObjectId(id), institutionId }).exec();
        if (!existing) {
          throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Student not found.', HttpStatus.NOT_FOUND);
        }
        const profile = await setAcademicFacts(id, req.body);
        await recordAudit(req, {
          action: 'student.academic.update',
          resourceType: 'studentProfile',
          resourceId: id,
          outcome: 'success',
        });
        res.json({
          success: true,
          data: { profile: profile.toObject() },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  /**
   * POST /admin/students/:id/verify — verify a field group.
   */
  router.post(
    '/:id/verify',
    ...guard,
    requirePermission('students.verify' as never),
    validateBody(verifyFieldGroupSchema),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
          throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
        }
        const institutionId = String(req.membership?.institutionId ?? '');
        const adminUserId = req.auth?.sub;
        if (!adminUserId) {
          throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
        }
        await verifyFieldGroup(institutionId, id, adminUserId, req.body);
        await recordAudit(req, {
          action: 'student.verify',
          resourceType: 'studentProfile',
          resourceId: id,
          outcome: 'success',
          reason: `fieldGroup=${req.body.fieldGroup} status=${req.body.status}`,
        });
        const verifications = await getVerifications(id);
        res.json({
          success: true,
          data: { verifications },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}