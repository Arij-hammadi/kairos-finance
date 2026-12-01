import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { type CoachResponse, type KairosContext } from '@kairos/shared';
import { Dashboard } from './dashboard';

const receptivity = { localHour: 15, quietHours: false, dismissedTipsToday: 0, receptive: true };

function context(level: KairosContext['security']['level']): KairosContext {
  return {
    userId: 'u1',
    evaluatedAt: '2026-12-01T15:00:00.000Z',
    security: { level, riskScore: level === 'LOW' ? 0 : 0.4, reasons: [] },
    financialStatus: 'available',
    receptivity,
    financial: {
      balanceMinor: 6_779_900,
      daysToPayday: 24,
      monthToDateSpendingMinor: 120_000,
      expectedSpendingToDateMinor: 150_000,
      budgetPressure: 'LOW',
      upcomingBills: [],
      billsDueIn7Days: 0,
      safeToSpendPerDayMinor: 199_900,
      goalsReserveMinor: 944_800,
      goalSavingsHeldMinor: 0,
      projectedBalanceAtPaydayMinor: 1_200_000,
    },
  };
}

const coach: CoachResponse = {
  nudges: [
    {
      key: 'goal:abc:behind',
      kind: 'warning',
      title: 'Laptop is falling behind',
      message: 'Put aside a little more this month.',
      reason: 'Saved 300 TND, expected 450 TND by now.',
      dismissible: true,
    },
  ],
  heldCount: 1,
  receptivity,
  amountsMasked: false,
  evaluatedAt: '2026-12-01T15:00:00.000Z',
};

async function render(level: KairosContext['security']['level']): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [Dashboard],
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(Dashboard);
  const backend = TestBed.inject(HttpTestingController);
  backend.expectOne('/api/context').flush(context(level));
  backend.expectOne('/api/coach').flush(coach);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('Dashboard', () => {
  it('shows the day amount and the coach in a trusted session', async () => {
    const page = await render('LOW');
    expect(page.querySelector('.amount .sr-only')?.textContent).toContain('199.900 TND per day');
    expect(page.textContent).toContain('Laptop is falling behind');
    expect(page.textContent).toContain('1 more message is waiting');
  });

  it('hides every amount when the session is not LOW risk', async () => {
    const page = await render('MEDIUM');
    expect(page.querySelector('.amount')?.textContent).toContain('•••');
    expect(page.textContent).not.toContain('6,779.900');
    expect(page.textContent).toContain('Amounts are hidden');
  });
});
