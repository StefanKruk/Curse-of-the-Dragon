# world-map Specification

## Purpose

A journal overlay that lets the player review explored geography and marked points of interest — towns, dungeons, the shrine, slain bosses — without leaving the run.

## Requirements

### Requirement: Map overlay access

A dedicated hotkey and a menu entry SHALL open a journal overlay that renders explored tiles at a reduced scale with their terrain glyphs and colors.

#### Scenario: Journal opens from hotkey and menu
- **WHEN** the player presses the journal hotkey or picks the journal menu entry
- **THEN** the map overlay opens showing the explored world

### Requirement: Waypoints

The overlay SHALL mark towns, dungeons (distinguishing locked from opened doors), the Star Shrine, and the locations of bosses that have been slain.

#### Scenario: Opened dungeon marked
- **WHEN** a dungeon door has been opened earlier in the run
- **THEN** its marker on the map reflects the opened state

### Requirement: Fog respect

Unexplored tiles SHALL remain blank on the map. The overlay SHALL leak no information about tiles the player has not seen.

#### Scenario: Unexplored stays blank
- **WHEN** the journal overlay renders a region never explored
- **THEN** that region shows no terrain and no markers
