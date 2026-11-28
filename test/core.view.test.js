'use strict';
// Spec: specs/dungeon-core.md (C12-C14) -- which slot images make up the view.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/plugins/FPDungeon_Logic.js');
const { regionsFromAscii } = require('./helpers.js');

const CONFIG = { wallRegion: 1, doorRegion: 2 };
const { N, E } = L.DIR;
const gridOf = (rows) => L.createGrid(regionsFromAscii(rows), CONFIG);

// Player at the bottom of a straight corridor facing north, wall 3 ahead.
//   x: 01234
//   0: #####
//   1: ##.##   <- depth 3 is (2,0)? no: depth counts from the player
//   ...
const CORRIDOR = gridOf([
  '#####', // y0: depth 4
  '##.##', // y1: depth 3 -> center open
  '##.##', // y2: depth 2
  '##.##', // y3: depth 1
  '##.##', // y4: depth 0 (player)
  '#####',
]);

test('ac10_draw_list_starts_with_backdrop', () => {
  const list = L.viewDrawList(CORRIDOR, 2, 4, N);
  assert.equal(list[0], 'back');
});

test('c12_corridor_shows_side_walls_at_every_depth_and_no_front_wall', () => {
  const list = L.viewDrawList(CORRIDOR, 2, 4, N);
  for (let d = 0; d <= 3; d++) {
    assert.ok(list.includes(`side_d${d}_x-1`), `left side wall at depth ${d}`);
    assert.ok(list.includes(`side_d${d}_x1`), `right side wall at depth ${d}`);
  }
  assert.ok(!list.some((s) => /^front_d\d_x0$/.test(s)), 'open corridor ahead to depth 3');
});

test('c12_wall_ahead_draws_center_front_face', () => {
  const g = gridOf(['#####', '##.##', '##.##', '#####']);
  // Player at (2,2) facing N: depth 1 open, depth 2 is the wall at y0.
  const list = L.viewDrawList(g, 2, 2, N);
  assert.ok(list.includes('front_d2_x0'));
  assert.ok(!list.includes('front_d1_x0'));
});

test('c12_depth_2_and_3_include_two_columns_each_side', () => {
  const g = gridOf(['#######', '#######', '#######', '###.###', '#######']);
  const list = L.viewDrawList(g, 3, 3, N); // boxed in: wall directly ahead
  assert.ok(list.includes('front_d1_x0'));
  // Behind the depth-1 wall everything is solid; outer columns are still listed
  // where the slot exists (painter's order hides what is covered).
  assert.ok(list.includes('front_d2_x-2'));
  assert.ok(list.includes('front_d3_x2'));
  assert.ok(!list.includes('front_d1_x-2'), 'no depth-1 outer front slot: it is off screen');
  assert.ok(!list.includes('side_d0_x2'), 'no depth-0 outer side slot: it is off screen');
});

test('c13_painter_order_far_before_near', () => {
  const g = gridOf(['#####', '##.##', '##.##', '##.##', '#####']);
  const list = L.viewDrawList(g, 2, 3, N);
  const depthOf = (s) => Number(/_d(\d)/.exec(s)[1]);
  const depths = list.slice(1).map(depthOf);
  for (let i = 1; i < depths.length; i++) assert.ok(depths[i] <= depths[i - 1], `order: ${list.join(' ')}`);
  // Within a depth, side faces come before front faces (they are further away).
  const d0 = list.filter((s) => /_d1_/.test(s));
  const lastSide = d0.map((s) => s.startsWith('side')).lastIndexOf(true);
  const firstFront = d0.findIndex((s) => s.startsWith('front'));
  if (firstFront >= 0) assert.ok(lastSide < firstFront);
});

test('c12_columns_rotate_with_facing', () => {
  // Facing E from (1,2): forward = +x, right = +y (south).
  const g = gridOf([
    '#####',
    '#...#',
    '#.D.#', // door directly ahead at (2,2)
    '#####', // wall to the right (south) of the player at (1,3)
  ]);
  const list = L.viewDrawList(g, 1, 2, E);
  assert.ok(list.includes('door_front_d1_x0'), 'door ahead uses the door slot');
  assert.ok(list.includes('side_d0_x1'), 'south wall is on the right');
  assert.ok(!list.includes('side_d0_x-1'), 'north is open floor on the left');
});

