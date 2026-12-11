import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoom, joinRoom, playMove, colorOf } from '../src/game.js';
import {
  offerDraw, respondDraw, resign, requestRematch, leaveRoom, markSeen,
  markDisconnected, markConnected, awaySince, claimAbandon, claimTimeout,
  canRejoin, staleOpponent, ABANDON_MS, HEARTBEAT_STALE_MS,
} from '../src/session.js';

const host = { id: 'h', name: 'Alice', socketId: 's1' };
const guest = { id: 'g', name: 'Bob', socketId: 's2' };
const stranger = { id: 'x', name: 'Eve', socketId: 's3' };
const started = (minutes = null) => {
  const r = createRoom('ABCDEF', host, minutes, 0);
  joinRoom(r, guest, 0);
  return r;
};
const e4 = { from: 'e2', to: 'e4' };
const e5 = { from: 'e7', to: 'e5' };

test('constants', () => {
  assert.equal(ABANDON_MS, 60000);
  assert.equal(HEARTBEAT_STALE_MS, 15000);
});

test('offerDraw sets the offer; a second offer is DRAW_PENDING', () => {
  const r = started();
  assert.deepEqual(offerDraw(r, 'w', 1000), { flagged: false });
  assert.equal(r.game.drawOffer, 'w');
  assert.throws(() => offerDraw(r, 'b', 1100), { code: 'DRAW_PENDING' });
  assert.throws(() => offerDraw(r, 'w', 1100), { code: 'DRAW_PENDING' });
});

test('offerDraw on a finished game is GAME_OVER', () => {
  const r = started();
  resign(r, 'w', 1000);
  assert.throws(() => offerDraw(r, 'b', 2000), { code: 'GAME_OVER' });
});

test('accepting a draw ends the game as draw-agreed', () => {
  const r = started();
  offerDraw(r, 'w', 1000);
  assert.deepEqual(respondDraw(r, 'b', true, 2000), { flagged: false });
  assert.deepEqual(r.game.result, { winner: null, reason: 'draw-agreed' });
  assert.equal(r.draws, 1);
  assert.equal(r.game.status, 'finished');
});

test('declining a draw clears the offer', () => {
  const r = started();
  offerDraw(r, 'w', 1000);
  respondDraw(r, 'b', false, 2000);
  assert.equal(r.game.drawOffer, null);
  assert.equal(r.game.status, 'playing');
});

test('respondDraw without an opponent offer is NO_OFFER (including own offer)', () => {
  const r = started();
  assert.throws(() => respondDraw(r, 'b', true, 1000), { code: 'NO_OFFER' });
  offerDraw(r, 'w', 1000);
  assert.throws(() => respondDraw(r, 'w', true, 1100), { code: 'NO_OFFER' });
});

test('a move clears a pending draw offer', () => {
  const r = started();
  offerDraw(r, 'w', 1000);
  playMove(r, 'w', e4, 2000);
  assert.equal(r.game.drawOffer, null);
});

test('resign gives the opponent the win and a score point', () => {
  const r = started();
  assert.deepEqual(resign(r, 'w', 1000), { flagged: false });
  assert.deepEqual(r.game.result, { winner: 'b', reason: 'resigned' });
  assert.equal(r.players.b.score, 1);
  assert.throws(() => resign(r, 'b', 2000), { code: 'GAME_OVER' });
});

test('game actions after a flag return flagged:true without throwing', () => {
  const mk = () => {
    const r = started(1);
    playMove(r, 'w', e4, 1000); // black to move, clock running
    return r;
  };
  for (const act of [
    (r) => resign(r, 'w', 10 ** 7),
    (r) => offerDraw(r, 'w', 10 ** 7),
    (r) => claimAbandon(r, 'w', 10 ** 7),
  ]) {
    const r = mk();
    assert.deepEqual(act(r), { flagged: true });
    assert.deepEqual(r.game.result, { winner: 'w', reason: 'timeout' });
  }
  const r = mk();
  offerDraw(r, 'w', 2000);
  assert.deepEqual(respondDraw(r, 'b', true, 10 ** 7), { flagged: true });
  assert.equal(r.game.result.reason, 'timeout');
});

