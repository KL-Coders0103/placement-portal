import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Company (employer tenant).
 *
 * Phase 05 expands the model with verification workflow, evidence,
 * contact details and audit history.
 */
export interface CompanyDocument {
  _id: mongoose.Types.ObjectId;
  name: string;
  normalizedDomain: string;
  website: string | null;
  industry: string;
  description: string;
  contactEmail: string;
  contactName: string;
  contactPhone: string | null;
  verificationStatus: 'pending' | 'approved' | 'rejected' | 'changes_requested' | 'suspended';
  verificationReason: string | null;
  reviewedBy: mongoose.Types.ObjectId | null;
  reviewedAt: Date | null;
  status: 'active' | 'suspended';
  createdAt: Date;
  updatedAt: Date;
}

const CompanySchema = new Schema<CompanyDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    normalizedDomain: { type: String, required: true, lowercase: true, trim: true },
    website: { type: String, default: null, trim: true },
    industry: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    contactEmail: { type: String, required: true, lowercase: true, trim: true },
    contactName: { type: String, required: true, trim: true, maxlength: 120 },
    contactPhone: { type: String, default: null, trim: true, maxlength: 30 },
    verificationStatus: {
      type: String,
      required: true,
      enum: ['pending', 'approved', 'rejected', 'changes_requested', 'suspended'],
      default: 'pending',
    },
    verificationReason: { type: String, default: null, maxlength: 1000 },
    reviewedBy: { type: Schema.Types.ObjectId, default: null, ref: 'User' },
    reviewedAt: { type: Date, default: null },
    status: {
      type: String,
      required: true,
      enum: ['active', 'suspended'],
      default: 'active',
    },
  },
  { timestamps: true, collection: 'companies', versionKey: false },
);

CompanySchema.index({ normalizedDomain: 1 }, { unique: true });
CompanySchema.index({ verificationStatus: 1, createdAt: -1 });

export const CompanyModel: Model<CompanyDocument> =
  (mongoose.models.Company as Model<CompanyDocument>) ??
  mongoose.model<CompanyDocument>('Company', CompanySchema);