# Playtest checklist: core dungeon and locks (specs/dungeon-core.md, specs/dungeon-locks.md)

Automated tests cover most of the core: run `node --test "test/*.test.js"`.
This checklist covers what only the real game can show: the view, the HUD, sound,
gamepad, and saving to disk. Run it after changes to rendering, input or save code.

**Start:** open `Game.rpgproject` in RPG Maker MV and press Playtest, or run
`"<MV install>\nwjs-win-test\Game.exe" "<this folder>" test`. Choose **New Game**.
Press F8 for the developer console; `[FPDungeon]` warnings appear there.

**Test floors**

| Map | Name | What it's for |
|---|---|---|
| 1 | Test Maze | Start (1,1). Chest at (3,3) (face it, press Enter). Stairs down on the east wall at (16,11): stand at (15,11) facing E, press Enter, answer Yes. Exit on the west wall at (0,11), used from (1,11) facing W. Locked doors: see Locks below |
| 2 | Test B2 | Second floor, `<FPTheme: cave>`. Stairs up on the west wall at (0,1): from (1,1) facing W, press Enter |
| 3 | Test Town | Normal top-down map. The door at the bottom (6,8) leads back: face it, press Enter |

## Checks

| AC | Check | Automated | In game |
|---|---|---|---|
| AC1 | Only `<FPDungeon>` maps are first person | `ac1_*` | Use the Exit at (1,11): the town is top-down. Use the door at (6,8): back in first person |
| AC2 | Regions become walls/doors/floor | `ac2_*` | |
| AC3 | Position and facing are MV's own | `ac3_*` | |
| AC4 | Walls block, bump sound plays once | `ac4_*` | Hold Up against a wall: one bump sound |
| AC5 | Turns change facing only | `ac5_*`, `c6_*` | |
| AC6 | Strafe keeps facing | `ac6_*` | Q / W |
| AC7 | Doors: forward/back pass through, strafe bumps | `ac7_*` | Face the door at (8,5) and step through. Strafe into it from beside: bump |
| AC8 | Each move ≤ 200 ms, one press buffered | `ac8_*` | Moves feel instant; two quick taps = two steps |
| AC9 | Key bindings are settings; gamepad works | `ac9_*` | Plug in a gamepad: D-pad moves/turns, L1/R1 strafe |
| AC10 | View matches reference images | `ac10_*`, `c12_*`, `c13_*` | Stand at the positions below and compare with `test/reference/` |
| AC11 | Theme per floor | `ac11_*` | Stairs down at (15,11): B2 has brown cave walls |
| AC12 | Billboards stand in their cell, scale like walls, walls hide them | `ac12_*`, `c15_*` | From (1,8) facing S: the Key Chest fills the cell right in front of you. Chest at (3,3) from (3,5) facing N: half that size |
| AC13 | Compass | `ac13_*` | Turn a full circle: the compass follows |
| AC14 | Minimap reveals as you explore | `ac14_*`, `c17_*`, `c18_*` | New game: only the start area is on the minimap |
| AC15 | Full map, game paused | `c19_*` | Shift: "Test Maze" title, correct X/Y/facing. Shift/Esc closes |
| AC16 | Automap saved and loaded | `ac16_*`, `c20_*` | Explore, save, explore more, load: map is back to the save. Go down to B2 and back up: Maze map kept |
| AC17 | OK and touch events | `ac17_*`, `c21_*` | Face the chest, Enter: "Found a Potion!", chest opens, Potion in the menu |
| AC18 | Transfer facing | `ac18_*` | Note your facing at the Exit; in town you face the same way. Stairs down: arrive in B2 facing E |
| AC19 | Wall objects drawn on their side of the wall only | `ac19_*`, `c23_*` | From (13,11) facing E: stairs on the far wall. From (15,10) facing S: stairs slanted on the left wall. Lever B (wall 6,4) shows only from (7,4) facing W, not from (5,4) or (6,5) |
| AC20 | OK starts a wall object from its side; walking or strafing into it bumps | `ac20_*` | At (15,11) facing E: Up bumps, Enter shows the prompt. From (15,11) facing N, strafe right into it: bump. Enter at the wall (6,4) from (5,4): nothing happens |
| Edge | Missing images skipped | `ac10_missing_*` | Rename one file in `img/dungeon/default/`: that piece is missing, one F8 warning, no crash. Rename it back |

