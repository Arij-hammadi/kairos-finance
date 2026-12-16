import { type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { DemoService } from './demo.service';
import { getClientTimezone, getDeviceId } from './device-id';

/**
 * Adds the context signals the API expects (ADR 0014) to every call to OUR API only:
 * the device identifier and the time zone are never sent to third-party hosts.
 */
export const contextHeadersInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) return next(req);

  // Demo mode (Step 12) may pretend to be another device or another network.
  const demo = inject(DemoService);
  const headers: Record<string, string> = {
    'X-Client-Device': demo.deviceOverride() ?? getDeviceId(),
  };
  const demoIp = demo.ip();
  if (demoIp) headers['X-Demo-Ip'] = demoIp;
  const timezone = getClientTimezone();
  if (timezone) headers['X-Client-Timezone'] = timezone;

  return next(req.clone({ setHeaders: headers }));
};
