# Architecture

How this project is put together, and how to extend it without touching
anything you shouldn't.

## Hard rules (do not break)

- **No build step, no dependencies.** Plain `<script>` tags, IIFE modules on a
  `window.RL` namespace. The game must keep working from `file://`.
- **Fixed load order** in `index.html`:
  `rng → storage → events → i18n → lang/* → sound → music → data →
  characters/core → characters/* → model →
  achievements/core → achievements/* → quests/core → quests/* → world →
  game/core → game/items → game/world → game/combat → game/turns →
  game/economy → save → ui → main`.
  A new `js/` file must be inserted there in dependency order. The rules core
  lives in `js/game/`: `core.js` (state objects + shared primitives on
  `RL.G`), then `items`, `world`, `combat`, `turns`, `economy` — each aliases
  what it needs from `RL.G` at load and calls later-loaded files through
  `RL.Game` at call time.
- **DOM-free rule core.** `rng, storage, events, i18n, sound, music, data,
  model, achievements, world, game, save` run headless under node. Only
  `ui.js` and `main.js` touch the DOM.
- **Five languages.** Every user-facing string lives in all of
  `en/it/fr/de/nl` in `js/i18n.js`; the smoke suite fails if a key is missing
  in any language.
- **Seed determinism.** Same seed → same world, same stock, same combat.
  Never use `Math.random()` in the core; use the seeded streams.
- **Tests after logic changes:** `node test/quick-check.js` and
  `node test/smoke.js`.

## Patterns in use

| Pattern | Where | What it gives you |
|---|---|---|
| Module (IIFE + namespace) | every `js/` file | no globals leaking, load-order control |
| Repository/adapter | `js/storage.js` (`RL.Storage`) | single gateway to localStorage: safe get/set, raw strings, key registry |
| Observer/pub-sub | `js/events.js` (`RL.Events`) | core emits, browser reacts; e.g. `achv:unlocked` → log + sfx in `main.js` |
| Registry | `js/achievements/*`, `UI.overlays` in `ui.js` | add a thing = add a file/entry, no edits to dispatchers |
| Command | `Game.act(state, {type, ...})`, `OVERLAY_KEYS` in `main.js` | actions and overlay keys are data, not if/else chains |
| Factory | item builders in `game.js` (`weaponItem`, `potionItem`, …) | one place per object recipe |
| Model | `js/model.js` (`RL.Model`) | data-object classes (`PlayerState`/`MapState`/`GameState`) that own their fields and behavior; shared primitives on `RL.G`; JSDoc typedefs document every shape |

## The model

`js/model.js` holds the data-object classes (`PlayerState`, `MapState`,
`GameState`) and the shared primitives. The classes own their fields and the
behavior that reads them — constructing through the classes is what guarantees
a well-shaped state, so no separate schema layer is needed. The JSDoc typedefs
at the top of `model.js` document every data shape (state, player, monster,
save payload, …) for humans and tools. Save payloads are migrated in
`save.js` (`migratePlayer` + defaults), and the smoke suite asserts the shape
invariants (collections stay arrays, states are class instances) on fresh,
mid-run and loaded states.

## Extension recipes

- **New achievement:** create `js/achievements/<id>.js` registering
  `{ id, nameKey, goal, progress(state), check(state) }`, add its
  `<script>` tag, add `achv.<id>` in five languages, add the key to the smoke
  coverage list. No engine or UI edits.
- **New overlay/screen:** register a controller in `ui.js`
  (`UI.registerOverlay(name, { lines(o, state, CW) })`) and a key handler in
  `main.js` (`OVERLAY_KEYS[name]`). One place each.
- **New item kind:** add a factory in `js/game/items.js`, document its shape
  in the `js/model.js` typedefs, translate names in `js/i18n.js`.
- **New character:** add `js/characters/<key>.js` registering its definition
  (`RL.Characters.register`) plus its `<script>` tag; title-screen class-list
  order follows script order.
- **New quest:** add `js/quests/<id>.js` registering `{ id, type, … }` plus its
  `<script>` tag; note the dealt quest per town is `list[seeded int]`, so
  adding or reordering quests changes what old seeds deal.
- **New language key:** add to all five tables + the smoke coverage list.
- **Persisted state change:** bump nothing if additive — add the field with a
  default in `save.js`'s migrate/read path; bump `SAVE_VERSION` only when old
  payloads become unreadable, and keep them loadable via migration.

## Testing

- `test/quick-check.js` — fast targeted checks (seconds).
- `test/smoke.js` — full suite: world invariants, i18n coverage, schema
  validation, save migration, achievement engine, storage adapter, event bus,
  randomized bot games (12 runs, zero-crash + invariant assertions).
- Both harnesses bootstrap through `test/loader.js`, which shims the browser
  globals and `require()`s every script tag in `index.html` order (skipping
  the DOM layer); a new rule-core file only needs its `<script>` tag.
