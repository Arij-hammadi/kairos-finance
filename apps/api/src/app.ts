import express, { type Express } from 'express';
import { healthRouter } from './routes/health.routes.js';

/**
 * Builds the Express application without starting the HTTP server.
 * Keeping creation separate from listening makes the app testable (Step 13).
 */
export function createApp(): Express {
  const app = express();

  // Do not advertise the framework (reduces fingerprinting by attackers).
  app.disable('x-powered-by');

  // Parse JSON bodies, with a size limit to mitigate payload-based DoS.
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/health', healthRouter);

  return app;
}
