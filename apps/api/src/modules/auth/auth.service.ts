import { randomUUID, createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { UserModel, normalizeEmail, type UserDocument } from '../users/user.model.js';
import { SessionModel } from './session.model.js';
import { VerificationTokenModel } from './verification-token.model.js';
import { ResetTokenModel } from './reset-token.model.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { signAccessToken } from '../../lib/jwt.js';
import { generateRefreshToken, hashRefreshToken } from '../../lib/refresh-token.js';
import { generateCsrfToken } from '../../lib/csrf-token.js';
import { sendEmail, buildVerificationEmail, buildResetEmail } from '../../lib/email.js';
import type { RegisterInput, LoginInput } from './auth.schemas.js';

export interface AuthEnv {
  accessTokenSecret: string;
  accessTokenTtl: string;
  refreshTokenTtlMs: number;
  isProd: boolean;
  webOrigin: string;
}

export interface AuthResult {
  user: PublicUser;
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  csrfToken: string;
  sessionId: string;
}

export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  accountStatus: string;
  emailVerified: boolean;
}

const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 30 * 60 * 1000;

export async function registerUser(input: RegisterInput, env: AuthEnv): Promise<AuthResult> {
  const normalizedEmail = normalizeEmail(input.email);
  const existing = await UserModel.findOne({ normalizedEmail }).lean();
  if (existing) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      'Could not create account with these details.',
      HttpStatus.BAD_REQUEST,
    );
  }

  const passwordHash = await hashPassword(input.password);
  const user = await UserModel.create({
    email: input.email,
    normalizedEmail,
    passwordHash,
    displayName: input.displayName,
    emailVerifiedAt: null,
    accountStatus: 'active',
    lastLoginAt: new Date(),
  });

  // Fire-and-forget: send verification email. Do not fail registration if email fails.
  void requestEmailVerification(String(user._id), env).catch(() => undefined);

  return issueSessionForUser(user, env);
}

export async function loginUser(input: LoginInput, env: AuthEnv): Promise<AuthResult> {
  const normalizedEmail = normalizeEmail(input.email);
  const user = await UserModel.findOne({ normalizedEmail }).select('+passwordHash').exec();

  const ok = user ? await verifyPassword(user.passwordHash, input.password) : false;
  if (!user || !ok) {
    throw new AppError(ErrorCode.AUTH_REQUIRED, 'Invalid email or password.', HttpStatus.UNAUTHORIZED);
  }
  if (user.accountStatus !== 'active') {
    throw new AppError(ErrorCode.ACCOUNT_SUSPENDED, 'Account is suspended.', HttpStatus.FORBIDDEN);
  }

  user.lastLoginAt = new Date();
  await user.save();
  return issueSessionForUser(user, env);
}

