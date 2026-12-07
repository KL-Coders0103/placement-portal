import { Router } from 'express';
import { Types } from 'mongoose';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { AuditEventModel } from '../../lib/audit.js';

export function adminAuditRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requirePermission('audit.read' as never)];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const institutionId = String(req.membership?.institutionId ?? '');
      const filter: Record<string, unknown> = {
        $or: [
          { institutionId: new Types.ObjectId(institutionId) },
          { institutionId: null, actorUserId: new Types.ObjectId(req.auth?.sub ?? '') },
        ],
      };
      if (typeof req.query.action === 'string') {
        filter.action = { $regex: req.query.action, $options: 'i' };
      }
      if (typeof req.query.resourceType === 'string') {
        filter.resourceType = req.query.resourceType;
      }
      if (typeof req.query.actorUserId === 'string' && Types.ObjectId.isValid(req.query.actorUserId)) {
        filter.actorUserId = new Types.ObjectId(req.query.actorUserId);
      }

      const limit = Math.min(Number(req.query.limit ?? 100), 500);
      const events = await AuditEventModel.find(filter)
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean()
        .exec();

      res.json({
        success: true,
        data: { events },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}