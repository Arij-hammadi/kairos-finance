import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type GoalPreviewResponse } from '@kairos/shared';
import { PlanGoal } from './plan-goal';

const preview: GoalPreviewResponse = {
  plan: {
    remainingMinor: 3_000_000,
    monthsLeft: 6,
    requiredMonthlyMinor: 500_000,
    expectedSavedMinor: 0,
    status: 'on_track',
    feasibility: 'tight',
    suggestedTargetDate: null,
  },
  cashflow: null,
  financialStatus: 'available',
  availableMonthlyMinor: 600_000,
  gapMinor: 234_000,
  recommendations: [
    {
      category: 'shopping',
      usualMonthlyMinor: 304_000,
      suggestedMonthlyMinor: 228_000,
      cutMinor: 76_000,
    },
    {
      category: 'restaurants',
      usualMonthlyMinor: 183_000,
      suggestedMonthlyMinor: 138_000,
      cutMinor: 45_000,
    },
  ],
  freedMonthlyMinor: 121_000,
  feasibilityWithCuts: 'tight',
};

describe('PlanGoal', () => {
  it('creates the goal only on acceptance, with the limits the user kept', async () => {
    TestBed.configureTestingModule({
      imports: [PlanGoal],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(PlanGoal);
    const backend = TestBed.inject(HttpTestingController);
    const page = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();

    const set = (id: string, value: string): void => {
      const input = page.querySelector<HTMLInputElement>(id);
      if (!input) throw new Error(`missing ${id}`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    set('#goal-name', 'Laptop');
    set('#goal-target', '3000');
    set('#goal-date', '2027-06-01');
    page.querySelector<HTMLButtonElement>('form button[type=submit]')?.click();

    const previewReq = backend.expectOne('/api/goals/preview');
    expect(previewReq.request.body).toEqual({
      name: 'Laptop',
      targetMinor: 3_000_000,
      targetDate: '2027-06-01',
      savedMinor: 0,
    });
    backend.expectNone('/api/goals');
    previewReq.flush(preview);
    await fixture.whenStable();
    expect(page.textContent).toContain('500.000 TND');

    // The user keeps the shopping limit and refuses the restaurants one.
    const restaurants = page.querySelector<HTMLInputElement>('#cut-restaurants');
    if (!restaurants) throw new Error('missing restaurants');
    restaurants.click();
    await fixture.whenStable();

    const start = [...page.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Start this plan'),
    );
    start?.click();
    const createReq = backend.expectOne('/api/goals');
    expect(createReq.request.body.commitments).toEqual([
      { category: 'shopping', monthlyLimitMinor: 228_000 },
    ]);
    createReq.flush({});
    await fixture.whenStable();
    expect(page.textContent).toContain('has started');
  });
});
