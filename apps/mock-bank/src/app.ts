import { randomUUID } from 'node:crypto';
import express, { type ErrorRequestHandler, type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { requireApiKey } from './middleware/api-key.js';
import { accountsRouter } from './routes/accounts.routes.js';
import { simulationRouter } from './routes/simulation.routes.js';
import { transfersRouter } from './routes/transfers.routes.js';

/** Uniform error responses; internal details go to logs only. */
const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const isClientError =
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof err.status === 'number' &&
    err.status < 500;
  if (isClientError) {
    res.status(400).json({
      error: { code: 'bad_request', message: 'The request could not be processed.' },
    });
    return;
  }
  req.log.error({ err }, 'unhandled error');
  res.status(500).json({
    error: { code: 'internal_error', message: 'An unexpected error occurred.' },
  });
};

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');

  // Request ID + minimal request logging (no headers: the API key never reaches the logs).
  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => {
        const id = randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      serializers: {
        req: (req: { id: unknown; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url,
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  app.use(
    helmet({
      contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"] } },
    }),
  );
  app.use(express.json({ limit: '10kb' }));

  // Public liveness probe (used by Docker healthchecks): reveals nothing sensitive.
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'mock-bank', timestamp: new Date().toISOString() });
  });

  app.use('/v1', requireApiKey, accountsRouter);
  app.use('/v1', requireApiKey, transfersRouter);

  // Demo-only routes do not even exist unless explicitly enabled.
  if (env.MOCK_BANK_SIMULATION_ENABLED) {
    app.use('/v1', requireApiKey, simulationRouter);
  }

  app.use((_req, res) => {
    res.status(404).json({
      error: { code: 'not_found', message: 'The requested resource does not exist.' },
    });
  });
  app.use(errorHandler);

  return app;
}
