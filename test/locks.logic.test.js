'use strict';
// Spec: specs/dungeon-locks.md -- pure logic in FPDungeon_Logic.js
// (tag parsing, evaluateLock, signal and unlock stores, view/automap).
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/plugins/FPDungeon_Logic.js');

const N = 8, E = 6, S = 2, W = 4;

// Context for evaluateLock: signals on, items held, item names.
// via: 'move' (walking into the door, default) or 'ok' (pressing OK facing it).
function ctx({ signals = [], items = [], moveDir = N, via, names = { 15: 'Rusty Key', 3: 'Gem' } } = {}) {
  return {
    hasSignal: (n) => signals.includes(n),
    hasItem: (id) => items.includes(id),
    itemName: (id) => names[id] || null,
    moveDir,
    via,
    messages: { locked: "It's locked.", oneSide: "It won't open from this side.", usedKey: 'Used %1.', useKey: 'Use the %1?' },
  };
}
const parse = (...lines) => L.parseLockTags(lines);

// --- tag parsing ----------------------------------------------------------------

test('l2_parse_needs_lists_every_signal', () => {
  const r = parse('<FPLock needs: lever_a lever_b s12>');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.lock.needs, ['lever_a', 'lever_b', 's12']);
  assert.equal(r.lock.key, null);
  assert.equal(r.lock.shortcut, null);
});

test('l3_parse_key_kept_by_default_consume_opt_in', () => {
  assert.deepEqual(parse('<FPLock key: 15>').lock.key, { itemId: 15, consume: false });
  assert.deepEqual(parse('<FPLock key: 15 consume>').lock.key, { itemId: 15, consume: true });
});

test('l4_parse_several_tags_combine', () => {
  const r = parse('<FPLock needs: lever_a>', 'some other comment', '<FPLock key: 15 consume>', '<FPLock message: Three seals bar the way.>');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.lock.needs, ['lever_a']);
  assert.deepEqual(r.lock.key, { itemId: 15, consume: true });
  assert.equal(r.lock.message, 'Three seals bar the way.');
});

test('l7_parse_shortcut_direction', () => {
  assert.equal(parse('<FPLock shortcut: N>').lock.shortcut, N);
  assert.equal(parse('<FPLock shortcut: w>').lock.shortcut, W);
});

test('ac8_shortcut_plus_key_logs_error_and_is_shortcut_only', () => {
  const r = parse('<FPLock shortcut: S>', '<FPLock key: 3>');
  assert.equal(r.errors.length, 1);
  assert.equal(r.lock.shortcut, S);
  assert.equal(r.lock.key, null);
  assert.deepEqual(r.lock.needs, []);
});

test('l1_no_lock_tags_means_no_lock', () => {
  const r = parse('<FPSprite: chest>', 'hello');
  assert.equal(r.lock, null);
  assert.deepEqual(r.errors, []);
});

test('edge_empty_or_unknown_lock_tag_logs_error_and_lock_is_ignored', () => {
  for (const line of ['<FPLock>', '<FPLock foo: x>', '<FPLock needs:>', '<FPLock key: abc>', '<FPLock shortcut: Q>']) {
    const r = parse(line);
    assert.equal(r.lock, null, line);
    assert.equal(r.errors.length, 1, line);
  }
});

test('edge_bad_signal_name_logs_error_door_stays_locked', () => {
  const r = parse('<FPLock needs: lever-a>');
  assert.equal(r.errors.length, 1);
  assert.ok(r.lock, 'lock kept so the door does not open by mistake');
  assert.equal(L.evaluateLock(r.lock, ctx({ signals: ['lever-a'] })).open, false);
});

test('l10_parse_trigger_names', () => {
  assert.deepEqual(L.parseTriggerTags(['<FPTrigger: lever_a>']), { names: ['lever_a'], errors: [] });
  assert.deepEqual(L.parseTriggerTags(['<FPTrigger: plate_1 plate_all>']).names, ['plate_1', 'plate_all']);
  assert.deepEqual(L.parseTriggerTags(['<FPTrigger: a>', '<FPTrigger: b>']).names, ['a', 'b']);
  assert.deepEqual(L.parseTriggerTags(['nothing']), { names: [], errors: [] });
  const bad = L.parseTriggerTags(['<FPTrigger: ok bad!name>']);
  assert.deepEqual(bad.names, ['ok']);
  assert.equal(bad.errors.length, 1);
});

test('edge_signal_names_letters_digits_underscore_case_sensitive', () => {
  assert.equal(L.isSignalName('lever_A1'), true);
  assert.equal(L.isSignalName('lever-a'), false);
  assert.equal(L.isSignalName(''), false);
  assert.equal(L.switchOfSignal('s12'), 12);
  assert.equal(L.switchOfSignal('S12'), 0, 'case-sensitive: only lowercase s');
  assert.equal(L.switchOfSignal('s12a'), 0);
});

// --- evaluateLock -----------------------------------------------------------------

