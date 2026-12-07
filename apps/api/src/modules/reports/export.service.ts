import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { ExportJobModel, type ExportJobDocument } from './export-job.model.js';
import { REPORT_FIELD_ALLOWLIST } from './export.schemas.js';
import { exportQueue } from '../../lib/queues.js';
import { presignDownload } from '../../lib/storage.js';

const EXPORT_TTL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Validate fields against the allowlist. Rejects if any field isn't allowed.
 */
function validateFields(reportType: string, fields: string[]): void {
  const allowlist = REPORT_FIELD_ALLOWLIST[reportType];
  if (!allowlist) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'Unknown report type.', HttpStatus.BAD_REQUEST);
  }
  const bad = fields.filter((f) => !allowlist.includes(f));
  if (bad.length > 0) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `Fields not allowed for this report: ${bad.join(', ')}`,
      HttpStatus.BAD_REQUEST,
    );
  }
}

export async function createExportJob(
  institutionId: string,
  userId: string,
  input: { reportType: 'placements' | 'funnel' | 'applications' | 'students'; filters: Record<string, unknown>; fields: string[] },
) {
  validateFields(input.reportType, input.fields);

  const job = await ExportJobModel.create({
    institutionId: new Types.ObjectId(institutionId),
    requestedBy: new Types.ObjectId(userId),
    reportType: input.reportType,
    filters: input.filters,
    fieldAllowlist: input.fields,
    status: 'pending',
    objectKey: null,
    rowCount: null,
    errorMessage: null,
    expiresAt: null,
  });

  await exportQueue.add(
    'generate',
    {
      exportJobId: String(job._id),
      institutionId,
      reportType: input.reportType,
      filters: input.filters,
      fields: input.fields,
    },
    { jobId: `export:${job._id}` },
  );

  return job;
}

export async function getExportJob(
  institutionId: string,
  exportId: string,
): Promise<{
  job: ExportJobDocument;
  downloadUrl: string | null;
  expiresIn: number | null;
}> {
  const job = await ExportJobModel.findOne({
    _id: new Types.ObjectId(exportId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (!job) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Export not found.', HttpStatus.NOT_FOUND);
  }

  let downloadUrl: string | null = null;
  let expiresIn: number | null = null;

  if (job.status === 'completed' && job.objectKey && job.expiresAt && job.expiresAt > new Date()) {
    downloadUrl = await presignDownload(job.objectKey, 3600);
    expiresIn = 3600;
  }

  return { job: job.toObject() as unknown as ExportJobDocument, downloadUrl, expiresIn };
}

export async function listExportJobs(institutionId: string) {
  return ExportJobModel.find({ institutionId: new Types.ObjectId(institutionId) })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean()
    .exec();
}

/**
 * Mark a job as completed. Called by the worker after uploading to S3.
 */
export async function markExportCompleted(
  exportJobId: string,
  objectKey: string,
  rowCount: number,
): Promise<void> {
  await ExportJobModel.updateOne(
    { _id: new Types.ObjectId(exportJobId) },
    {
      $set: {
        status: 'completed',
        objectKey,
        rowCount,
        expiresAt: new Date(Date.now() + EXPORT_TTL_MS),
      },
    },
  ).exec();
}

export async function markExportFailed(
  exportJobId: string,
  errorMessage: string,
): Promise<void> {
  await ExportJobModel.updateOne(
    { _id: new Types.ObjectId(exportJobId) },
    { $set: { status: 'failed', errorMessage } },
  ).exec();
}

export async function markExportRunning(exportJobId: string): Promise<void> {
  await ExportJobModel.updateOne(
    { _id: new Types.ObjectId(exportJobId) },
    { $set: { status: 'running' } },
  ).exec();
}