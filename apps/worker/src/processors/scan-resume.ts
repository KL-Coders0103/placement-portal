import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import { getEnv } from '../env.js';
import { initStorage } from '../lib/storage.js';
import { scanResumeById } from '../lib/scan.js';

const env = getEnv();
const logger = pino({ name: 'worker:scan', level: env.LOG_LEVEL });

/**
 * Processor for the 'resume-scan' queue.
 *
 * NOTE: For simplicity, Phase 04 reuses the API's scanner + storage code
 * by copying the essential logic into the worker. Phase 14 will refactor
 * to a shared package. For now, the worker needs its own connections.
 */
export function startScanWorker(): Worker {
  const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  connection.on('error', (err: unknown) => {
    logger.error({ err }, 'redis error');
  });

  initStorage({
    endpoint: env.OBJECT_STORAGE_ENDPOINT,
    bucket: env.OBJECT_STORAGE_BUCKET,
    region: env.OBJECT_STORAGE_REGION,
    forcePathStyle: env.OBJECT_STORAGE_FORCE_PATH_STYLE,
    accessKey: env.OBJECT_STORAGE_ACCESS_KEY,
    secretKey: env.OBJECT_STORAGE_SECRET_KEY,
  });

  const worker = new Worker(
    'resume-scan',
    async (job) => {
      logger.info({ jobId: job.id, resumeId: job.data.resumeId }, 'scanning resume');
      await scanResumeById(job.data.resumeId);
      return { ok: true };
    },
    {
      connection,
      concurrency: env.WORKER_CONCURRENCY,
    },
  );

  worker.on('completed', (job) => {
    logger.info({ jobId: job.id }, 'scan job completed');
  });
  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err }, 'scan job failed');
  });

  return worker;
}