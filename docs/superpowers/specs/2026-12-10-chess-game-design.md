# Chess — design

Date: 2026-12-10
Status: ready for approval

> **Update:** the Socket.IO server (`server/` below) has since moved to its own repo, `chess-socket`,
> deployed at https://chess-socket.vercel.app. This repo is now the client only; the server
> sections here are kept as history.

## Intent

A chess game Kishan will put in his portfolio and actually play with friends.
It is the chess sibling of his XO game (frontend `coderman401/angular-demos/projects/tictactoe`,
server `coderman401/xo-socket`): same modes, same online model, same friendly
sticker-style look. Because it is a portfolio piece it must look polished; because
friends really play it, online games must survive reloads and network blips.

## Goals

- Three modes, switched with a segmented control like XO:
  - **Computer** — Easy, Hard, Expert.
  - **Pass & play** — two people, one device.
  - **Online** — play a friend through a 6-letter room code or invite link.
- Full chess rules: castling, en passant, promotion, check, checkmate, stalemate,
  threefold repetition, fifty-move rule, insufficient material.
- Clocks (see below).
- An original board and piece set in the style of the reference image (Duolingo-like flat pieces).
- Frontend: Angular built on `@thehoperitual/ui`. Backend: Node Socket.IO server modelled on `xo-socket`.

## Non-goals

- Accounts, login, ratings, matchmaking with strangers, spectators, chat.
- Game analysis, puzzles, openings explorer, PGN import/export.
- Hints against the computer.
- Increment / delay on clocks (can be added later).
- Premoves.

## Anti-goals (would be a failure even if it "works")

- Online games that break or lose state when someone reloads or the Vercel function recycles.
- A client able to cheat online (illegal moves, faking the clock).
- A board that looks like a generic chess library rather than this project's own look.
- Using Duolingo's actual artwork: the pieces are original drawings inspired by the reference.

## Constraints

- **Hosting:** the backend runs on **Vercel** (as a Vercel Function, like `xo-socket`), with Redis
  for room state (`REDIS_URL` / `KV_URL`). The frontend is hosted on **Firebase Hosting**.
  So the socket server must allow the Firebase origin via `CORS_ORIGIN`, and the client
  connects with `path: '/api/socket-io/socket.io'` and `transports: ['websocket']`.
- **Vercel has no reliable timers across instances.** Anything time-based (clock running
  out, abandonment) must be decided *lazily*: the server checks deadlines whenever an event
  arrives, and clients send a claim event when their local timer says time is up
  (the same pattern `xo-socket` uses for `nextRound`). The server always re-verifies.
- `@thehoperitual/ui` 1.1.0 requires **Angular 21.2.26+ (Angular 21, not 22)**, `@angular/cdk`,
  `@angular/aria`. Standalone, signals-first, zoneless.
- Stockfish is GPL-3. The repo is public; ship Stockfish's license and a credits line, load it
  from npm (copied into the build output as an asset), don't vendor it into the repo.
- Node >= 20 on the server.

## Approaches considered

**Repo layout**

- **A. One repo, two apps — chosen.** `client/` (Angular) and `server/` (Node Socket.IO) in
  `coderman401/chess`. Server deploys to Vercel (project root = `server/`), client to Firebase.
  One place for the portfolio, server and client changes land together.
- B. Two repos like XO — independent but the rules/protocol drift apart.
- C. One Vercel project serving both — rejected: client goes to Firebase anyway, and mixing an
  Angular build with a Node function makes the deploy fragile.

**Board and pieces**

- **A. Own board component and own SVG piece set — chosen.** Full control over animation,
  highlights and the rotated pieces in Pass & play; clearly original work.
- B. Existing library (chessground) — rejected: GPL, own look that fights the design, not signal-based.

**Rules:** `chess.js` (1.x) on both server (authoritative) and client (legal-move hints, local modes).
**Computer:** Stockfish compiled to WebAssembly (`stockfish` npm package, single-threaded "lite"
build so no cross-origin-isolation headers are needed) running in a Web Worker in the browser.
No server cost.

## Decided behaviour

### Modes and clocks

| Mode | Clock |
| --- | --- |
| Computer — Easy | 20 min, fixed, not editable |
| Computer — Hard | default 15 min; editable: 5 / 10 / 15 / 20 / 30 |
| Computer — Expert | default 10 min; editable: 5 / 10 / 15 / 20 / 30 |
| Pass & play | before the game: **Free time** or **Clock** → 3 / 5 / 10 / 15 / 30 min each |
| Online | room creator chooses **Free time** or **Clock** → 3 / 5 / 10 / 15 / 30 min each, *before* the code is shown. The joiner gets no preview or choice: `joinGame` seats them directly and they see the time control on the clocks once the board appears |

