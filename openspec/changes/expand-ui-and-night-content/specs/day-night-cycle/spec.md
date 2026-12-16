# Spec Delta

## MODIFIED Requirements

### Requirement: Phase derived from the turn counter

The time phase SHALL be derived deterministically from the turn counter using a configured phase length; the phase itself is never stored. The game MAY store a phase-transition tracker (the last observed phase) in state and persist it in the save, used only to detect phase boundaries such as nightfall and dawn; older saves without the tracker SHALL load with a default that causes no boundary effects.

#### Scenario: Phase advances with turns
- **WHEN** enough turns pass for the configured phase length
- **THEN** the phase moves to the next step of the cycle deterministically

#### Scenario: Tracker survives a save round trip
- **WHEN** the state is saved during one phase and loaded afterwards
- **THEN** the transition tracker matches the saved phase, and loading an older save without the tracker defaults it without spawning or dissolving anything

## ADDED Requirements

### Requirement: Time-of-day display

The current phase SHALL be visible to the player at all times: shown in the top bar and in the stats panel, named and color-coded per phase, with the names translated into all five supported languages. The display SHALL update as the phase advances and SHALL survive window truncation on narrow layouts.

#### Scenario: Phase named in the interface
- **WHEN** the game is running in any phase
- **THEN** the top bar and stats panel show the current phase name in the player's language

#### Scenario: Display follows the cycle
- **WHEN** enough turns pass for the phase to advance
- **THEN** the displayed phase name changes to the new phase

### Requirement: Night creature activity

When the phase transitions into night, a small configured number of night creatures SHALL spawn near the player on passable wild tiles — never inside a town — and SHALL start aggressive, hunting the player. When the phase transitions into dawn, all night creatures SHALL dissolve and be removed, so packs never accumulate across nights. The transition SHALL be detected through the persisted transition tracker, so loading mid-night neither re-spawns nor misses the spawn.

#### Scenario: Nightfall spawns hunters
- **WHEN** the phase flips to night
- **THEN** night creatures appear in the wilds near the player, already aggressive

#### Scenario: Dawn dissolves the pack
- **WHEN** the phase flips to dawn
- **THEN** every night creature is removed and no night-spawned monster remains

#### Scenario: Towns stay safe
- **WHEN** night creatures spawn
- **THEN** none of them stands inside a town boundary
