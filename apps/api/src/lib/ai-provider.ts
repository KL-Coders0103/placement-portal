/**
 * AI provider interface — all AI calls go through this.
 *
 * Phase 13 ships with a mock provider (local heuristics, no network)
 * and a stub OpenAI provider that throws if not configured.
 *
 * Institution settings must be checked BEFORE calling any method here.
 */
import type { StudentProfileDocument } from '../modules/students/student-profile.model.js';
import type { OpportunityDocument } from '../modules/opportunities/opportunity.model.js';

export interface ParsedResume {
  skills: Array<{ name: string; level: 'beginner' | 'intermediate' | 'advanced' }>;
  projects: Array<{ title: string; description: string; techStack: string[] }>;
  experiences: Array<{ company: string; role: string; startDate: Date | null; endDate: Date | null }>;
  evidence: Array<{ field: string; span: string; reason: string }>;
  modelVersion: string;
  promptVersion: string;
}

export interface SkillMatchResult {
  matchedSkills: string[];
  missingSkills: string[];
  evidence: Array<{ skill: string; source: string; context: string }>;
  limitations: string[];
  modelVersion: string;
  promptVersion: string;
}

export interface AiProvider {
  name: 'mock' | 'openai';
  parseResume(resumeText: string): Promise<ParsedResume>;
  matchSkills(
    profile: StudentProfileDocument,
    opportunity: OpportunityDocument,
  ): Promise<SkillMatchResult>;
}