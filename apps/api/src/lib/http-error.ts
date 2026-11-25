/**
 * An error that maps to an HTTP response.
 * Throw it anywhere; the central error handler turns it into a JSON response.
 * The message is shown to the client, so it must never contain internal details.
 */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}