export async function refreshSession(oldRefreshToken: string, env: AuthEnv): Promise<AuthResult> {
  const oldHash = hashRefreshToken(oldRefreshToken);
  const session = await SessionModel.findOne({ refreshTokenHash: oldHash }).exec();

  if (!session) throw new AppError(ErrorCode.AUTH_REQUIRED, 'Invalid session.', HttpStatus.UNAUTHORIZED);
  if (session.revokedAt) {
    await revokeFamily(session.tokenFamilyId, 'reuse_detected');
    throw new AppError(ErrorCode.AUTH_REQUIRED, 'Session expired.', HttpStatus.UNAUTHORIZED);
  }
  if (session.replacedBySessionId) {
    await revokeFamily(session.tokenFamilyId, 'reuse_detected');
    throw new AppError(ErrorCode.AUTH_REQUIRED, 'Session expired.', HttpStatus.UNAUTHORIZED);
  }
  if (session.expiresAt < new Date()) {
    await SessionModel.updateOne(
      { _id: session._id },
      { $set: { revokedAt: new Date(), revokedReason: 'expired' } },
    ).exec();
    throw new AppError(ErrorCode.AUTH_REQUIRED, 'Session expired.', HttpStatus.UNAUTHORIZED);
  }

  const user = await UserModel.findById(session.userId).lean();
  if (!user || user.accountStatus !== 'active') {
    await revokeFamily(session.tokenFamilyId, 'admin');
    throw new AppError(ErrorCode.AUTH_REQUIRED, 'Session is no longer valid.', HttpStatus.UNAUTHORIZED);
  }

  const now = new Date();
  const access = signAccessToken(String(user._id), env.accessTokenSecret, env.accessTokenTtl);
  const newRefresh = generateRefreshToken();
  const newCsrf = generateCsrfToken();
  const newExpiry = new Date(now.getTime() + env.refreshTokenTtlMs);

  const newSession = await SessionModel.create({
    userId: user._id,
    tokenFamilyId: session.tokenFamilyId,
    refreshTokenHash: hashRefreshToken(newRefresh),
    deviceLabel: session.deviceLabel,
    userAgentHash: session.userAgentHash,
    ipHash: session.ipHash,
    expiresAt: newExpiry,
    revokedAt: null,
    revokedReason: null,
    replacedBySessionId: null,
  });

  await SessionModel.updateOne(
    { _id: session._id },
    { $set: { replacedBySessionId: newSession._id } },
  ).exec();

  return {
    user: sanitize(user),
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt,
    refreshToken: newRefresh,
    refreshTokenExpiresAt: newExpiry,
    csrfToken: newCsrf,
    sessionId: String(newSession._id),
  };
}

export async function logoutSession(sessionId: string, _env: AuthEnv): Promise<void> {
  await SessionModel.updateOne(
    { _id: sessionId },
    { $set: { revokedAt: new Date(), revokedReason: 'logout' } },
  ).exec();
}

export async function logoutAllSessions(userId: string, _env: AuthEnv): Promise<void> {
  await SessionModel.updateMany(
    { userId: new Types.ObjectId(userId), revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: 'logout_all' } },
  ).exec();
}

export async function listSessions(userId: string): Promise<
  Array<{ id: string; deviceLabel: string | null; createdAt: Date; expiresAt: Date; revokedAt: Date | null }>
> {
  const docs = await SessionModel.find({ userId: new Types.ObjectId(userId), revokedAt: null })
    .sort({ createdAt: -1 })
    .lean()
    .exec();
  return docs.map((d) => ({
    id: String(d._id),
    deviceLabel: d.deviceLabel,
    createdAt: d.createdAt,
    expiresAt: d.expiresAt,
    revokedAt: d.revokedAt,
  }));
}

export async function revokeSession(userId: string, sessionId: string): Promise<void> {
  const session = await SessionModel.findOne({
    _id: new Types.ObjectId(sessionId),
    userId: new Types.ObjectId(userId),
    revokedAt: null,
  }).exec();
  if (!session) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Session not found.', HttpStatus.NOT_FOUND);
  }
  await SessionModel.updateOne(
    { _id: session._id },
    { $set: { revokedAt: new Date(), revokedReason: 'admin' } },
  ).exec();
}

// ── Email verification ─────────────────────────────────────

export async function requestEmailVerification(userId: string, env: AuthEnv): Promise<void> {
  const user = await UserModel.findById(userId).lean();
  if (!user) return;
  if (user.emailVerifiedAt) return; // already verified — do nothing

  // Single active token per user: mark any existing unconsumed tokens as consumed.
  await VerificationTokenModel.updateMany(
    { userId: user._id, consumedAt: null },
    { $set: { consumedAt: new Date() } },
  ).exec();

  const rawToken = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
  const tokenHash = createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);

  await VerificationTokenModel.create({
    userId: user._id,
    tokenHash,
    expiresAt,
    consumedAt: null,
  });

  const link = `${env.webOrigin}/auth/verify-email?token=${rawToken}`;
  await sendEmail(buildVerificationEmail(user.email, link));
}

