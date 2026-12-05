import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Opportunity review — append-only log of every decision on an opportunity.
 * Each review is versioned: a new version is created every time a recruiter
 * resubmits after changes_requested.
 */
export interface OpportunityReviewDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  opportunityId: mongoose.Types.ObjectId;
  version: number;
  reviewerId: mongoose.Types.ObjectId;
  decision: 'approved' | 'rejected' | 'changes_requested';
  comments: string | null;
  createdAt: Date;
}

const OpportunityReviewSchema = new Schema<OpportunityReviewDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution' },
    opportunityId: { type: Schema.Types.ObjectId, required: true, ref: 'Opportunity', index: true },
    version: { type: Number, required: true },
    reviewerId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    decision: {
      type: String,
      required: true,
      enum: ['approved', 'rejected', 'changes_requested'],
    },
    comments: { type: String, default: null, maxlength: 2000 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'opportunityReviews', versionKey: false },
);

OpportunityReviewSchema.index({ opportunityId: 1, version: 1 });

export const OpportunityReviewModel: Model<OpportunityReviewDocument> =
  (mongoose.models.OpportunityReview as Model<OpportunityReviewDocument>) ??
  mongoose.model<OpportunityReviewDocument>('OpportunityReview', OpportunityReviewSchema);