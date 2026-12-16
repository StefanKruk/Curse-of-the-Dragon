# achievements Specification

## Purpose

Persistent milestone triggers and endless-mode scoring stored outside the save slot, giving runs goals beyond the amulet and replay incentive after a win.

## Requirements

### Requirement: Milestone triggers

The system SHALL fire named achievements on defined events (first kill, first unique obtained, reaching ring 5, surviving a configured turn count, winning a run) and persist unlocked achievements in a localStorage key separate from the save slot.

#### Scenario: Achievement persists across runs
- **WHEN** an achievement unlocks and the player later starts a new game
- **THEN** the achievement remains unlocked in storage

### Requirement: Endless scoring

After a victory, continued play SHALL accumulate a score (kills, gold carried, deepest ring) stored in the same separate localStorage area and shown on victory, on death, and on the title screen.

#### Scenario: Score shown after victory
- **WHEN** a player wins and continues playing
- **THEN** the accumulated score is displayed and stored

### Requirement: Isolation from permadeath

Achievement and score data SHALL NOT be cleared by permadeath (which deletes only the save slot), and SHALL NOT be mixed into save-slot data.

#### Scenario: Death keeps achievements
- **WHEN** a run ends in death
- **THEN** the save slot is deleted but achievements and scores remain
