'use strict';
// Spec: specs/dungeon-core.md (C17, C20)
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/plugins/FPDungeon_Logic.js');

const { UNSEEN, SEEN, VISITED } = L.MAPSTATE;

test('ac14_fresh_automap_is_all_unseen', () => {
  const m = L.createAutomap(5, 5);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) assert.equal(m.get(x, y), UNSEEN);
});

test('ac14_one_step_reveals_two_visited_and_their_neighbors', () => {
  const m = L.createAutomap(5, 5);
  m.visit(2, 3); // start cell
  m.visit(2, 2); // one step north
  const expected = new Map([
    ['2,3', VISITED], ['2,2', VISITED],
    ['1,3', SEEN], ['3,3', SEEN], ['2,4', SEEN],
    ['1,2', SEEN], ['3,2', SEEN], ['2,1', SEEN],
  ]);
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 5; x++) {
      assert.equal(m.get(x, y), expected.get(`${x},${y}`) ?? UNSEEN, `cell ${x},${y}`);
    }
  }
});

test('c17_seen_never_downgrades_visited', () => {
  const m = L.createAutomap(3, 3);
  m.visit(1, 1);
  m.visit(1, 0); // neighbor of (1,1) is revealed again as SEEN
  assert.equal(m.get(1, 1), VISITED);
});

test('c17_reveal_at_map_edge_ignores_out_of_bounds', () => {
  const m = L.createAutomap(2, 2);
  m.visit(0, 0);
  assert.equal(m.get(0, 0), VISITED);
  assert.equal(m.get(1, 0), SEEN);
  assert.equal(m.get(-1, 0), UNSEEN);
});

test('ac16_encode_decode_round_trip', () => {
  const m = L.createAutomap(7, 3); // odd size: cells don't fill the last byte
  m.visit(0, 0); m.visit(6, 2); m.visit(3, 1);
  const saved = JSON.parse(JSON.stringify(m.toSave()));
  const back = L.automapFromSave(saved);
  assert.equal(back.width, 7);
  assert.equal(back.height, 3);
  for (let y = 0; y < 3; y++) for (let x = 0; x < 7; x++) assert.equal(back.get(x, y), m.get(x, y));
  assert.equal(typeof saved.cells, 'string');
});

test('ac16_store_returns_empty_automap_for_old_saves', () => {
  const store = L.createAutomapStore(undefined); // save made before the plugin
  const m = store.forMap(3, 4, 4);
  assert.equal(m.get(0, 0), UNSEEN);
  m.visit(1, 1);
  const saved = JSON.parse(JSON.stringify(store.toSave()));
  const store2 = L.createAutomapStore(saved);
  assert.equal(store2.forMap(3, 4, 4).get(1, 1), VISITED);
  assert.equal(store2.forMap(9, 2, 2).get(0, 0), UNSEEN);
});

test('edge_case_map_resized_in_editor_resets_its_automap', () => {
  const store = L.createAutomapStore(undefined);
  store.forMap(1, 4, 4).visit(0, 0);
  const resized = store.forMap(1, 6, 4);
  assert.equal(resized.width, 6);
  assert.equal(resized.get(0, 0), UNSEEN);
});

// C18/C19: how each automap cell is drawn.
test('c18_cell_style_shows_only_what_was_seen_or_visited', () => {
  const { WALL, DOOR, FLOOR } = L.CELL;
  assert.equal(L.automapCellStyle(WALL, UNSEEN), 'unseen');
  assert.equal(L.automapCellStyle(FLOOR, UNSEEN), 'unseen');
  assert.equal(L.automapCellStyle(WALL, SEEN), 'wall');
  assert.equal(L.automapCellStyle(DOOR, SEEN), 'door');
  assert.equal(L.automapCellStyle(FLOOR, SEEN), 'seen');
  assert.equal(L.automapCellStyle(FLOOR, VISITED), 'visited');
  assert.equal(L.automapCellStyle(DOOR, VISITED), 'door');
});

test('c18_minimap_window_is_centered_on_player', () => {
  assert.deepEqual(L.minimapOrigin(10, 4, 7), { x: 7, y: 1 });
  assert.deepEqual(L.minimapOrigin(0, 0, 7), { x: -3, y: -3 }, 'off-map cells are simply unseen');
});
