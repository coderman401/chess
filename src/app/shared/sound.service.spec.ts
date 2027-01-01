import { TestBed } from '@angular/core/testing';
import { SOUND_KEY, SoundService } from './sound.service';

function fresh(): SoundService {
  TestBed.resetTestingModule();
  return TestBed.inject(SoundService);
}

describe('SoundService', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('is on by default and remembers being turned off', () => {
    const svc = fresh();
    expect(svc.enabled()).toBe(true);
    svc.toggle();
    expect(svc.enabled()).toBe(false);
    expect(localStorage.getItem(SOUND_KEY)).toBe('off');
    expect(fresh().enabled()).toBe(false);
  });

  it('plays every cue without throwing, even without Web Audio', () => {
    const svc = fresh();
    for (const cue of [
      'move-white',
      'move-black',
      'capture',
      'capture-queen',
      'check',
      'castle',
      'win',
      'lose',
      'draw',
      'join',
      'tap',
      'lowtime',
      'shatter',
      'correct',
      'wrong',
    ] as const) {
      expect(() => svc.play(cue)).not.toThrow();
    }
  });

  it('survives storage that throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const svc = fresh();
    expect(svc.enabled()).toBe(true);
    expect(() => svc.toggle()).not.toThrow();
    expect(svc.enabled()).toBe(false);
  });
});
