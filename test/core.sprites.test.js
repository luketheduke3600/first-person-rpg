'use strict';
// Spec: specs/dungeon-core.md (C15 event billboards, C16 compass)
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/plugins/FPDungeon_Logic.js');
const { regionsFromAscii } = require('./helpers.js');

const CONFIG = { wallRegion: 1, doorRegion: 2 };
const { N, E, S, W } = L.DIR;
const gridOf = (rows) => L.createGrid(regionsFromAscii(rows), CONFIG);
// spritesAt from a { "x,y": ["name"] } table.
const spritesFrom = (table) => (x, y) => table[`${x},${y}`] || [];
const sprites = (list) => list.filter((e) => typeof e === 'object');

test('c15_comment_tags_are_read_from_event_comment_lines', () => {
  const lines = ['Chest on the left', '<FPSprite: chest>', '<FPMapIcon: 210>'];
  assert.equal(L.readTag(lines, 'FPSprite'), 'chest');
  assert.equal(L.readTag(lines, 'FPMapIcon'), '210');
  assert.equal(L.readTag(lines, 'FPTheme'), null);
  assert.equal(L.readTag([], 'FPSprite'), null);
  assert.equal(L.readTag(['<fpsprite:  stairs_down >'], 'FPSprite'), 'stairs_down', 'case-insensitive, trims');
});

// Open 3-wide room so every billboard position is visible.
//   x: 01234
//   0: #####
//   1: #...#   depth 3
//   2: #...#   depth 2
//   3: #...#   depth 1
//   4: #...#   depth 0 (player at 2,4 facing N)
//   5: #####
const ROOM = gridOf(['#####', '#...#', '#...#', '#...#', '#...#', '#####']);

test('ac12_billboard_in_center_column_at_depth_2', () => {
  const list = L.viewDrawList(ROOM, 2, 4, N, spritesFrom({ '2,2': ['chest'] }));
  assert.deepEqual(sprites(list), [{ sprite: 'chest', depth: 2, col: 0 }]);
});

test('c15_billboards_only_at_center_depth_1_to_3_and_side_columns_at_depth_1', () => {
  const table = {
    '2,4': ['own_cell'], '2,3': ['d1c0'], '2,2': ['d2c0'], '2,1': ['d3c0'],
    '1,3': ['d1L'], '3,3': ['d1R'], '1,2': ['d2L'], '3,1': ['d3R'],
  };
  const got = sprites(L.viewDrawList(ROOM, 2, 4, N, spritesFrom(table))).map((s) => s.sprite).sort();
  assert.deepEqual(got, ['d1L', 'd1R', 'd1c0', 'd2c0', 'd3c0']);
});

test('ac12_wall_between_player_and_event_hides_it', () => {
  // Wall at depth 1 in the center; chest at depth 2 behind it.
  const g = gridOf(['#####', '#...#', '#...#', '#.#.#', '#...#', '#####']);
  const list = L.viewDrawList(g, 2, 4, N, spritesFrom({ '2,2': ['chest'] }));
  assert.deepEqual(sprites(list), []);
});

test('c15_side_billboard_hidden_by_wall_beside_player', () => {
  // Wall directly to the player's left; a chest diagonally ahead-left is hidden.
  const g = gridOf(['#####', '#...#', '#...#', '#...#', '##..#', '#####']);
  const hidden = L.viewDrawList(g, 2, 4, N, spritesFrom({ '1,3': ['chest'] }));
  assert.deepEqual(sprites(hidden), []);
  const shown = L.viewDrawList(ROOM, 2, 4, N, spritesFrom({ '1,3': ['chest'] }));
  assert.deepEqual(sprites(shown), [{ sprite: 'chest', depth: 1, col: -1 }]);
});

test('c15_billboards_follow_facing', () => {
  // Facing E from (1,2): the chest at (3,2) is 2 ahead.
  const g = gridOf(['#####', '#...#', '#...#', '#...#', '#####']);
  const list = L.viewDrawList(g, 1, 2, E, spritesFrom({ '3,2': ['chest'] }));
  assert.deepEqual(sprites(list), [{ sprite: 'chest', depth: 2, col: 0 }]);
});

