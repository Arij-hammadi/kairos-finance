import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type CommitmentsResponse, type GoalsResponse } from '@kairos/shared';
import { Goals } from './goals';

const goals: GoalsResponse = {
  goals: [
    {
      id: 'g1',
      name: 'Laptop',
      targetMinor: 3_000_000,
      savedMinor: 600_000,
      targetDate: '2027-06-01',
      createdAt: '2026-12-01T10:00:00.000Z',
      plan: {
        remainingMinor: 2_400_000,
        monthsLeft: 6,
        requiredMonthlyMinor: 400_000,
        expectedSavedMinor: 650_000,
        status: 'behind',
        feasibility: 'comfortable',
        suggestedTargetDate: null,
      },
      commitments: [{ category: 'shopping', monthlyLimitMinor: 228_000 }],
    },
  ],
  cashflow: null,
  financialStatus: 'available',
  totalRequiredMonthlyMinor: 400_000,
};

const limits: CommitmentsResponse = {
  periodDays: 30,
  financialStatus: 'available',
  spendingKnown: true,
  commitments: [
    {
      category: 'shopping',
      limitMinor: 228_000,
      spentMinor: 250_000,
      state: 'over',
      goals: [{ id: 'g1', name: 'Laptop' }],
    },
  ],
};

describe('Goals', () => {
  it('shows each goal against its plan and adds money to it', async () => {
    TestBed.configureTestingModule({
      imports: [Goals],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(Goals);
    const backend = TestBed.inject(HttpTestingController);
    const page = fixture.nativeElement as HTMLElement;

    const flushAll = async (): Promise<void> => {
      backend.expectOne('/api/context').flush({ security: { level: 'LOW' } });
      backend.expectOne('/api/goals').flush(goals);
      backend.expectOne('/api/goals/commitments').flush(limits);
      await fixture.whenStable();
    };
    await flushAll();

    expect(page.textContent).toContain('Laptop');
    expect(page.textContent).toContain('Behind');
    expect(page.textContent).toContain('600.000 TND');
    // The accepted limit is compared with the real spending.
    expect(page.textContent).toContain('Above your limit');
    expect(page.textContent).toContain('250.000 TND');

    const addMoney = [...page.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Add money'),
    );
    addMoney?.click();
    await fixture.whenStable();
    const input = page.querySelector<HTMLInputElement>('#amount-g1');
    if (!input) throw new Error('missing amount');
    input.value = '50';
    page.querySelector<HTMLButtonElement>('form.money button[type=submit]')?.click();

    const contribution = backend.expectOne('/api/goals/g1/contributions');
    expect(contribution.request.body).toEqual({ amountMinor: 50_000 });
    contribution.flush({ goal: goals.goals[0], mode: 'envelope' });
    await fixture.whenStable();
    await flushAll();
    // The notice is set once the reload has finished (one more turn of the event loop).
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    expect(page.textContent).toContain('set aside for this goal');
  });
});
