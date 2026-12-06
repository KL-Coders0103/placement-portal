import { Types, type HydratedDocument } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { DriveModel, type DriveDocument } from './drive.model.js';
import { DriveStageModel} from './drive-stage.model.js';
import { DriveCandidateModel } from './drive-candidate.model.js';
import { ApplicationModel } from '../applications/application.model.js';
import { OpportunityModel } from '../opportunities/opportunity.model.js';
import type { CreateDriveInput, AdvanceCandidateInput } from './drive.schemas.js';

export async function createDrive(
  companyId: string,
  institutionId: string,
  userId: string,
  opportunityId: string,
  input: CreateDriveInput,
): Promise<HydratedDocument<DriveDocument>> {
  // Validate opportunity belongs to this company + institution
  const opportunity = await OpportunityModel.findOne({
    _id: new Types.ObjectId(opportunityId),
    companyId: new Types.ObjectId(companyId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (!opportunity) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Opportunity not found.', HttpStatus.NOT_FOUND);
  }

  // Check for existing drive on this opportunity
  const existing = await DriveModel.findOne({ opportunityId: opportunity._id }).exec();
  if (existing) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'A drive already exists for this opportunity.',
      HttpStatus.CONFLICT,
    );
  }

  const drive = await DriveModel.create({
    institutionId: new Types.ObjectId(institutionId),
    companyId: new Types.ObjectId(companyId),
    opportunityId: opportunity._id,
    name: input.name,
    description: input.description ?? null,
    status: 'draft',
    startsAt: input.startsAt ?? null,
    endsAt: input.endsAt ?? null,
    createdBy: new Types.ObjectId(userId),
  });

  // Create stages
  for (const stage of input.stages) {
    await DriveStageModel.create({
      institutionId: new Types.ObjectId(institutionId),
      driveId: drive._id,
      key: stage.key,
      label: stage.label,
      order: stage.order,
      stageType: stage.stageType,
      configuration: stage.configuration ?? {},
      active: true,
    });
  }

  return drive;
}

export async function listCompanyDrives(companyId: string) {
  return DriveModel.find({ companyId: new Types.ObjectId(companyId) })
    .sort({ createdAt: -1 })
    .lean()
    .exec();
}

export async function listInstitutionDrives(institutionId: string) {
  return DriveModel.find({ institutionId: new Types.ObjectId(institutionId) })
    .sort({ createdAt: -1 })
    .lean()
    .exec();
}

export async function getDriveWithStages(driveId: string, institutionId: string) {
  const drive = await DriveModel.findOne({
    _id: new Types.ObjectId(driveId),
    institutionId: new Types.ObjectId(institutionId),
  }).lean().exec();
  if (!drive) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Drive not found.', HttpStatus.NOT_FOUND);
  }
  const stages = await DriveStageModel.find({ driveId: drive._id })
    .sort({ order: 1 })
    .lean()
    .exec();
  return { drive, stages };
}

export async function activateDrive(driveId: string, institutionId: string): Promise<HydratedDocument<DriveDocument>> {
  const drive = await DriveModel.findOne({
    _id: new Types.ObjectId(driveId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (!drive) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Drive not found.', HttpStatus.NOT_FOUND);
  }
  if (drive.status !== 'draft') {
    throw new AppError(
      ErrorCode.INVALID_TRANSITION,
      'Only draft drives can be activated.',
      HttpStatus.CONFLICT,
    );
  }
  drive.status = 'active';
  await drive.save();
  return drive;
}

export async function closeDrive(driveId: string, institutionId: string): Promise<HydratedDocument<DriveDocument>> {
  const drive = await DriveModel.findOne({
    _id: new Types.ObjectId(driveId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (!drive) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Drive not found.', HttpStatus.NOT_FOUND);
  }
  if (!['active', 'draft'].includes(drive.status)) {
    throw new AppError(
      ErrorCode.INVALID_TRANSITION,
      `Cannot close drive from status ${drive.status}.`,
      HttpStatus.CONFLICT,
    );
  }
  drive.status = 'closed';
  await drive.save();
  return drive;
}

/**
 * Get or create the driveCandidate record for an application.
 */
async function ensureDriveCandidate(driveId: Types.ObjectId, institutionId: Types.ObjectId, applicationId: Types.ObjectId) {
  const existing = await DriveCandidateModel.findOne({ driveId, applicationId }).exec();
  if (existing) return existing;

  const firstStage = await DriveStageModel.findOne({ driveId }).sort({ order: 1 }).exec();
  return DriveCandidateModel.create({
    institutionId,
    driveId,
    applicationId,
    currentStageId: firstStage?._id ?? null,
    stageProgress: [],
    overallStatus: 'active',
  });
}

/**
 * Advance a candidate through a stage, or record an assessment outcome.
 */
export async function advanceCandidate(
  driveId: string,
  applicationId: string,
  institutionId: string,
  actorUserId: string,
  input: AdvanceCandidateInput,
) {
  const drive = await DriveModel.findOne({
    _id: new Types.ObjectId(driveId),
    institutionId: new Types.ObjectId(institutionId),
  }).exec();
  if (!drive) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Drive not found.', HttpStatus.NOT_FOUND);
  }
  if (drive.status !== 'active') {
    throw new AppError(
      ErrorCode.INVALID_TRANSITION,
      'Drive must be active.',
      HttpStatus.CONFLICT,
    );
  }

  // Verify application belongs to the same institution and this opportunity
  const application = await ApplicationModel.findOne({
    _id: new Types.ObjectId(applicationId),
    institutionId: new Types.ObjectId(institutionId),
    opportunityId: drive.opportunityId,
  }).exec();
  if (!application) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Application not found.', HttpStatus.NOT_FOUND);
  }

  // Validate stage belongs to drive
  const stage = await DriveStageModel.findOne({
    _id: new Types.ObjectId(input.stageId),
    driveId: drive._id,
  }).exec();
  if (!stage) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'Stage not found in drive.', HttpStatus.BAD_REQUEST);
  }

  const candidate = await ensureDriveCandidate(drive._id, drive.institutionId, application._id);

  // Append progress entry
  candidate.stageProgress.push({
    stageId: stage._id,
    status: input.status,
    assessmentOutcome: input.assessmentOutcome ?? null,
    notes: input.notes ?? null,
    notesVisibility: input.notesVisibility ?? 'internal',
    recordedBy: new Types.ObjectId(actorUserId),
    recordedAt: new Date(),
  });

  // Determine next stage + overall status
  if (input.status === 'passed') {
    const nextStage = await DriveStageModel.findOne({
      driveId: drive._id,
      order: { $gt: stage.order },
    }).sort({ order: 1 }).exec();
    candidate.currentStageId = nextStage?._id ?? null;
    if (!nextStage) {
      candidate.overallStatus = 'completed';
    }
  } else if (input.status === 'failed' || input.status === 'no_show') {
    candidate.overallStatus = 'dropped';
  } else {
    // in_progress
    candidate.currentStageId = stage._id;
  }

  await candidate.save();
  return candidate;
}

/**
 * List candidates for a drive with their current stage + progress.
 */
export async function listDriveCandidates(driveId: string, institutionId: string) {
  const drive = await DriveModel.findOne({
    _id: new Types.ObjectId(driveId),
    institutionId: new Types.ObjectId(institutionId),
  }).lean().exec();
  if (!drive) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Drive not found.', HttpStatus.NOT_FOUND);
  }

  const candidates = await DriveCandidateModel.find({ driveId: drive._id })
    .populate('applicationId', 'studentUserId currentStatus')
    .populate('currentStageId', 'label order')
    .lean()
    .exec();

  return candidates;
}