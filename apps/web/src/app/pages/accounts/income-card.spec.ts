import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { type IncomeResponse } from '@kairos/shared';
import { IncomeCard, dayOfMonth } from './income-card';

const income: IncomeResponse = {
  financialStatus: 'available',
  detected: { monthlyIncomeMinor: 2_400_000, payday: 25, monthsObserved: 3 },
  manual: { monthlyIncomeMinor: null, payday: null },
};

describe('IncomeCard', () => {
  it('says payday the way people do', () => {
    expect([1, 2, 3, 11, 12, 22, 25].map(dayOfMonth)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '11th',
      '12th',
      '22nd',
      '25th',
    ]);
  });

  it('shows what Kairos detected and saves a correction in millimes', async () => {
    TestBed.configureTestingModule({
      imports: [IncomeCard],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(IncomeCard);
    const backend = TestBed.inject(HttpTestingController);
    const page = fixture.nativeElement as HTMLElement;

    backend.expectOne('/api/finance/income').flush(income);
    await fixture.whenStable();
    expect(page.textContent).toContain('2,400.000 TND');
    expect(page.textContent).toContain('the 25th of each month');

    page.querySelector<HTMLButtonElement>('.actions button')?.click();
    await fixture.whenStable();
    const amount = page.querySelector<HTMLInputElement>('#income-amount');
    const day = page.querySelector<HTMLInputElement>('#income-payday');
    if (!amount || !day) throw new Error('missing form');
    amount.value = '1800,5';
    amount.dispatchEvent(new Event('input'));
    day.value = '28';
    day.dispatchEvent(new Event('input'));
    page.querySelector<HTMLButtonElement>('form button[type=submit]')?.click();

    const saved = backend.expectOne('/api/finance/income');
    expect(saved.request.method).toBe('PUT');
    expect(saved.request.body).toEqual({ monthlyIncomeMinor: 1_800_500, payday: 28 });
    saved.flush(null);
    await fixture.whenStable();
    backend.expectOne('/api/finance/income').flush({
      ...income,
      manual: { monthlyIncomeMinor: 1_800_500, payday: 28 },
    });
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    expect(page.textContent).toContain('set by you');
    expect(page.textContent).toContain('Use what Kairos detects');
  });

  it('refuses a payday that is not a day of the month, without calling the API', async () => {
    TestBed.configureTestingModule({
      imports: [IncomeCard],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(IncomeCard);
    const backend = TestBed.inject(HttpTestingController);
    const page = fixture.nativeElement as HTMLElement;
    backend.expectOne('/api/finance/income').flush(income);
    await fixture.whenStable();

    page.querySelector<HTMLButtonElement>('.actions button')?.click();
    await fixture.whenStable();
    const day = page.querySelector<HTMLInputElement>('#income-payday');
    if (!day) throw new Error('missing form');
    day.value = '40';
    day.dispatchEvent(new Event('input'));
    page.querySelector<HTMLButtonElement>('form button[type=submit]')?.click();
    await fixture.whenStable();

    backend.expectNone('/api/finance/income');
    expect(page.textContent).toContain('between 1 and 31');
  });
});
