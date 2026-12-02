import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { AcademicYearModel } from './academic-year.model.js';
import { ProgramModel } from './program.model.js';
import { DepartmentModel } from './department.model.js';
import { CohortModel } from './cohort.model.js';

// ── Academic Years ─────────────────────────────────────────

export async function listAcademicYears(institutionId: string) {
  return AcademicYearModel.find({ institutionId: new Types.ObjectId(institutionId) })
    .sort({ startsAt: -1 })
    .lean()
    .exec();
}

export async function createAcademicYear(
  institutionId: string,
  input: { label: string; startsAt: Date; endsAt: Date },
) {
  if (input.endsAt <= input.startsAt) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'endsAt must be after startsAt.',
      HttpStatus.BAD_REQUEST,
    );
  }
  try {
    return await AcademicYearModel.create({
      institutionId: new Types.ObjectId(institutionId),
      label: input.label,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      status: 'inactive',
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Academic year label already exists.', HttpStatus.BAD_REQUEST);
    }
    throw err;
  }
}

export async function activateAcademicYear(institutionId: string, yearId: string) {
  // Deactivate all first, then activate the target
  await AcademicYearModel.updateMany(
    { institutionId: new Types.ObjectId(institutionId), status: 'active' },
    { $set: { status: 'inactive' } },
  ).exec();

  const updated = await AcademicYearModel.findOneAndUpdate(
    { _id: new Types.ObjectId(yearId), institutionId: new Types.ObjectId(institutionId) },
    { $set: { status: 'active' } },
    { new: true },
  ).exec();

  if (!updated) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Academic year not found.', HttpStatus.NOT_FOUND);
  }
  return updated;
}

// ── Programs ──────────────────────────────────────────────

export async function listPrograms(institutionId: string) {
  return ProgramModel.find({ institutionId: new Types.ObjectId(institutionId) })
    .sort({ code: 1 })
    .lean()
    .exec();
}

export async function createProgram(
  institutionId: string,
  input: { code: string; name: string; degree: string },
) {
  try {
    return await ProgramModel.create({
      institutionId: new Types.ObjectId(institutionId),
      code: input.code,
      name: input.name,
      degree: input.degree,
      status: 'active',
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Program code already exists.', HttpStatus.BAD_REQUEST);
    }
    throw err;
  }
}

export async function updateProgram(
  institutionId: string,
  programId: string,
  input: { name?: string; status?: 'active' | 'inactive' },
) {
  const updated = await ProgramModel.findOneAndUpdate(
    { _id: new Types.ObjectId(programId), institutionId: new Types.ObjectId(institutionId) },
    { $set: input },
    { new: true },
  ).exec();
  if (!updated) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Program not found.', HttpStatus.NOT_FOUND);
  }
  return updated;
}

// ── Departments ───────────────────────────────────────────

export async function listDepartments(institutionId: string) {
  return DepartmentModel.find({ institutionId: new Types.ObjectId(institutionId) })
    .sort({ code: 1 })
    .lean()
    .exec();
}

export async function createDepartment(
  institutionId: string,
  input: { code: string; name: string },
) {
  try {
    return await DepartmentModel.create({
      institutionId: new Types.ObjectId(institutionId),
      code: input.code,
      name: input.name,
      status: 'active',
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Department code already exists.', HttpStatus.BAD_REQUEST);
    }
    throw err;
  }
}

export async function updateDepartment(
  institutionId: string,
  departmentId: string,
  input: { name?: string; status?: 'active' | 'inactive' },
) {
  const updated = await DepartmentModel.findOneAndUpdate(
    { _id: new Types.ObjectId(departmentId), institutionId: new Types.ObjectId(institutionId) },
    { $set: input },
    { new: true },
  ).exec();
  if (!updated) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Department not found.', HttpStatus.NOT_FOUND);
  }
  return updated;
}

// ── Cohorts ───────────────────────────────────────────────

export async function listCohorts(institutionId: string) {
  return CohortModel.find({ institutionId: new Types.ObjectId(institutionId) })
    .populate('academicYearId', 'label')
    .populate('programId', 'code name')
    .populate('departmentId', 'code name')
    .sort({ graduationYear: -1 })
    .lean()
    .exec();
}

export async function createCohort(
  institutionId: string,
  input: {
    academicYearId: string;
    programId: string;
    departmentId: string;
    graduationYear: number;
    section?: string | null;
  },
) {
  // Validate all foreign ids belong to this institution
  const [year, program, dept] = await Promise.all([
    AcademicYearModel.findOne({
      _id: new Types.ObjectId(input.academicYearId),
      institutionId: new Types.ObjectId(institutionId),
    }).lean(),
    ProgramModel.findOne({
      _id: new Types.ObjectId(input.programId),
      institutionId: new Types.ObjectId(institutionId),
    }).lean(),
    DepartmentModel.findOne({
      _id: new Types.ObjectId(input.departmentId),
      institutionId: new Types.ObjectId(institutionId),
    }).lean(),
  ]);

  if (!year || !program || !dept) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'Academic year, program or department not found in this institution.',
      HttpStatus.BAD_REQUEST,
    );
  }

  try {
    return await CohortModel.create({
      institutionId: new Types.ObjectId(institutionId),
      academicYearId: new Types.ObjectId(input.academicYearId),
      programId: new Types.ObjectId(input.programId),
      departmentId: new Types.ObjectId(input.departmentId),
      graduationYear: input.graduationYear,
      section: input.section ?? null,
      status: 'active',
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Cohort already exists.', HttpStatus.BAD_REQUEST);
    }
    throw err;
  }
}

export async function updateCohort(
  institutionId: string,
  cohortId: string,
  input: { section?: string | null; status?: 'active' | 'inactive' },
) {
  const updated = await CohortModel.findOneAndUpdate(
    { _id: new Types.ObjectId(cohortId), institutionId: new Types.ObjectId(institutionId) },
    { $set: input },
    { new: true },
  ).exec();
  if (!updated) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Cohort not found.', HttpStatus.NOT_FOUND);
  }
  return updated;
}