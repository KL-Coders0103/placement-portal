import { z } from 'zod';

export const createOfferSchema = z.object({
  roleTitle: z.string().min(2).max(200),
  compensation: z.object({
    amount: z.number().min(0),
    currency: z.string().min(1).max(10).default('INR'),
    period: z.enum(['month', 'year', 'stipend']),
  }),
  joiningDate: z.coerce.date().nullable().optional(),
  location: z.string().max(200).nullable().optional(),
  expiresAt: z.coerce.date(),
  documentObjectKey: z.string().max(500).nullable().optional(),
});

export const respondToOfferSchema = z.object({
  response: z.enum(['accept', 'decline']),
  reason: z.string().max(1000).nullable().optional(),
});

export const revokeOfferSchema = z.object({
  reason: z.string().min(1).max(1000),
});

export type CreateOfferInput = z.infer<typeof createOfferSchema>;