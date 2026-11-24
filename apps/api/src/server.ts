import { createApp } from './app.js';

const port = Number(process.env['PORT'] ?? 3000);
const app = createApp();

const server = app.listen(port, () => {
  console.log(`[api] listening on http://localhost:${port}`);
});

/**
 * Graceful shutdown: stop accepting new connections, let in-flight
 * requests finish, then exit. Docker sends SIGTERM when stopping a container.
 */
function shutdown(signal: string): void {
  console.log(`[api] ${signal} received, shutting down...`);
  server.close(() => process.exit(0));
  // Safety net: force exit if connections hang for more than 10 s.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
