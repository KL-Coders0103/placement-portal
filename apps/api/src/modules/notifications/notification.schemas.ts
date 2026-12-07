import { z } from 'zod';

export const listNotificationsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const markReadSchema = z.object({
  notificationId: z.string().regex(/^[0-9a-fA-F]{24}$/),
});