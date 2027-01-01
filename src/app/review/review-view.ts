import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  viewChild,
} from '@angular/core';
import { ButtonComponent } from '@thehoperitual/ui/button';
import { CardComponent } from '@thehoperitual/ui/card';
import { IconComponent } from '@thehoperitual/ui/icon';
import { ProgressBarComponent } from '@thehoperitual/ui/progress';
import { BoardComponent } from '../board/board';
import { PlayerCardComponent } from '../shared/player-card';
import { MAX_MOMENTS, Moment, MOMENT_LABELS, MomentKind, roundOf } from './game-review';
import { MOMENT_ICONS } from './moment-icons';
import { capitalized, moveWords } from './move-words';
import { ReviewMovesComponent } from './review-moves';
import { ReviewSession } from './review-session';

interface Words {
  title: string;
  text: string;
  icon?: string;
  /** Of the icon and the title. */
  tone?: MomentKind | 'wrong' | 'found' | 'shown';
  /** What the player is to do, after `text`. */
  ask?: string;
}

interface Action {
  label: string;
  icon: string;
  run: () => void;
  primary?: boolean;
  /** Takes a whole row. */
  wide?: boolean;
  disabled?: boolean;
}

/** The review of a finished game, laid out like the game itself. */
@Component({
  selector: 'chess-review',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BoardComponent,
    PlayerCardComponent,
    CardComponent,
    ButtonComponent,
    IconComponent,
    ProgressBarComponent,
    ReviewMovesComponent,
  ],
  templateUrl: './review-view.html',
  styleUrl: './review-view.scss',
})
export class ReviewViewComponent {
  readonly session = input.required<ReviewSession>();
  /** False while a game is waiting behind the review. */
  readonly canStartNew = input(true);
  /** Back to the game on the board. */
  readonly leave = output<void>();
  readonly newGame = output<void>();

  private readonly injector = inject(Injector);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  /** Another moment is another board: its position is there at once. */
  protected readonly boardKey = computed(() => {
    const s = this.session();
    return s.stage() === 'moment' ? s.index() : s.stage() === 'game' ? 'game' : 'end';
  });
  protected readonly legalTargets = computed(() => {
    const game = this.session().game();
    return (square: string) => game.legalTargets(square);
  });
  protected readonly checkSquare = computed(() => {
    const game = this.session().game();
    return game.inCheck() ? game.kingSquare(game.turn()) : null;
  });
  protected readonly matedSquare = computed(() =>
    this.session().game().result()?.reason === 'checkmate' ? this.checkSquare() : null,
  );

  /** Where the player is in the review. */
  protected readonly where = computed(() => {
    const s = this.session();
    if (s.stage() === 'moment') return `Moment ${s.index() + 1} of ${s.moments().length}`;
    if (s.stage() === 'game' && s.ply() > 0) {
      return `Move ${Math.ceil(s.ply() / 2)} of ${Math.ceil(s.moves.length / 2)}`;
    }
    return '';
  });

  protected readonly words = computed<Words>(() => {
    const s = this.session();
    switch (s.stage()) {
      case 'loading':
        return {
          title: 'Pip is looking at your game…',
          text: 'Finding the moves that made the difference.',
        };
      case 'failed':
        return {
          title: "Couldn't review this game",
          text: 'The chess engine stopped before it was done.',
        };
      case 'summary':
        return this.summary();
      case 'moment':
        return this.momentWords();
      case 'game':
        return this.gameWords();
    }
  });

  /** The colours of the card. */
  protected readonly tone = computed(() => {
    const s = this.session();
    if (s.stage() !== 'moment') return '';
    if (s.step() === 'wrong') return 'bad';
    return s.step() === 'found' || s.step() === 'praise' ? 'good' : '';
  });

  protected readonly counts = computed(() => {
    const s = this.session();
    if (s.stage() !== 'summary' || !s.moments().length) return [];
    return (['great', 'missed', 'mistake'] as const).map((kind) => {
      const count = s.count(kind);
      return {
        kind,
        count,
        icon: MOMENT_ICONS[kind],
        label: MOMENT_LABELS[kind] + (count === 1 ? '' : 's'),
      };
    });
  });

