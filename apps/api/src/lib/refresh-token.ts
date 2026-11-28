import { randomBytes, createHash } from 'node:crypto';

/**
 * Refresh tokens are random 32-byte values, base64url-encoded.
 * They are stored HASHED (SHA-256) in the DB — never in plaintext.
 *
 * SHA-256 is acceptable here (unlike for passwords) because the token
 * itself is high-entropy (256 bits), so brute-force is infeasible.
 */
export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}