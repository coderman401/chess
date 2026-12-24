# Redrawn pieces and king shatter — design

Date: 2026-12-24
Status: approved
Extends: `2026-12-10-chess-game-design.md` (its colours, "original drawings" and "no overlap" rules still hold)

## Intent

The pieces should read as the chunky toy style of `docs/reference/*.png`, clearly and at phone
size, and a checkmate should feel like an event: the losing king breaks apart.

## Goals

- All six pieces redrawn with fewer, bigger shapes in three flat tones (body, light, dark):
  king = broad heart-shaped body with a crisp cross; queen = flared, solid zigzag crown and a gem;
  bishop = round with an open cut; rook = heavy top with a deep opening; knight = blocky with a
  light mane edge; pawn = ball on a cone.
- Rounder shadows sitting further under the piece. Light and dark theme both tuned.
- On checkmate: the winning move lands, the losing king shakes and cracks, bursts into 6–8 chunks
  of its own artwork plus a few chips with a crack sound, and settles as rubble on its square.
  About 1.2 s; the rubble stays while that position is shown.
- All three modes, either board orientation, and Pass & play's rotated side.

## Non-goals / anti-goals

- No shatter on resignation, timeout or leaving; no other piece breaks (the mate stays readable).
- No tracing of Duolingo's artwork. No animation library, video or image assets.
- Rubble must not hide neighbouring pieces, and must not delay the next game.

## Approaches

- **A. Cut the chunks from the king drawing with CSS `clip-path` polygons — chosen.** Always
  matches the piece and theme; no ids, no assets.
- B. Hand-drawn shard artwork — a second drawing per colour that drifts from the real king.
- C. Canvas / animation library — heavier, and ignores the theme's CSS variables.
- Scope: only the king breaks (chosen) vs. the whole losing side (hides how the mate happened).

## Behaviour details

- Opening a page on an already finished game, or flipping the board, shows the rubble without
  replaying the animation. `prefers-reduced-motion` always shows it that way, silently.
- The mated square's accessible label ends in ", checkmated".
- Sound off silences the crack like every other cue.
