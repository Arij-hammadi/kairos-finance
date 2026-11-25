import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectToDatabase, disconnectFromDatabase } from './db/mongo.js';
import { logger } from './lib/logger.js';

async function main(): Promise<void> {
  // Fail fast: never accept requests if the database is unreachable.
  await connectToDatabase(env.MONGODB_URI, env.MONGODB_DB_NAME);

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'api listening');
  });

  let shuttingDown = false;

  /**
   * Graceful shutdown: stop accepting connections, let in-flight requests finish,
   * close the database connection, then exit. Docker sends SIGTERM on stop.
   */
  function shutdown(signal: string): void {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'shutting down');

    // Safety net: force exit if something hangs for more than 10 s.
    setTimeout(() => process.exit(1), 10_000).unref();

    server.close(() => {
      disconnectFromDatabase()
        .then(() => process.exit(0))
        .catch(() => process.exit(1));
    });
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error: unknown) => {
  // Print the message only: full error objects may include connection details.
  logger.fatal(
    { reason: error instanceof Error ? error.message : String(error) },
    'failed to start',
  );
  process.exit(1);
});
