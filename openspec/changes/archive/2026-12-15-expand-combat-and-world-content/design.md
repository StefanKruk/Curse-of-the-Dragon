# Design

## Context

See proposal.md — Why. The codebase is a static, dependency-free browser roguelike: plain `<script>` IIFEs attaching to a `window.RL` global (no ES modules), a DOM-free rule core (`rng, i18n, sound, music, data, world, game, save`) that runs headless under node, and a DOM layer (`ui.js`, `main.js`). Combat is turn-based through `RL.Game.act(state, action)`; the save is localStorage at `SAVE_VERSION = 4` with tolerant migration for v2/v3 and a legacy key; i18n covers five languages with an EN fallback enforced by a coverage test. Behavior contracts live in the sibling `specs/` deltas; this document records the *how*.

## Goals / Non-Goals

**Goals:**
- Land all twelve capabilities without breaking seed determinism, world-connectivity invariants, save compatibility, or the five-language i18n gate.
- Keep every new rule DOM-free so the existing node test harness covers it.
- Phase the work so each phase is independently shippable, testable and revertible.

**Non-Goals:**
- No new dependencies, build step, bundler or ES modules.
- No save-format rewrite; only additive, defaulted fields plus a version bump.
- No minion AI for the Necromancer (deferred), no rule effects from weather, no player-stun.
- No balance rebalance of existing classes/monsters beyond adding the new class and boss.

## Decisions

1. **Statuses live on entities (`statuses: [{id, turns, power}]`), ticked once in `endTurn`.** Statuses belong to the monster or player that carries them, so they serialize automatically with the existing monster/player JSON — no new save shape. Tick order is fixed (iterate monsters then player) so determinism holds; re-application refreshes `turns` instead of stacking; distinct statuses coexist up to a data cap. Stun is monster-only because a stunned player would mean swallowing input. *Alternative considered:* a global `state.statuses` keyed by entity id — more lookup indirection, same behavior, rejected.

2. **Dragon sigils are ordinary (non-stackable, shop-refused) items; the seal gate counts them at amulet pickup.** Items already serialize and already have a refuse-to-sell precedent (keys), so the gate adds no save field and no new item plumbing. *Alternative:* a `player.sigils` counter — needs migration and a second place to render; rejected.

3. **The Dragon boss reuses the boss machinery**: a new `RL.MONSTERS` entry with `boss: true` placed by the existing boss-spot loop at ring 5. *Alternative:* a dungeon-resident boss — contradicts the roam-the-far-ring arc; rejected.

4. **Day/night and weather are pure functions of `turn`** (`floor(turn / LEN) % N` in game.js), never stored. `computeFov` already accepts a radius argument, so night simply passes the night radius; shop hours gate `talkTo`; aggro range reads the phase. Zero state, trivially deterministic. *Alternative:* stored phase in the save — unnecessary and migration cost; rejected.

5. **The hunter is a flagged monster (`hunter: true`) in `state.monsters`.** Spawn once when `ringAt ≥ 3` first becomes true (guard flag `state.hunterSpawned`, defaulted); tracking reuses `stepToward`, which already refuses town-sanctuary tiles, so the exemption is free. Death routes through `killMonster` for the unique drop; no respawn because the spawn guard is one-way.

6. **Uniques are a `data.js` table with derived drop state.** "Not yet dropped" is derived by searching world items + inventory + equipment for the unique's id, so no drop-flag save field is needed and reloads can't double-drop. Shops and random loot simply never generate them.

7. **The journal is a `ui.js` overlay rendering `map.explored` at 2:1 downsample** (each 2×2 block → one char), with markers from towns / dungeon door state / shrine / slain-boss flags. Unexplored tiles render blank, so no fog leak. Hotkey `o` plus a menu entry; the quest log renders as a second panel in the same overlay. *Alternative:* 1:1 full map — 320 chars wide won't fit typical windows; rejected.

8. **Quests: templated strings + `player.quests` array, offers on a dedicated RNG stream** (`seed::quests`) so existing world/entity streams don't shift. Quest defs live in `state.quests`; villagers reference them by index; progress hooks into pickup and kill events; turn-in consumes materials and pays from the quest def. Templating keeps the five-language surface small (the i18n tax noted in the proposal).

9. **Alchemy is a brew mode on the inn overlay** (key `b`), reusing the inn building and the overlay-mode pattern already used for smith-upgrade and wizard-enchant — no new NPC kind, no world-gen change. Recipes live in `data.js` and consume materials only.

10. **Achievements and endless score use separate localStorage keys** (`curse-of-dragon-achv`, `curse-of-dragon-score`), never the save slot, so permadeath can't wipe them. game.js triggers them through a guarded callback (`RL.Achievements && …`) mirroring the `sfx` guard, keeping the core DOM-free.

11. **Necromancer's bone-shield is a player buff status** (`bone` with `power` = def bonus) riding the same statuses array — DoT ticking skips non-DoT ids, and `derived` sums bone power from the player's statuses. This reuses the status system instead of a parallel buff mechanism. Drain-life follows the existing melee-spell pattern (smite) plus a heal portion.

12. **Dungeon puzzle state is the door state.** Levers and pressure plates open a sealed inner door; "used" is therefore derivable from whether that inner door is passable, and teleport traps fire once per step with no persistent state. No new save field. Puzzle tiles are placed deterministically in the dungeon block of world gen.

13. **i18n**: every new user-facing string lands in all five languages and is added to the smoke suite's coverage list; quest text stays templated to bound the key count.

## Risks / Trade-offs

- [Status tick order could drift from determinism] → fixed iteration order in `endTurn`; the existing full-run determinism test plus a new status-specific determinism check guard it.
- [Hunter tracking cost across a 320×200 map] → one entity per turn; bot-simulation invariants (no stacking, no wall-phasing) are extended to cover it.
- [Journal 2:1 downsample loses tile detail] → acceptable for an overview; waypoints carry the actionable info; vertical scroll inside the overlay is already supported.
- [Templated quest strings are less charming than hand-written] → accepted trade to keep the ×5 translation surface small; recorded in the proposal.
- [Save version bump churn] → bump to 5 with tolerant migration (missing fields defaulted); v2–v4 payloads still load; rollback to v4 code treats a v5 save as gracefully incompatible (badsave), which is an acceptable rollback story.
- [Weather tint could regress palette contrast] → tint via a scoped CSS class on the map element, verified against the no-overflow/no-clipping layout checks.
- [Player buff statuses mixing with DoTs] → `derived` and the tick both filter by status id class (DoT vs buff); tests cover both directions.
- [Twelve features in one change risks a bloated archive] → tasks are phased; each phase ships and tests independently, so partial archiving or partial revert stays possible.

## Migration Plan

1. Bump `SAVE_VERSION` to 5; `versionOk` accepts 2–5; `migratePlayer` defaults `quests`, `statuses` and any other new optional player fields.
2. No world-data migration: seeds regenerate; all new state is either turn-derived, entity-embedded, or defaulted on load.
3. Achievements/score keys are new and independent; nothing to migrate.
4. Rollback: reverting to v4 code leaves v5 saves flagged incompatible (badsave) rather than corrupt — acceptable; achievements/score keys are simply ignored.

## Open Questions

- Tuning constants (phase length, night radius, weather interval, quest reward amounts, recipe costs) — pick sensible `data.js` defaults at implementation; safe to tweak later.
- Final journal hotkey letter (`o` proposed) — UI detail, changeable without spec impact.
- Exact weather tint colors — visual tuning only.