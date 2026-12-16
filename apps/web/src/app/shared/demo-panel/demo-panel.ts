import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { type ContextSignalsView } from '@kairos/shared';
import { DEMO_PLACES, type DemoPlace, DemoService } from '../../core/demo.service';
import { KairosApi } from '../../core/kairos-api';

/**
 * Demo panel (Step 12): lets the presenter change the context of the next requests (another
 * country, another device) to show Kairos adapting live. It appears only when the API runs in
 * demo mode, and it shows what the API perceives after each change.
 */
@Component({
  selector: 'kai-demo-panel',
  templateUrl: './demo-panel.html',
  styleUrl: './demo-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DemoPanel {
  private readonly api = inject(KairosApi);
  protected readonly demo = inject(DemoService);

  protected readonly places = Object.entries(DEMO_PLACES) as [
    DemoPlace,
    (typeof DEMO_PLACES)[DemoPlace],
  ][];
  protected readonly open = signal(false);
  /** What the API saw on the last check, through the same interceptor as every page. */
  protected readonly seen = signal<ContextSignalsView | null>(null);

  constructor() {
    void this.check();
  }

  protected choosePlace(place: DemoPlace): void {
    this.demo.place.set(place);
    void this.check();
  }

  protected toggleDevice(other: boolean): void {
    this.demo.otherDevice.set(other);
    void this.check();
  }

  protected reset(): void {
    this.demo.reset();
    void this.check();
  }

  /** Asks the API whether demo mode is on and what it perceives now (public, harmless call). */
  private async check(): Promise<void> {
    try {
      const status = await this.api.getDemoStatus();
      this.demo.enabled.set(status.enabled);
      this.seen.set(status.signals);
    } catch {
      // An API without demo mode (or not running) simply means: no panel.
      this.demo.enabled.set(false);
    }
  }
}
