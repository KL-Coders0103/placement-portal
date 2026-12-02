import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Institution (tenant root).
 *
 * Minimal model for Phase 02D. Phase 03 extends with academic years,
 * programs, departments, cohorts and policies.
 */
export interface InstitutionDocument {
  _id: mongoose.Types.ObjectId;
  slug: string;
  name: string;
  timezone: string;
  status: 'active' | 'suspended';
  createdAt: Date;
  updatedAt: Date;
}

const InstitutionSchema = new Schema<InstitutionDocument>(
  {
    slug: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    timezone: { type: String, required: true, default: 'Asia/Kolkata' },
    status: { type: String, required: true, enum: ['active', 'suspended'], default: 'active' },
  },
  { timestamps: true, collection: 'institutions', versionKey: false },
);

InstitutionSchema.index({ slug: 1 }, { unique: true });

export const InstitutionModel: Model<InstitutionDocument> =
  (mongoose.models.Institution as Model<InstitutionDocument>) ??
  mongoose.model<InstitutionDocument>('Institution', InstitutionSchema);