import mongoose, { Schema, type Model } from 'mongoose';
import type { ApplicationStatus } from './application.model.js';

/**
 * Append-only log of every status transition.
 * Never updated or deleted — this is the audit trail.
 */
export interface ApplicationStatusEventDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  applicationId: mongoose.Types.ObjectId;
  fromStatus: ApplicationStatus | null;
  toStatus: ApplicationStatus;
  actorUserId: mongoose.Types.ObjectId;
  actorRole: string;
  reason: string | null;
  visibility: 'internal' | 'candidate_visible';
  metadata: Record<string, unknown>;
  createdAt: Date;
}

const ApplicationStatusEventSchema = new Schema<ApplicationStatusEventDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution' },
    applicationId: { type: Schema.Types.ObjectId, required: true, ref: 'Application', index: true },
    fromStatus: {
      type: String,
      default: null,
      enum: ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'OFFERED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', null],
    },
    toStatus: {
      type: String,
      required: true,
      enum: ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'OFFERED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'],
    },
    actorUserId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    actorRole: { type: String, required: true },
    reason: { type: String, default: null, maxlength: 1000 },
    visibility: {
      type: String,
      required: true,
      enum: ['internal', 'candidate_visible'],
      default: 'internal',
    },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'applicationStatusEvents', versionKey: false },
);

ApplicationStatusEventSchema.index({ applicationId: 1, createdAt: 1 });

export const ApplicationStatusEventModel: Model<ApplicationStatusEventDocument> =
  (mongoose.models.ApplicationStatusEvent as Model<ApplicationStatusEventDocument>) ??
  mongoose.model<ApplicationStatusEventDocument>('ApplicationStatusEvent', ApplicationStatusEventSchema);