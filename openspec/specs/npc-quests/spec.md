# npc-quests Specification

## Purpose

Short fetch and kill quests offered by villagers, giving gathering and combat a directed purpose and paying gold or keys, tracked in the journal.

## Requirements

### Requirement: Templated quest offers

Villagers SHALL offer quests deterministically per world from a templated pool: fetch quests ("bring {n} {material}") and kill quests ("slay {n} {mob} in the {place}"). All quest text SHALL exist in all five supported languages.

#### Scenario: Villager offers a fetch quest
- **WHEN** the player bumps a quest-offering villager
- **THEN** a templated fetch quest is offered with its material and count

### Requirement: Quest tracking

Active quests SHALL be tracked in player state and shown in the journal, with progress updated when materials are picked up or quest monsters die.

#### Scenario: Progress updates on kill
- **WHEN** the player slays a monster matching an active kill quest
- **THEN** that quest's displayed progress increases

### Requirement: Completion and reward

Turning a completed quest in at its giver SHALL pay the configured gold and/or key reward, mark the quest done, and allow no second completion of the same quest.

#### Scenario: Fetch quest turns in
- **WHEN** the player returns to the giver carrying the required materials
- **THEN** the materials are consumed, the reward is paid, and the quest is marked done

#### Scenario: No double completion
- **WHEN** a completed quest's giver is bumped again
- **THEN** no further reward is paid for that quest
