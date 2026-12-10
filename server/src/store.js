// Room persistence. On Vercel, two players of the same room can be connected
// to different function instances, and a reconnect can land on yet another
// one, so room state must live in Redis. The in-memory store is for local
// development and tests (single process only).

import { GameError } from './game.js';

export const ROOM_TTL_SECONDS = 6 * 60 * 60; // idle rooms expire after 6h
const MAX_RETRIES = 10;

/** Mutators set this on the room to delete it instead of saving it. */
export const REMOVE = Symbol('remove');

export class MemoryStore {
  constructor() {
    this.rooms = new Map();
  }

  async create(id, room) {
    this.#sweep();
    if (this.rooms.has(id)) return false;
    this.rooms.set(id, { room: structuredClone(room), expires: Date.now() + ROOM_TTL_SECONDS * 1000 });
    return true;
  }

  #read(id) {
    this.#sweep();
    const entry = this.rooms.get(id);
    return entry ? structuredClone(entry.room) : null;
  }

  async get(id) {
    return this.#read(id);
  }

  // Fully synchronous read-modify-write, so concurrent events can't interleave.
  async update(id, mutate) {
    const room = this.#read(id);
    if (!room) throw new GameError('ROOM_NOT_FOUND', 'Room not found. Check the room code.');
    const result = mutate(room);
    if (room[REMOVE]) this.rooms.delete(id);
    else this.rooms.set(id, { room, expires: Date.now() + ROOM_TTL_SECONDS * 1000 });
    return { room, result };
  }

  #sweep() {
    const now = Date.now();
    for (const [id, entry] of this.rooms) if (entry.expires < now) this.rooms.delete(id);
  }

  async close() {}
}

// Compare-and-set: write only if the stored version still equals the one we read.
// ARGV: expectedVersion, newData, ttl, remove(0|1)
const CAS_SCRIPT = `
local current = tonumber(redis.call('HGET', KEYS[1], 'v') or '0')
if current ~= tonumber(ARGV[1]) then return 0 end
if ARGV[4] == '1' then
  redis.call('DEL', KEYS[1])
else
  redis.call('HSET', KEYS[1], 'v', current + 1, 'data', ARGV[2])
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[3]))
end
return 1
`;

export class RedisStore {
  constructor(redis, prefix = 'chess:room:') {
    this.redis = redis;
    this.prefix = prefix;
    redis.defineCommand('chessCas', { numberOfKeys: 1, lua: CAS_SCRIPT });
  }

  key(id) {
    return this.prefix + id;
  }

  async create(id, room) {
    return (await this.redis.chessCas(this.key(id), 0, JSON.stringify(room), ROOM_TTL_SECONDS, 0)) === 1;
  }

  async #read(id) {
    const [v, data] = await this.redis.hmget(this.key(id), 'v', 'data');
    return data ? { version: Number(v), room: JSON.parse(data) } : null;
  }

  async get(id) {
    return (await this.#read(id))?.room ?? null;
  }

  async update(id, mutate) {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const current = await this.#read(id);
      if (!current) throw new GameError('ROOM_NOT_FOUND', 'Room not found. Check the room code.');
      const { room, version } = current;
      const result = mutate(room); // may throw GameError -> nothing is written
      const remove = room[REMOVE] ? 1 : 0;
      const ok = await this.redis.chessCas(this.key(id), version, JSON.stringify(room), ROOM_TTL_SECONDS, remove);
      if (ok === 1) return { room, result };
      // Someone else wrote in between; re-read and retry.
    }
    throw new GameError('BUSY', 'The room is busy, please try again.');
  }

  async close() {
    await this.redis.quit();
  }
}
