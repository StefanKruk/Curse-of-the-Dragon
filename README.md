# Curse of the Dragon

A complete **open-world ASCII roguelike** that runs entirely in the browser —
no build step, no dependencies, no server-side code. Every pixel of the UI is
drawn with characters: the colorful biome map, the status panels, the message
log, shop menus, even the death skull and victory star are ASCII.

Translated into **English, Italian, French, German and Dutch** (with automatic
fallback to English for anything missing), detected from your browser language
and switchable on the title screen.

Code structure, the patterns used (storage adapter, event bus, registries,
command tables, class-based data model with schema) and step-by-step extension
recipes live in [ARCHITECTURE.md](ARCHITECTURE.md).

## Features

- **100% ASCII, full color UI** — a seamless 320×200 open world rendered in
  colored ASCII: deep water, shallows, sands, plains, forest, hills,
  mountains, swamps, roads, city walls and shrine plazas. Fog of war dims what
  you have only remembered.
- **Dungeons with locked doors** — seven walled dungeons (crypts, sunken
  keeps, dragon vaults) hide tier-scaled monsters and raw loot: material
  piles, gold, gear. They are **meant to hurt**: crypts field tier-2 monsters,
  keeps tier 4, vaults the full deep-ring roster — in bigger numbers and with
  more elites than the wilds, so levels and gear come first. Their doors stay
  **locked until an Iron Key** turns them; keys drop from elites, lie in the
  wilds, or are sold by wizards — and keeps and vaults guard spare keys.
  Opened doors persist across saves. Three dungeons guard the dragon-arc
  bosses (see below).
- **Enchanting** — wizards bind one random enchantment onto a piece of gear
  (gold + ether dust): *of Might* (+2 dmg), *of Keenness* (+8% crit), *of the
  Turtle* (+2 def), *of Vitality* (+10 HP), *of Swiftness* (+6% dodge).
- **Walled cities** — four towns ringed by solid stone walls with gates where
  the roads exit. Plazas hold a merchant, blacksmith, wizard, innkeeper and
  wandering villagers; houses (tavern, shop, smithy, tower, cottages) ring the
  square with doors to walk in through. Towns are sanctuaries: monsters will
  not follow you in, and while you stand inside one the **city itself is free
  of fog** — fully lit and remembered — while the wilds beyond the walls stay
  fogged as always.
- **Seeded open world** — fBm value-noise biomes, road network and shrine, all
  generated deterministically from a seed string. Same seed, same world: share
  seeds or replay your own.
- **Trade** — bump an NPC to open their shop: numbers buy, `v` toggles the
  sell view. Weapons and armor show their stats (and what you currently wear)
  right in the shop list. The inn heals you for gold. Bump a villager for
  small talk — or for a quest. Consumables and materials **stack** into counted entries
  (`Healing Potion ×3`), so your pack stays tidy; selling takes one unit.
- **Gear slots** — besides weapon and chest armor you can wear head, hands and
  feet gear; every slot is visible in the status panel, the `g` menu lists all
  slots with their gear types and totals, and every listing tags each piece
  with its type. Better finds auto-equip.
- **Gather materials** — ore veins (`%`) in the hills and herb patches (`f`)
  in the woods are harvested by walking onto them. Spent nodes refill after a
  while, so the wilds keep giving.
- **Smithing** — the blacksmith's `u` workbench upgrades your gear with
  gathered materials (ore for weapons, ether dust for armor): +1 damage or
  defense per level, up to +5, with costs that scale.
- **Readable foes & friends** — foes carry a red aura, friends a green one,
  you a gold glow; a monster that notices you flares bright red; wounded
  monsters tint orange then flash red; elites pulse pink and bosses pulse red.
  The nearest foe's HP bar sits in the status panel so mob health is always
  readable.
- **Danger rings** — the world is divided into rings by distance from your
  home town. The further you roam, the stronger the monsters, the better the
  loot. Natural HP regeneration is deliberately slow: potions and the inn are
  how you stay alive.
- **Save & continue** — one-click save to `localStorage` (plus autosaves every
  30 turns and on page close; a new game is stored immediately). Continue your
  run from the title screen later or via the `Esc` menu. Permadeath: dying
  deletes the save. Old save keys migrate automatically.
- **5 classes, 5 distinct playstyles** — every class carries two skills:
  - **Warrior** — tanky bruiser: **Mighty Slam** (double melee damage) and
    **Second Wind** (recover 25% max HP), on cooldowns.
  - **Rogue** — slippery striker: **Backstab** (guaranteed triple damage) and
    **Vanish** (nearby foes lose aggro), plus high dodge and +50% gold.
  - **Mage** — **Fire Bolt** from afar and **Heal**, powered by mana.
  - **Cleric** — **Smite** and **Heal**, a balanced holy warrior.
  - **Necromancer** — **Drain Life** (damage an adjacent foe and heal for half)
    and **Bone Shield** (+2 defense for five turns). No minions — yet.
  Cooldown abilities tick down live in the status panel and help bar.
