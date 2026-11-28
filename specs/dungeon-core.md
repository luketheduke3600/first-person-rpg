# First-Person Dungeon: Core (grid, movement, view, automap)
Status: Implemented

Related: [dungeon-encounters.md](dungeon-encounters.md), [dungeon-gimmicks.md](dungeon-gimmicks.md)

Changelog:
- 2026-11-27: Pure logic moved from `js/plugins/fpd/` to its own plugin `FPDungeon_Logic.js`, because MV only reliably loads Plugin Manager entries. Added edge cases for a resized floor's automap and a bad Step Time value. (approved)
- 2026-11-27: C8 door pass-through now applies to back and strafe moves too, not only forward. (approved)
- 2026-11-27: C8 revised after playtest: strafing into a door now bumps like a wall, because being carried sideways through a door felt like walking through walls. Forward and back still pass through. (approved)
- 2026-11-27: C19/AC15 clarified: the full map pauses the game like MV's main menu (events, timers, steps, encounters), and play time keeps counting as it does in MV's menu. (approved)
- 2026-11-27: Added C23-C24 wall objects (e.g. stairs drawn on a wall). After playtest, step-on stairs vanished when stood on and left the player facing a wall. Decisions: walking into or pressing OK both use them; drawn on facing and side walls. (approved)
- 2026-11-27: C24 revised after playtest: walking into a wall object now bumps like a wall; only OK uses it. Walking in re-opened the prompt while forward was held. (approved)
- 2026-11-27: Test plan updated: test floors live in `data/` (Map001-003); Node frame-count tests and `tools/preview-view.js` replace console timing and `FPD.capture()`. Status set to Implemented after playtest. (approved)
- 2026-11-27: Locks playtest fixes. C15: billboards were drawn at the far edge of their cell (looked a cell too far); now at the cell centre, and scaled like the walls (1, 1/2, 1/3 at depth 1, 2, 3). C23/C24: a wall object can name the face it is on (`<FPWallSprite: lever_up W>`); it is then drawn and used only on that face. Found when a lever on a wall block with three open sides showed on all three. (approved)

## Problem
RPG Maker MV only supports top-down 2D maps. We want dungeons that play like the first-person grid crawlers in Shin Megami Tensei: Strange Journey, Persona (PSP) and Persona Q: step-by-step movement, 90° turns, a first-person corridor view, and an automap that fills in as you explore. This spec covers that foundation. Encounters and floor gimmicks build on it and have their own specs.

## Goals
- A designer can build a floor in the normal MV map editor and play it in first person, with no code.
- Movement and the view feel like an SMT/Persona crawler: snappy, readable, always aware of facing.
- The automap records exploration and is saved with the game.
- Standard MV features (events, transfers, switches, items, battles, saving) keep working on dungeon maps.

## Non-goals
- Real 3D, smooth free movement or free camera rotation (only 90° steps).
- Third-person / isometric dungeons (SMT IV, Persona 2 style).
- A custom battle system; MV's default battle scene is used.
- Per-cell wall texture variation in v1 (one visual theme per floor).
- Automap annotation by the player (custom icons/notes), as in Etrian/PQ.
- RPG Maker MZ support.

## Requirements

### Map model
- C1. A map MUST be played in first-person mode only if its note contains `<FPDungeon>`. All other maps MUST behave as normal MV maps.
- C2. Each map tile MUST represent one dungeon cell. A cell MUST be a wall if its region ID is the configured Wall region (default 1). Otherwise it MUST be floor.
- C3. A cell MUST be a door if its region ID is the configured Door region (default 2). Doors are walkable but are drawn as a door in a wall.
- C4. The player MUST have a position (x, y) and a facing (N/E/S/W). These MUST map to MV's `$gamePlayer` x, y and direction (8/6/2/4), so that MV event triggers, encounters and transfers keep working.

