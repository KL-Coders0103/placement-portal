import { createApp } from './app.js';
import { getEnv } from './env.js';
import { connectMongo, disconnectMongo } from './db/mongo.js';
import { initStorage } from './lib/storage.js';
import { pino } from 'pino';
import { initEmail } from './lib/email.js';

const logger = pino({
  name: 'api',
  level: process.env.LOG_LEVEL ?? 'info',
});

async function bootstrap(): Promise<void> {
  const env = getEnv();
  await connectMongo(env.MONGODB_URI);

  initStorage({
    endpoint: env.OBJECT_STORAGE_ENDPOINT,
    bucket: env.OBJECT_STORAGE_BUCKET,
    region: env.OBJECT_STORAGE_REGION,
    forcePathStyle: env.OBJECT_STORAGE_FORCE_PATH_STYLE,
    accessKey: env.OBJECT_STORAGE_ACCESS_KEY,
    secretKey: env.OBJECT_STORAGE_SECRET_KEY,
  });

  initEmail(env.RESEND_API_KEY ?? null);

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, prefix: env.API_PREFIX, env: env.NODE_ENV },
      'API listening',
    );
  });

  const shutdown = (signal: string): void => {
    logger.info({ signal }, 'shutting down');
    server.close(async () => {
      try {
        await disconnectMongo();
      } catch (err) {
        logger.error({ err }, 'error disconnecting mongo');
      }
      logger.info('server closed');
      process.exit(0);
    });
    setTimeout(() => {
      logger.error('graceful shutdown timed out');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  logger.fatal({ err }, 'failed to start API');
  process.exit(1);
});