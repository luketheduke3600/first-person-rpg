'use strict';
// Spec: specs/dungeon-core.md -- MV glue (C1, C4-C10, C22), run against MV's
// real rpg_objects.js via test/mv-harness.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMv, makeEvent } = require('./mv-harness.js');

// Region layout -> 2D array. '#' = 1 (wall), 'D' = 2 (door), '.' = 0.
const R = { '#': 1, 'D': 2, '.': 0 };
const regions = (rows) => rows.map((row) => [...row].map((c) => R[c]));

const N = 8, E = 6, S = 2, W = 4;

//   x: 01234
//   0: ##.##
//   1: ##D##
//   2: #...#
//   3: #...#
//   4: #####
const ROOM = regions(['##.##', '##D##', '#...#', '#...#', '#####']);

const MAPS = {
  1: { width: 5, height: 5, regions: ROOM, note: '<FPDungeon>' },
  2: { width: 5, height: 5, regions: ROOM, note: '' },               // same layout, normal map
  3: { width: 5, height: 5, regions: ROOM, note: '<FPDungeon>' },
};

// Default Step Time 120 ms = 7 frames at 60 fps; 200 ms = 12 frames.
const SETTLE = 12;

const fresh = (opts = {}) => createMv({ maps: opts.maps || MAPS, startMap: opts.map || 1, start: opts.start || [2, 3, N], params: opts.params });

test('ac1_dungeon_map_is_first_person_normal_map_is_not', () => {
  const mv = fresh();
  assert.equal(mv.run('FPD.isActive()'), true);
  mv.transfer(2, 2, 3, N);
  assert.equal(mv.run('FPD.isActive()'), false);
  // On the normal map, MV's own movement runs (region 1 is not a wall there).
  mv.input.dir4 = 4;
  mv.frames(SETTLE + 10);
  mv.input.dir4 = 0;
  assert.ok(mv.player.x < 2, 'MV default movement works on non-dungeon maps');
});

test('ac3_player_position_and_facing_are_gamePlayer_values', () => {
  const mv = fresh({ start: [2, 2, E] });
  assert.deepEqual(mv.pos(), [2, 2, E]);
  assert.equal(mv.run('FPD.facingName()'), 'E');
});

test('ac4_bump_into_wall_does_not_move_and_plays_se_once', () => {
  const mv = fresh({ start: [1, 2, W] });
  mv.input.hold('up');
  mv.frames(30); // holding against the wall must not repeat the SE
  mv.input.release('up');
  assert.deepEqual(mv.pos(), [1, 2, W]);
  assert.deepEqual(mv.audio.se, ['Buzzer1']);
});

test('ac4_forward_moves_one_cell_within_200ms', () => {
  const mv = fresh({ start: [1, 3, N] });
  mv.input.tap('up');
  mv.frames(SETTLE);
  assert.deepEqual(mv.pos(), [1, 2, N]);
  assert.equal(mv.player.isMoving(), false, 'settled within 200 ms');
});

test('ac5_turns_change_facing_only_and_do_not_count_steps', () => {
  const mv = fresh({ start: [2, 2, N] });
  const encounter = mv.player._encounterCount;
  const steps = mv.run('$gameParty.steps()');
  const seen = [];
  for (let i = 0; i < 4; i++) {
    mv.input.tap('right');
    mv.frames(SETTLE);
    seen.push(mv.run('FPD.facingName()'));
  }
  assert.deepEqual(seen, ['E', 'S', 'W', 'N']);
  assert.deepEqual(mv.pos(), [2, 2, N]);
  assert.equal(mv.player._encounterCount, encounter);
  assert.equal(mv.run('$gameParty.steps()'), steps);
});

test('c5_back_steps_without_turning', () => {
  const mv = fresh({ start: [2, 2, N] });
  mv.input.tap('down');
  mv.frames(SETTLE);
  assert.deepEqual(mv.pos(), [2, 3, N]);
});

