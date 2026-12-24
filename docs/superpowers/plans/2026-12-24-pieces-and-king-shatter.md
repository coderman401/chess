# Redrawn Pieces and King Shatter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redraw the piece set in a chunkier toy style and shatter the losing king on checkmate.

**Architecture:** `pieces.ts` stays the single source of artwork (inline SVG strings, CSS-variable
colours). A new `BrokenKingComponent` draws the same king SVG once per chunk, each clipped to one
polygon of a tessellation. The board shows it on `matedSquare`, which every mode page derives from
its result.

**Tech Stack:** Angular 21 (zoneless, signals, OnPush), CSS keyframes, Web Audio, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-24-pieces-and-king-shatter-design.md`

## Global Constraints

- Artwork is original; 100×100 viewBox; no ids; no shadow in the art; no new dependencies.
- 6–8 chunks; break lasts about 1.2 s and must end inside the 3 s result toast.

## Review Focus

1. Reloading on a finished game → rubble, no replay, no sound (Task 3).
2. Flipping the board after mate → rubble stays, no replay (Task 3).
3. Next game starting → the king is whole again (Task 3).
4. Reduced motion → static rubble (Task 3).
5. Game ended by resign or timeout while the king is in check → king stays whole (Task 4).

### Task 1: Piece art

**Files:** Modify `src/app/board/pieces.ts`, `src/app/board/board.scss` (`.shadow`), `src/styles.scss`; Test `src/app/board/pieces.spec.ts`

**Interfaces:** Produces `PIECE_SVG: Record<PieceKey, string>` (unchanged shape).

- [x] Redraw the six pieces; keep the existing spec's guarantees; add: the dark tone comes from `--piece-black-dark`.
- [x] Check screenshots in light and dark: board, captured-piece strips, promotion picker.
- [x] Commit.

### Task 2: `shatter` sound cue

**Files:** Modify `src/app/shared/sound.service.ts`; Test `src/app/shared/sound.service.spec.ts`

**Interfaces:** Produces `SoundCue` member `'shatter'`; called at the moment of the burst.

- [x] Add `'shatter'` to the "plays every cue" test, implement as filtered noise plus low thud, commit with Task 3.

### Task 3: Broken king on the board

**Files:** Create `src/app/board/broken-king.ts`, `src/app/board/broken-king.spec.ts`; Modify `board.ts`, `board.html`, `board.scss`, `board.spec.ts`

**Interfaces:**
- Produces `BrokenKingComponent` (`chess-broken-king`): inputs `color: Color` (required), `breaking: boolean`; `SHARDS`; `BREAK_MS`, `BURST_MS`.
- Produces `BoardComponent.matedSquare = input<string | null>(null)`.

- [x] Failing tests: 6–8 `.shard`s and no `.piece` on the mated square; `breaking` only when the mate arrives on a board already shown; not after `BREAK_MS`; not on reduced motion; whole king once `matedSquare` is null; label ends ", checkmated"; `shatter` played once; shards cover the whole 100×100 box.
- [x] Implement, run, commit.

### Task 4: Wire the three modes

**Files:** Modify `computer-page`, `pass-play-page`, `online-page` (`.ts`, `.html`); Test their specs

**Interfaces:** each page adds `matedSquare = computed(() => result?.reason === 'checkmate' ? checkSquare() : null)`.

- [x] Failing test per page: fool's mate / mate position → `chess-broken-king` present; resign → absent.
- [x] Implement, full test run, build, watch a real mate in the browser (light, dark, rotated side, reload), commit.
