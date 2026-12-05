import mongoose, { Schema, type Model } from 'mongoose';

export type CompanyRole = 'company_owner' | 'recruiter';

export interface CompanyMembershipDocument {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  companyId: mongoose.Types.ObjectId;
  role: CompanyRole;
  status: 'active' | 'suspended' | 'revoked';
  invitedBy: mongoose.Types.ObjectId | null;
  acceptedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const CompanyMembershipSchema = new Schema<CompanyMembershipDocument>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User', index: true },
    companyId: { type: Schema.Types.ObjectId, required: true, ref: 'Company', index: true },
    role: { type: String, required: true, enum: ['company_owner', 'recruiter'] },
    status: {
      type: String,
      required: true,
      enum: ['active', 'suspended', 'revoked'],
      default: 'active',
    },
    invitedBy: { type: Schema.Types.ObjectId, default: null, ref: 'User' },
    acceptedAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true, collection: 'companyMemberships', versionKey: false },
);

CompanyMembershipSchema.index({ userId: 1, companyId: 1, role: 1 }, { unique: true });
CompanyMembershipSchema.index({ companyId: 1, status: 1 });

export const CompanyMembershipModel: Model<CompanyMembershipDocument> =
  (mongoose.models.CompanyMembership as Model<CompanyMembershipDocument>) ??
  mongoose.model<CompanyMembershipDocument>('CompanyMembership', CompanyMembershipSchema);