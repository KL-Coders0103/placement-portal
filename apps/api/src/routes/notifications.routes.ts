import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../middleware/requireAuth.js';
import {
  listOwnNotifications,
  unreadCount,
  markRead,
  markAllRead,
} from '../modules/notifications/notification.service.js';

export function notificationsRouter(): Router {
  const router = Router();
  const guard = [requireAuth];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const limit = Math.min(Number(req.query.limit ?? 50), 100);
      const notifications = await listOwnNotifications(userId, limit);
      const unread = await unreadCount(userId);
      res.json({
        success: true,
        data: { notifications, unreadCount: unread },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/read', ...guard, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      await markRead(userId, id);
      res.status(HttpStatus.NO_CONTENT).send();
    } catch (err) {
      next(err);
    }
  });

  router.post('/read-all', ...guard, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      await markAllRead(userId);
      res.status(HttpStatus.NO_CONTENT).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}