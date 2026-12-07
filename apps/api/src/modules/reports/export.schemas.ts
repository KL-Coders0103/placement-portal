import { z } from 'zod';

export const createExportSchema = z.object({
  reportType: z.enum(['placements', 'funnel', 'applications', 'students']),
  filters: z
    .object({
      cohortId: z.string().regex(/^[0-9a-fA-F]{24}$/).nullable().optional(),
      programId: z.string().regex(/^[0-9a-fA-F]{24}$/).nullable().optional(),
      departmentId: z.string().regex(/^[0-9a-fA-F]{24}$/).nullable().optional(),
      graduationYear: z.number().int().min(2000).max(2100).nullable().optional(),
      companyId: z.string().regex(/^[0-9a-fA-F]{24}$/).nullable().optional(),
    })
    .default({}),
  fields: z.array(z.string().min(1).max(60)).min(1).max(30),
});

export type CreateExportInput = z.infer<typeof createExportSchema>;

/**
 * Field allowlists — per report type. Requests can only export these columns.
 */
export const REPORT_FIELD_ALLOWLIST: Record<string, readonly string[]> = {
  placements: [
    'studentNumber',
    'firstName',
    'lastName',
    'program',
    'department',
    'graduationYear',
    'company',
    'roleTitle',
    'opportunityType',
    'placedAt',
    'verified',
  ],
  funnel: ['stage', 'count'],
  applications: [
    'applicationId',
    'studentNumber',
    'firstName',
    'lastName',
    'opportunityTitle',
    'company',
    'currentStatus',
    'submittedAt',
  ],
  students: [
    'studentNumber',
    'firstName',
    'lastName',
    'program',
    'department',
    'graduationYear',
    'cgpa',
    'activeBacklogs',
  ],
};