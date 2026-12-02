import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Program — a degree program (e.g. "B.Tech Computer Science").
 * Belongs to one institution. Students are mapped to exactly one program.
 */
export interface ProgramDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  code: string;
  name: string;
  degree: string;
  status: 'active' | 'inactive';
  createdAt: Date;
  updatedAt: Date;
}

const ProgramSchema = new Schema<ProgramDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution' },
    code: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    degree: { type: String, required: true, trim: true },
    status: { type: String, required: true, enum: ['active', 'inactive'], default: 'active' },
  },
  { timestamps: true, collection: 'programs', versionKey: false },
);

ProgramSchema.index({ institutionId: 1, code: 1 }, { unique: true });

export const ProgramModel: Model<ProgramDocument> =
  (mongoose.models.Program as Model<ProgramDocument>) ??
  mongoose.model<ProgramDocument>('Program', ProgramSchema);