export async function verifyEmail(rawToken: string): Promise<void> {
  const tokenHash = createHash('sha256').update(rawToken).digest('hex');
  const record = await VerificationTokenModel.findOne({ tokenHash, consumedAt: null }).exec();
  if (!record) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Invalid or expired verification link.', HttpStatus.BAD_REQUEST);
  }
  if (record.expiresAt < new Date()) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Invalid or expired verification link.', HttpStatus.BAD_REQUEST);
  }

  await UserModel.updateOne(
    { _id: record.userId },
    { $set: { emailVerifiedAt: new Date() } },
  ).exec();
  await VerificationTokenModel.updateOne(
    { _id: record._id },
    { $set: { consumedAt: new Date() } },
  ).exec();
}

// ── Password reset ─────────────────────────────────────────

export async function requestPasswordReset(email: string, env: AuthEnv): Promise<void> {
  const normalizedEmail = normalizeEmail(email);
  const user = await UserModel.findOne({ normalizedEmail }).lean();

  // Always return success to avoid account enumeration.
  if (!user) return;

  // Single active reset token per user.
  await ResetTokenModel.updateMany(
    { userId: user._id, consumedAt: null },
    { $set: { consumedAt: new Date() } },
  ).exec();

  const rawToken = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
  const tokenHash = createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + RESET_TTL_MS);

  await ResetTokenModel.create({
    userId: user._id,
    tokenHash,
    expiresAt,
    consumedAt: null,
  });

  const link = `${env.webOrigin}/auth/reset-password?token=${rawToken}`;
  await sendEmail(buildResetEmail(user.email, link));
}

export async function resetPassword(rawToken: string, newPassword: string, env: AuthEnv): Promise<void> {
  const tokenHash = createHash('sha256').update(rawToken).digest('hex');
  const record = await ResetTokenModel.findOne({ tokenHash, consumedAt: null }).exec();
  if (!record) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Invalid or expired reset link.', HttpStatus.BAD_REQUEST);
  }
  if (record.expiresAt < new Date()) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Invalid or expired reset link.', HttpStatus.BAD_REQUEST);
  }

  const passwordHash = await hashPassword(newPassword);
  await UserModel.updateOne({ _id: record.userId }, { $set: { passwordHash } }).exec();
  await ResetTokenModel.updateOne(
    { _id: record._id },
    { $set: { consumedAt: new Date() } },
  ).exec();

  // CRITICAL: revoke all sessions after password reset
  await logoutAllSessions(String(record.userId), env);
}

// ── Auth helper ────────────────────────────────────────────

export async function getMe(userId: string): Promise<PublicUser> {
  const user = await UserModel.findById(userId).lean();
  if (!user) {
    throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
  }
  return sanitize(user);
}

async function revokeFamily(tokenFamilyId: string, reason: 'reuse_detected' | 'admin'): Promise<void> {
  await SessionModel.updateMany(
    { tokenFamilyId, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: reason } },
  ).exec();
}

async function issueSessionForUser(user: UserDocument, env: AuthEnv): Promise<AuthResult> {
  const now = new Date();
  const access = signAccessToken(String(user._id), env.accessTokenSecret, env.accessTokenTtl);
  const refresh = generateRefreshToken();
  const csrf = generateCsrfToken();
  const expiresAt = new Date(now.getTime() + env.refreshTokenTtlMs);

  const session = await SessionModel.create({
    userId: user._id,
    tokenFamilyId: randomUUID(),
    refreshTokenHash: hashRefreshToken(refresh),
    deviceLabel: null,
    userAgentHash: null,
    ipHash: null,
    expiresAt,
    revokedAt: null,
    revokedReason: null,
    replacedBySessionId: null,
  });

  return {
    user: sanitize(user),
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt,
    refreshToken: refresh,
    refreshTokenExpiresAt: expiresAt,
    csrfToken: csrf,
    sessionId: String(session._id),
  };
}

function sanitize(user: {
  _id: unknown;
  email: string;
  displayName: string;
  accountStatus: string;
  emailVerifiedAt: Date | null;
}): PublicUser {
  return {
    id: String(user._id),
    email: user.email,
    displayName: user.displayName,
    accountStatus: user.accountStatus,
    emailVerified: user.emailVerifiedAt !== null,
  };
}