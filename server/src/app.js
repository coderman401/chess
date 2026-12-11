import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';

import {
  GameError, colorOf, createRoom, generateRoomCode, joinRoom, normalizeRoomCode, playMove,
  publicState, sanitizeName,
} from './game.js';
import {
  canRejoin, claimAbandon, claimTimeout, leaveRoom, markConnected, markDisconnected, markSeen,
  offerDraw, requestRematch, respondDraw, resign, staleOpponent,
} from './session.js';
import { MemoryStore, RedisStore, REMOVE } from './store.js';

const PLAYER_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const TIME_CONTROLS = [3, 5, 10, 15, 30];

/**
 * Socket.IO listens on `/socket.io/`. On Vercel the function is reached at
 * `/api/socket-io/socket.io/`, so strip any prefix before Socket.IO sees the
 * URL. The same server then works locally, on Vercel and behind any proxy.
 */
function normalizeUrl(req) {
  const i = req.url.indexOf('/socket.io/');
  if (i > 0) req.url = req.url.slice(i);
}

function parseOrigins(value) {
  if (!value || value.trim() === '*') return '*';
  return value.split(',').map((o) => o.trim()).filter(Boolean);
}

const notInRoom = () => new GameError('NOT_IN_ROOM', 'You are no longer part of this room.');
const timedOut = () => new GameError('GAME_OVER', 'The game is over (out of time).');

