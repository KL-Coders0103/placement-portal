import { Router } from 'express';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validateBody } from '../../middleware/validate.js';
import {
  createAcademicYearSchema,
  createProgramSchema,
  createDepartmentSchema,
  createCohortSchema,
  updateProgramSchema,
  updateDepartmentSchema,
  updateCohortSchema,
} from '../../modules/academic/academic.schemas.js';
import {
  listAcademicYears,
  createAcademicYear,
  activateAcademicYear,
  listPrograms,
  createProgram,
  updateProgram,
  listDepartments,
  createDepartment,
  updateDepartment,
  listCohorts,
  createCohort,
  updateCohort,
} from '../../modules/academic/academic.service.js';

export function academicAdminRouter(): Router {
  const router = Router();

  // All routes here require placement admin scope
  const guard = [
    requireAuth,
    requireMembership(),
    requirePermission('institution.settings.manage' as never),
  ];

  // ── Academic Years ───────────────────────────────────────
  router.get('/academic-years', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      if (!institutionId) {
        throw new AppError(ErrorCode.FORBIDDEN, 'Institution context required.', HttpStatus.FORBIDDEN);
      }
      const data = await listAcademicYears(institutionId);
      res.json({ success: true, data: { academicYears: data }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/academic-years',
    ...guard,
    validateBody(createAcademicYearSchema),
    async (req, res, next) => {
      try {
        const institutionId = String(req.membership?.institutionId ?? '');
        const year = await createAcademicYear(institutionId, req.body);
        res.status(HttpStatus.CREATED).json({
          success: true,
          data: { academicYear: year },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch('/academic-years/:id/activate', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const id = req.params.id;
      if (typeof id !== 'string' || id.length === 0) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const year = await activateAcademicYear(institutionId, id);
      res.json({ success: true, data: { academicYear: year }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  // ── Programs ─────────────────────────────────────────────
  router.get('/programs', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const data = await listPrograms(institutionId);
      res.json({ success: true, data: { programs: data }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/programs',
    ...guard,
    validateBody(createProgramSchema),
    async (req, res, next) => {
      try {
        const institutionId = String(req.membership?.institutionId ?? '');
        const program = await createProgram(institutionId, req.body);
        res.status(HttpStatus.CREATED).json({
          success: true,
          data: { program },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/programs/:id',
    ...guard,
    validateBody(updateProgramSchema),
    async (req, res, next) => {
      try {
        const institutionId = String(req.membership?.institutionId ?? '');
        const id = req.params.id;
        if (typeof id !== 'string' || id.length === 0) {
          throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
        }
        const program = await updateProgram(institutionId, id, req.body);
        res.json({ success: true, data: { program }, meta: { requestId: req.requestId ?? 'unknown' } });
      } catch (err) {
        next(err);
      }
    },
  );

  // ── Departments ──────────────────────────────────────────
  router.get('/departments', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const data = await listDepartments(institutionId);
      res.json({ success: true, data: { departments: data }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/departments',
    ...guard,
    validateBody(createDepartmentSchema),
    async (req, res, next) => {
      try {
        const institutionId = String(req.membership?.institutionId ?? '');
        const department = await createDepartment(institutionId, req.body);
        res.status(HttpStatus.CREATED).json({
          success: true,
          data: { department },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/departments/:id',
    ...guard,
    validateBody(updateDepartmentSchema),
    async (req, res, next) => {
      try {
        const institutionId = String(req.membership?.institutionId ?? '');
        const id = req.params.id;
        if (typeof id !== 'string' || id.length === 0) {
          throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
        }
        const department = await updateDepartment(institutionId, id, req.body);
        res.json({ success: true, data: { department }, meta: { requestId: req.requestId ?? 'unknown' } });
      } catch (err) {
        next(err);
      }
    },
  );

  // ── Cohorts ──────────────────────────────────────────────
  router.get('/cohorts', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const data = await listCohorts(institutionId);
      res.json({ success: true, data: { cohorts: data }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/cohorts',
    ...guard,
    validateBody(createCohortSchema),
    async (req, res, next) => {
      try {
        const institutionId = String(req.membership?.institutionId ?? '');
        const cohort = await createCohort(institutionId, req.body);
        res.status(HttpStatus.CREATED).json({
          success: true,
          data: { cohort },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/cohorts/:id',
    ...guard,
    validateBody(updateCohortSchema),
    async (req, res, next) => {
      try {
        const institutionId = String(req.membership?.institutionId ?? '');
        const id = req.params.id;
        if (typeof id !== 'string' || id.length === 0) {
          throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
        }
        const cohort = await updateCohort(institutionId, id, req.body);
        res.json({ success: true, data: { cohort }, meta: { requestId: req.requestId ?? 'unknown' } });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}