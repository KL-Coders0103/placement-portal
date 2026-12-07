import { Types, type HydratedDocument } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { AnnouncementModel, type AnnouncementDocument } from './announcement.model.js';
import { StudentProfileModel } from '../students/student-profile.model.js';
import type { z } from 'zod';
import type { createAnnouncementSchema } from './announcement.schemas.js';

type CreateAnnouncementInput = z.infer<typeof createAnnouncementSchema>;

export async function createAnnouncement(
  institutionId: string,
  userId: string,
  input: CreateAnnouncementInput,
): Promise<HydratedDocument<AnnouncementDocument>> {
  const status = input.publishAt <= new Date() ? 'published' : 'scheduled';
  return AnnouncementModel.create({
    institutionId: new Types.ObjectId(institutionId),
    title: input.title,
    body: input.body,
    audienceRules: {
      cohortIds: input.audienceRules.cohortIds.map((id) => new Types.ObjectId(id)),
      programIds: input.audienceRules.programIds.map((id) => new Types.ObjectId(id)),
      roles: input.audienceRules.roles,
      all: input.audienceRules.all,
    },
    publishAt: input.publishAt,
    expiresAt: input.expiresAt ?? null,
    status,
    createdBy: new Types.ObjectId(userId),
  });
}

export async function listInstitutionAnnouncements(institutionId: string) {
  return AnnouncementModel.find({ institutionId: new Types.ObjectId(institutionId) })
    .sort({ publishAt: -1 })
    .limit(100)
    .lean()
    .exec();
}

/**
 * List announcements visible to a specific student.
 * Filters by:
 *   - status: published (or scheduled with publishAt <= now)
 *   - publishAt <= now
 *   - not expired
 *   - audienceRules match student's cohort/program/role or all=true
 */
export async function listStudentAnnouncements(
  institutionId: string,
  studentProfileId: string,
) {
  const profile = await StudentProfileModel.findById(new Types.ObjectId(studentProfileId)).lean().exec();
  if (!profile) return [];

  const now = new Date();
  return AnnouncementModel.find({
    institutionId: new Types.ObjectId(institutionId),
    status: 'published',
    publishAt: { $lte: now },
    $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    $and: [
      {
        $or: [
          { 'audienceRules.all': true },
          { 'audienceRules.cohortIds': profile.academic.cohortId },
          { 'audienceRules.programIds': profile.academic.programId },
          { 'audienceRules.roles': 'student' },
        ],
      },
    ],
  })
    .sort({ publishAt: -1 })
    .limit(50)
    .lean()
    .exec();
}

export async function archiveAnnouncement(
  institutionId: string,
  announcementId: string,
): Promise<HydratedDocument<AnnouncementDocument>> {
  const updated = await AnnouncementModel.findOneAndUpdate(
    { _id: new Types.ObjectId(announcementId), institutionId: new Types.ObjectId(institutionId) },
    { $set: { status: 'archived' } },
    { new: true },
  ).exec();
  if (!updated) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Announcement not found.', HttpStatus.NOT_FOUND);
  }
  return updated;
}