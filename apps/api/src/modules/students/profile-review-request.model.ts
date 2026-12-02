import mongoose, { Schema, type Model } from 'mongoose';

/**
 * A student's request to correct a verified field.
 *
 * Students can freely edit self-reported fields via PATCH /student/profile.
 * But once a field group is verified (see studentVerifications), changes go
 * through this request → admin review → approval → profile update.
 *
 * This preserves the audit trail required by DATABASE_SCHEMA.md.
 */
export type ReviewRequestFieldGroup =
  | 'personal'
  | 'academic'
  | 'skills'
  | 'projects'
  | 'experience'
  | 'certifications';

export interface ProfileReviewRequestDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  studentProfileId: mongoose.Types.ObjectId;
  studentUserId: mongoose.Types.ObjectId;
  fieldGroup: ReviewRequestFieldGroup;
  affectedFields: string[];
  requestedChanges: Record<string, unknown>;
  studentNote: string | null;
  status: 'pending' | 'approved' | 'rejected';
  reviewerId: mongoose.Types.ObjectId | null;
  decisionReason: string | null;
  decidedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const ProfileReviewRequestSchema = new Schema<ProfileReviewRequestDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution' },
    studentProfileId: { type: Schema.Types.ObjectId, required: true, ref: 'StudentProfile' },
    studentUserId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    fieldGroup: {
      type: String,
      required: true,
      enum: ['personal', 'academic', 'skills', 'projects', 'experience', 'certifications'],
    },
    affectedFields: { type: [String], default: [] },
    requestedChanges: { type: Schema.Types.Mixed, required: true },
    studentNote: { type: String, default: null, maxlength: 1000 },
    status: {
      type: String,
      required: true,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
    },
    reviewerId: { type: Schema.Types.ObjectId, default: null, ref: 'User' },
    decisionReason: { type: String, default: null, maxlength: 1000 },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'profileReviewRequests', versionKey: false },
);

// One pending request per (student, fieldGroup) — student must wait for a decision
ProfileReviewRequestSchema.index(
  { studentProfileId: 1, fieldGroup: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } },
);
ProfileReviewRequestSchema.index({ institutionId: 1, status: 1, createdAt: -1 });

export const ProfileReviewRequestModel: Model<ProfileReviewRequestDocument> =
  (mongoose.models.ProfileReviewRequest as Model<ProfileReviewRequestDocument>) ??
  mongoose.model<ProfileReviewRequestDocument>('ProfileReviewRequest', ProfileReviewRequestSchema);