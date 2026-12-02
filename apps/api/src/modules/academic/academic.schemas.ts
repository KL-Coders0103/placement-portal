import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Must be a 24-character ObjectId');

export const createAcademicYearSchema = z.object({
  label: z.string().min(4).max(20),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
});

export const createProgramSchema = z.object({
  code: z.string().min(2).max(10),
  name: z.string().min(2).max(120),
  degree: z.string().min(2).max(20),
});

export const createDepartmentSchema = z.object({
  code: z.string().min(2).max(10),
  name: z.string().min(2).max(120),
});

export const createCohortSchema = z.object({
  academicYearId: objectId,
  programId: objectId,
  departmentId: objectId,
  graduationYear: z.coerce.number().int().min(2000).max(2100),
  section: z.string().max(10).nullable().optional(),
});

export const updateProgramSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

export const updateDepartmentSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

export const updateCohortSchema = z.object({
  section: z.string().max(10).nullable().optional(),
  status: z.enum(['active', 'inactive']).optional(),
});