test('c12_doors_use_door_slots_where_they_exist_else_wall_slots', () => {
  const g = gridOf([
    '#######',
    '#D#.#D#', // y1: depth 3; doors at columns -2 and +2
    '###.###',
    '###.###',
    '#D...D#', // y4: depth 0 -- doors would be at columns -2 / +2: not in the view
    '###.###',
  ]);
  const list = L.viewDrawList(g, 3, 4, N);
  assert.ok(list.includes('front_d3_x-2'), 'far outer door falls back to the wall slot');
  assert.ok(!list.some((s) => s.startsWith('door_front_d3_x-2')));
  const side = gridOf(['#####', '#.D.#', '##.##', '#####']);
  // Player at (2,2) facing N? (2,1) is a door ahead at depth 1.
  assert.ok(L.viewDrawList(side, 2, 2, N).includes('door_front_d1_x0'));
  const sideDoor = gridOf(['#####', '##.##', '#D.D#', '##.##', '#####']);
  const l2 = L.viewDrawList(sideDoor, 2, 2, N);
  assert.ok(l2.includes('door_side_d0_L') && l2.includes('door_side_d0_R'));
});

test('c13_all_slot_names_are_listed_for_preloading', () => {
  assert.ok(L.VIEW_SLOTS.includes('back'));
  assert.ok(L.VIEW_SLOTS.includes('front_d1_x0'));
  assert.ok(L.VIEW_SLOTS.includes('side_d3_x-2'));
  assert.ok(L.VIEW_SLOTS.includes('door_side_d2_R'));
  assert.equal(new Set(L.VIEW_SLOTS).size, L.VIEW_SLOTS.length, 'no duplicates');
  // Everything a draw list can produce is preloadable.
  const g = gridOf(['#D#D#D#', '#.D.D.#', 'D.D.D.D', '#D.D.D#', '#.D.D.#', '#######']);
  for (const d of [8, 6, 2, 4]) {
    for (const name of L.viewDrawList(g, 3, 3, d)) assert.ok(L.VIEW_SLOTS.includes(name), name);
  }
});

test('ac11_theme_from_note_defaults_to_default', () => {
  assert.equal(L.themeFromNote('<FPDungeon>\n<FPTheme: cave>'), 'cave');
  assert.equal(L.themeFromNote('<FPTheme:ice_palace>'), 'ice_palace');
  assert.equal(L.themeFromNote('<FPDungeon>'), 'default');
  assert.equal(L.themeFromNote(undefined), 'default');
});

// Fake bitmap: { ready, error } flags flipped by the test.
const fakeBitmap = (state) => ({ isReady: () => state === 'ready', isError: () => state === 'error' });

test('ac10_missing_image_is_skipped_with_one_warning', () => {
  const warnings = [];
  const states = { back: 'ready', front_d1_x0: 'error' };
  const loads = [];
  const cache = L.createThemeCache((name) => { loads.push(name); return fakeBitmap(states[name] || 'ready'); },
    (name) => warnings.push(name));
  const names = ['back', 'front_d1_x0', 'side_d0_x1'];
  cache.preload(names);
  assert.equal(cache.isReady(names), true, 'errors count as settled');
  assert.ok(cache.usable('back'));
  assert.equal(cache.usable('front_d1_x0'), null);
  assert.equal(cache.usable('front_d1_x0'), null);
  assert.deepEqual(warnings, ['front_d1_x0'], 'warned exactly once');
  assert.deepEqual(loads, names, 'each image requested once');
});

test('c13_theme_cache_waits_for_loading_images', () => {
  let state = 'loading';
  const cache = L.createThemeCache(() => ({ isReady: () => state === 'ready', isError: () => false }), () => {});
  cache.preload(['back']);
  assert.equal(cache.isReady(['back']), false);
  assert.equal(cache.usable('back'), null);
  state = 'ready';
  assert.equal(cache.isReady(['back']), true);
  assert.ok(cache.usable('back'));
});
