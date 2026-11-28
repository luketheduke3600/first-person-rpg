'use strict';
// Spec: specs/dungeon-locks.md -- MV glue (L1, L5-L14), run against MV's real
// rpg_objects.js via test/mv-harness.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMv, makeEvent } = require('./mv-harness.js');

const R = { '#': 1, 'D': 2, '.': 0 };
const regions = (rows) => rows.map((row) => [...row].map((c) => R[c]));
const N = 8, E = 6, S = 2, W = 4;
const SETTLE = 14;

//   x: 01234
//   0: ##.##
//   1: ##D##     door (2,1); floor (2,0) beyond it
//   2: #...#
//   3: #...#
//   4: #####
const ROOM = regions(['##.##', '##D##', '#...#', '#...#', '#####']);
const comment = (text) => ({ code: 108, indent: 0, parameters: [text] });
const pluginCmd = (text) => ({ code: 356, indent: 0, parameters: [text] });

// A lock event on the door: Below characters, so it never blocks as a character.
const lockEvent = (id, ...tags) => makeEvent(id, 2, 1, { priorityType: 0, list: tags.map(comment) });

function setup({ events = [], start = [2, 2, N], extraMaps = {}, items = true } = {}) {
  const maps = {
    1: { width: 5, height: 5, regions: ROOM, note: '<FPDungeon>', events },
    ...extraMaps,
  };
  const mv = createMv({ maps, startMap: 1, start });
  if (items) {
    mv.run(`
      $dataItems[15] = { id: 15, name: 'Rusty Key', itypeId: 2, consumable: false, price: 0 };
      $dataItems[3] = { id: 3, name: 'Gem', itypeId: 1, consumable: true, price: 0 };
    `);
  }
  return mv;
}
const texts = (mv) => mv.json('$gameMessage._texts');
const clearMessages = (mv) => mv.run('$gameMessage.clear()');
const forward = (mv) => { mv.input.tap('up'); mv.frames(SETTLE); };
const back = (mv) => { mv.input.tap('down'); mv.frames(SETTLE); };
const itemCount = (mv, id) => mv.run(`$gameParty.numItems($dataItems[${id}])`);
const give = (mv, id, n = 1) => mv.run(`$gameParty.gainItem($dataItems[${id}], ${n})`);

// --- L1 ---------------------------------------------------------------------------

test('ac1_lock_on_door_blocks', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock key: 15>')] });
  forward(mv);
  assert.deepEqual(mv.pos(), [2, 2, N]);
  assert.equal(mv.run('FPD.isLockedAt(2, 1)'), true);
});

test('ac1_lock_on_floor_logs_one_error_and_does_not_block', () => {
  const ev = makeEvent(1, 2, 2, { priorityType: 0, list: [comment('<FPLock key: 15>')] });
  const mv = setup({ events: [ev], start: [2, 3, N] });
  assert.equal(mv.logs.error.filter((e) => /FPLock/.test(e)).length, 1);
  forward(mv);
  assert.deepEqual(mv.pos(), [2, 2, N]);
});

// Press OK while facing the door.
const ok = (mv) => { mv.input.tap('ok'); mv.frames(3); };
// Answer the open Yes/No question (0 = Yes, 1 = No) and close the message.
const answer = (mv, n) => { mv.run(`$gameMessage.onChoice(${n}); $gameMessage.clear()`); mv.frames(2); };
const choices = (mv) => mv.json('$gameMessage._choices');

test('l1_lock_event_with_same_priority_does_not_block_the_door_itself', () => {
  // "Examine door" events are Same as characters; the lock, not the event, decides.
  const ev = makeEvent(1, 2, 1, { priorityType: 1, list: [comment('<FPLock needs: a>')] });
  const mv = setup({ events: [ev] });
  mv.run('FPD.signal("a")');
  mv.frames(2);
  clearMessages(mv);
  forward(mv);
  assert.deepEqual(mv.pos(), [2, 0, N]);
});

// --- keys (L3, L5, L15) -------------------------------------------------------------

test('l5_walking_into_key_door_with_key_bumps_and_uses_nothing', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock key: 15 consume>')] });
  give(mv, 15);
  forward(mv);
  assert.deepEqual(mv.pos(), [2, 2, N]);
  assert.deepEqual(texts(mv), ["It's locked."]);
  assert.equal(itemCount(mv, 15), 1);
  assert.equal(mv.run('FPD.isLockedAt(2, 1)'), true);
  assert.ok(mv.audio.se.includes('Buzzer1'), 'bumps like a wall');
});

