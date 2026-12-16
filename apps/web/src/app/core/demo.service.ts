import { Injectable, computed, signal } from '@angular/core';

/** Places the demo can pretend to be in: a real public IP of each country (geolocated by the API). */
export const DEMO_PLACES = {
  real: { label: 'Your real network', ip: null },
  tunisia: { label: 'Tunisia', ip: '41.230.62.10' },
  france: { label: 'France', ip: '90.84.0.1' },
  japan: { label: 'Japan', ip: '133.11.0.1' },
} as const;

export type DemoPlace = keyof typeof DEMO_PLACES;

/**
 * Demo mode (Step 12): the context this tab pretends to have. The interceptor reads it on
 * every API call. Kept in memory only, so reloading the page always returns to reality, and
 * ignored until the API confirms that demo mode is on (never in production).
 * No HttpClient here on purpose: the interceptor injects this service.
 */
@Injectable({ providedIn: 'root' })
export class DemoService {
  /** Set by the demo panel once GET /api/demo answered "enabled". */
  readonly enabled = signal(false);
  readonly place = signal<DemoPlace>('real');
  readonly otherDevice = signal(false);

  /** A second, stable "device" for this tab: what a stolen cookie would be used from. */
  private readonly otherDeviceId = crypto.randomUUID();

  /** The IP to simulate (X-Demo-Ip), or null to use the real connection. */
  readonly ip = computed(() => (this.enabled() ? DEMO_PLACES[this.place()].ip : null));
  /** The device ID to send instead of the real one, or null. */
  readonly deviceOverride = computed(() =>
    this.enabled() && this.otherDevice() ? this.otherDeviceId : null,
  );
  readonly active = computed(() => this.ip() !== null || this.deviceOverride() !== null);

  reset(): void {
    this.place.set('real');
    this.otherDevice.set(false);
  }
}
