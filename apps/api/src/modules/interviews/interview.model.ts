import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Interview scheduled for an application, tied to a drive + stage.
 *
 * Timezone handling:
 *   - scheduledStartAt / scheduledEndAt are UTC instants
 *   - timezone is the IANA zone the interview was scheduled in
 *     (used for display: "14:30 IST (Asia/Kolkata)")
 *
 * Candidate response:
 *   - pending → confirmed | declined | reschedule_requested
 *
 * Reschedule:
 *   - A new interview record is created; the old one is marked 'superseded'
 *   - Full history preserved
 */
export interface InterviewDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  applicationId: mongoose.Types.ObjectId;
  driveId: mongoose.Types.ObjectId | null;
  stageId: mongoose.Types.ObjectId | null;

  scheduledStartAt: Date;
  scheduledEndAt: Date;
  timezone: string;
  mode: 'onsite' | 'video' | 'phone';
  locationOrMeetingRef: string | null;
  interviewerIds: mongoose.Types.ObjectId[];

  candidateResponse: 'pending' | 'confirmed' | 'declined' | 'reschedule_requested';
  candidateResponseAt: Date | null;
  candidateResponseReason: string | null;

  status: 'scheduled' | 'completed' | 'no_show' | 'cancelled' | 'superseded';
  rescheduleReason: string | null;
  supersededByInterviewId: mongoose.Types.ObjectId | null;

  notes: string | null;
  notesVisibility: 'internal' | 'candidate_visible';

  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const InterviewSchema = new Schema<InterviewDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution', index: true },
    applicationId: { type: Schema.Types.ObjectId, required: true, ref: 'Application', index: true },
    driveId: { type: Schema.Types.ObjectId, default: null, ref: 'Drive' },
    stageId: { type: Schema.Types.ObjectId, default: null, ref: 'DriveStage' },

    scheduledStartAt: { type: Date, required: true },
    scheduledEndAt: { type: Date, required: true },
    timezone: { type: String, required: true, default: 'Asia/Kolkata' },
    mode: { type: String, required: true, enum: ['onsite', 'video', 'phone'] },
    locationOrMeetingRef: { type: String, default: null, maxlength: 500 },
    interviewerIds: { type: [Schema.Types.ObjectId], default: [], ref: 'User' },

    candidateResponse: {
      type: String,
      required: true,
      enum: ['pending', 'confirmed', 'declined', 'reschedule_requested'],
      default: 'pending',
    },
    candidateResponseAt: { type: Date, default: null },
    candidateResponseReason: { type: String, default: null, maxlength: 1000 },

    status: {
      type: String,
      required: true,
      enum: ['scheduled', 'completed', 'no_show', 'cancelled', 'superseded'],
      default: 'scheduled',
    },
    rescheduleReason: { type: String, default: null, maxlength: 1000 },
    supersededByInterviewId: { type: Schema.Types.ObjectId, default: null, ref: 'Interview' },

    notes: { type: String, default: null, maxlength: 2000 },
    notesVisibility: {
      type: String,
      required: true,
      enum: ['internal', 'candidate_visible'],
      default: 'internal',
    },

    createdBy: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  },
  { timestamps: true, collection: 'interviews', versionKey: false },
);

// Conflict detection query: interviews for an interviewer overlapping a time range
InterviewSchema.index({ interviewerIds: 1, scheduledStartAt: 1, scheduledEndAt: 1 });
// Candidate's interviews
InterviewSchema.index({ applicationId: 1, scheduledStartAt: -1 });
// Upcoming by institution
InterviewSchema.index({ institutionId: 1, scheduledStartAt: 1, status: 1 });

export const InterviewModel: Model<InterviewDocument> =
  (mongoose.models.Interview as Model<InterviewDocument>) ??
  mongoose.model<InterviewDocument>('Interview', InterviewSchema);