  protected readonly actions = computed<Action[]>(() => {
    const s = this.session();
    switch (s.stage()) {
      case 'loading':
        return this.canStartNew()
          ? [{ label: 'Not now', icon: 'close', run: () => this.leave.emit() }, this.goOn(false)]
          : [{ ...this.goOn(false), wide: true }];
      case 'failed':
        return [
          { label: 'Close', icon: 'close', run: () => this.leave.emit() },
          { label: 'Try again', icon: 'refresh', run: () => s.retry(), primary: true },
        ];
      case 'summary': {
        const done = s.finished() || !s.moments().length;
        const start: Action = {
          label: s.finished() ? 'Again' : 'Start',
          icon: s.finished() ? 'replay' : 'play_arrow',
          run: () => s.showMoment(0),
          primary: !s.finished(),
          wide: true,
        };
        return [
          ...(s.moments().length ? [start] : []),
          { label: 'Whole game', icon: 'format_list_numbered', run: () => s.showGame(0) },
          this.goOn(done),
        ];
      }
      case 'moment': {
        const step = s.step();
        const wrong = step === 'wrong';
        const open = step === 'asking' || step === 'checking';
        const last = s.index() === s.moments().length - 1;
        // Back and Next stay in one place, whatever comes under them.
        const actions: Action[] = [
          { label: 'Back', icon: 'chevron_left', run: () => s.back() },
          {
            label: last ? 'Finish' : 'Next',
            icon: last ? 'flag' : 'chevron_right',
            run: () => s.next(),
            primary: !open && !wrong,
          },
        ];
        if (open || wrong) {
          actions.push({
            label: 'Show me',
            icon: 'lightbulb',
            run: () => s.showMe(),
            wide: !wrong,
          });
        }
        if (wrong) {
          actions.push({
            label: 'Try again',
            icon: 'replay',
            run: () => s.tryAgain(),
            primary: true,
          });
        }
        return actions;
      }
      case 'game': {
        const ply = s.ply();
        return [
          {
            label: 'Back',
            icon: 'chevron_left',
            run: () => s.showGame(ply - 1),
            disabled: ply === 0,
          },
          {
            label: 'Next',
            icon: 'chevron_right',
            run: () => s.showGame(ply + 1),
            disabled: ply === s.moves.length,
            primary: true,
          },
          { label: 'Summary', icon: 'arrow_upward', run: () => s.showSummary(), wide: true },
        ];
      }
    }
  });

  constructor() {
    // The button that opened the review is gone.
    afterNextRender(() => this.focusHeading());
  }

  protected act(action: Action): void {
    action.run();
    // Keyboard and screen reader users keep their place when the button they pressed goes away.
    afterNextRender(
      () => {
        if (document.activeElement === document.body) this.focusHeading();
      },
      { injector: this.injector },
    );
  }

  private focusHeading(): void {
    this.heading().nativeElement.focus({ preventScroll: true });
  }

  /** On to the next game, or back to the one that waits. */
  private goOn(primary: boolean): Action {
    return this.canStartNew()
      ? { label: 'New game', icon: 'restart_alt', run: () => this.newGame.emit(), primary }
      : { label: 'Back to game', icon: 'arrow_back', run: () => this.leave.emit(), primary };
  }

  private summary(): Words {
    const s = this.session();
    const count = s.moments().length;
    const faults = s.faults();
    const found = s.foundCount();
    if (!count) {
      return {
        title: 'No mistakes to show',
        text: 'None of your moves gave much away. Step through the whole game to see it again.',
      };
    }
    if (s.finished()) {
      const text = !faults
        ? 'No mistakes this time. Well played!'
        : found === faults
          ? 'You found every better move by yourself!'
          : `You found ${found} of ${faults} better ${faults === 1 ? 'move' : 'moves'} by yourself.`;
      return { title: 'Review done', text };
    }
    if (!faults) return { title: 'No mistakes this time', text: 'Here is what you did best.' };
    if (count === 1) {
      return { title: 'One moment to look at', text: 'It made the most difference.' };
    }
    return {
      title: `${count} moments to look at`,
      text:
        count === MAX_MOMENTS
          ? 'These made the most difference in your game.'
          : 'They made the difference in your game.',
    };
  }

  private momentWords(): Words {
    const s = this.session();
    const moment = s.moment()!;
    const text = s.text();
    switch (s.step()) {
      case 'praise':
        return { ...this.titled(moment), text };
      case 'asking':
        return {
          ...this.titled(moment),
          text,
          ask: moment.missedMate ? 'Can you find it?' : 'Can you find a better move?',
        };
      case 'checking':
        return { title: 'Let me see…', text };
      case 'wrong':
        return { title: 'Not quite', text, icon: 'close', tone: 'wrong' };
      case 'found':
        return { title: 'You found it!', text, icon: 'check', tone: 'found' };
      case 'shown':
        return { title: 'The better move', text, icon: 'lightbulb', tone: 'shown' };
    }
  }

  private gameWords(): Words {
    const s = this.session();
    const moment = s.momentHere();
    if (moment) return { ...this.titled(moment), text: s.whatHappenedHere() };
    const last = s.game().lastMove();
    if (!last) return { title: 'The start', text: 'Pick a move, or step through.' };
    return {
      title: `${last.color === s.player ? 'You' : 'Pip'} · move ${roundOf(s.ply() - 1)}`,
      text: `${capitalized(moveWords(last))}.`,
    };
  }

  private titled(moment: Moment) {
    return {
      title: `${MOMENT_LABELS[moment.kind]} · move ${roundOf(moment.ply)}`,
      icon: MOMENT_ICONS[moment.kind],
      tone: moment.kind,
    };
  }
}
