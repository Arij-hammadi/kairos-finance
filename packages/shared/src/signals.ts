/**
 * Security context signals (requirement R2): what the server perceives about a request.
 * Only this public view leaves the API: raw IPs and device identifiers never do.
 */

/** IP geolocation, with coordinates rounded to 0.1 degree (about 11 km) for privacy. */
export interface GeoLocation {
  /** ISO 3166-1 alpha-2 country code. */
  country: string;
  city: string | null;
  /** IANA time zone of the IP location. */
  timezone: string | null;
  latitude: number;
  longitude: number;
}

/** Demo mode (Step 12): whether simulated contexts are accepted, and what the API sees now. */
export interface DemoStatusResponse {
  enabled: boolean;
  /** Null when demo mode is off: nothing is described outside a demo. */
  signals: ContextSignalsView | null;
}

/** Safe-to-display view of the signals acquired for the current request. */
export interface ContextSignalsView {
  /** Masked IP (e.g. "41.230.62.x"), "localhost", or null if unknown. */
  ipMasked: string | null;
  geo: GeoLocation | null;
  device: {
    /** Whether the client sent a valid device identifier (the identifier itself is never returned). */
    idPresent: boolean;
    browser: string;
    os: string;
  };
  /** Time zone reported by the client, if valid. */
  clientTimezone: string | null;
  /** Time zone used for local-time computations (client, then IP, then default). */
  effectiveTimezone: string;
  /** Hour of the day (0-23) in the effective time zone. */
  localHour: number;
  /** True when the client's UTC offset differs from the IP location's (VPN/proxy indicator). */
  timezoneMismatch: boolean;
  /** True when the IP was simulated through demo mode. */
  demoOverride: boolean;
}
