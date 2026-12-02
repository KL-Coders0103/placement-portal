import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Must be a 24-character ObjectId');

// Only fields the STUDENT can set. Academic facts (program, department,
// cohort, cgpa, backlogs) are set via admin verification or import.
export const updateStudentProfileSchema = z.object({
  studentNumber: z.string().min(1).max(40).optional(),
  personal: z
    .object({
      firstName: z.string().min(1).max(80).optional(),
      lastName: z.string().min(1).max(80).optional(),
      phone: z.string().max(20).nullable().optional(),
      dateOfBirth: z.coerce.date().nullable().optional(),
      address: z.string().max(500).nullable().optional(),
    })
    .optional(),
  skills: z
    .array(
      z.object({
        name: z.string().min(1).max(60),
        level: z.enum(['beginner', 'intermediate', 'advanced']),
      }),
    )
    .max(50)
    .optional(),
  projects: z
    .array(
      z.object({
        title: z.string().min(1).max(200),
        description: z.string().min(1).max(2000),
        link: z.string().max(500).nullable().optional(),
        techStack: z.array(z.string().max(60)).max(20).optional(),
      }),
    )
    .max(30)
    .optional(),
  experiences: z
    .array(
      z.object({
        company: z.string().min(1).max(200),
        role: z.string().min(1).max(120),
        startDate: z.coerce.date(),
        endDate: z.coerce.date().nullable().optional(),
        description: z.string().max(2000).nullable().optional(),
      }),
    )
    .max(20)
    .optional(),
  certifications: z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        issuer: z.string().min(1).max(200),
        issuedAt: z.coerce.date(),
        link: z.string().max(500).nullable().optional(),
      }),
    )
    .max(30)
    .optional(),
  preferences: z
    .object({
      opportunityTypes: z.array(z.string().max(60)).max(20).optional(),
      preferredLocations: z.array(z.string().max(120)).max(20).optional(),
      workModes: z.array(z.enum(['remote', 'hybrid', 'onsite'])).max(3).optional(),
    })
    .optional(),
});

export type UpdateStudentProfileInput = z.infer<typeof updateStudentProfileSchema>;

// Admin verification
export const verifyFieldGroupSchema = z.object({
  fieldGroup: z.enum(['personal', 'academic', 'skills', 'projects', 'experience', 'certifications']),
  verifiedFields: z.array(z.string().min(1).max(80)).min(1).max(50),
  status: z.enum(['verified', 'rejected']),
  reason: z.string().max(500).nullable().optional(),
});

// Admin: set academic facts (server-validated separately)
export const setAcademicFactsSchema = z.object({
  academic: z.object({
    programId: objectId.nullable().optional(),
    departmentId: objectId.nullable().optional(),
    cohortId: objectId.nullable().optional(),
    graduationYear: z.number().int().min(2000).max(2100).nullable().optional(),
    cgpa: z
      .object({
        value: z.number().min(0),
        scale: z.enum(['10', '4', '100']),
      })
      .nullable()
      .optional(),
    backlogs: z
      .object({
        active: z.number().int().min(0),
        historical: z.number().int().min(0),
      })
      .optional(),
  }),
});