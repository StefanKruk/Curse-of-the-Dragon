# weather Specification

## Purpose

Ambient weather that shifts the map palette and audio mood from turn-derived state, adding atmosphere without touching any game rule.

## Requirements

### Requirement: Deterministic weather state

The weather (clear, rain, snow) SHALL be derived deterministically from the turn counter and a configured change interval. No rule effect attaches to weather.

#### Scenario: Weather changes on schedule
- **WHEN** the configured interval of turns elapses
- **THEN** the weather step changes deterministically for that seed

### Requirement: Palette tint

Weather SHALL apply a palette tint through UI styling: rain dims and cools the map, snow lightens and whitens it.

#### Scenario: Rain tints the map
- **WHEN** the weather is rain
- **THEN** the rendered map uses the rain tint styling

### Requirement: Audio ducking

Rain SHALL slightly reduce the master volume of sound effects and music; snow and clear weather SHALL leave volume unchanged.

#### Scenario: Rain lowers volume
- **WHEN** the weather is rain and a sound effect plays
- **THEN** its effective volume is reduced compared to clear weather
