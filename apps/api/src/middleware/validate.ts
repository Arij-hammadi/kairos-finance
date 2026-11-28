import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { HttpError } from '../lib/http-error.js';

/**
 * Validates req.body against a zod schema before the route handler runs.
 * On success, req.body is replaced with the parsed (normalized) data.
 * On failure, responds 400 with field names and rule messages (never echoed values).
 */
export function validateBody(schema: ZodType): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = result.error.issues
        .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
        .join('; ');
      next(new HttpError(400, 'validation_failed', details));
      return;
    }
    req.body = result.data;
    next();
  };
}
