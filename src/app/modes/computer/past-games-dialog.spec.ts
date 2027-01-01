import { TestBed } from '@angular/core/testing';
import { KIN_DIALOG_DATA, KinDialogRef } from '@thehoperitual/ui/dialog';
import { play } from '../../review/testing';
import { PastGame } from './past-games';
import { dayOf, PastGamesDialogComponent } from './past-games-dialog';

describe('PastGamesDialogComponent', () => {
  const close = vi.fn();

  async function show(games: PastGame[]) {
    TestBed.configureTestingModule({
      providers: [
        { provide: KIN_DIALOG_DATA, useValue: games },
        { provide: KinDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(PastGamesDialogComponent);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('lists the games, and closes with the one that is picked', async () => {
    const games: PastGame[] = [
      {
        difficulty: 'hard',
        result: { winner: 'b', reason: 'resigned' },
        moves: play('d2d4').history(),
        playedAt: null,
      },
      {
        difficulty: 'easy',
        result: { winner: 'w', reason: 'checkmate' },
        moves: play('e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7').history(),
        playedAt: new Date(),
      },
    ];
    const el = await show(games);
    const rows = [...el.querySelectorAll('li')];
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('You lost');
    expect(rows[0].textContent).toContain('You resigned');
    expect(rows[0].textContent).toContain('Hard · 1 move');
    expect(rows[1].textContent).toContain('You won!');
    expect(rows[1].textContent).toContain('Easy · 4 moves · Today');
    rows[1].querySelector('button')!.click();
    expect(close).toHaveBeenCalledWith(games[1]);
  });

  it('says so when there is none yet', async () => {
    const el = await show([]);
    expect(el.textContent).toContain('Finish a game against Pip');
    expect(el.querySelector('li')).toBeNull();
  });
});

it('a day is told the way people do', () => {
  const now = new Date(2026, 2, 1, 9);
  expect(dayOf(new Date(2026, 2, 1, 0, 5), now)).toBe('Today');
  expect(dayOf(new Date(2026, 1, 28, 23, 55), now)).toBe('Yesterday');
  expect(dayOf(new Date(2026, 1, 27), now)).toBe('27 Feb');
  expect(dayOf(new Date(2025, 11, 28), now)).toBe('28 Dec 2025');
});
