import { randomUUID } from 'node:crypto';
import { pinoHttp } from 'pino-http';
import { logger } from '../lib/logger.js';

/**
 * Logs one line per request and assigns it a unique ID.
 * - The ID is always generated server-side (client-supplied IDs are ignored to
 *   prevent log injection) and returned in the X-Request-Id response header.
 * - Only minimal fields are logged (data minimization): no headers, no bodies.
 */
export const requestLogger = pinoHttp({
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
  // 5xx = server problem (error), 4xx = client problem (warn), rest = info.
  customLogLevel: (_req, res, err) => {
    if (err || res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
});
