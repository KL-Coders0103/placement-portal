import mongoose from 'mongoose';
import { pino } from 'pino';

const logger = pino({ name: 'api:mongo' });

let connected = false;

export async function connectMongo(uri: string): Promise<void> {
  if (connected) return;

  mongoose.set('strictQuery', true);
  // Note: DO NOT enable sanitizeFilter.
  // It wraps operators like $lte in $eq, breaking date range queries
  // (CastError "Cast to date failed for value { $lte: ... }").
  // NoSQL injection is prevented by:
  //   1. Zod schemas validating all request bodies
  //   2. Explicit new Types.ObjectId() casts (never trust client ids)
  //   3. Query construction that never passes client objects as $operators

  mongoose.connection.on('connected', () => {
    logger.info('mongo connected');
    connected = true;
  });
  mongoose.connection.on('disconnected', () => {
    logger.warn('mongo disconnected');
    connected = false;
  });
  mongoose.connection.on('error', (err) => {
    logger.error({ err }, 'mongo error');
  });

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10_000,
    socketTimeoutMS: 45_000,
    maxPoolSize: 20,
    retryWrites: true,
  });
}

export async function disconnectMongo(): Promise<void> {
  await mongoose.disconnect();
  connected = false;
}

export function isMongoReady(): boolean {
  return mongoose.connection.readyState === 1;
}