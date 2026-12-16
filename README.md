# The Seeded Deep

A complete **open-world ASCII roguelike** that runs entirely in the browser —
no build step, no dependencies, no server-side code. Every pixel of the UI is
drawn with characters: the colorful biome map, the status panels, the message
log, shop menus, even the death skull and victory star are ASCII.

```
 ____                   _ ____             _   _
/ ___|  ___ _ __ ___ __|  _ \  ___ _ __ __| | | |
\___ \ / _ \ '__/ _ \ / _` | | | |/ _ \ '__/ _` | |_|
 ___) |  __/ | |  __/| (_| | |_| |  __/ | | (_| |  _
|____/ \___|_|  \___| \__,_|\____/ \___|_|  \__,_|_| |_|
```

## Features

- **100% ASCII, full color UI** — a seamless 200×120 open world rendered in
  colored ASCII: deep water, shallows, sands, plains, forest, hills,
  mountains, swamps, roads and shrine plazas. Fog of war dims what you have
  only remembered.
- **Seeded open world** — fBm value-noise biomes, three towns, road network
  and a shrine, all generated deterministically from a seed string.
  Same seed, same world: share seeds or replay your own.
- **Real towns** — plazas ringed by actual houses: a shop, smithy, wizard's
  tower, tavern and cottages, with walls, `+` doors and road stubs.
  Shopkeepers keep their trades inside their buildings; villagers wander the
  square. Towns are sanctuaries: monsters will not follow you in.
- **Danger rings** — the world is divided into rings by distance from your
  home town. The further you roam, the stronger the monsters, the better the
  loot, the darker the nights.
- **Readable friends & foes** — foes carry a red aura, friends a green one,
  you a gold glow; a monster that has noticed you flares bright red. Elites
  pulse pink, bosses pulse red.
- **Scales to your screen** — the viewport is measured from the character grid
  and the window size, so a 1920×1080 browser gets a ~131×31 tile map instead
  of a small fixed card.
- **NPCs & trade** — bump a merchant, blacksmith or wizard to open their shop
  (buy with number keys, `v` toggles the sell view). The innkeeper sells you
  a full heal for gold. Villagers make small talk.
- **Save & continue** — one-click save to `localStorage` (plus autosaves every
  30 turns and on page close). Continue your run from the title screen later.
  Permadeath: dying deletes the save.
- **4 classes** — Warrior, Rogue, Mage, Cleric, each with distinct stats,
  starting gear and (for Mage/Cleric) spells.
- **Leveling & stat training** — kill monsters for XP; each level grants 3 stat
  points you spend on Strength, Dexterity, Intelligence or Vitality.
- **Harder by design** — elite monsters (bright pink), named bosses
  (Bonelord, Voidmaw, the Tomb Guardian), slow-but-tanky zombies, ranged
  casters, scarce early loot and slow HP regen. The far rings kill careless
  players.
- **Goal** — reach the Star Shrine in the far lands and claim the Star
  Amulet (`*`). Win, then keep roaming in endless mode.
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
| `q` / `e` | Cast spell 1 / spell 2 (Mage & Cleric) |
| `i` | Inventory (number keys use / equip) |
| `t` | Training — spend stat points |
| `S` / `L` | Save / load |
| `?` | Help |

In shops: numbers buy (or sell, in the sell view), `v` toggles views,
`Esc` leaves. At the inn: `1` rests for gold.

## Symbols

```
@ you        * amulet      $ gold         ! potion       ? scroll
) weapon     [ armor
~ water      : sand        , grass        Y forest       ^ hills
A mountains  = swamp       . road         . shrine (purple)
M merchant   B blacksmith  W wizard       I innkeeper    v villager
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
js/data.js      tuning constants, biomes, classes, monsters, shops
js/world.js     noise-based open-world generation + FOV / LOS
js/game.js      rules: turns, combat, XP, rings, trading (DOM-free)
js/save.js      localStorage save/load (base64 fog-of-war), format v2
js/ui.js        rendering: map viewport, panels, shop overlays
js/main.js      title screen, input handling, wiring
test/smoke.js   headless logic tests (node test/smoke.js)
```

## Tests

The core rules are DOM-free and covered by a headless test suite:

```sh
node test/smoke.js
```

It checks seed determinism, world connectivity (every town and the shrine
reachable from home across 12 generated worlds), trading and inn economy,
town sanctuary rules, save round-trips, and runs randomized bot games
asserting world invariants (nothing inside solids, no stacked entities,
HP/mana bounds, monsters kept out of towns).

## License

MIT — do whatever you like, attribution appreciated.