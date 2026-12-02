import mongoose, { Schema, type Model } from 'mongoose';

/**
 * A single row in an import.
 * outcome is computed during upload (validation) and updated on commit.
 */
export interface ImportRow {
  rowNumber: number;
  data: Record<string, string>;
  outcome: 'pending' | 'valid' | 'invalid' | 'created' | 'skipped';
  errors: string[];
}

export interface StudentImportDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  uploadedBy: mongoose.Types.ObjectId;
  fileName: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  rows: ImportRow[];
  status: 'pending' | 'committed' | 'cancelled';
  committedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const ImportRowSchema = new Schema<ImportRow>(
  {
    rowNumber: { type: Number, required: true },
    data: { type: Schema.Types.Mixed, required: true },
    outcome: {
      type: String,
      required: true,
      enum: ['pending', 'valid', 'invalid', 'created', 'skipped'],
      default: 'pending',
    },
    errors: { type: [String], default: [] },
  },
  { _id: false },
);

const StudentImportSchema = new Schema<StudentImportDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution' },
    uploadedBy: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    fileName: { type: String, required: true },
    totalRows: { type: Number, required: true },
    validRows: { type: Number, required: true, default: 0 },
    invalidRows: { type: Number, required: true, default: 0 },
    rows: { type: [ImportRowSchema], default: [] },
    status: {
      type: String,
      required: true,
      enum: ['pending', 'committed', 'cancelled'],
      default: 'pending',
    },
    committedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'studentImports', versionKey: false },
);

StudentImportSchema.index({ institutionId: 1, status: 1, createdAt: -1 });

export const StudentImportModel: Model<StudentImportDocument> =
  (mongoose.models.StudentImport as Model<StudentImportDocument>) ??
  mongoose.model<StudentImportDocument>('StudentImport', StudentImportSchema);