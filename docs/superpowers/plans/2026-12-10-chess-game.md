# Chess Game Implementation Plan

> **Update:** the Socket.IO server (`server/` below) has since moved to its own repo, `chess-socket`,
> deployed at https://chess-socket.vercel.app. This repo is now the client only; the server
> sections here are kept as history.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A chess game with Computer (Easy/Hard/Expert), Pass & play and Online modes: an Angular 21 client on Firebase Hosting and a Node Socket.IO server on Vercel.

**Architecture:** One repo with two apps. `server/` is a server-authoritative Socket.IO server modelled on `xo-socket` (pure room logic + Redis/in-memory store + Vercel Function entry). It uses `chess.js` for rules and decides all clock and abandonment deadlines lazily, on events and client claims. `client/` is a zoneless, signals-first Angular 21 app built on `@thehoperitual/ui`, with its own SVG board and pieces, `chess.js` for local play and legal-move hints, and Stockfish (WASM, lite single-threaded) in a Web Worker for the computer.

**Tech Stack:** Node ≥ 20, Socket.IO 4.8, ioredis 5, `@socket.io/redis-adapter` 8, `chess.js` 1.4, `node:test`; Angular 21.2.x, `@thehoperitual/ui` 1.1.0, `@angular/cdk` 21, `@angular/aria` 21, `socket.io-client` 4.8, `stockfish` 19.0.1, Vitest (Angular 21 default runner).

