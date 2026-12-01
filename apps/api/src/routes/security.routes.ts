import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import type {
  DevicesResponse,
  LoginHistoryResponse,
  LoginOutcome,
  SecurityFeatures,
  SecurityLevel,
} from '@kairos/shared';
import { HttpError } from '../lib/http-error.js';
import { requireAuth } from '../middleware/require-auth.js';
import { Device } from '../models/device.model.js';
import { LoginEvent } from '../models/login-event.model.js';

const limitSchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(20) });

/** Security Center: transparency (why was I challenged?) and control (forget a device). */
export const securityRouter = Router();
securityRouter.use(requireAuth);

securityRouter.get('/logins', async (req, res) => {
  const query = limitSchema.safeParse(req.query);
  if (!query.success) {
    throw new HttpError(400, 'validation_failed', 'limit: must be an integer between 1 and 100');
  }

  const events = await LoginEvent.find({ userId: req.auth?.userId })
    .sort({ at: -1 })
    .limit(query.data.limit)
    .lean();

  const body: LoginHistoryResponse = {
    logins: events.map((event) => ({
      id: String(event._id),
      at: event.at.toISOString(),
      outcome: event.outcome as LoginOutcome,
      country: event.geo?.country ?? null,
      city: event.geo?.city ?? null,
      browser: event.browser,
      os: event.os,
      knownDevice: !(event.features as SecurityFeatures).isNewDevice,
      ruleScore: event.ruleScore ?? null,
      aiScore: event.aiScore ?? null,
      demoOverride: event.demoOverride,
      risk: {
        level: event.riskLevel as SecurityLevel,
        riskScore: event.riskScore,
        reasons: event.reasons,
      },
    })),
  };
  res.json(body);
});

securityRouter.get('/devices', async (req, res) => {
  const devices = await Device.find({ userId: req.auth?.userId }).sort({ lastSeenAt: -1 }).lean();
  const body: DevicesResponse = {
    devices: devices.map((device) => ({
      id: String(device._id),
      browser: device.browser,
      os: device.os,
      firstSeenAt: device.firstSeenAt.toISOString(),
      lastSeenAt: device.lastSeenAt.toISOString(),
      seenCount: device.seenCount,
    })),
  };
  res.json(body);
});

/** Forget a trusted device. Scoped to the owner: prevents IDOR (OWASP API1). */
securityRouter.delete('/devices/:id', async (req, res) => {
  const id = String(req.params.id);
  if (!mongoose.isValidObjectId(id)) {
    throw new HttpError(404, 'device_not_found', 'Device not found.');
  }
  // Same 404 for "does not exist" and "belongs to someone else".
  const result = await Device.deleteOne({ _id: id, userId: req.auth?.userId });
  if (result.deletedCount === 0) {
    throw new HttpError(404, 'device_not_found', 'Device not found.');
  }
  req.log.info({ userId: req.auth?.userId, event: 'device_forgotten' }, 'device forgotten');
  res.status(204).end();
});
