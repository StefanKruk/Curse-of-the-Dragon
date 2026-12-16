# dungeon-puzzles Specification

## Purpose

Light interaction puzzles inside generated dungeons — levers, pressure plates and teleport traps — so dungeons read as designed set-pieces rather than loot rooms.

## Requirements

### Requirement: Puzzle tiles in dungeons

Generated dungeons SHALL sometimes contain levers, pressure plates and teleport traps as interactive tiles, placed deterministically per seed. Not every dungeon SHALL contain a puzzle.

#### Scenario: Puzzle presence is seeded
- **WHEN** two worlds are generated from the same seed
- **THEN** their dungeon puzzle tiles are identical

### Requirement: Levers and plates open inner doors

Pulling a lever or stepping on a pressure plate SHALL open a sealed inner door of its dungeon, giving the tile a visible consequence.

#### Scenario: Lever opens the inner door
- **WHEN** the player uses a dungeon lever
- **THEN** the linked inner door becomes passable

### Requirement: Teleport traps relocate once

Stepping on a teleport trap SHALL move the player to a random safe explored tile, warning in the log, and the trap SHALL not fire again on the same step.

#### Scenario: Trap relocates the player
- **WHEN** the player steps on a teleport trap
- **THEN** the player is moved to a safe explored tile and a log line reports it
