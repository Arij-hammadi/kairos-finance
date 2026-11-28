import geoip from 'geoip-lite';
import type { GeoLocation } from '@kairos/shared';

/** 0.1 degree is about 11 km: enough for travel detection, too coarse to locate a home. */
function roundCoordinate(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Offline IP geolocation (MaxMind GeoLite data bundled with geoip-lite):
 * IP addresses never leave the server. Returns null for private/unknown addresses.
 */
export function lookupGeo(ip: string | null): GeoLocation | null {
  if (!ip) return null;
  const result = geoip.lookup(ip);
  if (!result) return null;
  const [latitude, longitude] = result.ll;
  return {
    country: result.country,
    city: result.city || null,
    timezone: result.timezone || null,
    latitude: roundCoordinate(latitude),
    longitude: roundCoordinate(longitude),
  };
}

/** Great-circle distance in kilometres (haversine formula, Earth radius 6371 km). */
export function distanceKm(a: GeoLocation, b: GeoLocation): number {
  const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
