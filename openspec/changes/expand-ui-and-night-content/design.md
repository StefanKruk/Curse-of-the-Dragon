# Design

## Context

Most of this change's behavior already ships (see proposal). The project constraints that shaped it: plain `<script>` IIFEs on a `window.RL` namespace, a DOM-free rule core (`rng → i18n → sound → music → data → world → game → save`) testable headless, fixed load order in `index.html`, five-language i18n coverage enforced by the smoke suite, seed determinism, and `SAVE_VERSION = 5` with tolerant migration. The remaining open work is documentation and one save round-trip assertion; the decisions below record how the shipped implementation satisfies the new specs.

## Goals / Non-Goals

**Goals:**
- One navigation model for every list overlay, with no row-count ceiling.
- Item properties that extend gear without touching the action economy.
- Market variety that is invisible to balance and to seed determinism.
- Night as a distinct, observable, survivable threat window.

**Non-Goals:**
- No changes to combat math beyond the flurry hit, no new enemies, no save-version bump, no ES-module conversion, no new dependencies.

## Decisions

1. **Menu abstraction: one `RL.Menu` cursor class, lazily attached per overlay.** `UI.menuFor(o, count)` creates `o.data.menu` once (cursor state lives in the overlay data, so it survives re-renders) and re-syncs its count via `setCount`, which clamps the cursor when the list shrinks. A single `UI.pickOverlayItem` dispatcher maps row indices to actions per overlay (inventory/inn/shop modes), so `main.js` only forwards navigation keys. *Alternative considered:* per-overlay cursor variables (the previous design) — it duplicated key handling in three places and capped sell at nine rows because only digits were wired.

2. **Attack speed as a chance-based flurry, not an action economy.** Weapons roll `speed` 0-2 at generation (`weaponItem`); `playerAttack` resolves hit → damage → crit → stun → flurry in that fixed RNG order, and a fast weapon may deal one extra hit in the same turn. *Alternatives considered:* initiative/extra-turn system (large engine change, breaks the one-keypress-one-turn feel) and a flat damage multiplier (indistinguishable from noise). Chance-based flurry keeps turns atomic and seeded.

3. **Stock randomization touches composition only, never prices.** `merchantStock`/`smithStock`/`wizardStock` randomize counts, scroll picks and gear chances; every price comes from `Game.itemValue` (stat-derived) or the fixed `RL.ITEM_VALUE` table. *Alternative considered:* random price multipliers — rejected because it decouples price from stats, breaks the balance contract and makes seeded markets feel arbitrary.

4. **Night activity via a persisted transition tracker.** `state.lastPhase` records the last observed phase and is serialized in the save (`migratePlayer` defaults it to 0 for older payloads, so no version bump and no boundary effects on load). On a night transition, three `nightSpawn`-flagged monsters appear on passable wild tiles outside towns, already aggroed; on a dawn transition they are filtered out. *Alternatives considered:* spawning every night turn (packs accumulate) and a separate entity list (extra state, extra save surface). Flag-and-filter keeps one monster array and the existing invariants.

5. **Time-of-day display in two places, truncation-aware.** The top bar shows the phase right after the region name (narrow-window truncation cuts the tail, so the phase survives), with per-phase accent colors in `style.css`; the stats panel repeats it as a labeled line. *Alternative considered:* map tint only — rejected, the player could not tell shop hours from a tint.

6. **Achievements overlay is data-driven.** `RL.ACHV_LIST` in `data.js` holds the achievement ids; the overlay branch renders `[x]`/`[ ]` per id via `achv.<id>` keys plus the count/score line. Adding an achievement is a data + i18n change, not a UI change.

## Risks / Trade-offs

- [Flurry consumes RNG after the attack's rolls] → any future reordering of `playerAttack` changes seeded outcomes; the determinism smoke tests (same seed + script = identical runs) catch accidental drift.
- [Night pack could spike difficulty for low-level players] → capped at three per nightfall, tier-scaled to the player's ring, dawn clears them; playtest tolerance accepted.
- [Older saves default `lastPhase` to 0 (dawn)] → intentional: loading mid-night simply won't retro-spawn; the next real transition works normally.
- [Browser caches `ui.js`/`game.js` between edits] → hard refresh (Ctrl+Shift+R) when verifying in the browser; already bitten once this round.

## Migration Plan

Static files: no deploy step. The only persisted-shape change is the additive `lastPhase` field in the v5 save payload; rollback is a plain revert of the commit (older saves keep loading, the field is ignored).
