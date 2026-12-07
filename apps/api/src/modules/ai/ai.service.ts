import { Types, type HydratedDocument } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { AiSettingsModel, type AiSettingsDocument } from './ai-settings.model.js';
import { AiSuggestionModel, type AiSuggestionDocument } from './ai-suggestion.model.js';
import { mockProvider } from '../../lib/ai-mock-provider.js';
import { openaiProvider } from '../../lib/ai-openai-provider.js';
import { StudentProfileModel } from '../students/student-profile.model.js';
import { OpportunityModel } from '../opportunities/opportunity.model.js';
import { getObjectBytes } from '../../lib/storage.js';
import { ResumeModel } from '../resumes/resume.model.js';
import type { AiProvider } from '../../lib/ai-provider.js';
import {PDFParse} from 'pdf-parse';

/**
 * Get AI settings for an institution. Auto-creates a disabled-by-default
 * record on first access.
 */
export async function getAiSettings(
  institutionId: string,
): Promise<HydratedDocument<AiSettingsDocument>> {
  let settings = await AiSettingsModel.findOne({
    institutionId: new Types.ObjectId(institutionId),
  }).exec();

  if (!settings) {
    settings = await AiSettingsModel.create({
      institutionId: new Types.ObjectId(institutionId),
      enabled: false,
      provider: 'mock',
      capabilities: { resumeParsing: false, skillMatching: false },
      privacyReviewAcknowledged: false,
      privacyReviewAcknowledgedBy: null,
      privacyReviewAcknowledgedAt: null,
      updatedBy: new Types.ObjectId(institutionId),
    });
  }
  return settings;
}

/**
 * Update AI settings. Enabling requires privacy review acknowledgement.
 */
export async function updateAiSettings(
  institutionId: string,
  userId: string,
  input: {
    enabled?: boolean;
    provider?: 'mock' | 'openai';
    capabilities?: { resumeParsing?: boolean; skillMatching?: boolean };
    privacyReviewAcknowledged?: boolean;
  },
): Promise<HydratedDocument<AiSettingsDocument>> {
  const settings = await getAiSettings(institutionId);

  if (
    input.enabled === true &&
    !settings.privacyReviewAcknowledged &&
    !input.privacyReviewAcknowledged
  ) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'Cannot enable AI without acknowledging the privacy review.',
      HttpStatus.BAD_REQUEST,
    );
  }

  if (input.enabled !== undefined) settings.enabled = input.enabled;
  if (input.provider !== undefined) settings.provider = input.provider;
  if (input.capabilities?.resumeParsing !== undefined) {
    settings.capabilities.resumeParsing = input.capabilities.resumeParsing;
  }
  if (input.capabilities?.skillMatching !== undefined) {
    settings.capabilities.skillMatching = input.capabilities.skillMatching;
  }
  if (input.privacyReviewAcknowledged === true) {
    settings.privacyReviewAcknowledged = true;
    settings.privacyReviewAcknowledgedBy = new Types.ObjectId(userId);
    settings.privacyReviewAcknowledgedAt = new Date();
  }
  settings.updatedBy = new Types.ObjectId(userId);

  await settings.save();
  return settings;
}

/**
 * Pick the provider implementation based on settings.
 */
function getProvider(settings: AiSettingsDocument): AiProvider {
  if (settings.provider === 'openai') return openaiProvider;
  return mockProvider;
}

/**
 * Extract plain text from a PDF. Phase 13 uses basic extraction — real
 * PDF parsing comes in Phase 14 with a proper library.
 */
async function extractTextFromResume(resumeId: string): Promise<string> {
  const resume = await ResumeModel.findById(new Types.ObjectId(resumeId)).lean().exec();
  if (!resume) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Resume not found.', HttpStatus.NOT_FOUND);
  }
  const buffer = await getObjectBytes(resume.objectKey);

  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return result.text;
  } finally {
    await parser.destroy();
  }
}

/**
 * Parse a student's resume. Creates a PENDING suggestion — never mutates
 * the profile directly.
 */
export async function parseResumeForStudent(
  profileId: string,
  userId: string,
  institutionId: string,
  resumeId: string,
): Promise<HydratedDocument<AiSuggestionDocument>> {
  const settings = await getAiSettings(institutionId);
  if (!settings.enabled || !settings.capabilities.resumeParsing) {
    throw new AppError(
      ErrorCode.FORBIDDEN,
      'Resume parsing is not enabled for this institution.',
      HttpStatus.FORBIDDEN,
    );
  }

  const resume = await ResumeModel.findOne({
    _id: new Types.ObjectId(resumeId),
    userId: new Types.ObjectId(userId),
    scanStatus: 'clean',
    deletedAt: null,
  }).exec();
  if (!resume) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Resume not found.', HttpStatus.NOT_FOUND);
  }

  const text = await extractTextFromResume(resumeId);
  const provider = getProvider(settings);
  const parsed = await provider.parseResume(text);

  return AiSuggestionModel.create({
    institutionId: new Types.ObjectId(institutionId),
    studentProfileId: new Types.ObjectId(profileId),
    studentUserId: new Types.ObjectId(userId),
    capability: 'resume_parsing',
    provider: settings.provider,
    modelVersion: parsed.modelVersion,
    promptVersion: parsed.promptVersion,
    ruleVersion: 'phase13-v1',
    extractedFields: {
      skills: parsed.skills,
      projects: parsed.projects,
      experiences: parsed.experiences,
    },
    skillMatch: null,
    evidence: parsed.evidence,
    status: 'pending',
    appliedAt: null,
    rejectedReason: null,
  });
}

