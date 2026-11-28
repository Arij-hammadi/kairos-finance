/**
 * Adds the authenticated identity to Express requests.
 * Set by the requireAuth middleware; absent on unauthenticated requests.
 */
declare global {
  namespace Express {
    interface Request {
      auth?: { userId: string; sessionId: string };
    }
  }
}

export {};