test('c13_billboard_painter_order_after_its_depth_sides_before_nearer_faces', () => {
  const g = gridOf(['#####', '##.##', '##.##', '##.##', '#####']);
  const list = L.viewDrawList(g, 2, 3, N, spritesFrom({ '2,1': ['chest'] }));
  const i = list.findIndex((e) => typeof e === 'object');
  assert.ok(i > list.indexOf('side_d2_x-1'), 'after its own depth side walls');
  assert.ok(i < list.indexOf('side_d1_x-1'), 'before nearer walls');
});

test('c15_several_sprites_in_one_cell_all_drawn', () => {
  const list = L.viewDrawList(ROOM, 2, 4, N, spritesFrom({ '2,3': ['a', 'b'] }));
  assert.deepEqual(sprites(list).map((s) => s.sprite), ['a', 'b']);
});

test('c15_billboard_scale_and_anchor', () => {
  // Same perspective as the walls: full size at depth 1, 1/2 at 2, 1/3 at 3.
  assert.equal(L.billboardScale(1), 1);
  assert.equal(L.billboardScale(2), 1 / 2);
  assert.equal(L.billboardScale(3), 1 / 3);
  // Anchored bottom-centre on the floor at the cell CENTRE (816x624 view).
  // The cell at depth d spans z = d-0.5 .. d+0.5, so its centre is z = d:
  // floor y = 312 + 156 / d, column x = 408 + col * 408 / d.
  assert.deepEqual(L.billboardAnchor(1, 0, 816, 624), { x: 408, y: 468 });
  assert.deepEqual(L.billboardAnchor(2, 0, 816, 624), { x: 408, y: 390 });
  assert.deepEqual(L.billboardAnchor(1, -1, 816, 624), { x: 0, y: 468 });
  assert.deepEqual(L.billboardAnchor(1, 1, 816, 624), { x: 816, y: 468 });
});

test('c15_billboard_stands_in_front_of_its_cells_far_wall', () => {
  // The depth-1 front wall's bottom edge (z = 1.5) must be above the depth-1
  // billboard's feet: the sprite stands inside the cell, not at its far edge.
  const wall = L.frontFaceRect(1, 0, 816, 624);
  assert.ok(L.billboardAnchor(1, 0, 816, 624).y > wall.y + wall.h);
});

test('ac13_compass_labels_for_each_facing', () => {
  assert.deepEqual(L.compassLabels(N), { left: 'W', center: 'N', right: 'E' });
  assert.deepEqual(L.compassLabels(E), { left: 'N', center: 'E', right: 'S' });
  assert.deepEqual(L.compassLabels(S), { left: 'E', center: 'S', right: 'W' });
  assert.deepEqual(L.compassLabels(W), { left: 'S', center: 'W', right: 'N' });
});

// C23: wall objects -- drawn on the faces of a WALL cell, right after that face.
const walls = (list) => list.filter((e) => typeof e === 'object' && e.wall);

test('ac19_wall_object_on_front_face_ahead', () => {
  // Corridor north; wall at depth 2 straight ahead (2,1) holds stairs.
  const g = gridOf(['#####', '##.##', '##.##', '#####']);
  // Player (2,2) facing N? depth 1 = (2,1) open, depth 2 = (2,0) wall.
  const list = L.viewDrawList(g, 2, 2, N, null, spritesFrom({ '2,0': ['stairs_down'] }));
  assert.deepEqual(walls(list), [{ wall: 'stairs_down', face: 'front', depth: 2, col: 0 }]);
  const i = list.findIndex((e) => e.wall);
  assert.equal(list[i - 1], 'front_d2_x0', 'drawn right after its wall face');
});

test('ac19_wall_object_on_side_face_beside_player', () => {
  // Wall to the left of the player (1,2) holds stairs.
  const g = gridOf(['#####', '##.##', '##.##', '#####']);
  const list = L.viewDrawList(g, 2, 2, N, null, spritesFrom({ '1,2': ['stairs_down'] }));
  assert.deepEqual(walls(list), [{ wall: 'stairs_down', face: 'side', depth: 0, col: -1 }]);
  assert.equal(list[list.findIndex((e) => e.wall) - 1], 'side_d0_x-1');
});

