# Spec Delta

## Purpose

Shopkeepers' assortments vary per world so each run's market feels different, while every price stays derived from the item's own stats or a fixed value table so variety never breaks balance.

## ADDED Requirements

### Requirement: Randomized stock composition

The composition of each shopkeeper's stock (how many of each kind, and which consumables, scrolls and gear appear) SHALL vary across worlds from the world seed, while each shopkeeper SHALL still carry their characteristic categories: the merchant potions and scrolls, the smith weapons and armor including slot gear, the wizard mana and scrolls with a key.

#### Scenario: Stock differs across seeds
- **WHEN** worlds are generated from different seeds
- **THEN** at least one shopkeeper's stock composition differs between them

#### Scenario: Characteristic categories remain
- **WHEN** any world's smith stock is generated
- **THEN** it still contains slot gear alongside weapons and armor

### Requirement: Stat-derived prices

The price of every stock item SHALL be derived from the item's own stats (gear) or from the fixed value table (consumables and scrolls). Randomness in the assortment SHALL NOT change any item's price, and prices SHALL stay within the same bounds the fixed pricing produced before randomization.

#### Scenario: Same item, same price
- **WHEN** the same gear item appears in stock in two different worlds
- **THEN** its price is identical in both, because it derives from the item's stats

#### Scenario: Prices stay sane
- **WHEN** any shop stock is generated
- **THEN** every item has a non-negative price consistent with the fixed pricing rules

### Requirement: Seeded stock

Stock generation SHALL consume the world RNG stream deterministically, so the same seed always produces the same assortments and the same prices.

#### Scenario: Same seed, same stock
- **WHEN** two worlds are generated from the same seed
- **THEN** every shop's stock matches item for item, price for price
