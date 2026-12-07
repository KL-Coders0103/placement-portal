import { scanBuffer, Verdict } from 'pompelmi';
import { fileTypeFromBuffer } from 'file-type';
import { pino } from 'pino';

const logger = pino({ name: 'api:scanner' });

const ALLOWED_MIME = new Set(['application/pdf']);
const MAX_BYTES = 5 * 1024 * 1024;

export type ScanResult = 'clean' | 'rejected';

export async function scanFile(buffer: Buffer): Promise<ScanResult> {
  if (buffer.length === 0) return 'rejected';
  if (buffer.length > MAX_BYTES) return 'rejected';

  const detected = await fileTypeFromBuffer(buffer);
  if (!detected || !ALLOWED_MIME.has(detected.mime)) return 'rejected';

  try {
    const verdict = await scanBuffer(buffer, {
      host: process.env.CLAMAV_HOST ?? 'localhost',
      port: Number(process.env.CLAMAV_PORT ?? 3310),
      timeout: 30000,
    });

    if (verdict === Verdict.Clean) return 'clean';
    if (verdict === Verdict.Malicious) {
      logger.warn('ClamAV detected malware in upload');
      return 'rejected';
    }
    // ScanError — treat as untrusted
    logger.warn('ClamAV scan error — treating file as rejected');
    return 'rejected';
  } catch (err) {
    logger.error({ err }, 'ClamAV unreachable — rejecting upload');
    return 'rejected';
  }
}