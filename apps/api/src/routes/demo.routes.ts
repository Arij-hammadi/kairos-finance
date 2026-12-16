import { Router } from 'express';
import type { DemoStatusResponse } from '@kairos/shared';
import { env } from '../config/env.js';
import { acquireSignals, toSignalsView } from '../lib/context-signals.js';

/**
 * Demo mode (Step 12): tells the web app whether simulated contexts are accepted, and what
 * the API perceives about this very request. Public on purpose (the sign-in page uses it),
 * but it only ever describes the caller's own request, masked (no raw IP, no device ID).
 * DEMO_MODE can never be on in production: the configuration schema refuses it.
 */
export const demoRouter = Router();

demoRouter.get('/', (req, res) => {
  const body: DemoStatusResponse = env.DEMO_MODE
    ? { enabled: true, signals: toSignalsView(acquireSignals(req)) }
    : { enabled: false, signals: null };
  res.setHeader('Cache-Control', 'no-store');
  res.json(body);
});
