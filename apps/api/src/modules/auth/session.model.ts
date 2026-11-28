import mongoose, { Schema, type Model } from 'mongoose';

export interface SessionDocument {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  tokenFamilyId: string;
  refreshTokenHash: string;
  deviceLabel: string | null;
  userAgentHash: string | null;
  ipHash: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: 'logout' | 'logout_all' | 'reuse_detected' | 'admin' | 'expired' | null;
  replacedBySessionId: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const SessionSchema = new Schema<SessionDocument>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    tokenFamilyId: { type: String, required: true, index: true },
    refreshTokenHash: { type: String, required: true, index: true },
    deviceLabel: { type: String, default: null },
    userAgentHash: { type: String, default: null },
    ipHash: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    revokedReason: {
      type: String,
      default: null,
      enum: ['logout', 'logout_all', 'reuse_detected', 'admin', 'expired', null],
    },
    replacedBySessionId: { type: Schema.Types.ObjectId, default: null },
  },
  {
    timestamps: true,
    collection: 'sessions',
    versionKey: false,
  },
);

SessionSchema.index({ userId: 1, revokedAt: 1 });
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SessionModel: Model<SessionDocument> =
  (mongoose.models.Session as Model<SessionDocument>) ??
  mongoose.model<SessionDocument>('Session', SessionSchema);