- **NPC quests** — one villager per town offers a templated fetch or kill quest
  ("bring 4 Iron Ore", "slay 3 skeletons in ring 2"). Progress tracks as you
  gather and fight; active quests and their `[x/n]` counters sit in the status
  panel at all times (`!` when ready to turn in), with the full list in the
  journal. Turning one in pays gold (and sometimes a dungeon key), once.
- **Alchemy** — the inn doubles as a laboratory: press `b` to brew potions from
  gathered ore and ether dust (no gold needed), a second sink for your hoard.
- **Dungeon puzzles** — every other dungeon hides a lever (`L`, bump to pull),
  a pressure plate (`P`, step on it) and a teleport trap (`Q`); the lever and
  plate open the sealed door without spending a key.
- **Achievements & endless score** — milestones (first kill, first unique,
  ring 5, surviving 600 turns, winning) unlock to persistent storage, and each
  finished run banks an endless score shown on the title, death and victory
  screens. Permadeath never wipes them. Each achievement is its own module in
  `js/achievements/` — it owns its condition and its progress tracker — and
  the achievements overlay shows live progress (`Ausdauer 120/600`), not just
  earned ticks.
- **Status effects** — combat carries a tactical layer: **poison**, **burn**,
  **bleed** tick damage each turn and **stun** blocks a monster's action. Fire
  burns, blades bleed, serpent venom festers, and heavy blows can wind ogres
  and trolls. Active statuses show as colored pips (letter + turns left) beside
  the focused foe's health bar.
- **Leveling & stat training** — kill monsters for XP; each level grants 3 stat
  points you spend on Strength, Dexterity, Intelligence or Vitality.
- **5 languages** — EN / IT / FR / DE / NL with EN fallback; auto-detected and
  switchable with `L` or clicks on the title screen.
- **Sound** — every effect (hits, crits, kills, gold, potions, spells,
  gathering, upgrades, level-ups, death, victory) is synthesized live with the
  WebAudio API: zero audio files, zero dependencies. `M` toggles sound and the
  choice is remembered.
- **Background music** — three procedurally sequenced loops that follow the
  action: a slow mystical pad on the title screen, a warm arpeggio in towns,
  a tense minor cadence in the wilds. `X` toggles music, also remembered.
- **Scales to your screen** — the viewport is measured from the character grid
  and the window, so a 1920×1080 browser gets a ~131×31 tile map instead of a
  small fixed card.
- **Day & night** — the turn counter drives a four-step phase (dawn, day,
  dusk, night), shown in the top bar and the stats panel so you always know
  the hour. At night your lantern burns lower (tighter field of view),
  monsters detect you from further away, and the smith and merchant shut their
  shutters — the inn and the wizard never close. Night is also when the wilds
  fight back: at nightfall a small pack of hunting creatures rises near you
  (never inside a town) and comes looking for you; at dawn they dissolve, so
  packs never pile up.
- **Weather** — rain and snow roll in on their own schedule: rain dims and
  cools the map palette and lowers the audio bed, snow lightens and whitens
  it. Pure atmosphere; no rule ever changes.
- **Journal** — press `o` (or menu option 5) for a full-map view of everything
  you've explored at half scale, with waypoints for towns (`T`), dungeon doors
  (locked `+` / opened `/`), the shrine (`*`), slain bosses (`X`) and living
  boss lairs (`!`).
  Unexplored land stays blank, so the fog never leaks.
- **Item properties** — weapons roll an **attack speed** (`spd 1-2`): fast
  blades sometimes strike a second time in the same turn. Shop stock is
  randomized per world for variety, but every price is derived from the item's
  own stats, so variety never breaks balance.