test('ac3_ok_yes_unlocks_kept_key_and_player_stays', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock key: 15>')] });
  give(mv, 15);
  ok(mv);
  assert.deepEqual(texts(mv), ['Use the Rusty Key?']);
  assert.deepEqual(choices(mv), ['Yes', 'No']);
  answer(mv, 0);
  assert.deepEqual(texts(mv), ['Used Rusty Key.']);
  assert.ok(mv.audio.se.includes('Open1'), 'unlock SE');
  assert.equal(itemCount(mv, 15), 1);
  assert.equal(mv.run('FPD.isLockedAt(2, 1)'), false);
  assert.deepEqual(mv.pos(), [2, 2, N], 'stays put');
  clearMessages(mv);
  forward(mv);
  assert.deepEqual(mv.pos(), [2, 0, N], 'next step goes through');
});

test('ac3_ok_yes_consumes_key', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock key: 15 consume>')] });
  give(mv, 15, 2);
  ok(mv);
  answer(mv, 0);
  assert.equal(itemCount(mv, 15), 1);
  assert.equal(mv.run('FPD.isLockedAt(2, 1)'), false);
});

test('ac3_ok_no_changes_nothing', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock key: 15 consume>')] });
  give(mv, 15);
  ok(mv);
  answer(mv, 1);
  assert.deepEqual(texts(mv), []);
  assert.equal(itemCount(mv, 15), 1);
  assert.equal(mv.run('FPD.isLockedAt(2, 1)'), true);
  assert.ok(!mv.audio.se.includes('Open1'));
});

test('ac3_ok_without_key_says_locked_no_question', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock key: 15>')] });
  ok(mv);
  assert.deepEqual(texts(mv), ["It's locked."]);
  assert.deepEqual(choices(mv), []);
});

test('ac4_ok_needs_unmet_no_question_key_kept', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock needs: lever_a>', '<FPLock key: 15 consume>')] });
  give(mv, 15);
  ok(mv);
  assert.deepEqual(texts(mv), ["It's locked."]);
  assert.deepEqual(choices(mv), []);
  assert.equal(itemCount(mv, 15), 1);
});

test('l15_ok_on_locked_door_replaces_its_events_until_unlocked', () => {
  // An "examine door" event on the same cell (Same as characters, Action Button).
  const examine = makeEvent(2, 2, 1, { trigger: 0, list: [comment('<FPTrigger: examined>')] });
  const mv = setup({ events: [lockEvent(1, '<FPLock key: 15>'), examine] });
  ok(mv);
  assert.equal(mv.run('FPD.hasSignal("examined")'), false, 'lock answered instead');
  clearMessages(mv);
  give(mv, 15);
  ok(mv);
  answer(mv, 0);
  clearMessages(mv);
  ok(mv);
  assert.equal(mv.run('FPD.hasSignal("examined")'), true, 'unlocked: OK reaches the event');
});

test('l15_ok_on_shortcut_from_wrong_side_says_so', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock shortcut: S>')] });
  ok(mv);
  assert.deepEqual(texts(mv), ["It won't open from this side."]);
});

// --- blocked attempts (L6) ----------------------------------------------------------

test('ac5_blocked_attempt_counts_no_step', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock needs: a>')] });
  const steps = mv.run('$gameParty.steps()');
  forward(mv);
  assert.equal(mv.run('$gameParty.steps()'), steps);
  clearMessages(mv); // player closes "It's locked."
  mv.run('FPD.signal("a")');
  mv.frames(2); // remote-unlock notice shows
  clearMessages(mv);
  forward(mv);
  assert.deepEqual(mv.pos(), [2, 0, N]);
  assert.equal(mv.run('$gameParty.steps()'), steps + 1, 'the door pass is one step');
});

test('ac6_custom_message', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock needs: a>', '<FPLock message: Three seals bar the way.>')] });
  forward(mv);
  assert.deepEqual(texts(mv), ['Three seals bar the way.']);
});

test('l6_holding_forward_shows_the_message_once', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock needs: a>')] });
  mv.input.hold('up');
  mv.frames(SETTLE);
  clearMessages(mv); // player closes the message while still holding Up
  mv.frames(SETTLE * 2);
  mv.input.release('up');
  assert.deepEqual(texts(mv), []);
});

