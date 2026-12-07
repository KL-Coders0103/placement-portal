import { pino } from 'pino';
import { getEnv } from './env.js';
import { startScanWorker } from './processors/scan-resume.js';
import { startEmailWorker } from './processors/send-email.js';
import { startExportWorker } from './processors/generate-export.js';

const env = getEnv();

const logger = pino({
  name: 'worker',
  level: env.LOG_LEVEL,
});

const scanWorker = startScanWorker();
const emailWorker = startEmailWorker();
const exportWorker = startExportWorker();
logger.info(
  { concurrency: env.WORKER_CONCURRENCY, env: env.NODE_ENV },
  'worker listening (scan + email + export)',
);

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down worker');
  try {
    await Promise.all([scanWorker.close(), emailWorker.close(), exportWorker.close()]);
    logger.info('worker closed');
    process.exit(0);
  } catch (err) {
    logger.error({ err }, 'error during shutdown');
    process.exit(1);
  }
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));