import type { Request, Response, NextFunction } from 'express';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME, csrfTokensMatch } from '../lib/csrf-token.js';

/**
 * Enforces double-submit CSRF for cookie-authenticated mutations.
 *
 * Apply to endpoints that rely on the refresh cookie, i.e.:
 *   POST /auth/refresh
 *   POST /auth/logout
 *   POST /auth/logout-all
 *   DELETE /auth/sessions/:id
 *
 * Endpoints authenticated by Bearer access token (Authorization header)
 * do NOT need CSRF — the browser never attaches that header automatically.
 */
export function requireCsrf(req: Request, _res: Response, next: NextFunction): void {
  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME] as string | undefined;
  const headerToken = req.header(CSRF_HEADER_NAME);

  if (!csrfTokensMatch(cookieToken, headerToken)) {
    next(
      new AppError(
        ErrorCode.FORBIDDEN,
        'CSRF token missing or invalid.',
        HttpStatus.FORBIDDEN,
      ),
    );
    return;
  }
  next();
}