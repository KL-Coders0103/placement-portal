import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import { getEnv } from '../env.js';
import { sendEmailNow } from '../lib/notification-helpers.js';

const env = getEnv();
const logger = pino({ name: 'worker:email', level: env.LOG_LEVEL });

/**
 * Processor for the 'email' queue.
 * Delegates to a helper that updates the delivery record + calls the email adapter.
 */
export function startEmailWorker(): Worker {
  const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  connection.on('error', (err: unknown) => {
    logger.error({ err }, 'redis error');
  });

  const worker = new Worker(
    'email',
    async (job) => {
      logger.info({ jobId: job.id, to: job.data.to }, 'sending email');
      await sendEmailNow({
        deliveryId: job.data.deliveryId,
        notificationId: job.data.notificationId,
        to: job.data.to,
        subject: job.data.subject,
        text: job.data.text,
      });
      return { ok: true };
    },
    { connection, concurrency: env.WORKER_CONCURRENCY },
  );

  worker.on('completed', (job) => {
    logger.info({ jobId: job.id }, 'email sent');
  });
  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err }, 'email failed');
  });

  return worker;
}