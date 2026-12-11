// End-to-end tests over real sockets.
// Runs against the in-memory store, and, when TEST_REDIS_URL is set, against
// Redis with each player on a *different* server instance (the Vercel case).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { io as ioClient } from 'socket.io-client';
import Redis from 'ioredis';
import { createSocketServer } from '../src/app.js';

const quietLogger = { error: () => {} };
const VERCEL_PATH = '/api/socket-io/socket.io';

async function startServer(redisUrl) {
  const app = createSocketServer({ redisUrl, logger: quietLogger });
  await new Promise((r) => app.server.listen(0, r));
  return { ...app, url: `http://localhost:${app.server.address().port}` };
}

function connect(url, path = VERCEL_PATH) {
  const socket = ioClient(url, { path, transports: ['websocket'], forceNew: true, reconnection: false });
  socket.states = [];
  socket.notices = [];
  socket.on('roomState', (s) => socket.states.push(s));
  socket.on('notice', (n) => socket.notices.push(n));
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

const call = (socket, event, payload = {}) =>
  new Promise((resolve) => socket.emit(event, payload, resolve));

/** Waits until the socket has received a roomState matching `pred`. */
function waitState(socket, pred, timeout = 3000) {
  return new Promise((resolve, reject) => {
    const found = socket.states.findLast(pred);
    if (found) return resolve(found);
    const t = setTimeout(() => {
      socket.off('roomState', on);
      reject(new Error('timeout waiting for state; last=' + JSON.stringify(socket.states.at(-1))));
    }, timeout);
    const on = (s) => {
      if (pred(s)) {
        clearTimeout(t);
        socket.off('roomState', on);
        resolve(s);
      }
    };
    socket.on('roomState', on);
  });
}

const SCHOLARS_MATE = [
  ['w', 'e2', 'e4'], ['b', 'e7', 'e5'], ['w', 'd1', 'h5'], ['b', 'b8', 'c6'],
  ['w', 'f1', 'c4'], ['b', 'g8', 'f6'], ['w', 'h5', 'f7'],
];

function suite(name, makeServers) {
  describe(name, () => {
    let servers; let urlA; let urlB;
    const sockets = [];
    const open = async (url, path) => {
      const s = await connect(url, path);
      sockets.push(s);
      return s;
    };
    /** Creates a room with white on A and black on B. */
    const startGame = async (timeControl = null) => {
      const w = await open(urlA);
      const b = await open(urlB);
      const wId = randomUUID();
      const bId = randomUUID();
      const created = await call(w, 'createGame', { playerName: 'Alice', playerId: wId, timeControl });
      assert.equal(created.ok, true, created.error);
      const joined = await call(b, 'joinGame', { playerName: 'Bob', playerId: bId, room: created.room.id });
      assert.equal(joined.ok, true, joined.error);
      await waitState(w, (s) => s.status === 'playing');
      return { w, b, wId, bId, id: created.room.id };
    };

    before(async () => {
      servers = await makeServers();
      urlA = servers[0].url;
      urlB = servers[servers.length - 1].url;
    });
    after(async () => {
      sockets.forEach((s) => s.disconnect());
      for (const s of servers) await s.close();
    });

    test('health endpoint responds', async () => {
      const body = await (await fetch(urlA + '/')).json();
      assert.equal(body.status, 'ok');
      assert.equal(body.service, 'chess-socket');
    });

    test('create then join: both players receive a playing roomState', async () => {
      const w = await open(urlA);
      const b = await open(urlB, '/socket.io'); // default path also works
      const created = await call(w, 'createGame', { playerName: 'Alice', playerId: randomUUID(), timeControl: 5 });
      assert.equal(created.you, 'w');
      assert.match(created.room.id, /^[A-Z2-9]{6}$/);
      assert.equal(created.room.status, 'waiting');
      assert.equal(created.room.timeControlMinutes, 5);
      const joined = await call(b, 'joinGame', { playerName: 'Bob', playerId: randomUUID(), room: created.room.id.toLowerCase() });
      assert.equal(joined.you, 'b');
      const [sw, sb] = await Promise.all([
        waitState(w, (s) => s.status === 'playing'),
        waitState(b, (s) => s.status === 'playing'),
      ]);
      assert.equal(sw.players.b.name, 'Bob');
      assert.equal(sb.players.w.name, 'Alice');
    });

    test('createGame validates the time control', async () => {
      const w = await open(urlA);
      for (const timeControl of [4, '5', 0, -1, {}, []]) {
        assert.equal((await call(w, 'createGame', { playerName: 'A', timeControl })).code, 'BAD_TIME_CONTROL');
      }
      assert.equal((await call(w, 'createGame', { playerName: 'A' })).ok, true);
      assert.equal((await call(w, 'createGame', { playerName: 'A', timeControl: null })).ok, true);
    });

    test('scholar\'s mate over sockets', async () => {
      const g = await startGame();
      for (const [color, from, to] of SCHOLARS_MATE) {
        const res = await call(color === 'w' ? g.w : g.b, 'move', { from, to });
        assert.equal(res.ok, true, `${from}${to}: ${res.error}`);
      }
      for (const s of [g.w, g.b]) {
        const st = await waitState(s, (x) => x.status === 'finished');
        assert.deepEqual(st.result, { winner: 'w', reason: 'checkmate' });
      }
    });

    test('rematch swaps colours', async () => {
      const g = await startGame();
      assert.equal((await call(g.w, 'resign')).ok, true);
      await waitState(g.b, (s) => s.status === 'finished');
      assert.equal((await call(g.w, 'rematch')).ok, true);
      assert.equal((await call(g.b, 'rematch')).ok, true);
      const st = await waitState(g.w, (s) => s.gameNumber === 2);
      assert.equal(st.players.w.name, 'Bob');
      // Bob is white now; the colour is derived per call, not cached.
      assert.equal((await call(g.w, 'move', { from: 'e2', to: 'e4' })).code, 'NOT_YOUR_TURN');
      assert.equal((await call(g.b, 'move', { from: 'e2', to: 'e4' })).ok, true);
    });

    test('draw offer and acceptance', async () => {
      const g = await startGame();
      assert.equal((await call(g.w, 'offerDraw')).ok, true);
      await waitState(g.b, (s) => s.drawOffer === 'w');
      assert.equal((await call(g.b, 'respondDraw', { accept: true })).ok, true);
      const st = await waitState(g.w, (s) => s.status === 'finished');
      assert.equal(st.result.reason, 'draw-agreed');
    });

    test('claimTimeout/claimAbandon before anything is due answer NOT_YET', async () => {
      const g = await startGame(3);
      assert.equal((await call(g.w, 'move', { from: 'e2', to: 'e4' })).ok, true);
      const early = await call(g.w, 'claimTimeout');
      assert.equal(early.code, 'NOT_YET');
      assert.ok(early.retryInMs > 0);
      const abandon = await call(g.w, 'claimAbandon');
      assert.equal(abandon.code, 'NOT_YET');
      assert.equal(abandon.retryInMs, null);
    });

    test('flagging: the action is refused with GAME_OVER and the new state is broadcast', async () => {
      const g = await startGame(3);
      assert.equal((await call(g.w, 'move', { from: 'e2', to: 'e4' })).ok, true);
      // Pretend black has been thinking for ten minutes.
      await servers[0].store.update(g.id, (r) => { r.game.turnStartedAt -= 10 * 60000; });
      const res = await call(g.b, 'move', { from: 'e7', to: 'e5' });
      assert.equal(res.ok, false);
      assert.equal(res.code, 'GAME_OVER');
      assert.equal(res.error, 'The game is over (out of time).');
      const st = await waitState(g.w, (s) => s.status === 'finished');
      assert.equal(st.result.winner, 'w');
    });

    test('heartbeat is acknowledged, also before joining', async () => {
      const lone = await open(urlA);
      assert.equal((await call(lone, 'heartbeat')).ok, true);
      const g = await startGame();
      assert.equal((await call(g.w, 'heartbeat')).ok, true);
    });

    test('a heartbeat broadcasts once when the opponent\'s heartbeat has gone stale', async () => {
      const g = await startGame();
      await servers[0].store.update(g.id, (r) => { r.players.b.lastSeen = Date.now() - 20000; });
      const before = g.w.states.length;
      assert.equal((await call(g.w, 'heartbeat')).ok, true);
      const st = await waitState(g.w, (s) => s.players.b?.connected && s.players.b.awaySince !== null);
      assert.ok(Date.now() - st.players.b.awaySince >= 20000);
      const after = g.w.states.length;
      assert.equal(after, before + 1);
      assert.equal((await call(g.w, 'heartbeat')).ok, true);
      await new Promise((r) => setTimeout(r, 100));
      assert.equal(g.w.states.length, after); // announced once per stale stretch
      assert.equal((await call(g.b, 'heartbeat')).ok, true); // b is back: broadcast again
      await waitState(g.w, (s) => g.w.states.indexOf(s) >= after && s.players.b.awaySince === null);
      const back = g.w.states.length;
      assert.equal((await call(g.w, 'heartbeat')).ok, true);
      await new Promise((r) => setTimeout(r, 100));
      assert.equal(g.w.states.length, back);
    });

    test('reconnect: a dropped player gets the same colour and position back', async () => {
      const g = await startGame();
      await call(g.w, 'move', { from: 'e2', to: 'e4' });
      g.b.disconnect();
      await waitState(g.w, (s) => s.players.b?.connected === false);
      const b2 = await open(urlA);
      assert.equal((await call(b2, 'rejoin', { playerId: randomUUID(), room: g.id })).code, 'NOT_IN_ROOM');
      const back = await call(b2, 'rejoin', { playerId: g.bId, room: g.id });
      assert.equal(back.ok, true, back.error);
      assert.equal(back.you, 'b');
      assert.match(back.room.fen, /4P3/);
      await waitState(g.w, (s) => s.players.b?.connected === true);
      assert.equal((await call(b2, 'move', { from: 'e7', to: 'e5' })).ok, true);
    });

    test('a stale disconnect does not mark a reconnected player offline', async () => {
      const g = await startGame();
      const b2 = await open(urlA);
      await call(b2, 'rejoin', { playerId: g.bId, room: g.id });
      g.b.disconnect();
      await new Promise((r) => setTimeout(r, 300));
      const room = await servers[0].store.get(g.id);
      assert.equal(room.players.b.connected, true);
      assert.equal(room.players.b.socketId, b2.id);
      assert.equal(g.w.states.at(-1).players.b.connected, true);
    });

    test('a failed joinGame does not forfeit the current game', async () => {
      const g = await startGame();
      assert.equal((await call(g.w, 'joinGame', { playerName: 'Alice', playerId: g.wId, room: 'ZZZZZZ' })).code, 'ROOM_NOT_FOUND');
      const other = await startGame();
      assert.equal((await call(g.w, 'joinGame', { playerName: 'Alice', playerId: g.wId, room: other.id })).code, 'ROOM_FULL');
      const room = await servers[0].store.get(g.id);
      assert.equal(room.game.status, 'playing');
      assert.equal(room.closed, false);
      assert.equal((await call(g.w, 'move', { from: 'e2', to: 'e4' })).ok, true);
    });

    test('a successful joinGame elsewhere leaves the previous room', async () => {
      const g = await startGame();
      const h = await open(urlA);
      const { room } = await call(h, 'createGame', { playerName: 'Hal', playerId: randomUUID() });
      assert.equal((await call(g.w, 'joinGame', { playerName: 'Alice', playerId: g.wId, room: room.id })).ok, true);
      const st = await waitState(g.b, (s) => s.closed === true);
      assert.equal(st.result.reason, 'left');
    });

    test('leaveGame mid-game closes the room and the opponent wins', async () => {
      const g = await startGame();
      assert.equal((await call(g.b, 'leaveGame')).ok, true);
      const st = await waitState(g.w, (s) => s.closed === true);
      assert.deepEqual(st.result, { winner: 'w', reason: 'left' });
      await new Promise((r) => setTimeout(r, 50));
      assert.ok(g.w.notices.some((n) => n.message.includes('Bob left')));
      assert.equal((await call(g.b, 'move', { from: 'e2', to: 'e4' })).code, 'NOT_IN_ROOM');
      // The leaver may not come back; the one who stayed can.
      const b2 = await open(urlA);
      assert.equal((await call(b2, 'rejoin', { playerId: g.bId, room: g.id })).code, 'NOT_IN_ROOM');
      const w2 = await open(urlA);
      const back = await call(w2, 'rejoin', { playerId: g.wId, room: g.id });
      assert.equal(back.ok, true, back.error);
      assert.equal(back.room.closed, true);
    });

    test('join errors: missing name, unknown room, full room', async () => {
      const a = await open(urlA);
      const c = await open(urlA);
      assert.equal((await call(a, 'createGame', { playerName: '  ' })).code, 'NAME_REQUIRED');
      assert.equal((await call(a, 'joinGame', { playerName: 'A', room: 'ZZZZZZ' })).code, 'ROOM_NOT_FOUND');
      const g = await startGame();
      assert.equal((await call(c, 'joinGame', { playerName: 'C', playerId: randomUUID(), room: g.id })).code, 'ROOM_FULL');
    });

    test('actions before joining a room are rejected', async () => {
      const s = await open(urlA);
      for (const [event, payload] of [
        ['move', { from: 'e2', to: 'e4' }], ['offerDraw'], ['respondDraw', { accept: true }], ['resign'],
        ['rematch'], ['claimTimeout'], ['claimAbandon'],
      ]) {
        assert.equal((await call(s, event, payload)).code, 'NOT_IN_ROOM', event);
      }
      assert.equal((await call(s, 'leaveGame')).ok, true);
    });

    test('malformed payloads never crash the server', async () => {
      const events = ['createGame', 'joinGame', 'rejoin', 'move', 'offerDraw', 'respondDraw', 'resign',
        'rematch', 'claimTimeout', 'claimAbandon', 'heartbeat', 'leaveGame'];
      const payloads = [undefined, 'x', [], 42, { from: {}, to: [] }];
      for (const event of events) {
        for (const payload of payloads) {
          const g = await startGame(); // fresh live game so every event runs in the right state
          const sock = ['createGame', 'joinGame', 'rejoin'].includes(event) ? await open(urlA) : g.w;
          const res = await new Promise((resolve) => {
            if (payload === undefined) sock.emit(event, resolve);
            else sock.emit(event, payload, resolve);
          });
          const label = `${event} ${JSON.stringify(payload)}`;
          assert.equal(typeof res.ok, 'boolean', label);
          const expectedCode = {
            createGame: 'NAME_REQUIRED', joinGame: 'NAME_REQUIRED', rejoin: 'ROOM_NOT_FOUND',
            move: 'ILLEGAL_MOVE', respondDraw: 'NO_OFFER', rematch: 'NOT_FINISHED', claimTimeout: 'NOT_YET',
            claimAbandon: 'NOT_YET',
          }[event];
          if (expectedCode) assert.equal(res.code, expectedCode, label);
          else assert.equal(res.ok, true, label); // offerDraw, resign, heartbeat, leaveGame are valid with any payload
        }
      }
      // emits without an ack callback must not throw either
      const g = await startGame();
      for (const event of events.filter((e) => e !== 'leaveGame' && e !== 'resign')) g.w.emit(event, 'x');
      await new Promise((r) => setTimeout(r, 100));
      assert.equal((await call(g.w, 'heartbeat')).ok, true);
      assert.equal((await fetch(urlA + '/')).ok, true);
    });
  });
}

suite('memory store (single instance)', async () => [await startServer(undefined)]);

const redisUrl = process.env.TEST_REDIS_URL;
if (redisUrl) {
  suite('redis store (two instances, players split across them)', async () => {
    const r = new Redis(redisUrl);
    await r.flushdb();
    await r.quit();
    return [await startServer(redisUrl), await startServer(redisUrl)];
  });
}
