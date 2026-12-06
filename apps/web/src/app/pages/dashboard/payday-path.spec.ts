import { TestBed } from '@angular/core/testing';
import { PaydayPath } from './payday-path';

/** YYYY-MM-DD in the browser's calendar, `days` from today. */
function inDays(days: number): string {
  return new Intl.DateTimeFormat('en-CA').format(new Date(Date.now() + days * 86_400_000));
}

function render(masked: boolean) {
  TestBed.configureTestingModule({ imports: [PaydayPath] });
  const fixture = TestBed.createComponent(PaydayPath);
  fixture.componentRef.setInput('daysToPayday', 10);
  fixture.componentRef.setInput('startMinor', 5_000_000);
  fixture.componentRef.setInput('dailyMinor', 400_000);
  fixture.componentRef.setInput('reserveMinor', 900_000);
  fixture.componentRef.setInput('bills', [
    { counterpartyName: 'STEG', expectedDate: inDays(3), amountMinor: 100_000 },
    // Due after payday: paid from the next pay, not drawn on this path.
    { counterpartyName: 'Landlord', expectedDate: inDays(20), amountMinor: 700_000 },
  ]);
  fixture.componentRef.setInput('masked', masked);
  fixture.detectChanges();
  return { fixture, page: fixture.nativeElement as HTMLElement };
}

describe('PaydayPath', () => {
  it('lands on the goal savings at payday and says what is left on the day pointed at', () => {
    const { fixture, page } = render(false);
    const chart = page.querySelector<HTMLElement>('.chart');
    if (!chart) throw new Error('missing chart');
    expect(chart.getAttribute('aria-valuemax')).toBe('10');
    // Only the bill before payday is drawn.
    expect(page.querySelectorAll('.bill').length).toBe(1);

    // End = payday: 5,000 - 10 days x 400 - STEG 100 = 900, exactly the goal savings.
    chart.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    fixture.detectChanges();
    expect(page.querySelector('.tip')?.textContent).toContain('900.000 TND left');
    expect(chart.getAttribute('aria-valuetext')).toContain('Payday: 900.000 TND left');
  });

  it('never shows an amount when the session is masked', () => {
    const { fixture, page } = render(true);
    page.querySelector('.chart')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    fixture.detectChanges();
    expect(page.textContent).not.toContain('900.000');
    expect(page.querySelector('.tip')?.textContent).toContain('•••');
    expect(page.textContent).toContain('Kept for your goals');
  });
});
