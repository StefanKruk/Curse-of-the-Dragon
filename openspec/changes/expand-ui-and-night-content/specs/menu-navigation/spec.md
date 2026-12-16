# Spec Delta

## Purpose

A single cursor abstraction that drives every list-style overlay, giving shops, the inn and the inventory consistent keyboard navigation and ensuring no menu is ever limited to a fixed number of rows.

## ADDED Requirements

### Requirement: Shared cursor navigation

Every list-style overlay (shop buy, sell, upgrade and enchant views, the inn, and the inventory) SHALL be driven by a shared cursor: W/S or the arrow keys SHALL move the cursor one row, Enter or Space SHALL act on the selected row, and number keys 1-9 SHALL quick-pick the matching row.

#### Scenario: Cursor moves with keys
- **WHEN** the player presses S (or the down arrow) in a list overlay
- **THEN** the cursor moves one row down, and Enter then acts on the newly selected row

#### Scenario: Number keys quick-pick
- **WHEN** the player presses 3 in a list overlay
- **THEN** the third row is picked immediately, like any other selection

### Requirement: No fixed row limit

List overlays SHALL support lists longer than the number of quick-pick keys: every row SHALL be reachable with the cursor, and no menu SHALL impose a maximum on the rows it can display or act on.

#### Scenario: Selling from row eleven
- **WHEN** the player carries more than nine sellable items and moves the cursor to the eleventh row in the shop's sell view
- **THEN** that item can be selected and sold like any earlier row

### Requirement: Cursor stays visible and valid

The selected row SHALL be marked so the cursor is visible, the marker SHALL follow the cursor, and after an action removes or shortens the list the cursor SHALL remain on a valid row (clamped to the list).

#### Scenario: Marker follows the cursor
- **WHEN** the cursor moves to another row
- **THEN** the row marker is drawn on the selected row only

#### Scenario: Cursor clamps after removal
- **WHEN** the selected row is removed by an action, such as selling an item
- **THEN** the cursor lands on a remaining valid row instead of pointing past the end of the list
