import { describe, it, expect } from 'vitest';
import { Types } from 'mongoose';
import { evaluateEligibility } from '../eligibility.service.js';
import type { StudentProfileDocument } from '../../students/student-profile.model.js';
import type { OpportunityDocument } from '../../opportunities/opportunity.model.js';

function makeProfile(overrides: Partial<StudentProfileDocument> = {}): StudentProfileDocument {
  return {
    _id: new Types.ObjectId(),
    userId: new Types.ObjectId(),
    institutionId: new Types.ObjectId(),
    membershipId: new Types.ObjectId(),
    studentNumber: 'S1',
    personal: { firstName: 'A', lastName: 'B', phone: null, dateOfBirth: null, address: null },
    academic: {
      programId: new Types.ObjectId(),
      departmentId: new Types.ObjectId(),
      cohortId: new Types.ObjectId(),
      graduationYear: 2025,
      cgpa: { value: 8.0, scale: '10' },
      backlogs: { active: 0, historical: 0 },
    },
    skills: [],
    projects: [],
    experiences: [],
    certifications: [],
    preferences: { opportunityTypes: [], preferredLocations: [], workModes: [] },
    profileVersion: 1,
    recruiterVisibleFieldsVersion: 1,
    status: 'active',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as StudentProfileDocument;
}

function makeOpportunity(criteria: OpportunityDocument['eligibilityCriteria']): OpportunityDocument {
  return {
    _id: new Types.ObjectId(),
    institutionId: new Types.ObjectId(),
    companyId: new Types.ObjectId(),
    createdBy: new Types.ObjectId(),
    title: 'Test',
    type: 'internship',
    description: 'Test',
    responsibilities: [],
    skills: [],
    location: 'Test',
    workMode: 'onsite',
    compensation: null,
    openings: 1,
    visibilityCohortIds: [],
    applicationOpensAt: new Date(),
    applicationClosesAt: new Date(Date.now() + 86400000),
    eligibilityCriteria: criteria,
    status: 'published',
    reviewVersion: 1,
    publishedAt: new Date(),
    closedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as OpportunityDocument;
}

describe('eligibility evaluator', () => {
  it('ELIGIBLE when all criteria pass', () => {
    const profile = makeProfile();
    const opportunity = makeOpportunity({
      programIds: [profile.academic.programId!],
      departmentIds: [],
      graduationYears: [2025],
      minimumCgpa: 7.0,
      cgpaScale: '10',
      allowActiveBacklogs: true,
      maximumActiveBacklogs: 2,
    });
    const result = evaluateEligibility(profile, opportunity, null);
    expect(result.result).toBe('ELIGIBLE');
  });

  it('INELIGIBLE when CGPA below minimum', () => {
    const profile = makeProfile({
      academic: {
        ...makeProfile().academic,
        cgpa: { value: 6.5, scale: '10' },
      },
    });
    const opportunity = makeOpportunity({
      programIds: [],
      departmentIds: [],
      graduationYears: [2025],
      minimumCgpa: 7.0,
      cgpaScale: '10',
      allowActiveBacklogs: true,
      maximumActiveBacklogs: 2,
    });
    const result = evaluateEligibility(profile, opportunity, null);
    expect(result.result).toBe('INELIGIBLE');
    expect(result.criteria.find((c) => c.code === 'CGPA_BELOW_MINIMUM')).toBeDefined();
  });

  it('CGPA exactly at minimum passes (boundary)', () => {
    const profile = makeProfile({
      academic: {
        ...makeProfile().academic,
        cgpa: { value: 7.0, scale: '10' },
      },
    });
    const opportunity = makeOpportunity({
      programIds: [],
      departmentIds: [],
      graduationYears: [2025],
      minimumCgpa: 7.0,
      cgpaScale: '10',
      allowActiveBacklogs: true,
      maximumActiveBacklogs: 2,
    });
    expect(evaluateEligibility(profile, opportunity, null).result).toBe('ELIGIBLE');
  });

  it('CGPA at scale 4 vs opportunity at scale 10 → NEEDS_REVIEW', () => {
    const profile = makeProfile({
      academic: {
        ...makeProfile().academic,
        cgpa: { value: 8.5, scale: '4' },
      },
    });
    const opportunity = makeOpportunity({
      programIds: [],
      departmentIds: [],
      graduationYears: [],
      minimumCgpa: 7.0,
      cgpaScale: '10',
      allowActiveBacklogs: true,
      maximumActiveBacklogs: null,
    });
    const result = evaluateEligibility(profile, opportunity, null);
    expect(result.result).toBe('NEEDS_REVIEW');
    expect(result.criteria.find((c) => c.code === 'CGPA_SCALE_MISMATCH')).toBeDefined();
  });

  it('NEEDS_REVIEW when CGPA is missing but required', () => {
    const profile = makeProfile({
      academic: { ...makeProfile().academic, cgpa: null },
    });
    const opportunity = makeOpportunity({
      programIds: [],
      departmentIds: [],
      graduationYears: [],
      minimumCgpa: 7.0,
      cgpaScale: '10',
      allowActiveBacklogs: true,
      maximumActiveBacklogs: null,
    });
    const result = evaluateEligibility(profile, opportunity, null);
    expect(result.result).toBe('NEEDS_REVIEW');
    expect(result.criteria.find((c) => c.code === 'CGPA_MISSING')).toBeDefined();
  });

  it('Program mismatch → INELIGIBLE', () => {
    const profile = makeProfile();
    const differentProgram = new Types.ObjectId();
    const opportunity = makeOpportunity({
      programIds: [differentProgram],
      departmentIds: [],
      graduationYears: [],
      minimumCgpa: null,
      cgpaScale: '10',
      allowActiveBacklogs: true,
      maximumActiveBacklogs: null,
    });
    const result = evaluateEligibility(profile, opportunity, null);
    expect(result.result).toBe('INELIGIBLE');
    expect(result.criteria.find((c) => c.code === 'PROGRAM_MISMATCH')).toBeDefined();
  });

  it('Active backlog > max → INELIGIBLE', () => {
    const profile = makeProfile({
      academic: {
        ...makeProfile().academic,
        backlogs: { active: 3, historical: 0 },
      },
    });
    const opportunity = makeOpportunity({
      programIds: [],
      departmentIds: [],
      graduationYears: [],
      minimumCgpa: null,
      cgpaScale: '10',
      allowActiveBacklogs: true,
      maximumActiveBacklogs: 2,
    });
    const result = evaluateEligibility(profile, opportunity, null);
    expect(result.result).toBe('INELIGIBLE');
    expect(result.criteria.find((c) => c.code === 'ACTIVE_BACKLOGS_EXCEEDED')).toBeDefined();
  });

  it('No active backlogs allowed + 1 backlog → INELIGIBLE', () => {
    const profile = makeProfile({
      academic: {
        ...makeProfile().academic,
        backlogs: { active: 1, historical: 0 },
      },
    });
    const opportunity = makeOpportunity({
      programIds: [],
      departmentIds: [],
      graduationYears: [],
      minimumCgpa: null,
      cgpaScale: '10',
      allowActiveBacklogs: false,
      maximumActiveBacklogs: null,
    });
    const result = evaluateEligibility(profile, opportunity, null);
    expect(result.result).toBe('INELIGIBLE');
  });

  it('Missing graduation year → NEEDS_REVIEW', () => {
    const profile = makeProfile({
      academic: { ...makeProfile().academic, graduationYear: null },
    });
    const opportunity = makeOpportunity({
      programIds: [],
      departmentIds: [],
      graduationYears: [2025, 2026],
      minimumCgpa: null,
      cgpaScale: '10',
      allowActiveBacklogs: true,
      maximumActiveBacklogs: null,
    });
    const result = evaluateEligibility(profile, opportunity, null);
    expect(result.result).toBe('NEEDS_REVIEW');
    expect(result.criteria.find((c) => c.code === 'GRADUATION_YEAR_MISSING')).toBeDefined();
  });

  it('Deterministic: same inputs → same output', () => {
    const profile = makeProfile();
    const opportunity = makeOpportunity({
      programIds: [],
      departmentIds: [],
      graduationYears: [2025],
      minimumCgpa: 7.0,
      cgpaScale: '10',
      allowActiveBacklogs: true,
      maximumActiveBacklogs: 2,
    });
    const r1 = evaluateEligibility(profile, opportunity, null);
    const r2 = evaluateEligibility(profile, opportunity, null);
    expect(r1.result).toBe(r2.result);
    expect(r1.criteria.length).toBe(r2.criteria.length);
  });
});