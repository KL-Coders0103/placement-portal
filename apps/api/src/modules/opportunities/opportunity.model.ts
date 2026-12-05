import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Opportunity — the job or internship a recruiter offers and an institution
 * approves for a specific set of cohorts.
 *
 * State machine (validated in the service layer):
 *
 *   draft ──submit──► submitted ──approve──► approved ──publish──► published
 *     ▲                  │                                            │
 *     │                  │──request_changes──► changes_requested      │
 *     │                  │                        │                   │
 *     │◄─────────────────┼────────────────────────┘                   │
 *     │                  │──reject──► rejected                        │
 *     │                                                               │
 *     │                                                               ▼
 *     └────────────────────────────────────────────────────────── closed
 *
 * Only `published` opportunities are visible to students.
 *
 * Eligibility criteria are captured here but evaluated in Phase 07.
 */

export interface EligibilityCriteria {
  programIds: mongoose.Types.ObjectId[];
  departmentIds: mongoose.Types.ObjectId[];
  graduationYears: number[];
  minimumCgpa: number | null;
  cgpaScale: '10' | '4' | '100';
  allowActiveBacklogs: boolean;
  maximumActiveBacklogs: number | null;
}

export interface OpportunityDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  companyId: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;

  // Content
  title: string;
  type: 'internship' | 'full_time' | 'part_time' | 'contract';
  description: string;
  responsibilities: string[];
  skills: string[];
  location: string;
  workMode: 'onsite' | 'hybrid' | 'remote';
  compensation: { amount: number; currency: string; period: 'month' | 'year' | 'stipend' } | null;
  openings: number;

  // Visibility
  visibilityCohortIds: mongoose.Types.ObjectId[];
  applicationOpensAt: Date;
  applicationClosesAt: Date;

  // Eligibility criteria (evaluated in Phase 07)
  eligibilityCriteria: EligibilityCriteria;

  // State machine
  status:
    | 'draft'
    | 'submitted'
    | 'changes_requested'
    | 'rejected'
    | 'approved'
    | 'published'
    | 'paused'
    | 'closed'
    | 'archived';

  reviewVersion: number;
  publishedAt: Date | null;
  closedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

const EligibilityCriteriaSchema = new Schema<EligibilityCriteria>(
  {
    programIds: { type: [Schema.Types.ObjectId], default: [] },
    departmentIds: { type: [Schema.Types.ObjectId], default: [] },
    graduationYears: { type: [Number], default: [] },
    minimumCgpa: { type: Number, default: null },
    cgpaScale: { type: String, required: true, enum: ['10', '4', '100'], default: '10' },
    allowActiveBacklogs: { type: Boolean, required: true, default: true },
    maximumActiveBacklogs: { type: Number, default: null },
  },
  { _id: false },
);

const OpportunitySchema = new Schema<OpportunityDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution', index: true },
    companyId: { type: Schema.Types.ObjectId, required: true, ref: 'Company', index: true },
    createdBy: { type: Schema.Types.ObjectId, required: true, ref: 'User' },

    title: { type: String, required: true, trim: true, maxlength: 200 },
    type: {
      type: String,
      required: true,
      enum: ['internship', 'full_time', 'part_time', 'contract'],
    },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    responsibilities: { type: [String], default: [] },
    skills: { type: [String], default: [] },
    location: { type: String, required: true, trim: true, maxlength: 200 },
    workMode: { type: String, required: true, enum: ['onsite', 'hybrid', 'remote'] },
    compensation: {
      type: new Schema(
        {
          amount: { type: Number, required: true },
          currency: { type: String, required: true, default: 'INR' },
          period: { type: String, required: true, enum: ['month', 'year', 'stipend'] },
        },
        { _id: false },
      ),
      default: null,
    },
    openings: { type: Number, required: true, min: 1 },

    visibilityCohortIds: { type: [Schema.Types.ObjectId], default: [] },
    applicationOpensAt: { type: Date, required: true },
    applicationClosesAt: { type: Date, required: true },

    eligibilityCriteria: { type: EligibilityCriteriaSchema, required: true },

    status: {
      type: String,
      required: true,
      enum: [
        'draft',
        'submitted',
        'changes_requested',
        'rejected',
        'approved',
        'published',
        'paused',
        'closed',
        'archived',
      ],
      default: 'draft',
    },

    reviewVersion: { type: Number, required: true, default: 1 },
    publishedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'opportunities', versionKey: false },
);

// Query patterns
OpportunitySchema.index({ institutionId: 1, status: 1, applicationClosesAt: 1 });
OpportunitySchema.index({ companyId: 1, status: 1 });
OpportunitySchema.index({ institutionId: 1, visibilityCohortIds: 1, status: 1 });

export const OpportunityModel: Model<OpportunityDocument> =
  (mongoose.models.Opportunity as Model<OpportunityDocument>) ??
  mongoose.model<OpportunityDocument>('Opportunity', OpportunitySchema);