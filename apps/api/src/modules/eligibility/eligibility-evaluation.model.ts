import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Append-only record of every eligibility evaluation.
 *
 * Snapshot fields (criteriaVersion, profileVersion, policyVersion) make it
 * possible to reproduce an evaluation from history. Phase 14 can add a
 * "replay" tool that re-runs against snapshotted inputs.
 */
export interface EligibilityEvaluationDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  opportunityId: mongoose.Types.ObjectId;
  studentProfileId: mongoose.Types.ObjectId;
  studentUserId: mongoose.Types.ObjectId;

  result: 'ELIGIBLE' | 'INELIGIBLE' | 'NEEDS_REVIEW';
  criteriaVersion: number;
  profileVersion: number;
  policyVersion: number | null;

  breakdown: Array<{
    code: string;
    label: string;
    status: 'passed' | 'failed' | 'missing';
    required: string;
    actual: string;
    explanation: string;
  }>;

  override: {
    actorUserId: mongoose.Types.ObjectId;
    reason: string;
    newResult: 'ELIGIBLE' | 'INELIGIBLE';
    overriddenAt: Date;
  } | null;

  createdAt: Date;
}

const BreakdownSchema = new Schema(
  {
    code: { type: String, required: true },
    label: { type: String, required: true },
    status: { type: String, required: true, enum: ['passed', 'failed', 'missing'] },
    required: { type: String, required: true },
    actual: { type: String, required: true },
    explanation: { type: String, required: true },
  },
  { _id: false },
);

const OverrideSchema = new Schema(
  {
    actorUserId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    reason: { type: String, required: true, maxlength: 1000 },
    newResult: { type: String, required: true, enum: ['ELIGIBLE', 'INELIGIBLE'] },
    overriddenAt: { type: Date, required: true },
  },
  { _id: false },
);

const EligibilityEvaluationSchema = new Schema<EligibilityEvaluationDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution', index: true },
    opportunityId: { type: Schema.Types.ObjectId, required: true, ref: 'Opportunity', index: true },
    studentProfileId: { type: Schema.Types.ObjectId, required: true, ref: 'StudentProfile', index: true },
    studentUserId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },

    result: { type: String, required: true, enum: ['ELIGIBLE', 'INELIGIBLE', 'NEEDS_REVIEW'] },
    criteriaVersion: { type: Number, required: true },
    profileVersion: { type: Number, required: true },
    policyVersion: { type: Number, default: null },

    breakdown: { type: [BreakdownSchema], required: true },

    override: { type: OverrideSchema, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'eligibilityEvaluations', versionKey: false },
);

// Query: latest evaluation for a student + opportunity
EligibilityEvaluationSchema.index({ studentProfileId: 1, opportunityId: 1, createdAt: -1 });
// Query: evaluations for an opportunity
EligibilityEvaluationSchema.index({ opportunityId: 1, createdAt: -1 });

export const EligibilityEvaluationModel: Model<EligibilityEvaluationDocument> =
  (mongoose.models.EligibilityEvaluation as Model<EligibilityEvaluationDocument>) ??
  mongoose.model<EligibilityEvaluationDocument>('EligibilityEvaluation', EligibilityEvaluationSchema);