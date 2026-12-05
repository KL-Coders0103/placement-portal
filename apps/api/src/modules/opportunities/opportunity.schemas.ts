import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Must be a 24-character ObjectId');

const eligibilityCriteriaSchema = z.object({
  programIds: z.array(objectId).max(20).default([]),
  departmentIds: z.array(objectId).max(20).default([]),
  graduationYears: z.array(z.number().int().min(2000).max(2100)).max(10).default([]),
  minimumCgpa: z.number().nullable().default(null),
  cgpaScale: z.enum(['10', '4', '100']).default('10'),
  allowActiveBacklogs: z.boolean().default(true),
  maximumActiveBacklogs: z.number().int().min(0).nullable().default(null),
});

export const createOpportunitySchema = z.object({
  title: z.string().min(3).max(200),
  type: z.enum(['internship', 'full_time', 'part_time', 'contract']),
  description: z.string().min(20).max(5000),
  responsibilities: z.array(z.string().min(1).max(500)).max(20).default([]),
  skills: z.array(z.string().min(1).max(60)).max(30).default([]),
  location: z.string().min(2).max(200),
  workMode: z.enum(['onsite', 'hybrid', 'remote']),
  compensation: z
    .object({
      amount: z.number().min(0),
      currency: z.string().min(1).max(10).default('INR'),
      period: z.enum(['month', 'year', 'stipend']),
    })
    .nullable()
    .optional(),
  openings: z.number().int().min(1).max(10000),
  visibilityCohortIds: z.array(objectId).min(1).max(100),
  applicationOpensAt: z.coerce.date(),
  applicationClosesAt: z.coerce.date(),
  eligibilityCriteria: eligibilityCriteriaSchema,
});

export const updateOpportunitySchema = createOpportunitySchema.partial();

export const reviewDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'changes_requested']),
  comments: z.string().max(2000).nullable().optional(),
});

export type CreateOpportunityInput = z.infer<typeof createOpportunitySchema>;
export type UpdateOpportunityInput = z.infer<typeof updateOpportunitySchema>;