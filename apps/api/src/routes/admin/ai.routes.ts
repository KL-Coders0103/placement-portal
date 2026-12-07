import { Router } from 'express';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validateBody } from '../../middleware/validate.js';
import { updateAiSettingsSchema } from '../../modules/ai/ai.schemas.js';
import { getAiSettings, updateAiSettings } from '../../modules/ai/ai.service.js';
import { recordAudit } from '../../lib/audit.js';

export function adminAiRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requirePermission('institution.settings.manage' as never)];

  router.get('/settings', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const settings = await getAiSettings(institutionId);
      res.json({ success: true, data: { settings: settings.toObject() }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/settings', ...guard, validateBody(updateAiSettingsSchema), async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const settings = await updateAiSettings(institutionId, userId, req.body);
      await recordAudit(req, {
        action: 'ai.settings.update',
        resourceType: 'aiSettings',
        resourceId: String(settings._id),
        outcome: 'success',
        reason: `enabled=${settings.enabled} provider=${settings.provider}`,
      });
      res.json({ success: true, data: { settings: settings.toObject() }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}