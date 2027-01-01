import { arrowShape } from './arrows';

describe('arrowShape', () => {
  it('starts in the middle of its square and points at the other', () => {
    const up = arrowShape({ from: 'e2', to: 'e4', tone: 'good' }, 'w');
    expect(up.transform).toBe('translate(4.5 6.5) rotate(-90)');
    expect(up.path).toContain('L2.08 0');
    const flipped = arrowShape({ from: 'e2', to: 'e4', tone: 'good' }, 'b');
    expect(flipped.transform).toBe('translate(3.5 1.5) rotate(90)');
  });

  it('a good move is bolder', () => {
    const path = (tone: 'good' | 'bad') => arrowShape({ from: 'a1', to: 'h1', tone }, 'w').path;
    expect(path('good')).toContain('M0.2 -0.09H');
    expect(path('bad')).toContain('M0.2 -0.055H');
  });
});