test('ac6_strafe_left_keeps_facing', () => {
  const mv = fresh({ start: [2, 2, N] });
  mv.input.tap('pageup');
  mv.frames(SETTLE);
  assert.deepEqual(mv.pos(), [1, 2, N]);
});

test('ac7_door_passes_through_as_one_step_and_one_encounter_tick', () => {
  const mv = fresh({ start: [2, 2, N] });
  const encounter = mv.player._encounterCount;
  const steps = mv.run('$gameParty.steps()');
  mv.input.tap('up');
  mv.frames(SETTLE + 2);
  assert.deepEqual(mv.pos(), [2, 0, N]);
  assert.equal(mv.player.isMoving(), false, 'door pass also settles within 200 ms');
  assert.equal(mv.run('$gameParty.steps()'), steps + 1);
  assert.equal(mv.player._encounterCount, encounter - 1);
});

test('ac8_two_quick_taps_move_two_cells_three_taps_mid_step_move_at_most_two', () => {
  const two = fresh({ start: [1, 3, N] });
  two.input.tap('pageDown'.toLowerCase()); // strafe right: (2,3)
  two.frames(2);
  two.input.tap('pagedown');               // buffered: (3,3)
  two.frames(SETTLE * 3);
  assert.deepEqual(two.pos(), [3, 3, N]);

  const three = fresh({ start: [1, 3, E] });
  three.input.tap('up'); three.frame();
  three.input.tap('up'); three.frame();
  three.input.tap('up'); three.frame();     // dropped: buffer holds one action
  three.frames(SETTLE * 4);
  assert.deepEqual(three.pos(), [3, 3, E]);
});

test('ac8_step_time_zero_is_instant', () => {
  const mv = fresh({ start: [1, 3, N], params: { 'Step Time': '0' } });
  mv.input.tap('up');
  mv.frames(2);
  assert.deepEqual(mv.pos(), [1, 2, N]);
  assert.equal(mv.player.isMoving(), false);
});

test('ac9_key_bindings_are_parameters', () => {
  const mv = fresh({ start: [2, 2, N], params: { 'Strafe Left Key': 'tab' } });
  mv.input.tap('pageup');
  mv.frames(SETTLE);
  assert.deepEqual(mv.pos(), [2, 2, N], 'old binding no longer strafes');
  mv.input.tap('tab');
  mv.frames(SETTLE);
  assert.deepEqual(mv.pos(), [1, 2, N]);
});

test('ac18_transfer_retain_keeps_facing_and_up_sets_north', () => {
  const mv = fresh({ start: [2, 2, W] });
  mv.transfer(3, 2, 3, 0); // "Retain"
  assert.deepEqual(mv.pos(), [2, 3, W]);
  mv.transfer(1, 2, 2, N); // "Up"
  assert.deepEqual(mv.pos(), [2, 2, N]);
});

test('edge_case_blocking_event_acts_like_wall_without_moving', () => {
  const maps = { ...MAPS, 4: { ...MAPS[1], events: [makeEvent(1, 2, 2)] } };
  const mv = fresh({ maps, map: 4, start: [2, 3, N] });
  mv.input.tap('up');
  mv.frames(SETTLE);
  assert.deepEqual(mv.pos(), [2, 3, N]);
});

test('edge_case_transfer_onto_wall_logs_error_in_test_play', () => {
  const mv = fresh();
  mv.transfer(1, 0, 0, N);
  assert.equal(mv.logs.error.length, 1);
  assert.match(mv.logs.error[0], /wall/i);
});

test('edge_case_looping_map_warns', () => {
  const maps = { ...MAPS, 5: { ...MAPS[1], scrollType: 3 } };
  const mv = fresh({ maps, map: 5 });
  assert.ok(mv.logs.warn.some((w) => /loop/i.test(w)));
});

test('edge_case_no_input_while_event_or_message_runs', () => {
  const mv = fresh({ start: [1, 3, N] });
  mv.run('$gameMessage.add("hello")');
  mv.input.tap('up');
  mv.frames(SETTLE);
  assert.deepEqual(mv.pos(), [1, 3, N]);
});

