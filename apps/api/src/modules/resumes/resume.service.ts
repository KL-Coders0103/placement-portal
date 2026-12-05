import { randomUUID, createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { ResumeModel, type ResumeDocument } from './resume.model.js';
import {
  presignUpload,
  presignDownload,
  headObject,
  getObjectBytes,
  deleteObject,
} from '../../lib/storage.js';
import { scanFile } from '../../lib/scanner.js';

/**
 * Server-generated object key. NEVER uses client input — only a random UUID
 * plus the institution id for logical grouping.
 */
function generateObjectKey(institutionId: string, userId: string): string {
  return `institutions/${institutionId}/users/${userId}/resumes/${randomUUID()}.pdf`;
}

/**
 * Step 1 — student requests an upload intent.
 * Server validates the request, generates a presigned PUT URL.
 * Nothing is stored in DB yet.
 */
export async function createUploadIntent(
  userId: string,
  institutionId: string,
  input: { originalFilename: string; sizeBytes: number; label?: string | null },
): Promise<{ objectKey: string; uploadUrl: string; expiresIn: number }> {
  // Check that the student doesn't already have 20 resumes — sane limit
  const count = await ResumeModel.countDocuments({
    userId: new Types.ObjectId(userId),
    deletedAt: null,
  });
  if (count >= 20) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'Maximum 20 resumes. Delete an older one first.',
      HttpStatus.BAD_REQUEST,
    );
  }

  const objectKey = generateObjectKey(institutionId, userId);
  const uploadUrl = await presignUpload(objectKey, 'application/pdf', input.sizeBytes);

  return { objectKey, uploadUrl, expiresIn: 300 };
}

/**
 * Step 2 — after the browser PUTs the file to storage, it calls complete.
 * Server verifies the object actually exists (defends against lying clients),
 * records metadata, and marks as pending for scan.
 */
export async function completeUpload(
  userId: string,
  institutionId: string,
  objectKey: string,
  input: { label?: string | null; isDefault?: boolean },
): Promise<ResumeDocument> {
  // Verify ownership by objectKey prefix
  const expectedPrefix = `institutions/${institutionId}/users/${userId}/resumes/`;
  if (!objectKey.startsWith(expectedPrefix)) {
    throw new AppError(ErrorCode.FORBIDDEN, 'Invalid object key.', HttpStatus.FORBIDDEN);
  }

  // Verify the object actually exists in storage
  const head = await headObject(objectKey);
  if (!head) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'File was not uploaded. Please retry.',
      HttpStatus.BAD_REQUEST,
    );
  }
  if (head.size > 5 * 1024 * 1024) {
    await deleteObject(objectKey);
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'File exceeds 5 MB.', HttpStatus.BAD_REQUEST);
  }

  // Count existing resumes to set version
  const existingCount = await ResumeModel.countDocuments({
    userId: new Types.ObjectId(userId),
    deletedAt: null,
  });

  const isFirstResume = existingCount === 0;

  const resume = await ResumeModel.create({
    userId: new Types.ObjectId(userId),
    institutionId: new Types.ObjectId(institutionId),
    objectKey,
    originalFilename: sanitizeFilename(objectKey),
    mimeType: 'application/pdf',
    sizeBytes: head.size,
    checksum: null,
    scanStatus: 'pending',
    scanReason: null,
    version: existingCount + 1,
    label: input.label ?? null,
    isDefault: input.isDefault === true || isFirstResume,
    uploadedAt: new Date(),
    scannedAt: null,
    deletedAt: null,
  });

  // If this one is default, clear any other default
  if (resume.isDefault) {
    await ResumeModel.updateMany(
      { userId: new Types.ObjectId(userId), _id: { $ne: resume._id }, isDefault: true },
      { $set: { isDefault: false } },
    ).exec();
  }

  return resume;
}

/**
 * Run the scan synchronously (mock) or queue for worker.
 * Phase 04 calls this from a worker job — route handler only schedules.
 */
