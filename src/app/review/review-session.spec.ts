import type { SoundCue } from '../shared/sound.service';
import { ReviewSession } from './review-session';
import { FakeJudge, judgeMissed, legalMoves, lineOf, MISSED, mv, play } from './testing';

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('ReviewSession', () => {
  let engine: FakeJudge;
  let sounds: SoundCue[];

  beforeEach(() => {
    engine = new FakeJudge();
    sounds = [];
  });

  const review = (moves: string) =>
    new ReviewSession(play(moves).history(), 'w', engine, (cue) => sounds.push(cue));

  async function atMissedMate() {
    engine.judge = judgeMissed;
    const session = review(MISSED);
    await flush();
    session.showMoment(0);
    return session;
  }

  it('looks at every position, and then tells what it found', async () => {
    const session = review(MISSED);
    expect(session.stage()).toBe('loading');
    expect(session.progress()).toBe(0);
    session.showMoment(0); // nothing to show yet
    expect(session.stage()).toBe('loading');
    for (let i = 0; i < 8; i++) {
      expect(engine.analyses.length).toBe(i + 1);
      expect(engine.analyses[i].fen).toBe(session.gameAt(i).fen());
      expect(session.progress()).toBe(i / 8);
      engine.analyses[i].answer(judgeMissed(engine.analyses[i].fen));
      await flush();
    }
    expect(session.stage()).toBe('summary');
    expect(session.count('missed')).toBe(1);
    expect(session.faults()).toBe(1);
    expect(session.finished()).toBe(false);
  });

  it('a long game gets less time for each position', async () => {
    review('e2e4');
    expect(engine.analyses[0].time).toBe(250);
    // Pawns move in between, so that no repetition ends the game.
    const moves = [...'abcdegh'].flatMap((file) =>
      [2, 3].flatMap((rank) => [
        `${file}${rank}${file}${rank + 1}`,
        `${file}${9 - rank}${file}${8 - rank}`,
        ...['g1f3', 'g8f6', 'f3g1', 'f6g8'],
      ]),
    );
    review(moves.join(' '));
    expect(engine.analyses[1].time).toBe(Math.floor(20_000 / 85));
  });

  it('the position that ended the game is judged by the rules', async () => {
    engine.judge = judgeMissed;
    const session = review('e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7');
    await flush();
    expect(engine.analyses.length).toBe(7);
    expect(session.moments().map((m) => m.kind)).toEqual(['great']);
    session.showMoment(0);
    expect(session.step()).toBe('praise');
    expect(session.text()).toBe("Queen takes the pawn on f7. That's checkmate!");
    expect(session.ply()).toBe(7);
    expect(session.interactive()).toEqual([]);
  });

  it('a game of one move can be reviewed, and has no faults', async () => {
    engine.judge = judgeMissed;
    const session = review('e2e4');
    await flush();
    expect(session.stage()).toBe('summary');
    expect(session.moments()).toEqual([]);
    session.showMoment(0);
    expect(session.stage()).toBe('summary');
    session.showGame(1);
    expect(session.ply()).toBe(1);
  });

  describe('a moment', () => {
    it('asks from the position before the move', async () => {
      const session = await atMissedMate();
      expect(session.stage()).toBe('moment');
      expect(session.step()).toBe('asking');
      expect(session.ply()).toBe(6);
      expect(session.interactive()).toEqual(['w']);
      expect(session.text()).toBe('Queen to h4. But you had checkmate in one move here.');
      expect(session.arrows()).toEqual([{ from: 'h5', to: 'h4', tone: 'bad' }]);
    });

    it('the best move is right at once', async () => {
      const session = await atMissedMate();
      engine.analyses = [];
      session.tryMove(mv('h5f7'));
      expect(engine.analyses).toEqual([]);
      expect(session.step()).toBe('found');
      expect(session.text()).toBe("Queen takes the pawn on f7. That's checkmate!");
      expect(session.ply()).toBe(7);
      expect(session.arrows()).toEqual([{ from: 'h5', to: 'f7', tone: 'good' }]);
      expect(sounds).toEqual(['capture', 'correct']);
      session.next();
      expect(session.stage()).toBe('summary');
      expect(session.finished()).toBe(true);
      expect(session.foundCount()).toBe(1);
    });

    it('any other move is judged, and a wrong one taken back', async () => {
      const session = await atMissedMate();
      engine.judge = null;
      session.tryMove(mv('h5e5'));
      expect(session.step()).toBe('checking');
      expect(session.interactive()).toEqual([]);
      expect(session.ply()).toBe(7);
      expect(session.text()).toBe('Queen takes the pawn on e5 with check. Pip is looking at it…');
      expect(sounds).toEqual(['capture']); // no verdict yet
      expect(engine.analyses.at(-1)!.time).toBe(400);
      engine.analyses.at(-1)!.answer([lineOf('c6e5', 0.9)]);
      await flush();
      expect(session.step()).toBe('wrong');
      expect(sounds).toEqual(['capture', 'wrong']);
      expect(session.text()).toBe(
        'Queen takes the pawn on e5 with check. But Pip can take your queen, which is worth more.',
      );
      expect(session.arrows()).toEqual([{ from: 'c6', to: 'e5', tone: 'bad' }]);
      session.tryAgain();
      expect(session.step()).toBe('asking');
      expect(session.ply()).toBe(6);
    });

    it('the move that was played is no answer', async () => {
      const session = await atMissedMate();
      session.tryMove(mv('h5h4'));
      expect(session.step()).toBe('asking');
      expect(session.ply()).toBe(6);
      expect(session.text()).toBe('That is what you played. Look for another move.');
      expect(sounds).toEqual(['wrong']);
    });

    it('another move that is as good is right as well', async () => {
      const session = await atMissedMate();
      engine.judge = null;
      session.tryMove(mv('c4f7'));
      engine.analyses.at(-1)!.answer([lineOf('e8e7', 0, -1)]);
      await flush();
      expect(session.step()).toBe('found');
      expect(sounds).toEqual(['capture', 'correct']);
    });

    it('Show me gives it away, and it no longer counts as found', async () => {
      const session = await atMissedMate();
      session.showMe();
      expect(session.step()).toBe('shown');
      expect(sounds).toEqual([]);
      expect(session.text()).toBe("Queen takes the pawn on f7. That's checkmate!");
      expect(session.arrows().map((a) => a.from + a.to)).toEqual(['h5h4', 'h5f7']);
      session.showMoment(0);
      session.tryMove(mv('h5f7'));
      expect(session.foundCount()).toBe(0);
    });

    it('Show me while a try is judged: the late answer is ignored', async () => {
      const session = await atMissedMate();
      engine.judge = null;
      session.tryMove(mv('h5e5'));
      const late = engine.analyses.at(-1)!;
      session.showMe();
      expect(engine.cancelled).toBe(1);
      late.answer([lineOf('c6e5', 0.9)]);
      await flush();
      expect(session.step()).toBe('shown');
    });

    it('an engine that fails asks for the move again', async () => {
      const session = await atMissedMate();
      engine.judge = null;
      session.tryMove(mv('h5e5'));
      engine.analyses.at(-1)!.fail();
      await flush();
      expect(session.step()).toBe('asking');
      expect(session.ply()).toBe(6);
      expect(session.text()).toContain("Couldn't check that move");
    });

    it('a try that ends the game needs no engine', async () => {
      // Two ways to mate; the engine names the other one.
      engine.judge = (fen) =>
        fen.startsWith('r1bqkb1r/pppp1ppp/2n2n2/4p2Q')
          ? [lineOf('c4f7', 1, 2), lineOf('h5e5', 0.6)]
          : judgeMissed(fen);
      const session = review(MISSED);
      await flush();
      session.showMoment(0);
      engine.analyses = [];
      session.tryMove(mv('h5f7'));
      await flush();
      expect(engine.analyses).toEqual([]);
      expect(session.step()).toBe('found');
      expect(session.text()).toBe("Queen takes the pawn on f7. That's checkmate!");
    });

    it('Back goes to the summary from the first one', async () => {
      const session = await atMissedMate();
      session.back();
      expect(session.stage()).toBe('summary');
      expect(session.finished()).toBe(false);
      expect(session.ply()).toBe(7);
    });
  });

  it('the whole game, step by step, with its moments marked', async () => {
    engine.judge = judgeMissed;
    const session = review(MISSED);
    await flush();
    session.showGame(0);
    expect(session.ply()).toBe(0);
    expect(session.momentHere()).toBeUndefined();
    session.showGame(1);
    expect(sounds).toEqual(['move-white']);
    session.showGame(7);
    expect(session.momentHere()).toBe(session.moments()[0]);
    expect(session.whatHappenedHere()).toContain('checkmate in one move');
    session.showGame(8);
    expect(session.ply()).toBe(7);
  });

  describe('paused', () => {
    it('while it analyses: it goes on where it was', async () => {
      const session = review('e2e4 e7e5');
      engine.analyses[0].answer([lineOf('e2e4')]);
      await flush();
      expect(engine.analyses.length).toBe(2);
      session.pause();
      expect(engine.cancelled).toBe(1);
      engine.analyses[1].answer(null);
      await flush();
      expect(session.stage()).toBe('loading');
      session.resume();
      expect(engine.analyses.length).toBe(3);
      expect(engine.analyses[2].fen).toBe(engine.analyses[1].fen);
      session.resume(); // twice is once
      expect(engine.analyses.length).toBe(3);
    });

    it('while it judges a try: the move is asked for again', async () => {
      const session = await atMissedMate();
      engine.judge = null;
      session.tryMove(mv('h5e5'));
      session.pause();
      expect(session.step()).toBe('asking');
      expect(session.ply()).toBe(6);
    });
  });

  it('an engine that fails can be tried again from there', async () => {
    const session = review('e2e4 e7e5');
    engine.analyses[0].answer([lineOf('e2e4')]);
    await flush();
    engine.analyses[1].fail();
    await flush();
    expect(session.stage()).toBe('failed');
    engine.judge = (fen) => [lineOf(legalMoves(fen)[0])];
    session.retry();
    await flush();
    expect(session.stage()).toBe('summary');
    expect(engine.analyses.length).toBe(4);
  });

  it('nothing is heard of it once it is gone', async () => {
    const session = review('e2e4');
    session.dispose();
    expect(engine.cancelled).toBe(1);
    engine.analyses[0].answer([lineOf('e2e4')]);
    await flush();
    expect(engine.analyses.length).toBe(1);
  });
});
