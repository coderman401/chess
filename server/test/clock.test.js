import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoom, joinRoom, playMove, publicState } from '../src/game.js';
import { remaining, clockRunning, checkFlag, hasMatingMaterial } from '../src/clock.js';

const host = { id: 'h', name: 'Alice', socketId: 's1' };
const guest = { id: 'g', name: 'Bob', socketId: 's2' };
const started = (minutes = 5) => {
  const r = createRoom('ABCDEF', host, minutes, 0);
  joinRoom(r, guest, 0);
  return r;
};
const e4 = { from: 'e2', to: 'e4' };
const e5 = { from: 'e7', to: 'e5' };

test('clock does not run before white moves', () => {
  const r = started(5);
  assert.equal(clockRunning(r), false);
  assert.equal(remaining(r, 'w', 100000), 300000);
  assert.equal(publicState(r, 100000).clockRunning, false);
});

test('after e4, black clock runs; white was charged nothing for the first move', () => {
  const r = started(5);
  playMove(r, 'w', e4, 100000);
  assert.equal(clockRunning(r), true);
  assert.equal(remaining(r, 'w', 150000), 300000);
  assert.equal(remaining(r, 'b', 150000), 250000);
  playMove(r, 'b', e5, 160000);
  assert.equal(r.game.clocks.b, 240000);
  assert.equal(remaining(r, 'w', 170000), 290000);
});

test('remaining is clamped at 0', () => {
  const r = started(1);
  playMove(r, 'w', e4, 1000);
  assert.equal(remaining(r, 'b', 10 ** 7), 0);
});

test('move arriving after the mover flagged loses on time and is not played', () => {
  const r = started(3);
  playMove(r, 'w', e4, 1000);
  const res = playMove(r, 'b', e5, 181001);
  assert.deepEqual(res, { flagged: true });
  assert.deepEqual(r.game.result, { winner: 'w', reason: 'timeout' });
  assert.equal(r.game.status, 'finished');
  assert.equal(r.game.moves.length, 1);
  assert.equal(r.players.w.score, 1);
});

test('checkFlag ends the game lazily and returns false when not flagged', () => {
  const r = started(3);
  playMove(r, 'w', e4, 1000);
  assert.equal(checkFlag(r, 100000), false);
  assert.equal(checkFlag(r, 181001), true);
  assert.deepEqual(r.game.result, { winner: 'w', reason: 'timeout' });
  assert.equal(checkFlag(r, 200000), false);
});

test('hasMatingMaterial', () => {
  const K = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';
  assert.equal(hasMatingMaterial(K, 'w'), false);
  assert.equal(hasMatingMaterial('4k3/8/8/8/8/8/8/3BK3 w - - 0 1', 'w'), false);
  assert.equal(hasMatingMaterial('4k3/8/8/8/8/8/8/3NK3 w - - 0 1', 'w'), false);
  assert.equal(hasMatingMaterial('4k3/8/8/8/8/8/8/2BNK3 w - - 0 1', 'w'), true);
  assert.equal(hasMatingMaterial('4k3/8/8/8/8/8/8/2BBK3 w - - 0 1', 'w'), true);
  assert.equal(hasMatingMaterial('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'w'), true);
  assert.equal(hasMatingMaterial('4k3/8/8/8/8/8/8/3RK3 w - - 0 1', 'w'), true);
  assert.equal(hasMatingMaterial('4k3/8/8/8/8/8/8/3QK3 w - - 0 1', 'w'), true);
  assert.equal(hasMatingMaterial('4k3/8/8/8/8/8/8/3QK3 w - - 0 1', 'b'), false);
});

test('same move sent twice: second gets NOT_YOUR_TURN', () => {
  const r = started(5);
  playMove(r, 'w', e4, 1000);
  assert.throws(() => playMove(r, 'w', e4, 1100), { code: 'NOT_YOUR_TURN' });
});

test('free-time rooms never flag', () => {
  const r = createRoom('ABCDEF', host, null, 0);
  joinRoom(r, guest, 0);
  playMove(r, 'w', e4, 1000);
  assert.equal(clockRunning(r), false);
  assert.equal(remaining(r, 'b', 10 ** 9), null);
  assert.equal(checkFlag(r, 10 ** 9), false);
  assert.deepEqual(playMove(r, 'b', e5, 10 ** 9), { flagged: false });
});
