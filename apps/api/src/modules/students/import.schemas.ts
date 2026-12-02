import { z } from 'zod';

/**
 * CSV column schema — the header row must contain these names.
 */
export const CSV_REQUIRED_COLUMNS = [
  'email',
  'firstName',
  'lastName',
  'studentNumber',
  'programCode',
  'departmentCode',
  'graduationYear',
  'cgpaValue',
  'cgpaScale',
  'activeBacklogs',
  'historicalBacklogs',
] as const;

export const importRowSchema = z.object({
  email: z.string().email().max(254),
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  studentNumber: z.string().min(1).max(40),
  programCode: z.string().min(1).max(20),
  departmentCode: z.string().min(1).max(20),
  graduationYear: z.coerce.number().int().min(2000).max(2100),
  cgpaValue: z.coerce.number().min(0),
  cgpaScale: z.enum(['10', '4', '100']),
  activeBacklogs: z.coerce.number().int().min(0).max(100),
  historicalBacklogs: z.coerce.number().int().min(0).max(100),
});

export type ImportRowData = z.infer<typeof importRowSchema>;