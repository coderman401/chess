import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ButtonComponent } from '@thehoperitual/ui/button';
import {
  KinDialog,
  KinDialogActionsComponent,
  KinDialogCloseDirective,
  KinDialogContentComponent,
  KinDialogHeaderComponent,
  KinDialogRef,
} from '@thehoperitual/ui/dialog';
import { StatsService } from './stats.service';

const COMPUTER_ROWS = [
  { key: 'computer-easy', label: 'Easy' },
  { key: 'computer-hard', label: 'Hard' },
  { key: 'computer-expert', label: 'Expert' },
] as const;

/** Local stats (XO style): Computer per difficulty and Pass & play per colour. */
@Component({
  selector: 'chess-stats-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ButtonComponent,
    KinDialogHeaderComponent,
    KinDialogContentComponent,
    KinDialogActionsComponent,
    KinDialogCloseDirective,
  ],
  template: `
    <h2 kinDialogTitle [showCloseIcon]="true" id="chess-stats-title" class="display">Your stats</h2>
    <div kinDialogContent>
      <table class="stats">
        <caption>
          Computer
        </caption>
        <thead>
          <tr>
            <th scope="col"><span class="sr">Difficulty</span></th>
            <th scope="col">Wins</th>
            <th scope="col">Losses</th>
            <th scope="col">Draws</th>
          </tr>
        </thead>
        <tbody>
          @for (r of computerRows; track r.key) {
            <tr>
              <th scope="row">{{ r.label }}</th>
              <td>{{ stats()[r.key].wins }}</td>
              <td>{{ stats()[r.key].losses }}</td>
              <td>{{ stats()[r.key].draws }}</td>
            </tr>
          }
        </tbody>
      </table>
      <table class="stats">
        <caption>
          Pass &amp; play
        </caption>
        <thead>
          <tr>
            <th scope="col"><span class="sr">Mode</span></th>
            <th scope="col">White</th>
            <th scope="col">Black</th>
            <th scope="col">Draws</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Wins</th>
            <td>{{ stats().passPlay.white }}</td>
            <td>{{ stats().passPlay.black }}</td>
            <td>{{ stats().passPlay.draws }}</td>
          </tr>
        </tbody>
      </table>
      <p class="note">Saved on this device. Online rooms keep their own score.</p>
    </div>
    <div kinDialogActions>
      <button kinButton type="button" color="primary" kinDialogClose>OK</button>
    </div>
  `,
  styles: `
    h2 {
      margin: 0;
      color: var(--heading);
    }
    .stats {
      width: 100%;
      table-layout: fixed;
      border-collapse: separate;
      border-spacing: 0 6px;
      margin-bottom: 8px;
    }
    caption {
      text-align: left;
      padding-bottom: 2px;
      color: var(--heading);
      font: 700 16px/1.3 var(--font-display);
    }
    th,
    td {
      padding: 7px 6px;
      text-align: center;
      color: var(--heading);
    }
    th:first-child {
      width: 32%;
    }
    thead th {
      padding-block: 0 2px;
      color: var(--muted);
      font-size: 13px;
      font-weight: 800;
    }
    tbody tr {
      background: var(--fill);
    }
    tbody th {
      padding-left: 14px;
      border-radius: 12px 0 0 12px;
      text-align: left;
      font-size: 15px;
      font-weight: 800;
    }
    tbody td {
      font-size: 20px;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
    }
    tbody td:last-child {
      border-radius: 0 12px 12px 0;
    }
    .note {
      margin: 4px 0 0;
      color: var(--muted);
      font-size: 13px;
    }
    .sr {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
})
export class StatsDialogComponent {
  protected readonly stats = inject(StatsService).stats;
  protected readonly computerRows = COMPUTER_ROWS;
}

/** Opens the stats dialog. */
export function openStatsDialog(dialog: KinDialog): KinDialogRef {
  return dialog.open(StatsDialogComponent, { ariaLabelledBy: 'chess-stats-title', size: 'sm' });
}
