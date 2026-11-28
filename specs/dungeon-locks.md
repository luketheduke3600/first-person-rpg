# First-Person Dungeon: Locks and Unlock Triggers
Status: Implemented

Depends on: [dungeon-core.md](dungeon-core.md). Replaces G2 in [dungeon-gimmicks.md](dungeon-gimmicks.md).

Changelog:
- 2026-11-27: Test plan uses the Test Maze in `data/` instead of `test/maps/lock_test` (same change as the core spec). (approved)
- 2026-11-27: Edge cases clarified during implementation (approved): firing an `sN` name is an error; several locks on one door must all open; the blocked message shows on a fresh press only, not while holding; the remote-unlock notice waits until the running event ends; the automap lock icon is a red door cell with a padlock mark.
- 2026-11-27: After playtest, keys are no longer used by walking into the door. L5 revised and L15 added: walking into a key door bumps; pressing OK facing it asks "Use the <key>?" (Yes/No) and the player stays put. Assumption "automatic on contact" removed. (approved)
- 2026-11-27: Playtest passed (levers, remote unlock, key with Yes/No, shortcut, padlock decal and map icon). Status set to Implemented. (approved)

## Problem
Doors that open only after you find a key, pull levers, step on plates, beat a boss or reach the far side are the core of SMT/Persona-style floor progression. Designers need to wire these up from MV events and notes, including "pull all three levers" puzzles and doors that open from other floors, without writing a script per door.

## Goals
- Any door can be locked behind keys, named triggers, MV switches, or a shortcut direction, set up with event comment tags.
- Triggers and locks connect by name, many-to-many, across floors.
- Unlocked doors stay unlocked and survive save/load.

## Non-goals
- Relocking, toggle levers or "hold the plate" doors (unlocks are permanent).
- Lock picking, combination codes or password prompts (a designer can still build these with events, then fire a signal).
- Locks on things other than door cells (chests, NPCs).
- Automatic FOE-defeat signals. These come with the encounters spec. Until then, bosses use the plugin command after Battle Processing.

## Concepts
- **Signal**: a named, permanent, global flag, e.g. `lever_a`. Once fired it stays on. The name `s12` means "game switch 12 is ON", so ordinary MV switches work as conditions.
- **Lock**: an event on a door cell with one or more `<FPLock ...>` tags. A lock opens when all of its conditions are met.

## Requirements

### Locks
- L1. An event on a door cell (core C3) with an `<FPLock ...>` comment in its active page MUST make that door locked until it is unlocked. An `<FPLock>` event on a non-door cell MUST log an error in test play and be ignored.
- L2. `<FPLock needs: a b c>` MUST require every listed signal to be on (all-of). `sN` names MUST read game switch N.
- L3. `<FPLock key: itemId>` MUST require the party to hold that item. By default the key MUST be kept. `<FPLock key: itemId consume>` MUST remove one of that item when the door unlocks.
- L4. Several `<FPLock>` tags on one event MUST combine as all-of (e.g. needs + key).
- L5. When the player tries to move into a locked door whose lock has no key part, and all conditions are now met, the door MUST unlock and the move MUST continue through it (core C8) in the same action, with the unlock SE. A lock with a key part MUST NOT unlock by moving: the move is blocked as in L6, even when the key is held.
- L6. When conditions are not met, the move MUST be blocked like a wall (no step counted, core C5). The lock's message MUST show: `<FPLock message: text>` if set, else "It's locked." (configurable).
- L7. `<FPLock shortcut: N|E|S|W>` MUST make the door unlock when the player moves into it heading in that direction, then pass through. From any other direction it MUST block with "It won't open from this side." (configurable). A shortcut tag combined with any other `<FPLock>` tag MUST log an error and act as shortcut only.
- L8. Unlocking MUST be permanent and saved per door (map ID + event ID). An unlocked door MUST act as a normal door even if a consumed key is gone or a switch in `needs` is later turned OFF.
- L9. Locked doors MUST be drawn with a lock decal in the view and a distinct lock icon on the automap once seen. Unlocked doors MUST look like normal doors.

### Triggers
- L10. An event with `<FPTrigger: name>` in its active page MUST fire signal `name` when that page starts running, for any MV trigger type. Several names MAY be listed, separated by spaces. This covers levers (Action Button), plates (Player Touch) and any scripted event.
- L11. The plugin command `FPD signal name` MUST fire a signal from any event, e.g. after Battle Processing for a boss. The script call `FPD.signal('name')` MUST do the same, and `FPD.hasSignal('name')` MUST return true/false for conditional branches.
- L12. Firing a signal that is already on MUST have no effect (no SE, no message).
- L13. If a signal completes the `needs` of a locked door on the current map (with no key or shortcut part still missing), that door MUST unlock at once. The unlock SE and the message "Somewhere, a lock clicked open." MUST play (message configurable, can be turned off). Doors on other maps MUST unlock silently, the next time their map loads.
- L14. Signals MUST be saved. Old saves MUST load with no signals and no unlocked doors.

### Using keys
- L15. Pressing OK while facing a locked door MUST check its lock:
  - Key part, key held and every other condition met: MUST ask "Use the <item name>?" (configurable) with Yes/No. Yes MUST unlock the door (removing one key if `consume`), play the unlock SE and show "Used <item name>." (configurable). No (or cancel) MUST change nothing. The player MUST stay on their cell either way.
  - Otherwise, if it would not open: MUST show the blocked message from L6/L7.
  - While the door is locked, this check replaces starting other events on the door cell; once unlocked, OK on the door works as in core C21.