**Spec:** `docs/superpowers/specs/2026-12-10-chess-game-design.md` (read it; this plan argues from it).
**Reference code** (read, don't copy blindly):
- `xo-socket`: clone `https://github.com/coderman401/xo-socket` (private; the session has access). Files: `src/app.js`, `src/store.js`, `src/game.js`, `api/socket-io.js`, `server.js`, `vercel.json`, `test/socket.test.js`.
- XO client: `https://github.com/coderman401/angular-demos`, path `projects/tictactoe` (`game.component.*`, `services/socket.service.ts`, `services/sound.service.ts`, `components/mascot`, `components/confetti`, `styles.scss`).
- UI library usage guide ships in the package: `client/node_modules/@thehoperitual/ui/skills/thehoperitual-ui/SKILL.md` and `references/components.md`, `references/setup.md`. Read these before writing any UI.

## Global Constraints

- Angular **21.2.26 or a later 21.x** (not 22): `@thehoperitual/ui` 1.1.0 peers on `@angular/core ^21.2.26`, `@angular/cdk ^21.2.0`, `@angular/aria ^21.2.0`, `rxjs ^7.8.0`.
- Client is standalone, signals-first, **zoneless**, `ChangeDetectionStrategy.OnPush` everywhere. No Angular Material.
- Server is ESM (`"type": "module"`), Node ≥ 20, no TypeScript build step (plain JS with JSDoc, like `xo-socket`).
- Socket client config: `io(SOCKET_URL, { path: '/api/socket-io/socket.io', transports: ['websocket'] })`.
- Server env: `REDIS_URL` or `KV_URL` (required on Vercel), `CORS_ORIGIN` (comma-separated; must include the Firebase origin), `PORT` (local, default `1224`).
- Stockfish: npm `stockfish@19.0.1`, files `bin/stockfish-19-lite-single.js` + `.wasm`, copied into the build as assets, **not** committed. Ship `Copying.txt` (GPL-3) with the build and show a credits line in the UI.
- Board colours (from the spec): light square `#ffffff`, dark square `#f2f4f5`, frame `#e7eced`; black piece body `#616161`, highlight `#888888`; white piece body `#d8e4ec`, outline `#9bb0bb`; piece shadow `#e5e5e5`.
- Brand (XO): primary cyan `#00bcd4`, secondary lime `#aeea00`; fonts Fredoka (display) + Nunito (UI).
- Time controls: Easy **20 min fixed**; Hard **default 15**, Expert **default 10**, both editable to **5/10/15/20/30**; Pass & play and Online: **Free time** or **3/5/10/15/30** min per side; vs computer only the human's clock exists.
- Abandon after **60 s** disconnected on own turn; heartbeat-stale after **15 s**. Room TTL 6 h (as xo-socket). Room codes: 6 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`.
- Online leave or abandon during a game → **opponent wins**; a room whose player left is closed (nobody can join it).
- Pieces are original drawings; never copy Duolingo artwork. `docs/reference/board-style-reference.png` is style reference only.
- Every commit message ends with the session attribution lines the harness provides.

## Review Focus

1. **Reload mid-online-game with the clock running** — the clocks shown after `rejoin` must match the server (client clock may be skewed by minutes). Pinned in Task 9 (`serverOffset` test).
2. **Moves that arrive late or twice** — a move that arrives after the mover's flag time loses on time instead of being played. A double-click resending a move gets `NOT_YOUR_TURN`, not a second move. Pinned in Task 2.
3. **Malformed move payloads** (missing promotion, bad squares, non-object payloads) → `ILLEGAL_MOVE`, never a crash or a corrupted room. Pinned in Task 1.
4. **Undo, New game or a difficulty change while the engine is thinking** — a stale `bestmove` must never be played on the new position. Pinned in Task 6.
5. **Stockfish fails to load** (offline, worker error) → the user sees an error with Retry; the game is never stuck on "thinking". Pinned in Task 6.

---

## File Structure

```
server/
  package.json            scripts: start, dev, test
  server.js               local entry (copy xo-socket pattern)
  api/socket-io.js        Vercel Function entry
  vercel.json             rewrites (copy xo-socket)
  README.md               run/deploy/protocol
  src/game.js             room creation, joining, moves, results, publicState (pure)
  src/clock.js            remaining time, lazy flag detection (pure)
  src/session.js          draw offers, resign, rematch, leave, abandon, presence (pure)
  src/store.js            MemoryStore + RedisStore (copy xo-socket, prefix 'chess:room:')
  src/app.js              Socket.IO wiring
  test/game.test.js  test/clock.test.js  test/session.test.js  test/socket.test.js
client/                   Angular 21 workspace (ng new)
  firebase.json  .firebaserc
  src/styles.scss         app tokens + fonts (XO look)
  src/theme/chess-theme.css   generated @thehoperitual/ui theme (cyan/lime)
  src/environments/environment.ts, environment.prod.ts   socketUrl
  src/app/app.ts, app.routes.ts, app.config.ts   shell + mode switcher
  src/app/chess/types.ts          Color, ResultReason, GameResult, MoveInput, TimeControl
  src/app/chess/local-game.ts     LocalGame (chess.js wrapper)
  src/app/chess/chess-clock.ts    ChessClock (pure, injected now)
  src/app/board/geometry.ts       square <-> grid with orientation
  src/app/board/pieces.ts         SVG piece art
  src/app/board/board.ts          BoardComponent
  src/app/board/promotion-picker.ts
  src/app/engine/difficulty.ts    difficulty presets
  src/app/engine/stockfish.service.ts
  src/app/shared/…                mascot, sound.service, confetti, result-toast, player-card,
                                  move-list, stats.service, stats-dialog, time-control-picker
  src/app/modes/computer/computer-page.ts
  src/app/modes/pass-play/pass-play-page.ts
  src/app/modes/online/online-page.ts, socket.service.ts, online.models.ts, lobby.ts, invite.ts
README.md (root)          what it is, how to run both, deploy, credits
```

---

### Task 1: Server — room logic and moves

**Files:**
- Create: `server/package.json`, `server/src/game.js`, `server/test/game.test.js`, `server/.gitignore`

**Interfaces:**
- Produces (all exported from `server/src/game.js`):
  - `class GameError extends Error { constructor(code: string, message: string, extra?: object) }`
  - `generateRoomCode(length = 6): string`, `normalizeRoomCode(v): string`, `sanitizeName(v): string` (max 24) — same behaviour as xo-socket.
  - `createRoom(id, host: {id, name, socketId}, timeControlMinutes: number|null, now: number): Room` — host sits as White.
  - `joinRoom(room, player: {id, name, socketId}, now): 'w'|'b'` — returns existing colour if `player.id` already seated; errors `ROOM_FULL`, `ROOM_CLOSED`. Seating the second player starts game 1 (`status: 'playing'`, `turnStartedAt = now`).
  - `colorOf(room, playerId): 'w'|'b'|null`
  - `loadChess(room): Chess` — replays `room.game.moves` from the start position (needed for threefold).
  - `playMove(room, color, input: {from, to, promotion?}, now): { flagged: boolean }` — errors `WAITING`, `GAME_OVER`, `NOT_YOUR_TURN`, `ILLEGAL_MOVE`. Calls `checkFlag` (Task 2) first; Task 1 stubs it as a no-op import from `./clock.js`.
  - `finishGame(room, winner: 'w'|'b'|null, reason: ResultReason): void` — sets result, `status: 'finished'`, increments `players[winner].score` or `room.draws`, clears `drawOffer`.
  - `publicState(room, now): PublicRoomState`
- Room shape: `{ id, timeControlMs: number|null, players: { w: Player|null, b: Player|null }, draws, gameNumber, closed: boolean, closedReason: 'left'|null, game: { moves: {from,to,promotion?,san}[], status: 'waiting'|'playing'|'finished', result: {winner, reason}|null, clocks: {w:number,b:number}|null, turnStartedAt: number|null, drawOffer: 'w'|'b'|null, rematch: {w:boolean,b:boolean} } }`
- Player: `{ id, name, socketId, connected: true, lastSeen: number, disconnectedAt: number|null, score: 0, left: false }`
- `ResultReason`: `'checkmate'|'stalemate'|'threefold'|'fifty-move'|'insufficient'|'timeout'|'timeout-insufficient'|'resigned'|'draw-agreed'|'abandoned'|'left'`
- `PublicRoomState`: `{ id, gameNumber, timeControlMinutes, fen, moves: {san,from,to}[], turn: 'w'|'b', status, result, clocks: {w,b}|null /* remaining ms at serverNow */, clockRunning: boolean, serverNow, players: { w: PublicPlayer|null, b: PublicPlayer|null }, draws, drawOffer, rematch, closed, closedReason }`, `PublicPlayer = { name, connected, awaySince: number|null, score }`. Player ids and socket ids are never sent.

- [ ] **Step 1: Scaffold `server/package.json`** — name `chess-socket`, `"type": "module"`, scripts `start: node server.js`, `dev: node --watch server.js`, `test: node --test --test-concurrency=1 test/*.test.js`; deps `chess.js@^1.4.0`, `socket.io@^4.8.1`, `ioredis@^5.4.1`, `@socket.io/redis-adapter@^8.3.0`; devDeps `socket.io-client@^4.8.1`; `engines.node >=20`. Run `npm install` in `server/`.

- [ ] **Step 2: Write failing tests in `server/test/game.test.js`**

```js
test('host is white, joiner is black, game starts when both seated', () => {
  const r = createRoom('ABCDEF', host, 10, 1000);
  assert.equal(r.game.status, 'waiting');
  assert.equal(joinRoom(r, guest, 2000), 'b');
  assert.equal(r.game.status, 'playing');
  assert.deepEqual(r.game.clocks, { w: 600000, b: 600000 });
});
test('free time room has null clocks', () => { /* createRoom(..., null, ...) → game.clocks === null after join */ });
test('third player gets ROOM_FULL; rejoining seated id returns its colour', ...);
test('joining a closed room gets ROOM_CLOSED', ...);
test('legal move updates fen and san; turn passes', () => {
  playMove(r, 'w', { from: 'e2', to: 'e4' }, 3000);
  assert.equal(publicState(r, 3000).turn, 'b');
  assert.equal(r.game.moves[0].san, 'e4');
});
test('wrong side gets NOT_YOUR_TURN', ...);
test('malformed input gets ILLEGAL_MOVE and leaves room unchanged', () => {
  for (const bad of [null, 'e2e4', {}, { from: 'z9', to: 'e4' }, { from: 'e2', to: 'e5' }, { from: 'e2', to: 'e4', promotion: 'k' }])
    assert.throws(() => playMove(r, 'w', bad, 3000), { code: 'ILLEGAL_MOVE' });
  assert.equal(r.game.moves.length, 0);
});
test('pawn reaching last rank without promotion defaults to queen', ...);  // chess.js requires promotion; default 'q'
test("fool's mate ends with checkmate, black wins, black score 1", ...);   // f3 e5 g4 Qh4#
test('stalemate, threefold and insufficient material end as draws with the right reason', ...); // use short known sequences; threefold: Nf3 Nf6 Ng1 Ng8 ×2
test('move after game over gets GAME_OVER; before opponent joins gets WAITING', ...);
test('publicState never contains player ids or socket ids', () => {
  const json = JSON.stringify(publicState(r, 3000));
  assert.ok(!json.includes(host.id) && !json.includes(host.socketId));
});
```

- [ ] **Step 3: Run** `cd server && npm test` — Expected: FAIL (module not found).

- [ ] **Step 4: Implement `server/src/game.js`** per the Interfaces block. Validate input shape before calling chess.js (`from`/`to` must match `/^[a-h][1-8]$/`, `promotion` ∈ `q r b n` or absent); wrap chess.js's thrown error into `ILLEGAL_MOVE`. After each move check `isCheckmate`, `isStalemate`, `isThreefoldRepetition`, `isInsufficientMaterial`, and the 50-move rule via `isDraw()` when none of the others hold → reason `fifty-move`. Create `server/src/clock.js` with `export function checkFlag() { return false; }` and `export function remaining(room, color, now)` returning the stored clock, both to be filled in Task 2.

- [ ] **Step 5: Run** `npm test` — Expected: all game tests PASS.

- [ ] **Step 6: Commit** `git add server && git commit -m "feat(server): chess room logic with chess.js"`

---

### Task 2: Server — clocks and lazy flag detection

**Files:**
- Modify: `server/src/clock.js`, `server/src/game.js` (call sites)
- Test: `server/test/clock.test.js`

**Interfaces:**
- Consumes: Room, `finishGame` from Task 1.
- Produces (`server/src/clock.js`):
  - `clockRunning(room): boolean` — true iff `clocks` not null, status `playing`, and `moves.length >= 1` (White's clock doesn't run before the first move).
  - `remaining(room, color, now): number` — stored ms minus `now - turnStartedAt` if `color` is to move and `clockRunning`; never below 0.
  - `checkFlag(room, now): boolean` — if the side to move has `remaining === 0`, finish the game: winner = other side with reason `timeout`, unless the other side has insufficient mating material (only king, or king + single bishop/knight) → draw `timeout-insufficient`. Returns true if it ended the game.
  - `chargeMove(room, color, now): void` — called by `playMove` after a legal move: deducts elapsed time from mover's clock, sets `turnStartedAt = now`.
- `publicState` uses `remaining` for `clocks` and sets `clockRunning`.

- [ ] **Step 1: Write failing tests in `server/test/clock.test.js`**

```js
test('clock does not run before white moves', () => {
  // created+joined at t=0 with 5 min; at t=100000 white still has 300000
});
test('after e4, black clock runs; white was charged nothing for the first move', ...);
test('remaining is clamped at 0', ...);
test('move arriving after the mover flagged loses on time and is not played', () => {
  // 3 min room; e4 at t=1000; black moves at t=1000+180001
  const res = playMove(r, 'b', { from: 'e7', to: 'e5' }, 181001);
  assert.deepEqual(res, { flagged: true });
  assert.deepEqual(r.game.result, { winner: 'w', reason: 'timeout' });
  assert.equal(r.game.moves.length, 1);
});
test('flag against lone king is a draw (timeout-insufficient)', ...); // load a room whose moves leave white with bare king — build via a short forced line or set moves manually and replay
test('same move sent twice: second gets NOT_YOUR_TURN', ...);
test('free-time rooms never flag', ...);
```

- [ ] **Step 2: Run** `npm test` — Expected: new tests FAIL.
- [ ] **Step 3: Implement** `clock.js` per Interfaces. `playMove` now returns `{ flagged: boolean }`: it calls `checkFlag(room, now)` first and, if that ended the game, returns `{ flagged: true }` **without throwing** (the store only saves when the mutator doesn't throw, and the timeout result must be saved). Otherwise it plays the move, calls `chargeMove`, and returns `{ flagged: false }`. In Task 4, `app.js` broadcasts and replies `{ ok: false, code: 'GAME_OVER' }` when `flagged` is true. Update Task 1's `playMove` signature to match.
- [ ] **Step 4: Run** `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(server): server-side chess clocks`

---

### Task 3: Server — draws, resign, rematch, leave, abandon, presence

**Files:**
- Create: `server/src/session.js`, `server/test/session.test.js`

**Interfaces:**
- Consumes: `finishGame`, `checkFlag`, `colorOf`.
- Produces (`server/src/session.js`). Each game action (`offerDraw`, `respondDraw`, `resign`, `claimAbandon`) first calls `checkFlag(room, now)` and, if that ended the game, returns `{ flagged: true }` without throwing (same rule as `playMove`); otherwise returns `{ flagged: false }`:
  - `offerDraw(room, color, now)` — errors `GAME_OVER`, `DRAW_PENDING` (offer already open). Any legal move clears `drawOffer` (add to `playMove`).
  - `respondDraw(room, color, accept: boolean, now)` — error `NO_OFFER` if no offer from the opponent; accept → draw `draw-agreed`; decline → clear offer.
  - `resign(room, color, now)` — error `GAME_OVER`; opponent wins `resigned`.
  - `requestRematch(room, color)` — error `NOT_FINISHED`, `ROOM_CLOSED`; when both flags set: swap `players.w`/`players.b`, `gameNumber++`, fresh game (same time control), `status: 'playing'`, `turnStartedAt = now`.
  - `leaveRoom(room, color, now): { remove: boolean }` — if `playing`: opponent wins `left`. Mark `players[color].left = true`, `room.closed = true`, `closedReason = 'left'`. `remove: true` when both players have left.
  - `markSeen(room, color, now)` (heartbeat), `markDisconnected(room, color, now)`, `markConnected(room, color, socketId, now)`.
  - `awaySince(player, now): number|null` — `disconnectedAt` if not connected; `lastSeen` if `now - lastSeen > 15000`; else null.
  - `claimAbandon(room, claimerColor, now)` — opponent must be away, game `playing`, opponent to move, and `now - max(awaySince, turnStartedAt) >= 60000`; else error `NOT_YET` with `extra.retryInMs`. On success claimer wins `abandoned`.
  - `claimTimeout(room, now)` — runs `checkFlag`; error `NOT_YET` with `retryInMs` if nobody has flagged.
- Export `ABANDON_MS = 60000`, `HEARTBEAT_STALE_MS = 15000`.

- [ ] **Step 1: Write failing tests** — one per behaviour above, including:

```js
test('leaving mid-game gives the opponent the win and closes the room', () => {
  leaveRoom(r, 'b', 5000);
  assert.deepEqual(r.game.result, { winner: 'w', reason: 'left' });
  assert.equal(r.players.w.score, 1);
  assert.equal(r.closed, true);
  assert.throws(() => joinRoom(r, stranger, 6000), { code: 'ROOM_CLOSED' });
});
test('leaving after the game ended changes no result or score', ...);
test('claimAbandon before 60 s gets NOT_YET with retryInMs', ...);
test('disconnect before own turn counts from turn start, not from disconnect', ...);
test('heartbeat older than 15 s counts as away even if connected flag is true', ...);
test('abandoned player can rejoin, sees result, and rematch works if room open', ...);
test('rematch swaps colours, keeps time control and scores', ...);
test('a move clears a pending draw offer', ...);
```

- [ ] **Step 2: Run** `npm test` — FAIL.
- [ ] **Step 3: Implement** `server/src/session.js`.
- [ ] **Step 4: Run** `npm test` — PASS.
- [ ] **Step 5: Commit** `feat(server): draws, resign, rematch, leave and abandon rules`

---

### Task 4: Server — store, Socket.IO wiring, Vercel entry

**Files:**
- Create: `server/src/store.js` (copy xo-socket's, prefix `'chess:room:'`, Lua command name `chessCas`), `server/src/app.js`, `server/api/socket-io.js`, `server/server.js`, `server/vercel.json`, `server/README.md`, `server/test/socket.test.js`

**Interfaces:**
- Consumes: everything from Tasks 1–3.
- Produces: `createSocketServer({ redisUrl, corsOrigin, logger }): { server, io, store, close }` — same shape and URL normalisation as xo-socket. Events (all with `{ ok, … } | { ok:false, code, error, …extra }` acks):

| Client → server | Payload | Ack |
| --- | --- | --- |
| `createGame` | `{ playerName, playerId, timeControl: null \| 3\|5\|10\|15\|30 }` | `{ room: PublicRoomState, you: 'w', playerId }`; bad value → `BAD_TIME_CONTROL` |
| `joinGame` | `{ playerName, playerId, room }` | `{ room, you }` |
| `rejoin` | `{ playerId, room }` | `{ room, you }`; `NOT_IN_ROOM` if they left |
| `move` | `{ from, to, promotion? }` | `{}` |
| `offerDraw` / `respondDraw {accept}` / `resign` / `rematch` | | `{}` |
| `claimTimeout` / `claimAbandon` | | `{}` or `NOT_YET {retryInMs}` |
| `heartbeat` | – | `{}` (client sends every 5 s) |
| `leaveGame` | – | `{}` |

Server → client: `roomState` (PublicRoomState) after every change, `notice` `{ message }` (e.g. "Kishan left the room.").

- [ ] **Step 1: Write failing socket tests** modelled on xo-socket's `test/socket.test.js` (helpers `startServer`, `connect`, `call`, `waitState`; Vercel path; optional `TEST_REDIS_URL` with two server instances):
  - create → join → both receive `roomState` with `status: 'playing'`.
  - full scholar's-mate game over sockets → both see `{ winner: 'w', reason: 'checkmate' }`.
  - client disconnects and `rejoin`s on a new socket → same colour, same fen.
  - `leaveGame` mid-game → other player's state has `closed: true` and result `left`.
  - malformed payloads to every event (`undefined`, `'x'`, `[]`) → `ok: false`, server stays up.
  - with `TEST_REDIS_URL`: white on instance A, black on instance B, moves propagate.
- [ ] **Step 2: Run** `npm test` — FAIL.
- [ ] **Step 3: Implement** `app.js` following xo-socket's structure (`handler()` wrapper, `seat()`, `leaveCurrent()`, disconnect → `markDisconnected`). Every mutating handler goes through `store.update` and broadcasts. Copy `api/socket-io.js`, `server.js`, `vercel.json` patterns; health check JSON says `service: 'chess-socket'`.
- [ ] **Step 4: Run** `npm test` — PASS. Then `npm run dev` and `curl -s localhost:1224` — Expected `{"status":"ok","service":"chess-socket","store":"memory"}`.
- [ ] **Step 5: Write `server/README.md`**: run locally, tests, Vercel deploy (project root `server/`, Upstash Redis, `CORS_ORIGIN` with the Firebase URL), the protocol table above.
- [ ] **Step 6: Commit** `feat(server): socket server, redis store and vercel entry`

---

### Task 5: Client — workspace, theme and app shell

**Files:**
- Create: `client/` via `npx @angular/cli@21 new client --style=scss --routing --ssr=false --skip-git --zoneless` (from repo root); `client/src/theme/chess-theme.css`, `client/src/styles.scss`, `client/src/app/app.ts|html|scss`, `client/src/app/app.routes.ts`, `client/src/environments/*`, `client/firebase.json`, `client/.firebaserc`

**Interfaces:**
- Produces: routes `/computer` (default redirect from `/`), `/pass-and-play`, `/online` (reads `?room=CODE`). Lazy-loaded page components from Tasks 10–12 (create placeholder pages now). `environment.socketUrl` (`http://localhost:1224` in dev; prod placeholder `https://<vercel-project>.vercel.app`).
- App shell: header with title, mode switcher (`kin-button-toggle-group` with Computer / Pass & play / Online and icons), sound toggle, theme (light/dark) toggle; `<router-outlet>`.
- Global CSS custom properties the rest of the app uses: `--board-light: #ffffff; --board-dark: #f2f4f5; --board-frame: #e7eced; --piece-black: #616161; --piece-black-hi: #888888; --piece-white: #d8e4ec; --piece-white-line: #9bb0bb; --piece-shadow: #e5e5e5;` plus dark-theme board variants (builder's choice, readable).

- [ ] **Step 1: Generate the workspace** and confirm `client/package.json` has Angular `^21.2.26` or later 21.x (pin if the CLI produced an earlier patch).
- [ ] **Step 2: Install** `@thehoperitual/ui@1.1.0 @angular/cdk@^21.2.0 @angular/aria@^21.2.0 chess.js@^1.4.0 socket.io-client@^4.8.1 stockfish@19.0.1`; then read `node_modules/@thehoperitual/ui/skills/thehoperitual-ui/SKILL.md` and `references/setup.md` and follow its setup (styles order: `tokens.css`, then `src/theme/chess-theme.css`, then `src/styles.scss`).
- [ ] **Step 3: Generate the theme**: use `generateTheme({ primary: '#00bcd4', secondary: '#aeea00' })` + `themeToCss()` from `@thehoperitual/ui/theme` in a one-off Node script, or the docs Theme Builder if that entry point doesn't run in Node; commit the CSS output as `src/theme/chess-theme.css`.
- [ ] **Step 4: Add Stockfish assets** in `angular.json` `assets`: glob `stockfish-19-lite-single.{js,wasm}` and `Copying.txt` from `node_modules/stockfish/bin` / `node_modules/stockfish` → output `engine/`.
- [ ] **Step 5: Build shell + placeholder pages**; fonts Fredoka + Nunito via Google Fonts in `index.html`; `firebase.json` hosting `public: dist/client/browser`, SPA rewrite to `/index.html`, `Cache-Control` long for hashed assets.
- [ ] **Step 6: Verify**: `npm run build` succeeds and `dist/client/browser/engine/stockfish-19-lite-single.wasm` exists; `npm test` passes the default spec (update it to the new shell).
- [ ] **Step 7: Commit** `feat(client): angular 21 workspace with thehoperitual ui theme`

---

### Task 6: Client — chess model, clock, engine

**Files:**
- Create: `client/src/app/chess/types.ts`, `local-game.ts`, `chess-clock.ts`; `client/src/app/engine/difficulty.ts`, `stockfish.service.ts`; specs next to each.

**Interfaces:**
- `types.ts`: `type Color = 'w'|'b'`; `type ResultReason` (same strings as server Task 1); `interface GameResult { winner: Color|null; reason: ResultReason }`; `interface MoveInput { from: string; to: string; promotion?: 'q'|'r'|'b'|'n' }`; `type TimeControl = number | null` (minutes); `type Difficulty = 'easy'|'hard'|'expert'`.
- `LocalGame` (class, no Angular):
  - `constructor(moves?: MoveInput[])`, `fen(): string`, `turn(): Color`, `move(m: MoveInput): { san: string } | null` (null if illegal; promotion defaults to `q`), `undo(plies: number): void`, `legalTargets(square): string[]`, `history(): { san, from, to }[]`, `lastMove()`, `inCheck(): boolean`, `kingSquare(color)`, `result(): GameResult|null` (checkmate/stalemate/threefold/fifty-move/insufficient), `captured(): { w: PieceType[]; b: PieceType[] }`, `materialDiff(): number` (white minus black, standard 1/3/3/5/9), `toJSON(): { moves: MoveInput[] }`, `static fromJSON(data: unknown): LocalGame` (falls back to a new game on anything invalid).
- `ChessClock` (class): `constructor(ms: {w:number,b:number}, now = Date.now)`, `start(color)`, `switch(now?)`, `pause()`, `remaining(color): number`, `flagged(): Color|null`, `toJSON()`, `static fromJSON(d, now)` (restores paused).
- `difficulty.ts`: `DIFFICULTIES: Record<Difficulty, { label: string; defaultMinutes: number; editable: boolean; uci: string[]; go: string }>` — Easy `{20, false}`, Hard `{15, true}`, Expert `{10, true}`; `TIME_OPTIONS_COMPUTER = [5,10,15,20,30]`, `TIME_OPTIONS_TWO_PLAYER = [3,5,10,15,30]`. Starting values for the builder to tune: Easy `setoption name Skill Level value 0` + `go depth 1`, plus with 25% chance play a random legal move; Hard `UCI_LimitStrength true`, `UCI_Elo 1500`, `go movetime 600`; Expert full strength, `go movetime 1200`.
- `StockfishService` (`providedIn: 'root'`): `status: Signal<'idle'|'loading'|'ready'|'thinking'|'error'>`, `bestMove(fen: string, difficulty: Difficulty): Promise<MoveInput | null>` — resolves `null` if cancelled, rejects on load error; `cancel(): void` (sends `stop`, bumps a search id so a late `bestmove` is ignored); `retry(): void`. Worker created lazily from `/engine/stockfish-19-lite-single.js`. Inject the worker factory via an `InjectionToken<() => Worker>` `STOCKFISH_WORKER` so tests can use a fake.

- [ ] **Step 1: Write failing tests**:
  - `local-game.spec.ts`: legal/illegal moves, promotion default queen, `undo(2)`, results for fool's mate / stalemate / threefold, `captured` + `materialDiff` after `e4 d5 exd5` (white captured `['p']`, diff `+1`), `fromJSON('garbage')`, `fromJSON({moves:[{from:'e2',to:'e5'}]})` → new game, no throw.
  - `chess-clock.spec.ts`: with a fake `now`, start white, advance 1000 → white 999000 of 1000000; switch; pause stops both; `flagged()` when 0; JSON round-trip restores paused.
  - `stockfish.service.spec.ts` with a fake worker: `bestMove` resolves from `bestmove e2e4` → `{from:'e2',to:'e4'}`; `bestmove e7e8q` → promotion `q`; **`cancel()` then a late `bestmove` resolves the original call with `null` and the next call gets its own answer**; worker `error` event → `status() === 'error'` and the promise rejects; `retry()` builds a new worker.
- [ ] **Step 2: Run** `npx ng test --watch=false` — FAIL.
- [ ] **Step 3: Implement** the three files.
- [ ] **Step 4: Run** tests — PASS.
- [ ] **Step 5: Commit** `feat(client): local chess model, clock and stockfish engine`

---

### Task 7: Client — piece set and board

**Files:**
- Create: `client/src/app/board/geometry.ts`, `pieces.ts`, `board.ts|html|scss`, `promotion-picker.ts`, specs.

**Interfaces:**
- `geometry.ts`: `squareAt(row: number, col: number, orientation: Color): string` and `cellOf(square: string, orientation: Color): { row: number; col: number }` (row 0 = top).
- `pieces.ts`: `PIECE_SVG: Record<'wK'|'wQ'|…|'bP', string>` — inline SVG markup per piece, viewBox `0 0 100 100`, piece art within roughly y 10–88 so it fits the square; **no shadow in the art**. Original drawings in the reference's style: chunky, rounded, flat fills with one highlight shape, white pieces with a `--piece-white-line` outline, black pieces in `--piece-black` with `--piece-black-hi` highlight, knight with a small eye. Colours via CSS variables so dark mode can adjust.
- `BoardComponent` (`selector: 'chess-board'`):
  - inputs: `fen: string`, `orientation: Color`, `interactive: Color[]` (sides the user may move: both for Pass & play, one otherwise, empty when locked), `legalTargets: (square: string) => string[]`, `lastMove: {from,to}|null`, `checkSquare: string|null`, `rotateTop: boolean` (Pass & play: pieces of the side at the top are drawn rotated 180°; the oval shadow layer is not rotated).
  - output: `move: MoveInput` (promotion chosen through `PromotionPickerComponent` when a pawn reaches the last rank).
  - behaviour: click-to-select + click target; drag-and-drop with pointer events; tapping another own piece reselects; legal targets shown as dot (empty) / ring (capture); highlights for selection, last move, check (danger red); file/rank coordinates in small muted type; piece slide animation on fen change (move from `lastMove.from` to `lastMove.to`); keyboard: arrow keys move a focus ring, Enter/Space selects and moves; `aria-label` per square like "e4, white knight".
- [ ] **Step 1: Write failing tests**: `geometry.spec.ts` (`squareAt(0,0,'w') === 'a8'`, `squareAt(0,0,'b') === 'h1'`, round-trip all 64); `board.spec.ts` (renders 32 pieces from the start fen; clicking e2 then e4 emits `{from:'e2',to:'e4'}`; clicking e2 when `interactive` is `['b']` emits nothing; pawn to last rank opens the picker and emits with chosen promotion; with `rotateTop` and orientation `w`, black pieces have the rotated class and white don't).
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Draw the pieces and implement the board.** Compare with `docs/reference/board-style-reference.png` by taking a Playwright screenshot of a temporary `/dev/board` route (remove afterwards) at deviceScaleFactor 1 and adjust.
- [ ] **Step 4: Run** tests — PASS.
- [ ] **Step 5: Commit** `feat(client): original piece set and interactive board`

---

### Task 8: Client — shared game chrome

**Files:**
- Create under `client/src/app/shared/`: `mascot.ts`, `sound.service.ts`, `confetti.ts`, `result-toast.ts`, `player-card.ts`, `move-list.ts`, `time-control-picker.ts`, `stats.service.ts`, `stats-dialog.ts`, specs for `stats.service` and `result-toast` copy.

**Interfaces:**
- `MascotComponent` (`chess-mascot`): input `mood: 'idle'|'happy'|'sad'|'think'|'wait'`. A new original character (not XO's "Tic"), same animation approach as XO's mascot.
- `SoundService`: `enabled: Signal<boolean>`, `toggle()`, `play(cue: 'move'|'capture'|'check'|'castle'|'win'|'lose'|'draw'|'join'|'tap'|'lowtime')` — synthesized with Web Audio like XO's; persists in `localStorage` key `chess.sound`.
- `ConfettiComponent`: input `fire: number` (bump to fire).
- `ResultToastComponent`: inputs `result: GameResult|null`, `perspective: Color|null` (null = neutral, Pass & play), `actionLabel: string`; output `action`. Title/text copy: function `describeResult(result, perspective): { tone: 'win'|'lose'|'draw'; title: string; text: string }` — e.g. checkmate win "You won!" / "Checkmate"; `left` → "Your friend left" / "You win"; `abandoned`, `timeout` → "Out of time", `timeout-insufficient` → "Draw" / "Out of time, but no mating material", `fifty-move` → "50-move rule".
- `PlayerCardComponent`: inputs `name`, `color`, `clockMs: number|null`, `running: boolean`, `captured: PieceType[]`, `materialDiff: number`, `score: number|null`, `badge: string|null` (e.g. "offline", "thinking…"), `isTurn: boolean`; shows a low-time state under 20 s.
- `MoveListComponent`: input `moves: {san}[]`; numbered pairs, auto-scrolls to the end.
- `TimeControlPickerComponent`: inputs `options: number[]`, `allowFree: boolean`, `value: TimeControl`; output `valueChange`. Uses `kin-button-toggle-group`.
- `StatsService`: `record(key: 'computer-easy'|'computer-hard'|'computer-expert', outcome: 'win'|'loss'|'draw')`, `recordPassPlay(winner: Color|null)`, `stats(): Signal<Stats>`; `localStorage` key `chess.stats`; tolerates corrupt storage.
- `StatsDialogComponent` opened via `KinDialog`.
- [ ] **Step 1: Write failing tests** for `describeResult` (every `ResultReason` × perspective win/lose/neutral returns a non-empty title) and `StatsService` (record + reload from storage; corrupt JSON → zeros).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** all components with `@thehoperitual/ui` primitives (cards, buttons, badge, dialog, toast where it fits). **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(client): mascot, sounds, result toast, player cards, stats`

---

### Task 9: Client — socket service

**Files:**
- Create: `client/src/app/modes/online/online.models.ts`, `socket.service.ts`, `socket.service.spec.ts`

**Interfaces:**
- `online.models.ts`: `PublicRoomState`, `PublicPlayer` mirroring Task 1/4 exactly; `type Connection = 'idle'|'connecting'|'connected'|'reconnecting'|'offline'`; `interface Ack<T> = ({ ok: true } & T) | { ok: false; code: string; error: string; retryInMs?: number }`.
- `SocketService` (`providedIn: 'root'`):
  - signals: `connection: Signal<Connection>`, `room: Signal<PublicRoomState|null>`, `you: Signal<Color|null>`, `serverOffset: Signal<number>` (ms; `serverNow - Date.now()` at the latest `roomState`).
  - `connect()`, `disconnect()`, `createGame(name, timeControl)`, `joinGame(name, code)`, `move(m)`, `offerDraw()`, `respondDraw(accept)`, `resign()`, `rematch()`, `claimTimeout()`, `claimAbandon()`, `leave()` — each returns `Promise<Ack<…>>`.
  - `clockMs(color, nowMs = Date.now()): number|null` — from the last `roomState`: `clocks[color]` minus `(nowMs + serverOffset - serverNow)` if that colour is to move and `clockRunning`; ≥ 0.
  - Persists `{ playerId, room }` in `localStorage` key `chess.online`; on every (re)connect with a saved session emits `rejoin`; clears it on `NOT_IN_ROOM`/`ROOM_NOT_FOUND` and on `leave()`. `hasSavedSession: boolean`.
  - Sends `heartbeat` every 5 s while in a room.
  - Socket factory via `InjectionToken` `SOCKET_FACTORY` for tests.
- [ ] **Step 1: Write failing tests** with a fake socket:
  - **`serverOffset`**: a `roomState` with `serverNow = Date.now() + 120000` (client 2 min behind) and black to move with `clocks.b = 300000` → `clockMs('b')` ≈ 300000 right after receipt, ≈ 290000 after advancing fake time 10 s.
  - `rejoin` is emitted on reconnect when a session is saved; `NOT_IN_ROOM` ack clears the saved session.
  - heartbeat emitted every 5 s only while `room()` is set.
- [ ] **Step 2–4:** Run (FAIL) → implement → run (PASS).
- [ ] **Step 5: Commit** `feat(client): socket service with rejoin and server-synced clocks`

---

### Task 10: Client — Computer mode

**Files:**
- Create: `client/src/app/modes/computer/computer-page.ts|html|scss`, `computer-page.spec.ts`

**Interfaces:**
- Consumes: `LocalGame`, `ChessClock`, `StockfishService`, `DIFFICULTIES`, `BoardComponent`, shared chrome, `StatsService`.
- Persists the game in `localStorage` key `chess.computer` as `{ difficulty, minutes, humanColor: 'w', game: LocalGame.toJSON(), clock: ChessClock.toJSON() }`; restores on load with the clock paused until the next move.
- Behaviour (from the spec): difficulty segmented control (Easy/Hard/Expert); time picker shown only for Hard/Expert with options `[5,10,15,20,30]`; Easy shows "20 min" fixed; changing either while a game is in progress asks to confirm (`KinConfirmDialog`), then starts a new game. Only the human's clock is shown and runs (from the human's first move); flag → loss `timeout`. The computer's card shows "thinking…" and the mascot `think` while `status() === 'thinking'`. Undo takes back the computer's reply and your move (`undo(2)`, or `undo(1)` if the computer hasn't replied yet), cancelling any pending search first. Undo doesn't give back time. New game cancels the search. Resign with confirm. Engine `error` → inline alert "Couldn't load the computer player" with Retry. Flip-board button. Move/capture/check/castle sounds; on game end the result toast (action "New game"), end sound, mascot mood, and confetti on a win. Records stats on game end. Credits line under the board: "Computer player: Stockfish (GPL-3.0)" linking to `/engine/Copying.txt`.
- [ ] **Step 1: Write failing tests** with a fake `StockfishService`: human `e4` triggers `bestMove`; **Undo while thinking calls `cancel()` and the late result is not applied**; New game while thinking likewise; Easy hides the time picker and Hard shows 5 options defaulting to 15; flag ends the game with `timeout` and records a loss.
- [ ] **Step 2–4:** Run (FAIL) → implement → run (PASS).
- [ ] **Step 5: Manual check** with `npx ng serve`: play a few moves at each level; Easy should blunder; Expert should reply within ~1–2 s.
- [ ] **Step 6: Commit** `feat(client): computer mode`

---

### Task 11: Client — Pass & play mode

**Files:**
- Create: `client/src/app/modes/pass-play/pass-play-page.ts|html|scss`, spec.

**Interfaces:**
- Consumes: as Task 10 minus the engine. Storage key `chess.passplay` `{ minutes: TimeControl, game, clock }`.
- Behaviour: setup card first (`TimeControlPicker` with `allowFree`, options `[3,5,10,15,30]`) → Start. Board fixed with White at the bottom, `rotateTop: true`; the flip button swaps which side is at the bottom and rotated. Both clocks shown (if clock chosen); clock starts on White's first move; flag → other side wins (or `timeout-insufficient` draw). Undo = one half-move. New game returns to the setup card (confirm if in progress). Resign asks which side resigns (the side to move resigns). Stats via `recordPassPlay`.
- [ ] **Step 1: Write failing tests**: setup card shows Free time + 5 options; choosing 5 min shows two 5:00 clocks; undo reverts one ply; reload restores the game (re-create component with the same storage).
- [ ] **Step 2–4:** Run (FAIL) → implement → run (PASS).
- [ ] **Step 5: Commit** `feat(client): pass and play mode`

---

### Task 12: Client — Online mode

**Files:**
- Create: `client/src/app/modes/online/online-page.ts|html|scss`, `lobby.ts`, `invite.ts`, spec.

**Interfaces:**
- Consumes: `SocketService` (Task 9), board, chrome.
- Behaviour (spec "Online flow"): lobby with **Start a game** (name + `TimeControlPicker` with `allowFree`, `[3,5,10,15,30]`) and **Join a friend** (name + code; `?room=CODE` pre-fills and selects Online); names remembered in `localStorage` `chess.name`. Invite card with Share (when `navigator.share`), Copy invite link (`<origin>/online?room=CODE`), Copy code — until the opponent joins. Connection banner (connecting / reconnecting / offline). Board oriented to `you()`, `interactive: [you]` only on your turn and while `status === 'playing'`. Player cards show names, scores, clocks from `clockMs`, "offline" badge when `awaySince` is set. When the opponent is away on their turn: show "Opponent disconnected — you can claim the win in Ns" and call `claimAbandon()` when the count reaches 0 (retry after `retryInMs` on `NOT_YET`). When a displayed clock reaches 0, call `claimTimeout()`. Flip-board button, sounds (including `join` when the friend arrives), confetti on a win, mascot moods. Draw offer: button; incoming offer shows Accept/Decline. Resign (confirm). Result toast with **Rematch** (shows "Waiting for your friend…" after pressing). Closed room (`closed`): "Your friend left" with a "New room" button that calls `leave()` and returns to the lobby. Leave room button (confirm: "Leaving now counts as a loss" when playing).
- [ ] **Step 1: Write failing tests** with a fake `SocketService`: lobby → `createGame` called with the chosen minutes; invite card shown until `players.b` exists; board hidden until both joined; opponent `awaySince` on their turn shows the countdown and calls `claimAbandon` at 60 s; `closed: true` shows "Your friend left".
- [ ] **Step 2–4:** Run (FAIL) → implement → run (PASS).
- [ ] **Step 5: End-to-end check**: start `server` (`npm run dev`) and `client` (`npx ng serve`); with a Playwright script in the scratchpad (two browser contexts), create a room in one, join in the other via the invite link, play `f3 e5 g4 Qh4#`, assert both show the result, press Rematch in both, assert colours swapped; reload one page mid-game and assert the same board returns.
- [ ] **Step 6: Commit** `feat(client): online mode`

---

### Task 13: Polish, accessibility, docs and deploy config

**Files:**
- Modify: client styles/components as needed; Create: root `README.md`; Modify: `server/README.md`

- [ ] **Step 1: Responsive + dark mode pass**: screenshots (Playwright, deviceScaleFactor 1) of each mode at 390×844 and 1280×800 in light and dark; the board fills the width on phones, the side panel moves below, no horizontal scroll; highlights readable on the very light squares in both themes.
- [ ] **Step 2: Accessibility pass**: keyboard-only game in Pass & play (select, move, promote); focus visible; toast and banners announced (`aria-live`); colour contrast of text tokens.
- [ ] **Step 3: Root `README.md`**: what it is (portfolio + play with friends), modes, screenshots folder `docs/screenshots/`, run both apps locally, tests, deploy (server → Vercel with root `server/` + Redis + `CORS_ORIGIN`; client → `firebase deploy` from `client/` after setting `environment.prod.ts` `socketUrl`), credits (Stockfish GPL-3, chess.js BSD-2, @thehoperitual/ui).
- [ ] **Step 4: Final verification**: `cd server && npm test`; `cd client && npx ng test --watch=false && npm run build` — all pass; record the outputs.
- [ ] **Step 5: Commit** `docs: readme, screenshots and deploy notes`
