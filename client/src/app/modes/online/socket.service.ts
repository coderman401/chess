import { DestroyRef, inject, Injectable, InjectionToken, signal } from '@angular/core';
import { io } from 'socket.io-client';
import { environment } from '../../../environments/environment';
import { Color, MoveInput, TimeControl } from '../../chess/types';
import { Ack, Connection, PublicRoomState } from './online.models';

/** The subset of a socket.io `Socket` the service uses; specs provide a fake. */
export interface SocketLike {
  connected: boolean;
  on(event: string, fn: (...args: any[]) => void): unknown;
  emit(event: string, ...args: any[]): unknown;
  connect(): unknown;
  disconnect(): unknown;
  io: { on(event: string, fn: (...args: any[]) => void): unknown };
}

export const SOCKET_FACTORY = new InjectionToken<(url: string, opts: object) => SocketLike>(
  'SOCKET_FACTORY',
  { providedIn: 'root', factory: () => (url, opts) => io(url, opts) as unknown as SocketLike },
);

const STORAGE_KEY = 'chess.online';
const HEARTBEAT_MS = 5000;
const ACK_TIMEOUT_MS = 10000;

interface Saved {
  playerId: string;
  room: string;
}

/** The server's player id format; `newPlayerId()` always matches it. */
const PLAYER_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

const newPlayerId = (): string =>
  globalThis.crypto?.randomUUID?.() ??
  Array.from({ length: 24 }, () => Math.floor(Math.random() * 36).toString(36)).join('');

@Injectable({ providedIn: 'root' })
export class SocketService {
  private readonly factory = inject(SOCKET_FACTORY);

  private readonly _connection = signal<Connection>('idle');
  private readonly _room = signal<PublicRoomState | null>(null);
  private readonly _you = signal<Color | null>(null);
  private readonly _serverOffset = signal(0);
  private readonly _saved = signal<Saved | null>(this.load());

  readonly connection = this._connection.asReadonly();
  readonly room = this._room.asReadonly();
  readonly you = this._you.asReadonly();
  /** `serverNow - Date.now()` (ms) at the latest `roomState`. */
  readonly serverOffset = this._serverOffset.asReadonly();