/**
 * Compute skill match for a specific opportunity. Creates a PENDING
 * suggestion — this is purely advisory.
 */
export async function matchSkillsForOpportunity(
  profileId: string,
  userId: string,
  institutionId: string,
  opportunityId: string,
): Promise<HydratedDocument<AiSuggestionDocument>> {
  const settings = await getAiSettings(institutionId);
  if (!settings.enabled || !settings.capabilities.skillMatching) {
    throw new AppError(
      ErrorCode.FORBIDDEN,
      'Skill matching is not enabled for this institution.',
      HttpStatus.FORBIDDEN,
    );
  }

  const [profile, opportunity] = await Promise.all([
    StudentProfileModel.findOne({
      _id: new Types.ObjectId(profileId),
      userId: new Types.ObjectId(userId),
      institutionId: new Types.ObjectId(institutionId),
    }).exec(),
    OpportunityModel.findOne({
      _id: new Types.ObjectId(opportunityId),
      institutionId: new Types.ObjectId(institutionId),
      status: 'published',
    }).exec(),
  ]);

  if (!profile) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Profile not found.', HttpStatus.NOT_FOUND);
  }
  if (!opportunity) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Opportunity not found.', HttpStatus.NOT_FOUND);
  }

  const provider = getProvider(settings);
  const match = await provider.matchSkills(profile, opportunity);

  return AiSuggestionModel.create({
    institutionId: new Types.ObjectId(institutionId),
    studentProfileId: new Types.ObjectId(profileId),
    studentUserId: new Types.ObjectId(userId),
    capability: 'skill_matching',
    provider: settings.provider,
    modelVersion: match.modelVersion,
    promptVersion: match.promptVersion,
    ruleVersion: 'phase13-v1',
    extractedFields: null,
    skillMatch: {
      opportunityId: opportunity._id,
      matchedSkills: match.matchedSkills,
      missingSkills: match.missingSkills,
      evidence: match.evidence,
      limitations: match.limitations,
    },
    evidence: match.evidence.map((e) => ({
      field: 'skill',
      span: e.skill,
      reason: e.context,
    })),
    status: 'pending',
    appliedAt: null,
    rejectedReason: null,
  });
}

/**
 * Apply a resume-parsing suggestion. THIS is the only place AI results
 * affect the student's profile — and only after explicit acceptance.
 */
export async function acceptSuggestion(
  suggestionId: string,
  profileId: string,
  userId: string,
): Promise<HydratedDocument<AiSuggestionDocument>> {
  const suggestion = await AiSuggestionModel.findOne({
    _id: new Types.ObjectId(suggestionId),
    studentProfileId: new Types.ObjectId(profileId),
    studentUserId: new Types.ObjectId(userId),
    status: 'pending',
  }).exec();
  if (!suggestion) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Suggestion not found.', HttpStatus.NOT_FOUND);
  }

  if (suggestion.capability === 'resume_parsing' && suggestion.extractedFields) {
    const profile = await StudentProfileModel.findById(new Types.ObjectId(profileId)).exec();
    if (!profile) {
      throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Profile not found.', HttpStatus.NOT_FOUND);
    }

    // Merge skills (avoid duplicates)
    const existingSkills = new Set(profile.skills.map((s) => s.name.toLowerCase()));
    for (const skill of suggestion.extractedFields.skills ?? []) {
      if (!existingSkills.has(skill.name.toLowerCase())) {
        profile.skills.push(skill);
        existingSkills.add(skill.name.toLowerCase());
      }
    }

    // Append projects — must include link: null since AI doesn't extract it
    for (const project of suggestion.extractedFields.projects ?? []) {
      profile.projects.push({
        title: project.title,
        description: project.description,
        link: null,
        techStack: project.techStack ?? [],
      });
    }
    for (const exp of suggestion.extractedFields.experiences ?? []) {
      profile.experiences.push({
        company: exp.company,
        role: exp.role,
        startDate: exp.startDate ?? new Date(),
        endDate: exp.endDate,
        description: null,
      });
    }

    profile.profileVersion += 1;
    await profile.save();
  }

  suggestion.status = 'accepted';
  suggestion.appliedAt = new Date();
  await suggestion.save();

  return suggestion;
}

/**
 * Reject a suggestion — just marks it rejected with an optional reason.
 */
export async function rejectSuggestion(
  suggestionId: string,
  profileId: string,
  userId: string,
  reason: string | null,
): Promise<HydratedDocument<AiSuggestionDocument>> {
  const suggestion = await AiSuggestionModel.findOneAndUpdate(
    {
      _id: new Types.ObjectId(suggestionId),
      studentProfileId: new Types.ObjectId(profileId),
      studentUserId: new Types.ObjectId(userId),
      status: 'pending',
    },
    { $set: { status: 'rejected', rejectedReason: reason } },
    { new: true },
  ).exec();
  if (!suggestion) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Suggestion not found.', HttpStatus.NOT_FOUND);
  }
  return suggestion;
}

/**
 * List own suggestions.
 */
export async function listOwnSuggestions(profileId: string) {
  return AiSuggestionModel.find({ studentProfileId: new Types.ObjectId(profileId) })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean()
    .exec();
}