# necromancer-class Specification

## Purpose

A fifth class built on the existing skill framework, trading some durability for life-steal and bone protection, so class choice gains another distinct playstyle.

## Requirements

### Requirement: Class definition

The Necromancer SHALL appear in the class select with its own stats, starting gear and two skills, presented like the other classes in all five languages.

#### Scenario: Necromancer selectable
- **WHEN** the player opens the class select
- **THEN** the Necromancer appears with stats and skills listed

### Requirement: Drain-life skill

The Necromancer's first skill SHALL damage an adjacent foe and heal the Necromancer for a portion of the damage dealt, consuming its cooldown.

#### Scenario: Drain heals on hit
- **WHEN** Drain-life hits an adjacent foe
- **THEN** the foe takes damage and the Necromancer recovers the configured portion

### Requirement: Bone-shield skill

The Necromancer's second skill SHALL grant a temporary defense bonus for a configured number of turns, after which the bonus expires.

#### Scenario: Bone-shield expires
- **WHEN** the bone-shield turns run out
- **THEN** the defense bonus is removed from derived stats

### Requirement: No minion AI in this change

Corpse-raising minions are explicitly deferred. The Necromancer's kit in this change SHALL be limited to the two skills above.

#### Scenario: No summoned minions
- **WHEN** the Necromancer uses any skill
- **THEN** no friendly minion entity is created
