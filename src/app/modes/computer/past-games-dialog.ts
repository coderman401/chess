import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ButtonComponent } from '@thehoperitual/ui/button';
import {
  KIN_DIALOG_DATA,
  KinDialog,
  KinDialogCloseDirective,
  KinDialogContentComponent,
  KinDialogHeaderComponent,
} from '@thehoperitual/ui/dialog';
import { firstValueFrom } from 'rxjs';
import { DIFFICULTIES } from '../../engine/difficulty';
import { describeResult } from '../../shared/result-toast';
import { MAX_PAST_GAMES, PastGame } from './past-games';

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** The day of `at` as seen from `now`: `Today`, `Yesterday`, `28 Dec`, or `28 Dec 2025`. */
export function dayOf(at: Date, now: Date): string {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (at.toDateString() === now.toDateString()) return 'Today';
  if (at.toDateString() === yesterday.toDateString()) return 'Yesterday';
  const day = `${at.getDate()} ${MONTHS[at.getMonth()]}`;
  return at.getFullYear() === now.getFullYear() ? day : `${day} ${at.getFullYear()}`;
}

/** The latest finished games, each with a button to review it. Closes with the one picked. */
@Component({
  selector: 'chess-past-games-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ButtonComponent,
    KinDialogHeaderComponent,
    KinDialogContentComponent,
    KinDialogCloseDirective,
  ],
  template: `
    <h2 kinDialogTitle [showCloseIcon]="true" id="chess-past-title" class="display">Past games</h2>
    <div kinDialogContent>
      @if (rows.length) {
        <ul>
          @for (r of rows; track $index) {
            <li>
              <div>
                <p [class]="'title display ' + r.tone">{{ r.title }}</p>
                <p class="text">{{ r.text }}</p>
                <p class="note">{{ r.details }}</p>
              </div>
              <button
                kinButton
                type="button"
                size="sm"
                color="primary"
                [attr.aria-label]="'Review: ' + r.title + ', ' + r.details"
                [kinDialogClose]="r.game"
              >
                Review
              </button>
            </li>
          }
        </ul>
        <p class="note">Your last {{ max }} games against Pip stay in this browser.</p>
      } @else {
        <p class="text">Finish a game against Pip and you can review it here.</p>
      }
    </div>
  `,
  styles: `
    h2 {
      margin: 0;
      color: var(--heading);
    }
    ul {
      display: grid;
      gap: 8px;
      margin: 0 0 12px;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 14px;
      border-radius: var(--r-sm);
      background: var(--fill);
    }
    button {
      flex: none;
    }
    p {
      margin: 0;
      line-height: 1.3;
    }
    .title {
      color: var(--heading);
      font-size: 17px;
      font-weight: 700;
    }
    .title.win {
      color: var(--gain);
    }
    .title.lose {
      color: var(--loss);
    }
    .text {
      color: var(--ink);
      font-size: 15px;
      font-weight: 700;
    }
    .note {
      color: var(--muted);
      font-size: 13px;
      font-weight: 700;
    }
  `,
})
export class PastGamesDialogComponent {
  protected readonly max = MAX_PAST_GAMES;
  protected readonly rows = (inject(KIN_DIALOG_DATA) as PastGame[]).map((game) => {
    const rounds = Math.ceil(game.moves.length / 2);
    return {
      game,
      ...describeResult(game.result, 'w'),
      details: [
        DIFFICULTIES[game.difficulty].label,
        `${rounds} ${rounds === 1 ? 'move' : 'moves'}`,
        ...(game.playedAt ? [dayOf(game.playedAt, new Date())] : []),
      ].join(' · '),
    };
  });
}

/** Shows `games`; resolves with the one to review, if any. */
export async function openPastGames(
  dialog: KinDialog,
  games: PastGame[],
): Promise<PastGame | null> {
  const ref = dialog.open<PastGamesDialogComponent, PastGame[], PastGame>(
    PastGamesDialogComponent,
    { ariaLabelledBy: 'chess-past-title', size: 'sm', data: games },
  );
  return (await firstValueFrom(ref.afterClosed(), { defaultValue: undefined })) || null;
}
