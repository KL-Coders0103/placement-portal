import { pino } from 'pino';

const logger = pino({ name: 'api:email' });

/**
 * Email adapter.
 *
 * Phase 02C uses a CONSOLE adapter — it logs the email body to the API log.
 * This is safe for local dev but must be replaced before production.
 *
 * The real provider (Resend / SES / Postmark / etc.) is decided in
 * OPEN-012 (Phase 11). Until then, do not import provider SDKs anywhere.
 *
 * Never log raw tokens in production. For local dev this is acceptable.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  const provider = process.env.EMAIL_PROVIDER ?? 'console';

  if (provider === 'console') {
    logger.info(
      {
        to: message.to,
        subject: message.subject,
        text: message.text,
      },
      '📧 [console email] — replace with real provider before production',
    );
    return;
  }

  // Future: switch on provider, call Resend/SES/Postmark adapter.
  throw new Error(`Unsupported EMAIL_PROVIDER: ${provider}`);
}

export function buildVerificationEmail(to: string, link: string): EmailMessage {
  return {
    to,
    subject: 'Verify your Placement Portal email',
    text:
      `Welcome to Placement Portal.\n\n` +
      `Please verify your email address by opening this link:\n\n${link}\n\n` +
      `This link expires in 24 hours and can only be used once.\n\n` +
      `If you did not create an account, you can ignore this message.`,
  };
}

export function buildResetEmail(to: string, link: string): EmailMessage {
  return {
    to,
    subject: 'Reset your Placement Portal password',
    text:
      `Someone requested a password reset for your Placement Portal account.\n\n` +
      `If that was you, open this link to choose a new password:\n\n${link}\n\n` +
      `This link expires in 30 minutes and can only be used once.\n\n` +
      `If you did not request a reset, you can safely ignore this email.`,
  };
}