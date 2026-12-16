# AGENTS.md

Static, dependency-free browser ASCII roguelike ("Curse of the Dragon"). No package.json, no build step, no npm install, no lint/formatter config, no CI. Serve or open `index.html` directly; keep all asset paths relative (GitHub Pages hosting).

## Architecture quirks

- Plain `<script>` tags, **not** ES modules — the game also runs from `file://`. Everything is an IIFE attaching to a `window.RL` global namespace; there is no import/export anywhere. Do not convert to modules without also fixing `test/*.js`.
- Load order is fixed in `index.html`: `rng → storage → events → i18n → lang/* → sound → music → data → characters/core → characters/* → model → achievements/core → achievements/* → quests/core → quests/* → world → game/core → game/items → game/world → game/combat → game/turns → game/economy → save → ui → main`. Any new `js/` file must be added there in dependency order. The data-object model lives in `js/model.js` (classes); the rules core is split across `js/game/*.js` (shared primitives on `RL.G`, see `ARCHITECTURE.md`). `test/loader.js` derives the harness load order from `index.html`, so new files need no test edits.
- DOM-free core: `rng, i18n, sound, music, data, world, game, save` run headless under node (tests `require()` them after shimming `global.window`/`global.localStorage`). Keep these files DOM-free. `ui.js` and `main.js` are the only DOM/browser layer.
- `js/game/*.js` rules are DOM-free and turn-based via `RL.Game.act(state, action)` — drive the game through actions in tests, not through UI functions.

## Tests

```sh
node test/quick-check.js   # fast, targeted checks (seconds)
node test/smoke.js         # full suite: ~220 assertions incl. randomized bot games
```

Run both after logic changes. The smoke suite enforces invariants that easy edits break:

- **Seed determinism**: same seed must produce the same world and the same full-run outcome.
- **World connectivity**: every town and the shrine must be reachable from the spawn town (BFS-checked over 12 seeds); passability array must match biome solidity.
- **i18n coverage**: every message key must exist in **all five** languages (`en/it/fr/de/nl` in `js/i18n.js`) — adding a key to `en` alone fails the suite. EN is runtime fallback, not a get-out clause.
- **Save migration**: `js/save.js` is at `SAVE_VERSION = 4` and still accepts v2/v3 payloads plus a legacy key. If a change alters persisted state shape, bump the version, keep older versions loadable via migration, and update the round-trip tests. (README's "format v3" note is stale.)
- Message strings use `{placeholder}` substitution; leaked raw `{}` in a user-facing message fails a check.

## Other gotchas

- `RL.CFG.VIEW_W` must stay **odd** (viewport centering math in `data.js`).
- Tuning constants, biomes, monsters, and shop stock live in `js/data.js`; playable characters live in `js/characters/*.js` (one file each) and quests in `js/quests/*.js` (one file each) — adjust there, not scattered in logic files.
- `openspec/` is initialized (spec-driven schema) but has no specs or changes yet; use the OpenSpec workflow for non-trivial feature work if the user asks.