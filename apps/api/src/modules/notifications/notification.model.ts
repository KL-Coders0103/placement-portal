import mongoose, { Schema, type Model } from 'mongoose';

/**
 * In-app notification. One record per recipient per event.
 *
 * dedupeKey is optional but recommended — if set and a notification with
 * the same dedupeKey for the same userId exists, the new one is NOT created.
 * Use for events that might fire multiple times (e.g., a retry of the same job).
 */
export interface NotificationDocument {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId | null;
  eventType: string;
  title: string;
  body: string;
  safeLink: string | null;
  readAt: Date | null;
  dedupeKey: string | null;
  createdAt: Date;
}

const NotificationSchema = new Schema<NotificationDocument>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User', index: true },
    institutionId: { type: Schema.Types.ObjectId, default: null, ref: 'Institution' },
    eventType: { type: String, required: true, maxlength: 60, index: true },
    title: { type: String, required: true, maxlength: 200 },
    body: { type: String, required: true, maxlength: 2000 },
    safeLink: { type: String, default: null, maxlength: 500 },
    readAt: { type: Date, default: null },
    dedupeKey: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'notifications', versionKey: false },
);

NotificationSchema.index({ userId: 1, createdAt: -1 });
NotificationSchema.index(
  { userId: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } },
);

export const NotificationModel: Model<NotificationDocument> =
  (mongoose.models.Notification as Model<NotificationDocument>) ??
  mongoose.model<NotificationDocument>('Notification', NotificationSchema);