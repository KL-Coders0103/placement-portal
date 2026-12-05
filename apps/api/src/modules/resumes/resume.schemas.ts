import { z } from 'zod';

export const requestUploadIntentSchema = z.object({
  originalFilename: z.string().min(1).max(200),
  sizeBytes: z.number().int().positive().max(5 * 1024 * 1024), // 5 MB
  label: z.string().max(80).nullable().optional(),
});

export const completeUploadSchema = z.object({
  label: z.string().max(80).nullable().optional(),
  isDefault: z.boolean().optional(),
});

export type RequestUploadIntentInput = z.infer<typeof requestUploadIntentSchema>;
export type CompleteUploadInput = z.infer<typeof completeUploadSchema>;