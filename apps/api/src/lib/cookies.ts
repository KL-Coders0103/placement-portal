import type { Response } from 'express';

/**
 * Cookie options for the refresh token.
 *
 * HttpOnly — JS cannot read it (XSS mitigation).
 * Secure — HTTPS only (except in dev, where localhost is allowed without TLS).
 * SameSite=Lax — sent on top-level navigation, blocks most CSRF.
 * Path=/api/v1/auth — refresh cookie is only sent to auth endpoints.
 */
const REFRESH_COOKIE = 'refresh_token';
const REFRESH_COOKIE_PATH = '/api/v1/auth';

function baseRefreshOptions(isProd: boolean): {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax';
  path: string;
} {
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: REFRESH_COOKIE_PATH,
  };
}

export function setRefreshCookie(
  res: Response,
  token: string,
  expiresAt: Date,
  isProd: boolean,
): void {
  res.cookie(REFRESH_COOKIE, token, {
    ...baseRefreshOptions(isProd),
    expires: expiresAt,
  });
}

export function clearRefreshCookie(res: Response, isProd: boolean): void {
  res.clearCookie(REFRESH_COOKIE, baseRefreshOptions(isProd));
}

export function readRefreshCookie(cookies: Record<string, string | undefined>): string | null {
  return cookies[REFRESH_COOKIE] ?? null;
}