### Movement
- C5. Forward and Back inputs MUST move the player one cell in the facing direction or the opposite direction, without changing facing. Moving into a wall or a map edge MUST NOT move the player. It MUST play a bump sound effect (configurable).
- C6. Turn Left / Turn Right MUST rotate the facing 90° without changing position, and MUST NOT count as a step for encounters or FOEs.
- C7. Strafe Left / Strafe Right MUST move one cell sideways without changing facing, under the same wall rules as C5.
- C8. A forward or back move onto a door cell MUST carry the player through the door to the next cell beyond it in one action, so the player never rests on a door cell. A strafe into a door cell MUST be blocked like a wall (bump, no step). If the cell beyond is a wall, the move MUST be blocked (designer error, logged to console in test play).
- C9. Each successful move MUST take at most 200 ms, including any step/turn transition (default 120 ms, configurable, 0 = instant). Input during a transition MUST be buffered for at most one action.
- C10. Default key bindings: Up = Forward, Down = Back, Left/Right = Turn, Q/W (MV `pageup`/`pagedown`) = Strafe, OK = Interact, Shift = Full map, Esc = Menu. Gamepad MUST map the same MV input symbols. Bindings MUST be plugin parameters.

### View
- C11. On a dungeon map the top-down tilemap and character sprites MUST be hidden. A first-person view MUST be drawn in their place.
- C12. The view MUST show walls, doors and floor/ceiling for every cell up to 3 cells ahead (depth 0–3) and 1 cell left and right of the center column at each depth. At depths 2–3 it SHOULD also show 2 cells left and right.
- C13. The view MUST be built from pre-drawn images placed in fixed slots (see Interfaces). Nearer slots MUST be drawn over farther ones. Missing images MUST be skipped, with a console warning in test play, and MUST NOT crash the game.
- C14. The image set MUST come from the theme named in the map note `<FPTheme: name>` (folder `img/dungeon/<name>/`). With no tag, the theme `default` MUST be used.
- C15. Events with an `<FPSprite: file>` comment in their active page MUST be drawn as a billboard image standing on the floor at the centre of their cell, scaled by the same perspective as the walls (1, 1/2, 1/3 of full size at depth 1, 2, 3), for depths 1–3 in the center column and depth 1 side columns. A wall MUST block events behind it.
- C16. A compass showing the current facing (N/E/S/W) MUST always be visible on dungeon maps.

