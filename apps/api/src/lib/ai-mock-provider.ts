import type { AiProvider, ParsedResume, SkillMatchResult } from './ai-provider.js';
import type { StudentProfileDocument } from '../modules/students/student-profile.model.js';
import type { OpportunityDocument } from '../modules/opportunities/opportunity.model.js';

/**
 * Mock AI provider — no external calls, deterministic heuristics.
 *
 * This proves the interface works end-to-end without sending student data
 * to any third party. Phase 14 can add the real OpenAI adapter.
 */

const COMMON_SKILLS = [
  'JavaScript', 'TypeScript', 'Python', 'Java', 'Go', 'Rust',
  'React', 'Vue', 'Angular', 'Node.js', 'Express',
  'MongoDB', 'PostgreSQL', 'MySQL', 'Redis',
  'AWS', 'Docker', 'Kubernetes', 'Git',
  'Machine Learning', 'Data Analysis', 'TensorFlow', 'PyTorch',
];

const EXPERIENCE_PATTERNS = [
  /(?:at|@|joined)\s+([A-Z][A-Za-z0-9 &]+?)\s+(?:as|for)\s+([A-Za-z ]+)/gi,
  /([A-Z][A-Za-z0-9 &]+?)\s*[-–]\s*([A-Za-z ]+?)(?:\s*\(|$)/gim,
];

export const mockProvider: AiProvider = {
  name: 'mock',

  async parseResume(resumeText: string): Promise<ParsedResume> {
    const lower = resumeText.toLowerCase();
    const evidence: ParsedResume['evidence'] = [];

    // Detect skills by keyword match
    const skills: ParsedResume['skills'] = [];
    for (const skill of COMMON_SKILLS) {
      if (lower.includes(skill.toLowerCase())) {
        skills.push({ name: skill, level: 'intermediate' });
        evidence.push({
          field: 'skills',
          span: skill,
          reason: `Keyword "${skill}" found in resume`,
        });
      }
    }

    // Detect project sections
    const projects: ParsedResume['projects'] = [];
    const projectMatches = resumeText.match(/[A-Z][^\n]{10,120}(?:project|app|system)[^\n]*/gi) ?? [];
    for (const line of projectMatches.slice(0, 5)) {
      projects.push({
        title: line.slice(0, 80).trim(),
        description: line.trim(),
        techStack: [],
      });
      evidence.push({
        field: 'projects',
        span: line.slice(0, 200),
        reason: 'Line matched project pattern',
      });
    }

    // Detect experiences
    const experiences: ParsedResume['experiences'] = [];
    for (const pattern of EXPERIENCE_PATTERNS) {
      const matches = [...resumeText.matchAll(pattern)];
      for (const m of matches.slice(0, 3)) {
        if (m[1] && m[2]) {
          experiences.push({
            company: m[1].trim(),
            role: m[2].trim(),
            startDate: null,
            endDate: null,
          });
          evidence.push({
            field: 'experiences',
            span: m[0].slice(0, 200),
            reason: 'Matched experience pattern',
          });
        }
      }
    }

    return {
      skills: skills.slice(0, 30),
      projects: projects.slice(0, 5),
      experiences: experiences.slice(0, 5),
      evidence,
      modelVersion: 'mock-1.0.0',
      promptVersion: 'heuristic-v1',
    };
  },

  async matchSkills(
    profile: StudentProfileDocument,
    opportunity: OpportunityDocument,
  ): Promise<SkillMatchResult> {
    const required = (opportunity.skills ?? []).map((s) => s.toLowerCase());
    const profileSkills = new Set(
      (profile.skills ?? []).map((s) => s.name.toLowerCase()),
    );

    const matched: string[] = [];
    const missing: string[] = [];
    const evidence: SkillMatchResult['evidence'] = [];

    for (const req of required) {
      if (profileSkills.has(req)) {
        matched.push(req);
        evidence.push({
          skill: req,
          source: 'student_profile',
          context: `Found "${req}" in your profile skills`,
        });
      } else {
        missing.push(req);
      }
    }

    return {
      matchedSkills: matched,
      missingSkills: missing,
      evidence,
      limitations: [
        'This is a keyword-based match, not a semantic analysis.',
        'It does not account for equivalent skills or transferable experience.',
        'This is advisory only — it does not affect your application.',
      ],
      modelVersion: 'mock-1.0.0',
      promptVersion: 'heuristic-v1',
    };
  },
};