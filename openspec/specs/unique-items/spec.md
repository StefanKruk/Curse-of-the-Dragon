# unique-items Specification

## Purpose

Named, fixed-stat gear with lore affixes that drop from the arc bosses and the world hunter, rewarding progression with distinct equipment instead of more random rolls.

## Requirements

### Requirement: Fixed affixes and lore names

Each unique item SHALL have a fixed name and stat block defined in data with no random rolls, and SHALL display together with its affix text.

#### Scenario: Fang stats are fixed
- **WHEN** Voidmaw's Fang is generated as a drop
- **THEN** its damage affix matches the data entry exactly, every run

### Requirement: Guaranteed drop hooks

Each unique SHALL be tied to one specific boss or to the world hunter and drop exactly once when that enemy dies. Uniques SHALL NOT appear in shop stock or in random loot.

#### Scenario: Hunter drops its unique
- **WHEN** the world hunter dies
- **THEN** its tied unique item drops at its position

#### Scenario: No uniques in shops
- **WHEN** any shop stock or random loot is generated
- **THEN** no unique item appears in it

### Requirement: Normal gear interactions

Unique items SHALL obey the existing equip, upgrade, enchant and sell rules like any other gear of their kind.

#### Scenario: Unique equips and applies
- **WHEN** a unique weapon is equipped
- **THEN** its affixes apply to the derived combat stats like a normal weapon would