export function createSocketServer({
  redisUrl = process.env.REDIS_URL || process.env.KV_URL,
  corsOrigin = process.env.CORS_ORIGIN,
  logger = console,
} = {}) {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', service: 'chess-socket', store: redisUrl ? 'redis' : 'memory' }));
  });

  const io = new Server(server, {
    cors: { origin: parseOrigins(corsOrigin) },
    pingInterval: 20000,
    pingTimeout: 20000,
  });
  server.prependListener('request', normalizeUrl);
  server.prependListener('upgrade', normalizeUrl);

  let store;
  const redisClients = [];
  if (redisUrl) {
    const opts = { maxRetriesPerRequest: 3, lazyConnect: false };
    const cmd = new Redis(redisUrl, opts);
    const pub = new Redis(redisUrl, opts);
    const sub = pub.duplicate();
    for (const c of [cmd, pub, sub]) c.on('error', (e) => logger.error('[redis]', e.message));
    redisClients.push(cmd, pub, sub);
    // The adapter fans room broadcasts out to sockets on every instance.
    io.adapter(createAdapter(pub, sub));
    store = new RedisStore(cmd);
  } else {
    store = new MemoryStore();
  }

  const broadcast = (room) => io.to(room.id).emit('roomState', publicState(room, Date.now()));

  /** Wraps a handler so it always answers its ack with { ok, ... } or { ok: false, code, error }. */
  const handler = (fn) => async (payload, ack) => {
    if (typeof payload === 'function') [payload, ack] = [{}, payload];
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      reply({ ok: true, ...(await fn(payload ?? {})) });
    } catch (err) {
      if (err instanceof GameError) {
        reply({ ok: false, code: err.code, error: err.message, ...err.extra });
      } else {
        logger.error('[socket]', err);
        reply({ ok: false, code: 'SERVER_ERROR', error: 'Something went wrong, please try again.' });
      }
    }
  };

  io.on('connection', (socket) => {
    const requirePlayerId = (value) => {
      if (value === undefined || value === null) return randomUUID();
      if (typeof value !== 'string' || !PLAYER_ID_RE.test(value)) {
        throw new GameError('BAD_PLAYER_ID', 'Invalid player id.');
      }
      return value;
    };
    const requireName = (value) => {
      const name = sanitizeName(value);
      if (!name) throw new GameError('NAME_REQUIRED', 'Please enter your name.');
      return name;
    };
    const requireTimeControl = (value) => {
      if (value === undefined || value === null) return null;
      if (!TIME_CONTROLS.includes(value)) {
        throw new GameError('BAD_TIME_CONTROL', 'Choose a valid time control.');
      }
      return value;
    };
    const current = () => {
      const { room, playerId } = socket.data;
      if (!room) throw new GameError('NOT_IN_ROOM', 'You are not in a game room.');
      return { roomId: room, playerId };
    };

    const seat = (room, color, playerId) => {
      socket.join(room.id);
      socket.data = { room: room.id, playerId };
      broadcast(room);
      return { room: publicState(room, Date.now()), you: color, playerId };
    };

    // Leaves whatever room this socket is in (used before create/join and on 'leaveGame').
    const leaveSeat = async ({ room: roomId, playerId }) => {
      if (!roomId) return;
      socket.leave(roomId);
      try {
        const { room, result: name } = await store.update(roomId, (r) => {
          const color = colorOf(r, playerId);
          if (!color || r.players[color].socketId !== socket.id) return null; // taken over by a newer connection
          const leaving = r.players[color].name;
          if (leaveRoom(r, color, Date.now()).remove) r[REMOVE] = true;
          return leaving;
        });
        if (name && !room[REMOVE]) {
          broadcast(room);
          io.to(roomId).emit('notice', { message: `${name} left the room.` });
        }
      } catch (err) {
        if (!(err instanceof GameError)) logger.error('[leave]', err);
      }
    };

    const leaveCurrent = async () => {
      const prev = socket.data;
      socket.data = {};
      await leaveSeat(prev);
    };

    /**
     * Runs a game action for this socket's player. `act(room, color, now)` may return
     * { flagged: true } when the clock ended the game instead; the new state is then
     * broadcast and the caller is told the game is over.
     */
    const action = async (act) => {
      const { roomId, playerId } = current();
      const { room, result } = await store.update(roomId, (r) => {
        const color = colorOf(r, playerId);
        if (!color) throw notInRoom();
        return act(r, color, Date.now());
      });
      broadcast(room);
      if (result?.flagged) throw timedOut();
      return {};
    };

    socket.on('createGame', handler(async ({ playerName, playerId, timeControl }) => {
      const name = requireName(playerName);
      const id = requirePlayerId(playerId);
      const minutes = requireTimeControl(timeControl);
      await leaveCurrent();
      for (let i = 0; i < 5; i++) {
        const room = createRoom(generateRoomCode(), { id, name, socketId: socket.id }, minutes, Date.now());
        if (await store.create(room.id, room)) return seat(room, 'w', id);
      }
      throw new GameError('BUSY', 'Could not create a room, please try again.');
    }));

    socket.on('joinGame', handler(async ({ playerName, playerId, room: code }) => {
      const name = requireName(playerName);
      const id = requirePlayerId(playerId);
      const roomId = normalizeRoomCode(code);
      if (!roomId) throw new GameError('ROOM_REQUIRED', 'Please enter a room code.');
      // Join first: a failed join (bad code, full, closed) must not forfeit the current game.
      const prev = socket.data;
      const { room, result: color } = await store.update(roomId, (r) =>
        joinRoom(r, { id, name, socketId: socket.id }, Date.now()));
      if (prev.room && prev.room !== roomId) await leaveSeat(prev);
      return seat(room, color, id);
    }));

    // Restores a seat after a dropped connection (network blip, Vercel max duration, redeploy...).
    socket.on('rejoin', handler(async ({ playerId, room: code }) => {
      const id = requirePlayerId(playerId);
      const roomId = normalizeRoomCode(code);
      const { room, result: color } = await store.update(roomId, (r) => {
        const c = canRejoin(r, id);
        if (!c) throw new GameError('NOT_IN_ROOM', 'You are no longer part of this room.');
        markConnected(r, c, socket.id, Date.now());
        return c;
      });
      if (socket.data.room && socket.data.room !== roomId) socket.leave(socket.data.room); // unsubscribe only
      return seat(room, color, id);
    }));

    socket.on('move', handler(({ from, to, promotion }) =>
      action((r, color, now) => playMove(r, color, { from, to, promotion }, now))));

    socket.on('offerDraw', handler(() => action((r, color, now) => offerDraw(r, color, now))));

    socket.on('respondDraw', handler(({ accept }) =>
      action((r, color, now) => respondDraw(r, color, accept === true, now))));

    socket.on('resign', handler(() => action((r, color, now) => resign(r, color, now))));

    socket.on('rematch', handler(() => action((r, color, now) => { requestRematch(r, color, now); })));

    socket.on('claimTimeout', handler(() => action((r, _color, now) => claimTimeout(r, now))));

    socket.on('claimAbandon', handler(() => action((r, color, now) => claimAbandon(r, color, now))));

    socket.on('heartbeat', handler(async () => {
      const { room: roomId, playerId } = socket.data;
      if (!roomId) return {};
      try {
        const { room, result: changed } = await store.update(roomId, (r) => {
          const color = colorOf(r, playerId);
          if (!color || r.players[color].socketId !== socket.id) return false;
          const now = Date.now();
          const back = markSeen(r, color, now);
          // The opponent's socket may have died without a disconnect event: once its heartbeat
          // goes stale, tell the room (once), so the "offline" badge and the countdown show.
          const stale = staleOpponent(r, color, now);
          return back || stale;
        });
        if (changed) broadcast(room);
      } catch (err) {
        if (!(err instanceof GameError)) throw err; // room gone: nothing to refresh
      }
      return {};
    }));

    socket.on('leaveGame', handler(async () => {
      await leaveCurrent();
      return {};
    }));

    socket.on('disconnect', async () => {
      const { room: roomId, playerId } = socket.data;
      if (!roomId) return;
      try {
        const { room, result: changed } = await store.update(roomId, (r) => {
          const color = colorOf(r, playerId);
          if (!color || r.players[color].socketId !== socket.id) return false; // already reconnected elsewhere
          markDisconnected(r, color, Date.now());
          return true;
        });
        if (changed) broadcast(room);
      } catch (err) {
        if (!(err instanceof GameError)) logger.error('[disconnect]', err);
      }
    });
  });

  const close = async () => {
    io.close();
    await Promise.all(redisClients.map((c) => c.quit().catch(() => {})));
  };

  return { server, io, store, close };
}
