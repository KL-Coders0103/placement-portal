import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Membership — a user's role within an institution OR a company.
 *
 * A user can have many memberships. Every protected request resolves the
 * active membership from the DB — the client can never assert its own role.
 *
 * SECURITY_GUIDELINES.md §5 and §13.
 */
export type InstitutionRole = 'placement_admin' | 'placement_reviewer' | 'placement_director' | 'student';
export type CompanyRole = 'company_owner' | 'recruiter';
export type MembershipRole = InstitutionRole | CompanyRole;

export interface MembershipDocument {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  scope: 'institution' | 'company';
  institutionId: mongoose.Types.ObjectId | null;
  companyId: mongoose.Types.ObjectId | null;
  role: MembershipRole;
  status: 'active' | 'suspended' | 'revoked';
  createdAt: Date;
  updatedAt: Date;
}

const MembershipSchema = new Schema<MembershipDocument>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User', index: true },
    scope: { type: String, required: true, enum: ['institution', 'company'] },
    institutionId: { type: Schema.Types.ObjectId, default: null, ref: 'Institution' },
    companyId: { type: Schema.Types.ObjectId, default: null, ref: 'Company' },
    role: {
      type: String,
      required: true,
      enum: [
        'placement_admin',
        'placement_reviewer',
        'placement_director',
        'student',
        'company_owner',
        'recruiter',
      ],
    },
    status: {
      type: String,
      required: true,
      enum: ['active', 'suspended', 'revoked'],
      default: 'active',
    },
  },
  { timestamps: true, collection: 'memberships', versionKey: false },
);

// A user cannot have the same role twice in the same scope
MembershipSchema.index(
  { userId: 1, institutionId: 1, role: 1 },
  { unique: true, partialFilterExpression: { institutionId: { $type: 'objectId' } } },
);
MembershipSchema.index(
  { userId: 1, companyId: 1, role: 1 },
  { unique: true, partialFilterExpression: { companyId: { $type: 'objectId' } } },
);

export const MembershipModel: Model<MembershipDocument> =
  (mongoose.models.Membership as Model<MembershipDocument>) ??
  mongoose.model<MembershipDocument>('Membership', MembershipSchema);