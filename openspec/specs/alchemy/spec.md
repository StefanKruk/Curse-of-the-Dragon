# alchemy Specification

## Purpose

Gives gathered materials a second sink beside smithing and enchanting by letting the inn brew potions from ore and ether dust.

## Requirements

### Requirement: Brew mode at the inn

The inn SHALL offer a brew list of recipes that consume gathered materials to produce potions.

#### Scenario: Brew list opens at the inn
- **WHEN** the player opens the inn brew mode
- **THEN** the available recipes with their material costs are listed

### Requirement: Recipes consume materials

Brewing a recipe SHALL consume exactly its configured materials from the pack and add the produced potion. Recipes SHALL NOT require gold.

#### Scenario: Brewing consumes and produces
- **WHEN** the player brews a recipe whose materials they carry
- **THEN** those materials are removed and one potion of the recipe's type is added

### Requirement: Refusal when short

Brewing with insufficient materials SHALL be refused with a message naming what is missing, and nothing is consumed.

#### Scenario: Short on dust
- **WHEN** the player attempts a recipe without enough ether dust
- **THEN** a message names the missing material and no materials are consumed
