# Proposal

## Why

Combat is a pure damage exchange — no status effects, no tactical layer beyond hit/dodge. The win condition is a walk to the far shrine, so rings 2–5 are loot errands with no arc, gathering has a single sink (smithing), and the world has no pressure systems beyond static monsters. This change adds the missing depth: a status-effect layer, a sigil-gated dragon arc that gives the bosses and far rings a purpose, named uniques as arc rewards, and world systems (day/night, a roaming hunter, a journal map, NPC quests, alchemy) that make the open world feel alive and replayable.

## What Changes

- **Combat status effects** — poison / burn / bleed / stun with per-turn ticking and expiry, sourced from mage spells, warrior/rogue abilities and certain monster attacks; shown as pips on the foe line and logged per tick. Monster-only stun (player stun would mean swallowing input).
- **Dragon arc (sigil-gated victory)** — the Star Shrine seal only opens for a bearer of **3 dragon sigils**: Bonelord (ring 2), Voidmaw (ring 4) and a **new Dragon boss at ring 5** (the game is called *Curse of the Dragon* and currently has no dragon). Sigils are ordinary quest items, so the gate needs no save-shape change.
- **Named unique items** — fixed-affix lore items ("Voidmaw's Fang …") as guaranteed boss/hunter drops, gold-colored, shown with their affixes.
- **Day/night cycle** — turn-derived phase drives FOV radius (night = tighter), shop hours (smith/merchant shut at dark; inn and wizard always open) and a small night aggro bonus.
- **World hunter ("the hunt")** — an elite spawns the first time the player crosses ring 3 and tracks them map-wide; towns remain sanctuary-safe; it drops a unique on death.
- **World map / journal** — overlay rendering explored tiles (2:1 downsample) with waypoints for towns, dungeons (locked/opened), the shrine and slain bosses; doubles as the quest log.
- **NPC quests** — templated fetch/kill chains offered by villagers ("bring {n} {mat}", "slay {n} {mob} in the {place}") paying gold/keys, tracked in the journal.
- **Alchemy** — brew mode at the inn: dust/ore recipes into potions, giving gathering a second sink beside smithing and enchanting.
- **Cheap flavor** — weather (rain/snow tint the palette and duck SFX volume), achievements + endless-mode scoring in localStorage, a 5th class **Necromancer** (v1: drain-life + bone-shield spells; corpse-raiser minions deferred), dungeon puzzles (levers, pressure plates, teleport traps).
- **i18n tax honored** — every new user-facing string lands in all five languages; the smoke suite's coverage test is the gate.
- **No breaking changes** — all additions are optional fields/behaviors with code-side defaults; existing seeds, saves and runs keep working (save migration decision in design.md).

## Capabilities

### New Capabilities

- `combat-status-effects`: the status system — application sources, per-turn ticking, expiry, stacking rules, display and logging.
- `victory-arc`: sigil drops from the three named bosses, the ring-5 Dragon boss, and the shrine seal that gates amulet pickup on 3 sigils.
- `unique-items`: fixed-affix named items, their drop hooks (bosses, hunter) and display rules.
- `day-night-cycle`: turn-derived time phase and its effects on FOV radius, shop hours and aggro range.
- `world-hunter`: spawn trigger on ring-3 crossing, map-wide tracking, sanctuary exemption, unique drop on death.
- `world-map`: journal overlay of explored tiles with waypoints and its hotkey/menu entry.
- `npc-quests`: quest offer/track/complete lifecycle, templated quest types, rewards, and the journal quest-log view.
- `alchemy`: inn brew mode, recipes consuming ore/dust into potions.
- `weather`: turn-derived weather state affecting palette tint and SFX volume.
- `achievements`: milestone triggers and endless-mode scoring persisted in localStorage.
- `necromancer-class`: fifth class with its two skills (drain-life, bone-shield) and class-select presentation.
- `dungeon-puzzles`: lever/pressure-plate/teleport-trap interactions inside generated dungeons.

### Modified Capabilities

None — the project has no existing specs; every behavior above is new.

## Impact

- `js/data.js`: tuning constants, status table, unique/sigil item data, Dragon boss entry, alchemy recipes, Necromancer class.
- `js/game.js`: status ticking in `endTurn`, seal gating in amulet pickup, hunter spawn/tracking, day/night conditionals, quest state machine, brew action. DOM-free rules stay DOM-free.
- `js/world.js`: placement hooks for the Dragon boss and puzzle tiles.
- `js/ui.js`: status pips, journal overlay, weather palette, quest log rendering.
- `js/main.js`: journal/quest hotkeys and overlay routing.
- `js/i18n.js`: all new keys in en/it/fr/de/nl (five-language coverage test enforced).
- `test/smoke.js`, `test/quick-check.js`: new invariants — tick determinism and expiry, seal gating, hunter tracking/sanctuary, quest lifecycle, i18n coverage, save round-trips with new fields.
- `js/save.js`: player gains optional fields (quest state); code-side defaults keep v4 saves loadable — version bump vs. tolerant-load decided in design.md.
- No new dependencies, no build-step changes; asset paths stay relative (GitHub Pages / `file://` compatible).