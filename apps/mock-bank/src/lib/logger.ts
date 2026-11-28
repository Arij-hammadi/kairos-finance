import { pino } from 'pino';
import { env } from '../config/env.js';

/** Structured logger; the API key header is always redacted. */
export const logger = pino({
  name: 'mock-bank',
  level: env.LOG_LEVEL,
  redact: { paths: ['req.headers["x-api-key"]'], censor: '[REDACTED]' },
  ...(env.NODE_ENV === 'development'
    ? {
        transport: {
          target: 'pino-pretty',
          options: { colorize: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' },
        },
      }
    : {}),
});