## Locks (specs/dungeon-locks.md)

Test Maze setup: the left and right halves join only through locked doors.

| Thing | Where | Setup |
|---|---|---|
| Gate | door (8,5) | `needs: lever_a lever_b`, message "Two levers hold this door shut." |
| Lever A | wall (0,7), use from (1,7) facing W | `<FPTrigger: lever_a>` |
| Lever B | wall (6,4), use from (7,4) facing W | `<FPTrigger: lever_b>` |
| Key Chest | (1,9) | gives Rusty Key (item 5) |
| Key Door | door (6,9) | `key: 5 consume` |
| Shortcut | door (10,9) | `shortcut: W` (opens walking west, from the right half) |

| AC | Check | Automated | In game |
|---|---|---|---|
| AC1 | A lock blocks its door | `ac1_*`, `l1_*` | Walk into the Gate from (7,5): blocked, bump sound |
| AC2 | needs: all signals | `ac2_*` | Pull one lever: the Gate is still shut |
| AC3 | Keys are used with Enter, after a Yes/No | `ac3_*`, `l5_*`, `l15_*` | Key Door from (5,9) facing E. Without the key, Enter: "It's locked." Get the key at (1,9). Walk into the door: bump, "It's locked.", key kept. Press Enter: "Use the Rusty Key?" No: nothing changes. Enter again, Yes: unlock sound, "Used Rusty Key.", you stay put, the key is gone from Items. Step forward: you pass |
| AC4 | Key not used while needs unmet | `ac4_*` | (automated only) |
| AC5 | Blocked = no step; unlock = one move | `ac5_*` | Unlocking moves you straight through |
| AC6 | Custom message | `ac6_*` | Gate: "Two levers hold this door shut." |
| AC7 | Shortcut one way | `ac7_*` | From (9,9) facing E: "It won't open from this side." From (11,9) facing W: opens; then it works both ways |
| AC8 | Shortcut + other tag = error | `ac8_*` | (automated only) |
| AC9 | Unlocks saved | `ac9_*` | Open the Key Door, save, load: still open |
| AC10 | Lock decal and map icon | `ac10_*` | The Gate shows a padlock (`map1_6-5_E_gate_locked.png`); the minimap shows it red with a padlock; both normal after unlocking |
| AC11 | Levers fire signals | `ac11_*` | Enter at a lever: "You pulled the lever.", the lever flips down |
| AC12 | Plugin command / script | `ac12_*` | (automated; no boss yet) |
| AC13 | Firing twice does nothing | `ac13_*` | Use a pulled lever again: only "The lever is already pulled." |
| AC14 | Last lever opens the Gate at once | `ac14_*` | After the second lever's text: unlock sound + "Somewhere, a lock clicked open."; the Gate's padlock is gone |

**View reference positions** (Map, x, y, facing → image in `test/reference/`):

| Position | Image |
|---|---|
| 1, (1,1), S | `map1_1-1_S.png` |
| 1, (7,5), E | `map1_7-5_E_door.png` (Gate, locked) |
| 1, (1,7), E | `map1_1-7_E.png` |
| 1, (3,5), N | `map1_3-5_N_chest.png` |
| 1, (13,11), E | `map1_13-11_E_wall_stairs.png` |
| 1, (15,10), S | `map1_15-10_S_wall_stairs_side.png` |
| 2, (3,1), W | `map2_3-1_W_cave_wall_stairs.png` |
| 1, (6,5), E | `map1_6-5_E_gate_locked.png` (Gate two cells away) |
| 1, (7,4), W | `map1_7-4_W_lever.png` (Lever B) |

To render any other spot: `node tools/preview-view.js <mapId> <x> <y> <N|E|S|W> out.png`.
