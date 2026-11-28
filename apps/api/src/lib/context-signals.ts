import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import type { Request } from 'express';
import type { ContextSignalsView, GeoLocation } from '@kairos/shared';
import { env } from '../config/env.js';
import { lookupGeo } from './geo.js';
import { isValidTimeZone, localHour, utcOffsetMinutes } from './time-zone.js';
import { parseUserAgent } from './user-agent.js';

/** Random UUID v4 generated and kept by the browser (not a fingerprint). */
const DEVICE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Internal representation: contains the raw IP, so it never leaves the API as is. */
export interface ContextSignals {
  ip: string | null;
  geo: GeoLocation | null;
  /** SHA-256 of the device identifier: a database leak cannot be replayed as a "known device". */
  deviceIdHash: string | null;
  browser: string;
  os: string;
  clientTimezone: string | null;
  effectiveTimezone: string;
  localHour: number;
  timezoneMismatch: boolean;
  demoOverride: boolean;
  at: Date;
}

/** Accepts valid IPv4/IPv6 only; unwraps IPv4-mapped IPv6 ("::ffff:1.2.3.4"). */
function normalizeIp(raw: string | undefined): string | null {
  if (!raw) return null;
  const ip = raw.startsWith('::ffff:') ? raw.slice(7) : raw;
  return isIP(ip) ? ip : null;
}

/**
 * Acquires the security signals of a request (requirement R3).
 * Invalid inputs are ignored, never "repaired": a missing signal counts as unknown.
 * The IP comes from the TCP connection; X-Forwarded-For is ignored ("trust proxy" is off).
 */
export function acquireSignals(req: Request, at = new Date()): ContextSignals {
  let ip = normalizeIp(req.ip);
  let demoOverride = false;

  // Demo mode only (forbidden in production by the configuration schema).
  const demoIp = req.get('X-Demo-Ip');
  if (env.DEMO_MODE && demoIp) {
    const candidate = normalizeIp(demoIp);
    if (candidate) {
      ip = candidate;
      demoOverride = true;
    }
  }

  const deviceHeader = req.get('X-Client-Device');
  const deviceIdHash =
    deviceHeader && DEVICE_ID_PATTERN.test(deviceHeader)
      ? createHash('sha256').update(deviceHeader.toLowerCase()).digest('hex')
      : null;

  const timezoneHeader = req.get('X-Client-Timezone');
  const clientTimezone = timezoneHeader && isValidTimeZone(timezoneHeader) ? timezoneHeader : null;

  const geo = lookupGeo(ip);
  const effectiveTimezone = clientTimezone ?? geo?.timezone ?? env.DEFAULT_TIMEZONE;

  // Same UTC offset = no mismatch, even with different zone names (Tunis vs Lagos).
  const timezoneMismatch =
    clientTimezone !== null &&
    geo?.timezone != null &&
    utcOffsetMinutes(clientTimezone, at) !== utcOffsetMinutes(geo.timezone, at);

  const { browser, os } = parseUserAgent(req.get('User-Agent'));

  return {
    ip,
    geo,
    deviceIdHash,
    browser,
    os,
    clientTimezone,
    effectiveTimezone,
    localHour: localHour(effectiveTimezone, at),
    timezoneMismatch,
    demoOverride,
    at,
  };
}

/** Masks the host part of an IP for display (e.g. "41.230.62.x"). */
export function maskIp(ip: string | null): string | null {
  if (!ip) return null;
  if (ip === '127.0.0.1' || ip === '::1') return 'localhost';
  if (isIP(ip) === 4) return ip.split('.').slice(0, 3).concat('x').join('.');
  return `${ip.split(':').slice(0, 3).join(':')}::x`;
}

/** Safe public view: no raw IP, no device identifier or hash. */
export function toSignalsView(signals: ContextSignals): ContextSignalsView {
  return {
    ipMasked: maskIp(signals.ip),
    geo: signals.geo,
    device: {
      idPresent: signals.deviceIdHash !== null,
      browser: signals.browser,
      os: signals.os,
    },
    clientTimezone: signals.clientTimezone,
    effectiveTimezone: signals.effectiveTimezone,
    localHour: signals.localHour,
    timezoneMismatch: signals.timezoneMismatch,
    demoOverride: signals.demoOverride,
  };
}
