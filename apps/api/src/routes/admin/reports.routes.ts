import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { placementReport, funnelReport } from '../../modules/reports/report.service.js';

export function adminReportsRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requirePermission('reports.read' as never)];

  router.get('/placements', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const filter = {
        cohortId: typeof req.query.cohortId === 'string' ? req.query.cohortId : null,
        programId: typeof req.query.programId === 'string' ? req.query.programId : null,
        departmentId: typeof req.query.departmentId === 'string' ? req.query.departmentId : null,
        graduationYear: typeof req.query.graduationYear === 'string' ? Number(req.query.graduationYear) : null,
        companyId: typeof req.query.companyId === 'string' ? req.query.companyId : null,
      };
      const report = await placementReport(institutionId, filter);
      res.json({
        success: true,
        data: { report },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/funnel', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const filter = {
        companyId: typeof req.query.companyId === 'string' ? req.query.companyId : null,
      };
      const report = await funnelReport(institutionId, filter);
      res.json({
        success: true,
        data: { report },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}