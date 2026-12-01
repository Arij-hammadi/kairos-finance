/**
 * Device identifier sent to the API in X-Client-Device (signal acquisition, R3).
 *
 * It is a random UUID v4 created once per browser and kept in localStorage: it is NOT a
 * fingerprint (nothing about the hardware or the user is derived from it), the user can
 * reset it by clearing site data, and the API only ever stores its SHA-256 hash.
 */
const STORAGE_KEY = 'kairos.deviceId';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Fallback when storage is unavailable (private mode, blocked storage): one ID per tab. */
let memoryId: string | null = null;

export function getDeviceId(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && UUID_V4.test(stored)) return stored;
    const created = crypto.randomUUID();
    localStorage.setItem(STORAGE_KEY, created);
    return created;
  } catch {
    memoryId ??= crypto.randomUUID();
    return memoryId;
  }
}

/** IANA time zone of the browser (e.g. "Africa/Tunis"), or null if the browser hides it. */
export function getClientTimezone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}
