import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BoardArrow } from './arrows';
import { BoardComponent } from './board';
import { Color, MoveInput } from '../chess/types';
import { SoundService } from '../shared/sound.service';
import { BREAK_MS, BURST_MS } from './broken-king';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function targetsFrom(map: Record<string, string[]>) {
  return (sq: string) => map[sq] ?? [];
}

describe('BoardComponent', () => {
  let fixture: ComponentFixture<BoardComponent>;
  let el: HTMLElement;
  let moves: MoveInput[];

  async function setup(inputs: {
    fen?: string;
    orientation?: Color;
    interactive?: Color[];
    legalTargets?: (sq: string) => string[];
    lastMove?: { from: string; to: string } | null;
    checkSquare?: string | null;
    matedSquare?: string | null;
    rotateTop?: boolean;
    arrows?: BoardArrow[];
  }) {
    fixture = TestBed.createComponent(BoardComponent);
    moves = [];
    fixture.componentInstance.move.subscribe((m) => moves.push(m));
    fixture.componentRef.setInput('fen', inputs.fen ?? START);
    for (const [k, v] of Object.entries(inputs)) {
      if (k !== 'fen') fixture.componentRef.setInput(k, v);
    }
    await fixture.whenStable();
    el = fixture.nativeElement as HTMLElement;
  }

  const cell = (sq: string) => el.querySelector<HTMLElement>(`[data-square="${sq}"]`)!;

  async function click(sq: string) {
    cell(sq).click();
    await fixture.whenStable();
  }

  it('renders 64 squares and 32 pieces from the start fen', async () => {
    await setup({});
    expect(el.querySelectorAll('[data-square]').length).toBe(64);
    expect(el.querySelectorAll('.piece').length).toBe(32);
    expect(cell('e1').querySelector('.piece')?.getAttribute('data-piece')).toBe('wK');
    expect(cell('d8').querySelector('.piece')?.getAttribute('data-piece')).toBe('bQ');
  });

  it('draws the moves to point out, and none otherwise', async () => {
    await setup({});
    expect(el.querySelector('.arrows')).toBeNull();
    fixture.componentRef.setInput('arrows', [
      { from: 'e2', to: 'e4', tone: 'bad' },
      { from: 'd2', to: 'd4', tone: 'good' },
    ]);
    await fixture.whenStable();
    const paths = [...el.querySelectorAll('.arrows path')];
    expect(paths.map((p) => p.classList.contains('good'))).toEqual([false, true]);
    expect(paths[0].getAttribute('transform')).toContain('translate(4.5 6.5)');
  });

  it('labels squares for assistive tech', async () => {
    await setup({});
    expect(cell('g1').getAttribute('aria-label')).toBe('g1, white knight');
    expect(cell('e7').getAttribute('aria-label')).toBe('e7, black pawn');
    expect(cell('e4').getAttribute('aria-label')).toBe('e4');
  });

  it('orients the board: white at the bottom by default, black when flipped', async () => {
    await setup({});
    let squares = [...el.querySelectorAll('[data-square]')].map((c) =>
      c.getAttribute('data-square'),
    );
    expect(squares[0]).toBe('a8');
    expect(squares[63]).toBe('h1');
    fixture.componentRef.setInput('orientation', 'b');
    await fixture.whenStable();
    squares = [...el.querySelectorAll('[data-square]')].map((c) => c.getAttribute('data-square'));
    expect(squares[0]).toBe('h1');
    expect(squares[63]).toBe('a8');
  });

  it('click e2 then e4 emits the move', async () => {
    await setup({ interactive: ['w'], legalTargets: targetsFrom({ e2: ['e3', 'e4'] }) });
    await click('e2');
    expect(cell('e2').classList).toContain('selected');
    expect(cell('e4').classList).toContain('target');
    expect(cell('e3').classList).toContain('target');
    await click('e4');
    expect(moves).toEqual([{ from: 'e2', to: 'e4' }]);
    expect(el.querySelector('.selected')).toBeNull();
  });

  it('clicking e2 when only black may move emits nothing', async () => {
    await setup({ interactive: ['b'], legalTargets: targetsFrom({ e2: ['e3', 'e4'] }) });
    await click('e2');
    expect(el.querySelector('.selected')).toBeNull();
    await click('e4');
    expect(moves).toEqual([]);
  });

  it('does not select pieces of the side not to move', async () => {
    await setup({ interactive: ['w', 'b'], legalTargets: targetsFrom({ e7: ['e5'] }) });
    await click('e7');
    expect(el.querySelector('.selected')).toBeNull();
  });

  it('tapping another own piece reselects; tapping an empty non-target square deselects', async () => {
    await setup({
      interactive: ['w'],
      legalTargets: targetsFrom({ e2: ['e4'], g1: ['f3', 'h3'] }),
    });
    await click('e2');
    await click('g1');
    expect(cell('g1').classList).toContain('selected');
    expect(cell('e2').classList).not.toContain('selected');
    expect(cell('f3').classList).toContain('target');
    expect(cell('e4').classList).not.toContain('target');
    await click('a5');
    expect(el.querySelector('.selected')).toBeNull();
    expect(moves).toEqual([]);
  });

  it('marks capture targets differently from empty targets', async () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    await setup({ fen, interactive: ['w'], legalTargets: targetsFrom({ e4: ['d5', 'e5'] }) });
    await click('e4');
    expect(cell('d5').classList).toContain('capture');
    expect(cell('e5').classList).not.toContain('capture');
    expect(cell('e5').classList).toContain('target');
  });

  it('highlights check, but not the last move (only the selected square is tinted)', async () => {
    await setup({ lastMove: { from: 'e2', to: 'e4' }, checkSquare: 'e8' });
    expect(cell('e2').classList).not.toContain('last');
    expect(cell('e4').classList).not.toContain('last');
    expect(el.querySelector('.last')).toBeNull();
    expect(cell('e8').classList).toContain('check');
    expect(el.querySelectorAll('.check').length).toBe(1);
  });

  it('a pawn reaching the last rank opens the picker and emits the chosen promotion', async () => {
    await setup({
      fen: 'k7/4P3/8/8/8/8/8/4K3 w - - 0 1',
      interactive: ['w'],
      legalTargets: targetsFrom({ e7: ['e8'] }),
    });
    await click('e7');
    await click('e8');
    expect(moves).toEqual([]);
    const picker = el.querySelector('chess-promotion-picker');
    expect(picker).not.toBeNull();
    expect(picker!.querySelectorAll('button[data-promo]').length).toBe(4);
    picker!.querySelector<HTMLElement>('button[data-promo="n"]')!.click();
    await fixture.whenStable();
    expect(moves).toEqual([{ from: 'e7', to: 'e8', promotion: 'n' }]);
    expect(el.querySelector('chess-promotion-picker')).toBeNull();
  });

  it('cancelling the promotion picker emits nothing', async () => {
    await setup({
      fen: 'k7/8/8/8/8/8/3p4/7K b - - 0 1',
      interactive: ['b'],
      legalTargets: targetsFrom({ d2: ['d1'] }),
    });
    await click('d2');
    await click('d1');
    const picker = el.querySelector('chess-promotion-picker')!;
    picker
      .querySelector<HTMLElement>('button[data-promo="q"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(el.querySelector('chess-promotion-picker')).toBeNull();
    expect(moves).toEqual([]);
  });

  it('closes an open promotion picker when the side loses interactivity, and emits nothing', async () => {
    await setup({
      fen: 'k7/4P3/8/8/8/8/8/4K3 w - - 0 1',
      interactive: ['w'],
      legalTargets: targetsFrom({ e7: ['e8'] }),
    });
    await click('e7');
    await click('e8');
    const btn = el.querySelector<HTMLElement>('chess-promotion-picker button[data-promo="q"]')!;
    fixture.componentRef.setInput('interactive', []);
    await fixture.whenStable();
    expect(el.querySelector('chess-promotion-picker')).toBeNull();
    btn.click(); // a stale button (already detached) must not emit either
    await fixture.whenStable();
    expect(moves).toEqual([]);
  });

  it('clicking the backdrop cancels the promotion picker', async () => {
    await setup({
      fen: 'k7/4P3/8/8/8/8/8/4K3 w - - 0 1',
      interactive: ['w'],
      legalTargets: targetsFrom({ e7: ['e8'] }),
    });
    await click('e7');
    await click('e8');
    const picker = el.querySelector('chess-promotion-picker')!;
    expect(picker.getAttribute('aria-modal')).toBe('true');
    el.querySelector<HTMLElement>('.backdrop')!.click();
    await fixture.whenStable();
    expect(el.querySelector('chess-promotion-picker')).toBeNull();
    expect(moves).toEqual([]);
  });

  it('promotion picker wraps Tab focus inside its choices', async () => {
    await setup({
      fen: 'k7/4P3/8/8/8/8/8/4K3 w - - 0 1',
      interactive: ['w'],
      legalTargets: targetsFrom({ e7: ['e8'] }),
    });
    await click('e7');
    await click('e8');
    const buttons = [...el.querySelectorAll<HTMLElement>('chess-promotion-picker button')];
    buttons[3].focus();
    buttons[3].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(buttons[0]);
    buttons[0].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(buttons[3]);
  });

  it('with rotateTop and orientation w, black pieces are rotated and white are not', async () => {
    await setup({ rotateTop: true });
    const black = [...el.querySelectorAll('.piece[data-piece^="b"]')];
    const white = [...el.querySelectorAll('.piece[data-piece^="w"]')];
    expect(black.length).toBe(16);
    expect(black.every((p) => p.classList.contains('rotated'))).toBe(true);
    expect(white.some((p) => p.classList.contains('rotated'))).toBe(false);
    // the shadow layer is never rotated; for rotated pieces it sits at the top edge (their base)
    expect(el.querySelectorAll('.shadow.rotated').length).toBe(0);
    for (const sq of ['a8', 'e8', 'h7']) {
      expect(cell(sq).querySelector('.shadow')!.classList).toContain('top');
    }
    for (const sq of ['a1', 'e1', 'h2']) {
      expect(cell(sq).querySelector('.shadow')!.classList).not.toContain('top');
    }
  });

  it('with rotateTop and orientation b, white pieces are the rotated ones', async () => {
    await setup({ rotateTop: true, orientation: 'b' });
    expect(el.querySelectorAll('.piece.rotated[data-piece^="w"]').length).toBe(16);
    expect(el.querySelectorAll('.piece.rotated[data-piece^="b"]').length).toBe(0);
    expect(el.querySelectorAll('.shadow.top').length).toBe(16);
    expect(cell('e1').querySelector('.shadow')!.classList).toContain('top');
  });

  it('nothing is rotated without rotateTop', async () => {
    await setup({});
    expect(el.querySelectorAll('.piece.rotated').length).toBe(0);
    expect(el.querySelectorAll('.shadow.top').length).toBe(0);
  });

  it('keyboard: arrows move the focus ring, Enter selects and moves', async () => {
    await setup({ interactive: ['w'], legalTargets: targetsFrom({ e2: ['e3', 'e4'] }) });
    const grid = el.querySelector<HTMLElement>('[role="grid"]')!;
    const key = async (k: string) => {
      grid.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
      await fixture.whenStable();
    };
    // exactly one cell is tabbable
    expect(el.querySelectorAll('[data-square][tabindex="0"]').length).toBe(1);
    cell('e2').focus();
    await fixture.whenStable();
    await key('Enter');
    expect(cell('e2').classList).toContain('selected');
    await key('ArrowUp');
    await key('ArrowUp');
    expect(cell('e4').getAttribute('tabindex')).toBe('0');
    expect(document.activeElement).toBe(cell('e4'));
    await key(' ');
    expect(moves).toEqual([{ from: 'e2', to: 'e4' }]);
  });

  it('drag and drop with pointer events emits the move', async () => {
    await setup({ interactive: ['w'], legalTargets: targetsFrom({ e2: ['e3', 'e4'] }) });
    const grid = el.querySelector<HTMLElement>('[role="grid"]')!;
    grid.getBoundingClientRect = () => new DOMRect(0, 0, 800, 800);
    const at = (sq: string) => {
      const file = sq.charCodeAt(0) - 97;
      const rank = Number(sq[1]);
      return { clientX: file * 100 + 50, clientY: (8 - rank) * 100 + 50 };
    };
    const fire = (target: Element, type: string, sq: string) =>
      target.dispatchEvent(
        new MouseEvent(type, { bubbles: true, button: 0, ...at(sq) }) as unknown as PointerEvent,
      );
    fire(cell('e2'), 'pointerdown', 'e2');
    fire(grid, 'pointermove', 'e3');
    await fixture.whenStable();
    expect(el.querySelector('.unit.dragging')).not.toBeNull();
    fire(grid, 'pointermove', 'e4');
    fire(grid, 'pointerup', 'e4');
    await fixture.whenStable();
    expect(moves).toEqual([{ from: 'e2', to: 'e4' }]);
    expect(el.querySelector('.unit.dragging')).toBeNull();
    // the click that follows a drag is not treated as a tap
    grid.click();
    await fixture.whenStable();
    expect(el.querySelector('.selected')).toBeNull();
  });

  it('a lostpointercapture from the touched piece (capture moving to the grid) does not cancel the drag', async () => {
    await setup({ interactive: ['w'], legalTargets: targetsFrom({ e2: ['e3', 'e4'] }) });
    const grid = el.querySelector<HTMLElement>('[role="grid"]')!;
    grid.getBoundingClientRect = () => new DOMRect(0, 0, 800, 800);
    const ev = (type: string, x: number, y: number) =>
      new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
    const unit = cell('e2').querySelector('.unit')!;
    unit.dispatchEvent(ev('pointerdown', 450, 650));
    grid.dispatchEvent(ev('pointermove', 450, 500));
    unit.dispatchEvent(ev('lostpointercapture', 450, 500));
    grid.dispatchEvent(ev('pointermove', 450, 450));
    grid.dispatchEvent(ev('pointerup', 450, 450)); // e4
    await fixture.whenStable();
    expect(moves).toEqual([{ from: 'e2', to: 'e4' }]);
  });

  it('dropping on an illegal square emits nothing', async () => {
    await setup({ interactive: ['w'], legalTargets: targetsFrom({ e2: ['e3', 'e4'] }) });
    const grid = el.querySelector<HTMLElement>('[role="grid"]')!;
    grid.getBoundingClientRect = () => new DOMRect(0, 0, 800, 800);
    const ev = (type: string, x: number, y: number) =>
      new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
    cell('e2').dispatchEvent(ev('pointerdown', 450, 650));
    grid.dispatchEvent(ev('pointermove', 450, 350));
    grid.dispatchEvent(ev('pointerup', 450, 350)); // e5
    await fixture.whenStable();
    expect(moves).toEqual([]);
  });

  it('pointercancel clears an active drag and emits nothing', async () => {
    await setup({ interactive: ['w'], legalTargets: targetsFrom({ e2: ['e3', 'e4'] }) });
    const grid = el.querySelector<HTMLElement>('[role="grid"]')!;
    grid.getBoundingClientRect = () => new DOMRect(0, 0, 800, 800);
    const ev = (type: string, x: number, y: number) =>
      new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
    cell('e2').dispatchEvent(ev('pointerdown', 450, 650));
    grid.dispatchEvent(ev('pointermove', 450, 450));
    await fixture.whenStable();
    expect(el.querySelector('.unit.dragging')).not.toBeNull();
    grid.dispatchEvent(ev('pointercancel', 450, 450));
    await fixture.whenStable();
    expect(el.querySelector('.unit.dragging')).toBeNull();
    grid.dispatchEvent(ev('pointerup', 450, 450));
    await fixture.whenStable();
    expect(moves).toEqual([]);
  });

  it('ignores a second pointer while a press is active', async () => {
    await setup({ interactive: ['w'], legalTargets: targetsFrom({ e2: ['e4'], d2: ['d4'] }) });
    const grid = el.querySelector<HTMLElement>('[role="grid"]')!;
    grid.getBoundingClientRect = () => new DOMRect(0, 0, 800, 800);
    const ev = (type: string, x: number, y: number, pointerId: number) => {
      const e = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
      Object.defineProperty(e, 'pointerId', { value: pointerId });
      return e;
    };
    cell('e2').dispatchEvent(ev('pointerdown', 450, 650, 1));
    cell('d2').dispatchEvent(ev('pointerdown', 350, 650, 2)); // second finger
    grid.dispatchEvent(ev('pointermove', 450, 450, 1));
    grid.dispatchEvent(ev('pointerup', 450, 450, 1)); // e4
    await fixture.whenStable();
    expect(moves).toEqual([{ from: 'e2', to: 'e4' }]);
  });

  it('clears the selection when the fen changes', async () => {
    await setup({ interactive: ['w'], legalTargets: targetsFrom({ e2: ['e4'] }) });
    await click('e2');
    fixture.componentRef.setInput(
      'fen',
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    );
    await fixture.whenStable();
    expect(el.querySelector('.selected')).toBeNull();
  });

  describe('the light on a square where a piece was taken', () => {
    const hits = () => [...el.querySelectorAll<HTMLElement>('.hit')];
    const at = (h: HTMLElement) => [h.style.left, h.style.top];
    async function go(fen: string, to: string) {
      await setup({ fen });
      fixture.componentRef.setInput('fen', to);
      await fixture.whenStable();
    }
    afterEach(() => vi.unstubAllGlobals());

    const BEFORE = '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1';
    const AFTER = '4k3/8/8/3P4/8/8/8/4K3 b - - 0 1';

    it('lights the square, once, until it has faded', async () => {
      await go(BEFORE, AFTER);
      expect(hits().map(at)).toEqual([['37.5%', '37.5%']]); // d5
      hits()[0].dispatchEvent(new Event('animationend'));
      await fixture.whenStable();
      expect(hits()).toEqual([]);
    });

    it('en passant lights the taken pawn, not the empty square behind it', async () => {
      await go('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', '4k3/8/3P4/8/8/8/8/4K3 b - - 0 1');
      expect(hits().map(at)).toEqual([['37.5%', '37.5%']]);
    });

    it('stays dark for a plain move and for undoing a capture or a promotion', async () => {
      await go(BEFORE, '4k3/8/8/3pP3/8/8/8/4K3 b - - 0 1');
      expect(hits()).toEqual([]);
      await go(AFTER, BEFORE);
      expect(hits()).toEqual([]);
      await go('3Qk3/8/8/8/8/8/8/4K3 b - - 0 1', '4k3/3P4/8/8/8/8/8/4K3 w - - 0 1');
      expect(hits()).toEqual([]);
    });

    it('still shows with reduced motion, without the piece flying out', async () => {
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      await go(BEFORE, AFTER);
      expect(hits().length).toBe(1);
      expect(el.querySelector('.ghost')).toBeNull();
    });
  });

  describe('a mated king', () => {
    const MATE = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    let played: string[];

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      played = [];
      vi.spyOn(TestBed.inject(SoundService), 'play').mockImplementation((c) => void played.push(c));
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    const king = () => cell('e1').querySelector<HTMLElement>('chess-broken-king');
    async function set(inputs: Record<string, unknown>) {
      for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
      await fixture.whenStable();
    }
    async function advance(ms: number) {
      await vi.advanceTimersByTimeAsync(ms);
      await fixture.whenStable();
    }

    it('breaks once, with one crack sound at the burst, then stays as rubble', async () => {
      await setup({});
      expect(king()).toBeNull();
      await set({ fen: MATE, checkSquare: 'e1', matedSquare: 'e1' });
      expect(king()?.classList).toContain('breaking');
      expect(cell('e1').querySelector('.piece')).toBeNull();
      expect(el.querySelectorAll('chess-broken-king').length).toBe(1);
      expect(cell('e1').getAttribute('aria-label')).toBe('e1, white king, checkmated');
      expect(played).toEqual([]);
      await advance(BURST_MS);
      expect(played).toEqual(['shatter']);
      await advance(BREAK_MS);
      expect(king()).not.toBeNull();
      expect(king()?.classList).not.toContain('breaking');
      expect(played).toEqual(['shatter']);
    });

    it('flipping the board keeps the rubble without replaying it', async () => {
      await setup({});
      await set({ fen: MATE, matedSquare: 'e1' });
      await advance(BREAK_MS);
      await set({ orientation: 'b' });
      expect(king()).not.toBeNull();
      expect(king()?.classList).not.toContain('breaking');
      expect(played).toEqual(['shatter']);
    });

    it('a board opened on a finished game shows the rubble only', async () => {
      await setup({ fen: MATE, matedSquare: 'e1' });
      expect(king()).not.toBeNull();
      expect(king()?.classList).not.toContain('breaking');
      await advance(BREAK_MS);
      expect(played).toEqual([]);
    });

    it('reduced motion shows the rubble only', async () => {
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      await setup({});
      await set({ fen: MATE, matedSquare: 'e1' });
      expect(king()).not.toBeNull();
      expect(king()?.classList).not.toContain('breaking');
      await advance(BREAK_MS);
      expect(played).toEqual([]);
    });

    it('the next game has a whole king, and no late crack', async () => {
      await setup({});
      await set({ fen: MATE, matedSquare: 'e1' });
      await set({ fen: START, matedSquare: null });
      expect(king()).toBeNull();
      expect(cell('e1').querySelector('.piece')?.getAttribute('data-piece')).toBe('wK');
      await advance(BREAK_MS);
      expect(played).toEqual([]);
    });

    it('breaks the way up it is drawn for the player opposite', async () => {
      await setup({ rotateTop: true, orientation: 'b' });
      await set({ fen: MATE, matedSquare: 'e1' });
      expect(king()?.classList).toContain('rotated');
    });
  });
});
