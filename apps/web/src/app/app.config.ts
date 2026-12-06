import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { type ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { routes } from './app.routes';
import { contextHeadersInterceptor } from './core/context-headers.interceptor';
import { sessionExpiryInterceptor } from './core/session-expiry.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Menu links such as /security#two-step scroll to their section.
    provideRouter(
      routes,
      withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'enabled' }),
    ),
    // Order: context headers are added first, then session loss is detected on the response.
    provideHttpClient(
      withFetch(),
      withInterceptors([contextHeadersInterceptor, sessionExpiryInterceptor]),
    ),
  ],
};
