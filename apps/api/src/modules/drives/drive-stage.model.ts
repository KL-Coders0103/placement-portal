import mongoose, { Schema, type Model } from 'mongoose';

export interface DriveStageDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  driveId: mongoose.Types.ObjectId;
  key: string; // stable identifier like 'aptitude', 'tech_round_1'
  label: string;
  order: number;
  stageType: 'assessment' | 'interview' | 'offer';
  configuration: Record<string, unknown>;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const DriveStageSchema = new Schema<DriveStageDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution' },
    driveId: { type: Schema.Types.ObjectId, required: true, ref: 'Drive', index: true },
    key: { type: String, required: true, trim: true, maxlength: 40 },
    label: { type: String, required: true, trim: true, maxlength: 200 },
    order: { type: Number, required: true, min: 1 },
    stageType: {
      type: String,
      required: true,
      enum: ['assessment', 'interview', 'offer'],
    },
    configuration: { type: Schema.Types.Mixed, default: {} },
    active: { type: Boolean, required: true, default: true },
  },
  { timestamps: true, collection: 'driveStages', versionKey: false },
);

DriveStageSchema.index({ driveId: 1, order: 1 }, { unique: true });
DriveStageSchema.index({ driveId: 1, key: 1 }, { unique: true });

export const DriveStageModel: Model<DriveStageDocument> =
  (mongoose.models.DriveStage as Model<DriveStageDocument>) ??
  mongoose.model<DriveStageDocument>('DriveStage', DriveStageSchema);