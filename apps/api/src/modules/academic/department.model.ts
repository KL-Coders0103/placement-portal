import mongoose, { Schema, type Model } from 'mongoose';

export interface DepartmentDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  code: string;
  name: string;
  status: 'active' | 'inactive';
  createdAt: Date;
  updatedAt: Date;
}

const DepartmentSchema = new Schema<DepartmentDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution' },
    code: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    status: { type: String, required: true, enum: ['active', 'inactive'], default: 'active' },
  },
  { timestamps: true, collection: 'departments', versionKey: false },
);

DepartmentSchema.index({ institutionId: 1, code: 1 }, { unique: true });

export const DepartmentModel: Model<DepartmentDocument> =
  (mongoose.models.Department as Model<DepartmentDocument>) ??
  mongoose.model<DepartmentDocument>('Department', DepartmentSchema);