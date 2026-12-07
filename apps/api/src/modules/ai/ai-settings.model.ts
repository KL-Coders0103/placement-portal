import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Per-institution AI configuration.
 *
 * AI is DISABLED by default. Institutions must explicitly enable it,
 * acknowledge the privacy review, and select a provider.
 *
 * This is the gate that enforces the requirement that AI never runs
 * without explicit institutional approval (see DECISIONS.md OPEN-018).
 */
export interface AiSettingsDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  enabled: boolean;
  provider: 'mock' | 'openai';
  capabilities: {
    resumeParsing: boolean;
    skillMatching: boolean;
  };
  privacyReviewAcknowledged: boolean;
  privacyReviewAcknowledgedBy: mongoose.Types.ObjectId | null;
  privacyReviewAcknowledgedAt: Date | null;
  updatedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const AiSettingsSchema = new Schema<AiSettingsDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution', unique: true },
    enabled: { type: Boolean, required: true, default: false },
    provider: { type: String, required: true, enum: ['mock', 'openai'], default: 'mock' },
    capabilities: {
      type: new Schema(
        {
          resumeParsing: { type: Boolean, required: true, default: false },
          skillMatching: { type: Boolean, required: true, default: false },
        },
        { _id: false },
      ),
      required: true,
      default: () => ({ resumeParsing: false, skillMatching: false }),
    },
    privacyReviewAcknowledged: { type: Boolean, required: true, default: false },
    privacyReviewAcknowledgedBy: { type: Schema.Types.ObjectId, default: null, ref: 'User' },
    privacyReviewAcknowledgedAt: { type: Date, default: null },
    updatedBy: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  },
  { timestamps: true, collection: 'aiSettings', versionKey: false },
);

export const AiSettingsModel: Model<AiSettingsDocument> =
  (mongoose.models.AiSettings as Model<AiSettingsDocument>) ??
  mongoose.model<AiSettingsDocument>('AiSettings', AiSettingsSchema);