import { z } from 'zod';

export const registerCompanySchema = z.object({
  name: z.string().min(2).max(200),
  domain: z.string().min(3).max(200),
  website: z.string().url().max(500).optional(),
  industry: z.string().min(2).max(100),
  description: z.string().min(20).max(2000),
  contactEmail: z.string().email().max(254),
  contactName: z.string().min(1).max(120),
  contactPhone: z.string().max(30).optional(),
});

export const companyDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'changes_requested', 'suspended']),
  reason: z.string().min(1).max(1000),
});

export const updateCompanySchema = z.object({
  name: z.string().min(2).max(200).optional(),
  website: z.string().url().max(500).nullable().optional(),
  industry: z.string().min(2).max(100).optional(),
  description: z.string().min(20).max(2000).optional(),
});

export const inviteRecruiterSchema = z.object({
  email: z.string().email().max(254),
  role: z.enum(['recruiter']).default('recruiter'),
});

export const acceptInvitationSchema = z.object({
  token: z.string().min(1).max(200),
  password: z
    .string()
    .min(12, 'Password must be at least 12 characters')
    .max(128)
    .regex(/[a-zA-Z]/, 'Password must contain a letter')
    .regex(/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/, 'Password must contain a number or symbol'),
  displayName: z.string().min(1).max(120),
});