import { Types, type HydratedDocument } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { InterviewModel, type InterviewDocument } from './interview.model.js';
import { ApplicationModel } from '../applications/application.model.js';
import { DriveModel } from '../drives/drive.model.js';
import { DriveStageModel } from '../drives/drive-stage.model.js';
import type { ScheduleInterviewInput, CandidateResponseInput } from './interview.schemas.js';
import { notify } from '../notifications/notification.service.js';

/**
 * Check for scheduling conflicts among interviewers.
 * Rejects if any interviewer already has an interview overlapping the
 * proposed time range (using UTC instant comparison).
 */
async function detectConflicts(
  interviewerIds: Types.ObjectId[],
  start: Date,
  end: Date,
  excludeInterviewId: Types.ObjectId | null,
): Promise<void> {
  const filter: Record<string, unknown> = {
    interviewerIds: { $in: interviewerIds },
    status: { $in: ['scheduled', 'completed'] },
    scheduledStartAt: { $lt: end },
    scheduledEndAt: { $gt: start },
  };
  if (excludeInterviewId) {
    filter._id = { $ne: excludeInterviewId };
  }
  const conflict = await InterviewModel.findOne(filter).lean().exec();
  if (conflict) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'One or more interviewers are already booked during this time.',
      HttpStatus.CONFLICT,
    );
  }
}

export async function scheduleInterview(
  institutionId: string,
  actorUserId: string,
  input: ScheduleInterviewInput,
): Promise<HydratedDocument<InterviewDocument>> {
  if (input.scheduledEndAt <= input.scheduledStartAt) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'scheduledEndAt must be after scheduledStartAt.',
      HttpStatus.BAD_REQUEST,
    );
  }

  // Validate application belongs to institution
  const application = await ApplicationModel.findOne({
    _id: new Types.ObjectId(input.applicationId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (!application) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Application not found.', HttpStatus.NOT_FOUND);
  }

  // Validate drive + stage belong together
  if (input.driveId) {
    const drive = await DriveModel.findOne({
      _id: new Types.ObjectId(input.driveId),
      institutionId: new Types.ObjectId(institutionId),
    }).exec();
    if (!drive) {
      throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Drive not found.', HttpStatus.NOT_FOUND);
    }
    if (input.stageId) {
      const stage = await DriveStageModel.findOne({
        _id: new Types.ObjectId(input.stageId),
        driveId: drive._id,
      }).exec();
      if (!stage) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Stage not found in drive.', HttpStatus.BAD_REQUEST);
      }
    }
  }

  const interviewerIds = input.interviewerIds.map((id) => new Types.ObjectId(id));
  await detectConflicts(interviewerIds, input.scheduledStartAt, input.scheduledEndAt, null);

  const interview = await InterviewModel.create({
    institutionId: new Types.ObjectId(institutionId),
    applicationId: application._id,
    driveId: input.driveId ? new Types.ObjectId(input.driveId) : null,
    stageId: input.stageId ? new Types.ObjectId(input.stageId) : null,
    scheduledStartAt: input.scheduledStartAt,
    scheduledEndAt: input.scheduledEndAt,
    timezone: input.timezone,
    mode: input.mode,
    locationOrMeetingRef: input.locationOrMeetingRef ?? null,
    interviewerIds,
    candidateResponse: 'pending',
    candidateResponseAt: null,
    candidateResponseReason: null,
    status: 'scheduled',
    rescheduleReason: null,
    supersededByInterviewId: null,
    notes: null,
    notesVisibility: input.notesVisibility ?? 'internal',
    createdBy: new Types.ObjectId(actorUserId),
  });

  const app = await ApplicationModel.findById(interview.applicationId).lean();
  if (app) {
    void notify({
      userId: String(app.studentUserId),
      institutionId: String(interview.institutionId),
      eventType: 'interview.scheduled',
      title: 'Interview scheduled',
      body: `An interview has been scheduled for ${interview.scheduledStartAt.toISOString()}.`,
      safeLink: `/student/interviews/${interview._id}`,
      dedupeKey: `interview:${interview._id}:scheduled`,
    });
  }

  return interview;
}

export async function candidateRespond(
  applicationId: string,
  interviewId: string,
  input: CandidateResponseInput,
): Promise<HydratedDocument<InterviewDocument>> {
  const interview = await InterviewModel.findOne({
    _id: new Types.ObjectId(interviewId),
    applicationId: new Types.ObjectId(applicationId),
    status: 'scheduled',
  }).exec();
  if (!interview) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Interview not found.', HttpStatus.NOT_FOUND);
  }
  interview.candidateResponse = input.response;
  interview.candidateResponseAt = new Date();
  interview.candidateResponseReason = input.reason ?? null;
  await interview.save();
  return interview;
}

