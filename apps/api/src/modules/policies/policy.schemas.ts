import { z } from 'zod';

const eligibilitySchema = z.object({
  cgpaScale: z.enum(['10', '4', '100']),
  minimumCgpa: z.number().nullable(),
  allowActiveBacklogs: z.boolean(),
  maximumActiveBacklogs: z.number().int().nullable(),
  allowHistoricalBacklogs: z.boolean(),
  graduationYearsAllowed: z.array(z.number().int().min(2000).max(2100)),
});

const profileRequirementsSchema = z.object({
  requireStudentNumber: z.boolean(),
  requireCgpa: z.boolean(),
  requireResume: z.boolean(),
  requiredSections: z.array(
    z.enum(['personal', 'academic', 'skills', 'projects', 'experience', 'certifications']),
  ),
});

const applicationRulesSchema = z.object({
  maximumActiveApplications: z.number().int().nullable(),
  withdrawalAllowedBeforeDeadlineHours: z.number().int().min(0),
  offerAcceptanceClosesOtherApplications: z.boolean(),
});

const recruiterVisibilitySchema = z.object({
  canSeeContact: z.boolean(),
  canSeeCgpa: z.boolean(),
  canSeeBacklogs: z.boolean(),
  canSeeResume: z.boolean(),
});

const retentionSchema = z.object({
  resumeRetentionDays: z.number().int().min(1),
  applicationRetentionDays: z.number().int().min(1),
  auditRetentionDays: z.number().int().min(1),
});

export const createPolicySchema = z.object({
  effectiveFrom: z.coerce.date(),
  eligibility: eligibilitySchema,
  profileRequirements: profileRequirementsSchema,
  applicationRules: applicationRulesSchema,
  recruiterVisibility: recruiterVisibilitySchema,
  retention: retentionSchema,
});