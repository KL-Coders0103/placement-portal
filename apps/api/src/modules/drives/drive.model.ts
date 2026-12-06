import mongoose, { Schema, type Model } from 'mongoose';

/**
 * A recruitment drive — the ordered plan of stages for an opportunity.
 *
 * Example:
 *   Drive "SE Intern 2026"
 *     Stage 1: Aptitude Test (assessment)
 *     Stage 2: Technical Interview (interview)
 *     Stage 3: HR Interview (interview)
 *     Stage 4: Offer (offer)
 *
 * Drives are optional. A drive has one opportunity.
 */
export interface DriveDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  companyId: mongoose.Types.ObjectId;
  opportunityId: mongoose.Types.ObjectId;
  name: string;
  description: string | null;
  status: 'draft' | 'active' | 'closed' | 'archived';
  startsAt: Date | null;
  endsAt: Date | null;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const DriveSchema = new Schema<DriveDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution', index: true },
    companyId: { type: Schema.Types.ObjectId, required: true, ref: 'Company', index: true },
    opportunityId: { type: Schema.Types.ObjectId, required: true, ref: 'Opportunity', index: true },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: null, maxlength: 2000 },
    status: {
      type: String,
      required: true,
      enum: ['draft', 'active', 'closed', 'archived'],
      default: 'draft',
    },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  },
  { timestamps: true, collection: 'drives', versionKey: false },
);

DriveSchema.index({ institutionId: 1, status: 1 });
DriveSchema.index({ opportunityId: 1 });

export const DriveModel: Model<DriveDocument> =
  (mongoose.models.Drive as Model<DriveDocument>) ??
  mongoose.model<DriveDocument>('Drive', DriveSchema);