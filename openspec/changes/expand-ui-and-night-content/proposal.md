# Proposal

## Why

After the first content expansion was archived, a batch of UX, economy and night-cycle features shipped as direct work without ever becoming specs: a shared cursor menu (which fixed the old nine-row sell cap), weapon attack speed, randomized-but-balanced shop stock, night creatures that hunt after dark, a visible time-of-day, and an achievements list overlay. One shipped behavior even contradicts an existing spec: `day-night-cycle` still says no phase value is stored, while the night-activity transition tracker (`lastPhase`) is now persisted in saves. This change records the shipped behavior as the project's contract and closes the remaining gaps (docs and one test assertion).

## What Changes

- **Shared menu navigation** (new capability): every list overlay (shop buy/sell/upgrade/enchant, inn, inventory) is driven by one cursor — W/S or arrow keys move it, Enter acts on the selected row, 1-9 quick-pick; no menu is limited to nine rows.
- **Item properties** (new capability): weapons roll an attack-speed stat (`spd 1-2`), shown in listings; fast weapons sometimes land a second blow (flurry) in the same turn.
- **Shop stock** (new capability): merchant/smith/wizard stock composition is randomized per world, but every price still derives from the item's own stats or the fixed value table, so variety never breaks balance.
- **Day/night cycle** (modified): the current phase is displayed in the top bar and stats panel; at nightfall a small pack of aggroed creatures spawns in the wilds and dissolves at dawn; the phase-derivation requirement is amended to allow the persisted transition tracker (the phase itself is still computed from the turn counter).
- **Achievements** (modified): a list overlay (Esc menu option 6) shows every achievement unlocked/locked plus the endless score.
- Most of this behavior is already implemented and covered by the smoke suite; remaining work is README documentation and a save round-trip assertion for the transition tracker.

## Capabilities

### New Capabilities
- `menu-navigation`: the shared cursor abstraction behind every list overlay — movement, picking, quick-keys, row-count independence.
- `item-properties`: item stat extensions beyond damage/defense, starting with weapon attack speed and its flurry effect.
- `shop-stock`: how shopkeepers' assortments are composed per world while prices stay stat-derived.

### Modified Capabilities
- `day-night-cycle`: "Phase derived from the turn counter" is amended (a transition tracker may be stored; the phase itself stays turn-derived); new requirements for the time-of-day display and night creature spawns/dissolve.
- `achievements`: new requirement for the achievements list overlay.

## Impact

- `js/game.js`: flurry in `playerAttack`, randomized stock generators, night spawn/dissolve in `endTurn`, `lastPhase` tracking.
- `js/ui.js`: `RL.Menu` + shared overlay cursor rendering; time-of-day in top bar and stats; achievements overlay.
- `js/main.js`: overlay key routing through the menu cursor; menu option 6.
- `js/save.js`: `lastPhase` serialized and defaulted on migrate (save version unchanged; older saves load with the default).
- `js/i18n.js`: new keys in all five languages (speed label, flurry, phase names, nightfall/dawn lines, achievement names, menu entry).
- `js/data.js`: achievement id list for the overlay.
- `style.css`: phase accent colors.
- `test/smoke.js`: coverage for the above (already added); one remaining round-trip assertion.
- `README.md`: document night activity, time display, achievements overlay.
- No breaking changes; no new dependencies; core stays DOM-free and seed-deterministic.
