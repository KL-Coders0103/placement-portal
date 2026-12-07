import mongoose, { Schema, type Model } from 'mongoose';

/**
 * An AI-generated suggestion awaiting human confirmation.
 *
 * Status lifecycle:
 *   pending → accepted | rejected | expired
 *
 * NOTHING is applied to the student's profile until they accept.
 * Even after acceptance, the change is audited and reversible.
 */
export interface AiSuggestionDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  studentProfileId: mongoose.Types.ObjectId;
  studentUserId: mongoose.Types.ObjectId;

  capability: 'resume_parsing' | 'skill_matching';
  provider: 'mock' | 'openai';
  modelVersion: string;
  promptVersion: string;
  ruleVersion: string;

  // For resume parsing
  extractedFields: {
    skills?: Array<{ name: string; level: 'beginner' | 'intermediate' | 'advanced' }>;
    projects?: Array<{ title: string; description: string; techStack: string[] }>;
    experiences?: Array<{ company: string; role: string; startDate: Date | null; endDate: Date | null }>;
  } | null;

  // For skill matching
  skillMatch: {
    opportunityId: mongoose.Types.ObjectId;
    matchedSkills: string[];
    missingSkills: string[];
    evidence: Array<{ skill: string; source: string; context: string }>;
    limitations: string[];
  } | null;

  // Evidence — the resume text spans that justify each extraction
  evidence: Array<{ field: string; span: string; reason: string }>;

  status: 'pending' | 'accepted' | 'rejected' | 'expired';
  appliedAt: Date | null;
  rejectedReason: string | null;

  createdAt: Date;
  updatedAt: Date;
}

const AiSuggestionSchema = new Schema<AiSuggestionDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, required: true, ref: 'Institution', index: true },
    studentProfileId: { type: Schema.Types.ObjectId, required: true, ref: 'StudentProfile', index: true },
    studentUserId: { type: Schema.Types.ObjectId, required: true, ref: 'User', index: true },

    capability: {
      type: String,
      required: true,
      enum: ['resume_parsing', 'skill_matching'],
    },
    provider: { type: String, required: true, enum: ['mock', 'openai'] },
    modelVersion: { type: String, required: true },
    promptVersion: { type: String, required: true },
    ruleVersion: { type: String, required: true },

    extractedFields: { type: Schema.Types.Mixed, default: null },
    skillMatch: { type: Schema.Types.Mixed, default: null },

    evidence: { type: Schema.Types.Mixed, default: [] },

    status: {
      type: String,
      required: true,
      enum: ['pending', 'accepted', 'rejected', 'expired'],
      default: 'pending',
    },
    appliedAt: { type: Date, default: null },
    rejectedReason: { type: String, default: null, maxlength: 1000 },
  },
  { timestamps: true, collection: 'aiSuggestions', versionKey: false },
);

AiSuggestionSchema.index({ studentProfileId: 1, status: 1, createdAt: -1 });
AiSuggestionSchema.index({ institutionId: 1, capability: 1, createdAt: -1 });

export const AiSuggestionModel: Model<AiSuggestionDocument> =
  (mongoose.models.AiSuggestion as Model<AiSuggestionDocument>) ??
  mongoose.model<AiSuggestionDocument>('AiSuggestion', AiSuggestionSchema);