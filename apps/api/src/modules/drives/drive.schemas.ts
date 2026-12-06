import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/);

export const createDriveSchema = z.object({
  name: z.string().min(2).max(200),
  description: z.string().max(2000).nullable().optional(),
  startsAt: z.coerce.date().nullable().optional(),
  endsAt: z.coerce.date().nullable().optional(),
  stages: z
    .array(
      z.object({
        key: z.string().min(1).max(40),
        label: z.string().min(1).max(200),
        order: z.number().int().min(1),
        stageType: z.enum(['assessment', 'interview', 'offer']),
        configuration: z.record(z.unknown()).optional(),
      }),
    )
    .min(1)
    .max(20),
});

export const advanceCandidateSchema = z.object({
  stageId: objectId,
  status: z.enum(['in_progress', 'passed', 'failed', 'no_show']),
  assessmentOutcome: z.enum(['pass', 'fail', 'pending']).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  notesVisibility: z.enum(['internal', 'candidate_visible']).optional(),
});

export type CreateDriveInput = z.infer<typeof createDriveSchema>;
export type AdvanceCandidateInput = z.infer<typeof advanceCandidateSchema>;