  private socket: SocketLike | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private hasConnected = false;
  /** Our colour in game `game` of the current room; colours swap on every rematch. */
  private seat: { color: Color; game: number } | null = null;
  /** The rejoin in flight, if any: leave() waits for it so the server has seated us first. */
  private rejoining: Promise<void> | null = null;
  /** Kept for the whole tab session so the same id is reused across rooms. */
  private playerId = this._saved()?.playerId ?? newPlayerId();

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.stopHeartbeat();
      this.socket?.disconnect();
    });
  }

  get hasSavedSession(): boolean {
    return this._saved() !== null;
  }

  /**
   * Connection state mapping (socket.io manager events):
   *  - connect() called            -> 'connecting'
   *  - socket 'connect'            -> 'connected' (and `rejoin` if a session is saved)
   *  - socket 'disconnect'         -> 'idle' if we asked for it, else 'reconnecting'
   *                                   (socket.io retries by itself, except after a server-side
   *                                   kick, where we call socket.connect() manually)
   *  - io 'reconnect_attempt'      -> 'reconnecting'
   *  - socket 'connect_error'      -> 'offline' if the browser reports no network,
   *                                   else 'reconnecting' (or 'connecting' before the first connect)
   *  - io 'reconnect_failed'       -> 'offline' (retries exhausted)
   */
  connect(): void {
    if (this.socket) {
      if (!this.socket.connected) this.socket.connect();
      return;
    }
    const s = this.factory(environment.socketUrl, {
      path: '/api/socket-io/socket.io',
      transports: ['websocket'],
    });
    this.socket = s;
    this._connection.set('connecting');

    s.on('connect', () => {
      this.hasConnected = true;
      this._connection.set('connected');
      this.syncHeartbeat();
      const saved = this._saved();
      if (saved) {
        const p = this.rejoin(saved).finally(() => {
          if (this.rejoining === p) this.rejoining = null;
        });
        this.rejoining = p;
      }
    });
    s.on('disconnect', (reason: string) => {
      this.stopHeartbeat();
      if (reason === 'io client disconnect') {
        this._connection.set('idle');
        return;
      }
      this._connection.set('reconnecting');
      if (reason === 'io server disconnect') s.connect();
    });
    s.on('connect_error', () => {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      this._connection.set(offline ? 'offline' : this.hasConnected ? 'reconnecting' : 'connecting');
    });
    s.io.on('reconnect_attempt', () => this._connection.set('reconnecting'));
    s.io.on('reconnect_failed', () => this._connection.set('offline'));
    s.on('roomState', (st: PublicRoomState) => {
      // Only for the room we are in: a broadcast can still arrive after leave() or before the
      // ack of a create/join/rejoin that switched rooms.
      if (st.id === this._saved()?.room) this.applyState(st);
    });
  }

  disconnect(): void {
    this.stopHeartbeat();
    this.socket?.disconnect();
    this.socket = null;
    this.hasConnected = false;
    this._connection.set('idle');
  }

  async createGame(
    playerName: string,
    timeControl: TimeControl,
  ): Promise<Ack<{ room: PublicRoomState; you: Color; playerId: string }>> {
    const r = await this.send<{ room: PublicRoomState; you: Color; playerId: string }>(
      'createGame',
      {
        playerName,
        playerId: this.playerId,
        timeControl,
      },
    );
    if (r.ok) this.enter(r.room, r.you);
    return r;
  }

  async joinGame(
    playerName: string,
    code: string,
  ): Promise<Ack<{ room: PublicRoomState; you: Color }>> {
    const r = await this.send<{ room: PublicRoomState; you: Color }>('joinGame', {
      playerName,
      playerId: this.playerId,
      room: code,
    });
    if (r.ok) this.enter(r.room, r.you);
    return r;
  }

  move(m: MoveInput): Promise<Ack<object>> {
    return this.send('move', m);
  }
  offerDraw(): Promise<Ack<object>> {
    return this.send('offerDraw');
  }
  respondDraw(accept: boolean): Promise<Ack<object>> {
    return this.send('respondDraw', { accept });
  }
  resign(): Promise<Ack<object>> {
    return this.send('resign');
  }
  rematch(): Promise<Ack<object>> {
    return this.send('rematch');
  }
  claimTimeout(): Promise<Ack<object>> {
    return this.send('claimTimeout');
  }
  claimAbandon(): Promise<Ack<object>> {
    return this.send('claimAbandon');
  }

  /**
   * Leaves the room. On a failed ack (offline, no answer) the session is kept: the server
   * never heard it, so the player is still seated and the game goes on.
   */
  async leave(): Promise<Ack<object>> {
    if (this.rejoining) await this.rejoining; // a leave the server gets before the rejoin is lost
    const r = await this.send<object>('leaveGame');
    if (r.ok) this.clearSession();
    return r;
  }

  /** Remaining ms for `color` now, interpolated against the server clock; null when untimed. */
  clockMs(color: Color, nowMs: number = Date.now()): number | null {
    const r = this._room();
    if (!r?.clocks) return null;
    let ms = r.clocks[color];
    if (r.clockRunning && r.turn === color) {
      ms -= nowMs + this._serverOffset() - r.serverNow;
    }
    return Math.max(0, ms);
  }

  private async rejoin(saved: Saved): Promise<void> {
    const r = await this.send<{ room: PublicRoomState; you: Color }>('rejoin', saved);
    // A late answer for a session that was left or replaced (new game) in the meantime.
    if (this._saved() !== saved) return;
    if (r.ok) {
      this.seat = { color: r.you, game: r.room.gameNumber };
      this.applyState(r.room);
    } else if (r.code === 'NOT_IN_ROOM' || r.code === 'ROOM_NOT_FOUND') {
      this.clearSession();
    }
  }

  /** The ack's `room` is the full public state (same shape as `roomState`), not just the code. */
  private enter(state: PublicRoomState, you: Color): void {
    this.seat = { color: you, game: state.gameNumber };
    this.save({ playerId: this.playerId, room: state.id });
    this.applyState(state);
    this.syncHeartbeat();
  }

  private applyState(st: PublicRoomState): void {
    this._serverOffset.set(st.serverNow - Date.now());
    this._room.set(st);
    const seat = this.seat;
    if (seat) this._you.set((st.gameNumber - seat.game) % 2 ? other(seat.color) : seat.color);
    this.syncHeartbeat();
  }

  private clearSession(): void {
    this._room.set(null);
    this._you.set(null);
    this.seat = null;
    this._saved.set(null);
    this.stopHeartbeat();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* storage unavailable */
    }
  }

  private send<T>(event: string, payload?: object): Promise<Ack<T>> {
    const s = this.socket;
    if (!s?.connected) {
      return Promise.resolve({ ok: false, code: 'OFFLINE', error: 'Not connected to the server.' });
    }
    return new Promise((resolve) => {
      const timer = setTimeout(
        () => resolve({ ok: false, code: 'TIMEOUT', error: 'The server did not respond.' }),
        ACK_TIMEOUT_MS,
      );
      const ack = (r: Ack<T>) => {
        clearTimeout(timer);
        resolve(r);
      };
      if (payload === undefined) s.emit(event, ack);
      else s.emit(event, payload, ack);
    });
  }

  private syncHeartbeat(): void {
    const active = this._room() !== null && this.socket?.connected === true;
    if (!active) return this.stopHeartbeat();
    if (this.heartbeat) return;
    this.heartbeat = setInterval(() => {
      if (this._room() && this.socket?.connected) this.socket.emit('heartbeat', () => undefined);
    }, HEARTBEAT_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
  }

  private load(): Saved | null {
    try {
      const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      return v &&
        typeof v.playerId === 'string' &&
        PLAYER_ID_RE.test(v.playerId) &&
        typeof v.room === 'string'
        ? v
        : null;
    } catch {
      return null;
    }
  }

  private save(s: Saved): void {
    this._saved.set(s);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch {
      /* storage unavailable */
    }
  }
}
