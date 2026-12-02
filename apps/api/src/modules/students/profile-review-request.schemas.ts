import { z } from 'zod';

const fieldGroupEnum = z.enum(['personal', 'academic', 'skills', 'projects', 'experience', 'certifications']);

export const createReviewRequestSchema = z.object({
  fieldGroup: fieldGroupEnum,
  affectedFields: z.array(z.string().min(1).max(80)).min(1).max(20),
  requestedChanges: z.record(z.unknown()),
  studentNote: z.string().max(1000).nullable().optional(),
});

export const decideReviewRequestSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  decisionReason: z.string().min(1).max(1000),
});