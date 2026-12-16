import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { contextHeadersInterceptor } from '../../core/context-headers.interceptor';
import { DemoPanel } from './demo-panel';

function setup() {
  TestBed.configureTestingModule({
    imports: [DemoPanel],
    providers: [
      provideHttpClient(withInterceptors([contextHeadersInterceptor])),
      provideHttpClientTesting(),
    ],
  });
  const fixture = TestBed.createComponent(DemoPanel);
  return {
    fixture,
    page: fixture.nativeElement as HTMLElement,
    backend: TestBed.inject(HttpTestingController),
    http: TestBed.inject(HttpClient),
  };
}

describe('DemoPanel', () => {
  it('stays hidden when the API is not in demo mode', async () => {
    const { fixture, page, backend } = setup();
    backend.expectOne('/api/demo').flush({ enabled: false, signals: null });
    await fixture.whenStable();
    expect(page.querySelector('.toggle')).toBeNull();
  });

  it('makes the next requests look like another country and another device', async () => {
    const { fixture, page, backend, http } = setup();
    const signals = {
      ipMasked: '90.84.0.x',
      geo: { country: 'FR', city: null, timezone: 'Europe/Paris', latitude: 48.9, longitude: 2.3 },
      device: { idPresent: true, browser: 'Chrome', os: 'Windows' },
      clientTimezone: 'Africa/Tunis',
      effectiveTimezone: 'Africa/Tunis',
      localHour: 15,
      timezoneMismatch: false,
      demoOverride: true,
    };
    backend.expectOne('/api/demo').flush({ enabled: true, signals: null });
    await fixture.whenStable();

    // The usual request, before any change: the real device, no simulated IP.
    http.get('/api/context').subscribe();
    const before = backend.expectOne('/api/context').request.headers;
    expect(before.has('X-Demo-Ip')).toBe(false);
    const realDevice = before.get('X-Client-Device');

    page.querySelector<HTMLButtonElement>('.toggle')?.click();
    await fixture.whenStable();
    const radios = page.querySelectorAll<HTMLInputElement>('input[type=radio]');
    radios[2]?.click(); // France
    backend.expectOne('/api/demo').flush({ enabled: true, signals });
    page.querySelector<HTMLInputElement>('input[type=checkbox]')?.click();
    backend.expectOne('/api/demo').flush({ enabled: true, signals });
    await fixture.whenStable();
    expect(page.textContent).toContain('FR');

    http.get('/api/context').subscribe();
    const after = backend.expectOne('/api/context').request.headers;
    expect(after.get('X-Demo-Ip')).toBe('90.84.0.1');
    expect(after.get('X-Client-Device')).not.toBe(realDevice);
  });
});