test('ac2_needs_all_signals', () => {
  const lock = parse('<FPLock needs: lever_a lever_b>').lock;
  const one = L.evaluateLock(lock, ctx({ signals: ['lever_a'] }));
  assert.equal(one.open, false);
  assert.equal(one.message, "It's locked.");
  const both = L.evaluateLock(lock, ctx({ signals: ['lever_a', 'lever_b'] }));
  assert.equal(both.open, true);
  assert.equal(both.unlockNow, true);
  assert.equal(both.message, null);
});

test('ac2_needs_switch_alias_reads_has_signal', () => {
  // The switch lookup is done by hasSignal (MV glue); evaluateLock just asks.
  const lock = parse('<FPLock needs: s12>').lock;
  assert.equal(L.evaluateLock(lock, ctx()).open, false);
  assert.equal(L.evaluateLock(lock, ctx({ signals: ['s12'] })).open, true);
});

test('l5_moving_into_a_key_door_never_uses_the_key', () => {
  const r = L.evaluateLock(parse('<FPLock key: 15>').lock, ctx({ items: [15] }));
  assert.equal(r.open, false);
  assert.equal(r.consumeItem, 0);
  assert.equal(r.askKey, undefined);
  assert.equal(r.message, "It's locked.");
});

test('ac3_ok_with_key_asks_to_use_it', () => {
  const r = L.evaluateLock(parse('<FPLock key: 15>').lock, ctx({ items: [15], via: 'ok' }));
  assert.equal(r.open, false, 'nothing unlocks until the player says Yes');
  assert.equal(r.message, null);
  assert.deepEqual(r.askKey, { itemId: 15, consume: false, prompt: 'Use the Rusty Key?', used: 'Used Rusty Key.' });
});

test('ac3_ok_with_consumed_key_marks_consume', () => {
  const r = L.evaluateLock(parse('<FPLock key: 15 consume>').lock, ctx({ items: [15], via: 'ok' }));
  assert.equal(r.askKey.consume, true);
});

test('ac3_ok_without_key_is_locked_no_question', () => {
  const r = L.evaluateLock(parse('<FPLock key: 15>').lock, ctx({ via: 'ok' }));
  assert.equal(r.open, false);
  assert.equal(r.askKey, undefined);
  assert.equal(r.message, "It's locked.");
});

test('ac4_ok_with_key_but_needs_unmet_is_locked_no_question', () => {
  const lock = parse('<FPLock needs: lever_a>', '<FPLock key: 15 consume>').lock;
  const r = L.evaluateLock(lock, ctx({ items: [15], via: 'ok' }));
  assert.equal(r.open, false);
  assert.equal(r.consumeItem, 0);
  assert.equal(r.askKey, undefined);
  assert.equal(r.message, "It's locked.");
});

test('l15_ok_on_non_key_lock_reports_like_a_move', () => {
  const shut = L.evaluateLock(parse('<FPLock needs: a>').lock, ctx({ via: 'ok' }));
  assert.equal(shut.open, false);
  assert.equal(shut.message, "It's locked.");
  const ready = L.evaluateLock(parse('<FPLock needs: a>').lock, ctx({ signals: ['a'], via: 'ok' }));
  assert.equal(ready.open, true);
});

test('ac6_custom_message_when_blocked', () => {
  const lock = parse('<FPLock needs: a>', '<FPLock message: Three seals bar the way.>').lock;
  assert.equal(L.evaluateLock(lock, ctx()).message, 'Three seals bar the way.');
});

test('ac7_shortcut_opens_only_heading_its_way', () => {
  const lock = parse('<FPLock shortcut: N>').lock;
  const north = L.evaluateLock(lock, ctx({ moveDir: N }));
  assert.equal(north.open, true);
  assert.equal(north.message, null);
  const south = L.evaluateLock(lock, ctx({ moveDir: S }));
  assert.equal(south.open, false);
  assert.equal(south.message, "It won't open from this side.");
  // a custom message does not replace the one-side message
  const custom = parse('<FPLock shortcut: N>', '<FPLock message: Sealed.>').lock;
  assert.equal(L.evaluateLock(custom, ctx({ moveDir: E })).message, "It won't open from this side.");
});

test('edge_unknown_item_id_errors_and_stays_locked', () => {
  const r = L.evaluateLock(parse('<FPLock key: 99>').lock, ctx({ items: [99] }));
  assert.equal(r.open, false);
  assert.match(r.error, /99/);
});

// --- remote unlocks (L13) ---------------------------------------------------------

test('l13_remote_unlock_only_for_needs_only_locks', () => {
  const on = (n) => ['a', 'b'].includes(n);
  assert.equal(L.isRemoteUnlockable(parse('<FPLock needs: a b>').lock, on), true);
  assert.equal(L.isRemoteUnlockable(parse('<FPLock needs: a c>').lock, on), false);
  assert.equal(L.isRemoteUnlockable(parse('<FPLock needs: a>', '<FPLock key: 15>').lock, on), false);
  assert.equal(L.isRemoteUnlockable(parse('<FPLock shortcut: N>').lock, on), false);
  assert.equal(L.isRemoteUnlockable(parse('<FPLock key: 15>').lock, on), false);
});

