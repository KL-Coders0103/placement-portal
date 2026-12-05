import mongoose, { Schema, type Model } from 'mongoose';

export interface CompanyInvitationDocument {
  _id: mongoose.Types.ObjectId;
  companyId: mongoose.Types.ObjectId;
  emailNormalized: string;
  role: 'recruiter';
  tokenHash: string;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  invitedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const CompanyInvitationSchema = new Schema<CompanyInvitationDocument>(
  {
    companyId: { type: Schema.Types.ObjectId, required: true, ref: 'Company', index: true },
    emailNormalized: { type: String, required: true, lowercase: true, trim: true },
    role: { type: String, required: true, enum: ['recruiter'] },
    tokenHash: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    acceptedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    invitedBy: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  },
  { timestamps: true, collection: 'companyInvitations', versionKey: false },
);

CompanyInvitationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
CompanyInvitationSchema.index({ companyId: 1, emailNormalized: 1, acceptedAt: 1 });

export const CompanyInvitationModel: Model<CompanyInvitationDocument> =
  (mongoose.models.CompanyInvitation as Model<CompanyInvitationDocument>) ??
  mongoose.model<CompanyInvitationDocument>('CompanyInvitation', CompanyInvitationSchema);