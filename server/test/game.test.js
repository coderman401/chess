import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GameError, createRoom, joinRoom, colorOf, loadChess, playMove, finishGame, publicState,
  generateRoomCode, normalizeRoomCode, sanitizeName,
} from '../src/game.js';

const host = { id: 'host-secret-id', name: 'Alice', socketId: 'sock-host-1' };
const guest = { id: 'guest-secret-id', name: 'Bob', socketId: 'sock-guest-1' };

const started = (minutes = 10) => {
  const r = createRoom('ABCDEF', host, minutes, 1000);
  joinRoom(r, guest, 2000);
  return r;
};
const play = (r, uci, now = 3000) => {
  for (const m of uci) {
    const color = loadChess(r).turn();
    playMove(r, color, { from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }, now);
  }
};

test('helpers: room code, normalize, sanitize', () => {
  assert.match(generateRoomCode(), /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(normalizeRoomCode(' room-abc123 '), 'ABC123');
  assert.equal(normalizeRoomCode(5), '');
  assert.equal(sanitizeName('  a   b  '), 'a b');
  assert.equal(sanitizeName('x'.repeat(40)).length, 24);
  assert.equal(sanitizeName(null), '');
  assert.ok(new GameError('X', 'm') instanceof Error);
});

test('host is white, joiner is black, game starts when both seated', () => {
  const r = createRoom('ABCDEF', host, 10, 1000);
  assert.equal(r.game.status, 'waiting');
  assert.equal(colorOf(r, host.id), 'w');
  assert.equal(joinRoom(r, guest, 2000), 'b');
  assert.equal(r.game.status, 'playing');
  assert.equal(r.game.turnStartedAt, 2000);
  assert.deepEqual(r.game.clocks, { w: 600000, b: 600000 });
});

test('free time room has null clocks', () => {
  const r = createRoom('ABCDEF', host, null, 1000);
  joinRoom(r, guest, 2000);
  assert.equal(r.game.clocks, null);
  assert.equal(publicState(r, 2000).clocks, null);
  assert.equal(publicState(r, 2000).timeControlMinutes, null);
});

test('third player gets ROOM_FULL; rejoining seated id returns its colour', () => {
  const r = started();
  assert.throws(() => joinRoom(r, { id: 'x', name: 'Eve', socketId: 's' }, 2500), { code: 'ROOM_FULL' });
  assert.equal(joinRoom(r, { ...guest, socketId: 'new-sock' }, 2500), 'b');
  assert.equal(r.players.b.socketId, 'new-sock');
  assert.equal(joinRoom(r, host, 2500), 'w');
});

test('joining a closed room gets ROOM_CLOSED', () => {
  const r = createRoom('ABCDEF', host, 10, 1000);
  r.closed = true;
  assert.throws(() => joinRoom(r, guest, 2000), { code: 'ROOM_CLOSED' });
});

test('legal move updates fen and san; turn passes', () => {
  const r = started();
  assert.deepEqual(playMove(r, 'w', { from: 'e2', to: 'e4' }, 3000), { flagged: false });
  const s = publicState(r, 3000);
  assert.equal(s.turn, 'b');
  assert.equal(r.game.moves[0].san, 'e4');
  assert.match(s.fen, /^rnbqkbnr\/pppppppp\/8\/8\/4P3\/8\/PPPP1PPP\/RNBQKBNR b /);
  assert.deepEqual(s.moves, [{ san: 'e4', from: 'e2', to: 'e4' }]);
});

test('wrong side gets NOT_YOUR_TURN', () => {
  const r = started();
  assert.throws(() => playMove(r, 'b', { from: 'e7', to: 'e5' }, 3000), { code: 'NOT_YOUR_TURN' });
});

test('malformed input gets ILLEGAL_MOVE and leaves room unchanged', () => {
  const r = started();
  for (const bad of [null, 'e2e4', {}, { from: 'z9', to: 'e4' }, { from: 'e2', to: 'e5' }, { from: 'e2', to: 'e4', promotion: 'k' }]) {
    assert.throws(() => playMove(r, 'w', bad, 3000), { code: 'ILLEGAL_MOVE' });
  }
  assert.equal(r.game.moves.length, 0);
  assert.equal(r.game.turnStartedAt, 2000);
});

test('pawn reaching last rank without promotion defaults to queen; explicit promotion honoured', () => {
  // h-pawn captures its way to g8.
  const r = started();
  play(r, ['h2h4', 'g7g5', 'h4g5', 'h7h6', 'g5h6', 'g8f6', 'h6h7', 'f6g8']);
  playMove(r, 'w', { from: 'h7', to: 'g8' }, 3000);
  assert.equal(r.game.moves.at(-1).san, 'hxg8=Q');
  assert.equal(r.game.moves.at(-1).promotion, 'q');

  const r2 = started();
  play(r2, ['h2h4', 'g7g5', 'h4g5', 'h7h6', 'g5h6', 'g8f6', 'h6h7', 'f6g8']);
  playMove(r2, 'w', { from: 'h7', to: 'g8', promotion: 'n' }, 3000);
  assert.equal(r2.game.moves.at(-1).promotion, 'n');
});

test("fool's mate ends with checkmate, black wins, black score 1", () => {
  const r = started();
  play(r, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  assert.equal(r.game.status, 'finished');
  assert.deepEqual(r.game.result, { winner: 'b', reason: 'checkmate' });
  assert.equal(r.players.b.score, 1);
  assert.equal(r.players.w.score, 0);
  assert.equal(r.game.moves.at(-1).san, 'Qh4#');
});

test('stalemate ends as a draw', () => {
  const r = started();
  play(r, ['e2e3', 'a7a5', 'd1h5', 'a8a6', 'h5a5', 'h7h5', 'h2h4', 'a6h6', 'a5c7', 'f7f6',
    'c7d7', 'e8f7', 'd7b7', 'd8d3', 'b7b8', 'd3h7', 'b8c8', 'f7g6', 'c8e6']);
  assert.deepEqual(r.game.result, { winner: null, reason: 'stalemate' });
  assert.equal(r.draws, 1);
});

test('threefold repetition ends as a draw', () => {
  const r = started();
  play(r, ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1']);
  assert.equal(r.game.status, 'playing');
  play(r, ['f6g8']);
  assert.deepEqual(r.game.result, { winner: null, reason: 'threefold' });
  assert.equal(r.draws, 1);
});

test('insufficient material ends as a draw', () => {
  const r = started();
  play(r, ['a2a3', 'g7g5', 'f2f3', 'c7c5', 'h2h4', 'g5h4', 'h1h4', 'a7a5', 'h4h7', 'h8h7', 'd2d4', 'c5d4',
    'd1d4', 'b8a6', 'd4d7', 'c8d7', 'g2g3', 'h7g7', 'c1f4', 'g7g3', 'f4g3', 'a6b8', 'g3b8', 'a8b8',
    'a1a2', 'd7c6', 'b1c3', 'd8b6', 'f1h3', 'b6b2', 'a2b2', 'c6f3', 'g1f3', 'e8d8', 'b2b7', 'b8b7',
    'h3c8', 'b7b6', 'f3e5', 'b6g6', 'e5f7', 'd8e8', 'e2e4', 'g6g3', 'f7h6', 'g3c3', 'h6g8', 'c3a3',
    'g8e7', 'f8e7', 'e1f2', 'e7h4', 'f2g1', 'a3e3', 'c8a6', 'e3e4', 'a6e2', 'e8d8', 'e2h5', 'h4e1',
    'c2c3', 'e1c3', 'h5d1', 'a5a4', 'd1a4', 'e4e3', 'a4d1', 'c3d2', 'd1h5', 'e3a3', 'h5d1', 'd2e1',
    'd1e2', 'a3e3', 'e2h5', 'e3e8', 'h5e8', 'd8c8', 'g1f1']);
  assert.equal(r.game.status, 'playing');
  play(r, ['c8d8']);
  play(r, ['f1e1']);
  assert.deepEqual(r.game.result, { winner: null, reason: 'insufficient' });
});

test('fifty-move rule ends as a draw (100 quiet plies, no threefold)', () => {
  const r = started();
  // 100 plies of non-pawn, non-capture moves; no position repeats.
  const quiet = ["g1h3","b8a6","h3f4","a8b8","f4h3","g8f6","h1g1","a6b4","b1c3","f6g8","c3e4","b4c6","a1b1","c6d4","g1h1","d4b3","e4c5","b8a8","c5a6","a8b8","h3g5","b3a1","g5e4","g8f6","e4c5","f6e4","a6b4","e4f6","c5e4","f6g8","b4c6","g8f6","e4c5","f6e4","c6e5","e4f6","e5g6","f6e4","h1g1","a1b3","c5a4","e4g3","a4c3","b8a8","g6e5","b3d4","e5c4","d4b3","c3d5","b3a5","b1a1","g3e4","c4b6","h8g8","b6c4","g8h8","d5f4","h8g8","c4e3","e4c3","f4d5","a5b3","g1h1","c3a4","h1g1","a4c5","d5c3","b3d4","a1b1","d4b3","e3f5","c5a6","f5h6","a6b4","g1h1","b4a6","h6g4","a6b8","g4h6","b8c6","h6f5","b3a1","f5h6","a8b8","h6f5","a1b3","c3a4","b3a5","h1g1","c6b4","a4c3","a5b3","c3b5","b3a5","b1a1","b4a6","b5c3","a5c6","c3b5","g8h8"];
  play(r, quiet.slice(0, 99));
  assert.equal(r.game.status, 'playing');
  play(r, quiet.slice(99));
  assert.deepEqual(r.game.result, { winner: null, reason: 'fifty-move' });
  assert.equal(r.draws, 1);
});

test('move after game over gets GAME_OVER; before opponent joins gets WAITING', () => {
  const w = createRoom('ABCDEF', host, 10, 1000);
  assert.throws(() => playMove(w, 'w', { from: 'e2', to: 'e4' }, 2000), { code: 'WAITING' });
  const r = started();
  play(r, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  assert.throws(() => playMove(r, 'w', { from: 'e2', to: 'e4' }, 3000), { code: 'GAME_OVER' });
});

test('finishGame records result, scores, draws and clears drawOffer', () => {
  const r = started();
  r.game.drawOffer = 'w';
  finishGame(r, 'w', 'resigned');
  assert.equal(r.players.w.score, 1);
  assert.equal(r.game.drawOffer, null);
  assert.equal(r.game.status, 'finished');
});

test('publicState never contains player ids or socket ids', () => {
  const r = started();
  const json = JSON.stringify(publicState(r, 3000));
  for (const secret of [host.id, host.socketId, guest.id, guest.socketId]) assert.ok(!json.includes(secret));
  const s = publicState(r, 3000);
  assert.deepEqual(s.players.w, { name: 'Alice', connected: true, awaySince: null, score: 0 });
  assert.equal(s.clockRunning, false); // clock starts on first move
  assert.equal(s.serverNow, 3000);
});

test('publicState reports a stale heartbeat as away, like the abandon rule', () => {
  const r = started();
  assert.equal(publicState(r, 17000).players.b.awaySince, null);
  const s = publicState(r, 17001).players.b;
  assert.equal(s.connected, true);
  assert.equal(s.awaySince, 2000); // lastSeen at join
});

test('publicState includes turnStartedAt', () => {
  const waiting = createRoom('ABCDEF', host, 5, 0);
  assert.equal(publicState(waiting, 100).turnStartedAt, null);
  const r = started();
  assert.equal(publicState(r, 2500).turnStartedAt, 2000);
  playMove(r, 'w', { from: 'e2', to: 'e4' }, 3000);
  assert.equal(publicState(r, 3500).turnStartedAt, 3000);
});