- Vs computer **only the human's clock counts** (and is shown); the computer replies in about a second
  or two. Human flags → loss.
- Changing difficulty or the time setting starts a new game (confirm if a game is in progress).
- Two-player clocks: standard chess clock. The clock starts on White's first move
  (before that no time runs). Flag → that player loses, unless the opponent has insufficient
  mating material, in which case it's a draw.
- Online the **server owns the clock**: it stores each side's remaining ms and when the current
  turn started; clients display a countdown derived from server state.
- **Online disconnects:** a disconnected player's clock keeps running. If a player has been
  disconnected for **60 seconds while it is their turn**, the opponent wins ("abandoned").
  The opponent's client shows the countdown and sends a claim; the server verifies.

### In-game controls

All modes:
- Tap/click a piece to select it; legal destinations are highlighted (dot for empty, ring for capture).
  Drag-and-drop also works. Tapping another own piece reselects.
- Last move and king-in-check highlighted.
- Move list in algebraic notation (e4, Nf3, O-O, exd8=Q+…).
- Captured pieces per side (with material difference, e.g. "+3").
- Promotion picker (Q/R/B/N) when a pawn reaches the last rank.
- Flip-board button.
- Sound on/off (synthesized sounds like XO's `SoundService`: move, capture, check, castle,
  game end win/lose/draw, join).
- Resign (with confirm).

Computer:
- Undo: takes back your last move and the computer's reply.
- New game.
- Player colour: the human plays **White** by default (see "Left to the builder").

Pass & play:
- Undo (one half-move).
- Board does **not** flip each turn. It stays fixed with White at the bottom, and Black's pieces
  are drawn rotated 180° so the player sitting opposite sees them upright. The flip-board button
  still works and swaps which side is rotated.

Online:
- Offer draw → opponent sees Accept / Decline. One pending offer at a time; it lapses when a move is made.
- Resign.
- At game end: **Rematch** — the game restarts when both players press it; colours swap; same time control.
- No undo.
- Leave room (confirm).
- **Leaving or abandoning (decided by Kishan):** if a player leaves the room or is ruled abandoned
  during a game, the **other player wins** and it counts in the room score. Leaving after a game
  has ended doesn't change any result.
