import { Resend } from 'resend';
import { pino } from 'pino';

const logger = pino({ name: 'api:email' });

let _resend: Resend | null = null;

export function initEmail(apiKey: string | null): void {
  if (apiKey) {
    _resend = new Resend(apiKey);
    logger.info('Resend email provider initialized');
  } else {
    _resend = null;
    logger.warn('No RESEND_API_KEY — falling back to console adapter');
  }
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  if (!_resend) {
    logger.info(
      { to: message.to, subject: message.subject, text: message.text },
      '[console email] configure RESEND_API_KEY to send real emails',
    );
    return;
  }

  const from = process.env.EMAIL_FROM ?? 'noreply@placement-portal.local';
  const { error } = await _resend.emails.send({
    from,
    to: [message.to],
    subject: message.subject,
    text: message.text,
  });

  if (error) {
    throw new Error(`Resend error: ${error.message}`);
  }
  logger.info({ to: message.to, subject: message.subject }, 'email sent via Resend');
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