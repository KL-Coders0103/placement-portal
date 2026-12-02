import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Academic year — the "2024-2025" style window used by cohort visibility.
 *
 * Only one year may be active per institution at a time.
 * Activation is atomic: activating a year deactivates any currently active one.
 */
export interface AcademicYearDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  label: string;
  startsAt: Date;
  endsAt: Date;
  status: 'active' | 'inactive' | 'archived';
  createdAt: Date;
  updatedAt: Date;
}

const AcademicYearSchema = new Schema<AcademicYearDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution' },
    label: { type: String, required: true, trim: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    status: { type: String, required: true, enum: ['active', 'inactive', 'archived'], default: 'inactive' },
  },
  { timestamps: true, collection: 'academicYears', versionKey: false },
);

AcademicYearSchema.index({ institutionId: 1, label: 1 }, { unique: true });
AcademicYearSchema.index({ institutionId: 1, status: 1 });

export const AcademicYearModel: Model<AcademicYearDocument> =
  (mongoose.models.AcademicYear as Model<AcademicYearDocument>) ??
  mongoose.model<AcademicYearDocument>('AcademicYear', AcademicYearSchema);