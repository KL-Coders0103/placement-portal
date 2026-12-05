import { Types } from 'mongoose';
import {
  EligibilityEvaluationModel,
  type EligibilityEvaluationDocument,
} from './eligibility-evaluation.model.js';
import {
  type CriterionBreakdown,
  type EligibilityResult,
  ReasonCode,
} from './eligibility.types.js';
import type { StudentProfileDocument } from '../students/student-profile.model.js';
import type { OpportunityDocument } from '../opportunities/opportunity.model.js';
import type { InstitutionPolicyDocument } from '../policies/institution-policy.model.js';

/**
 * Pure evaluator — takes a student profile + opportunity + policy and
 * returns a fully deterministic breakdown.
 *
 * This function has NO I/O. Every side effect (logging, persistence) happens
 * in the caller. This makes it trivially unit-testable.
 */
export function evaluateEligibility(
  profile: StudentProfileDocument,
  opportunity: OpportunityDocument,
  policy: InstitutionPolicyDocument | null,
): {
  result: EligibilityResult;
  criteria: CriterionBreakdown[];
} {
  const criteria: CriterionBreakdown[] = [];
  let hasFailure = false;
  let hasMissing = false;

  const ec = opportunity.eligibilityCriteria;

  // ── 1. Program ─────────────────────────────────────────
  if (ec.programIds && ec.programIds.length > 0) {
    const requiredIds = ec.programIds.map(String);
    const actualId = profile.academic.programId ? String(profile.academic.programId) : null;
    if (!actualId) {
      criteria.push({
        code: ReasonCode.PROGRAM_UNKNOWN,
        label: 'Program',
        status: 'missing',
        required: 'One of the specified programs',
        actual: 'Not set',
        explanation: 'Your program is not recorded on your profile. Contact the placement cell.',
      });
      hasMissing = true;
    } else if (requiredIds.includes(actualId)) {
      criteria.push({
        code: ReasonCode.PROGRAM_MATCH,
        label: 'Program',
        status: 'passed',
        required: 'One of the specified programs',
        actual: 'Matches',
        explanation: 'Your program is in the allowed list.',
      });
    } else {
      criteria.push({
        code: ReasonCode.PROGRAM_MISMATCH,
        label: 'Program',
        status: 'failed',
        required: 'One of the specified programs',
        actual: 'Not in allowed list',
        explanation: 'This opportunity is not open to your program.',
      });
      hasFailure = true;
    }
  }

  // ── 2. Department ──────────────────────────────────────
  if (ec.departmentIds && ec.departmentIds.length > 0) {
    const requiredIds = ec.departmentIds.map(String);
    const actualId = profile.academic.departmentId ? String(profile.academic.departmentId) : null;
    if (!actualId) {
      criteria.push({
        code: ReasonCode.DEPARTMENT_UNKNOWN,
        label: 'Department',
        status: 'missing',
        required: 'One of the specified departments',
        actual: 'Not set',
        explanation: 'Your department is not recorded on your profile.',
      });
      hasMissing = true;
    } else if (requiredIds.includes(actualId)) {
      criteria.push({
        code: ReasonCode.DEPARTMENT_MATCH,
        label: 'Department',
        status: 'passed',
        required: 'One of the specified departments',
        actual: 'Matches',
        explanation: 'Your department is in the allowed list.',
      });
    } else {
      criteria.push({
        code: ReasonCode.DEPARTMENT_MISMATCH,
        label: 'Department',
        status: 'failed',
        required: 'One of the specified departments',
        actual: 'Not in allowed list',
        explanation: 'This opportunity is not open to your department.',
      });
      hasFailure = true;
    }
  }

  // ── 3. Graduation year ─────────────────────────────────
  if (ec.graduationYears && ec.graduationYears.length > 0) {
    const actualYear = profile.academic.graduationYear;
    if (!actualYear) {
      criteria.push({
        code: ReasonCode.GRADUATION_YEAR_MISSING,
        label: 'Graduation year',
        status: 'missing',
        required: ec.graduationYears.join(', '),
        actual: 'Not set',
        explanation: 'Your graduation year is not recorded on your profile.',
      });
      hasMissing = true;
    } else if (ec.graduationYears.includes(actualYear)) {
      criteria.push({
        code: ReasonCode.GRADUATION_YEAR_MATCH,
        label: 'Graduation year',
        status: 'passed',
        required: ec.graduationYears.join(', '),
        actual: String(actualYear),
        explanation: 'Your graduation year is in the allowed list.',
      });
    } else {
      criteria.push({
        code: ReasonCode.GRADUATION_YEAR_MISMATCH,
        label: 'Graduation year',
        status: 'failed',
        required: ec.graduationYears.join(', '),
        actual: String(actualYear),
        explanation: `This opportunity is only for ${ec.graduationYears.join(', ')} graduates.`,
      });
      hasFailure = true;
    }
  }

  // ── 4. CGPA ────────────────────────────────────────────
  if (ec.minimumCgpa !== null && ec.minimumCgpa !== undefined) {
    const profileCgpa = profile.academic.cgpa;
    if (!profileCgpa) {
      criteria.push({
        code: ReasonCode.CGPA_MISSING,
        label: 'CGPA',
        status: 'missing',
        required: `≥ ${ec.minimumCgpa} (scale ${ec.cgpaScale})`,
        actual: 'Not set',
        explanation: 'Your CGPA is not recorded on your profile.',
      });
      hasMissing = true;
    } else if (profileCgpa.scale !== ec.cgpaScale) {
      // Different scale — cannot compare without conversion policy
      // For Phase 07, treat as needs-review (manual conversion)
      criteria.push({
        code: ReasonCode.CGPA_SCALE_MISMATCH,
        label: 'CGPA',
        status: 'missing',
        required: `≥ ${ec.minimumCgpa} (scale ${ec.cgpaScale})`,
        actual: `${profileCgpa.value} (scale ${profileCgpa.scale})`,
        explanation: `Your CGPA is recorded on a different scale. Contact the placement cell for conversion.`,
      });
      hasMissing = true;
    } else if (profileCgpa.value >= ec.minimumCgpa) {
      criteria.push({
        code: ReasonCode.CGPA_ABOVE_MINIMUM,
        label: 'CGPA',
        status: 'passed',
        required: `≥ ${ec.minimumCgpa} (scale ${ec.cgpaScale})`,
        actual: `${profileCgpa.value} (scale ${profileCgpa.scale})`,
        explanation: 'Your CGPA meets the minimum requirement.',
      });
    } else {
      criteria.push({
        code: ReasonCode.CGPA_BELOW_MINIMUM,
        label: 'CGPA',
        status: 'failed',
        required: `≥ ${ec.minimumCgpa} (scale ${ec.cgpaScale})`,
        actual: `${profileCgpa.value} (scale ${profileCgpa.scale})`,
        explanation: 'Your CGPA is below the minimum requirement.',
      });
      hasFailure = true;
    }
  }

  // ── 5. Active backlogs ─────────────────────────────────
  const activeBacklogs = profile.academic.backlogs?.active ?? 0;
  if (!ec.allowActiveBacklogs) {
    if (activeBacklogs === 0) {
      criteria.push({
        code: ReasonCode.ACTIVE_BACKLOGS_ALLOWED,
        label: 'Active backlogs',
        status: 'passed',
        required: '0 active backlogs',
        actual: '0',
        explanation: 'You have no active backlogs.',
      });
    } else {
      criteria.push({
        code: ReasonCode.ACTIVE_BACKLOGS_EXCEEDED,
        label: 'Active backlogs',
        status: 'failed',
        required: '0 active backlogs',
        actual: String(activeBacklogs),
        explanation: 'This opportunity does not accept candidates with active backlogs.',
      });
      hasFailure = true;
    }
  } else if (ec.maximumActiveBacklogs !== null && ec.maximumActiveBacklogs !== undefined) {
    if (activeBacklogs <= ec.maximumActiveBacklogs) {
      criteria.push({
        code: ReasonCode.ACTIVE_BACKLOGS_ALLOWED,
        label: 'Active backlogs',
        status: 'passed',
        required: `≤ ${ec.maximumActiveBacklogs} active backlogs`,
        actual: String(activeBacklogs),
        explanation: 'Your active backlog count is within the allowed limit.',
      });
    } else {
      criteria.push({
        code: ReasonCode.ACTIVE_BACKLOGS_EXCEEDED,
        label: 'Active backlogs',
        status: 'failed',
        required: `≤ ${ec.maximumActiveBacklogs} active backlogs`,
        actual: String(activeBacklogs),
        explanation: `You have ${activeBacklogs} active backlogs; maximum allowed is ${ec.maximumActiveBacklogs}.`,
      });
      hasFailure = true;
    }
  }

  // Note: institution policy is captured for reproducibility but doesn't
  // override opportunity criteria at this layer. Policy-level rules that
  // affect evaluation (e.g., a stricter minimum CGPA) can be added here
  // as additional criteria. For Phase 07, we defer that to a future phase.
  void policy;

  // ── Result ─────────────────────────────────────────────
  let result: EligibilityResult = 'ELIGIBLE';
  if (hasFailure) {
    result = 'INELIGIBLE';
  } else if (hasMissing) {
    result = 'NEEDS_REVIEW';
  }

  return { result, criteria };
}

