import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Account } from './account';

describe('Account', () => {
  it('changes the password only when the two new passwords match', async () => {
    TestBed.configureTestingModule({
      imports: [Account],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(Account);
    const backend = TestBed.inject(HttpTestingController);
    const page = fixture.nativeElement as HTMLElement;
    backend.expectOne('/api/auth/mfa/status').flush({ enabled: true });
    await fixture.whenStable();

    const set = (id: string, value: string): void => {
      const input = page.querySelector<HTMLInputElement>(id);
      if (!input) throw new Error(`missing ${id}`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const submit = (): void =>
      page.querySelector<HTMLButtonElement>('form button[type=submit]')?.click();

    set('#current-password', 'old password 123');
    set('#new-password', 'a brand new passphrase');
    set('#confirm-password', 'a different passphrase');
    submit();
    await fixture.whenStable();
    backend.expectNone('/api/auth/password');
    expect(page.textContent).toContain('are not the same');

    set('#confirm-password', 'a brand new passphrase');
    submit();
    const request = backend.expectOne('/api/auth/password');
    expect(request.request.body).toEqual({
      currentPassword: 'old password 123',
      newPassword: 'a brand new passphrase',
    });
    request.flush({ signedOutSessions: 2 });
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    expect(page.textContent).toContain('2 other sessions were signed out');
    // The form is emptied: the passwords do not stay on the page.
    expect(page.querySelector<HTMLInputElement>('#new-password')?.value).toBe('');
  });
});
