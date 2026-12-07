import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { getEnv } from '../env.js';

/**
 * BullMQ queues used by the API to schedule work for the worker.
 */
let _connection: Redis | null = null;
let _scanQueue: Queue | null = null;
let _emailQueue: Queue | null = null;
let _exportQueue: Queue | null = null;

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

export const emailQueue = {
  add: async (
    name: string,
    data: {
      deliveryId: string;
      notificationId: string;
      to: string;
      subject: string;
      text: string;
    },
    opts?: { jobId?: string },
  ): Promise<void> => {
    if (!_emailQueue) {
      _emailQueue = new Queue('email', { connection: connection() });
    }
    await _emailQueue.add(name, data, {
      jobId: opts?.jobId,
      attempts: 5,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: { age: 24 * 3600, count: 1000 },
      removeOnFail: { age: 7 * 24 * 3600 },
    });
  },
};

export const exportQueue = {
  add: async (
    name: string,
    data: {
      exportJobId: string;
      institutionId: string;
      reportType: string;
      filters: Record<string, unknown>;
      fields: string[];
    },
    opts?: { jobId?: string },
  ): Promise<void> => {
    if (!_exportQueue) {
      _exportQueue = new Queue('export-generate', { connection: connection() });
    }
    await _exportQueue.add(name, data, {
      jobId: opts?.jobId,
      attempts: 2,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: { age: 3600 },
      removeOnFail: { age: 7 * 24 * 3600 },
    });
  },
};