// --- stores (L8, L12, L14) --------------------------------------------------------

test('ac13_signal_store_fires_once', () => {
  const data = {};
  const s = L.createSignalStore(data, () => false);
  assert.equal(s.fire('lever_a'), true);
  assert.equal(s.fire('lever_a'), false, 'second fire has no effect');
  assert.equal(s.has('lever_a'), true);
  assert.equal(s.has('lever_b'), false);
  assert.deepEqual(data, { lever_a: true }, 'writes into the save object');
});

test('l2_signal_store_switch_alias', () => {
  const sw = { 12: true };
  const s = L.createSignalStore({}, (id) => !!sw[id]);
  assert.equal(s.has('s12'), true);
  assert.equal(s.has('s13'), false);
});

test('edge_signal_store_rejects_bad_names_and_switch_aliases', () => {
  const data = {};
  const s = L.createSignalStore(data, () => false);
  assert.throws(() => s.fire('bad name'), /signal name/i);
  assert.throws(() => s.fire('s12'), /switch/i);
  assert.deepEqual(data, {});
});

test('ac9_unlock_store_round_trip_and_old_save', () => {
  const data = {};
  const u = L.createUnlockStore(data);
  assert.equal(u.isUnlocked(5, 12), false);
  assert.equal(u.unlock(5, 12), true);
  assert.equal(u.unlock(5, 12), false);
  assert.deepEqual(data, { '5:12': true });
  const reloaded = L.createUnlockStore(JSON.parse(JSON.stringify(data)));
  assert.equal(reloaded.isUnlocked(5, 12), true);
  assert.equal(reloaded.isUnlocked(5, 13), false);
});

// --- view and automap (L9) --------------------------------------------------------

// Region rows -> grid. # wall, D door, . floor.
const grid = (rows) => {
  const R = { '#': 1, D: 2, '.': 0 };
  return L.createGrid({ width: rows[0].length, height: rows.length, regionAt: (x, y) => R[rows[y][x]] }, { wallRegion: 1, doorRegion: 2 });
};

test('ac10_locked_door_ahead_gets_lock_decal_after_its_door_slot', () => {
  // Door straight ahead at depth 1.
  const g = grid(['###', '#D#', '#.#', '###']);
  const locked = (x, y) => x === 1 && y === 1;
  const list = L.viewDrawList(g, 1, 2, N, null, null, locked);
  const i = list.indexOf('door_front_d1_x0');
  assert.ok(i >= 0);
  assert.equal(list[i + 1], 'lock_front_d1');
  // Unlocked: no decal.
  assert.ok(!L.viewDrawList(g, 1, 2, N, null, null, () => false).some((e) => String(e).startsWith('lock_')));
});

test('ac10_locked_door_beside_gets_side_decal', () => {
  // Door directly to the left (depth 0, col -1).
  const g = grid(['###', 'D.#', '###']);
  const list = L.viewDrawList(g, 1, 1, N, null, null, (x, y) => x === 0 && y === 1);
  const i = list.indexOf('door_side_d0_L');
  assert.ok(i >= 0);
  assert.equal(list[i + 1], 'lock_side_d0_L');
});

test('ac10_lock_slots_are_known_view_slots', () => {
  for (const s of ['lock_front_d1', 'lock_front_d2', 'lock_side_d0_L', 'lock_side_d0_R', 'lock_side_d1_L', 'lock_side_d1_R']) {
    assert.ok(L.VIEW_SLOTS.includes(s), s);
  }
});

test('ac10_automap_locked_door_style', () => {
  const { CELL, MAPSTATE } = L;
  assert.equal(L.automapCellStyle(CELL.DOOR, MAPSTATE.SEEN, true), 'locked');
  assert.equal(L.automapCellStyle(CELL.DOOR, MAPSTATE.SEEN, false), 'door');
  assert.equal(L.automapCellStyle(CELL.DOOR, MAPSTATE.UNSEEN, true), 'unseen');
});

// --- resolveMove hook ---------------------------------------------------------------

test('l5_resolve_move_reports_locked_door_as_bump', () => {
  const g = grid(['#.#', '#D#', '#.#', '###']);
  const r = L.resolveMove(g, { x: 1, y: 2, d: N }, 'forward', null, (x, y) => x === 1 && y === 1);
  assert.equal(r.moved, false);
  assert.equal(r.bump, true);
  assert.deepEqual(r.locked, { x: 1, y: 1 });
  assert.equal(r.moveDir, N);
  // Strafing into a door still bumps without asking the lock.
  const g2 = grid(['###', 'D.#', '###']);
  const s = L.resolveMove(g2, { x: 1, y: 1, d: N }, 'strafeLeft', null, () => true);
  assert.equal(s.bump, true);
  assert.equal(s.locked, undefined);
});
