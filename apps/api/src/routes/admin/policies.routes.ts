import { Router } from 'express';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validateBody } from '../../middleware/validate.js';
import { createPolicySchema } from '../../modules/policies/policy.schemas.js';
import {
  listPolicies,
  createPolicy,
  getActivePolicy,
} from '../../modules/policies/policy.service.js';
import { recordAudit } from '../../lib/audit.js';

export function policiesAdminRouter(): Router {
  const router = Router();
  const guard = [
    requireAuth,
    requireMembership(),
    requirePermission('institution.settings.manage' as never),
  ];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const data = await listPolicies(institutionId);
      res.json({ success: true, data: { policies: data }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.get('/active', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const policy = await getActivePolicy(institutionId);
      res.json({ success: true, data: { policy }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', ...guard, validateBody(createPolicySchema), async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const policy = await createPolicy(institutionId, userId, req.body);
      await recordAudit(req, {
        action: 'policy.create',
        resourceType: 'institutionPolicy',
        resourceId: String(policy._id),
        outcome: 'success',
      });
      res.status(HttpStatus.CREATED).json({
        success: true,
        data: { policy },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}