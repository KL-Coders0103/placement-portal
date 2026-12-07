import { authenticator } from 'otplib';
import QRCode from 'qrcode';

/**
 * Generate a TOTP secret + QR code data URL for enrollment.
 * The secret is returned in base32 — the client displays the QR code,
 * user scans with Google Authenticator / Authy / 1Password, then submits
 * a 6-digit code to confirm enrollment.
 */
export async function generateMfaEnrollment(email: string): Promise<{
  secret: string;
  qrCodeDataUrl: string;
}> {
  const secret = authenticator.generateSecret();
  const otpauth = authenticator.keyuri(email, 'Placement Portal', secret);
  const qrCodeDataUrl = await QRCode.toDataURL(otpauth);
  return { secret, qrCodeDataUrl };
}

/**
 * Verify a 6-digit TOTP token against a stored secret.
 * Window 1 allows ±30 seconds of clock drift.
 */
export function verifyMfaToken(secret: string, token: string): boolean {
  return authenticator.verify({ token, secret });
}