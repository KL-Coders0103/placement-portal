import type { Response } from 'express';
import { CSRF_COOKIE_NAME } from './csrf-token.js';

/**
 * CSRF cookie is readable by JS (NOT HttpOnly) — this is the whole
 * double-submit pattern: the client must read this cookie and echo it
 * back as the X-CSRF-Token header. That's what proves same-origin.
 */
export function setCsrfCookie(res: Response, token: string, expiresAt: Date, isProd: boolean): void {
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

export function clearCsrfCookie(res: Response, isProd: boolean): void {
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
  });
}