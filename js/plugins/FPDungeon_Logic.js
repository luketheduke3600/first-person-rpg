//=============================================================================
// FPDungeon_Logic.js
//=============================================================================
/*:
 * @plugindesc [FPDungeon 1/2] Pure dungeon logic (grid, movement, automap). Place FIRST.
 * @author
 *
 * @help
 * Part of the first-person dungeon system. This plugin has no settings and no
 * visible effect on its own; FPDungeon_Core.js uses it. It must be listed
 * above FPDungeon_Core.js in the Plugin Manager.
 *
 * Spec: specs/dungeon-core.md
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;          // Node (unit tests)
  } else {
    root.FPDLogic = api;           // RPG Maker MV
  }
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  //---------------------------------------------------------------------------
  // Map model (C1-C3)
  //---------------------------------------------------------------------------
  var CELL = Object.freeze({ WALL: 'wall', DOOR: 'door', FLOOR: 'floor' });

  function isDungeonNote(note) {
    return typeof note === 'string' && /<FPDungeon>/i.test(note);
  }

  // regions: { width, height, regionAt(x, y) } -- in MV this wraps $gameMap.
  // config:  { wallRegion, doorRegion }
  function createGrid(regions, config) {
    var width = regions.width;
    var height = regions.height;
    return {
      width: width,
      height: height,
      cellAt: function (x, y) {
        if (x < 0 || y < 0 || x >= width || y >= height) return CELL.WALL;
        var r = regions.regionAt(x, y);
        if (r === config.wallRegion) return CELL.WALL;
        if (r === config.doorRegion) return CELL.DOOR;
        return CELL.FLOOR;
      },
    };
  }

  //---------------------------------------------------------------------------
  // Facing (C4) -- MV direction numbers are used directly.
  //---------------------------------------------------------------------------
  var DIR = Object.freeze({ N: 8, E: 6, S: 2, W: 4 });
  var NAMES = { 8: 'N', 6: 'E', 2: 'S', 4: 'W' };
  var OFFSETS = { 8: { dx: 0, dy: -1 }, 6: { dx: 1, dy: 0 }, 2: { dx: 0, dy: 1 }, 4: { dx: -1, dy: 0 } };
  var RIGHT_OF = { 8: 6, 6: 2, 2: 4, 4: 8 };
  var LEFT_OF = { 8: 4, 4: 2, 2: 6, 6: 8 };

  function facingName(d) { return NAMES[d]; }
  function offset(d) { var o = OFFSETS[d]; return { dx: o.dx, dy: o.dy }; }
  function turnRight(d) { return RIGHT_OF[d]; }
  function turnLeft(d) { return LEFT_OF[d]; }
  function reverse(d) { return 10 - d; }

  //---------------------------------------------------------------------------
  // Movement (C5-C8)
  //---------------------------------------------------------------------------
  var MOVE_DIR = {
    forward: function (d) { return d; },
    back: reverse,
    strafeLeft: turnLeft,
    strafeRight: turnRight,
  };

  // pos: { x, y, d }. isBlocked(x, y) -> true for blocking events (optional).
  // isLocked(x, y) -> true for a locked door (optional); such a bump comes
  // back with locked: { x, y } so the caller can try to unlock it.
  // Returns { moved, bump, x, y, d, steps, path, moveDir, error, locked }.
  // moveDir = direction of travel (set for moves and bumps, not for turns).
  // path = the cells entered in order (for touch events / automap).
  function resolveMove(grid, pos, action, isBlocked, isLocked) {
    var blocked = isBlocked || function () { return false; };
    var stay = function (bump, error) {
      var r = { moved: false, bump: bump, x: pos.x, y: pos.y, d: pos.d, steps: 0, path: [] };
      if (error) r.error = error;
      return r;
    };

    if (action === 'turnLeft' || action === 'turnRight') {
      var r = stay(false);
      r.d = action === 'turnLeft' ? turnLeft(pos.d) : turnRight(pos.d);
      return r;
    }
    if (!MOVE_DIR[action]) return stay(false, 'Unknown action: ' + action);

    var moveDir = MOVE_DIR[action](pos.d);
    var o = OFFSETS[moveDir];
    var x1 = pos.x + o.dx, y1 = pos.y + o.dy;
    var c1 = grid.cellAt(x1, y1);
    var bumpAt = function (error) { var b = stay(true, error); b.moveDir = moveDir; return b; };
    if (c1 === CELL.WALL || blocked(x1, y1)) return bumpAt();

    var path = [{ x: x1, y: y1 }];
    if (c1 === CELL.DOOR) {
      // C8: doors are only entered facing them (forward) or backing in;
      // a sidestep into a door bumps like a wall.
      if (action === 'strafeLeft' || action === 'strafeRight') return bumpAt();
      if (isLocked && isLocked(x1, y1)) { var lb = bumpAt(); lb.locked = { x: x1, y: y1 }; return lb; }
      // Pass through the door in one action; never rest on a door cell.
      var x2 = x1 + o.dx, y2 = y1 + o.dy;
      if (grid.cellAt(x2, y2) !== CELL.FLOOR || blocked(x2, y2)) {
        return bumpAt('Door at ' + x1 + ',' + y1 + ' has no open floor cell beyond it');
      }
      path.push({ x: x2, y: y2 });
    }
    var end = path[path.length - 1];
    return { moved: true, bump: false, x: end.x, y: end.y, d: pos.d, steps: 1, path: path, moveDir: moveDir };
  }

  //---------------------------------------------------------------------------
  // Input buffer and timing (C9)
  //---------------------------------------------------------------------------
  function createInputBuffer() {
    var pending = null;
    return {
      push: function (action) { if (pending === null) pending = action; },
      take: function () { var a = pending; pending = null; return a; },
      clear: function () { pending = null; },
    };
  }

  var DEFAULT_STEP_MS = 120;
  var MAX_STEP_MS = 200;
  function clampStepTime(value) {
    var n = Number(value);
    if (value === '' || value === null || value === undefined || isNaN(n)) return DEFAULT_STEP_MS;
    return Math.max(0, Math.min(MAX_STEP_MS, n));
  }

  //---------------------------------------------------------------------------
  // Automap (C17, C20)
  //---------------------------------------------------------------------------
  var MAPSTATE = Object.freeze({ UNSEEN: 0, SEEN: 1, VISITED: 2 });

  function createAutomap(width, height, cells) {
    var data = cells || new Uint8Array(width * height);
    var inside = function (x, y) { return x >= 0 && y >= 0 && x < width && y < height; };
    var raise = function (x, y, state) {
      if (!inside(x, y)) return;
      var i = y * width + x;
      if (data[i] < state) data[i] = state;
    };
    return {
      width: width,
      height: height,
      get: function (x, y) { return inside(x, y) ? data[y * width + x] : MAPSTATE.UNSEEN; },
      visit: function (x, y) {
        raise(x, y, MAPSTATE.VISITED);
        raise(x, y - 1, MAPSTATE.SEEN);
        raise(x + 1, y, MAPSTATE.SEEN);
        raise(x, y + 1, MAPSTATE.SEEN);
        raise(x - 1, y, MAPSTATE.SEEN);
      },
      toSave: function () { return { w: width, h: height, cells: pack(data) }; },
    };
  }

  // 2 bits per cell, 4 cells per byte, base64 string.
  function pack(data) {
    var bytes = new Array(Math.ceil(data.length / 4));
    for (var b = 0; b < bytes.length; b++) bytes[b] = 0;
    for (var i = 0; i < data.length; i++) bytes[i >> 2] |= (data[i] & 3) << ((i & 3) * 2);
    var bin = '';
    for (var j = 0; j < bytes.length; j++) bin += String.fromCharCode(bytes[j]);
    return btoa(bin);
  }

  function unpack(str, count) {
    var bin = atob(str);
    if (bin.length !== Math.ceil(count / 4)) return null;
    var data = new Uint8Array(count);
    for (var i = 0; i < count; i++) data[i] = (bin.charCodeAt(i >> 2) >> ((i & 3) * 2)) & 3;
    return data;
  }

  function automapFromSave(saved) {
    var data = null;
    try { data = unpack(saved.cells, saved.w * saved.h); } catch (e) { data = null; }
    return data ? createAutomap(saved.w, saved.h, data) : createAutomap(saved.w, saved.h);
  }

  // saved: the object from a previous toSave(), or undefined for old saves.
  function createAutomapStore(saved) {
    var raw = saved && typeof saved === 'object' ? saved : {};
    var live = {};
    return {
      forMap: function (mapId, width, height) {
        var m = live[mapId];
        if (!m && raw[mapId] && raw[mapId].w === width && raw[mapId].h === height) {
          m = automapFromSave(raw[mapId]);
        }
        if (!m || m.width !== width || m.height !== height) m = createAutomap(width, height);
        live[mapId] = m;
        return m;
      },
      toSave: function () {
        var out = {};
        Object.keys(raw).forEach(function (id) { out[id] = raw[id]; });
        Object.keys(live).forEach(function (id) { out[id] = live[id].toSave(); });
        return out;
      },
    };
  }

  //---------------------------------------------------------------------------
  // View slots (C12-C14)
  //---------------------------------------------------------------------------
  // The view is a stack of full-screen images ("slots"), one per wall face
  // that can be on screen. depth 0 = the player's cell, column 0 = straight
  // ahead, negative columns = left. Faces that would be fully off screen have
  // no slot.
  var FRONT_COLUMNS = { 1: [-1, 0, 1], 2: [-2, -1, 0, 1, 2], 3: [-2, -1, 0, 1, 2] };
  var SIDE_COLUMNS = { 0: [-1, 1], 1: [-2, -1, 1, 2], 2: [-2, -1, 1, 2], 3: [-2, -1, 1, 2] };
  var hasFront = function (d, c) { return !!FRONT_COLUMNS[d] && FRONT_COLUMNS[d].indexOf(c) >= 0; };
  var hasSide = function (d, c) { return !!SIDE_COLUMNS[d] && SIDE_COLUMNS[d].indexOf(c) >= 0; };
  // Door art exists for the inner columns only; farther doors use wall art.
  var hasDoorFront = function (d, c) { return d >= 1 && d <= 3 && Math.abs(c) <= 1; };
  var hasDoorSide = function (d, c) { return d <= 2 && Math.abs(c) === 1; };

  function frontSlot(d, c, door) {
    return door && hasDoorFront(d, c) ? 'door_front_d' + d + '_x' + c : 'front_d' + d + '_x' + c;
  }
  // Locks (L9): decals drawn over the nearer door slots only.
  function lockSlot(d, c, side) {
    if (side) return d <= 1 && Math.abs(c) === 1 ? 'lock_side_d' + d + '_' + (c < 0 ? 'L' : 'R') : null;
    return d >= 1 && d <= 2 && c === 0 ? 'lock_front_d' + d : null;
  }
  function sideSlot(d, c, door) {
    return door && hasDoorSide(d, c) ? 'door_side_d' + d + '_' + (c < 0 ? 'L' : 'R') : 'side_d' + d + '_x' + c;
  }

  var VIEW_SLOTS = (function () {
    var out = ['back'];
    var d, i;
    for (d = 1; d <= 3; d++) for (i = 0; i < FRONT_COLUMNS[d].length; i++) out.push(frontSlot(d, FRONT_COLUMNS[d][i], false));
    for (d = 0; d <= 3; d++) for (i = 0; i < SIDE_COLUMNS[d].length; i++) out.push(sideSlot(d, SIDE_COLUMNS[d][i], false));
    for (d = 1; d <= 3; d++) for (i = -1; i <= 1; i++) out.push(frontSlot(d, i, true));
    for (d = 0; d <= 2; d++) { out.push(sideSlot(d, -1, true)); out.push(sideSlot(d, 1, true)); }
    out.push('lock_front_d1', 'lock_front_d2', 'lock_side_d0_L', 'lock_side_d0_R', 'lock_side_d1_L', 'lock_side_d1_R');
    return Object.freeze(out);
  })();

  // Slot names to draw, in painter's order (farthest first).
  // spritesAt(x, y) -> [spriteName] (optional): event billboards (C15). They
  // come back as { sprite, depth, col } objects mixed into the list.
  // wallSpritesAt(x, y) -> [name | { name, face }] (optional): wall objects
  // (C23), returned as { wall, face: 'front'|'side', depth, col } right after
  // the face they sit on. face (N/E/S/W, 0 = any) limits it to that side of
  // the wall cell.
  // isLockedAt(x, y) -> bool (optional): locked doors get a lock decal slot
  // right after their door slot (locks spec L9).
  function viewDrawList(grid, x, y, d, spritesAt, wallSpritesAt, isLockedAt) {
    var f = OFFSETS[d], r = OFFSETS[RIGHT_OF[d]];
    var cellAt = function (depth, col) {
      return grid.cellAt(x + f.dx * depth + r.dx * col, y + f.dy * depth + r.dy * col);
    };
    var open = function (depth, col) { return cellAt(depth, col) === CELL.FLOOR; };
    // C15: billboards at depths 1-3 straight ahead, and at depth 1 to each
    // side; hidden when a wall or door stands between the player and the cell.
    var billboardVisible = function (depth, col) {
      if (!open(depth, col)) return false;
      if (col !== 0) return depth === 1 && open(0, col);
      for (var k = 1; k < depth; k++) if (!open(k, 0)) return false;
      return true;
    };
    var out = ['back'];
    var pushWallObjects = function (depth, col, face) {
      if (!wallSpritesAt) return;
      var objs = wallSpritesAt(x + f.dx * depth + r.dx * col, y + f.dy * depth + r.dy * col);
      // The side of the wall cell this face is on: a front face looks back at
      // the player; a side face looks toward the player's column.
      var seen = face === 'front' ? reverse(d) : col < 0 ? RIGHT_OF[d] : LEFT_OF[d];
      for (var n = 0; n < objs.length; n++) {
        var o = typeof objs[n] === 'string' ? { name: objs[n], face: 0 } : objs[n];
        if (o.face && o.face !== seen) continue;
        out.push({ wall: o.name, face: face, depth: depth, col: col });
      }
    };
    var pushLock = function (depth, col, side) {
      if (!isLockedAt || !isLockedAt(x + f.dx * depth + r.dx * col, y + f.dy * depth + r.dy * col)) return;
      var slot = lockSlot(depth, col, side);
      if (slot) out.push(slot);
    };
    var SIDE_ORDER = [-2, 2, -1, 1];
    var FRONT_ORDER = [-2, 2, -1, 1, 0];
    var BILLBOARD_ORDER = [-1, 1, 0];
    for (var depth = 3; depth >= 0; depth--) {
      var i, c, cell;
      // Side faces reach back to depth+1, so they go under this depth's fronts.
      for (i = 0; i < SIDE_ORDER.length; i++) {
        c = SIDE_ORDER[i];
        cell = cellAt(depth, c);
        if (cell !== CELL.FLOOR && hasSide(depth, c)) {
          out.push(sideSlot(depth, c, cell === CELL.DOOR));
          if (cell === CELL.WALL) pushWallObjects(depth, c, 'side');
          else if (hasDoorSide(depth, c)) pushLock(depth, c, true);
        }
      }
      // Billboards stand mid-cell: behind this depth's front faces.
      if (spritesAt && depth >= 1) {
        for (i = 0; i < BILLBOARD_ORDER.length; i++) {
          c = BILLBOARD_ORDER[i];
          if (!billboardVisible(depth, c)) continue;
          var names = spritesAt(x + f.dx * depth + r.dx * c, y + f.dy * depth + r.dy * c);
          for (var n = 0; n < names.length; n++) out.push({ sprite: names[n], depth: depth, col: c });
        }
      }
      for (i = 0; i < FRONT_ORDER.length; i++) {
        c = FRONT_ORDER[i];
        cell = cellAt(depth, c);
        if (cell !== CELL.FLOOR && hasFront(depth, c)) {
          out.push(frontSlot(depth, c, cell === CELL.DOOR));
          if (cell === CELL.WALL) pushWallObjects(depth, c, 'front');
          else if (hasDoorFront(depth, c)) pushLock(depth, c, false);
        }
      }
    }
    return out;
  }

  // Billboard size and position (spec Interfaces: full size at depth 1).
  // Same perspective as the walls: size 1/z, with z = depth at the cell centre.
  function billboardScale(depth) { return depth >= 1 && depth <= 3 ? 1 / depth : 0; }
  // Bottom-centre anchor: the floor at the centre of the cell, for a view of
  // the given size (same perspective as the slot art).
  function billboardAnchor(depth, col, width, height) {
    var z = depth; // the cell at depth d spans z = d-0.5 .. d+0.5
    return { x: width / 2 + (col * width / 2) / z, y: height / 2 + (0.5 * height / 2) / z };
  }

  // C23: wall-face geometry for a view of size w x h (same perspective as the
  // slot art: a face at z = 0.5 fills the view; cell at depth d spans
  // z = d + 0.5 .. d + 1.5).
  function frontFaceRect(depth, col, w, h) {
    var z = depth + 0.5, fx = w / 2, fy = h / 2;
    return { x: w / 2 + (col - 0.5) * fx / z, y: h / 2 - 0.5 * fy / z, w: fx / z, h: fy / z };
  }
  var sideX = function (col) { return col > 0 ? col - 0.5 : col + 0.5; };
  // Screen columns covered by the side face of the wall cell at (depth, col).
  function sideFaceSpan(depth, col, w, h) {
    var X = sideX(col), fx = w / 2;
    var a = w / 2 + X * fx / (depth + 0.5), b = w / 2 + X * fx / (depth + 1.5);
    return { x0: Math.min(a, b), x1: Math.max(a, b) };
  }
  // At screen column sx: the face's top/bottom, and u = which column of the
  // flat image belongs there (0..1). Seen from the corridor, a left wall runs
  // near -> far left to right; a right wall runs far -> near.
  function sideFaceAt(depth, col, w, h, sx) {
    var X = sideX(col), fx = w / 2, fy = h / 2;
    var z = X * fx / (sx - w / 2);
    var t = z - (depth + 0.5); // 0 at the near end, 1 at the far end
    return { u: col < 0 ? t : 1 - t, top: h / 2 - 0.5 * fy / z, bottom: h / 2 + 0.5 * fy / z };
  }

  // C16: the facing in the middle, with the directions to the left and right.
  function compassLabels(d) {
    return { left: NAMES[LEFT_OF[d]], center: NAMES[d], right: NAMES[RIGHT_OF[d]] };
  }

  // C23: "<name> [N|E|S|W]" from <FPWallSprite: ...> -> { name, face } (face 0 =
  // every face). A bad direction gives face 0 plus an error message.
  function parseWallSpriteTag(value) {
    var parts = String(value).trim().split(/\s+/);
    var out = { name: parts[0], face: 0 };
    if (parts.length > 1) {
      var dir = DIR[parts[1].toUpperCase()];
      if (dir) out.face = dir;
      else out.error = 'Unknown wall face "' + parts[1] + '" in <FPWallSprite: ' + value + '>; use N, E, S or W. Drawn on every face.';
    }
    return out;
  }

  // Value of <Tag: value> in a list of comment lines, or null. Case-insensitive.
  function readTag(lines, tag) {
    var re = new RegExp('<' + tag + ':\\s*([^>]*?)\\s*>', 'i');
    for (var i = 0; i < lines.length; i++) {
      var m = re.exec(lines[i]);
      if (m) return m[1];
    }
    return null;
  }

  function themeFromNote(note) {
    var m = typeof note === 'string' && /<FPTheme:\s*([^>\s]+)\s*>/i.exec(note);
    return m ? m[1] : 'default';
  }

  // load(name) -> bitmap-like { isReady(), isError() }; warn(name) on first error.
  function createThemeCache(load, warn) {
    var bitmaps = {};
    var warned = {};
    var get = function (name) {
      if (!bitmaps[name]) bitmaps[name] = load(name);
      return bitmaps[name];
    };
    return {
      preload: function (names) { names.forEach(get); },
      // true when every image has either loaded or failed.
      isReady: function (names) {
        return names.every(function (n) { var b = get(n); return b.isReady() || b.isError(); });
      },
      // The bitmap, or null if it is missing (warned once) or still loading.
      usable: function (name) {
        var b = get(name);
        if (b.isError()) {
          if (!warned[name]) { warned[name] = true; warn(name); }
          return null;
        }
        return b.isReady() ? b : null;
      },
    };
  }

  // C18/C19: how one automap cell is drawn: 'unseen' | 'wall' | 'door' |
  // 'seen' (floor known but not walked) | 'visited' | 'locked' (a locked
  // door, locks spec L9).
  function automapCellStyle(cell, state, locked) {
    if (state === MAPSTATE.UNSEEN) return 'unseen';
    if (cell === CELL.WALL) return 'wall';
    if (cell === CELL.DOOR) return locked ? 'locked' : 'door';
    return state === MAPSTATE.VISITED ? 'visited' : 'seen';
  }

  // Top-left map cell of a size x size minimap centred on (x, y).
  function minimapOrigin(x, y, size) {
    var half = Math.floor(size / 2);
    return { x: x - half, y: y - half };
  }

  //---------------------------------------------------------------------------
  // Locks and signals (specs/dungeon-locks.md)
  //---------------------------------------------------------------------------
  var SIGNAL_RE = /^[A-Za-z0-9_]+$/;
  function isSignalName(name) { return typeof name === 'string' && SIGNAL_RE.test(name); }
  // 's12' -> 12 (game switch alias); anything else -> 0.
  function switchOfSignal(name) {
    var m = /^s(\d+)$/.exec(name);
    return m ? Number(m[1]) : 0;
  }
  var DIR_OF_LETTER = { N: 8, E: 6, S: 2, W: 4 };
  var words = function (v) { return v.split(/\s+/).filter(Boolean); };

  // Reads <FPLock ...> tags from comment lines (all of them combine, L4).
  // -> { lock: { needs, key: { itemId, consume } | null, shortcut, message } | null, errors }
  function parseLockTags(lines) {
    var errors = [];
    var lock = { needs: [], key: null, shortcut: null, message: null };
    var found = false, bad = false;
    var re = /<FPLock(?:\s+([A-Za-z]+)\s*:\s*([^>]*?))?\s*>/gi;
    for (var i = 0; i < lines.length; i++) {
      var m;
      re.lastIndex = 0;
      while ((m = re.exec(lines[i]))) {
        found = true;
        var kind = (m[1] || '').toLowerCase(), value = (m[2] || '').trim();
        if (kind === 'needs' && value) {
          words(value).forEach(function (n) {
            if (!isSignalName(n)) errors.push('Bad signal name "' + n + '" in <FPLock needs>; use letters, digits and _.');
            lock.needs.push(n);
          });
        } else if (kind === 'key' && /^\d+(\s+consume)?$/i.test(value)) {
          var parts = words(value);
          lock.key = { itemId: Number(parts[0]), consume: parts.length > 1 };
        } else if (kind === 'shortcut' && DIR_OF_LETTER[value.toUpperCase()]) {
          lock.shortcut = DIR_OF_LETTER[value.toUpperCase()];
        } else if (kind === 'message' && value) {
          lock.message = value;
        } else {
          errors.push('Unknown or empty lock tag "' + m[0] + '"; lock ignored.');
          bad = true;
        }
      }
    }
    if (!found || bad) return { lock: null, errors: errors };
    if (lock.shortcut && (lock.needs.length || lock.key)) {
      errors.push('<FPLock shortcut> cannot be combined with needs or key; acting as shortcut only.');
      lock.needs = [];
      lock.key = null;
    }
    return { lock: lock, errors: errors };
  }

  // Reads <FPTrigger: a b> tags (L10). -> { names, errors }
  function parseTriggerTags(lines) {
    var names = [], errors = [];
    var re = /<FPTrigger:\s*([^>]*?)\s*>/gi;
    for (var i = 0; i < lines.length; i++) {
      var m;
      re.lastIndex = 0;
      while ((m = re.exec(lines[i]))) {
        words(m[1]).forEach(function (n) {
          if (isSignalName(n)) names.push(n);
          else errors.push('Bad signal name "' + n + '" in <FPTrigger>; use letters, digits and _.');
        });
      }
    }
    return { names: names, errors: errors };
  }

  // L2-L7. context: { hasSignal(name), hasItem(id), itemName(id) -> name|null,
  //   moveDir, via: 'move' (default) | 'ok',
  //   messages: { locked, oneSide, usedKey, useKey ('%1' = item name) } }
  // A key part never opens on 'move' (L5); on 'ok' with the key held and all
  // else met, the result has askKey: { itemId, consume, prompt, used } (L15).
  // -> { open, unlockNow, consumeItem (item id or 0), message (text or null), error }
  function evaluateLock(lock, context) {
    var msgs = context.messages || {};
    var shut = function (text, error) {
      var r = { open: false, unlockNow: false, consumeItem: 0, message: text };
      if (error) r.error = error;
      return r;
    };
    if (lock.shortcut) {
      if (context.moveDir !== lock.shortcut) return shut(msgs.oneSide || null);
      return { open: true, unlockNow: true, consumeItem: 0, message: null };
    }
    var lockedText = lock.message || msgs.locked || null;
    for (var i = 0; i < lock.needs.length; i++) {
      if (!isSignalName(lock.needs[i]) || !context.hasSignal(lock.needs[i])) return shut(lockedText);
    }
    if (lock.key) {
      var name = context.itemName(lock.key.itemId);
      if (name === null || name === undefined) {
        return shut(lockedText, 'Lock key item ' + lock.key.itemId + ' does not exist in the database.');
      }
      // L5: walking in never uses a key. L15: OK asks first.
      if (context.via !== 'ok' || !context.hasItem(lock.key.itemId)) return shut(lockedText);
      var ask = shut(null);
      ask.askKey = {
        itemId: lock.key.itemId,
        consume: lock.key.consume,
        prompt: (msgs.useKey || '%1?').replace('%1', name),
        used: msgs.usedKey ? msgs.usedKey.replace('%1', name) : null,
      };
      return ask;
    }
    return { open: true, unlockNow: true, consumeItem: 0, message: null };
  }

  // L13: locks that a signal alone can open (needs only, all on).
  function isRemoteUnlockable(lock, hasSignal) {
    if (lock.shortcut || lock.key || !lock.needs.length) return false;
    return lock.needs.every(function (n) { return isSignalName(n) && hasSignal(n); });
  }

  // L10-L12, L14. data = the saved object (mutated). isSwitchOn(id) for sN.
  function createSignalStore(data, isSwitchOn) {
    return {
      has: function (name) {
        var sw = switchOfSignal(name);
        if (sw) return !!isSwitchOn(sw);
        return isSignalName(name) && data[name] === true;
      },
      // true if the signal was newly turned on.
      fire: function (name) {
        if (!isSignalName(name)) throw new Error('Bad signal name "' + name + '"; use letters, digits and _.');
        if (switchOfSignal(name)) throw new Error('"' + name + '" names game switch ' + switchOfSignal(name) + '; turn it on with Control Switches instead.');
        if (data[name] === true) return false;
        data[name] = true;
        return true;
      },
    };
  }

  // L8: doors unlocked for good, keyed "mapId:eventId". data is mutated.
  function createUnlockStore(data) {
    var key = function (mapId, eventId) { return mapId + ':' + eventId; };
    return {
      isUnlocked: function (mapId, eventId) { return data[key(mapId, eventId)] === true; },
      unlock: function (mapId, eventId) {
        if (data[key(mapId, eventId)] === true) return false;
        data[key(mapId, eventId)] = true;
        return true;
      },
    };
  }

  return {
    isSignalName: isSignalName,
    switchOfSignal: switchOfSignal,
    parseLockTags: parseLockTags,
    parseTriggerTags: parseTriggerTags,
    evaluateLock: evaluateLock,
    isRemoteUnlockable: isRemoteUnlockable,
    createSignalStore: createSignalStore,
    createUnlockStore: createUnlockStore,
    automapCellStyle: automapCellStyle,
    minimapOrigin: minimapOrigin,
    VIEW_SLOTS: VIEW_SLOTS,
    viewDrawList: viewDrawList,
    themeFromNote: themeFromNote,
    billboardScale: billboardScale,
    billboardAnchor: billboardAnchor,
    compassLabels: compassLabels,
    frontFaceRect: frontFaceRect,
    sideFaceSpan: sideFaceSpan,
    sideFaceAt: sideFaceAt,
    readTag: readTag,
    parseWallSpriteTag: parseWallSpriteTag,
    createThemeCache: createThemeCache,
    CELL: CELL,
    DIR: DIR,
    MAPSTATE: MAPSTATE,
    isDungeonNote: isDungeonNote,
    createGrid: createGrid,
    facingName: facingName,
    offset: offset,
    turnLeft: turnLeft,
    turnRight: turnRight,
    reverse: reverse,
    resolveMove: resolveMove,
    createInputBuffer: createInputBuffer,
    clampStepTime: clampStepTime,
    createAutomap: createAutomap,
    automapFromSave: automapFromSave,
    createAutomapStore: createAutomapStore,
  };
});
