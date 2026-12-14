<!--
Every PR must explain ALL the changes it contains. No exceptions:
reviewers should be able to understand the full diff from this
description alone, without opening the code.
-->

## What this PR does

<!-- One paragraph: the goal and the user-visible outcome. -->

## Changes (every file, explained)

<!-- One bullet per file/group. Say WHAT changed and WHY.
     Include engine/behaviour changes, not just "updated file".
     Example:
     - `src/game/engine.js` — pause now records per-player holds
       (`clock.holds`) so multiplayer can resume only when nobody
       holds; single-player behaviour unchanged (holds mirror speed). -->

-

## Why

<!-- Design decisions, trade-offs, alternatives considered. -->

## How it was tested

<!-- Exact commands + results, e.g.:
     - `npm test` → smoke ✓ battles64 ✓ wars13 ✓ colours ✓ missiles62 ✓
     - `node scripts/multiplayer-tests.mjs` → 43/43
     - `node scripts/e2e.mjs` → 36/36 (zero console errors)
     Manual verification steps if any. -->

## Checklist

- [ ] All changes are listed above (nothing undocumented)
- [ ] Full local suite green (`npm test`, e2e, build)
- [ ] No secrets, passwords, tokens or personal paths in the diff
- [ ] Docs updated (README / BACKLOG) when behaviour changes
- [ ] UI/comments in English only
