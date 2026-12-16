# Tasks

## 1. Phase 1 — Status effects & the dragon arc

- [x] 1.1 Add the status table + tuning constants (ids, durations, powers, coexist cap) to `js/data.js`; verify: a node one-liner loads `data.js` and the constants are present
- [x] 1.2 Implement status application, refresh-not-stack, expiry and the `endTurn` tick (DoT damage, monster-only stun skip) in `js/game.js`; verify: new smoke section (apply, refresh, tick, expire, stun-idle, same-script determinism) passes
- [x] 1.3 Wire status sources (Fire Bolt/fireball→burn, Slam/Backstab→bleed chance, serpent→poison, ogre/troll→stun chance) in `js/game.js`; verify: smoke source tests pass
- [x] 1.4 Render status pips on the foe line and one log line per tick in `js/ui.js`; verify: browser spot-check shows pips and the smoke raw-placeholder check stays clean
- [x] 1.5 Add the Dragon boss entry with `boss: true`, ring-5 placement and guaranteed sigil drops in `js/data.js` / `js/game.js`; verify: smoke (a Dragon exists in ring 5 per seed; sigil drops on its death)
- [x] 1.6 Gate Star Amulet pickup on carrying 3 sigils with a refusal message, and make sigils non-stackable + shop-refused in `js/game.js`; verify: smoke seal tests (2 sigils refused with count, 3 succeed, shop refuses a sigil)
- [x] 1.7 Add every Phase-1 user-facing string to en/it/fr/de/nl and extend the coverage list; verify: the smoke i18n coverage test passes in all five languages
- [x] 1.8 Update README with the status-effect and sigil-arc features plus controls; verify: the new README sections are present

## 2. Phase 2 — Uniques & the hunt

- [x] 2.1 Add the `RL.UNIQUES` table (fixed names, affixes, drop ties) in `js/data.js`; verify: constants load and no shop-stock or random-loot path can generate a unique (smoke)
- [x] 2.2 Implement derived drop-state (search world items + inventory + equipment) and the `killMonster` drop hooks for bosses and the hunter in `js/game.js`; verify: smoke (drop fires once per world; hooks fire on the tied enemy)
- [x] 2.3 Render unique affix text and unique color in `js/ui.js`; verify: browser spot-check shows the affix on a dropped unique
- [x] 2.4 Implement hunter spawn-on-ring-3, map-wide `stepToward` tracking, sanctuary exemption, unique drop and no-respawn in `js/game.js`; verify: smoke (spawn trigger, tracking closes distance, town exemption, drop, no respawn)
- [x] 2.5 Add every Phase-2 string to the five languages and extend coverage; verify: coverage test passes
- [x] 2.6 Update README with uniques and the hunt; verify: the new README sections are present

## 3. Phase 3 — World rhythm & journal

- [x] 3.1 Add turn-derived `phase()` and `weather()` helpers plus their CFG lengths in `js/game.js`; verify: smoke asserts phase/weather are pure functions of turn (deterministic, no stored state)
- [x] 3.2 Apply the night FOV radius through the existing `computeFov` radius argument, add the night aggro bonus and gate smith/merchant trade at night (inn + wizard stay open) in `js/game.js`; verify: smoke (night radius, closed smith message, open inn, aggro bonus)
- [x] 3.3 Add the weather palette tint as a scoped CSS class in `style.css`/`ui.js` and duck SFX/music volume in rain via `js/sound.js`; verify: browser spot-check shows the tint and lowered volume with no layout/clipping regression
- [x] 3.4 Build the journal overlay: 2:1 downsampled explored-tile render, waypoints for towns / dungeon door state / shrine / slain bosses, blank unexplored tiles, hotkey `o` and a menu entry in `js/ui.js` / `js/main.js`; verify: browser shows correct markers and blank fog; smoke confirms the menu entry exists
- [x] 3.5 Add every Phase-3 string to the five languages and extend coverage; verify: coverage test passes
- [x] 3.6 Update README with day/night, weather and the journal; verify: the new README sections are present

## 4. Phase 4 — Quests, alchemy, class, puzzles, persistence

- [x] 4.1 Add the templated quest pool, the dedicated `seed::quests` RNG stream and `state.quests` in `js/game.js` / `js/data.js`; verify: smoke asserts quest offers are deterministic per seed and do not shift existing RNG streams
- [x] 4.2 Implement quest offer-on-bump, progress hooks on pickup and kill, and turn-in with reward + no-double-completion in `js/game.js`; verify: smoke lifecycle tests (offer, progress, turn-in consumes materials and pays, second turn-in pays nothing)
- [x] 4.3 Render the journal quest-log panel in `js/ui.js`; verify: browser spot-check lists active and completed quests
- [x] 4.4 Add the inn brew mode (key `b`), recipes in `js/data.js` and the insufficient-materials refusal in `js/game.js` / `js/ui.js` / `js/main.js`; verify: smoke brew tests (consume-and-produce, refusal names the missing material, nothing consumed)
- [x] 4.5 Add the Necromancer class with drain-life and bone-shield (as a player buff status) in `js/data.js` / `js/game.js`; verify: smoke (selectable with skills listed, drain heals on hit, shield expires, no minion is created)
- [x] 4.6 Place dungeon puzzle tiles (lever, pressure plate, teleport trap) deterministically and wire their interactions using door passability as the used-state in `js/world.js` / `js/game.js`; verify: smoke (same-seed placement identical, lever opens the linked inner door, trap relocates once)
- [x] 4.7 Add achievements + endless-mode scoring in separate localStorage keys with guarded triggers in `js/game.js` and display in `js/ui.js`; verify: smoke (achievement persists across new games, score shown, permadeath leaves both intact)
- [x] 4.8 Bump `SAVE_VERSION` to 5, default new optional player fields in `migratePlayer`, accept v2–v5 in `versionOk` and serialize the new optional fields in `js/save.js`; verify: smoke round-trip incl. a v4 payload loading with defaults applied
- [x] 4.9 Add every Phase-4 string to the five languages and extend coverage; verify: coverage test passes
- [x] 4.10 Update README with quests, alchemy, the Necromancer, puzzles and achievements; verify: the new README sections are present

## 5. Integration & regression

- [x] 5.1 Extend the bot-simulation invariants to cover statuses, the hunter and quests (no stacking, no wall-phasing, HP bounds) in `test/smoke.js`; verify: the full smoke suite runs the extended sim without FAIL
- [x] 5.2 Run `node test/quick-check.js` and `node test/smoke.js`; verify: both report zero failures
- [x] 5.3 Browser regression pass over title banner, journal, status pips, seal gate, brew mode and the hunt; verify: screenshots and the no-overflow/no-clipping layout checks stay clean

## Workflow follow-up

- Archive the change once the project's review requirements are satisfied.
- Verify the archived result (delta specs synced into `openspec/specs/`).