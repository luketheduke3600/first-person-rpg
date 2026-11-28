# First-Person Dungeon: Floor Gimmicks
Status: Draft

Depends on: [dungeon-core.md](dungeon-core.md)

## Problem
SMT/Persona dungeons get their puzzle feel from floor gimmicks: one-way doors, damage floors, darkness, map-blocking zones, warps, pitfalls, spinners and conveyor/ice tiles. Designers need to place these with regions and events, with no scripting per tile.

## Goals
- Every gimmick below can be placed by painting a region or adding a tagged event.
- Gimmicks combine predictably (e.g. a conveyor that ends on a pitfall).

## Non-goals
- Switch-driven moving walls / rotating rooms (v2).
- Gimmicks that change the theme or view per cell.
- Teleport-scramble or other "fake map" tricks.

## Requirements

### Doors
- G1. A one-way door region (defaults: 3 = N, 4 = E, 5 = S, 6 = W) MUST only let the player through when moving in that direction. Other directions MUST block, with the message "It won't open from this side." (configurable). The door MUST be drawn as a door from both sides. An arrow decal MUST be drawn on the side it opens from.
- G2. (Replaced by [dungeon-locks.md](dungeon-locks.md).)

### Hazard and zone tiles
- G3. Damage region (default 7): each time the player enters it, every alive party member MUST lose `<FPDamage: n>` HP (map note, default 5). It MUST NOT drop HP below 1 unless the map note `<FPDamageLethal>` is set. The screen MUST flash red.
- G4. Dark region (default 8): while the player stands in it, the view MUST be black except for the compass and the minimap. The automap MUST still record.
- G5. Anti-map region (default 9): cells entered while standing in it MUST NOT be recorded. The minimap MUST show a "no signal" overlay while the player is inside. The full-map screen MUST still open and show already-recorded data.

### Movement tiles
- G6. Warp: an event with `<FPWarp>` and a Transfer Player command MUST fire on player touch and play a warp effect. Facing MUST follow core C22.
- G7. Pitfall region (default 10): entering it MUST drop the player to the same (x, y) on the map in the map note `<FPBelow: mapId>`, with a fall effect. The pitfall cell MUST then be marked on the automap. Without `<FPBelow>`, the tile MUST act as floor and log a warning in test play.
- G8. Spinner region (default 11): entering it MUST set the facing to a random direction, with no visual cue (configurable: `cue: true` adds a spin effect).
- G9. Conveyor regions (defaults: 12 = N, 13 = E, 14 = S, 15 = W): entering one MUST force one move per step-time in the conveyor's direction, with no player input, until the player is on a non-conveyor cell or blocked by a wall. Facing MUST NOT change.
- G10. Ice region (default 16): entering it MUST force moves in the direction the player was moving until the player lands on a non-ice cell or is blocked.
- G11. Forced moves (G9, G10) MUST count as steps for encounters and FOEs (encounters E2). Each cell entered MUST apply its own gimmick in order (damage, dark, anti-map, pitfall, spinner, conveyor/ice, then touch events).
- G12. If forced movement visits the same (x, y, direction) twice in one chain, the chain MUST stop (loop guard). The engine MUST log a warning in test play.

### Region overrides
- G13. All region IDs in this spec and the core spec MUST be plugin parameters. Two features sharing one region ID MUST log an error at startup in test play.

## Acceptance criteria
- AC1 (G1). Given a one-way N door, moving north passes through. Moving south from the other side blocks and shows the message. The arrow decal is visible from the south side only.
- AC3 (G3). Given damage 5, a party at 3/10/50 HP enters a damage tile and ends at 1/5/45. With `<FPDamageLethal>`, they end at 0 (dead)/5/45.
- AC4 (G4). Entering a dark tile turns the view black, leaving the compass and minimap. Leaving the dark zone restores the view. Cells walked in the dark are on the automap.
- AC5 (G5). Walk 3 cells inside an anti-map zone: none are recorded and the minimap shows "no signal". The full map still opens.
- AC6 (G6). Stepping on a `<FPWarp>` event transfers the player with the effect.
- AC7 (G7). Given `<FPBelow: 7>`, entering a pitfall at (4,5) lands the player on map 7 at (4,5). The pitfall is shown on the upper floor's automap afterwards.
- AC8 (G8). Over 400 spinner entries with `cue: false`, all 4 facings occur (each 15–35%) and no effect plays.
- AC9 (G9). Given 3 east conveyors ending at floor, entering the first moves the player 3 cells east with input ignored, facing unchanged.
- AC10 (G10). Given an ice strip of 4 with a wall after it, entering it moving north slides to the last ice cell and stops.
- AC11 (G11). A conveyor that ends on a pitfall drops the player. A conveyor over a damage tile damages the party. Each forced cell advances the encounter counter by one.
- AC12 (G12). Two conveyors pointing at each other stop the chain after the repeat and log one warning.
- AC13 (G13). Set Damage Region = Wall Region: startup logs an error naming both.

## Interfaces
Region defaults:

| ID | Meaning |
|---|---|
| 1 | Wall (core) |
| 2 | Door (core) |
| 3–6 | One-way door N/E/S/W |
| 7 | Damage |
| 8 | Dark |
| 9 | Anti-map |
| 10 | Pitfall |
| 11 | Spinner |
| 12–15 | Conveyor N/E/S/W |
| 16 | Ice |

Map notes: `<FPDamage: n>`, `<FPDamageLethal>`, `<FPBelow: mapId>`

Event comments: `<FPWarp>`

Theme images added: `door_oneway_arrow_d{1..2}.png`, `floor_damage_d{0..2}.png` (floor tint at hazard cells), `nosignal.png`.

## Edge cases and failure modes
- MV allows only one region per tile, so gimmicks cannot stack on one cell. For dark + damage, use a damage region plus a dark-zone event: v1 supports `<FPZone: dark>` / `<FPZone: antimap>` events as an alternative to the region.
- A pitfall into a wall cell below: the player is placed at the nearest floor cell (search outward) and a warning is logged in test play.
- A spinner at the end of a conveyor chain: the spin happens and the chain stops (spinners are not conveyors).
- Damage that kills the whole party with `<FPDamageLethal>`: game over.

## Design notes
- **Chosen: regions for tiles that have no data, events for tiles that need data** (destination, switch). This keeps painting fast without inventing a metadata format.
- **Chosen: a fixed resolution order per cell** (G11), so combinations are predictable and testable.

## Assumptions
- Spinners give no visual cue by default, as in classic SMT, for the puzzle effect. Players orient with the compass.
- The damage default is non-lethal (Strange Journey style is lethal; easy to flip per map).

## Open questions
- None blocking.

## Test plan
- **Unit (Node)**: AC3, AC8, AC9–AC12 (forced-move resolver and damage on fake grids), AC13 (config validation).
- **MV playtest with `test/maps/gimmick_test`**: AC1, AC4–AC7.
