import { randomUUID, createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { CompanyInvitationModel } from './company-invitation.model.js';
import { CompanyMembershipModel } from './company-membership.model.js';
import { CompanyModel } from './company.model.js';
import { UserModel, normalizeEmail } from '../users/user.model.js';
import { hashPassword } from '../../lib/password.js';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

/**
 * Invite a recruiter to join the company.
 * Only company owners can invite. Company must be approved.
 */
export async function inviteRecruiter(
  companyId: string,
  inviterUserId: string,
  email: string,
): Promise<{ invitationId: string; token: string; expiresAt: Date }> {
  const company = await CompanyModel.findById(new Types.ObjectId(companyId)).exec();
  if (!company) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Company not found.', HttpStatus.NOT_FOUND);
  }
  if (company.verificationStatus !== 'approved') {
    throw new AppError(
      ErrorCode.FORBIDDEN,
      'Company must be approved before inviting recruiters.',
      HttpStatus.FORBIDDEN,
    );
  }
  if (company.status === 'suspended') {
    throw new AppError(ErrorCode.FORBIDDEN, 'Company is suspended.', HttpStatus.FORBIDDEN);
  }

  const normalizedEmail = normalizeEmail(email);

  // Check if already a member
  const user = await UserModel.findOne({ normalizedEmail }).lean().exec();
  if (user) {
    const existing = await CompanyMembershipModel.findOne({
      userId: user._id,
      companyId: company._id,
      status: 'active',
    }).exec();
    if (existing) {
      throw new AppError(
        ErrorCode.VALIDATION_ERROR,
        'This person is already a member of your company.',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  // Check for pending invitation
  const existingPending = await CompanyInvitationModel.findOne({
    companyId: company._id,
    emailNormalized: normalizedEmail,
    acceptedAt: null,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  }).exec();
  if (existingPending) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'A pending invitation already exists for this email.',
      HttpStatus.BAD_REQUEST,
    );
  }

  const rawToken = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);

  const invitation = await CompanyInvitationModel.create({
    companyId: company._id,
    emailNormalized: normalizedEmail,
    role: 'recruiter',
    tokenHash,
    expiresAt,
    acceptedAt: null,
    revokedAt: null,
    invitedBy: new Types.ObjectId(inviterUserId),
  });

  // In production this would go via email — for Phase 05, log to console
  console.log(`[INVITATION] ${email} → ${company.name}: token=${rawToken}`);

  return {
    invitationId: String(invitation._id),
    token: rawToken,
    expiresAt,
  };
}

/**
 * Accept a recruiter invitation.
 * Creates the user if they don't exist, links membership, marks invitation accepted.
 */
export async function acceptInvitation(
  rawToken: string,
  password: string,
  displayName: string,
): Promise<{ userId: string; companyId: string; membershipId: string }> {
  const tokenHash = hashToken(rawToken);

  const invitation = await CompanyInvitationModel.findOne({
    tokenHash,
    acceptedAt: null,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  }).exec();
  if (!invitation) {
    throw new AppError(
      ErrorCode.RESOURCE_NOT_FOUND,
      'Invitation is invalid or has expired.',
      HttpStatus.BAD_REQUEST,
    );
  }

  const company = await CompanyModel.findById(invitation.companyId).exec();
  if (!company) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Company not found.', HttpStatus.NOT_FOUND);
  }
  if (company.status === 'suspended') {
    throw new AppError(ErrorCode.FORBIDDEN, 'Company is suspended.', HttpStatus.FORBIDDEN);
  }

  // Find or create user
  let user = await UserModel.findOne({ normalizedEmail: invitation.emailNormalized }).exec();
  if (!user) {
    const passwordHash = await hashPassword(password);
    user = await UserModel.create({
      email: invitation.emailNormalized,
      normalizedEmail: invitation.emailNormalized,
      passwordHash,
      displayName,
      emailVerifiedAt: new Date(), // Implicit verification via invitation ownership
      accountStatus: 'active',
      lastLoginAt: null,
    });
  } else {
    // Existing user — just grant membership
    user.displayName = user.displayName || displayName;
    await user.save();
  }

  // Create membership (idempotent — check for existing)
  const existingMembership = await CompanyMembershipModel.findOne({
    userId: user._id,
    companyId: company._id,
    role: 'recruiter',
  }).exec();

  let membershipId: string;
  if (existingMembership) {
    if (existingMembership.status === 'revoked') {
      throw new AppError(
        ErrorCode.FORBIDDEN,
        'You have been removed from this company.',
        HttpStatus.FORBIDDEN,
      );
    }
    membershipId = String(existingMembership._id);
  } else {
    const membership = await CompanyMembershipModel.create({
      userId: user._id,
      companyId: company._id,
      role: 'recruiter',
      status: 'active',
      invitedBy: invitation.invitedBy,
      acceptedAt: new Date(),
    });
    membershipId = String(membership._id);
  }

  const { MembershipModel } = await import('../memberships/membership.model.js');
  const existingGeneralMembership = await MembershipModel.findOne({
    userId: user._id,
    companyId: company._id,
    role: 'recruiter',
  }).exec();
  if (!existingGeneralMembership) {
    await MembershipModel.create({
      userId: user._id,
      scope: 'company',
      institutionId: null,
      companyId: company._id,
      role: 'recruiter',
      status: 'active',
    });
  }

  invitation.acceptedAt = new Date();
  await invitation.save();

  return {
    userId: String(user._id),
    companyId: String(company._id),
    membershipId,
  };
}

/**
 * List pending invitations for a company.
 */
export async function listCompanyInvitations(companyId: string) {
  return CompanyInvitationModel.find({
    companyId: new Types.ObjectId(companyId),
    acceptedAt: null,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  })
    .select('-tokenHash')
    .sort({ createdAt: -1 })
    .lean()
    .exec();
}

/**
 * List active members of a company.
 */
export async function listCompanyMembers(companyId: string) {
  const members = await CompanyMembershipModel.find({
    companyId: new Types.ObjectId(companyId),
    status: 'active',
  })
    .populate('userId', 'email displayName')
    .lean()
    .exec();

  return members.map((m) => ({
    membershipId: String(m._id),
    role: m.role,
    status: m.status,
    user: {
      id: String((m.userId as unknown as { _id: unknown })._id),
      email: (m.userId as unknown as { email: string }).email,
      displayName: (m.userId as unknown as { displayName: string }).displayName,
    },
    acceptedAt: m.acceptedAt,
  }));
}

/**
 * Revoke a member's access (owner removes a recruiter).
 */
export async function revokeCompanyMember(
  companyId: string,
  membershipId: string,
  actingUserId: string,
): Promise<void> {
  const membership = await CompanyMembershipModel.findOne({
    _id: new Types.ObjectId(membershipId),
    companyId: new Types.ObjectId(companyId),
    status: 'active',
  }).exec();
  if (!membership) {
    throw new AppError(
      ErrorCode.RESOURCE_NOT_FOUND,
      'Member not found.',
      HttpStatus.NOT_FOUND,
    );
  }

  // Prevent owner from removing themselves
  if (membership.role === 'company_owner' && String(membership.userId) === actingUserId) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'You cannot remove yourself from the company.',
      HttpStatus.BAD_REQUEST,
    );
  }

  membership.status = 'revoked';
  await membership.save();

  // Also revoke the general Membership
  const { MembershipModel } = await import('../memberships/membership.model.js');
  await MembershipModel.updateOne(
    {
      userId: membership.userId,
      companyId: membership.companyId,
      role: membership.role,
    },
    { $set: { status: 'revoked' } },
  ).exec();
}