test('c23_wall_sprite_tag_with_optional_face', () => {
  assert.deepEqual(L.parseWallSpriteTag('lever_up W'), { name: 'lever_up', face: W });
  assert.deepEqual(L.parseWallSpriteTag('lever_up e'), { name: 'lever_up', face: E });
  assert.deepEqual(L.parseWallSpriteTag('stairs_down'), { name: 'stairs_down', face: 0 });
  const bad = L.parseWallSpriteTag('lever_up Q');
  assert.equal(bad.name, 'lever_up');
  assert.equal(bad.face, 0);
  assert.match(bad.error, /Q/);
});

test('ac19_wall_object_with_face_only_on_that_face_front', () => {
  // Wall (2,1) with floor on both sides: (1,1) west of it, (3,1) east of it.
  const g = gridOf(['#####', '#.#.#', '#####']);
  const lever = (face) => (x, y) => (x === 2 && y === 1 ? [{ name: 'lever_up', face }] : []);
  // From the west, facing E, you see the wall's W face.
  assert.equal(walls(L.viewDrawList(g, 1, 1, E, null, lever(W))).length, 1);
  assert.equal(walls(L.viewDrawList(g, 1, 1, E, null, lever(E))).length, 0);
  // From the east, facing W, you see its E face.
  assert.equal(walls(L.viewDrawList(g, 3, 1, W, null, lever(E))).length, 1);
  assert.equal(walls(L.viewDrawList(g, 3, 1, W, null, lever(W))).length, 0);
  // No face: drawn from both sides.
  assert.equal(walls(L.viewDrawList(g, 1, 1, E, null, lever(0))).length, 1);
  assert.equal(walls(L.viewDrawList(g, 3, 1, W, null, lever(0))).length, 1);
});

test('ac19_wall_object_with_face_only_on_that_face_side', () => {
  // Player (1,1) facing N in a corridor; walls (0,1) on the left, (2,1) on the right.
  const g = gridOf(['#.#', '#.#', '#.#']);
  const at = (wx, face) => (x, y) => (x === wx && y === 1 ? [{ name: 'lever_up', face }] : []);
  // The left wall shows its E face, the right wall its W face.
  assert.deepEqual(walls(L.viewDrawList(g, 1, 1, N, null, at(0, E))), [{ wall: 'lever_up', face: 'side', depth: 0, col: -1 }]);
  assert.deepEqual(walls(L.viewDrawList(g, 1, 1, N, null, at(0, W))), []);
  assert.deepEqual(walls(L.viewDrawList(g, 1, 1, N, null, at(2, W))), [{ wall: 'lever_up', face: 'side', depth: 0, col: 1 }]);
  assert.deepEqual(walls(L.viewDrawList(g, 1, 1, N, null, at(2, E))), []);
});

test('c23_wall_objects_only_on_wall_cells', () => {
  const g = gridOf(['#####', '##D##', '##.##', '#####']);
  // Door straight ahead and floor beside: neither gets a wall object.
  const list = L.viewDrawList(g, 2, 2, N, null, spritesFrom({ '2,1': ['x'], '2,2': ['y'] }));
  assert.deepEqual(walls(list), []);
});

test('c23_front_face_rect_matches_slot_art', () => {
  assert.deepEqual(L.frontFaceRect(1, 0, 816, 624), { x: 272, y: 208, w: 272, h: 208 });
  const r = L.frontFaceRect(2, -1, 816, 624); // z = 2.5
  assert.equal(Math.round(r.w), Math.round(408 / 2.5));
  assert.ok(r.x + r.w <= 408 - 408 * 0.5 / 2.5 + 1e-9, 'left of the center column');
});

test('c23_side_face_perspective', () => {
  assert.deepEqual(L.sideFaceSpan(0, -1, 816, 624), { x0: 0, x1: 272 });
  const left = L.sideFaceAt(0, -1, 816, 624, 136);
  assert.equal(left.u, 0.25, 'left wall: image left edge is the near end');
  assert.equal(left.top, 104);
  assert.equal(left.bottom, 520);
  const right = L.sideFaceAt(0, 1, 816, 624, 680);
  assert.equal(right.u, 0.75, 'right wall: image left edge is the far end');
  assert.ok(L.sideFaceAt(0, -1, 816, 624, 260).bottom - L.sideFaceAt(0, -1, 816, 624, 260).top <
    left.bottom - left.top, 'farther columns are shorter');
});
