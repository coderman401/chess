import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  output,
  viewChild,
} from '@angular/core';
import { ButtonToggleComponent, ButtonToggleGroupComponent } from '@thehoperitual/ui/button-toggle';
import { TimeControl } from '../chess/types';

const FREE = 'free';

/**
 * Minutes-per-side picker ("Free time" = no clock when `allowFree`). Emits the new
 * TimeControl (minutes, or null for free time) only when the user picks a different value.
 * The selection always shows `value`: if the parent doesn't adopt the pick (e.g. the user cancels
 * a "start a new game?" confirm), the toggle snaps back.
 */
@Component({
  selector: 'chess-time-control-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonToggleGroupComponent, ButtonToggleComponent],
  template: `
    <kin-button-toggle-group
      size="sm"
      color="secondary"
      [attr.aria-label]="label()"
      [value]="selected()"
      [disabled]="disabled()"
      (valueChange)="pick($event)"
    >
      @if (allowFree()) {
        <kin-button-toggle [value]="free" ariaLabel="Free time, no clock">Free</kin-button-toggle>
      }
      @for (m of options(); track m) {
        <kin-button-toggle [value]="m" [ariaLabel]="m + ' minutes each'">{{ m }}</kin-button-toggle>
      }
    </kin-button-toggle-group>
    <span class="unit" aria-hidden="true">min each</span>
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 10px;
      max-width: 100%;
    }
    kin-button-toggle-group {
      max-width: 100%;
    }
    .unit {
      color: var(--muted);
      font-size: 13px;
      font-weight: 700;
    }
  `,
})
export class TimeControlPickerComponent {
  readonly options = input<readonly number[]>([]);
  readonly allowFree = input(false);
  readonly value = input<TimeControl>(null);
  readonly disabled = input(false);
  readonly label = input('Time control');
  readonly valueChange = output<TimeControl>();

  protected readonly free = FREE;
  protected readonly selected = computed(() => this.value() ?? FREE);

  private readonly injector = inject(Injector);
  private readonly group = viewChild.required(ButtonToggleGroupComponent);

  protected pick(v: unknown): void {
    const next: TimeControl = v === FREE ? null : typeof v === 'number' ? v : Number(v);
    if (next === this.value() || (next !== null && !Number.isFinite(next))) return;
    this.valueChange.emit(next);
    // After this render, show the bound value again: the new one if the parent adopted it,
    // the old one if it didn't (a full render in between keeps the native radios in step).
    afterNextRender(() => this.group().value.set(this.selected()), { injector: this.injector });
  }
}
