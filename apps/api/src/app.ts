import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { requestLogger } from './middleware/request-logger.js';
import { globalRateLimiter } from './middleware/rate-limit.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { authRouter } from './routes/auth.routes.js';
import { bankRouter } from './routes/bank.routes.js';
import { coachRouter } from './routes/coach.routes.js';
import { contextRouter } from './routes/context.routes.js';
import { demoRouter } from './routes/demo.routes.js';
import { financeRouter } from './routes/finance.routes.js';
import { goalsRouter } from './routes/goals.routes.js';
import { healthRouter } from './routes/health.routes.js';
import { mfaRouter } from './routes/mfa.routes.js';
import { securityRouter } from './routes/security.routes.js';

/**
 * Builds the Express application without starting the HTTP server.
 * Middleware order matters: each one only sees requests the previous ones let through.
 */
export function createApp(): Express {
  const app = express();

  // Do not advertise the framework (reduces fingerprinting by attackers).
  app.disable('x-powered-by');

  // 1. Request ID + logging first, so even rejected requests leave a trace.
  app.use(requestLogger);

  // 2. Security headers. The API only serves JSON, so the strictest CSP applies.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      },
      frameguard: { action: 'deny' },
    }),
  );

  // 3. Rate limiting before body parsing: floods are rejected cheaply.
  app.use(globalRateLimiter);

  // 4. Parse JSON bodies (size-limited) and cookies (session token).
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // 5. Routes (most specific paths first).
  app.use('/api/health', healthRouter);
  app.use('/api/auth/mfa', mfaRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/bank', bankRouter);
  app.use('/api/context', contextRouter);
  app.use('/api/demo', demoRouter);
  app.use('/api/finance', financeRouter);
  app.use('/api/goals', goalsRouter);
  app.use('/api/coach', coachRouter);
  app.use('/api/security', securityRouter);

  // 6. Nothing matched: JSON 404.  7. Central error handler (always last).
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
