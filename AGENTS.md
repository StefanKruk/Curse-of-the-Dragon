# AGENTS.md

Static, dependency-free browser ASCII roguelike ("Curse of the Dragon"). No package.json, no build step, no npm install, no lint/formatter config, no CI. Serve or open `index.html` directly; keep all asset paths relative (GitHub Pages hosting).

## Architecture quirks

- Plain `<script>` tags, **not** ES modules — the game also runs from `file://`. Everything is an IIFE attaching to a `window.RL` global namespace; there is no import/export anywhere. Do not convert to modules without also fixing `test/*.js`.
- Load order is fixed in `index.html`: `rng → storage → events → i18n → lang/* → sound → music → data → characters/core → characters/* → model → achievements/core → achievements/* → quests/core → quests/* → world → game/core → game/items → game/world → game/combat → game/turns → game/economy → save → ui → main`. Any new `js/` file must be added there in dependency order. The data-object model lives in `js/model.js` (classes); the rules core is split across `js/game/*.js` (shared primitives on `RL.G`, see `ARCHITECTURE.md`). `test/loader.js` derives the harness load order from `index.html`, so new files need no test edits.
- DOM-free core: everything except `ui.js` and `main.js` (the only DOM layer) runs headless under node — `rng, storage, events, i18n, lang/*, sound, music, data, characters/*, model, achievements/*, quests/*, world, game/*, save`. Keep it DOM-free.
- Registry folders: `js/achievements/`, `js/quests/`, `js/characters/` each have a `core.js` engine plus **one file per item** (achievement / quest / character) that registers itself at load. Add content by adding a file + its `<script>` tag, not by editing logic.
- Id enums: frozen `RL.MAT`, `RL.MOB` (derived from the data maps) and `RL.QUEST_TYPE` — use the constants, not raw strings, when referring to materials, monsters or quest types.
- `js/game/*.js` rules are DOM-free and turn-based via `RL.Game.act(state, action)` — drive the game through actions in tests, not through UI functions.

## Tests

```sh
node test/quick-check.js   # fast, targeted checks (seconds)
node test/smoke.js         # full suite: ~314 assertions incl. randomized bot games
```

Run both after logic changes. The smoke suite enforces invariants that easy edits break:

- **Seed determinism**: same seed must produce the same world and the same full-run outcome.
- **World connectivity**: every town and the shrine must be reachable from the spawn town (BFS-checked over 12 seeds); passability array must match biome solidity.
- **i18n coverage**: every message key must exist in **all five** languages — tables live in `js/lang/<lang>.js` (`js/i18n.js` is runtime only). Adding a key to `en` alone fails the suite. EN is runtime fallback, not a get-out clause.
- **Save migration**: `js/save.js` is at `SAVE_VERSION = 5` and still accepts v2–v4 payloads plus the legacy key. If a change alters persisted state shape, bump the version, keep older versions loadable via migration, and update the round-trip tests.
- Message strings use `{placeholder}` substitution; leaked raw `{}` in a user-facing message fails a check.

## Other gotchas

- `RL.CFG.VIEW_W` must stay **odd** (viewport centering math in `data.js`).
- Tuning constants, biomes, monsters, and shop stock live in `js/data.js`; playable characters live in `js/characters/*.js` (one file each) and quests in `js/quests/*.js` (one file each) — adjust there, not scattered in logic files.
- `openspec/` holds 12 main specs (`openspec/specs/`), one archived change and one active change (`expand-ui-and-night-content`); use the OpenSpec workflow for non-trivial feature work if the user asks.