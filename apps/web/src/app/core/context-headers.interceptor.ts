import { type HttpInterceptorFn } from '@angular/common/http';
import { getClientTimezone, getDeviceId } from './device-id';

/**
 * Adds the context signals the API expects (ADR 0014) to every call to OUR API only:
 * the device identifier and the time zone are never sent to third-party hosts.
 */
export const contextHeadersInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) return next(req);

  const headers: Record<string, string> = { 'X-Client-Device': getDeviceId() };
  const timezone = getClientTimezone();
  if (timezone) headers['X-Client-Timezone'] = timezone;

  return next(req.clone({ setHeaders: headers }));
};
