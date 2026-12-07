import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Placement outcome — created when an offer is ACCEPTED.
 *
 * This is the source of truth for placement reports.
 * One record per accepted application (unique constraint).
 *
 * The "verified" flag is set by placement admins to mark the outcome
 * as confirmed (per institution policy — some require verification).
 */
export interface PlacementOutcomeDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  companyId: mongoose.Types.ObjectId;
  applicationId: mongoose.Types.ObjectId;
  offerId: mongoose.Types.ObjectId;
  studentProfileId: mongoose.Types.ObjectId;
  studentUserId: mongoose.Types.ObjectId;
  opportunityId: mongoose.Types.ObjectId;

  academicYearId: mongoose.Types.ObjectId | null;
  programId: mongoose.Types.ObjectId | null;
  departmentId: mongoose.Types.ObjectId | null;
  cohortId: mongoose.Types.ObjectId | null;
  graduationYear: number | null;

  roleTitle: string;
  opportunityType: 'internship' | 'full_time' | 'part_time' | 'contract';
  compensation: { amount: number; currency: string; period: string };

  placedAt: Date;
  verified: boolean;
  verifiedAt: Date | null;
  verifiedBy: mongoose.Types.ObjectId | null;

  createdAt: Date;
}

const PlacementOutcomeSchema = new Schema<PlacementOutcomeDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution', index: true },
    companyId: { type: Schema.Types.ObjectId, required: true, ref: 'Company', index: true },
    applicationId: { type: Schema.Types.ObjectId, required: true, ref: 'Application' },
    offerId: { type: Schema.Types.ObjectId, required: true, ref: 'Offer' },
    studentProfileId: { type: Schema.Types.ObjectId, required: true, ref: 'StudentProfile', index: true },
    studentUserId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    opportunityId: { type: Schema.Types.ObjectId, required: true, ref: 'Opportunity', index: true },

    academicYearId: { type: Schema.Types.ObjectId, default: null },
    programId: { type: Schema.Types.ObjectId, default: null, index: true },
    departmentId: { type: Schema.Types.ObjectId, default: null, index: true },
    cohortId: { type: Schema.Types.ObjectId, default: null, index: true },
    graduationYear: { type: Number, default: null, index: true },

    roleTitle: { type: String, required: true },
    opportunityType: {
      type: String,
      required: true,
      enum: ['internship', 'full_time', 'part_time', 'contract'],
    },
    compensation: {
      type: new Schema(
        {
          amount: { type: Number, required: true },
          currency: { type: String, required: true },
          period: { type: String, required: true },
        },
        { _id: false },
      ),
      required: true,
    },

    placedAt: { type: Date, required: true, default: Date.now },
    verified: { type: Boolean, required: true, default: false },
    verifiedAt: { type: Date, default: null },
    verifiedBy: { type: Schema.Types.ObjectId, default: null, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'placementOutcomes', versionKey: false },
);

// One placement per accepted application
PlacementOutcomeSchema.index({ applicationId: 1 }, { unique: true });

export const PlacementOutcomeModel: Model<PlacementOutcomeDocument> =
  (mongoose.models.PlacementOutcome as Model<PlacementOutcomeDocument>) ??
  mongoose.model<PlacementOutcomeDocument>('PlacementOutcome', PlacementOutcomeSchema);