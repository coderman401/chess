import { TestBed } from '@angular/core/testing';
import { Color, GameResult, ResultReason } from '../chess/types';
import { describeResult, RESULT_TOAST_MS, ResultToastComponent } from './result-toast';

const REASONS: ResultReason[] = [
  'checkmate',
  'stalemate',
  'threefold',
  'fifty-move',
  'insufficient',
  'timeout',
  'timeout-insufficient',
  'resigned',
  'draw-agreed',
  'abandoned',
  'left',
];
const DRAW_REASONS: ResultReason[] = [
  'stalemate',
  'threefold',
  'fifty-move',
  'insufficient',
  'timeout-insufficient',
  'draw-agreed',
];
const PERSPECTIVES: (Color | null)[] = ['w', 'b', null];

describe('describeResult', () => {
  it('returns a non-empty title and text for every reason, winner and perspective', () => {
    for (const reason of REASONS) {
      for (const winner of ['w', 'b', null] as (Color | null)[]) {
        for (const perspective of PERSPECTIVES) {
          const d = describeResult({ reason, winner }, perspective);
          expect(d.title.trim(), `${reason}/${winner}/${perspective}`).not.toBe('');
          expect(d.text.trim(), `${reason}/${winner}/${perspective}`).not.toBe('');
          expect(['win', 'lose', 'draw']).toContain(d.tone);
        }
      }
    }
  });

  it('uses the win tone for the winner, lose for the loser, draw when nobody wins', () => {
    for (const reason of REASONS.filter((r) => !DRAW_REASONS.includes(r))) {
      expect(describeResult({ reason, winner: 'w' }, 'w').tone).toBe('win');
      expect(describeResult({ reason, winner: 'w' }, 'b').tone).toBe('lose');
      expect(describeResult({ reason, winner: 'b' }, 'b').tone).toBe('win');
      expect(describeResult({ reason, winner: 'b' }, 'w').tone).toBe('lose');
    }
    for (const reason of DRAW_REASONS) {
      for (const p of PERSPECTIVES) {
        expect(describeResult({ reason, winner: null }, p).tone).toBe('draw');
      }
    }
  });

  it('describes checkmate from each side', () => {
    expect(describeResult({ reason: 'checkmate', winner: 'w' }, 'w')).toEqual({
      tone: 'win',
      title: 'You won!',
      text: 'Checkmate',
    });
    expect(describeResult({ reason: 'checkmate', winner: 'w' }, 'b')).toEqual({
      tone: 'lose',
      title: 'You lost',
      text: 'Checkmate',
    });
  });

  it('names the winning colour in neutral (Pass & play) perspective', () => {
    expect(describeResult({ reason: 'checkmate', winner: 'w' }, null)).toEqual({
      tone: 'win',
      title: 'White wins',
      text: 'Checkmate',
    });
    expect(describeResult({ reason: 'checkmate', winner: 'b' }, null).title).toBe('Black wins');
    expect(describeResult({ reason: 'stalemate', winner: null }, null)).toEqual({
      tone: 'draw',
      title: 'Draw',
      text: 'Stalemate',
    });
    expect(describeResult({ reason: 'resigned', winner: 'b' }, null).text).toBe('White resigned');
  });

  it('uses the reason labels from the spec', () => {
    const text = (reason: ResultReason, winner: Color | null = null) =>
      describeResult({ reason, winner }, 'w').text;
    expect(text('stalemate')).toBe('Stalemate');
    expect(text('threefold')).toBe('Threefold repetition');
    expect(text('fifty-move')).toBe('50-move rule');
    expect(text('insufficient')).toBe('Insufficient material');
    expect(text('draw-agreed')).toBe('Draw agreed');
    expect(text('timeout', 'w')).toBe('Out of time');
    expect(text('timeout', 'b')).toBe('Out of time');
  });

  it('calls a timeout without mating material a draw', () => {
    expect(describeResult({ reason: 'timeout-insufficient', winner: null }, 'b')).toEqual({
      tone: 'draw',
      title: 'Draw',
      text: 'Out of time, but no mating material',
    });
  });

  it('describes resigning from each side', () => {
    expect(describeResult({ reason: 'resigned', winner: 'w' }, 'w').text).toBe(
      'Your opponent resigned',
    );
    expect(describeResult({ reason: 'resigned', winner: 'w' }, 'b')).toEqual({
      tone: 'lose',
      title: 'You lost',
      text: 'You resigned',
    });
  });

  it('tells the remaining player their friend left or disconnected', () => {
    expect(describeResult({ reason: 'left', winner: 'b' }, 'b')).toEqual({
      tone: 'win',
      title: 'Your friend left',
      text: 'You win',
    });
    expect(describeResult({ reason: 'abandoned', winner: 'w' }, 'w')).toEqual({
      tone: 'win',
      title: 'Your friend disconnected',
      text: 'You win',
    });
    expect(describeResult({ reason: 'abandoned', winner: 'w' }, 'b')).toEqual({
      tone: 'lose',
      title: 'You lost',
      text: 'You were disconnected too long',
    });
  });
});

