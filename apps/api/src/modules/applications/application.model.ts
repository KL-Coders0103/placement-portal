import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Application status — the canonical state machine.
 *
 *   SUBMITTED → UNDER_REVIEW → SHORTLISTED → INTERVIEW → OFFERED → ACCEPTED
 *                                              ↘ REJECTED
 *                                              ↘ WITHDRAWN
 *
 * Transitions are validated in the service layer.
 */
export type ApplicationStatus =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'SHORTLISTED'
  | 'INTERVIEW'
  | 'OFFERED'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'WITHDRAWN';

export interface ApplicationDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  opportunityId: mongoose.Types.ObjectId;
  companyId: mongoose.Types.ObjectId;
  studentProfileId: mongoose.Types.ObjectId;
  studentUserId: mongoose.Types.ObjectId;

  // Immutable snapshots
  profileSnapshot: {
    profileVersion: number;
    studentNumber: string | null;
    personal: {
      firstName: string;
      lastName: string;
      phone: string | null;
      address: string | null;
      dateOfBirth: Date | null;
    };
    academic: {
      programId: mongoose.Types.ObjectId | null;
      departmentId: mongoose.Types.ObjectId | null;
      cohortId: mongoose.Types.ObjectId | null;
      graduationYear: number | null;
      cgpa: { value: number; scale: '10' | '4' | '100' } | null;
      backlogs: { active: number; historical: number };
    };
    skills: Array<{ name: string; level: string }>;
    projects: Array<{ title: string; description: string; link: string | null; techStack: string[] }>;
    experiences: Array<{
      company: string;
      role: string;
      startDate: Date;
      endDate: Date | null;
      description: string | null;
    }>;
    certifications: Array<{ name: string; issuer: string; issuedAt: Date; link: string | null }>;
  };

  resumeDocumentId: mongoose.Types.ObjectId | null;
  resumeSnapshot: {
    version: number;
    label: string | null;
    uploadedAt: Date;
  } | null;

  eligibilitySnapshot: {
    result: 'ELIGIBLE' | 'INELIGIBLE' | 'NEEDS_REVIEW';
    evaluatedAt: Date;
    criteriaVersion: number;
    profileVersion: number;
    policyVersion: number | null;
    overrideApplied: boolean;
  };

  coverLetter: string | null;

  // Current state projection
  currentStatus: ApplicationStatus;
  statusVersion: number;

  // Reviewers
  assignedReviewerIds: mongoose.Types.ObjectId[];

  submittedAt: Date;
  withdrawnAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

const ProfileSnapshotSchema = new Schema(
  {
    profileVersion: { type: Number, required: true },
    studentNumber: { type: String, default: null },
    personal: {
      firstName: { type: String, required: true },
      lastName: { type: String, required: true },
      phone: { type: String, default: null },
      address: { type: String, default: null },
      dateOfBirth: { type: Date, default: null },
    },
    academic: {
      programId: { type: Schema.Types.ObjectId, default: null },
      departmentId: { type: Schema.Types.ObjectId, default: null },
      cohortId: { type: Schema.Types.ObjectId, default: null },
      graduationYear: { type: Number, default: null },
      cgpa: {
        type: new Schema(
          {
            value: { type: Number, required: true },
            scale: { type: String, required: true, enum: ['10', '4', '100'] },
          },
          { _id: false },
        ),
        default: null,
      },
      backlogs: {
        type: new Schema(
          {
            active: { type: Number, required: true, default: 0 },
            historical: { type: Number, required: true, default: 0 },
          },
          { _id: false },
        ),
        required: true,
      },
    },
    skills: { type: [Schema.Types.Mixed], default: [] },
    projects: { type: [Schema.Types.Mixed], default: [] },
    experiences: { type: [Schema.Types.Mixed], default: [] },
    certifications: { type: [Schema.Types.Mixed], default: [] },
  },
  { _id: false },
);

const ResumeSnapshotSchema = new Schema(
  {
    version: { type: Number, required: true },
    label: { type: String, default: null },
    uploadedAt: { type: Date, required: true },
  },
  { _id: false },
);

const EligibilitySnapshotSchema = new Schema(
  {
    result: { type: String, required: true, enum: ['ELIGIBLE', 'INELIGIBLE', 'NEEDS_REVIEW'] },
    evaluatedAt: { type: Date, required: true },
    criteriaVersion: { type: Number, required: true },
    profileVersion: { type: Number, required: true },
    policyVersion: { type: Number, default: null },
    overrideApplied: { type: Boolean, required: true, default: false },
  },
  { _id: false },
);

const ApplicationSchema = new Schema<ApplicationDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution', index: true },
    opportunityId: { type: Schema.Types.ObjectId, required: true, ref: 'Opportunity', index: true },
    companyId: { type: Schema.Types.ObjectId, required: true, ref: 'Company', index: true },
    studentProfileId: { type: Schema.Types.ObjectId, required: true, ref: 'StudentProfile', index: true },
    studentUserId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },

    profileSnapshot: { type: ProfileSnapshotSchema, required: true },
    resumeDocumentId: { type: Schema.Types.ObjectId, default: null, ref: 'Resume' },
    resumeSnapshot: { type: ResumeSnapshotSchema, default: null },
    eligibilitySnapshot: { type: EligibilitySnapshotSchema, required: true },
    coverLetter: { type: String, default: null, maxlength: 5000 },

    currentStatus: {
      type: String,
      required: true,
      enum: ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'OFFERED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'],
      default: 'SUBMITTED',
    },
    statusVersion: { type: Number, required: true, default: 1 },

    assignedReviewerIds: { type: [Schema.Types.ObjectId], default: [] },

    submittedAt: { type: Date, required: true, default: Date.now },
    withdrawnAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'applications', versionKey: false },
);

// Enforce one application per student per opportunity at the DB level
ApplicationSchema.index(
  { studentProfileId: 1, opportunityId: 1 },
  { unique: true },
);
ApplicationSchema.index({ institutionId: 1, currentStatus: 1, submittedAt: -1 });
ApplicationSchema.index({ companyId: 1, opportunityId: 1 });

export const ApplicationModel: Model<ApplicationDocument> =
  (mongoose.models.Application as Model<ApplicationDocument>) ??
  mongoose.model<ApplicationDocument>('Application', ApplicationSchema);