### Automap
- C17. When the player enters a cell, that cell MUST be marked visited. The four cells next to it MUST be marked seen (so you can see their wall/door/floor state).
- C18. A minimap MUST be drawn in a screen corner (default top-right, 7×7 cells, centered on the player). It MUST show only visited and seen cells: visited floor, seen wall, seen door, the player arrow pointing in the facing direction, and events tagged `<FPMapIcon: n>` once their cell is visited (stairs, chests, etc., icon n from IconSet).
- C19. The Full Map input MUST open a full-floor map screen with the same information, and MUST show the floor name (the map's display name) and the player's coordinates. Any cancel or the Full Map input MUST close it. While it is open the game MUST pause the same way MV's main menu does: map events, timers, steps and encounters do not advance. Play time keeps counting, as in MV's menu.
- C20. Automap data MUST be stored per map ID in the save file. Loading a save MUST restore it exactly. Old saves made before the plugin existed MUST load with empty automaps.

### Interaction
- C21. Pressing OK MUST check the facing cell first, then the current cell, starting the first action-button event found. Which events qualify (trigger types, priorities, counter tiles) MUST follow MV's normal action-button rules. Player-touch events MUST fire when the player enters their cell.
- C22. Transfer Player into a dungeon map MUST keep the direction the transfer sets. If the direction is "Retain", the player MUST keep their current facing.

### Wall objects
- C23. An event on a wall cell with `<FPWallSprite: file>` in its active page MUST be drawn on the faces of that wall cell that the view draws (front faces and side faces, per C12). `<FPWallSprite: file D>` (D = N, E, S or W) MUST limit it to the face on that side of the wall cell (e.g. W = the face seen by a player standing west of it, facing east); without D it MUST be drawn on every face, and in test play a warning MUST be logged if the wall cell has more than one non-wall neighbour. It is drawn over the wall art and in perspective, from one flat image `img/dungeon/<theme>/walls/<file>.png` stretched to the face. Nearer walls MUST cover it as usual. On a floor or door cell the tag MUST be ignored with an error in test play.
- C24. Pressing OK while facing a wall cell that holds a wall object on the face toward the player (or with no face set) MUST start that event, whatever its trigger or priority. Any move into it (forward, back or strafe) MUST bump like a normal wall and MUST NOT start it.

## Acceptance criteria
- AC1 (C1). Given map A has `<FPDungeon>` and map B does not, when the player enters each, then A shows the first-person view and B shows the normal top-down view.
- AC2 (C2, C3). Given a 5×5 map with region 1 around the border and region 2 at (2,1), the cell model reports wall at the border, door at (2,1), floor elsewhere.
- AC3 (C4). Given the player faces E at (2,2), then `$gamePlayer.x === 2`, `y === 2`, `direction() === 6`.
- AC4 (C5). Given a wall directly ahead, when Forward is pressed, then the position is unchanged and the bump sound plays once.
- AC5 (C6). Given facing N, when Turn Right is pressed 4 times, the facings are E, S, W, N; the position and encounter step count are unchanged.
- AC6 (C7). Given facing N at (2,2) with floor at (1,2), when Strafe Left is pressed, then the player is at (1,2) still facing N.
- AC7 (C8). Given facing N at (2,3), a door at (2,2) and floor at (2,1), when Forward is pressed, then the player ends at (2,1) after one action. Given facing S at (2,3), Back also ends at (2,1). Given facing E at (2,3) with the same door, Strafe Left does not move the player and plays the bump sound.
- AC8 (C9). With default settings, a step from input to settled view takes ≤ 200 ms. Pressing Forward twice quickly moves exactly two cells; pressing it three times during one transition moves at most two.
- AC9 (C10). Each default key and gamepad button performs its action. Changing a binding parameter changes the key.
- AC10 (C11–C13). Given the test corridor map, the view at each marked test position matches the reference screenshot in `test/reference/`. Deleting one slot image only removes that piece and logs one warning.
- AC11 (C14). Given `<FPTheme: cave>`, images load from `img/dungeon/cave/`; with no tag they load from `img/dungeon/default/`.
- AC12 (C15). Given a chest event with `<FPSprite: chest>` 2 cells ahead, it is drawn at depth-2 scale. Given a wall between it and the player, it is not drawn.
- AC13 (C16). The compass shows the facing after every turn.
- AC14 (C17, C18). Given a fresh floor, after one step north the minimap shows 2 visited cells and their neighbors as seen, and nothing else.
- AC15 (C19). Open the full map: the floor name and coordinates are correct, and the step counter, encounter counter and map timer are unchanged after closing it.
- AC16 (C20). Explore part of a floor, save, reload: the automap is identical. Load a save made before the plugin was installed: no error, automaps empty.
- AC17 (C21). Given an action-button event in front, OK triggers it. Given a player-touch event ahead, stepping onto it triggers it.
- AC18 (C22). A transfer with direction "Retain" from facing W arrives facing W; with direction "Up" it arrives facing N.
- AC19 (C23). Given stairs on a wall 2 cells ahead, the view draws them on that wall's front face. Walking up beside the same wall, they are drawn on the side wall, slanted. A wall object on a floor cell logs one error and is not drawn. A lever `<FPWallSprite: lever_up E>` on a wall with floor to its east and west is drawn only when the east face is in view. The same lever without a direction logs one warning.
- AC20 (C24). Facing a wall object, OK starts its event. Forward bumps (bump sound, event not started); strafing into it bumps too. OK from the wrong side of a wall object with a face set does not start it.

## Interfaces

### Plugin files (in `js/plugins/`, load order)
1. `FPDungeon_Logic.js`: pure logic (grid model, movement resolution, input buffer, automap; later FOE AI). It has no MV dependencies, runs in both MV and Node (for unit tests), and is exposed as `window.FPDLogic` in MV.
2. `FPDungeon_Core.js`: MV glue: map mode, input, view, minimap, full map, save data.
3. `FPDungeon_Encounters.js`: see encounters spec.
4. `FPDungeon_Gimmicks.js`: see gimmicks spec.

`FPDungeon_Core.js` MUST be listed after `FPDungeon_Logic.js` in the Plugin Manager. If the logic plugin is missing, it reports an error at startup.

### Map note tags
```
<FPDungeon>
<FPTheme: cave>
```

### Event comment tags (in the active page)
```
<FPSprite: chest>      image from img/dungeon/<theme>/sprites/chest.png
<FPMapIcon: 210>       IconSet index shown on the automap once visited
<FPWallSprite: stairs_down>   on a WALL cell: image from img/dungeon/<theme>/walls/stairs_down.png, on every face
<FPWallSprite: lever_up W>    only on the wall cell's west face (N / E / S / W)
```

### Plugin parameters (Core)
| Name | Default |
|---|---|
| Wall Region | 1 |
| Door Region | 2 |
| Step Time (ms) | 120 |
| Bump SE | Buzzer1 |
| Minimap Position | top-right |
| Minimap Size (cells) | 7 |
| Key bindings | see C10 |

### Theme image slots (`img/dungeon/<theme>/`)
The view is 816×624 (MV default). Each slot is a full-view-size transparent PNG with the piece drawn in place, so slots stack with no offset math:
```
back.png                     floor + ceiling backdrop
front_d{1..3}_x{-2..2}.png   wall facing the player at depth d, column x
side_d{0..3}_x{-2..2}.png    side wall of the cell at depth d, column x (left/right side chosen by sign of x; x=0 uses side_d{d}_L / _R)
door_front_d{1..3}_x{-1..1}.png, door_side_d{0..2}_L/_R.png
sprites/<file>.png           billboards (drawn full size at depth 1, i.e. one cell = 408 px wide; 1/2 and 1/3 at depth 2 / 3)
walls/<file>.png             wall objects: one flat image, stretched to each wall face (author at 272x208, a depth-1 front face)
```
`tools/` will include a template PSD/Aseprite guide and a placeholder flat-shaded set, so the system is playable before final art.

### Save data
```
$gameSystem._fpdAutomap = { [mapId]: { w, h, cells: "<base64 bit-packed: 2 bits/cell = unseen|seen|visited>" } }
```

## Edge cases and failure modes
- Map with `<FPDungeon>` but no walls at the edges: the map edge acts as a wall.
- Player placed on a wall cell by a transfer: the game logs an error in test play; the player can still turn and step off.
- Event that blocks passage (same as characters, "Through" off) on a floor cell: it blocks movement like a wall, but is drawn by its sprite, not as a wall.
- A transfer between two dungeon maps keeps the view mode without flicker to top-down.
- Menu, Save and Battle scenes return to the dungeon with view and facing unchanged.
- Map loops (MV horizontal/vertical loop): not supported. A looping map with `<FPDungeon>` logs a warning and acts as non-looping.
- A floor resized in the editor after a save: its saved automap no longer matches the map size. It MUST reset to empty for that map only, rather than load misaligned.
- A non-numeric Step Time parameter falls back to 120 ms. Values outside 0–200 are clamped to that range (C9).

## Design notes
- **Chosen: the hidden MV map is the model, the view is only a renderer.** The real `$gamePlayer` moves on the real tilemap, so events, triggers, MV encounters, transfers and saves all work as usual.
  - **Rejected:** a separate dungeon data model. That would mean rebuilding every MV event feature.
- **Chosen: block-cell walls (a wall fills a whole tile)** rather than thin walls on cell edges like Strange Journey. Block cells can be painted directly in the MV editor with regions; thin walls would need a custom editor. The cost is that floors use more tiles, and doors are cells (handled by C8 so it still feels like edge doors).
- **Chosen: layered full-screen slot images** (picked by the user). They are simple to draw and debug, and free of dependencies, at the cost of more art assets per theme.

## Assumptions
- The repo root will be the RPG Maker MV project folder (created with MV 1.6.x). Plugin source lives in `js/plugins/`.
- Target is MV 1.6.2+ on desktop (NW.js). Browser deployment should work but is not tested in v1.
- In the questions, "Automap only" was picked together with all gimmick groups. I read that as: the automap is in core, and all three gimmick groups are in scope (gimmicks spec).
- Back moves backward (as in Persona Q). Strafing is included, though Strange Journey has none, because it is cheap and easy to turn off by unbinding.
- The automap is a corner minimap plus a full-map screen, standing in for the DS/3DS second screen.

## Open questions
- (non-blocking) Final art style and resolution of the themes. v1 ships with placeholder art.

## Test plan
- **Unit (Node, `node --test "test/*.test.js"`)**: AC2–AC7, AC14, AC16 and the pure parts of AC10–AC13 and AC19 (resolver, automap, draw list, face geometry).
- **Integration in Node against MV's real `rpg_objects.js`** (`test/mv-harness.js`): AC1, AC3, AC4, AC8 (frame-count timing and input buffer), AC9, AC15–AC18, AC20.
- **Playtest** with the test floors in `data/` (Map001 Test Maze, Map002 Test B2, Map003 Test Town), following `test/PLAYTEST.md`: AC1, AC4, AC7–AC20 in the real game.
- **Visual check**: `node tools/preview-view.js <mapId> <x> <y> <dir> out.png` renders any spot; references are in `test/reference/` (AC10, AC12, AC19).
