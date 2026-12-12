import { TestBed } from '@angular/core/testing';
import { KinDialog, KinDialogRef } from '@thehoperitual/ui/dialog';
import { openStatsDialog, StatsDialogComponent } from './stats-dialog';
import { StatsService } from './stats.service';

describe('StatsDialogComponent', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('shows the computer and Pass & play tallies', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: KinDialogRef, useValue: { close: () => undefined } }],
    });
    const stats = TestBed.inject(StatsService);
    stats.record('computer-hard', 'win');
    stats.record('computer-hard', 'win');
    stats.record('computer-expert', 'loss');
    stats.recordPassPlay('b');
    const fixture = TestBed.createComponent(StatsDialogComponent);
    await fixture.whenStable();
    const rows = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr'),
    ).map((r) =>
      Array.from(r.children)
        .map((c) => c.textContent?.trim())
        .join(' '),
    );
    expect(rows).toEqual(['Easy 0 0 0', 'Hard 2 0 0', 'Expert 0 1 0', 'Wins 0 1 0']);
  });

  it('opens through KinDialog with an accessible name', () => {
    const open = vi.fn();
    openStatsDialog({ open } as unknown as KinDialog);
    expect(open).toHaveBeenCalledWith(
      StatsDialogComponent,
      expect.objectContaining({ ariaLabelledBy: 'chess-stats-title' }),
    );
  });
});
