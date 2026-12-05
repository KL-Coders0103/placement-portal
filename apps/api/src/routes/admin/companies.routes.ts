import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validateBody } from '../../middleware/validate.js';
import { companyDecisionSchema } from '../../modules/companies/company.schemas.js';
import {
  listPendingCompanies,
  listAllCompanies,
  decideCompany,
} from '../../modules/companies/company.service.js';
import { recordAudit } from '../../lib/audit.js';

export function adminCompaniesRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requirePermission('companies.read' as never)];

  /**
   * GET /admin/companies — list all companies.
   */
  router.get('/', ...guard, async (req, res, next) => {
    try {
      const all = req.query.all === 'true';
      const companies = all ? await listAllCompanies() : await listPendingCompanies();
      res.json({
        success: true,
        data: { companies },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /admin/companies/:id/decision — approve/reject/changes/suspend.
   */
  router.post(
    '/:id/decision',
    ...guard,
    requirePermission('companies.approve' as never),
    validateBody(companyDecisionSchema),
    async (req, res, next) => {
      try {
        const adminUserId = req.auth?.sub;
        if (!adminUserId) {
          throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
        }
        const id = req.params.id;
        if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
          throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
        }
        const { decision, reason } = req.body;
        const company = await decideCompany(id, adminUserId, decision, reason);
        await recordAudit(req, {
          action: `company.${decision}`,
          resourceType: 'company',
          resourceId: id,
          outcome: 'success',
          reason,
        });
        res.json({
          success: true,
          data: { company: company.toObject() },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}