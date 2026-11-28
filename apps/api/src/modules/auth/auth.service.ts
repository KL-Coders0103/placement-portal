import { randomUUID, createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { UserModel, normalizeEmail, type UserDocument } from '../users/user.model.js';
import { SessionModel} from './session.model.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { signAccessToken } from '../../lib/jwt.js';
import { generateRefreshToken, hashRefreshToken } from '../../lib/refresh-token.js';
import { generateCsrfToken } from '../../lib/csrf-token.js';
import type { RegisterInput, LoginInput } from './auth.schemas.js';

export interface AuthEnv {
  accessTokenSecret: string;
  accessTokenTtl: string;
  refreshTokenTtlMs: number;
  isProd: boolean;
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

/**
 * Rotate the refresh token.
 *
 * - Look up the session by the OLD token hash.
 * - If session is missing, revoked or expired → 401.
 * - If session has already been replaced (`replacedBySessionId` set) → this
 *   is a REUSE. Revoke the entire token family and return 401.
 * - Otherwise: mark old session replaced, create new session in same family,
 *   issue new access + refresh + CSRF.
 */
export async function refreshSession(
  oldRefreshToken: string,
  env: AuthEnv,
): Promise<AuthResult & { oldSessionId: string; newSessionId: string }> {
  const oldHash = hashRefreshToken(oldRefreshToken);
  const session = await SessionModel.findOne({ refreshTokenHash: oldHash }).exec();

  if (!session) {
    throw new AppError(ErrorCode.AUTH_REQUIRED, 'Invalid session.', HttpStatus.UNAUTHORIZED);
  }
  if (session.revokedAt) {
    // Reuse of a revoked token — revoke the whole family
    await revokeFamily(session.tokenFamilyId, 'reuse_detected');
    throw new AppError(ErrorCode.AUTH_REQUIRED, 'Session expired.', HttpStatus.UNAUTHORIZED);
  }
  if (session.replacedBySessionId) {
    // Token was already rotated once — reuse detected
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
  const newRefreshHash = hashRefreshToken(newRefresh);
  const newCsrf = generateCsrfToken();
  const newExpiry = new Date(now.getTime() + env.refreshTokenTtlMs);

  const newSession = await SessionModel.create({
    userId: user._id,
    tokenFamilyId: session.tokenFamilyId,
    refreshTokenHash: newRefreshHash,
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
    oldSessionId: String(session._id),
    newSessionId: String(newSession._id),
  };
}

export async function logoutSession(sessionId: string, env: AuthEnv): Promise<void> {
  void env;
  await SessionModel.updateOne(
    { _id: sessionId },
    { $set: { revokedAt: new Date(), revokedReason: 'logout' } },
  ).exec();
}

export async function logoutAllSessions(userId: string, env: AuthEnv): Promise<void> {
  void env;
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

// Unused helper kept for tests
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}