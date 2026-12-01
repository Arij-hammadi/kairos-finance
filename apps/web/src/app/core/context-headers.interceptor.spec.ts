import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { contextHeadersInterceptor } from './context-headers.interceptor';

describe('contextHeadersInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([contextHeadersInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('adds a stable device ID and the time zone to API calls', () => {
    http.get('/api/auth/me').subscribe();
    http.get('/api/context').subscribe();
    const [first, second] = [backend.expectOne('/api/auth/me'), backend.expectOne('/api/context')];

    const device = first.request.headers.get('X-Client-Device');
    expect(device).toMatch(/^[0-9a-f-]{36}$/);
    expect(second.request.headers.get('X-Client-Device')).toBe(device);
    expect(first.request.headers.get('X-Client-Timezone')).toBeTruthy();
    first.flush({});
    second.flush({});
  });

  it('never sends the signals to other hosts', () => {
    http.get('https://example.com/api/data').subscribe();
    const req = backend.expectOne('https://example.com/api/data');
    expect(req.request.headers.has('X-Client-Device')).toBe(false);
    expect(req.request.headers.has('X-Client-Timezone')).toBe(false);
    req.flush({});
  });
});