// C15: billboards come from <FPSprite: name> comments in the event's ACTIVE page.
const comment = (text) => ({ code: 108, indent: 0, parameters: [text] });

test('c15_event_sprite_tag_is_read_from_active_page', () => {
  const ev = makeEvent(1, 2, 2, { list: [comment('A chest'), comment('<FPSprite: chest>')] });
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [ev] } };
  const mv = fresh({ maps, map: 6, start: [2, 3, N] });
  assert.deepEqual(mv.json('FPD.spritesAt(2, 2)'), ['chest']);
  assert.deepEqual(mv.json('FPD.spritesAt(1, 2)'), []);
});

test('c15_continuation_comment_lines_are_read_too', () => {
  const ev = makeEvent(1, 2, 2, { list: [comment('Note'), { code: 408, indent: 0, parameters: ['<FPSprite: barrel>'] }] });
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [ev] } };
  const mv = fresh({ maps, map: 6, start: [2, 3, N] });
  assert.deepEqual(mv.json('FPD.spritesAt(2, 2)'), ['barrel']);
});

test('c15_erased_event_is_not_drawn', () => {
  const ev = makeEvent(1, 2, 2, { list: [comment('<FPSprite: chest>')] });
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [ev] } };
  const mv = fresh({ maps, map: 6, start: [2, 3, N] });
  const before = mv.run('FPD.spriteKey()');
  mv.run('$gameMap.event(1).erase()');
  assert.deepEqual(mv.json('FPD.spritesAt(2, 2)'), []);
  assert.notEqual(mv.run('FPD.spriteKey()'), before, 'view redraws when sprites change');
});

test('c15_sprite_follows_page_changes', () => {
  const opened = makeEvent(1, 2, 2, { list: [comment('<FPSprite: chest_open>')] }).pages[0];
  opened.conditions.selfSwitchValid = true;
  const ev = makeEvent(1, 2, 2, { list: [comment('<FPSprite: chest>')] });
  ev.pages.push(opened);
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [ev] } };
  const mv = fresh({ maps, map: 6, start: [2, 3, N] });
  assert.deepEqual(mv.json('FPD.spritesAt(2, 2)'), ['chest']);
  mv.run('$gameSelfSwitches.setValue([6, 1, "A"], true)');
  mv.frame();
  assert.deepEqual(mv.json('FPD.spritesAt(2, 2)'), ['chest_open']);
});

test('ac7_strafe_into_door_bumps_in_game', () => {
  const mv = fresh({ start: [2, 2, E] }); // door at (2,1) is on the left
  mv.input.tap('pageup');
  mv.frames(SETTLE);
  assert.deepEqual(mv.pos(), [2, 2, E]);
  assert.deepEqual(mv.audio.se, ['Buzzer1']);
});

// C17/C18/C20: automap in the game.
const VISITED = 2, SEEN = 1, UNSEEN = 0;

test('ac14_arrival_and_each_step_mark_cells_visited_and_neighbors_seen', () => {
  const mv = fresh({ start: [1, 3, N] });
  assert.equal(mv.run('FPD.automap().get(1, 3)'), VISITED, 'start cell after transfer');
  mv.input.tap('up');
  mv.frames(SETTLE);
  assert.equal(mv.run('FPD.automap().get(1, 2)'), VISITED);
  assert.equal(mv.run('FPD.automap().get(1, 1)'), SEEN);
  assert.equal(mv.run('FPD.automap().get(3, 3)'), UNSEEN);
});

test('c17_turning_reveals_nothing_new', () => {
  const mv = fresh({ start: [1, 3, N] });
  const before = mv.json('FPD.automap().toSave()');
  mv.input.tap('right');
  mv.frames(SETTLE);
  assert.deepEqual(mv.json('FPD.automap().toSave()'), before);
});

