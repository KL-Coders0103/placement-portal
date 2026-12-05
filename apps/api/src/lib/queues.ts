import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { getEnv } from '../env.js';

/**
 * BullMQ queues used by the API to schedule work for the worker.
 */
let _connection: Redis | null = null;
let _scanQueue: Queue | null = null;

function connection(): Redis {
  if (!_connection) {
    const env = getEnv();
    _connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  }
  return _connection;
}

export const scanQueue = {
  add: async (
    name: string,
    data: { resumeId: string },
    opts?: { jobId?: string },
  ): Promise<void> => {
    if (!_scanQueue) {
      _scanQueue = new Queue('resume-scan', { connection: connection() });
    }
    await _scanQueue.add(name, data, {
      jobId: opts?.jobId,
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: { age: 24 * 3600, count: 1000 },
      removeOnFail: { age: 7 * 24 * 3600 },
    });
  },
};