test('claimTimeout ends a flagged game, else NOT_YET with retryInMs', () => {
  const r = started(1);
  playMove(r, 'w', e4, 1000);
  assert.throws(() => claimTimeout(r, 11000), (e) => e.code === 'NOT_YET' && e.extra.retryInMs === 50000);
  assert.deepEqual(claimTimeout(r, 10 ** 7), { flagged: true });
  assert.equal(r.game.result.reason, 'timeout');
});

test('rematch needs a finished game', () => {
  const r = started();
  assert.throws(() => requestRematch(r, 'w', 1000), { code: 'NOT_FINISHED' });
});

test('rematch swaps colours, keeps time control and scores', () => {
  const r = started(5);
  resign(r, 'b', 1000); // host (w) wins
  const alice = r.players.w;
  const bob = r.players.b;
  requestRematch(r, 'w', 2000);
  assert.equal(r.game.status, 'finished');
  assert.deepEqual(r.game.rematch, { w: true, b: false });
  requestRematch(r, 'b', 3000);
  assert.equal(r.players.w, bob);
  assert.equal(r.players.b, alice);
  assert.equal(r.players.b.score, 1);
  assert.equal(r.gameNumber, 2);
  assert.equal(r.timeControlMs, 300000);
  assert.equal(r.game.status, 'playing');
  assert.equal(r.game.turnStartedAt, 3000);
  assert.deepEqual(r.game.clocks, { w: 300000, b: 300000 });
  assert.deepEqual(r.game.rematch, { w: false, b: false });
  assert.equal(r.game.moves.length, 0);
  assert.equal(colorOf(r, 'g'), 'w');
});

test('leaving mid-game gives the opponent the win and closes the room', () => {
  const r = started();
  assert.deepEqual(leaveRoom(r, 'b', 5000), { remove: false });
  assert.deepEqual(r.game.result, { winner: 'w', reason: 'left' });
  assert.equal(r.players.w.score, 1);
  assert.equal(r.closed, true);
  assert.equal(r.closedReason, 'left');
  assert.throws(() => joinRoom(r, stranger, 6000), { code: 'ROOM_CLOSED' });
  assert.throws(() => requestRematch(r, 'w', 7000), { code: 'ROOM_CLOSED' });
});

test('leaving after the game ended changes no result or score', () => {
  const r = started();
  resign(r, 'w', 1000);
  leaveRoom(r, 'w', 2000);
  assert.deepEqual(r.game.result, { winner: 'b', reason: 'resigned' });
  assert.equal(r.players.b.score, 1);
  assert.equal(r.players.w.score, 0);
  assert.equal(r.closed, true);
});

test('remove is true once both players have left', () => {
  const r = started();
  assert.equal(leaveRoom(r, 'b', 1000).remove, false);
  assert.equal(leaveRoom(r, 'w', 2000).remove, true);
});

test('a lone host leaving a waiting room removes it', () => {
  const r = createRoom('ABCDEF', host, null, 0);
  assert.equal(leaveRoom(r, 'w', 1000).remove, true);
});

test('awaySince: disconnected, stale heartbeat, fresh', () => {
  const r = started();
  const p = r.players.b;
  assert.equal(awaySince(p, 10000), null);
  markSeen(r, 'b', 10000);
  assert.equal(awaySince(p, 10000 + 15000), null);
  assert.equal(awaySince(p, 10000 + 15001), 10000);
  markDisconnected(r, 'b', 20000);
  assert.equal(awaySince(p, 20500), 20000);
  markConnected(r, 'b', 'new', 30000);
  assert.equal(p.socketId, 'new');
  assert.equal(awaySince(p, 30000), null);
});

test('heartbeat older than 15 s counts as away even if connected flag is true', () => {
  const r = started();
  assert.equal(r.players.b.connected, true);
  assert.equal(awaySince(r.players.b, 20000), 0);
});

test('claimAbandon before 60 s gets NOT_YET with retryInMs', () => {
  const r = started();
  playMove(r, 'w', e4, 1000); // black to move
  markDisconnected(r, 'b', 10000);
  assert.throws(() => claimAbandon(r, 'w', 40000),
    (e) => e.code === 'NOT_YET' && e.extra.retryInMs === 30000);
  assert.deepEqual(claimAbandon(r, 'w', 70000), { flagged: false });
  assert.deepEqual(r.game.result, { winner: 'w', reason: 'abandoned' });
  assert.equal(r.players.w.score, 1);
});

