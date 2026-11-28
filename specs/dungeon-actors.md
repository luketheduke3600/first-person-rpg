# First-Person Dungeon: Actors (NPCs, FOEs, 3D models)
Status: Draft

Depends on: [dungeon-core.md](dungeon-core.md). Takes over the FOE requirements E6–E11 from [dungeon-encounters.md](dungeon-encounters.md); random encounters stay there.

## Problem
The first-person view can only show flat, single-image billboards (`<FPSprite>`, core C15) in a few cells straight ahead. People and monsters walking around a floor (townsfolk in a dungeon camp, wandering FOEs in Persona Q / Etrian Odyssey) need to face the right way, animate, move smoothly and be seen anywhere in the view. Designers also want to use 3D models for characters and objects, but the view is built from 2D images.

## Goals
- Any MV event can be shown in first person as a character that faces the right way, animates and glides between cells.
- Designers choose per event whether it moves in step with the player (turn-based) or in real time.
- FOEs: visible enemies that patrol or chase in step with the player and start battles on contact.
- A tool turns a 3D model (with textures and animations) into the images the view needs, so 3D characters and objects work like hand-drawn ones.

## Non-goals
- Real-time 3D rendering in the game (decided: models are baked to images).
- Animating the player's own steps or turns (the view still redraws per cell; see BACKLOG).
- 8-direction views (the grid only has 4 directions).
- Pathfinding across maps, and actors that open doors (actors treat doors as walls, as FOEs did in the encounters draft).
- Random encounters, the danger meter (stay in dungeon-encounters.md).

## Concepts
- **Actor**: an event drawn in the first-person view as a character: a dungeon sheet (`<FPActor>`), or its normal MV character graphic as a fallback. `<FPSprite>` billboards (core C15) stay as they are: one image, no facing.
- **Dungeon sheet**: `img/dungeon/actors/<name>.png`, 4 rows (front, left, right, back) of equal-size frames, plus an optional `<name>.json` with the frame count and timing. Not tied to a floor theme.
- **View of an actor**: which row is shown, from how the actor faces relative to the player: *front* (facing the player), *back* (facing away), *left* / *right* (facing screen-left / screen-right).
- **Step mode / real-time mode**: when an actor's own movement (MV's Autonomous Movement: Random, Approach, Custom) happens.

## Requirements