// --- shortcuts (L7) -----------------------------------------------------------------

test('ac7_shortcut_one_way_then_both_ways', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock shortcut: N>')], start: [2, 0, S] });
  forward(mv); // heading south: wrong side
  assert.deepEqual(mv.pos(), [2, 0, S]);
  assert.deepEqual(texts(mv), ["It won't open from this side."]);
  clearMessages(mv);
  mv.frames(2);
  mv.run('$gamePlayer.locate(2, 2); $gamePlayer.setDirection(8)');
  forward(mv); // heading north: opens
  assert.deepEqual(mv.pos(), [2, 0, N]);
  mv.run('$gamePlayer.setDirection(2)');
  forward(mv); // now south works too
  assert.deepEqual(mv.pos(), [2, 2, S]);
});

test('ac7_backing_through_a_shortcut_uses_the_travel_direction', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock shortcut: N>')], start: [2, 2, S] });
  back(mv); // facing S, moving N
  assert.deepEqual(mv.pos(), [2, 0, S]);
});

test('ac8_shortcut_plus_key_one_error', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock shortcut: N>', '<FPLock key: 3>')] });
  assert.equal(mv.logs.error.filter((e) => /shortcut/i.test(e)).length, 1);
  forward(mv);
  assert.deepEqual(mv.pos(), [2, 0, N], 'acts as shortcut only');
});

// --- permanence and save data (L8, L14) -------------------------------------------

test('ac9_unlock_survives_switch_off_and_save_reload', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock needs: s12>')] });
  mv.run('$gameSwitches.setValue(12, true)');
  forward(mv);
  assert.deepEqual(mv.pos(), [2, 0, N]);
  mv.run('$gameSwitches.setValue(12, false)');
  assert.equal(mv.run('FPD.isLockedAt(2, 1)'), false, 'stays open');
  assert.deepEqual(mv.json('$gameSystem._fpdUnlocked'), { '1:1': true });
  // Save/load: $gameSystem goes through JSON; the map reloads.
  mv.run('var saved = JSON.stringify($gameSystem); $gameSystem = Object.assign(new Game_System(), JSON.parse(saved))');
  mv.transfer(1, 2, 0, S);
  assert.equal(mv.run('FPD.isLockedAt(2, 1)'), false);
});

test('ac9_old_save_has_no_signals_or_unlocks', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock needs: a>')] });
  mv.run('$gameSystem = new Game_System()'); // a save made before this plugin
  mv.transfer(1, 2, 2, N);
  assert.equal(mv.run('FPD.hasSignal("a")'), false);
  assert.equal(mv.run('FPD.isLockedAt(2, 1)'), true);
  assert.deepEqual(mv.logs.error, []);
});

test('l8_signals_and_unlocks_are_in_game_system', () => {
  const mv = setup();
  mv.run('FPD.signal("lever_a")');
  assert.deepEqual(mv.json('$gameSystem._fpdSignals'), { lever_a: true });
});

test('edge_page_without_lock_tag_unlocks_door_while_active', () => {
  const ev = lockEvent(1, '<FPLock needs: a>');
  const open = JSON.parse(JSON.stringify(ev.pages[0]));
  open.conditions.selfSwitchValid = true;
  open.list = [{ code: 0, indent: 0, parameters: [] }];
  ev.pages.push(open);
  const mv = setup({ events: [ev] });
  assert.equal(mv.run('FPD.isLockedAt(2, 1)'), true);
  mv.run('$gameSelfSwitches.setValue([1, 1, "A"], true)');
  mv.frames(1);
  assert.equal(mv.run('FPD.isLockedAt(2, 1)'), false);
  forward(mv);
  assert.deepEqual(mv.pos(), [2, 0, N]);
});

// --- view (L9) ------------------------------------------------------------------------

test('ac10_view_redraws_when_a_door_unlocks', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock needs: a>')] });
  const before = mv.run('FPD.spriteKey()');
  mv.run('FPD.signal("a")');
  assert.notEqual(mv.run('FPD.spriteKey()'), before);
});

// --- triggers (L10-L13) -------------------------------------------------------------

