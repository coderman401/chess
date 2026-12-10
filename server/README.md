# chess-socket

Realtime Socket.IO server for the chess game.

- Server-authoritative: moves are validated with chess.js, clocks and draws/resignations/abandonment are decided on the server.
- Survives reconnects: a player who drops (network blip, reload, Vercel max duration) gets the same colour and position back via `rejoin`.
- Runs as a **Vercel Function** (`api/socket-io.js`) or as a plain Node server (`server.js`).

## Run locally

```bash
npm install
npm run dev          # http://localhost:1224, in-memory rooms
curl localhost:1224  # {"status":"ok","service":"chess-socket","store":"memory"}
```

Set `REDIS_URL` (or `KV_URL`) to share rooms across processes (required on Vercel).

## Tests

```bash
npm test                                          # unit + socket tests (in-memory)
TEST_REDIS_URL=redis://localhost:6379/15 npm test # + two server instances sharing Redis
```

## Deploy to Vercel

1. Create a Vercel project with **root directory `server/`** (no build settings needed).
2. Add a Redis database from the Vercel Marketplace (Upstash for Redis) and connect it so `REDIS_URL` (or `KV_URL`) is set.
   Rooms **must** live in Redis on Vercel: two players, or a reconnecting player, can be served by different function instances.
3. Set `CORS_ORIGIN` to a comma-separated list of allowed origins, including the Firebase Hosting URL, e.g.
   `https://<project>.web.app,https://<project>.firebaseapp.com` (default `*`).
4. Deploy. The health check is at `/`, the socket endpoint at `/api/socket-io`.

Client configuration:

```ts
io('https://<your-project>.vercel.app', {
  path: '/api/socket-io/socket.io',
  transports: ['websocket'], // required on Vercel
});
```

Vercel closes WebSocket connections at the function's max duration; the client reconnects and sends `rejoin`.

## Protocol

Every client event takes an ack callback receiving `{ ok: true, ... }` or `{ ok: false, code, error, ...extra }`. Colours are `'w'` / `'b'`; they swap on rematch, so the server derives the colour from the player id on every call.

| Client → server | Payload | Ack / errors |
| --- | --- | --- |
| `createGame` | `{ playerName, playerId, timeControl: null \| 3 \| 5 \| 10 \| 15 \| 30 }` | `{ room, you: 'w', playerId }`. Errors: `NAME_REQUIRED`, `BAD_TIME_CONTROL`, `BAD_PLAYER_ID` |
| `joinGame` | `{ playerName, playerId, room }` | `{ room, you }`. Errors: `ROOM_NOT_FOUND`, `ROOM_FULL`, `ROOM_CLOSED` |
| `rejoin` | `{ playerId, room }` | `{ room, you }`. Works on closed rooms. `NOT_IN_ROOM` if the player is not seated or has left. Clients must treat both `NOT_IN_ROOM` and `ROOM_NOT_FOUND` as "give up and clear the saved session" |
| `move` | `{ from, to, promotion? }` | `{}`. Errors: `NOT_YOUR_TURN`, `ILLEGAL_MOVE`, `WAITING`, `GAME_OVER` |
| `offerDraw` | – | `{}`. Errors: `DRAW_PENDING` |
| `respondDraw` | `{ accept }` | `{}`. Error: `NO_OFFER` |
| `resign` | – | `{}` |
| `rematch` | – | `{}`. Both players must ask; colours then swap. Errors: `NOT_FINISHED`, `ROOM_CLOSED` |
| `claimTimeout` | – | `{}`, or `NOT_YET { retryInMs }` (`null` when no clock is running) |
| `claimAbandon` | – | `{}`, or `NOT_YET { retryInMs }`. `retryInMs: null` means the opponent is present or it is not their turn, so do not retry |
| `heartbeat` | – | `{}`. Clients send it every 5 s |
| `leaveGame` | – | `{}`. Mid-game, the opponent wins (`reason: 'left'`) and the room closes |

If an action finds that the clock had already run out, the server broadcasts the finished state and answers `{ ok: false, code: 'GAME_OVER', error: 'The game is over (out of time).' }`.

| Server → client | Payload |
| --- | --- |
| `roomState` | Full public room state, sent after every change |
| `notice` | `{ message }`, e.g. "Kishan left the room." |

`playerId` is a random per-tab id chosen by the client; it is never broadcast to the opponent.
