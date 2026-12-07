import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/);

export const createAnnouncementSchema = z.object({
  title: z.string().min(2).max(200),
  body: z.string().min(10).max(5000),
  audienceRules: z.object({
    cohortIds: z.array(objectId).max(100).default([]),
    programIds: z.array(objectId).max(100).default([]),
    roles: z.array(z.string().max(40)).max(20).default([]),
    all: z.boolean().default(false),
  }),
  publishAt: z.coerce.date(),
  expiresAt: z.coerce.date().nullable().optional(),
});