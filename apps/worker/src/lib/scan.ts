import mongoose, { Types } from 'mongoose';
import { fileTypeFromBuffer } from 'file-type';
import { getEnv } from '../env.js';
import { getObjectBytes } from './storage.js';

/**
 * Mirror of the API scanner — same validation rules.
 * Real ClamAV swap happens here in Phase 14.
 */
async function scanFile(buffer: Buffer): Promise<'clean' | 'rejected'> {
  if (buffer.length === 0) return 'rejected';
  if (buffer.length > 5 * 1024 * 1024) return 'rejected';
  const detected = await fileTypeFromBuffer(buffer);
  if (!detected) return 'rejected';
  if (detected.mime !== 'application/pdf') return 'rejected';
  return 'clean';
}

export async function scanResumeById(resumeId: string): Promise<void> {
  const env = getEnv();
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(env.MONGODB_URI);
  }

  const db = mongoose.connection.db;
  if (!db) throw new Error('Mongo not connected');
  const resumes = db.collection('resumeDocuments');
  const _id = new Types.ObjectId(resumeId);
  const resume = await resumes.findOne({ _id });
  if (!resume) return;

  try {
    const buffer = await getObjectBytes(resume.objectKey as string);
    const result = await scanFile(buffer);

    if (result === 'clean') {
      await resumes.updateOne(
        { _id },
        {
          $set: {
            scanStatus: 'clean',
            scannedAt: new Date(),
            scanReason: null,
          },
        },
      );
    } else {
      await resumes.updateOne(
        { _id },
        {
          $set: {
            scanStatus: 'rejected',
            scannedAt: new Date(),
            scanReason: 'File failed validation.',
          },
        },
      );
    }
  } catch (err) {
    await resumes.updateOne(
      { _id },
      {
        $set: {
          scanStatus: 'rejected',
          scannedAt: new Date(),
          scanReason: `Scan failed: ${(err as Error).message}`,
        },
      },
    );
  }
}