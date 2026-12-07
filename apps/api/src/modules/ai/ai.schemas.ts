import { z } from 'zod';

export const updateAiSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  provider: z.enum(['mock', 'openai']).optional(),
  capabilities: z
    .object({
      resumeParsing: z.boolean().optional(),
      skillMatching: z.boolean().optional(),
    })
    .optional(),
  privacyReviewAcknowledged: z.boolean().optional(),
});

export const rejectSuggestionSchema = z.object({
  reason: z.string().max(1000).nullable().optional(),
});

export type UpdateAiSettingsInput = z.infer<typeof updateAiSettingsSchema>;