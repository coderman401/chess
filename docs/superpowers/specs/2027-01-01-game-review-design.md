# Game review on the website: design

**Why.** The mobile app lets a player look back at a game against Pip: which moves mattered, what was
better and why, in plain words. Players on the website should get the same help. The rules and the
wording are those of `chess-mobile` (`docs/superpowers/specs/2026-12-30-game-review-design.md` and
`2026-12-30-past-games-design.md` there); this covers what differs on the web.

## Goals

- **End of a game against Pip.** No countdown. The result stays at the top of the side column (under
  the board on phones) with **Review** and **New game**.
- **Review.** Loading with progress, summary, at most nine moments (try moves, Show me, Back, Next),
  and the whole game move by move. Same rules, words and sounds as the app.
- **Layout.** The board stays where it is; the review's text and buttons replace the side column. On
  phones they come under the board.
- **Past games.** A button beside Stats lists the last 20 finished games against Pip, each with
  **Review**. Saved in this browser only. A finished game already on the board joins them.
- **Leaving.** The game modes are hidden during a review. Every way out asks "Leave the review?",
  also the browser's Back button, except when the review failed to load. A game in progress waits
  with its clock stopped.

## Non-goals

Pass & play and online games (their countdown stays), syncing games between the app and the website,
deleting single games.

## Anti-goals

- Saying something the position doesn't show, or wording that differs from the app's.
- Losing a game in progress, or time on its clock, to a review.
- Pip and the review asking the engine at the same time, or Pip's strength changing after a review.

## Approaches

1. **Rewrite the app's logic in TypeScript and bring its tests across** (picked): both give the same
   answers, and nothing new is needed to build or run the site.
2. Compile the Dart code for the web: one copy, but a second toolchain and a heavy download.
3. Review on a server: loses privacy and offline use.
