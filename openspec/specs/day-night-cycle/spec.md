# day-night-cycle Specification

## Purpose

A turn-derived day/night rhythm that tightens visibility at dark, closes some shops at night and sharpens monster alertness, adding atmosphere and pacing without stored clock state.

## Requirements

### Requirement: Phase derived from the turn counter

The time phase SHALL be derived deterministically from the turn counter using a configured phase length. No phase value is stored in state or in the save.

#### Scenario: Phase advances with turns
- **WHEN** enough turns pass for the configured phase length
- **THEN** the phase moves to the next step of the cycle deterministically

### Requirement: Night vision

At night the field-of-view radius SHALL be reduced to the configured night radius; day and dusk use the normal radius.

#### Scenario: Tighter sight at night
- **WHEN** the phase is night
- **THEN** the visible radius equals the configured night radius instead of the day radius

### Requirement: Shop hours

The smith and the merchant SHALL refuse trade at night with a closed message. The inn and the wizard SHALL remain open at all hours.

#### Scenario: Smith closed at dark
- **WHEN** the player bumps the smith during night
- **THEN** a closed message is logged and no shop overlay opens

#### Scenario: Inn open at dark
- **WHEN** the player bumps the innkeeper during night
- **THEN** the inn overlay opens as usual

### Requirement: Night alertness

At night monsters SHALL aggro at a slightly increased detection range compared to daytime.

#### Scenario: Night aggro bonus
- **WHEN** a monster at night has the player within the night aggro range
- **THEN** it becomes aggressive, where the same distance in daytime would not
