import { randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Double-submit CSRF token.
 *
 * - On login/refresh, the API sets a `csrf_token` cookie (NOT HttpOnly —
 *   the browser JS needs to read it to send it back as a header).
 * - On every cookie-auth mutation, the client reads that cookie and sends
 *   the same value in the `X-CSRF-Token` header.
 * - The server compares header vs cookie. If they match, the request is
 *   same-origin and CSRF-safe.
 */
export const CSRF_COOKIE_NAME = 'csrf_token';
export const CSRF_HEADER_NAME = 'x-csrf-token';

export function generateCsrfToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Constant-time comparison to avoid timing attacks.
 */
export function csrfTokensMatch(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}