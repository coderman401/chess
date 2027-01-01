# Game review Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Review finished games against Pip on the website, as in the mobile app.

**Architecture:** The pure logic of `chess-mobile/lib/core/review` becomes TypeScript in `src/app/review`, over chess.js. `ReviewSession` holds the state in signals; `ReviewViewComponent` draws it in the game layout. `ComputerPage` swaps the game for the review and back.

**Tech Stack:** Angular 21 (zoneless, signals), chess.js, Stockfish 19 lite in a worker, `@thehoperitual/ui`, Vitest.

**Spec:** `docs/superpowers/specs/2027-01-01-game-review-design.md`

## Global Constraints

- Rules, numbers and sentences are those of `chess-mobile`; its tests are ported with the same expected values.
- No new dependencies. No chess notation and no centipawns in the review.
- Engine: two lines, `go depth 14 movetime N`; N = 20000 / positions, between 60 and 250 ms; 400 ms for a try. Pip gets one line and its own strength options again afterwards.
- At most 9 moments, at most 3 of them great; 20 past games under `chess.computer.past`.
- Both themes; phones from 360 px wide.

## Review Focus

- Back pressed in the browser mid-review: asks, and staying keeps the review where it was (Task 5).
- A review opened while Pip is thinking: the late reply is dropped and Pip is asked again on return (Task 5).
- The engine fails during a review: the game behind it still works after closing (Task 5).
- Saved games that are damaged: only the damaged entry is lost (Task 3).
- A game without faults, or one move long: says so and can be stepped through (Tasks 2 and 4).

### Task 1: The engine judges positions

**Files:** create `src/app/engine/uci.ts`, `uci.spec.ts`; modify `stockfish.service.ts` and its spec.

**Interfaces — produces:** `EngineLine { chance: number; mate: number | null; moves: MoveInput[] }`, `winChance(cp)`, `parseMove(text)`, `parseInfo(line): { rank, line } | null`, `StockfishService.analyse(fen, timeMs): Promise<EngineLine[] | null>` (null when cancelled, rejects on failure; starts a fresh engine after an error).

- [ ] Port `uci_test.dart` and the `analyse` group of `engine_service_test.dart`; see them fail; implement; pass; commit.

### Task 2: Finding and explaining moments

**Files:** create in `src/app/review`: `tactics.ts`, `move-words.ts`, `game-review.ts`, `explain.ts`, `review-session.ts`, a spec for each, and `testing.ts`; modify `chess/types.ts`, `chess/local-game.ts` (`promotion` and `enPassant` on `HistoryEntry`, `LocalGame.fromFen`).

**Interfaces — produces:** `Scene`, `moveWords(m, check = true)`, `pieceMoved(m)`, `capitalized(s)`, `findMoments(moves, judgements, player)`, `Moment`, `Judgement`, `whatHappened`, `whyNotThat`, `whyBest`, `whyGood`; `new ReviewSession(moves, player, engine, play)` with signals `stage`, `step`, `text`, `game`, `arrows`, `interactive`, `progress`, `moments` and methods `showMoment`, `next`, `back`, `tryMove`, `tryAgain`, `showMe`, `showGame`, `showSummary`, `retry`, `pause`, `resume`, `dispose`.

- [ ] Port the five Dart test files; see them fail; implement; pass; commit.

### Task 3: Board arrows, sounds, past games

**Files:** modify `board/board.{ts,html,scss}`, `shared/sound.service.ts`; create `board/arrows.ts`, `modes/computer/past-games.ts`, `modes/computer/past-games-dialog.ts`, specs.

**Interfaces — produces:** `BoardArrow { from, to, tone: 'good' | 'bad' }`, board input `arrows`, cues `correct` and `wrong`; `PastGamesService.games` (signal) and `.add(game)`; `openPastGames(dialog): Promise<PastGame | null>`; `dayOf(at, now)`.

- [ ] Port `past_games_test.dart` and the `dayOf` test, add arrow and sound tests; fail; implement; pass; commit.

### Task 4: The review screen

**Files:** create `review/review-view.{ts,html,scss}`, `review/move-strip.ts`, spec.

**Interfaces — produces:** `<chess-review [session] [opponent] [canStartNew] (leave) (newGame)>`.

- [ ] Tests for each stage's words and buttons, as in `review_view_test.dart`; fail; implement; pass; commit.

### Task 5: In the computer game

**Files:** create `shared/result-card.ts`, `shared/focus.service.ts`; modify `modes/computer/computer-page.{ts,html,scss}`, `app.{ts,html}`, specs.

**Interfaces — produces:** `FocusService.focused` (signal), which hides the modes in the shell.

- [ ] Tests: no countdown; Review and New game on the result; every way out asks; Back asks; clock and Pip wait; failed engine; a past game is kept once. Fail; implement; pass; commit.

### Task 6: Check it

- [ ] All specs, production build, and a played and reviewed game in the browser at desktop and phone size, in both themes.
