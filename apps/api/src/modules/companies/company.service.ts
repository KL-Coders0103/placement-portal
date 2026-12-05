import { Types, type HydratedDocument } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { CompanyModel, type CompanyDocument } from './company.model.js';
import { CompanyMembershipModel } from './company-membership.model.js';
import { UserModel, normalizeEmail } from '../users/user.model.js';
import { hashPassword } from '../../lib/password.js';
import type { registerCompanySchema, updateCompanySchema } from './company.schemas.js';
import type { z } from 'zod';
import { MembershipModel } from '../memberships/membership.model.js';

type RegisterCompanyInput = z.infer<typeof registerCompanySchema>;
type UpdateCompanyInput = z.infer<typeof updateCompanySchema>;

/**
 * Public employer self-registration.
 * Creates a pending company + a company_owner user + membership.
 */
export async function registerCompany(
  input: RegisterCompanyInput,
  password: string,
): Promise<{ companyId: string; ownerUserId: string }> {
  const normalizedDomain = input.domain.toLowerCase().trim();

  const existingCompany = await CompanyModel.findOne({ normalizedDomain }).exec();
  if (existingCompany) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'A company with this domain already exists.',
      HttpStatus.BAD_REQUEST,
    );
  }

  const normalizedEmail = normalizeEmail(input.contactEmail);
  const existingUser = await UserModel.findOne({ normalizedEmail }).exec();
  if (existingUser) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'Could not create account with these details.',
      HttpStatus.BAD_REQUEST,
    );
  }

  const passwordHash = await hashPassword(password);
  const user = await UserModel.create({
    email: input.contactEmail,
    normalizedEmail,
    passwordHash,
    displayName: input.contactName,
    emailVerifiedAt: null,
    accountStatus: 'active',
    lastLoginAt: null,
  });

  const company = await CompanyModel.create({
    name: input.name,
    normalizedDomain,
    website: input.website ?? null,
    industry: input.industry,
    description: input.description,
    contactEmail: input.contactEmail,
    contactName: input.contactName,
    contactPhone: input.contactPhone ?? null,
    verificationStatus: 'pending',
    verificationReason: null,
    reviewedBy: null,
    reviewedAt: null,
    status: 'active',
  });

  await CompanyMembershipModel.create({
    userId: user._id,
    companyId: company._id,
    role: 'company_owner',
    status: 'active',
    invitedBy: null,
    acceptedAt: new Date(),
  });

  await MembershipModel.create({
    userId: user._id,
    scope: 'company',
    institutionId: null,
    companyId: company._id,
    role: 'company_owner',
    status: 'active',
  });

  return {
    companyId: String(company._id),
    ownerUserId: String(user._id),
  };
}

/**
 * Admin: list companies awaiting review.
 */
export async function listPendingCompanies() {
  return CompanyModel.find({
    verificationStatus: { $in: ['pending', 'changes_requested'] },
  })
    .sort({ createdAt: 1 })
    .lean()
    .exec();
}

/**
 * Admin: list all companies.
 */
export async function listAllCompanies() {
  return CompanyModel.find({})
    .sort({ createdAt: -1 })
    .limit(100)
    .lean()
    .exec();
}

/**
 * Admin: decision on a company (approve/reject/changes/suspend).
 */
export async function decideCompany(
  companyId: string,
  adminUserId: string,
  decision: 'approved' | 'rejected' | 'changes_requested' | 'suspended',
  reason: string,
): Promise<HydratedDocument<CompanyDocument>> {
  const company = await CompanyModel.findById(new Types.ObjectId(companyId)).exec();
  if (!company) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Company not found.', HttpStatus.NOT_FOUND);
  }

  company.verificationStatus = decision;
  company.verificationReason = reason;
  company.reviewedBy = new Types.ObjectId(adminUserId);
  company.reviewedAt = new Date();
  company.status = decision === 'suspended' ? 'suspended' : 'active';

  await company.save();

  // If suspended, suspend all company memberships
  if (decision === 'suspended') {
    await CompanyMembershipModel.updateMany(
      { companyId: company._id, status: 'active' },
      { $set: { status: 'suspended' } },
    ).exec();
    // Also suspend general memberships so requireMembership rejects them
    const { MembershipModel } = await import('../memberships/membership.model.js');
    await MembershipModel.updateMany(
      { companyId: company._id, status: 'active' },
      { $set: { status: 'suspended' } },
    ).exec();
  }

  return company;
}

/**
 * Employer: get own company.
 */
export async function getOwnCompany(companyId: string): Promise<HydratedDocument<CompanyDocument>> {
  const company = await CompanyModel.findById(new Types.ObjectId(companyId)).exec();
  if (!company) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Company not found.', HttpStatus.NOT_FOUND);
  }
  return company;
}

/**
 * Employer: update own company profile (only approved companies can update).
 */
export async function updateOwnCompany(
  companyId: string,
  input: UpdateCompanyInput,
): Promise<HydratedDocument<CompanyDocument>> {
  const company = await CompanyModel.findById(new Types.ObjectId(companyId)).exec();
  if (!company) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Company not found.', HttpStatus.NOT_FOUND);
  }
  if (company.verificationStatus !== 'approved') {
    throw new AppError(
      ErrorCode.FORBIDDEN,
      'Company must be approved before you can edit its profile.',
      HttpStatus.FORBIDDEN,
    );
  }

  const updates: Record<string, unknown> = {};
  if (input.name !== undefined) updates.name = input.name;
  if (input.website !== undefined) updates.website = input.website;
  if (input.industry !== undefined) updates.industry = input.industry;
  if (input.description !== undefined) updates.description = input.description;

  const updated = await CompanyModel.findByIdAndUpdate(
    new Types.ObjectId(companyId),
    { $set: updates },
    { new: true },
  ).exec();
  if (!updated) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Company not found.', HttpStatus.NOT_FOUND);
  }
  return updated;
}