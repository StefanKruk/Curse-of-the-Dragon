# Spec Delta

## Purpose

Item stat extensions beyond damage and defense, starting with weapon attack speed: fast weapons are shown as fast and sometimes strike a second time in the same turn.

## ADDED Requirements

### Requirement: Weapon attack speed stat

Generated weapons SHALL carry an attack-speed value within the configured range (0-2), rolled deterministically from the world seed. The value SHALL be shown wherever the weapon is listed, such as the inventory and shop stock.

#### Scenario: Speed shown in listings
- **WHEN** a weapon with a nonzero attack speed is listed in the inventory or a shop
- **THEN** its speed is displayed next to the weapon's other stats

#### Scenario: Speed is seeded
- **WHEN** two worlds are generated from the same seed
- **THEN** every weapon's attack speed matches between the two worlds

### Requirement: Flurry from fast weapons

When a weapon attack hits while wielding a weapon with attack speed above zero, the system SHALL sometimes deal a second hit in the same turn, with a chance scaled by the weapon's speed. The second hit uses the weapon's damage range, and a kill on it SHALL be processed like any kill.

#### Scenario: Second blow lands
- **WHEN** a hit with a fast weapon lands and the flurry chance fires
- **THEN** a second hit is dealt to the same target in the same turn and logged

#### Scenario: Slow weapons never flurry
- **WHEN** a hit lands with a weapon whose attack speed is zero
- **THEN** no second hit occurs

### Requirement: Deterministic flurry

Flurry rolls SHALL consume the game RNG stream in a fixed order relative to the attack's other rolls, so the same seed and the same action script produce identical combat outcomes.

#### Scenario: Same script, same result
- **WHEN** two runs use one seed and one action script against the same foe
- **THEN** every hit, flurry and kill matches between the runs
