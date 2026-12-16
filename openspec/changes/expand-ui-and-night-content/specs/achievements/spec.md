# Spec Delta

## ADDED Requirements

### Requirement: Achievements list overlay

The menu SHALL offer an entry that opens an overlay listing every tracked achievement with its unlocked or locked state, plus the player's achievement count and endless score. Unlocked achievements SHALL be visually distinct from locked ones, the overlay SHALL be closable, and all of its text SHALL exist in all five supported languages.

#### Scenario: Overlay lists every achievement
- **WHEN** the player opens the achievements overlay
- **THEN** every achievement is listed, unlocked ones marked as earned and locked ones as not yet earned

#### Scenario: Score line shown
- **WHEN** the achievements overlay is open
- **THEN** the total achievement count and the endless score are displayed

#### Scenario: Overlay closes
- **WHEN** the player closes the achievements overlay
- **THEN** the overlay dismisses and normal play resumes