test('ac11_lever_action_button_fires_signal', () => {
  const lever = makeEvent(1, 3, 3, { trigger: 0, list: [comment('<FPTrigger: lever_a>')] });
  const mv = setup({ events: [lever], start: [3, 2, S] });
  mv.input.tap('ok');
  mv.frames(3);
  assert.equal(mv.run('FPD.hasSignal("lever_a")'), true);
});

test('ac11_plate_player_touch_fires_every_name', () => {
  const plate = makeEvent(1, 2, 3, { trigger: 1, priorityType: 0, list: [comment('<FPTrigger: plate_1 plate_all>')] });
  const mv = setup({ events: [plate], start: [2, 2, S] });
  forward(mv);
  assert.equal(mv.run('FPD.hasSignal("plate_1")'), true);
  assert.equal(mv.run('FPD.hasSignal("plate_all")'), true);
});

test('l10_trigger_only_fires_from_the_active_page', () => {
  const lever = makeEvent(1, 3, 3, { trigger: 0, list: [comment('<FPTrigger: lever_a>')] });
  const mv = setup({ events: [lever], start: [3, 2, S] });
  mv.frames(5); // not started
  assert.equal(mv.run('FPD.hasSignal("lever_a")'), false);
});

test('ac12_plugin_command_and_script_calls', () => {
  const boss = makeEvent(1, 3, 3, { trigger: 0, list: [pluginCmd('FPD signal boss_b3')] });
  const mv = setup({ events: [boss], start: [3, 2, S] });
  mv.input.tap('ok');
  mv.frames(3);
  assert.equal(mv.run('FPD.hasSignal("boss_b3")'), true);
  assert.equal(mv.run('FPD.hasSignal("nope")'), false);
});

test('ac12_has_signal_reads_switch_alias', () => {
  const mv = setup();
  mv.run('$gameSwitches.setValue(7, true)');
  assert.equal(mv.run('FPD.hasSignal("s7")'), true);
});

test('ac13_second_fire_no_se_no_message', () => {
  const mv = setup({ events: [lockEvent(1, '<FPLock needs: lever_a>')] });
  mv.run('FPD.signal("lever_a")');
  mv.frames(2);
  assert.deepEqual(texts(mv), ['Somewhere, a lock clicked open.']);
  clearMessages(mv);
  mv.audio.se.length = 0;
  mv.run('FPD.signal("lever_a")');
  mv.frames(2);
  assert.deepEqual(texts(mv), []);
  assert.deepEqual(mv.audio.se, []);
});

test('ac14_last_lever_on_same_floor_unlocks_at_once_with_se_and_message', () => {
  const lever = makeEvent(2, 3, 3, { trigger: 0, list: [comment('<FPTrigger: lever_b>')] });
  const mv = setup({ events: [lockEvent(1, '<FPLock needs: lever_a lever_b>'), lever], start: [3, 2, S] });
  mv.run('FPD.signal("lever_a")');
  mv.frames(2);
  assert.deepEqual(texts(mv), [], 'not complete yet');
  mv.input.tap('ok');
  mv.frames(4);
  assert.equal(mv.run('FPD.isLockedAt(2, 1)'), false);
  assert.deepEqual(texts(mv), ['Somewhere, a lock clicked open.']);
  assert.ok(mv.audio.se.includes('Open1'));
});

test('ac14_signal_for_another_floor_is_silent_and_door_open_on_load', () => {
  const mv = setup({
    extraMaps: { 2: { width: 5, height: 5, regions: ROOM, note: '<FPDungeon>', events: [lockEvent(1, '<FPLock needs: far_lever>')] } },
  });
  mv.run('FPD.signal("far_lever")');
  mv.frames(2);
  assert.deepEqual(texts(mv), []);
  assert.ok(!mv.audio.se.includes('Open1'));
  mv.transfer(2, 2, 2, N);
  assert.equal(mv.run('FPD.isLockedAt(2, 1)'), false);
  assert.deepEqual(mv.json('$gameSystem._fpdUnlocked'), { '2:1': true });
  forward(mv);
  assert.deepEqual(mv.pos(), [2, 0, N]);
});

test('edge_bad_signal_name_from_script_logs_error', () => {
  const mv = setup();
  mv.run('FPD.signal("bad name")');
  assert.equal(mv.logs.error.length, 1);
  assert.equal(mv.run('FPD.hasSignal("bad name")'), false);
});
