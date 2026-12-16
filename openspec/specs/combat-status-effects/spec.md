# combat-status-effects Specification

## Purpose

Adds a turn-based status-effect layer over combat: damage-over-time and action-blocking conditions applied by spells, abilities and monster attacks, ticked and expired each turn, so fights gain a tactical layer beyond raw damage exchange.

## Requirements

### Requirement: Status application

The system SHALL attach a status effect (poison, burn, bleed, stun) to a target when a spell, ability or monster attack carrying that status hits it. Re-applying the same status SHALL refresh its remaining turns instead of stacking copies; different statuses MAY coexist on one target.

#### Scenario: Burn applied by Fire Bolt
- **WHEN** a mage's Fire Bolt hits a foe
- **THEN** that foe carries the burn status for its configured duration

#### Scenario: Re-application refreshes, never stacks
- **WHEN** a foe already burning is hit by another burn source
- **THEN** its remaining burn turns are refreshed and only one burn instance remains

### Requirement: Per-turn ticking

At the end of every turn each active damage-over-time status (poison, burn, bleed) SHALL deal its stored power as damage to its owner and decrement its remaining turns; when turns reach zero the status SHALL expire and be removed.

#### Scenario: Poison ticks each turn
- **WHEN** a poisoned monster survives to the end of a turn
- **THEN** it takes poison damage and its remaining turns drop by one

#### Scenario: Status expires on zero turns
- **WHEN** the last turn of a bleed ends
- **THEN** the bleed is removed and deals no further damage

### Requirement: Stun blocks the action

A stunned monster SHALL skip its action for the turn. The player SHALL never be stunned, because player input must not be swallowed.

#### Scenario: Stunned monster idles
- **WHEN** a stunned monster's turn arrives
- **THEN** it neither attacks nor moves that turn

### Requirement: Status visibility and logging

Active statuses SHALL be shown beside the affected foe's health readout, and each tick SHALL produce a single log line naming the status and the damage dealt.

#### Scenario: Foe line shows poison
- **WHEN** a poisoned foe is the nearest visible enemy
- **THEN** its status appears beside its HP bar in the status panel

### Requirement: Deterministic ticking

Status application and ticking SHALL consume the game RNG stream in a fixed order, so the same seed and the same action script produce identical outcomes.

#### Scenario: Same script, same result
- **WHEN** two runs use one seed and one action script
- **THEN** every status tick, expiry and combat outcome matches between the runs
