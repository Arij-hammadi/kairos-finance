import mongoose from 'mongoose';
import { logger } from '../lib/logger.js';

/**
 * NoSQL injection protection: query filters built from user input cannot contain
 * MongoDB operators. Example attack blocked: { "password": { "$ne": null } }.
 */
mongoose.set('sanitizeFilter', true);

/** Ignore query conditions on fields that are not defined in the schema. */
mongoose.set('strictQuery', true);

export async function connectToDatabase(uri: string, dbName: string): Promise<void> {
  await mongoose.connect(uri, {
    dbName,
    // Fail after 10 s instead of hanging if Atlas is unreachable (e.g. IP not allowed).
    serverSelectionTimeoutMS: 10_000,
  });

  // Round-trip to the server to prove the connection and credentials actually work.
  await mongoose.connection.db?.command({ ping: 1 });

  // Log the database name only, never the URI (it contains the password).
  logger.info({ database: dbName }, 'connected to MongoDB');
}

export async function disconnectFromDatabase(): Promise<void> {
  await mongoose.disconnect();
  logger.info('disconnected from MongoDB');
}
