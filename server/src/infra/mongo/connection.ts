import mongoose from 'mongoose';
import { OrderModel, SaleModel } from './models.js';

/** Connects and guarantees the unique indexes exist before the process serves traffic. */
export async function connectMongo(url: string): Promise<void> {
  // bufferCommands off: if MongoDB is down, queries fail fast instead of queueing for ~10 s.
  await mongoose.connect(url, {
    serverSelectionTimeoutMS: 5_000,
    autoIndex: false,
    bufferCommands: false,
  });
  await Promise.all([SaleModel.syncIndexes(), OrderModel.syncIndexes()]);
}

export async function disconnectMongo(): Promise<void> {
  await mongoose.disconnect();
}

export async function pingMongo(): Promise<void> {
  const db = mongoose.connection.db;
  if (!db) throw new Error('MongoDB is not connected');
  await db.admin().ping();
}
