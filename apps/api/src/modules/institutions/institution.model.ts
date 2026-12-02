import mongoose, { Schema, type Model } from 'mongoose';

export interface InstitutionDocument {
  _id: mongoose.Types.ObjectId;
  slug: string;
  name: string;
  timezone: string;
  domainAllowlist: string[];
  contactEmail: string | null;
  status: 'active' | 'suspended';
  createdAt: Date;
  updatedAt: Date;
}

const InstitutionSchema = new Schema<InstitutionDocument>(
  {
    slug: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    timezone: { type: String, required: true, default: 'Asia/Kolkata' },
    domainAllowlist: { type: [String], default: [] },
    contactEmail: { type: String, default: null, lowercase: true, trim: true },
    status: { type: String, required: true, enum: ['active', 'suspended'], default: 'active' },
  },
  { timestamps: true, collection: 'institutions', versionKey: false },
);

InstitutionSchema.index({ slug: 1 }, { unique: true });

export const InstitutionModel: Model<InstitutionDocument> =
  (mongoose.models.Institution as Model<InstitutionDocument>) ??
  mongoose.model<InstitutionDocument>('Institution', InstitutionSchema);