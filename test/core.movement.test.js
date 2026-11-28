'use strict';
// Spec: specs/dungeon-core.md (C5-C9)
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/plugins/FPDungeon_Logic.js');
const { regionsFromAscii } = require('./helpers.js');

const CONFIG = { wallRegion: 1, doorRegion: 2 };
const { N, E, S, W } = L.DIR;

// 5x5 room, open interior 3x3, with a door corridor to the north.
//   x: 01234
//   0: ##.##
//   1: ##D##
//   2: #...#
//   3: #...#
//   4: #####
const grid = L.createGrid(regionsFromAscii([
  '##.##',
  '##D##',
  '#...#',
  '#...#',
  '#####',
]), CONFIG);

const at = (x, y, d) => ({ x, y, d });

test('ac4_forward_into_wall_does_not_move_and_bumps', () => {
  const r = L.resolveMove(grid, at(1, 2, W), 'forward');
  assert.equal(r.moved, false);
  assert.equal(r.bump, true);
  assert.deepEqual([r.x, r.y, r.d], [1, 2, W]);
  assert.equal(r.steps, 0);
});

test('ac4_forward_into_open_cell_moves_one', () => {
  const r = L.resolveMove(grid, at(1, 3, N), 'forward');
  assert.equal(r.moved, true);
  assert.equal(r.bump, false);
  assert.deepEqual([r.x, r.y, r.d], [1, 2, N]);
  assert.equal(r.steps, 1);
});

test('c5_back_moves_opposite_without_turning', () => {
  const r = L.resolveMove(grid, at(2, 2, N), 'back');
  assert.deepEqual([r.moved, r.x, r.y, r.d], [true, 2, 3, N]);
  const blocked = L.resolveMove(grid, at(2, 3, N), 'back');
  assert.deepEqual([blocked.moved, blocked.bump], [false, true]);
});

test('ac5_four_right_turns_return_to_start_without_steps', () => {
  let pos = at(2, 2, N);
  const seen = [];
  for (let i = 0; i < 4; i++) {
    const r = L.resolveMove(grid, pos, 'turnRight');
    assert.equal(r.steps, 0);
    assert.equal(r.bump, false);
    assert.deepEqual([r.x, r.y], [2, 2]);
    pos = at(r.x, r.y, r.d);
    seen.push(L.facingName(r.d));
  }
  assert.deepEqual(seen, ['E', 'S', 'W', 'N']);
});

test('c6_left_turns_rotate_counterclockwise', () => {
  let d = N;
  const seen = [];
  for (let i = 0; i < 4; i++) {
    d = L.resolveMove(grid, at(2, 2, d), 'turnLeft').d;
    seen.push(L.facingName(d));
  }
  assert.deepEqual(seen, ['W', 'S', 'E', 'N']);
});

test('ac6_strafe_left_moves_sideways_keeping_facing', () => {
  const r = L.resolveMove(grid, at(2, 2, N), 'strafeLeft');
  assert.deepEqual([r.moved, r.x, r.y, r.d, r.steps], [true, 1, 2, N, 1]);
  const right = L.resolveMove(grid, at(2, 3, E), 'strafeRight'); // facing E, right = S
  assert.deepEqual([right.moved, right.bump], [false, true]);
});

test('ac7_forward_onto_door_passes_through_in_one_action', () => {
  const r = L.resolveMove(grid, at(2, 2, N), 'forward');
  assert.deepEqual([r.moved, r.x, r.y, r.d], [true, 2, 0, N]);
  assert.equal(r.steps, 1, 'a door pass is one action');
  assert.deepEqual(r.path, [{ x: 2, y: 1 }, { x: 2, y: 0 }], 'cells entered, for touch events');
});

test('ac7_back_onto_door_passes_through_but_strafe_bumps', () => {
  const strafe = L.resolveMove(grid, at(2, 2, E), 'strafeLeft'); // facing E, left = N = the door
  assert.deepEqual([strafe.moved, strafe.bump, strafe.x, strafe.y, strafe.d, strafe.steps], [false, true, 2, 2, E, 0]);
  assert.equal(strafe.error, undefined, 'a strafe bump is normal play, not a designer error');
  const back = L.resolveMove(grid, at(2, 2, S), 'back');
  assert.deepEqual([back.moved, back.x, back.y, back.d, back.steps], [true, 2, 0, S, 1]);
});

test('c8_door_into_wall_is_blocked_with_error', () => {
  const g = L.createGrid(regionsFromAscii(['###', '#D#', '#.#']), CONFIG);
  const r = L.resolveMove(g, at(1, 2, N), 'forward');
  assert.equal(r.moved, false);
  assert.equal(r.bump, true);
  assert.match(r.error, /door/i);
});

test('edge_case_blocking_event_acts_like_wall', () => {
  const blocked = (x, y) => x === 2 && y === 3;
  const r = L.resolveMove(grid, at(2, 2, S), 'forward', blocked);
  assert.deepEqual([r.moved, r.bump], [false, true]);
});

test('ac8_input_buffer_holds_at_most_one_action', () => {
  const q = L.createInputBuffer();
  assert.equal(q.take(), null);
  q.push('forward');      // arrives mid-transition
  q.push('forward');      // replaces nothing: buffer is full, dropped
  q.push('turnLeft');     // dropped
  assert.equal(q.take(), 'forward');
  assert.equal(q.take(), null);
});

test('ac8_step_time_is_clamped_to_200ms', () => {
  assert.equal(L.clampStepTime(120), 120);
  assert.equal(L.clampStepTime(0), 0);
  assert.equal(L.clampStepTime(500), 200);
  assert.equal(L.clampStepTime(-5), 0);
  assert.equal(L.clampStepTime('abc'), 120); // bad parameter falls back to default
});

test('c5_c7_result_reports_direction_of_travel', () => {
  assert.equal(L.resolveMove(grid, at(2, 2, N), 'back').moveDir, S);
  assert.equal(L.resolveMove(grid, at(2, 2, N), 'strafeRight').moveDir, E);
  assert.equal(L.resolveMove(grid, at(1, 2, W), 'forward').moveDir, W); // bump still reports it
  assert.equal(L.resolveMove(grid, at(2, 2, N), 'turnLeft').moveDir, undefined);
});
