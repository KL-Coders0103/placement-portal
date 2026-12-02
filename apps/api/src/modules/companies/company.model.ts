import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Company (employer tenant).
 *
 * Minimal model for Phase 02D. Phase 05 extends with verification workflow,
 * evidence documents, team invitations and audit history.
 */
export interface CompanyDocument {
  _id: mongoose.Types.ObjectId;
  name: string;
  normalizedDomain: string | null;
  status: 'pending' | 'active' | 'suspended';
  createdAt: Date;
  updatedAt: Date;
}

const CompanySchema = new Schema<CompanyDocument>(
  {
    name: { type: String, required: true, trim: true },
    normalizedDomain: { type: String, default: null, lowercase: true, trim: true },
    status: {
      type: String,
      required: true,
      enum: ['pending', 'active', 'suspended'],
      default: 'pending',
    },
  },
  { timestamps: true, collection: 'companies', versionKey: false },
);

CompanySchema.index({ normalizedDomain: 1 }, { sparse: true });

export const CompanyModel: Model<CompanyDocument> =
  (mongoose.models.Company as Model<CompanyDocument>) ??
  mongoose.model<CompanyDocument>('Company', CompanySchema);