export async function rescheduleInterview(
  institutionId: string,
  interviewId: string,
  actorUserId: string,
  input: { scheduledStartAt: Date; scheduledEndAt: Date; timezone: string; reason: string },
): Promise<HydratedDocument<InterviewDocument>> {
  if (input.scheduledEndAt <= input.scheduledStartAt) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'scheduledEndAt must be after scheduledStartAt.',
      HttpStatus.BAD_REQUEST,
    );
  }

  const oldInterview = await InterviewModel.findOne({
    _id: new Types.ObjectId(interviewId),
    institutionId: new Types.ObjectId(institutionId),
    status: 'scheduled',
  }).exec();
  if (!oldInterview) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Interview not found.', HttpStatus.NOT_FOUND);
  }

  await detectConflicts(
    oldInterview.interviewerIds,
    input.scheduledStartAt,
    input.scheduledEndAt,
    oldInterview._id,
  );

  // Create new interview
  const newInterview = await InterviewModel.create({
    institutionId: oldInterview.institutionId,
    applicationId: oldInterview.applicationId,
    driveId: oldInterview.driveId,
    stageId: oldInterview.stageId,
    scheduledStartAt: input.scheduledStartAt,
    scheduledEndAt: input.scheduledEndAt,
    timezone: input.timezone,
    mode: oldInterview.mode,
    locationOrMeetingRef: oldInterview.locationOrMeetingRef,
    interviewerIds: oldInterview.interviewerIds,
    candidateResponse: 'pending',
    candidateResponseAt: null,
    candidateResponseReason: null,
    status: 'scheduled',
    rescheduleReason: input.reason,
    supersededByInterviewId: null,
    notes: oldInterview.notes,
    notesVisibility: oldInterview.notesVisibility,
    createdBy: new Types.ObjectId(actorUserId),
  });

  // Mark old as superseded
  oldInterview.status = 'superseded';
  oldInterview.supersededByInterviewId = newInterview._id;
  await oldInterview.save();

  return newInterview;
}

export async function recordAttendance(
  institutionId: string,
  interviewId: string,
  input: { status: 'completed' | 'no_show'; notes?: string | null },
): Promise<HydratedDocument<InterviewDocument>> {
  const interview = await InterviewModel.findOne({
    _id: new Types.ObjectId(interviewId),
    institutionId: new Types.ObjectId(institutionId),
    status: 'scheduled',
  }).exec();
  if (!interview) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Interview not found.', HttpStatus.NOT_FOUND);
  }
  interview.status = input.status;
  if (input.notes !== undefined) interview.notes = input.notes;
  await interview.save();
  return interview;
}

export async function listApplicationInterviews(applicationId: string) {
  return InterviewModel.find({
    applicationId: new Types.ObjectId(applicationId),
  })
    .sort({ scheduledStartAt: -1 })
    .lean()
    .exec();
}

export async function listInstitutionInterviews(institutionId: string) {
  return InterviewModel.find({
    institutionId: new Types.ObjectId(institutionId),
    status: { $in: ['scheduled', 'completed'] },
  })
    .sort({ scheduledStartAt: 1 })
    .lean()
    .exec();
}

export async function listCompanyInterviews(companyId: string) {
  // Interviews for applications belonging to this company
  const apps = await ApplicationModel.find({ companyId: new Types.ObjectId(companyId) })
    .select('_id')
    .lean()
    .exec();
  const appIds = apps.map((a) => a._id);

  return InterviewModel.find({
    applicationId: { $in: appIds },
    status: { $in: ['scheduled', 'completed'] },
  })
    .sort({ scheduledStartAt: 1 })
    .lean()
    .exec();
}

export async function getCompanyInterview(companyId: string, interviewId: string) {
  const interview = await InterviewModel.findOne({
    _id: new Types.ObjectId(interviewId),
    status: { $in: ['scheduled', 'completed'] },
  }).exec();
  if (!interview) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Interview not found.', HttpStatus.NOT_FOUND);
  }
  // Verify the underlying application belongs to this company
  const app = await ApplicationModel.findOne({
    _id: interview.applicationId,
    companyId: new Types.ObjectId(companyId),
  }).exec();
  if (!app) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Interview not found.', HttpStatus.NOT_FOUND);
  }
  return interview;
}