import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Password reset tokens.
 *
 * Same security model as verification tokens: hashed, single-use, expiring.
 * Consuming a reset token revokes all of the user's sessions.
 */
export interface ResetTokenDocument {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const ResetTokenSchema = new Schema<ResetTokenDocument>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User', index: true },
    tokenHash: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'passwordResetTokens',
    versionKey: false,
  },
);

ResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ResetTokenModel: Model<ResetTokenDocument> =
  (mongoose.models.ResetToken as Model<ResetTokenDocument>) ??
  mongoose.model<ResetTokenDocument>('ResetToken', ResetTokenSchema);