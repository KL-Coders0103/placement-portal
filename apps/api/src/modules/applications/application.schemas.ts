import { z } from 'zod';

export const submitApplicationSchema = z.object({
  resumeDocumentId: z.string().regex(/^[0-9a-fA-F]{24}$/).nullable().optional(),
  coverLetter: z.string().max(5000).nullable().optional(),
});

export const transitionApplicationSchema = z.object({
  toStatus: z.enum([
    'UNDER_REVIEW',
    'SHORTLISTED',
    'INTERVIEW',
    'OFFERED',
    'ACCEPTED',
    'REJECTED',
  ]),
  expectedCurrentStatus: z.enum([
    'SUBMITTED',
    'UNDER_REVIEW',
    'SHORTLISTED',
    'INTERVIEW',
    'OFFERED',
  ]),
  reason: z.string().max(1000).nullable().optional(),
  visibility: z.enum(['internal', 'candidate_visible']).optional(),
});

export const assignReviewerSchema = z.object({
  reviewerUserId: z.string().regex(/^[0-9a-fA-F]{24}$/),
});

export const withdrawApplicationSchema = z.object({
  reason: z.string().max(1000).nullable().optional(),
});

export type SubmitApplicationInput = z.infer<typeof submitApplicationSchema>;
export type TransitionApplicationInput = z.infer<typeof transitionApplicationSchema>;