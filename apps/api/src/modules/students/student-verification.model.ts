import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Per-field-group verification record.
 *
 * Each (studentProfileId, fieldGroup) is one record. When the field group
 * is verified, the list of verifiedFields captures exactly which fields
 * the admin confirmed. Any subsequent change to those fields must go
 * through a profileReviewRequest (Batch 3C).
 *
 * Verifying a field group REPLACES any existing record for that group
 * (append-only history lives in auditEvents).
 */
export type FieldGroup = 'personal' | 'academic' | 'skills' | 'projects' | 'experience' | 'certifications';

export interface StudentVerificationDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  studentProfileId: mongoose.Types.ObjectId;
  fieldGroup: FieldGroup;
  verifiedFields: string[];
  verifiedBy: mongoose.Types.ObjectId;
  status: 'verified' | 'rejected';
  reason: string | null;
  verifiedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const StudentVerificationSchema = new Schema<StudentVerificationDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution' },
    studentProfileId: { type: Schema.Types.ObjectId, required: true, ref: 'StudentProfile' },
    fieldGroup: {
      type: String,
      required: true,
      enum: ['personal', 'academic', 'skills', 'projects', 'experience', 'certifications'],
    },
    verifiedFields: { type: [String], default: [] },
    verifiedBy: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    status: { type: String, required: true, enum: ['verified', 'rejected'], default: 'verified' },
    reason: { type: String, default: null },
    verifiedAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true, collection: 'studentVerifications', versionKey: false },
);

StudentVerificationSchema.index(
  { studentProfileId: 1, fieldGroup: 1 },
  { unique: true },
);
StudentVerificationSchema.index({ institutionId: 1, status: 1 });

export const StudentVerificationModel: Model<StudentVerificationDocument> =
  (mongoose.models.StudentVerification as Model<StudentVerificationDocument>) ??
  mongoose.model<StudentVerificationDocument>('StudentVerification', StudentVerificationSchema);