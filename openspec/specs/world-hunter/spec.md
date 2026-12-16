# world-hunter Specification

## Purpose

A persistent roaming elite that begins hunting the player once they cross into the deep rings, adding map-wide pressure that town sanctuaries only temporarily solve.

## Requirements

### Requirement: Spawn on ring-3 crossing

The first time the player reaches ring 3 or deeper, the hunter SHALL spawn once per world at a position away from the player. It SHALL NOT spawn before that crossing.

#### Scenario: Crossing ring 3 spawns the hunt
- **WHEN** the player first enters ring 3
- **THEN** the hunter exists in the world at a position away from the player

### Requirement: Map-wide tracking

The hunter SHALL ignore wandering and move toward the player every turn regardless of distance, across the whole map.

#### Scenario: Hunter closes across the map
- **WHEN** several turns pass with the player far from the hunter's spawn point
- **THEN** the hunter's position moves toward the player each turn

### Requirement: Sanctuary exemption

The hunter SHALL NOT enter town sanctuaries. While the player stands inside a town the hunter waits outside the walls instead of following in.

#### Scenario: Town is safe from the hunt
- **WHEN** the player stands inside a town with the hunter nearby
- **THEN** the hunter remains outside the town boundary

### Requirement: Unique reward, no respawn

On death the hunter SHALL drop its tied unique item and SHALL NOT respawn for the rest of the world.

#### Scenario: Hunt ends with a reward
- **WHEN** the hunter dies
- **THEN** its unique item drops and no new hunter appears afterwards
