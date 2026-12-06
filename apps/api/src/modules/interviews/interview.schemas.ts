import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/);

export const scheduleInterviewSchema = z.object({
  applicationId: objectId,
  driveId: objectId.nullable().optional(),
  stageId: objectId.nullable().optional(),
  scheduledStartAt: z.coerce.date(),
  scheduledEndAt: z.coerce.date(),
  timezone: z.string().min(1).max(60),
  mode: z.enum(['onsite', 'video', 'phone']),
  locationOrMeetingRef: z.string().max(500).nullable().optional(),
  interviewerIds: z.array(objectId).max(20),
  notesVisibility: z.enum(['internal', 'candidate_visible']).optional(),
});

export const candidateResponseSchema = z.object({
  response: z.enum(['confirmed', 'declined', 'reschedule_requested']),
  reason: z.string().max(1000).nullable().optional(),
});

export const rescheduleInterviewSchema = z.object({
  scheduledStartAt: z.coerce.date(),
  scheduledEndAt: z.coerce.date(),
  timezone: z.string().min(1).max(60),
  reason: z.string().min(1).max(1000),
});

export const recordAttendanceSchema = z.object({
  status: z.enum(['completed', 'no_show']),
  notes: z.string().max(2000).nullable().optional(),
});

export type ScheduleInterviewInput = z.infer<typeof scheduleInterviewSchema>;
export type CandidateResponseInput = z.infer<typeof candidateResponseSchema>;