test('ac16_automap_survives_save_and_load', () => {
  const mv = fresh({ start: [1, 3, N] });
  mv.input.tap('up');
  mv.frames(SETTLE);
  mv.run('FPD.beforeSave()');
  const saved = mv.json('$gameSystem._fpdAutomap');
  // Simulate a load: fresh system object from JSON, store rebuilt.
  mv.run(`$gameSystem._fpdAutomap = ${JSON.stringify(saved)}; FPD.resetAutomapStore();`);
  assert.equal(mv.run('FPD.automap().get(1, 2)'), VISITED);
  assert.equal(mv.run('FPD.automap().get(1, 1)'), SEEN);
});

test('ac16_old_save_without_automap_loads_empty', () => {
  const mv = fresh({ start: [1, 3, N] });
  mv.run('delete $gameSystem._fpdAutomap; FPD.resetAutomapStore();');
  assert.equal(mv.run('FPD.automap().get(2, 2)'), UNSEEN);
});

test('c18_map_icon_shows_once_its_cell_is_visited', () => {
  const ev = makeEvent(1, 3, 2, { priorityType: 0, list: [comment('<FPMapIcon: 210>')] });
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [ev] } };
  const mv = fresh({ maps, map: 6, start: [3, 3, N] });
  assert.deepEqual(mv.json('FPD.mapIcons()'), [], 'neighbor is only seen, not visited');
  mv.input.tap('up');
  mv.frames(SETTLE);
  assert.deepEqual(mv.json('FPD.mapIcons()'), [{ x: 3, y: 2, icon: 210 }]);
});

test('c19_full_map_opens_only_when_player_is_idle', () => {
  const mv = fresh({ start: [1, 3, N] });
  mv.input.tap('shift');
  assert.equal(mv.run('FPD.mapRequested()'), true);
  mv.input.update();
  mv.input.tap('up'); mv.frame();            // now mid-step
  mv.input.tap('shift');
  assert.equal(mv.run('FPD.mapRequested()'), false, 'not while moving');
  mv.frames(SETTLE);
  mv.run('$gameMessage.add("hi")');
  mv.input.tap('shift');
  assert.equal(mv.run('FPD.mapRequested()'), false, 'not while a message is open');
  mv.run('$gameMessage.clear()');
  mv.transfer(2, 2, 3, N);
  mv.input.tap('shift');
  assert.equal(mv.run('FPD.mapRequested()'), false, 'not on normal maps');
});

// C21: interaction. Events here run a "Control Self Switch A = ON" command so
// the test can see which one fired.
const setsSelfA = [{ code: 123, indent: 0, parameters: ['A', 0] }];
const selfA = (mv, mapId, eventId) => mv.run(`$gameSelfSwitches.value([${mapId}, ${eventId}, "A"])`);

test('ac17_ok_triggers_action_event_in_facing_cell', () => {
  const ev = makeEvent(1, 2, 2, { trigger: 0, list: setsSelfA });
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [ev] } };
  const mv = fresh({ maps, map: 6, start: [2, 3, N] });
  mv.input.tap('ok');
  mv.frames(3);
  assert.equal(selfA(mv, 6, 1), true);
});

test('c21_ok_facing_cell_wins_over_current_cell', () => {
  const ahead = makeEvent(1, 2, 2, { trigger: 0, list: setsSelfA });
  const under = makeEvent(2, 2, 3, { trigger: 0, priorityType: 0, list: setsSelfA });
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [ahead, under] } };
  const mv = fresh({ maps, map: 6, start: [2, 3, N] });
  mv.input.tap('ok');
  mv.frames(3);
  assert.equal(selfA(mv, 6, 1), true, 'facing cell fires');
  assert.equal(selfA(mv, 6, 2), false, 'current cell does not');
});

