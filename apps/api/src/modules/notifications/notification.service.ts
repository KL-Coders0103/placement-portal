import { Types } from 'mongoose';
import { pino } from 'pino';
import { NotificationModel } from './notification.model.js';
import { NotificationDeliveryModel } from './notification-delivery.model.js';
import { UserModel } from '../users/user.model.js';
import { sendEmail } from '../../lib/email.js';
import { emailQueue } from '../../lib/queues.js';

const logger = pino({ name: 'api:notifications' });

/**
 * Notification event types — stable public contract.
 */
export type NotificationEventType =
  | 'application.submitted'
  | 'application.stage_changed'
  | 'application.withdrawn'
  | 'interview.scheduled'
  | 'interview.rescheduled'
  | 'interview.response'
  | 'offer.issued'
  | 'offer.accepted'
  | 'offer.declined'
  | 'offer.revoked'
  | 'opportunity.published'
  | 'announcement.published'
  | 'verification.requested'
  | 'verification.completed'
  | 'import.completed';

export interface NotifyInput {
  userId: string;
  institutionId?: string | null;
  eventType: NotificationEventType;
  title: string;
  body: string;
  safeLink?: string | null;
  dedupeKey?: string | null;
  email?: { subject: string; text: string } | null;
}

/**
 * Create a notification and (optionally) enqueue an email.
 *
 * Deduplication: if dedupeKey is provided and a notification with the same
 * (userId, dedupeKey) exists, no new notification is created. Safe to call
 * from retryable code paths.
 */
export async function notify(input: NotifyInput): Promise<void> {
  try {
    if (input.dedupeKey) {
      const existing = await NotificationModel.findOne({
        userId: new Types.ObjectId(input.userId),
        dedupeKey: input.dedupeKey,
      }).lean().exec();
      if (existing) {
        logger.debug({ userId: input.userId, dedupeKey: input.dedupeKey }, 'notification deduplicated');
        return;
      }
    }

    const notification = await NotificationModel.create({
      userId: new Types.ObjectId(input.userId),
      institutionId: input.institutionId ? new Types.ObjectId(input.institutionId) : null,
      eventType: input.eventType,
      title: input.title,
      body: input.body,
      safeLink: input.safeLink ?? null,
      readAt: null,
      dedupeKey: input.dedupeKey ?? null,
    });

    // In-app delivery record
    await NotificationDeliveryModel.create({
      notificationId: notification._id,
      channel: 'in_app',
      status: 'sent',
      attempts: 1,
      deliveredAt: new Date(),
    });

    // Email delivery (queued)
    if (input.email) {
      const user = await UserModel.findById(new Types.ObjectId(input.userId)).lean().exec();
      if (user?.email) {
        const delivery = await NotificationDeliveryModel.create({
          notificationId: notification._id,
          channel: 'email',
          status: 'pending',
          attempts: 0,
        });

        try {
          await emailQueue.add(
            'send',
            {
              deliveryId: String(delivery._id),
              notificationId: String(notification._id),
              to: user.email,
              subject: input.email.subject,
              text: input.email.text,
            },
            { jobId: `email:${delivery._id}` },
          );
          logger.debug({ notificationId: String(notification._id) }, 'email queued');
        } catch (err) {
          logger.warn({ err }, 'failed to queue email — will be retried by worker');
        }
      }
    }
  } catch (err) {
    // Notifications must never fail the underlying domain action
    logger.error({ err, eventType: input.eventType, userId: input.userId }, 'notification failed');
  }
}

/**
 * Send email synchronously (used by worker or dev fallback).
 */
export async function sendEmailNow(input: {
  deliveryId: string;
  notificationId: string;
  to: string;
  subject: string;
  text: string;
}): Promise<void> {
  const delivery = await NotificationDeliveryModel.findById(
    new Types.ObjectId(input.deliveryId),
  ).exec();
  if (!delivery) return;

  try {
    await sendEmail({ to: input.to, subject: input.subject, text: input.text });
    await NotificationDeliveryModel.updateOne(
      { _id: delivery._id },
      {
        $set: { status: 'sent', deliveredAt: new Date() },
        $inc: { attempts: 1 },
      },
    ).exec();
  } catch (err) {
    await NotificationDeliveryModel.updateOne(
      { _id: delivery._id },
      {
        $set: { status: 'failed', lastError: (err as Error).message },
        $inc: { attempts: 1 },
      },
    ).exec();
    throw err;
  }
}

// ── User-facing operations ────────────────────────────

export async function listOwnNotifications(userId: string, limit = 50) {
  return NotificationModel.find({ userId: new Types.ObjectId(userId) })
    .sort({ createdAt: -1 })
    .limit(Math.min(limit, 100))
    .lean()
    .exec();
}

export async function unreadCount(userId: string): Promise<number> {
  return NotificationModel.countDocuments({
    userId: new Types.ObjectId(userId),
    readAt: null,
  }).exec();
}

export async function markRead(userId: string, notificationId: string): Promise<void> {
  await NotificationModel.updateOne(
    { _id: new Types.ObjectId(notificationId), userId: new Types.ObjectId(userId) },
    { $set: { readAt: new Date() } },
  ).exec();
}

export async function markAllRead(userId: string): Promise<void> {
  await NotificationModel.updateMany(
    { userId: new Types.ObjectId(userId), readAt: null },
    { $set: { readAt: new Date() } },
  ).exec();
}