import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Email verification tokens.
 *
 * Tokens are single-use, expiring, and stored HASHED (never in plaintext).
 * A fresh token is created on register and on /resend-verification.
 *
 * SECURITY_GUIDELINES.md §4.
 */
export interface VerificationTokenDocument {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const VerificationTokenSchema = new Schema<VerificationTokenDocument>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User', index: true },
    tokenHash: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'emailVerificationTokens',
    versionKey: false,
  },
);

VerificationTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const VerificationTokenModel: Model<VerificationTokenDocument> =
  (mongoose.models.VerificationToken as Model<VerificationTokenDocument>) ??
  mongoose.model<VerificationTokenDocument>('VerificationToken', VerificationTokenSchema);