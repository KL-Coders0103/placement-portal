import { Types } from 'mongoose';
import { InstitutionPolicyModel, type InstitutionPolicyDocument } from './institution-policy.model.js';

export async function listPolicies(institutionId: string) {
  const docs = await InstitutionPolicyModel.find({
    institutionId: new Types.ObjectId(institutionId),
  })
    .sort({ version: -1 })
    .exec();
  return docs.map((d) => d.toObject());
}

/**
 * Get the currently-active policy: the one whose effectiveFrom is <= now,
 * highest version wins.
 */
export async function getActivePolicy(
  institutionId: string,
): Promise<InstitutionPolicyDocument | null> {
  const now = new Date();
  const doc = await InstitutionPolicyModel.findOne({
    institutionId: new Types.ObjectId(institutionId),
    effectiveFrom: { $lte: now },
  })
    .sort({ version: -1 })
    .exec();

  if (!doc) return null;

  // Convert Mongoose document to a plain shape compatible with the interface.
  const plain = doc.toObject();
  return plain as unknown as InstitutionPolicyDocument;
}

/**
 * Create a new version of the policy.
 * Version is automatically incremented.
 */
export async function createPolicy(
  institutionId: string,
  createdByUserId: string,
  input: Omit<InstitutionPolicyDocument, '_id' | 'institutionId' | 'version' | 'createdBy' | 'createdAt'>,
) {
  const latest = await InstitutionPolicyModel.findOne({
    institutionId: new Types.ObjectId(institutionId),
  })
    .sort({ version: -1 })
    .lean()
    .exec();

  const nextVersion = (latest?.version ?? 0) + 1;

  return InstitutionPolicyModel.create({
    institutionId: new Types.ObjectId(institutionId),
    version: nextVersion,
    effectiveFrom: input.effectiveFrom,
    eligibility: input.eligibility,
    profileRequirements: input.profileRequirements,
    applicationRules: input.applicationRules,
    recruiterVisibility: input.recruiterVisibility,
    retention: input.retention,
    createdBy: new Types.ObjectId(createdByUserId),
  });
}