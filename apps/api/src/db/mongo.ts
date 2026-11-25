import mongoose from 'mongoose';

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
  console.log(`[db] connected to MongoDB (database: ${dbName})`);
}

export async function disconnectFromDatabase(): Promise<void> {
  await mongoose.disconnect();
  console.log('[db] disconnected');
}
