import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Export job. Status:
 *   pending → running → completed | failed
 *
 * Once completed, objectKey points to the CSV in private storage.
 * The client requests a signed download URL via GET /admin/exports/:id.
 */
export interface ExportJobDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  requestedBy: mongoose.Types.ObjectId;
  reportType: 'placements' | 'funnel' | 'applications' | 'students';
  filters: Record<string, unknown>;
  fieldAllowlist: string[];
  status: 'pending' | 'running' | 'completed' | 'failed';
  objectKey: string | null;
  rowCount: number | null;
  errorMessage: string | null;
  expiresAt: Date | null;
  auditEventId: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const ExportJobSchema = new Schema<ExportJobDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution', index: true },
    requestedBy: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    reportType: {
      type: String,
      required: true,
      enum: ['placements', 'funnel', 'applications', 'students'],
    },
    filters: { type: Schema.Types.Mixed, default: {} },
    fieldAllowlist: { type: [String], required: true },
    status: {
      type: String,
      required: true,
      enum: ['pending', 'running', 'completed', 'failed'],
      default: 'pending',
    },
    objectKey: { type: String, default: null },
    rowCount: { type: Number, default: null },
    errorMessage: { type: String, default: null },
    expiresAt: { type: Date, default: null },
    auditEventId: { type: Schema.Types.ObjectId, default: null },
  },
  { timestamps: true, collection: 'exportJobs', versionKey: false },
);

ExportJobSchema.index({ institutionId: 1, status: 1, createdAt: -1 });

export const ExportJobModel: Model<ExportJobDocument> =
  (mongoose.models.ExportJob as Model<ExportJobDocument>) ??
  mongoose.model<ExportJobDocument>('ExportJob', ExportJobSchema);