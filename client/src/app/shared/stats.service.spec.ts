import { TestBed } from '@angular/core/testing';
import { StatsService } from './stats.service';

const KEY = 'chess.stats';

function fresh(): StatsService {
  TestBed.resetTestingModule();
  return TestBed.inject(StatsService);
}

describe('StatsService', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('starts at zero', () => {
    const s = fresh().stats();
    expect(s['computer-easy']).toEqual({ wins: 0, losses: 0, draws: 0 });
    expect(s['computer-hard']).toEqual({ wins: 0, losses: 0, draws: 0 });
    expect(s['computer-expert']).toEqual({ wins: 0, losses: 0, draws: 0 });
    expect(s.passPlay).toEqual({ white: 0, black: 0, draws: 0 });
  });

  it('records computer results per difficulty', () => {
    const svc = fresh();
    svc.record('computer-easy', 'win');
    svc.record('computer-easy', 'win');
    svc.record('computer-hard', 'loss');
    svc.record('computer-expert', 'draw');
    const s = svc.stats();
    expect(s['computer-easy']).toEqual({ wins: 2, losses: 0, draws: 0 });
    expect(s['computer-hard']).toEqual({ wins: 0, losses: 1, draws: 0 });
    expect(s['computer-expert']).toEqual({ wins: 0, losses: 0, draws: 1 });
  });

  it('records Pass & play winners and draws', () => {
    const svc = fresh();
    svc.recordPassPlay('w');
    svc.recordPassPlay('b');
    svc.recordPassPlay('b');
    svc.recordPassPlay(null);
    expect(svc.stats().passPlay).toEqual({ white: 1, black: 2, draws: 1 });
  });

  it('persists to localStorage and reloads', () => {
    const svc = fresh();
    svc.record('computer-hard', 'win');
    svc.recordPassPlay('w');
    expect(JSON.parse(localStorage.getItem(KEY)!)['computer-hard'].wins).toBe(1);

    const reloaded = fresh().stats();
    expect(reloaded['computer-hard']).toEqual({ wins: 1, losses: 0, draws: 0 });
    expect(reloaded.passPlay).toEqual({ white: 1, black: 0, draws: 0 });
  });

  it('treats corrupt JSON as zeros and keeps working', () => {
    localStorage.setItem(KEY, '{not json');
    const svc = fresh();
    expect(svc.stats()['computer-easy']).toEqual({ wins: 0, losses: 0, draws: 0 });
    expect(svc.stats().passPlay).toEqual({ white: 0, black: 0, draws: 0 });
    svc.record('computer-easy', 'loss');
    expect(svc.stats()['computer-easy'].losses).toBe(1);
  });

  it('ignores bad values inside otherwise valid JSON', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        'computer-easy': { wins: 'lots', losses: -3, draws: 2 },
        'computer-hard': null,
        passPlay: { white: 4.7, black: 1 },
      }),
    );
    const s = fresh().stats();
    expect(s['computer-easy']).toEqual({ wins: 0, losses: 0, draws: 2 });
    expect(s['computer-hard']).toEqual({ wins: 0, losses: 0, draws: 0 });
    expect(s.passPlay).toEqual({ white: 4, black: 1, draws: 0 });
  });

  it('treats non-object JSON as zeros', () => {
    localStorage.setItem(KEY, '42');
    expect(fresh().stats().passPlay).toEqual({ white: 0, black: 0, draws: 0 });
  });

  it('survives storage that throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const svc = fresh();
    expect(() => svc.record('computer-expert', 'win')).not.toThrow();
    expect(svc.stats()['computer-expert'].wins).toBe(1);
  });

  it('resets everything to zero', () => {
    const svc = fresh();
    svc.record('computer-easy', 'win');
    svc.recordPassPlay('b');
    svc.reset();
    expect(svc.stats()['computer-easy'].wins).toBe(0);
    expect(svc.stats().passPlay.black).toBe(0);
    expect(fresh().stats()['computer-easy'].wins).toBe(0);
  });
});
