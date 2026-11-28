# First-Person Dungeon: Encounters (random + visible FOEs)
Status: Draft

Depends on: [dungeon-core.md](dungeon-core.md), [dungeon-actors.md](dungeon-actors.md)

Changelog:
- 2026-11-27: FOE requirements E6–E11 (and AC6–AC11) moved to dungeon-actors.md (A13–A17), which also covers NPCs and 3D models. This spec keeps random encounters, the danger meter and E12. (draft)

## Problem
SMT/Persona crawlers use two kinds of enemy pressure. Random encounters come with a danger readout (Strange Journey's demon radar, SMT IV's colored gauge). Visible roaming enemies (FOEs in Persona Q) can be seen, avoided or ambushed. Plain MV random encounters give no feedback and have no visible enemies in a first-person view.

## Goals
- Random encounters that the player can read and plan around.
- Visible enemies that move on the grid in step with the player and can be avoided or engaged.
- Both are set up per floor with normal MV tools (map encounter list, events).

## Non-goals
- Negotiation or demon recruitment (a separate future spec).
- Changes to the battle scene itself.
- FOE pathfinding across maps, or FOEs that open doors (v1: FOEs treat doors as walls).

## Requirements

### Random encounters
- E1. Random encounters MUST use the map's MV encounter list, troop weights, region restrictions and the "Encounter Steps" setting.
- E2. Only successful moves (forward/back/strafe/forced) MUST advance the encounter counter. Turns, bumps and menus MUST NOT.
- E3. A danger meter MUST be shown on dungeon maps with a non-empty encounter list. Its level MUST follow how close the next encounter is: Safe (blue) > 66% of the counter left, Caution (yellow) 33–66%, Danger (red) < 33%.
- E4. The meter MUST be hidden when encounters are disabled (event command or `<FPNoEncounter>` map note, or no troops on the map).
- E5. A map note `<FPEncounterRate: n>` (percent, default 100) MUST scale the encounter rate on that floor.

### FOEs
E6–E11 moved to [dungeon-actors.md](dungeon-actors.md) (A13–A17).

- E12. Random encounters MUST NOT trigger on the same move that starts a FOE battle.

## Acceptance criteria
- AC1 (E1). Given a map with troops 1 (weight 10) and 2 (weight 0), over 50 encounters only troop 1 appears.
- AC2 (E2). Given encounter steps 30, turning 100 times and bumping a wall 100 times triggers no encounter and leaves the counter unchanged.
- AC3 (E3). Given the counter at 80%, 50% and 10% left, the meter shows blue, yellow and red.
- AC4 (E4). With `<FPNoEncounter>`, or after the "Change Encounter: Disable" command, the meter is hidden and no encounters happen in 500 steps.
- AC5 (E5). With `<FPEncounterRate: 50>`, the average steps between encounters over 200 encounters (simulated) is about 2× the base (±15%).
- AC6–AC11: moved to dungeon-actors.md (AC11–AC14).
- AC12 (E12). Given the encounter counter at 1 and a FOE contact on the next step, only the FOE battle starts.

## Interfaces
Map note tags: `<FPNoEncounter>`, `<FPEncounterRate: n>`, `<FPRadar: n>`

Event comment tags:
```
<FOE troop: 12>
<FOE mode: chase>     still | patrol | chase
<FOE sight: 5>
<FOE speed: 2>
<FOE unique>
<FPSprite: foe_knight>
```

Plugin parameters: Danger meter position (default top-left), colors, threshold percentages (66 / 33).

## Edge cases and failure modes
- Two FOEs that want the same cell: they act in event ID order. The second waits.
- A FOE whose route is blocked by the player but not attacking (`still` FOE in a corridor): contact only happens when the player steps into it.
- A FOE with an invalid troop ID: logs an error in test play and the FOE acts as `still` with no battle.
- Battle defeat (game over) follows MV's normal game-over rules unless the event allows defeat (then treat as escape for E10).

## Design notes
- **Chosen: wrap MV's own encounter counter** (E1/E2) instead of a new random system. The meter just reads `$gamePlayer._encounterCount` against the value it was reset to. This keeps all MV map encounter settings working.
- **Chosen: FOEs are normal MV events** driven by a small turn-based AI after each player move. **Rejected:** MV's real-time autonomous movement, which does not sync to grid steps.

## Assumptions
- Danger thresholds 66/33% and the colors follow SMT IV's gauge. Easy to change.
- Line of sight = straight row/column with no wall or closed door between (no diagonals), matching the grid view.

## Open questions
- None blocking.

## Test plan
- **Unit (Node)**: AC2, AC3, AC5 (encounter counter simulation), AC8, AC9 (FOE AI on fake grids), AC12 (turn order).
- **MV playtest with `test/maps/foe_test`**: AC1, AC4, AC6, AC7, AC10, AC11.
