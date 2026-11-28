import type { Request, Response, NextFunction } from 'express';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { getEnv } from '../env.js';

/**
 * Defence-in-depth on cookie-auth mutations.
 *
 * Rule:
 *   - If the browser sent an Origin header, it MUST match WEB_ORIGIN.
 *     Browsers always send Origin on cross-origin requests (and on
 *     same-origin POST/PUT/DELETE in modern browsers).
 *   - If no Origin header is present, this is either a non-browser client
 *     (curl, PowerShell, mobile) or a legacy same-origin request. We allow
 *     it here because the CSRF double-submit check (requireCsrf) is the
 *     actual protection: cross-origin JS cannot read `document.cookie` for
 *     another origin, so it cannot forge the matching header.
 */
export function requireSameOrigin(req: Request, _res: Response, next: NextFunction): void {
  const origin = req.header('origin');

  if (!origin) {
    next();
    return;
  }

  const env = getEnv();
  if (!origin.startsWith(env.WEB_ORIGIN)) {
    next(new AppError(ErrorCode.FORBIDDEN, 'Origin not allowed.', HttpStatus.FORBIDDEN));
    return;
  }

  next();
}