## Acceptance criteria
- AC1 (L1). A lock event on a door cell blocks the door. The same event on a floor cell logs one error and does not block.
- AC2 (L2, L4). Door `needs: lever_a lever_b`: with only lever_a it is blocked; with both it opens. Door `needs: s12`: blocked while switch 12 is OFF, opens when it's ON.
- AC3 (L3, L5, L15). Door `key: 15`, party has item 15: moving in is blocked with "It's locked." and nothing is used. Pressing OK facing it asks "Use the Rusty Key?"; Yes unlocks it, shows "Used Rusty Key.", item count unchanged, player still on the same cell; the next forward move passes through. With `key: 15 consume`: Yes drops the count by 1. No: still locked, count unchanged. Without the item: OK shows "It's locked." and no question.
- AC4 (L4, L15). Door `needs: lever_a` + `key: 15 consume`, holding the key but lever_a off: OK shows "It's locked." with no question, and the key is NOT consumed.
- AC5 (L5, L6). A blocked attempt does not change position or the encounter counter. A successful unlock moves through in one action.
- AC6 (L6). `message: Three seals bar the way.` shows that text when blocked.
- AC7 (L7). Shortcut N door: moving north through it unlocks it. Afterwards, moving south through it works. Before it was unlocked, moving south blocked with "It won't open from this side."
- AC8 (L7). A shortcut tag plus `key: 3` logs one error and behaves as shortcut only.
- AC9 (L8, L14). Unlock a door, save, reload: it is still open. Unlock via `needs: s12`, then turn switch 12 OFF: the door stays open. Load a save made before this plugin: no errors.
- AC10 (L9). A locked door shows the lock decal and lock automap icon. After unlocking, both are the normal door.
- AC11 (L10). A lever event (Action Button) with `<FPTrigger: lever_a>`: pressing OK fires lever_a. A plate event (Player Touch) with `<FPTrigger: plate_1 plate_all>` fires both names.
- AC12 (L11). After a boss battle, `FPD signal boss_b3` fires and `FPD.hasSignal('boss_b3')` is true.
- AC13 (L12). Firing lever_a twice: the second time plays no SE and shows no message.
- AC14 (L13). Pulling the last needed lever on the same floor unlocks the door at once, with SE + message. A lever on B1 that opens a door on B2: no message on B1, and the door is open when B2 loads.

## Interfaces
Event comment tags (in the active page; lines combine):
```
<FPLock needs: lever_a lever_b s12>
<FPLock key: 15>            kept (default)
<FPLock key: 15 consume>    used up
<FPLock shortcut: S>
<FPLock message: Three seals bar the way.>

<FPTrigger: lever_a>
<FPTrigger: plate_1 plate_all>
```
Plugin command: `FPD signal <name>`. Script: `FPD.signal(name)`, `FPD.hasSignal(name)`.

Plugin parameters (Core): Locked Message, One-Side Message, Remote Unlock Message (empty = off), Use Key Prompt (`Use the %1?`), Yes Text, No Text, Used Key Message (`Used %1.`), Unlock SE.

Theme images added: `lock_front_d{1..2}.png`, `lock_side_d{0..1}_L/_R.png` (decals drawn over door slots).

Save data:
```
$gameSystem._fpdSignals  = { lever_a: true, ... }
$gameSystem._fpdUnlocked = { "5:12": true, ... }   // mapId:eventId
```

Pure logic in `FPDungeon_Logic.js`: tag parsing and `evaluateLock(lock, context) -> { open, unlockNow, consumeItem, message, error }`, unit tested.

## Edge cases and failure modes
- Unknown item ID in `key:`: logs an error and the door stays locked.
- An empty or unknown tag (`<FPLock>`, `<FPLock foo: x>`): logs an error and the lock is ignored.
- Signal names are case-sensitive and may use letters, digits and `_`. Other characters log an error.
- Lock event pages: if the event's page changes (e.g. a self switch) so the active page has no `<FPLock>`, the door is unlocked for as long as that page is active. This lets designers drive locks with normal event pages too.
- A door unlocked by L13 while the player stands next to it: the view redraws immediately.
- Firing a name of the form `sN` (from a tag, the plugin command or `FPD.signal`) logs an error and does nothing: switches are turned on with Control Switches.
- Several lock events on one door cell: the door opens only when every one of them would open.
- Holding forward against a locked door shows its message once (on the fresh press), like the bump SE (core C5).
- The L13 SE and message wait until the event that fired the signal has finished and no message is open, so they do not mix into that event's text.
- On the automap, a seen locked door is drawn red with a small padlock mark.
- An action-button event on the lock itself (e.g. "examine door") runs on OK only once the door is unlocked (L15).

## Design notes
- **Chosen: named global signals plus switch aliases (`sN`)** over raw MV switches. Names keep puzzles readable (`lever_a`), need no switch-list bookkeeping, and work across floors. `sN` keeps existing switch logic usable.
- **Chosen: the trigger fires when its event page starts**, so the designer controls feedback (lever sprite, text) with normal MV commands.
- **Rejected: toggling/relocking**, out of scope per your choice. It would need a state model per lock.

## Assumptions
- "Both" for keys means the designer chooses per door. Kept is the default, `consume` is opt-in.
- Remote unlocks on the same floor are announced; ones on other floors are silent.

## Open questions
- None blocking.

## Test plan
- **Unit (Node)**: AC2–AC4, AC7, AC8 (evaluateLock and tag parsing), AC13 (signal store), AC9 (save round trip and old-save default).
- **Integration in Node against MV's real `rpg_objects.js`** (`test/locks.mv.test.js`): AC1, AC3–AC14.
- **Playtest in the Test Maze (Map001)**, following `test/PLAYTEST.md`: AC1–AC3, AC5–AC7, AC9–AC11, AC13, AC14. Lock decal reference: `test/reference/map1_6-5_E_gate_locked.png`.
