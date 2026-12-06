import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Per-application progress through a drive.
 *
 * One record per (driveId, applicationId).
 * The stageProgress array is append-only — every advance, assessment result,
 * or interview note is a new entry.
 */
export interface DriveCandidateDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  driveId: mongoose.Types.ObjectId;
  applicationId: mongoose.Types.ObjectId;
  currentStageId: mongoose.Types.ObjectId | null;
  stageProgress: Array<{
    stageId: mongoose.Types.ObjectId;
    status: 'pending' | 'in_progress' | 'passed' | 'failed' | 'no_show';
    assessmentOutcome: 'pass' | 'fail' | 'pending' | null;
    notes: string | null;
    notesVisibility: 'internal' | 'candidate_visible';
    recordedBy: mongoose.Types.ObjectId;
    recordedAt: Date;
  }>;
  overallStatus: 'active' | 'completed' | 'dropped';
  createdAt: Date;
  updatedAt: Date;
}

const StageProgressSchema = new Schema(
  {
    stageId: { type: Schema.Types.ObjectId, required: true, ref: 'DriveStage' },
    status: {
      type: String,
      required: true,
      enum: ['pending', 'in_progress', 'passed', 'failed', 'no_show'],
      default: 'pending',
    },
    assessmentOutcome: {
      type: String,
      default: null,
      enum: ['pass', 'fail', 'pending', null],
    },
    notes: { type: String, default: null, maxlength: 2000 },
    notesVisibility: {
      type: String,
      required: true,
      enum: ['internal', 'candidate_visible'],
      default: 'internal',
    },
    recordedBy: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    recordedAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
);

const DriveCandidateSchema = new Schema<DriveCandidateDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution' },
    driveId: { type: Schema.Types.ObjectId, required: true, ref: 'Drive', index: true },
    applicationId: { type: Schema.Types.ObjectId, required: true, ref: 'Application', index: true },
    currentStageId: { type: Schema.Types.ObjectId, default: null, ref: 'DriveStage' },
    stageProgress: { type: [StageProgressSchema], default: [] },
    overallStatus: {
      type: String,
      required: true,
      enum: ['active', 'completed', 'dropped'],
      default: 'active',
    },
  },
  { timestamps: true, collection: 'driveCandidates', versionKey: false },
);

DriveCandidateSchema.index({ driveId: 1, applicationId: 1 }, { unique: true });

export const DriveCandidateModel: Model<DriveCandidateDocument> =
  (mongoose.models.DriveCandidate as Model<DriveCandidateDocument>) ??
  mongoose.model<DriveCandidateDocument>('DriveCandidate', DriveCandidateSchema);