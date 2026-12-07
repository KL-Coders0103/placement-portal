import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Offer lifecycle:
 *
 *   draft ──issue──► issued ──accept──► accepted
 *                       │──decline──► declined
 *                       │──revoke──► revoked
 *                       │──expire──► expired
 *
 * - Only DRAFT and ISSUED are active.
 * - ACCEPTED, DECLINED, REVOKED, EXPIRED are terminal.
 * - All transitions use atomic findOneAndUpdate with status guard.
 */
export type OfferStatus =
  | 'draft'
  | 'issued'
  | 'accepted'
  | 'declined'
  | 'revoked'
  | 'expired';

export interface OfferDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  companyId: mongoose.Types.ObjectId;
  applicationId: mongoose.Types.ObjectId;
  studentUserId: mongoose.Types.ObjectId;

  roleTitle: string;
  compensation: {
    amount: number;
    currency: string;
    period: 'month' | 'year' | 'stipend';
  };
  joiningDate: Date | null;
  location: string | null;

  documentObjectKey: string | null;

  status: OfferStatus;
  statusVersion: number;

  issuedAt: Date | null;
  expiresAt: Date;
  respondedAt: Date | null;
  revokedAt: Date | null;
  revokedReason: string | null;
  declinedReason: string | null;

  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const CompensationSchema = new Schema(
  {
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: 'INR', maxlength: 10 },
    period: { type: String, required: true, enum: ['month', 'year', 'stipend'] },
  },
  { _id: false },
);

const OfferSchema = new Schema<OfferDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution', index: true },
    companyId: { type: Schema.Types.ObjectId, required: true, ref: 'Company', index: true },
    applicationId: { type: Schema.Types.ObjectId, required: true, ref: 'Application', index: true },
    studentUserId: { type: Schema.Types.ObjectId, required: true, ref: 'User', index: true },

    roleTitle: { type: String, required: true, trim: true, maxlength: 200 },
    compensation: { type: CompensationSchema, required: true },
    joiningDate: { type: Date, default: null },
    location: { type: String, default: null, maxlength: 200 },

    documentObjectKey: { type: String, default: null },

    status: {
      type: String,
      required: true,
      enum: ['draft', 'issued', 'accepted', 'declined', 'revoked', 'expired'],
      default: 'draft',
    },
    statusVersion: { type: Number, required: true, default: 1 },

    issuedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
    respondedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    revokedReason: { type: String, default: null, maxlength: 1000 },
    declinedReason: { type: String, default: null, maxlength: 1000 },

    createdBy: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  },
  { timestamps: true, collection: 'offers', versionKey: false },
);

OfferSchema.index({ applicationId: 1, status: 1 });
OfferSchema.index({ companyId: 1, status: 1 });
OfferSchema.index({ studentUserId: 1, status: 1, expiresAt: -1 });
// Lazy expiry — query by status+expiresAt
OfferSchema.index({ status: 1, expiresAt: 1 });

export const OfferModel: Model<OfferDocument> =
  (mongoose.models.Offer as Model<OfferDocument>) ??
  mongoose.model<OfferDocument>('Offer', OfferSchema);