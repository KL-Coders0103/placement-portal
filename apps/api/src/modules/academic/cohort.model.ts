import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Cohort — a specific (year + program + department + section) group.
 *
 * Cohort visibility is the primary scoping primitive for opportunities:
 * "This job is visible to CSE 2025-A and CSE 2025-B".
 */
export interface CohortDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  academicYearId: mongoose.Types.ObjectId;
  programId: mongoose.Types.ObjectId;
  departmentId: mongoose.Types.ObjectId;
  graduationYear: number;
  section: string | null;
  status: 'active' | 'inactive';
  createdAt: Date;
  updatedAt: Date;
}

const CohortSchema = new Schema<CohortDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution' },
    academicYearId: { type: Schema.Types.ObjectId, required: true, ref: 'AcademicYear' },
    programId: { type: Schema.Types.ObjectId, required: true, ref: 'Program' },
    departmentId: { type: Schema.Types.ObjectId, required: true, ref: 'Department' },
    graduationYear: { type: Number, required: true, min: 2000, max: 2100 },
    section: { type: String, default: null, trim: true },
    status: { type: String, required: true, enum: ['active', 'inactive'], default: 'active' },
  },
  { timestamps: true, collection: 'cohorts', versionKey: false },
);

CohortSchema.index(
  { institutionId: 1, academicYearId: 1, programId: 1, departmentId: 1, section: 1 },
  { unique: true },
);

export const CohortModel: Model<CohortDocument> =
  (mongoose.models.Cohort as Model<CohortDocument>) ??
  mongoose.model<CohortDocument>('Cohort', CohortSchema);