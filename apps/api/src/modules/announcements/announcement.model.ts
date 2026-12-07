import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Institution announcement. Targets cohorts, programs, roles, or all.
 */
export interface AnnouncementDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  title: string;
  body: string;
  audienceRules: {
    cohortIds: mongoose.Types.ObjectId[];
    programIds: mongoose.Types.ObjectId[];
    roles: string[];
    all: boolean;
  };
  publishAt: Date;
  expiresAt: Date | null;
  status: 'draft' | 'scheduled' | 'published' | 'expired' | 'archived';
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const AudienceRulesSchema = new Schema(
  {
    cohortIds: { type: [Schema.Types.ObjectId], default: [] },
    programIds: { type: [Schema.Types.ObjectId], default: [] },
    roles: { type: [String], default: [] },
    all: { type: Boolean, required: true, default: false },
  },
  { _id: false },
);

const AnnouncementSchema = new Schema<AnnouncementDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution', index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    body: { type: String, required: true, maxlength: 5000 },
    audienceRules: { type: AudienceRulesSchema, required: true },
    publishAt: { type: Date, required: true },
    expiresAt: { type: Date, default: null },
    status: {
      type: String,
      required: true,
      enum: ['draft', 'scheduled', 'published', 'expired', 'archived'],
      default: 'draft',
    },
    createdBy: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  },
  { timestamps: true, collection: 'announcements', versionKey: false },
);

AnnouncementSchema.index({ institutionId: 1, status: 1, publishAt: -1 });

export const AnnouncementModel: Model<AnnouncementDocument> =
  (mongoose.models.Announcement as Model<AnnouncementDocument>) ??
  mongoose.model<AnnouncementDocument>('Announcement', AnnouncementSchema);