test('c21_ok_falls_back_to_current_cell', () => {
  const under = makeEvent(2, 2, 3, { trigger: 0, priorityType: 0, list: setsSelfA });
  const filler = makeEvent(1, 0, 0, { priorityType: 0 }); // event IDs must start at 1
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [filler, under] } };
  const mv = fresh({ maps, map: 6, start: [2, 3, N] });
  mv.input.tap('ok');
  mv.frames(3);
  assert.equal(selfA(mv, 6, 2), true);
});

test('ac17_player_touch_event_fires_on_entering_its_cell', () => {
  const ev = makeEvent(1, 2, 2, { trigger: 1, priorityType: 0, list: setsSelfA });
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [ev] } };
  const mv = fresh({ maps, map: 6, start: [2, 3, N] });
  assert.equal(selfA(mv, 6, 1), false);
  mv.input.tap('up');
  mv.frames(SETTLE + 3);
  assert.deepEqual(mv.pos(), [2, 2, N]);
  assert.equal(selfA(mv, 6, 1), true);
});

test('c21_event_touch_fires_when_walking_into_blocking_event', () => {
  const ev = makeEvent(1, 2, 2, { trigger: 2, priorityType: 1, list: setsSelfA });
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [ev] } };
  const mv = fresh({ maps, map: 6, start: [2, 3, N] });
  mv.input.tap('up');
  mv.frames(3);
  assert.deepEqual(mv.pos(), [2, 3, N], 'blocked');
  assert.equal(selfA(mv, 6, 1), true);
});

test('c21_touch_event_on_door_cell_is_skipped_when_passing_through', () => {
  const onDoor = makeEvent(1, 2, 1, { trigger: 1, priorityType: 0, list: setsSelfA });
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [onDoor] } };
  const mv = fresh({ maps, map: 6, start: [2, 2, N] });
  mv.input.tap('up');
  mv.frames(SETTLE + 4);
  assert.deepEqual(mv.pos(), [2, 0, N]);
  assert.equal(selfA(mv, 6, 1), false, 'the player never rests on a door cell');
});

test('c20_automap_is_kept_when_leaving_a_floor_and_coming_back', () => {
  const mv = fresh({ start: [1, 3, N] });
  mv.input.tap('up');
  mv.frames(SETTLE);
  mv.transfer(3, 2, 3, N); // another dungeon floor
  assert.equal(mv.run('FPD.automap().get(1, 2)'), UNSEEN, 'each floor has its own map');
  mv.transfer(2, 2, 3, N); // a normal (non-dungeon) map in between
  mv.transfer(1, 3, 3, N); // back to the first floor
  assert.equal(mv.run('FPD.automap().get(1, 2)'), VISITED);
  assert.equal(mv.run('FPD.automap().get(1, 3)'), VISITED);
});

// C23/C24: wall objects in the game. Player at (1,2) facing W; wall (0,2) holds the object.
const wallObject = (x, y, extra = {}) =>
  makeEvent(1, x, y, { trigger: 0, priorityType: 1, list: [comment('<FPWallSprite: stairs_down>')].concat(setsSelfA), ...extra });

test('ac20_walking_into_wall_object_bumps_and_does_not_start_it', () => {
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [wallObject(0, 2)] } };
  const mv = fresh({ maps, map: 6, start: [1, 2, W] });
  assert.deepEqual(mv.json('FPD.wallSpritesAt(0, 2)'), ['stairs_down']);
  mv.input.hold('up');
  mv.frames(20); // holding forward must not keep re-opening anything
  mv.input.release('up');
  assert.deepEqual(mv.pos(), [1, 2, W]);
  assert.equal(selfA(mv, 6, 1), false);
  assert.deepEqual(mv.audio.se, ['Buzzer1']);
});

test('ac20_ok_while_facing_wall_object_starts_it', () => {
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [wallObject(0, 2, { priorityType: 0 })] } };
  const mv = fresh({ maps, map: 6, start: [1, 2, W] });
  mv.input.tap('ok');
  mv.frames(3);
  assert.equal(selfA(mv, 6, 1), true, 'any priority works on a wall');
});

