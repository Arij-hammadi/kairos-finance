import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { ApiErrorBody } from '@kairos/shared';
import { HttpError } from '../lib/http-error.js';

/** Any request that reached this point matched no route. */
export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new HttpError(404, 'not_found', 'The requested resource does not exist.'));
};

/** Errors raised by express.json() (malformed body, body too large). */
interface BodyParserError {
  status: number;
  type: string;
}

function isBodyParserError(err: unknown): err is BodyParserError {
  return (
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    'status' in err &&
    typeof (err as BodyParserError).status === 'number' &&
    (err as BodyParserError).status < 500
  );
}

/** Maps any error to a status, code and message that are safe to show the client. */
function toPublicError(err: unknown): { status: number; code: string; message: string } {
  if (err instanceof HttpError) {
    return { status: err.status, code: err.code, message: err.message };
  }
  if (isBodyParserError(err)) {
    if (err.type === 'entity.parse.failed') {
      return { status: 400, code: 'invalid_json', message: 'The request body is not valid JSON.' };
    }
    if (err.type === 'entity.too.large') {
      return { status: 413, code: 'payload_too_large', message: 'The request body is too large.' };
    }
    return {
      status: err.status,
      code: 'bad_request',
      message: 'The request could not be processed.',
    };
  }
  // Unknown error = a bug. Never expose its details to the client.
  return { status: 500, code: 'internal_error', message: 'An unexpected error occurred.' };
}

/**
 * Central error handler (must be registered last).
 * Express 5 forwards rejected promises from async handlers here automatically.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  // If a response is already streaming, let Express close the connection.
  if (res.headersSent) {
    next(err);
    return;
  }

  const { status, code, message } = toPublicError(err);

  // Expected server-side failures (e.g. bank unavailable) are logged without a stack trace;
  // unexpected errors (bugs) are logged in full, so real incidents stand out.
  if (status >= 500) {
    if (err instanceof HttpError) {
      req.log.warn({ code, status }, 'expected server-side failure');
    } else {
      req.log.error({ err }, 'unhandled error');
    }
  }

  const body: ApiErrorBody = { error: { code, message, requestId: String(req.id) } };
  res.status(status).json(body);
};