test('disconnect before own turn counts from turn start, not from disconnect', () => {
  const r = started();
  markDisconnected(r, 'b', 1000); // white to move
  playMove(r, 'w', e4, 50000); // turn passes to b at 50000
  assert.throws(() => claimAbandon(r, 'w', 100000),
    (e) => e.code === 'NOT_YET' && e.extra.retryInMs === 10000);
  claimAbandon(r, 'w', 110000);
  assert.equal(r.game.result.reason, 'abandoned');
});

test('claimAbandon refuses when opponent is present or it is not their turn', () => {
  const r = started();
  const t = 10 ** 6;
  markSeen(r, 'w', t - 1000);
  markSeen(r, 'b', t - 1000);
  assert.throws(() => claimAbandon(r, 'b', t), { code: 'NOT_YET' }); // w to move but present
  markDisconnected(r, 'w', 1000);
  assert.throws(() => claimAbandon(r, 'w', t), { code: 'NOT_YET' }); // b is present
  markDisconnected(r, 'b', 1000);
  assert.throws(() => claimAbandon(r, 'w', t), { code: 'NOT_YET' }); // b away but w to move
  assert.equal(claimAbandon(r, 'b', t).flagged, false); // w away and to move
  assert.equal(r.game.result.winner, 'b');
});

test('claimAbandon on a finished game is GAME_OVER', () => {
  const r = started();
  resign(r, 'b', 1000);
  assert.throws(() => claimAbandon(r, 'w', 10 ** 6), { code: 'GAME_OVER' });
});

test('canRejoin: seated -> colour, stranger/left -> null, closed room still ok', () => {
  const r = started();
  assert.equal(canRejoin(r, 'h'), 'w');
  assert.equal(canRejoin(r, 'g'), 'b');
  assert.equal(canRejoin(r, 'x'), null);
  leaveRoom(r, 'b', 1000);
  assert.equal(canRejoin(r, 'g'), null);
  assert.equal(canRejoin(r, 'h'), 'w');
  markDisconnected(r, 'w', 2000);
  markConnected(r, 'w', 'again', 3000); // works on closed rooms
  assert.equal(r.players.w.connected, true);
});

test('abandoned player can rejoin, sees result, and rematch works if room open', () => {
  const r = started();
  playMove(r, 'w', e4, 1000);
  markDisconnected(r, 'b', 2000);
  claimAbandon(r, 'w', 70000);
  assert.equal(r.closed, false);
  assert.equal(canRejoin(r, 'g'), 'b');
  markConnected(r, 'b', 'sock-new', 80000);
  assert.equal(r.players.b.connected, true);
  assert.equal(r.game.result.reason, 'abandoned');
  requestRematch(r, 'b', 81000);
  requestRematch(r, 'w', 82000);
  assert.equal(r.game.status, 'playing');
  assert.equal(r.gameNumber, 2);
  assert.equal(r.players.b.id, 'h');
});

test('markSeen and markDisconnected ignore an empty seat', () => {
  const r = createRoom('ABCDEF', host, null, 0);
  assert.doesNotThrow(() => markSeen(r, 'b', 5));
  assert.doesNotThrow(() => markDisconnected(r, 'b', 5));
  assert.equal(r.players.b, null);
});

test('staleOpponent is true once per stale stretch of a connected opponent', () => {
  const r = started();
  markSeen(r, 'b', 0);
  assert.equal(staleOpponent(r, 'w', 15000), false); // fresh
  assert.equal(staleOpponent(r, 'w', 15001), true); // just went stale: broadcast
  assert.equal(staleOpponent(r, 'w', 20000), false); // already announced
  assert.equal(markSeen(r, 'b', 21000), true); // back after being announced: broadcast that too
  assert.equal(markSeen(r, 'b', 26000), false);
  assert.equal(staleOpponent(r, 'w', 30000), false);
  assert.equal(staleOpponent(r, 'w', 41001), true); // stale again
  markDisconnected(r, 'b', 45000);
  markConnected(r, 'b', 's9', 46000);
  assert.equal(staleOpponent(r, 'w', 61001), true); // reconnect clears the flag too
});

test('staleOpponent ignores a disconnected or missing opponent', () => {
  const r = started();
  markDisconnected(r, 'b', 1000);
  assert.equal(staleOpponent(r, 'w', 60000), false);
  const lone = createRoom('ABCDEF', host, null, 0);
  assert.equal(staleOpponent(lone, 'w', 60000), false);
});