/**
 * Evaluate and persist. Called by student endpoint and by the admin
 * override endpoint (which uses the underlying pure function).
 */
export async function evaluateAndRecord(
  institutionId: string,
  opportunity: OpportunityDocument,
  profile: StudentProfileDocument,
  policy: InstitutionPolicyDocument | null,
): Promise<EligibilityEvaluationDocument> {
  const evaluation = evaluateEligibility(profile, opportunity, policy);

  const record = await EligibilityEvaluationModel.create({
    institutionId: new Types.ObjectId(institutionId),
    opportunityId: opportunity._id,
    studentProfileId: profile._id,
    studentUserId: profile.userId,
    result: evaluation.result,
    criteriaVersion: opportunity.reviewVersion,
    profileVersion: profile.profileVersion,
    policyVersion: policy?.version ?? null,
    breakdown: evaluation.criteria,
    override: null,
  });

  return record;
}

/**
 * Get the most recent evaluation for a student/opportunity pair.
 */
export async function getLatestEvaluation(
  studentProfileId: string,
  opportunityId: string,
): Promise<EligibilityEvaluationDocument | null> {
  return EligibilityEvaluationModel.findOne({
    studentProfileId: new Types.ObjectId(studentProfileId),
    opportunityId: new Types.ObjectId(opportunityId),
  })
    .sort({ createdAt: -1 })
    .exec();
}

/**
 * Admin override — records a new evaluation with the overridden result.
 * Requires a reason; audits the change.
 */
export async function overrideEligibility(
  institutionId: string,
  _opportunityId: string,
  _studentProfileId: string,
  adminUserId: string,
  newResult: 'ELIGIBLE' | 'INELIGIBLE',
  reason: string,
  opportunity: OpportunityDocument,
  profile: StudentProfileDocument,
  policy: InstitutionPolicyDocument | null,
): Promise<EligibilityEvaluationDocument> {
  // Recompute the base evaluation
  const base = evaluateEligibility(profile, opportunity, policy);

  return EligibilityEvaluationModel.create({
    institutionId: new Types.ObjectId(institutionId),
    opportunityId: opportunity._id,
    studentProfileId: profile._id,
    studentUserId: profile.userId,
    result: base.result,
    criteriaVersion: opportunity.reviewVersion,
    profileVersion: profile.profileVersion,
    policyVersion: policy?.version ?? null,
    breakdown: base.criteria,
    override: {
      actorUserId: new Types.ObjectId(adminUserId),
      reason,
      newResult,
      overriddenAt: new Date(),
    },
  });
}