# victory-arc Specification

## Purpose

Gates the Star Amulet behind three dragon sigils dropped by the named bosses, turning rings 2–5 and the boss fights into a required mid-game arc instead of optional loot runs.

## Requirements

### Requirement: Sigil drops from named bosses

The Bonelord, the Voidmaw and the Dragon boss SHALL each drop exactly one named dragon sigil when slain, once per boss per world.

#### Scenario: Bonelord drops its sigil
- **WHEN** the Bonelord dies
- **THEN** exactly one dragon sigil item appears at its position

### Requirement: Dragon boss in the far ring

Every generated world SHALL contain a Dragon boss placed in ring 5, the farthest danger ring, alongside the existing named bosses.

#### Scenario: Dragon exists per world
- **WHEN** a world is generated from any seed
- **THEN** a Dragon boss exists in ring 5 of that world

### Requirement: Sealed shrine

Picking up the Star Amulet SHALL require carrying three dragon sigils. Without them the pickup is refused and the message states the seal and how many sigils are still missing.

#### Scenario: Two sigils refused
- **WHEN** a player carrying two sigils steps onto the Star Amulet
- **THEN** the pickup is refused and the log reports the seal and the missing count

#### Scenario: Three sigils open the seal
- **WHEN** a player carrying three sigils steps onto the Star Amulet
- **THEN** the pickup succeeds and the victory flow triggers

### Requirement: Sigils are protected quest items

Dragon sigils SHALL be non-stackable quest items that shops refuse to buy.

#### Scenario: Shop refuses a sigil
- **WHEN** a player offers a dragon sigil for sale
- **THEN** the shop refuses it and the sigil stays in the pack
