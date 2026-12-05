import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Resume metadata. The actual PDF lives in private object storage —
 * only the objectKey is stored here.
 *
 * Multiple resumes per user are allowed. Exactly one is the default.
 */
export interface ResumeDocument {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  objectKey: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string | null;
  scanStatus: 'pending' | 'clean' | 'rejected';
  scanReason: string | null;
  version: number;
  label: string | null;
  isDefault: boolean;
  uploadedAt: Date;
  scannedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const ResumeSchema = new Schema<ResumeDocument>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User', index: true },
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution' },
    objectKey: { type: String, required: true, unique: true },
    originalFilename: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    checksum: { type: String, default: null },
    scanStatus: {
      type: String,
      required: true,
      enum: ['pending', 'clean', 'rejected'],
      default: 'pending',
    },
    scanReason: { type: String, default: null },
    version: { type: Number, required: true, default: 1 },
    label: { type: String, default: null, maxlength: 80 },
    isDefault: { type: Boolean, required: true, default: false },
    uploadedAt: { type: Date, required: true, default: Date.now },
    scannedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'resumeDocuments', versionKey: false },
);

ResumeSchema.index({ userId: 1, deletedAt: 1 });
ResumeSchema.index({ scanStatus: 1 });

export const ResumeModel: Model<ResumeDocument> =
  (mongoose.models.Resume as Model<ResumeDocument>) ??
  mongoose.model<ResumeDocument>('Resume', ResumeSchema);