- **Unique items** — four named, fixed-stat relics with lore affixes drop from
  the arc bosses and the hunter (Voidmaw's Fang, Bonelord's Crown, Dragonscale
  Mail, Hunter's Greaves). They never appear in shops or random loot, and a
  derived drop-state means one per world, ever.
- **The hunt** — the first time you cross into ring 3, a roaming **Hunter**
  spawns and tracks you map-wide, ignoring wandering and closing distance every
  turn. Towns still shelter you: it waits outside the walls. Kill it for its
  greaves; it never respawns.
- **The dragon arc** — the three named bosses now **guard dungeons**: the
  Bonelord, the Voidmaw and the **Dragon** each hold a sealed dungeon (sorted
  by distance from home), and slaying one drops its **dragon sigil** — the
  seals are guaranteed dungeon rewards, and the journal marks each living lair
  with `!`. Sigils are protected quest items — shops won't buy them and they
  can't be stacked.
- **Goal** — gather the three sigils from the lairs, then enter the
  **Dragon's dungeon**: the farthest one, where the Dragon waits beside the
  sealed **Star Amulet**. Its lair seal only opens for a bearer of all three
  sigils. Win, then keep roaming in endless mode.
- **GitHub Pages ready** — pure static files with relative paths.

## Play locally

Any static file server works:

```sh
python -m http.server 8000
# then open http://localhost:8000
```

Or just double-click `index.html` — the game uses plain scripts (no ES modules),
so it also runs straight from the filesystem.

## Controls

| Key | Action |
| --- | --- |
| Arrows / WASD / `hjkl` / `yubn` | Move (8 directions); bump a monster to attack |
| Bump an NPC | Talk / open shop / inn |
| `.` or `Space` | Wait one turn |
| `q` / `e` | Skill 1 / skill 2 — spells (mana) or abilities (cooldown) |
| `i` | Inventory (number keys use / equip) |
| `g` | Equipment menu — all gear slots, types & totals (`1-5` equip best spare) |
| `t` | Training — spend stat points |
| `S` / `L` | Save / load |
| `M` / `o` | Map / journal |
| `X` | Music on/off |
| `Esc` | Menu — save, load, sound (option 3) & music |
| `?` | Help |
| `L` (title) | Cycle language |

Every list menu (shops, smith, wizard, inn, inventory) is driven by one shared
cursor: **W/S or the arrow keys** move it, **Enter** acts on the selected row,
and **1-9** still quick-pick — so no menu is ever limited to nine rows.
In shops: numbers buy (or sell, in the sell view), `v` toggles views,
`Esc` leaves. At the smith: `u` opens the upgrade workbench. At the wizard:
`e` opens the enchanting table. At the inn: `1` rests, `b` brews. Bump a
locked dungeon door while carrying an Iron Key to open it.

## Symbols

```
@ you        * amulet      $ gold         ! potion       ? scroll
) weapon     [ armor       + door / gate
% ore vein   f herb patch  (walk onto them to gather)
+ locked dungeon door (needs an Iron Key)
~ water      : sand        , grass        Y forest       ^ hills
A mountains  = swamp       . road         # city wall / dungeon wall
```

Monsters: `r` rat, `b` bat, `k` kobold, `g` goblin, `c` cultist, `w` warg,
`o` orc, `s` skeleton, `z` zombie, `S` serpent, `G` ghoul, `O` ogre,
`n` necromancer, `T` troll, `D` drake, `V` vampire,
`X` Bonelord, `K` Voidmaw, `&` Tomb Guardian. Bright pink = elite.

## Host on GitHub Pages

The whole game is the files in this repository — `index.html`, `style.css`
and `js/`. To publish:

1. Create a repository and push these files (repo root, or a `docs/` folder).
2. In **Settings → Pages**, set *Source* to `Deploy from a branch`, choose
   `main` (or `docs/`), folder `/ (root)` (or `/docs`).
3. Save. The game is live at `https://<user>.github.io/<repo>/`.

All asset paths are relative, so the game works from a project subpath as well
as from a custom domain root. No server configuration, no build pipeline.

## Project layout

```
index.html      page shell + script order
style.css       terminal theme, biome & NPC colors
js/rng.js       seeded PRNG (xmur3 + sfc32), serializable state
js/i18n.js      i18n runtime (EN fallback); tables live in js/lang/<lang>.js
js/lang/        one pure-data table per language (en/it/fr/de/nl)
js/sound.js     WebAudio synth effects (no audio files), mute persistence
js/music.js     procedural background music sequencer (title/town/wild)
js/data.js      tuning constants, biomes, monsters, shops
js/characters/  one file per playable character, registered into RL.CLASSES
js/quests/      core.js engine + one file per quest, registered into RL.Quests
js/model.js     data-object model: PlayerState/MapState/GameState classes
                owning their fields and behavior; shared primitives on RL.G;
                typedefs document every data shape
js/achievements/  one module per achievement (condition + progress tracker)
                  plus core.js, the abstract registry/evaluation engine
js/world.js     noise-based open-world generation + FOV / LOS + city walls
js/game/        rules core (DOM-free): core.js (state objects + shared
                primitives), items.js (factories, pack, equip, use),
                world.js (population, dungeons, lairs, gather nodes),
                combat.js (attacks, spells, abilities, AI, statuses, xp),
                turns.js (actions, puzzles, night activity, end-turn upkeep),
                economy.js (stock, trade, smithing, enchanting, inn, quests)
js/save.js      localStorage save/load (base64 fog-of-war), format v5
                (v2-v4 payloads migrate on load)
js/ui.js        rendering: map viewport, panels, shop overlays
js/main.js      title screen, input handling, language switching
test/smoke.js   headless logic tests (node test/smoke.js)
```

## Tests

The core rules are DOM-free and covered by a headless test suite:

```sh
node test/smoke.js
```

It checks seed determinism, world connectivity (every town and the shrine
reachable from home, gates in every city wall), dungeon generation (walls
solid, doors locked, tier-scaled contents, guard keys), the data model
(`js/model.js` classes own state shape; shape invariants asserted on fresh,
mid-run and loaded states),
locked-door interaction (key consumption, persistence), enchanting (pools, costs,
effects, refusal paths), trading and inn economy, gear slots and auto-equip,
gather nodes (harvest, spend, respawn), smith upgrades (costs, consumption,
caps), town sanctuary rules, i18n fallback and coverage of every key in all
five languages, save round-trips including v2 migration, and runs randomized
bot games asserting world invariants (nothing inside solids, no stacked
entities, HP/mana bounds, monsters kept out of towns).

## License

MIT — do whatever you like, attribution appreciated.