- After a leave, the room is closed: the remaining player sees "Your friend left" and a button to
  start a new room; nobody else can take the empty seat with the code. A player ruled abandoned
  who reconnects gets their seat back, sees the result, and can Rematch if the friend is still
  there. (Claude's call.)
- Room creator plays White in the first game.

### Online flow (mirrors XO)

1. Online tab → lobby with two cards: **Start a game** (name + time control) and
   **Join a friend** (name + code).
2. Creating shows the room code with Share invite / Copy invite link (`?room=CODE`) / Copy code,
   until the friend joins. Opening an invite link selects Online and pre-fills the code.
3. When both seats are taken the board appears. Player strip shows names, colours, clocks,
   whose turn, connection status ("offline" badge), and score across games in the room.
4. A connection banner shows connecting / reconnecting / offline, like XO.
5. A reload or reconnect sends `rejoin` with a stored `playerId` and gets the same seat and board back.

### Results

End of game shows a toast (XO style: win / lose / draw tone, title + reason such as
"Checkmate", "Stalemate", "Out of time", "Resigned", "Draw agreed", "Abandoned",
"Threefold repetition", "50-move rule", "Insufficient material"), with confetti on a win,
and the board stays visible. The toast has no action: it clears itself after 3 seconds, and
then what happens depends on the mode:

- **Computer**: a new game starts by itself (same difficulty and time).
- **Pass & play**: a popup asks whether to play a new game (yes → the setup card; "Not now"
  keeps the finished board, and the New game button stays available).
- **Online**: a popup asks for a rematch (or a new room once the friend has left). Declining
  leaves a Rematch button in the side panel, which also shows "Waiting for your friend…" after
  you ask. The popup closes by itself if the game restarts or the room closes meanwhile.

### Stats

Saved in `localStorage` (like XO's stats dialog): wins / losses / draws for
Computer-Easy, Computer-Hard, Computer-Expert, and Pass & play (White wins / Black wins / draws).
Online rooms keep their own score in the room.

### Look

- XO's visual language: flat white paper, chunky rounded display type (Fredoka / Nunito),
  sticker cards with 2px borders and a solid bottom "lip", cyan primary / lime secondary,
  light and dark theme, a mascot that reacts (thinking while the computer moves,
  happy on a win, sad on a loss). The mascot is a new original character for chess (builder designs it).
- UI controls come from `@thehoperitual/ui` (buttons, button toggle / segmented control, cards,
  dialog, confirm dialog, toast, input, select, badge, avatar, switch, tooltip) instead of
  Angular Material. Theme: a custom theme for the library matching XO's cyan/lime brand.
- **Board**, from the reference image `docs/reference/board-style-reference.png`
  (style reference only — draw original pieces, don't trace it):
  - Each piece fits inside its own square (about 80% of the square's height); no overlap into
    neighbouring squares, so no per-rank stacking is needed. Mostly front-on with a slight
    toy-like volume; no faces (the knight has a small eye, as in the reference).
  - The oval shadow is a separate layer at the bottom of the square, not part of the piece art,
    so rotated pieces (Pass & play) still have their shadow under them.
  - Light squares `#ffffff`, dark squares `#f2f4f5`, frame `#e7eced`.
  - Black pieces: body `#616161`, highlight `#888888`.
  - White pieces: body `#d8e4ec`, outline `#9bb0bb`.
  - Each piece sits on a soft grey oval shadow (`#e5e5e5`).
  - Pieces are chunky, rounded, low-detail, slightly 3/4 "toy" look, with a small highlight.
  - Highlight colours (selection, legal moves, last move, check) use the brand palette and must
    stay readable on the very light squares; check uses the danger red.
  - Dark theme: darker board variant that keeps the same piece colours readable.
  - Rank/file coordinates in small muted type on the board edge.
- Moves animate (piece slides), captures fade, works on phones (board fills the width,
  side panel moves below), keyboard accessible.

### Server protocol (sketch — builder finalizes)

Mirrors `xo-socket`: all client events take an ack `{ ok: true, ... } | { ok: false, code, error }`.

| Client → server | Payload |
| --- | --- |
| `createGame` | `{ playerName, playerId, timeControl: null \| minutes }` → `{ room, you: 'w', playerId }` |
| `joinGame` | `{ playerName, playerId, room }` → `{ room, you }`; errors `ROOM_NOT_FOUND`, `ROOM_FULL` |
| `rejoin` | `{ playerId, room }` |
| `move` | `{ from, to, promotion? }`; errors `NOT_YOUR_TURN`, `ILLEGAL_MOVE`, `GAME_OVER`, `WAITING` |
| `offerDraw` / `respondDraw` | `{ accept: boolean }` |
| `resign` | – |
| `claimTimeout` / `claimAbandon` | – (server verifies) |
| `rematch` | – (game restarts when both have sent it) |
| `leaveGame` | – |

Server → client: `roomState` with the full public state: FEN, move history (SAN + from/to),
turn, status, result `{ winner, reason }`, clocks `{ w, b, turnStartedAt, serverNow }`,
time control, players `{ name, connected, disconnectedAt }`, pending draw offer, rematch flags,
scores, game number.

## Calls made by Claude during review (check these)

- Threefold repetition and the 50-move rule **end the game automatically** as a draw (no "claim" button).
- **Undo doesn't give back time:** clocks keep what they had at the moment of the undo.
- **Computer and Pass & play games survive a reload:** the game in progress (moves, clocks,
  settings) is saved in `localStorage` and restored. A running clock is paused while the page is closed.
- **Disconnect detection on Vercel:** a player counts as disconnected when their socket disconnects
  *or* they haven't been seen for a short heartbeat window (e.g. 15 s), tracked in Redis,
  so a killed function instance can't leave a ghost "connected" player.
- `playerId` is a random id stored in `localStorage`, like XO.

## Left to the builder

- Exact Stockfish settings per difficulty (Easy should blunder sometimes and be beatable by a
  beginner; Hard ≈ club player; Expert ≈ full strength with a short think time).
- Whether vs-computer New game alternates colours or offers a colour choice (default: human White).
- Mascot design and name; exact copy text; sound design.
- Exact theme tokens for `@thehoperitual/ui`, dark-mode board colours.
- Whether to share protocol types between client and server (e.g. a small `shared/` folder) or
  duplicate them.
- Test setup: server tests with `node:test` + `socket.io-client` like `xo-socket`;
  client test runner per Angular 21 defaults.
- Room expiry in Redis (TTL), room code alphabet, rate limiting.
- Folder structure inside `client/` and `server/`.
