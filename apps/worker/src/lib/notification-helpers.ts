import mongoose, { Types } from 'mongoose';
import { getEnv } from '../env.js';

const env = getEnv();

/**
 * Worker-side email sender. Mirrors the API's sendEmailNow but with its
 * own mongoose connection (worker runs in a separate process).
 */
export async function sendEmailNow(input: {
  deliveryId: string;
  notificationId: string;
  to: string;
  subject: string;
  text: string;
}): Promise<void> {
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(env.MONGODB_URI);
  }
  const db = mongoose.connection.db;
  if (!db) throw new Error('Mongo not connected');
  const deliveries = db.collection('notificationDeliveries');

  try {
    console.log(
      `[worker email] to=${input.to} subject="${input.subject}"\n${input.text}`,
    );

    await deliveries.updateOne(
      { _id: new Types.ObjectId(input.deliveryId) },
      { $set: { status: 'sent', deliveredAt: new Date() }, $inc: { attempts: 1 } },
    );
  } catch (err) {
    await deliveries.updateOne(
      { _id: new Types.ObjectId(input.deliveryId) },
      { $set: { status: 'failed', lastError: (err as Error).message }, $inc: { attempts: 1 } },
    );
    throw err;
  }
}
