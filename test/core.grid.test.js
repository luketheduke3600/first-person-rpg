'use strict';
// Spec: specs/dungeon-core.md (C1-C4)
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/plugins/FPDungeon_Logic.js');
const { regionsFromAscii } = require('./helpers.js');

const CONFIG = { wallRegion: 1, doorRegion: 2 };

test('ac1_only_maps_with_FPDungeon_note_are_dungeons', () => {
  assert.equal(L.isDungeonNote('<FPDungeon>'), true);
  assert.equal(L.isDungeonNote('some text\n<FPDungeon>\n<FPTheme: cave>'), true);
  assert.equal(L.isDungeonNote(''), false);
  assert.equal(L.isDungeonNote('<FPTheme: cave>'), false);
  assert.equal(L.isDungeonNote(undefined), false);
});

test('ac2_region_layer_maps_to_wall_door_floor', () => {
  const grid = L.createGrid(regionsFromAscii([
    '#####',
    '##D##',
    '#...#',
    '#...#',
    '#####',
  ]), CONFIG);
  assert.equal(grid.cellAt(0, 0), L.CELL.WALL);
  assert.equal(grid.cellAt(4, 2), L.CELL.WALL);
  assert.equal(grid.cellAt(2, 1), L.CELL.DOOR);
  assert.equal(grid.cellAt(2, 2), L.CELL.FLOOR);
  assert.equal(grid.cellAt(3, 3), L.CELL.FLOOR);
});

test('ac2_region_ids_come_from_config', () => {
  const grid = L.createGrid(regionsFromAscii(['#D.']), { wallRegion: 2, doorRegion: 1 });
  assert.equal(grid.cellAt(0, 0), L.CELL.DOOR);  // region 1 is now door
  assert.equal(grid.cellAt(1, 0), L.CELL.WALL);  // region 2 is now wall
  assert.equal(grid.cellAt(2, 0), L.CELL.FLOOR);
});

test('edge_case_outside_map_is_wall', () => {
  const grid = L.createGrid(regionsFromAscii(['...']), CONFIG);
  assert.equal(grid.cellAt(-1, 0), L.CELL.WALL);
  assert.equal(grid.cellAt(3, 0), L.CELL.WALL);
  assert.equal(grid.cellAt(0, -1), L.CELL.WALL);
  assert.equal(grid.cellAt(0, 1), L.CELL.WALL);
});

test('ac3_facing_uses_mv_direction_numbers', () => {
  assert.deepEqual(L.DIR, { N: 8, E: 6, S: 2, W: 4 });
  assert.equal(L.facingName(6), 'E');
  assert.equal(L.facingName(8), 'N');
  assert.deepEqual(L.offset(L.DIR.N), { dx: 0, dy: -1 });
  assert.deepEqual(L.offset(L.DIR.E), { dx: 1, dy: 0 });
  assert.deepEqual(L.offset(L.DIR.S), { dx: 0, dy: 1 });
  assert.deepEqual(L.offset(L.DIR.W), { dx: -1, dy: 0 });
});
