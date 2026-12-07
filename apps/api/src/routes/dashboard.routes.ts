import { Router } from 'express';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireMembership } from '../middleware/requireMembership.js';
import {
  studentDashboard,
  placementAdminDashboard,
  recruiterDashboard,
} from '../modules/dashboard/dashboard.service.js';
import { unreadCount } from '../modules/notifications/notification.service.js';

export function dashboardRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership()];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      const membership = req.membership;
      if (!userId || !membership) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }

      const unread = await unreadCount(userId);
      let data: Record<string, unknown> = { unreadNotifications: unread };

      if (membership.scope === 'institution') {
        if (membership.role === 'student') {
          const d = await studentDashboard(userId, String(membership.institutionId));
          data = { ...d, unreadNotifications: unread };
        } else if (membership.role === 'placement_admin' || membership.role === 'placement_director') {
          const d = await placementAdminDashboard(String(membership.institutionId));
          data = { ...d, unreadNotifications: unread };
        } else {
          data = { role: membership.role, unreadNotifications: unread };
        }
      } else if (membership.scope === 'company') {
        const d = await recruiterDashboard(String(membership.companyId));
        data = { ...d, unreadNotifications: unread };
      }

      res.json({
        success: true,
        data: { dashboard: data },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}