export async function scanResume(resumeId: string): Promise<void> {
  const resume = await ResumeModel.findById(new Types.ObjectId(resumeId)).exec();
  if (!resume) return;

  try {
    const buffer = await getObjectBytes(resume.objectKey);
    const result = await scanFile(buffer);

    if (result === 'clean') {
      resume.scanStatus = 'clean';
      resume.scannedAt = new Date();
      resume.scanReason = null;
      resume.checksum = createHash('sha256').update(buffer).digest('hex');
    } else {
      resume.scanStatus = 'rejected';
      resume.scannedAt = new Date();
      resume.scanReason = 'File failed validation (not a valid PDF or too large).';
    }
    await resume.save();
  } catch (err) {
    resume.scanStatus = 'rejected';
    resume.scanReason = `Scan failed: ${(err as Error).message}`;
    resume.scannedAt = new Date();
    await resume.save();
  }
}

/**
 * List the student's own resumes (non-deleted).
 */
export async function listOwnResumes(userId: string): Promise<ResumeDocument[]> {
  return ResumeModel.find({
    userId: new Types.ObjectId(userId),
    deletedAt: null,
  })
    .sort({ createdAt: -1 })
    .exec();
}

/**
 * Generate a short-lived download URL — only if:
 *   - The resume belongs to the user
 *   - Scan status is 'clean'
 *   - Not soft-deleted
 */
export async function getDownloadUrl(
  userId: string,
  resumeId: string,
): Promise<{ url: string; filename: string; expiresIn: number }> {
  const resume = await ResumeModel.findOne({
    _id: new Types.ObjectId(resumeId),
    userId: new Types.ObjectId(userId),
    deletedAt: null,
  }).exec();

  if (!resume) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Resume not found.', HttpStatus.NOT_FOUND);
  }
  if (resume.scanStatus !== 'clean') {
    throw new AppError(
      ErrorCode.FILE_SCAN_PENDING,
      resume.scanStatus === 'pending'
        ? 'File is still being scanned. Try again shortly.'
        : 'File was rejected by security scan.',
      HttpStatus.CONFLICT,
    );
  }

  const url = await presignDownload(resume.objectKey, 300);
  return { url, filename: `resume-v${resume.version}.pdf`, expiresIn: 300 };
}

/**
 * Soft delete — keeps the metadata for audit, deletes the object from storage.
 */
export async function deleteOwnResume(userId: string, resumeId: string): Promise<void> {
  const resume = await ResumeModel.findOne({
    _id: new Types.ObjectId(resumeId),
    userId: new Types.ObjectId(userId),
    deletedAt: null,
  }).exec();
  if (!resume) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Resume not found.', HttpStatus.NOT_FOUND);
  }

  // Delete the object from storage
  try {
    await deleteObject(resume.objectKey);
  } catch {
    // Storage delete is best-effort; DB soft-delete still proceeds
  }

  resume.deletedAt = new Date();
  await resume.save();
}

/**
 * Mark one of the student's resumes as the default.
 */
export async function setDefaultResume(userId: string, resumeId: string): Promise<ResumeDocument> {
  const resume = await ResumeModel.findOne({
    _id: new Types.ObjectId(resumeId),
    userId: new Types.ObjectId(userId),
    deletedAt: null,
    scanStatus: 'clean',
  }).exec();
  if (!resume) {
    throw new AppError(
      ErrorCode.RESOURCE_NOT_FOUND,
      'Resume not found or not yet scanned.',
      HttpStatus.NOT_FOUND,
    );
  }

  await ResumeModel.updateMany(
    { userId: new Types.ObjectId(userId), isDefault: true },
    { $set: { isDefault: false } },
  ).exec();
  resume.isDefault = true;
  await resume.save();
  return resume;
}

function sanitizeFilename(objectKey: string): string {
  // The original filename is not stored by the client for security reasons;
  // generate a stable name from the object key.
  const parts = objectKey.split('/');
  return parts[parts.length - 1] ?? 'resume.pdf';
}