# Backlog

Notes from playtesting and review, to schedule later. Each item gets a spec change before it is built.

- **Tune step time for tapped moves** (2026-11-27 playtest). The default 120 ms per tap may need adjusting. Consider a separate time for single taps vs. held walking. Core spec C9 / Step Time parameter.
- ~~**Test maze: add a locked door and a key**~~ Done 2026-11-27: lever gate (8,5), key door (6,9), shortcut (10,9) in Map001.
- **End goal: designer tooling for testing the 3D view while editing** (2026-11-27 request). MV's editor can't be extended, so: (1) a live preview window beside the editor that redraws the first-person view when a map is saved, with click-to-place and arrow-key walking (builds on `tools/preview-view.js`); (2) playtest-only designer tools: reload the floor in place after saving, jump to any cell/floor, walk-through-walls toggle, debug overlay (coordinates, region IDs, event IDs). Needs its own spec.
- **3D objects in the dungeon** (2026-11-27 request). Place a 3D model like any event (item, statue, chest, anything) with MV's normal collision and triggers. Decided (2026-11-27): bake each model (e.g. .glb/.obj) into images per depth/column/viewing angle with a Node tool, so it plugs into the existing slot/billboard renderer and keeps the DS look. Alternative: real-time 3D (three.js) layer on top of the view; bigger change, re-opens core renderer decisions. Needs its own spec.
- **NPCs in the first-person view** (2026-11-27 request). Visible NPCs, either sprites or 3D models. Sprites: billboards already follow events; add directional frames (front/side/back chosen from the NPC's facing relative to the player) and walk animation. 3D NPCs reuse the 3D-object work above. Overlaps with FOEs in `dungeon-encounters.md`; spec them together.
