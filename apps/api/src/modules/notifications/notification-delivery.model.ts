import mongoose, { Schema, type Model } from 'mongoose';

/**
 * One record per delivery attempt per channel per notification.
 * Used for observability and retry tracking.
 */
export interface NotificationDeliveryDocument {
  _id: mongoose.Types.ObjectId;
  notificationId: mongoose.Types.ObjectId;
  channel: 'email' | 'in_app';
  providerMessageId: string | null;
  status: 'pending' | 'sent' | 'failed';
  attempts: number;
  lastError: string | null;
  deliveredAt: Date | null;
  createdAt: Date;
}

const NotificationDeliverySchema = new Schema<NotificationDeliveryDocument>(
  {
    notificationId: { type: Schema.Types.ObjectId, required: true, ref: 'Notification', index: true },
    channel: { type: String, required: true, enum: ['email', 'in_app'] },
    providerMessageId: { type: String, default: null },
    status: { type: String, required: true, enum: ['pending', 'sent', 'failed'], default: 'pending' },
    attempts: { type: Number, required: true, default: 0 },
    lastError: { type: String, default: null },
    deliveredAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'notificationDeliveries', versionKey: false },
);

export const NotificationDeliveryModel: Model<NotificationDeliveryDocument> =
  (mongoose.models.NotificationDelivery as Model<NotificationDeliveryDocument>) ??
  mongoose.model<NotificationDeliveryDocument>('NotificationDelivery', NotificationDeliverySchema);