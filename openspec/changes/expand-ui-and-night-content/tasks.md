# Tasks

## 1. Shared menu navigation

- [x] 1.1 Add `RL.Menu` cursor class, `UI.menuFor` and the `UI.pickOverlayItem` dispatcher in `js/ui.js`, and render the cursor marker in shop (buy/sell/upgrade/enchant), inn and inventory — verified: browser test moved the sell cursor to row 11 and sold with Enter (the old nine-row cap case)
- [x] 1.2 Rewire `handleOverlayKey` in `js/main.js` so W/S/arrows move the menu cursor, Enter/Space picks, and 1-9 quick-pick in all three list overlays, keeping the v/u/b/e mode toggles — verified: browser key-dispatch test and smoke suite green

## 2. Item properties (attack speed)

- [x] 2.1 Roll a `speed` stat (0-2) on generated weapons in `weaponItem` and show it (`spd N`) in inventory and shop listings — verified: smoke checks every generated weapon carries speed in 0..2 and some are fast
- [x] 2.2 Add the flurry second hit to `playerAttack` (fixed RNG order after hit/crit/stun rolls) with `log.flurry` in all five languages — verified: smoke determinism runs (same seed + script = identical outcomes) and i18n coverage

## 3. Randomized shop stock

- [x] 3.1 Randomize merchant/smith/wizard stock composition (counts, scroll picks, gear chances) with all prices stat-derived via `itemValue`/`ITEM_VALUE` — verified: smoke checks stock varies across seeds, prices stay sane, and the smith still stocks slot gear

## 4. Day/night cycle expansion

- [x] 4.1 Track the phase transition in `state.lastPhase`, serialize it in `js/save.js` with a `migratePlayer` default for older saves (no version bump) — verified: node save round trip loads old payloads; field defaults without boundary effects
- [x] 4.2 Spawn three aggroed `nightSpawn` creatures on passable wild tiles at nightfall and dissolve them at dawn in `endTurn`, with `log.nightfall`/`log.dawndissolve` in five languages — verified: smoke night-activity section (spawn, aggro, town exclusion, dawn dissolve)
- [x] 4.3 Show the current phase in the top bar (truncation-safe position) and stats panel with per-phase colors and `phase.*` keys in five languages — verified: browser renders all four phases (turn 0/120/240/360) with name and color
- [x] 4.4 Document night creature activity and the time-of-day display in the README "Day & night" section — verify: README mentions nightfall spawns, dawn dissolve, and where the phase is shown

## 5. Achievements overlay

- [x] 5.1 Add `RL.ACHV_LIST` in `js/data.js`, an achievements overlay branch in `js/ui.js`, menu option 6 wired in `js/main.js`, and `achv.*`/`menu.achv` keys in five languages — verified: browser overlay lists unlocked/locked achievements with count and score

## 6. Remaining regression and integration

- [x] 6.1 Add a smoke assertion that `lastPhase` survives a save/load round trip and that an older save without the field loads with the default and triggers no spawn or dissolve — verify: `node test/smoke.js` passes with the new check
- [x] 6.2 Final integration pass: `node test/quick-check.js` and `node test/smoke.js` green, browser spot-check of menu navigation past row 9 and the nightfall log line, then commit — verify: both suites report zero failures and the browser check matches the specs

## Workflow follow-up

- Review the completed change, then archive it with the OpenSpec archive workflow (syncs the five delta specs into the main specs).
- Verify the archived result: main specs contain the new requirements and `openspec validate --specs` passes.
