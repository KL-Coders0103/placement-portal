/**
 * Eligibility types — the stable reason-code vocabulary used by the
 * eligibility engine and by the frontend.
 *
 * Codes are treated as a public contract. Adding a code is a backward-
 * compatible change. Removing or renaming requires a migration.
 */

export type EligibilityResult = 'ELIGIBLE' | 'INELIGIBLE' | 'NEEDS_REVIEW';

export type CriterionStatus = 'passed' | 'failed' | 'missing';

export interface CriterionBreakdown {
  code: string;
  label: string;
  status: CriterionStatus;
  required: string;
  actual: string;
  explanation: string;
}

export interface EligibilityEvaluation {
  result: EligibilityResult;
  criteria: CriterionBreakdown[];
  evaluatedAt: Date;
  criteriaVersion: number;
  profileVersion: number;
  policyVersion: number | null;
}

/**
 * Stable criterion reason codes. Frontend can localize labels by code.
 */
export const ReasonCode = {
  // Program
  PROGRAM_MATCH: 'PROGRAM_MATCH',
  PROGRAM_MISMATCH: 'PROGRAM_MISMATCH',
  PROGRAM_UNKNOWN: 'PROGRAM_UNKNOWN',

  // Department
  DEPARTMENT_MATCH: 'DEPARTMENT_MATCH',
  DEPARTMENT_MISMATCH: 'DEPARTMENT_MISMATCH',
  DEPARTMENT_UNKNOWN: 'DEPARTMENT_UNKNOWN',

  // Graduation year
  GRADUATION_YEAR_MATCH: 'GRADUATION_YEAR_MATCH',
  GRADUATION_YEAR_MISMATCH: 'GRADUATION_YEAR_MISMATCH',
  GRADUATION_YEAR_MISSING: 'GRADUATION_YEAR_MISSING',

  // CGPA
  CGPA_ABOVE_MINIMUM: 'CGPA_ABOVE_MINIMUM',
  CGPA_BELOW_MINIMUM: 'CGPA_BELOW_MINIMUM',
  CGPA_MISSING: 'CGPA_MISSING',
  CGPA_SCALE_MISMATCH: 'CGPA_SCALE_MISMATCH',

  // Backlogs
  ACTIVE_BACKLOGS_ALLOWED: 'ACTIVE_BACKLOGS_ALLOWED',
  ACTIVE_BACKLOGS_EXCEEDED: 'ACTIVE_BACKLOGS_EXCEEDED',
  ACTIVE_BACKLOGS_MISSING: 'ACTIVE_BACKLOGS_MISSING',
} as const;

export type ReasonCodeValue = (typeof ReasonCode)[keyof typeof ReasonCode];