test('ac20_strafing_into_wall_object_bumps', () => {
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [wallObject(0, 2)] } };
  const mv = fresh({ maps, map: 6, start: [1, 2, N] }); // wall object on the left
  mv.input.tap('pageup');
  mv.frames(3);
  assert.equal(selfA(mv, 6, 1), false);
  assert.deepEqual(mv.audio.se, ['Buzzer1']);
});

test('ac19_wall_sprite_on_floor_cell_is_ignored_with_error', () => {
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [wallObject(2, 2)] } };
  const mv = fresh({ maps, map: 6, start: [2, 3, N] });
  assert.deepEqual(mv.json('FPD.wallSpritesAt(2, 2)'), []);
  assert.equal(mv.logs.error.filter((e) => /FPWallSprite/.test(e)).length, 1);
});

const facedWallObject = (x, y, face) =>
  makeEvent(1, x, y, { trigger: 0, priorityType: 1, list: [comment(`<FPWallSprite: lever_up ${face}>`)].concat(setsSelfA) });

test('ac20_ok_uses_a_faced_wall_object_only_from_its_side', () => {
  // Player (1,2) facing W looks at the E face of wall (0,2).
  const right = { ...MAPS, 6: { ...MAPS[1], events: [facedWallObject(0, 2, 'E')] } };
  let mv = fresh({ maps: right, map: 6, start: [1, 2, W] });
  mv.input.tap('ok');
  mv.frames(3);
  assert.equal(selfA(mv, 6, 1), true);
  const wrong = { ...MAPS, 6: { ...MAPS[1], events: [facedWallObject(0, 2, 'N')] } };
  mv = fresh({ maps: wrong, map: 6, start: [1, 2, W] });
  mv.input.tap('ok');
  mv.frames(3);
  assert.equal(selfA(mv, 6, 1), false, 'not on the face the player is looking at');
});

test('ac19_wall_object_without_face_warns_when_wall_has_several_open_sides', () => {
  // Wall (1,1) touches the door (2,1) and the floor (1,2): two open sides.
  const several = { ...MAPS, 6: { ...MAPS[1], events: [wallObject(1, 1)] } };
  let mv = fresh({ maps: several, map: 6 });
  assert.equal(mv.logs.warn.filter((w) => /FPWallSprite/.test(w)).length, 1);
  // Wall (0,2) only touches (1,2): no warning.
  const one = { ...MAPS, 6: { ...MAPS[1], events: [wallObject(0, 2)] } };
  mv = fresh({ maps: one, map: 6 });
  assert.equal(mv.logs.warn.filter((w) => /FPWallSprite/.test(w)).length, 0);
  // With a face: no warning either.
  const faced = { ...MAPS, 6: { ...MAPS[1], events: [facedWallObject(1, 1, 'S')] } };
  mv = fresh({ maps: faced, map: 6 });
  assert.equal(mv.logs.warn.filter((w) => /FPWallSprite/.test(w)).length, 0);
});

test('ac19_bad_wall_object_face_logs_error_and_uses_every_face', () => {
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [facedWallObject(0, 2, 'Q')] } };
  const mv = fresh({ maps, map: 6, start: [1, 2, W] });
  assert.equal(mv.logs.error.filter((e) => /FPWallSprite/.test(e)).length, 1);
  assert.deepEqual(mv.json('FPD.wallSpritesAt(0, 2)'), ['lever_up']);
});

test('ac20_wall_object_with_touch_trigger_is_not_started_by_walking_into_it', () => {
  const maps = { ...MAPS, 6: { ...MAPS[1], events: [wallObject(0, 2, { trigger: 2 })] } };
  const mv = fresh({ maps, map: 6, start: [1, 2, W] });
  mv.input.tap('up');
  mv.frames(3);
  assert.equal(selfA(mv, 6, 1), false);
  mv.input.tap('ok');
  mv.frames(3);
  assert.equal(selfA(mv, 6, 1), true, 'OK still uses it');
});
