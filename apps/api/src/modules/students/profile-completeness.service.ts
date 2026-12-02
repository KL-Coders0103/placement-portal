import type { StudentProfileDocument } from './student-profile.model.js';
import type {
  InstitutionPolicyDocument,
  ProfileRequirements,
} from '../policies/institution-policy.model.js';

/**
 * Profile completeness — computed from the active institution policy.
 *
 * Returns a breakdown of which required sections/fields are present.
 * The student dashboard uses this to show next actions.
 *
 * Called on every profile read (cheap). Do not cache without also
 * bumping profileVersion.
 */
export interface CompletenessResult {
  score: number; // 0–100
  complete: boolean;
  missingFields: string[];
  sections: {
    personal: boolean;
    academic: boolean;
    skills: boolean;
    projects: boolean;
    experience: boolean;
    certifications: boolean;
  };
  requiredSections: string[];
}

export function computeCompleteness(
  profile: StudentProfileDocument,
  policy: InstitutionPolicyDocument | null,
): CompletenessResult {
  // Default policy if no institution policy is set yet
  const req: ProfileRequirements = policy?.profileRequirements ?? {
    requireStudentNumber: true,
    requireCgpa: true,
    requireResume: true,
    requiredSections: ['personal', 'academic'],
  };

  const missing: string[] = [];

  // Personal section
  const personalComplete =
    Boolean(profile.personal?.firstName) &&
    Boolean(profile.personal?.lastName) &&
    Boolean(profile.personal?.phone);

  if (!personalComplete) {
    if (!profile.personal?.firstName) missing.push('personal.firstName');
    if (!profile.personal?.lastName) missing.push('personal.lastName');
    if (!profile.personal?.phone) missing.push('personal.phone');
  }

  // Academic section
  const academicComplete =
    (!req.requireStudentNumber || Boolean(profile.studentNumber)) &&
    Boolean(profile.academic?.programId) &&
    Boolean(profile.academic?.departmentId) &&
    Boolean(profile.academic?.graduationYear) &&
    (!req.requireCgpa || Boolean(profile.academic?.cgpa));

  if (!academicComplete) {
    if (req.requireStudentNumber && !profile.studentNumber) missing.push('studentNumber');
    if (!profile.academic?.programId) missing.push('academic.programId');
    if (!profile.academic?.departmentId) missing.push('academic.departmentId');
    if (!profile.academic?.graduationYear) missing.push('academic.graduationYear');
    if (req.requireCgpa && !profile.academic?.cgpa) missing.push('academic.cgpa');
  }

  // Optional sections
  const skillsComplete = profile.skills.length > 0;
  const projectsComplete = profile.projects.length > 0;
  const experienceComplete = profile.experiences.length > 0;
  const certificationsComplete = profile.certifications.length > 0;

  const sections = {
    personal: personalComplete,
    academic: academicComplete,
    skills: skillsComplete,
    projects: projectsComplete,
    experience: experienceComplete,
    certifications: certificationsComplete,
  };

  // Score = fraction of required sections that are complete, plus bonus
  // for optional sections being filled (weighted)
  const requiredComplete = req.requiredSections.filter(
    (s) => sections[s as keyof typeof sections] ?? false,
  ).length;
  const requiredWeight = req.requiredSections.length * 100;
  const optionalBonus =
    [skillsComplete, projectsComplete, experienceComplete, certificationsComplete].filter(Boolean).length * 5;

  const baseScore = requiredWeight > 0 ? (requiredComplete / req.requiredSections.length) * 80 : 0;
  const score = Math.min(100, Math.round(baseScore + optionalBonus));

  return {
    score,
    complete: missing.length === 0 && requiredComplete === req.requiredSections.length,
    missingFields: missing,
    sections,
    requiredSections: req.requiredSections,
  };
}