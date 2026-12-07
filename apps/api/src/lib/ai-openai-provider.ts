import type { AiProvider, ParsedResume, SkillMatchResult } from './ai-provider.js';
import type { StudentProfileDocument } from '../modules/students/student-profile.model.js';
import type { OpportunityDocument } from '../modules/opportunities/opportunity.model.js';

/**
 * OpenAI provider — STUB.
 *
 * Phase 13 does not send any student data to external providers. When an
 * institution selects this provider and provides credentials, this file
 * must be completed with:
 *   - Data minimization (send only what's needed)
 *   - Provider terms check
 *   - Rate limiting
 *   - Cost tracking
 *   - Bias/accuracy review
 *
 * Until then, calls to this provider throw.
 */
export const openaiProvider: AiProvider = {
  name: 'openai',

  async parseResume(_resumeText: string): Promise<ParsedResume> {
    throw new Error(
      'OpenAI provider is not configured. Contact your institution to enable a real AI provider.',
    );
  },

  async matchSkills(
    _profile: StudentProfileDocument,
    _opportunity: OpportunityDocument,
  ): Promise<SkillMatchResult> {
    throw new Error('OpenAI provider is not configured.');
  },
};