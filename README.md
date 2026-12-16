# The Seeded Deep

A complete **ASCII roguelike** that runs entirely in the browser — no build step,
no dependencies, no server-side code. Every pixel of the UI is drawn with
characters: the map, the status panels, the message log, even the menus.

```
 ____                   _ ____             _   _
/ ___|  ___ _ __ ___ __|  _ \  ___ _ __ __| | | |
\___ \ / _ \ '__/ _ \ / _` | | | |/ _ \ '__/ _` | |_|
 ___) |  __/ | |  __/| (_| | |_| |  __/ | | (_| |  _
|____/ \___|_|  \___| \__,_|\____/ \___|_|  \__,_|_| |_|
```

## Features

- **100% ASCII UI** — tile map with fog of war, boxed status panels, message
  log, overlays and menus, all rendered as text in a monospace terminal style.
- **Seeded world generation** — every dungeon is generated deterministically
  from a seed string. Same seed, same dungeon: share seeds or replay your own.
- **Save & continue** — one-click save to `localStorage` (plus autosaves every
  30 turns and on page close). Continue your run from the title screen later.
  Permadeath: dying deletes the save.
- **4 classes** — Warrior, Rogue, Mage, Cleric, each with distinct stats,
  starting gear and (for Mage/Cleric) spells.
- **Leveling & stat training** — kill monsters for XP; each level grants 3 stat
  points you spend on Strength, Dexterity, Intelligence or Vitality.
- **Deep progression** — 10 depths of scaling monsters, scrolls, potions and
  loot; claim the Star Amulet on depth 10 to win, then keep delving forever.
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
| `.` or `Space` | Wait one turn |
| `>` | Descend stairs (while standing on `>`) |
| `q` / `e` | Cast spell 1 / spell 2 (Mage & Cleric) |
| `i` | Inventory (number keys use / equip items) |
| `t` | Training — spend stat points |
| `S` | Save game |
| `L` | Load saved game |
| `?` | Help |

## Symbols

```
@ you        > stairs down    $ gold         ! potion       ? scroll
) weapon     [ armor          * amulet      # wall         . floor
```

Monsters: `r` rat, `k` kobold, `g` goblin, `b` bat, `c` cultist, `w` warg,
`o` orc, `s` skeleton, `z` zombie, `S` serpent, `G` ghoul, `O` ogre,
`n` necromancer, `T` troll, `D` drake, `V` vampire, `&` Tomb Guardian.

## Host on GitHub Pages

The whole game is the files in this repository — `index.html`, `style.css`
and `js/`. To publish:

1. Create a repository and push these files (they must sit at the repo root,
   or inside a `docs/` folder if you prefer the `/docs` Pages source).
2. In **Settings → Pages**, set *Source* to `Deploy from a branch`, choose
   `main` (or `docs/`), folder `/ (root)` (or `/docs`).
3. Save. The game is live at `https://<user>.github.io/<repo>/`.

All asset paths are relative, so the game works from a project subpath
(`https://<user>.github.io/<repo>/`) as well as from a custom domain root.
No server configuration, no build pipeline.

## Project layout

```
index.html      page shell + script order
style.css       terminal theme & colors
js/rng.js       seeded PRNG (xmur3 + sfc32), serializable state
js/data.js      tuning constants, classes, monsters, item tables
js/dungeon.js   seeded room/corridor generation + field of view
js/game.js      rules: turns, combat, XP, items (DOM-free)
js/save.js      localStorage save/load (base64 fog-of-war)
js/ui.js        rendering: map viewport, panels, overlays
js/main.js      title screen, input handling, wiring
test/smoke.js   headless logic tests (node test/smoke.js)
```

## Tests

The core rules are DOM-free and covered by a headless test suite:

```sh
node test/smoke.js
```

It checks seed determinism, dungeon connectivity across 300 generated levels,
combat/leveling/save round-trips, and runs dozens of randomized bot games
asserting world invariants (no entity in walls, no stacked monsters, HP bounds).

## License

MIT — do whatever you like, attribution appreciated.