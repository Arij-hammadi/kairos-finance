import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { StepUpService } from './step-up.service';

const stepUpRequired = new HttpErrorResponse({
  status: 403,
  error: { error: { code: 'step_up_required', message: 'Confirm with your code.' } },
});

describe('StepUpService', () => {
  let service: StepUpService;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(StepUpService);
    backend = TestBed.inject(HttpTestingController);
  });

  it('asks for a code, then retries the action once', async () => {
    let calls = 0;
    const result = service.run(async () => {
      calls += 1;
      if (calls === 1) throw stepUpRequired;
      return 'done';
    });

    await Promise.resolve();
    expect(service.open()).toBe(true);

    const confirmed = service.confirm('123456');
    const req = backend.expectOne('/api/auth/mfa/step-up');
    expect(req.request.body).toEqual({ code: '123456' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await confirmed;

    expect(await result).toBe('done');
    expect(calls).toBe(2);
    expect(service.open()).toBe(false);
  });

  it('gives the original refusal back when the user cancels', async () => {
    const result = service.run(() => Promise.reject(stepUpRequired));
    await Promise.resolve();
    service.cancel();
    await expect(result).rejects.toBe(stepUpRequired);
  });
});
