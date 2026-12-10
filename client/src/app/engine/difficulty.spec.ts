import { DIFFICULTIES, TIME_OPTIONS_COMPUTER, TIME_OPTIONS_TWO_PLAYER } from './difficulty';

describe('difficulty', () => {
  it('has the specified defaults', () => {
    expect(DIFFICULTIES.easy).toMatchObject({ defaultMinutes: 20, editable: false });
    expect(DIFFICULTIES.hard).toMatchObject({ defaultMinutes: 15, editable: true });
    expect(DIFFICULTIES.expert).toMatchObject({ defaultMinutes: 10, editable: true });
    expect(TIME_OPTIONS_COMPUTER).toEqual([5, 10, 15, 20, 30]);
    expect(TIME_OPTIONS_TWO_PLAYER).toEqual([3, 5, 10, 15, 30]);
  });
});