### Drawing actors
- A1. An event whose active page has `<FPActor: name>` MUST be drawn from the dungeon sheet `name`. Without a `<name>.json`, the sheet MUST be read as 1 frame per row. With it, as `frames` frames per row.
- A2. The row MUST follow the actor's view: same facing as the player = back, opposite = front, facing the player's right = right, facing the player's left = left.
- A3. While an actor moves, its frames MUST loop at `frameMs` (JSON, default 150 ms). When it stops, it MUST show frame 0, unless MV's "Stepping" option is on for the page, in which case the frames keep looping. JSON MAY give separate `idle` and `walk` frame lists; then those are used.
- A4. An event with a normal MV character graphic (not a tile) and no `<FPActor>`, `<FPSprite>` or `<FPWallSprite>` MUST be drawn from its MV character sheet (MV's own direction row and walking pattern), scaled up by the "MV Character Scale" setting. `<FPHide>` in the page MUST stop an event from being drawn. Events with a tile graphic, no graphic, "Transparent" on, or erased MUST NOT be drawn.
- A5. Actors and `<FPSprite>` billboards MUST be drawn in any floor cell in the view (depths 1–3, columns −2 to 2), not only the cells listed in core C15. Walls and doors nearer to the player MUST cover them; walls behind them MUST NOT.
- A6. Actors MUST be drawn at their MV real position (`_realX`, `_realY`) relative to the player's cell and facing, so moving actors glide and shrink/grow smoothly between cells, using the same perspective as the walls (C15 as revised: size 1/z, feet on the floor at the cell centre). Actors closer than depth 0.5 or outside the view MUST NOT be drawn.
- A7. Several actors MUST be drawn far to near. Actors in the same cell MUST be drawn in event ID order.

### Movement timing
- A8. Each actor with Autonomous Movement MUST run in step mode or real-time mode: `<FPMove: step>` or `<FPMove: realtime>` in its page, else the "Actor Movement" plugin setting (default `step`). FOEs are always step mode.
- A9. A step-mode actor MUST NOT move on its own while the player stands still, turns, bumps or is in a menu. After each successful player move (core C5, including a door pass) it MUST take one step of its movement type (Random, Approach, or the next command of its Custom route), after the player's move resolves, in event ID order. `<FPMove: step 2>` MUST make it act every 2nd player move. Its glide MUST take the player's step time, so it arrives when the player does.
- A10. A real-time actor MUST move by MV's normal rules (speed, frequency) at all times when the map is running.
- A11. Movement started by event commands (Set Movement Route, including "Wait for Completion") MUST run in real time for all actors, as in MV.
- A12. A step-mode actor whose step is blocked (wall, door, another character) MUST wait that turn, as MV does with "Skip If Cannot Move".

### FOEs (replaces encounters E6–E11)
- A13. An event with `<FOE troop: id>` in its active page MUST be a FOE that starts a battle with that troop on contact. An unknown troop ID MUST log an error in test play and the FOE acts as `still` with no battle.
- A14. FOE behaviour MUST be set by `<FOE mode: still|patrol|chase>` (default `patrol`): `still` never moves; `patrol` follows its Custom route one command per action, looping; `chase` steps toward the player along a shortest walkable path when the player is within `<FOE sight: n>` cells (default 4) in a straight line with nothing blocking, otherwise patrols. Doors count as walls.
- A15. Contact MUST start the battle at once. Player stepped into the FOE from behind it (FOE facing away): preemptive. FOE stepped into the player from behind the player: surprise. Otherwise: normal.
- A16. A defeated FOE MUST disappear and turn on its self switch A. It MUST come back when the floor is entered again, unless it has `<FOE unique>`. After an escape, the FOE MUST not act for 3 player moves. If the troop is allowed to lose and the party loses, it counts as an escape.
- A17. FOEs MUST be shown on the minimap and full map as a marker when within `<FPRadar: n>` cells of the player (map note, default 3) or in line of sight (as A14) in a visited cell.

### 3D models (bake tool)
- A18. A bake tool MUST turn a 3D model (`.glb`, `.gltf` or `.obj` with `.mtl` and textures) into a dungeon sheet and its JSON, from a config file: model path, output name, model height in cells, which animation clips to use for idle and walk, frames per clip, and lighting preset.
- A19. The views MUST be rendered with the game's perspective (camera at eye height looking straight ahead, the model standing at the depth-1 cell centre), so a baked actor at depth 1 matches the floor and walls around it. Front, left, right and back MUST be the model's front, left side, right side and back.
- A20. The tool MUST run in MV's NW.js (and in a desktop browser) with no installs, show a live preview of all four views, and write the files on Save. It MUST also run without a window from the command line for a config file, for rebuilding all baked art at once.
- A21. A model with one frame and no animation (a statue, an item) MUST produce a 1-frame sheet that works as an actor that never moves.

## Acceptance criteria
- AC1 (A1). An event with `<FPActor: knight>` and a 4-row sheet with `knight.json` `{ "frames": 4 }` is drawn using frame 0 of the right row. Without the JSON the whole row width is one frame. A missing sheet logs one warning and nothing is drawn.
- AC2 (A2). Player facing N. Actor facing S: front row. Facing N: back. Facing E: right. Facing W: left. The player turns to face E while the actor still faces S (the player's right): right row.
- AC3 (A3). A moving actor cycles its walk frames every 150 ms (or `frameMs`). Stopped: frame 0. Stopped with Stepping on: keeps cycling.
- AC4 (A4). An event with MV graphic `Actor1` index 0 and no dungeon tags is drawn from `Actor1.png` with MV's row for its direction, at "MV Character Scale". With `<FPHide>`, or a tile graphic, or Transparent, it is not drawn.
- AC5 (A5). An actor 2 cells ahead and 1 to the left in an open room is drawn. The same actor with a wall cell between it and the player (nearer, in its column) is covered by that wall. A `<FPSprite>` chest at depth 3, column 2 in an open room is drawn.
- AC6 (A6). An actor gliding from depth 2 to depth 1 is drawn halfway at scale 1/1.5 with its feet on the floor at z = 1.5. Halfway between columns 0 and 1 at depth 1, it is drawn at x halfway between the two column centres.
- AC7 (A8, A9). A step-mode Random actor: the player turns 10 times and waits 5 seconds: it does not move. The player steps forward once: it takes exactly one step, finishing within the player's step time. `step 2`: it moves on every second player step.
- AC8 (A10). A real-time Random actor moves while the player stands still.
- AC9 (A11). A Set Movement Route with Wait for Completion on a step-mode actor runs to the end without the player moving.
- AC10 (A12). A step-mode actor in a dead end facing a wall, with Custom route "move forward": it stays and the route continues next player step.
- AC11 (A13, A15). A FOE ahead facing the player: stepping into it starts a normal battle with its troop. Facing away: preemptive. A chasing FOE entering the player's cell from behind: surprise.
- AC12 (A14). Patrol FOE: 4 turns do not move it; one step moves it one route command. Chase FOE, sight 4, open corridor, player 4 cells away: it moves toward the player each step. With a wall between: it patrols. It never passes a door.
- AC13 (A16). Defeat a FOE: it vanishes. Leave and come back: it is back. A `unique` FOE stays gone after coming back and after save/load. Escape: it does not act for 3 player steps.
- AC14 (A17). A FOE 3 cells away (any direction) shows on the minimap; 5 cells away out of sight it does not; 5 cells away in a straight visited corridor it does.
- AC15 (A18, A19, A21). Baking the sample model `tools/bake/samples/pillar_walker.glb` with its config writes `img/dungeon/actors/pillar_walker.png` (4 rows) and `.json` with the configured frame count. Placed at depth 1 in the Test Maze, its feet touch the floor at the cell centre and it is as tall as configured (±2 px against the wall at that depth). A static model gives a 1-frame sheet.
- AC16 (A20). The bake page opens in NW.js with no install, previews the four views, and Save writes the files. The command-line run rebuilds the same files from the config (byte-identical on the same machine).

## Interfaces
Event comment tags (active page):
```
<FPActor: knight>          dungeon sheet img/dungeon/actors/knight.png (+ knight.json)
<FPHide>                   never draw this event in first person
<FPMove: step>             own movement in step with the player (default: plugin setting)
<FPMove: step 2>           ...every 2nd player move
<FPMove: realtime>         MV's normal timing
<FOE troop: 12>
<FOE mode: chase>          still | patrol | chase
<FOE sight: 5>
<FOE unique>
```
Map note: `<FPRadar: 3>`

Sheet JSON (written by the bake tool; optional for hand-drawn sheets):
```
{ "frames": 4, "frameMs": 150, "idle": [0], "walk": [0, 1, 2, 3] }
```
Sheet layout: rows top to bottom = front, left, right, back; drawn at full size at depth 1 (one cell is 408 px wide there), feet at the bottom edge, centred.

Plugin parameters (Core): Actor Movement (`step` | `realtime`, default `step`), MV Character Scale (default 6).

Bake config (`tools/bake/models/<name>.json`):
```
{ "model": "samples/pillar_walker.glb", "name": "pillar_walker", "heightCells": 0.8,
  "idle": { "clip": "Idle", "frames": 1 }, "walk": { "clip": "Walk", "frames": 4 },
  "light": "dungeon" }
```
Run: `"<MV>\nwjs-win\Game.exe" tools/bake` (page), or with `--config tools/bake/models/<name>.json --out img/dungeon/actors` (no window).

## Edge cases and failure modes
- `<FPActor>` or `<FOE>` on a wall or door cell: error in test play, the event is not drawn as an actor.
- An actor stepping into the player's cell: blocked as in MV (only FOEs start a battle).
- Two step-mode actors wanting the same cell: event ID order; the second waits (A12).
- An actor in the player's own cell (Below/Above characters priority, e.g. a floor plate with a graphic): not drawn (depth < 0.5).
- A JSON frame list naming a frame that is not in the sheet: warning, frame 0 used.
- Changing an event's graphic or page mid-move: the new sheet is used from the next frame.
- The bake tool given a model with no clip of the configured name: error naming the clips it has.
- Player transfer while actors glide: step-mode actors finish instantly on the new map load (MV reloads events anyway).

## Design notes
- **Chosen: bake 3D models to sheets** (decided earlier) with three.js in a page that NW.js can run. It reads glTF textures and animations and needs no install. **Rejected:** a Blender script (needs Blender), a plain Node rasterizer (no textures or animation in practice).
- **Chosen: draw actors from MV's real position** (A6). Gliding comes for free from MV's own movement, for both step and real-time actors. **Rejected:** a separate animation system for the view.
- **Chosen: occlusion by drawing order** (A5): actors go into the existing far-to-near draw list, so nearer walls cover them without extra visibility rules.
- **Chosen: step mode as the default**, matching SMT/EO; real time is a per-event or per-game choice.

## Assumptions
- 4 views are enough; a model's "front" is its +Z axis in glTF (the glTF convention); configs MAY rotate it (`"yaw": 90`).
- MV Character Scale 6 makes a 48 px MV character about 288 px tall at depth 1 (a person a bit taller than half a wall).
- Sample model for tests and playtest is generated by a script in the repo (simple shapes with an Idle and Walk clip), so no outside assets are needed.
- Line of sight for FOEs and the radar: straight row/column, no walls or doors between (as in the encounters draft).

## Open questions
- None blocking.

## Test plan
- **Unit (Node)**: AC2 (view row selection), AC6 (continuous anchor and scale), AC5 (draw-list order with actors at any cell), AC3 (frame selection over time), AC12 (FOE AI on fake grids), A18/A19 pure parts (config parsing, camera and sheet layout math), AC14 (radar).
- **Integration in Node against MV's real `rpg_objects.js`**: AC1, AC4, AC7–AC11, AC13.
- **Bake tool**: AC15/AC16 by running the tool on the sample model (command line), checking sheet size and JSON; the page by hand.
- **Playtest in the Test Maze and B2** (new NPC, FOE and baked actor added there), following `test/PLAYTEST.md`.
