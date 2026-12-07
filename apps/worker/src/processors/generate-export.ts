import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import { getEnv } from '../env.js';
import { generateAndUploadExport } from '../lib/export-generator.js';

const env = getEnv();
const logger = pino({ name: 'worker:export', level: env.LOG_LEVEL });

export function startExportWorker(): Worker {
  const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  connection.on('error', (err: unknown) => {
    logger.error({ err }, 'redis error');
  });

  const worker = new Worker(
    'export-generate',
    async (job) => {
      logger.info({ jobId: job.id, exportJobId: job.data.exportJobId }, 'generating export');
      await generateAndUploadExport({
        exportJobId: job.data.exportJobId,
        institutionId: job.data.institutionId,
        reportType: job.data.reportType,
        filters: job.data.filters,
        fields: job.data.fields,
      });
      return { ok: true };
    },
    { connection, concurrency: 2 },
  );

  worker.on('completed', (job) => {
    logger.info({ jobId: job.id }, 'export completed');
  });
  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err }, 'export failed');
  });

  return worker;
}