describe('ResultToastComponent', () => {
  async function render(result: GameResult | null, perspective: Color | null) {
    const fixture = TestBed.createComponent(ResultToastComponent);
    fixture.componentRef.setInput('result', result);
    fixture.componentRef.setInput('perspective', perspective);
    await fixture.whenStable();
    return fixture;
  }
  const toastOf = (f: { nativeElement: unknown }) =>
    (f.nativeElement as HTMLElement).querySelector('.toast');

  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

  async function advance(f: { whenStable: () => Promise<unknown> }, ms: number) {
    await vi.advanceTimersByTimeAsync(ms);
    await f.whenStable();
  }

  it('renders nothing without a result', async () => {
    const fixture = await render(null, 'w');
    expect(toastOf(fixture)).toBeNull();
  });

  it('shows the title, text and tone, with no button', async () => {
    const fixture = await render({ reason: 'checkmate', winner: 'w' }, 'w');
    const toast = toastOf(fixture)!;
    expect(toast.classList).toContain('toast--win');
    expect(toast.textContent).toContain('You won!');
    expect(toast.textContent).toContain('Checkmate');
    expect((fixture.nativeElement as HTMLElement).querySelector('button')).toBeNull();
  });

  it('clears itself after 3 seconds and emits cleared once', async () => {
    const fixture = await render({ reason: 'checkmate', winner: 'w' }, 'w');
    let cleared = 0;
    fixture.componentInstance.cleared.subscribe(() => cleared++);
    expect(RESULT_TOAST_MS).toBe(3000);
    await advance(fixture, 2_999);
    expect(toastOf(fixture)).not.toBeNull();
    expect(cleared).toBe(0);
    await advance(fixture, 1);
    expect(toastOf(fixture)).toBeNull();
    expect(cleared).toBe(1);
    await advance(fixture, 10_000);
    expect(cleared).toBe(1);
  });

  it('counts down 3, 2, 1 next to the label, with a progress bar', async () => {
    const fixture = await render({ reason: 'checkmate', winner: 'w' }, 'w');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.countdown')).toBeNull(); // only with a label
    fixture.componentRef.setInput('countdownLabel', 'Next game in');
    await advance(fixture, 0);
    const text = () => el.querySelector('.countdown')?.textContent?.trim();
    expect(text()).toBe('Next game in 3');
    expect(el.querySelector('.bar .fill')).not.toBeNull();
    await advance(fixture, 1_000);
    expect(text()).toBe('Next game in 2');
    await advance(fixture, 1_000);
    expect(text()).toBe('Next game in 1');
  });

  it('does not restart for a new object holding the same result', async () => {
    const fixture = await render({ reason: 'checkmate', winner: 'w' }, 'w');
    let cleared = 0;
    fixture.componentInstance.cleared.subscribe(() => cleared++);
    await advance(fixture, 2_000);
    fixture.componentRef.setInput('result', { reason: 'checkmate', winner: 'w' });
    await advance(fixture, 1_100);
    expect(cleared).toBe(1);
    expect(toastOf(fixture)).toBeNull();
  });

  it('never emits if the result goes away first, and shows again for the next result', async () => {
    const fixture = await render({ reason: 'checkmate', winner: 'w' }, 'w');
    let cleared = 0;
    fixture.componentInstance.cleared.subscribe(() => cleared++);
    await advance(fixture, 1_000);
    fixture.componentRef.setInput('result', null);
    await advance(fixture, 5_000);
    expect(cleared).toBe(0);

    fixture.componentRef.setInput('result', { reason: 'stalemate', winner: null });
    await advance(fixture, 0);
    expect(toastOf(fixture)?.textContent).toContain('Draw');
    await advance(fixture, 3_000);
    expect(cleared).toBe(1);
  });
});
