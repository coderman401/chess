import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { BoardComponent } from '../board/board';
import { ReviewSession } from './review-session';
import { ReviewViewComponent } from './review-view';
import { FakeJudge, judgeMissed, lineOf, MISSED, mv, play } from './testing';

const flush = () => new Promise((r) => setTimeout(r, 0));

/** As in `MISSED`, and 2. Bc4 is the only good move: a great one. */
function judgeBoth(fen: string) {
  return fen === play('e2e4 e7e5').fen()
    ? [lineOf('f1c4', 0.5), lineOf('a2a3', 0.2)]
    : judgeMissed(fen);
}

describe('ReviewViewComponent', () => {
  let engine: FakeJudge;
  let fixture: ComponentFixture<ReviewViewComponent>;
  let el: HTMLElement;
  let session: ReviewSession;
  let left: number;
  let started: number;

  async function open(moves = `${MISSED} d7d5`, { canStartNew = true } = {}) {
    session = new ReviewSession(play(moves).history(), 'w', engine, () => {});
    fixture = TestBed.createComponent(ReviewViewComponent);
    fixture.componentRef.setInput('session', session);
    fixture.componentRef.setInput('canStartNew', canStartNew);
    left = started = 0;
    fixture.componentInstance.leave.subscribe(() => left++);
    fixture.componentInstance.newGame.subscribe(() => started++);
    el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    await settle();
  }
  async function settle() {
    await flush();
    await fixture.whenStable();
  }
  const text = (testid: string) =>
    el.querySelector(`[data-testid="${testid}"]`)?.textContent?.replace(/\s+/g, ' ').trim();
  const buttons = () => [...el.querySelectorAll<HTMLButtonElement>('.buttons button')];
  const labels = () => buttons().map((b) => b.querySelector('.btn-label')!.textContent!.trim());
  const button = (label: string) => buttons()[labels().indexOf(label)];
  async function press(label: string) {
    button(label).click();
    await settle();
  }
  const board = () =>
    fixture.debugElement.query(By.directive(BoardComponent)).componentInstance as BoardComponent;

  beforeEach(() => {
    engine = new FakeJudge();
    engine.judge = judgeBoth;
  });
  afterEach(() => {
    session.dispose();
    fixture.destroy();
  });

  it('shows how far Pip is', async () => {
    engine.judge = null;
    await open();
    expect(text('words')).toContain('Pip is looking at your game…');
    expect(el.querySelector('kin-progress-bar')).not.toBeNull();
    expect(labels()).toEqual(['Not now', 'New game']);
    expect(document.activeElement?.textContent).toBe('Game review');
    await press('Not now');
    expect(left).toBe(1);
  });

  it('from the summary to the last moment, and on to a new game', async () => {
    await open();
    expect(text('words')).toContain('2 moments to look at');
    const counts = el.querySelector('.counts')!.textContent!.replace(/\s+/g, ' ');
    expect(counts).toContain('1 Great move');
    expect(counts).toContain('1 Missed chance');
    expect(counts).toContain('0 Mistakes');

    await press('Start');
    expect(text('where')).toBe('Moment 1 of 2');
    expect(text('words')).toContain('Great move · move 2');
    expect(board().arrows()).toEqual([{ from: 'f1', to: 'c4', tone: 'good' }]);
    expect(board().interactive()).toEqual([]);
    expect(labels()).toEqual(['Back', 'Next']);

    await press('Next');
    expect(text('words')).toContain('Missed chance · move 4');
    expect(text('words')).toContain('But you had checkmate in one move here. Can you find it?');
    expect(board().interactive()).toEqual(['w']);
    expect(labels()).toEqual(['Back', 'Finish', 'Show me']);

    engine.judge = () => [lineOf('c6e5', 0.9)];
    board().move.emit(mv('h5e5'));
    await settle();
    expect(text('words')).toContain('Not quite');
    expect(labels()).toEqual(['Back', 'Finish', 'Show me', 'Try again']);
    await press('Try again');
    board().move.emit(mv('h5f7'));
    await settle();
    expect(text('words')).toContain("You found it! Queen takes the pawn on f7. That's checkmate!");

    await press('Finish');
    expect(text('words')).toContain('Review done You found every better move by yourself!');
    expect(labels()).toEqual(['Again', 'Whole game', 'New game']);
    await press('New game');
    expect(started).toBe(1);
  });

  it('Show me draws the better move', async () => {
    await open();
    session.showMoment(1);
    await settle();
    await press('Show me');
    expect(text('words')).toContain('The better move');
    expect(
      board()
        .arrows()
        .map((a) => a.to),
    ).toEqual(['h4', 'f7']);
    expect(board().interactive()).toEqual([]);
  });

  it('the whole game can be stepped through or picked from', async () => {
    await open();
    await press('Whole game');
    expect(text('words')).toContain('The start');
    expect(button('Back').disabled).toBe(true);
    await press('Next');
    expect(text('words')).toBe('You · move 1 Pawn to e4.');
    expect(text('where')).toBe('Move 1 of 4');

    const moves = [...el.querySelectorAll<HTMLButtonElement>('chess-review-moves button')];
    expect(moves.length).toBe(8);
    expect(moves[6].getAttribute('aria-label')).toBe('Move 4, White queen to h4, Missed chance');
    moves[6].click();
    await settle();
    expect(text('words')).toContain('Missed chance · move 4');
    expect(el.querySelector('chess-review-moves .selected')?.textContent).toContain('h4');
    await press('Next');
    expect(text('words')).toBe('Pip · move 4 Pawn to d5.');
    expect(button('Next').disabled).toBe(true);
    await press('Summary');
    expect(text('words')).toContain('2 moments to look at');
  });

  it('keeps the focus when the button that was pressed goes away', async () => {
    await open();
    button('Start').focus();
    await press('Start');
    expect(document.activeElement?.textContent).toBe('Game review');
  });

  it('a game without faults says so', async () => {
    engine.judge = judgeMissed;
    await open('e2e4 e7e5');
    expect(text('words')).toContain('No mistakes to show');
    expect(el.querySelector('.counts')).toBeNull();
    expect(labels()).toEqual(['Whole game', 'New game']);
  });

  it('a failing engine offers to try again', async () => {
    engine.judge = null;
    await open();
    engine.analyses[0].fail();
    await settle();
    expect(text('words')).toContain("Couldn't review this game");
    expect(labels()).toEqual(['Close', 'Try again']);
    engine.judge = judgeBoth;
    await press('Try again');
    expect(text('words')).toContain('2 moments to look at');
  });

  it('offers the way back to a game that waits, not a new one', async () => {
    await open(undefined, { canStartNew: false });
    expect(labels()).toEqual(['Start', 'Whole game', 'Back to game']);
    await press('Back to game');
    expect(left).toBe(1);
  });

  it('no notation is left in the review', async () => {
    await open();
    const notation = /\b[KQRBN]?[a-h]?x?[a-h][1-8][+#]|\b[KQRBN]x?[a-h][1-8]\b|O-O/;
    const check = () => expect(el.querySelector('.side')!.textContent).not.toMatch(notation);
    check();
    for (let i = 0; i < session.moments().length; i++) {
      session.showMoment(i);
      await settle();
      check();
      session.showMe();
      await settle();
      check();
    }
    for (let ply = 0; ply <= session.moves.length; ply++) {
      session.showGame(ply);
      await settle();
      check();
    }
  });
});
