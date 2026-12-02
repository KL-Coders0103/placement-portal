import { Router } from 'express';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import {
  registerSchema,
  loginSchema,
  verifyEmailSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from '../modules/auth/auth.schemas.js';
import {
  registerUser,
  loginUser,
  refreshSession,
  logoutSession,
  logoutAllSessions,
  listSessions,
  revokeSession,
  requestEmailVerification,
  verifyEmail,
  requestPasswordReset,
  resetPassword,
  getMe,
  type AuthEnv,
  type AuthResult,
} from '../modules/auth/auth.service.js';
import { validateBody } from '../middleware/validate.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireCsrf } from '../middleware/requireCsrf.js';
import { requireSameOrigin } from '../middleware/requireSameOrigin.js';
import { setRefreshCookie, clearRefreshCookie, readRefreshCookie } from '../lib/cookies.js';
import { setCsrfCookie, clearCsrfCookie } from '../lib/csrf-cookie.js';
import { getEnv } from '../env.js';

const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function authEnv(): AuthEnv {
  const env = getEnv();
  return {
    accessTokenSecret: env.ACCESS_TOKEN_SECRET,
    accessTokenTtl: env.ACCESS_TOKEN_TTL,
    refreshTokenTtlMs: REFRESH_TTL_MS,
    isProd: env.NODE_ENV === 'production',
    webOrigin: env.WEB_ORIGIN,
  };
}

function respondWithSession(
  res: import('express').Response,
  result: AuthResult,
  requestId: string,
  status: number,
  env: AuthEnv,
): void {
  setRefreshCookie(res, result.refreshToken, result.refreshTokenExpiresAt, env.isProd);
  setCsrfCookie(res, result.csrfToken, result.refreshTokenExpiresAt, env.isProd);
  res.status(status).json({
    success: true,
    data: {
      user: result.user,
      accessToken: result.accessToken,
      accessTokenExpiresAt: result.accessTokenExpiresAt.toISOString(),
      csrfToken: result.csrfToken,
      sessionId: result.sessionId,
    },
    meta: { requestId },
  });
}

export function authRouter(): Router {
  const router = Router();

  router.post('/register', validateBody(registerSchema), async (req, res, next) => {
    try {
      const env = authEnv();
      const result = await registerUser(req.body, env);
      respondWithSession(res, result, req.requestId ?? 'unknown', HttpStatus.CREATED, env);
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', validateBody(loginSchema), async (req, res, next) => {
    try {
      const env = authEnv();
      const result = await loginUser(req.body, env);
      respondWithSession(res, result, req.requestId ?? 'unknown', HttpStatus.OK, env);
    } catch (err) {
      next(err);
    }
  });

  router.post('/refresh', requireSameOrigin, requireCsrf, async (req, res, next) => {
    try {
      const env = authEnv();
      const token = readRefreshCookie(req.cookies as Record<string, string | undefined>);
      if (!token) throw new AppError(ErrorCode.AUTH_REQUIRED, 'No session.', HttpStatus.UNAUTHORIZED);
      const result = await refreshSession(token, env);
      respondWithSession(res, result, req.requestId ?? 'unknown', HttpStatus.OK, env);
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', requireSameOrigin, requireCsrf, async (req, res, next) => {
    try {
      const env = authEnv();
      const token = readRefreshCookie(req.cookies as Record<string, string | undefined>);
      if (token) {
        try {
          const { SessionModel } = await import('../modules/auth/session.model.js');
          const { hashRefreshToken } = await import('../lib/refresh-token.js');
          const session = await SessionModel.findOne({ refreshTokenHash: hashRefreshToken(token) }).lean();
          if (session) await logoutSession(String(session._id), env);
        } catch {
          // ignore
        }
      }
      clearRefreshCookie(res, env.isProd);
      clearCsrfCookie(res, env.isProd);
      res.status(HttpStatus.NO_CONTENT).send();
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout-all', requireAuth, async (req, res, next) => {
    try {
      const env = authEnv();
      const userId = req.auth?.sub;
      if (!userId) throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      await logoutAllSessions(userId, env);
      clearRefreshCookie(res, env.isProd);
      clearCsrfCookie(res, env.isProd);
      res.status(HttpStatus.NO_CONTENT).send();
    } catch (err) {
      next(err);
    }
  });

  router.get('/sessions', requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId) throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      const sessions = await listSessions(userId);
      res.status(HttpStatus.OK).json({
        success: true,
        data: sessions,
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/sessions/:sessionId', requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId) throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      const sessionId = req.params.sessionId;
      if (typeof sessionId !== 'string' || sessionId.length === 0) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid session id.', HttpStatus.BAD_REQUEST);
      }
      await revokeSession(userId, sessionId);
      res.status(HttpStatus.NO_CONTENT).send();
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId) throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      const user = await getMe(userId);

      // Also resolve active memberships so the client can render the workspace picker.
      const { MembershipModel } = await import('../modules/memberships/membership.model.js');
      const { Types } = await import('mongoose');
      const memberships = await MembershipModel.find({
        userId: new Types.ObjectId(userId),
        status: 'active',
      })
        .populate('institutionId', 'name slug')
        .populate('companyId', 'name')
        .lean()
        .exec();

      const membershipsData = memberships.map((m) => ({
        id: String(m._id),
        scope: m.scope,
        role: m.role,
        institution: m.institutionId
          ? {
              id: String((m.institutionId as unknown as { _id: unknown })._id),
              name: (m.institutionId as unknown as { name: string }).name,
            }
          : null,
        company: m.companyId
          ? {
              id: String((m.companyId as unknown as { _id: unknown })._id),
              name: (m.companyId as unknown as { name: string }).name,
            }
          : null,
      }));

      res.status(HttpStatus.OK).json({
        success: true,
        data: { user, memberships: membershipsData },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/verify-email', validateBody(verifyEmailSchema), async (req, res, next) => {
    try {
      await verifyEmail(req.body.token);
      res.status(HttpStatus.OK).json({
        success: true,
        data: { verified: true },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/resend-verification', requireAuth, async (req, res, next) => {
    try {
      const env = authEnv();
      const userId = req.auth?.sub;
      if (!userId) throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      await requestEmailVerification(userId, env);
      res.status(HttpStatus.OK).json({
        success: true,
        data: { sent: true },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/forgot-password', validateBody(forgotPasswordSchema), async (req, res, next) => {
    try {
      const env = authEnv();
      await requestPasswordReset(req.body.email, env);
      // Always return generic success
      res.status(HttpStatus.OK).json({
        success: true,
        data: { accepted: true },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/reset-password', validateBody(resetPasswordSchema), async (req, res, next) => {
    try {
      const env = authEnv();
      await resetPassword(req.body.token, req.body.password, env);
      clearRefreshCookie(res, env.isProd);
      clearCsrfCookie(res, env.isProd);
      res.status(HttpStatus.OK).json({
        success: true,
        data: { reset: true },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}