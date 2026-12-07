import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validateBody } from '../../middleware/validate.js';
import { createAnnouncementSchema } from '../../modules/announcements/announcement.schemas.js';
import {
  createAnnouncement,
  listInstitutionAnnouncements,
  archiveAnnouncement,
} from '../../modules/announcements/announcement.service.js';
import { recordAudit } from '../../lib/audit.js';

export function adminAnnouncementsRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requirePermission('institution.settings.manage' as never)];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const items = await listInstitutionAnnouncements(institutionId);
      res.json({ success: true, data: { announcements: items }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', ...guard, validateBody(createAnnouncementSchema), async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const announcement = await createAnnouncement(institutionId, userId, req.body);
      await recordAudit(req, {
        action: 'announcement.create',
        resourceType: 'announcement',
        resourceId: String(announcement._id),
        outcome: 'success',
      });
      res.status(HttpStatus.CREATED).json({ success: true, data: { announcement: announcement.toObject() }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/archive', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const announcement = await archiveAnnouncement(institutionId, id);
      await recordAudit(req, {
        action: 'announcement.archive',
        resourceType: 'announcement',
        resourceId: id,
        outcome: 'success',
      });
      res.json({ success: true, data: { announcement: announcement.toObject() }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}