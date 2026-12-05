import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requireActiveCompany } from '../../middleware/requireActiveCompany.js';
import { validateBody } from '../../middleware/validate.js';
import { updateCompanySchema } from '../../modules/companies/company.schemas.js';
import { getOwnCompany, updateOwnCompany } from '../../modules/companies/company.service.js';
import { recordAudit } from '../../lib/audit.js';

export function employerCompanyRouter(): Router {
  const router = Router();

  const guard = [requireAuth, requireMembership(), requireActiveCompany()];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const companyId = String(req.membership?.companyId ?? '');
      const company = await getOwnCompany(companyId);
      res.json({
        success: true,
        data: { company: company.toObject() },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/', ...guard, validateBody(updateCompanySchema), async (req, res, next) => {
    try {
      const companyId = String(req.membership?.companyId ?? '');
      const updated = await updateOwnCompany(companyId, req.body);
      await recordAudit(req, {
        action: 'company.update',
        resourceType: 'company',
        resourceId: companyId,
        outcome: 'success',
      });
      res.json({
        success: true,
        data: { company: updated.toObject() },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}