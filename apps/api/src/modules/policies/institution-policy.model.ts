import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Institution policy — the versioned configuration that controls all
 * institution-specific business rules.
 *
 * IMMUTABLE once created. Changes create a NEW version with a new
 * effectiveFrom date. Prior eligibility evaluations keep the version they
 * used. See PRODUCT_REQUIREMENTS.md §6 and DATABASE_SCHEMA.md.
 */

export interface EligibilityRules {
  cgpaScale: '10' | '4' | '100';
  minimumCgpa: number | null;
  allowActiveBacklogs: boolean;
  maximumActiveBacklogs: number | null;
  allowHistoricalBacklogs: boolean;
  graduationYearsAllowed: number[];
}

export interface ProfileRequirements {
  requireStudentNumber: boolean;
  requireCgpa: boolean;
  requireResume: boolean;
  requiredSections: Array<'personal' | 'academic' | 'skills' | 'projects' | 'experience' | 'certifications'>;
}

export interface ApplicationRules {
  maximumActiveApplications: number | null;
  withdrawalAllowedBeforeDeadlineHours: number;
  offerAcceptanceClosesOtherApplications: boolean;
}

export interface RecruiterVisibility {
  canSeeContact: boolean;
  canSeeCgpa: boolean;
  canSeeBacklogs: boolean;
  canSeeResume: boolean;
}

export interface RetentionRules {
  resumeRetentionDays: number;
  applicationRetentionDays: number;
  auditRetentionDays: number;
}

export interface InstitutionPolicyDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  version: number;
  effectiveFrom: Date;
  eligibility: EligibilityRules;
  profileRequirements: ProfileRequirements;
  applicationRules: ApplicationRules;
  recruiterVisibility: RecruiterVisibility;
  retention: RetentionRules;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
}

const EligibilitySchema = new Schema<EligibilityRules>(
  {
    cgpaScale: { type: String, required: true, enum: ['10', '4', '100'] },
    minimumCgpa: { type: Number, default: null },
    allowActiveBacklogs: { type: Boolean, required: true, default: true },
    maximumActiveBacklogs: { type: Number, default: null },
    allowHistoricalBacklogs: { type: Boolean, required: true, default: true },
    graduationYearsAllowed: { type: [Number], default: [] },
  },
  { _id: false },
);

const ProfileRequirementsSchema = new Schema<ProfileRequirements>(
  {
    requireStudentNumber: { type: Boolean, required: true, default: true },
    requireCgpa: { type: Boolean, required: true, default: true },
    requireResume: { type: Boolean, required: true, default: true },
    requiredSections: {
      type: [String],
      default: ['personal', 'academic'],
    },
  },
  { _id: false },
);

const ApplicationRulesSchema = new Schema<ApplicationRules>(
  {
    maximumActiveApplications: { type: Number, default: null },
    withdrawalAllowedBeforeDeadlineHours: { type: Number, required: true, default: 24 },
    offerAcceptanceClosesOtherApplications: { type: Boolean, required: true, default: false },
  },
  { _id: false },
);

const RecruiterVisibilitySchema = new Schema<RecruiterVisibility>(
  {
    canSeeContact: { type: Boolean, required: true, default: false },
    canSeeCgpa: { type: Boolean, required: true, default: true },
    canSeeBacklogs: { type: Boolean, required: true, default: true },
    canSeeResume: { type: Boolean, required: true, default: true },
  },
  { _id: false },
);

const RetentionSchema = new Schema<RetentionRules>(
  {
    resumeRetentionDays: { type: Number, required: true, default: 365 },
    applicationRetentionDays: { type: Number, required: true, default: 730 },
    auditRetentionDays: { type: Number, required: true, default: 1825 },
  },
  { _id: false },
);

const InstitutionPolicySchema = new Schema<InstitutionPolicyDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution' },
    version: { type: Number, required: true, min: 1 },
    effectiveFrom: { type: Date, required: true },
    eligibility: { type: EligibilitySchema, required: true },
    profileRequirements: { type: ProfileRequirementsSchema, required: true },
    applicationRules: { type: ApplicationRulesSchema, required: true },
    recruiterVisibility: { type: RecruiterVisibilitySchema, required: true },
    retention: { type: RetentionSchema, required: true },
    createdBy: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'institutionPolicies', versionKey: false },
);

InstitutionPolicySchema.index({ institutionId: 1, version: 1 }, { unique: true });
InstitutionPolicySchema.index({ institutionId: 1, effectiveFrom: -1 });

export const InstitutionPolicyModel: Model<InstitutionPolicyDocument> =
  (mongoose.models.InstitutionPolicy as Model<InstitutionPolicyDocument>) ??
  mongoose.model<InstitutionPolicyDocument>('InstitutionPolicy', InstitutionPolicySchema);