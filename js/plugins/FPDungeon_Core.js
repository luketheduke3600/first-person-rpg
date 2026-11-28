//=============================================================================
// FPDungeon_Core.js
//=============================================================================
/*:
 * @plugindesc [FPDungeon 2/2] First-person grid dungeons. Place below FPDungeon_Logic.
 * @author
 *
 * @param Wall Region
 * @type number
 * @min 1
 * @max 255
 * @desc Region ID painted on wall cells.
 * @default 1
 *
 * @param Door Region
 * @type number
 * @min 1
 * @max 255
 * @desc Region ID painted on door cells (doors sit in a 1-cell-thick wall).
 * @default 2
 *
 * @param Step Time
 * @type number
 * @min 0
 * @max 200
 * @desc Milliseconds per step or turn. 0 = instant. Max 200.
 * @default 120
 *
 * @param Bump SE
 * @type file
 * @dir audio/se/
 * @require 1
 * @desc Sound when walking into a wall. Leave empty for none.
 * @default Buzzer1
 *
 * @param Forward Key
 * @desc MV input symbol for stepping forward.
 * @default up
 *
 * @param Back Key
 * @desc MV input symbol for stepping back.
 * @default down
 *
 * @param Turn Left Key
 * @default left
 *
 * @param Turn Right Key
 * @default right
 *
 * @param Strafe Left Key
 * @desc Default pageup = Q key / L1.
 * @default pageup
 *
 * @param Strafe Right Key
 * @desc Default pagedown = W key / R1.
 * @default pagedown
 *
 * @param Map Key
 * @desc Opens the full-floor map. Default shift.
 * @default shift
 *
 * @param Minimap Position
 * @type select
 * @option top-right
 * @option top-left
 * @option bottom-right
 * @option bottom-left
 * @default top-right
 *
 * @param Minimap Size
 * @type number
 * @min 3
 * @max 15
 * @desc Cells across (odd numbers keep the player centred).
 * @default 7
 *
 * @param Locked Message
 * @desc Shown when a locked door won't open (unless it has <FPLock message>).
 * @default It's locked.
 *
 * @param One-Side Message
 * @desc Shown when a shortcut door is tried from the wrong side.
 * @default It won't open from this side.
 *
 * @param Remote Unlock Message
 * @desc Shown when a signal opens a door on this floor. Empty = no message.
 * @default Somewhere, a lock clicked open.
 *
 * @param Use Key Prompt
 * @desc Asked when OK is pressed at a locked door and the key is held. %1 = the key's name.
 * @default Use the %1?
 *
 * @param Yes Text
 * @desc Choice that uses the key.
 * @default Yes
 *
 * @param No Text
 * @desc Choice that keeps the door locked.
 * @default No
 *
 * @param Used Key Message
 * @desc Shown when a key opens a door. %1 = the key's name.
 * @default Used %1.
 *
 * @param Unlock SE
 * @type file
 * @dir audio/se/
 * @require 1
 * @desc Sound when a door unlocks. Empty = silent.
 * @default Open1
 *
 * @help
 * Spec: specs/dungeon-core.md
 *
 * Add <FPDungeon> to a map's note to play it in first person.
 * Paint walls with the Wall Region and doors with the Door Region.
 * Every other tile is floor. The map edge counts as a wall.
 *
 * Wall art comes from img/dungeon/<theme>/ (one full-screen PNG per view
 * slot). Pick a theme per map with <FPTheme: name> in the map note; without
 * it, "default" is used. Regenerate the placeholder theme with:
 *   node tools/make-placeholder-theme.js [themeName]
 *
 * Controls (defaults): Up/Down = step forward/back, Left/Right = turn,
 * Q/W = strafe, Shift = full map, Enter = interact, Esc = menu.
 *
 * Automap: a minimap in the corner fills in as you explore; Shift opens the
 * full floor map. Add <FPMapIcon: n> to an event page comment to show
 * IconSet icon n on the map once its cell has been visited.
 *
 * Wall objects: put an event ON a wall cell with <FPWallSprite: name> to draw
 * img/dungeon/<theme>/walls/name.png on that wall (e.g. stairs). Add the side
 * it is on, <FPWallSprite: lever_up W>, when the wall is open on more than
 * one side; it is then drawn and used only on that side. Press Enter
 * while facing it to start the event; walking into it just bumps.
 *
 * Locks (specs/dungeon-locks.md): put an event on a door cell with any of
 *   <FPLock needs: lever_a lever_b s12>   all signals on (sN = switch N ON)
 *   <FPLock key: 15>  /  <FPLock key: 15 consume>   used by pressing Enter
 *                                         at the door ("Use the ...?" Yes/No)
 *   <FPLock shortcut: N>                  opens when walked through heading N
 *   <FPLock message: Three seals bar the way.>
 * Fire signals with <FPTrigger: lever_a> in any event page (fires when the
 * page starts), the plugin command  FPD signal lever_a , or the script call
 * FPD.signal('lever_a'). Test them with FPD.hasSignal('lever_a').
 * Unlocked doors stay unlocked.
 *
 * Requires FPDungeon_Logic.js above this plugin.
 */
(function () {
  'use strict';

  var L = window.FPDLogic;
  if (!L) {
    throw new Error('FPDungeon_Core: FPDungeon_Logic.js is missing or listed below FPDungeon_Core in the Plugin Manager.');
  }

  //---------------------------------------------------------------------------
  // Parameters
  //---------------------------------------------------------------------------
  var P = PluginManager.parameters('FPDungeon_Core');
  var num = function (v, d) { var n = Number(v); return v === undefined || v === '' || isNaN(n) ? d : n; };
  var str = function (v, d) { return v === undefined ? d : String(v); };

  var CFG = {
    wallRegion: num(P['Wall Region'], 1),
    doorRegion: num(P['Door Region'], 2),
    stepMs: L.clampStepTime(P['Step Time'] === undefined ? 120 : P['Step Time']),
    bumpSe: str(P['Bump SE'], 'Buzzer1'),
    keys: {
      forward: str(P['Forward Key'], 'up'),
      back: str(P['Back Key'], 'down'),
      turnLeft: str(P['Turn Left Key'], 'left'),
      turnRight: str(P['Turn Right Key'], 'right'),
      strafeLeft: str(P['Strafe Left Key'], 'pageup'),
      strafeRight: str(P['Strafe Right Key'], 'pagedown'),
      map: str(P['Map Key'], 'shift'),
    },
    minimapPosition: str(P['Minimap Position'], 'top-right'),
    minimapSize: Math.max(3, Math.min(15, num(P['Minimap Size'], 7))) | 1, // odd
    lockedMessage: str(P['Locked Message'], "It's locked."),
    oneSideMessage: str(P['One-Side Message'], "It won't open from this side."),
    remoteUnlockMessage: str(P['Remote Unlock Message'], 'Somewhere, a lock clicked open.'),
    usedKeyMessage: str(P['Used Key Message'], 'Used %1.'),
    useKeyPrompt: str(P['Use Key Prompt'], 'Use the %1?'),
    yesText: str(P['Yes Text'], 'Yes'),
    noText: str(P['No Text'], 'No'),
    unlockSe: str(P['Unlock SE'], 'Open1'),
  };
  var MOVE_ACTIONS = ['forward', 'back', 'strafeLeft', 'strafeRight'];
  var TURN_ACTIONS = ['turnLeft', 'turnRight'];
  var ALL_ACTIONS = MOVE_ACTIONS.concat(TURN_ACTIONS);

  var stepFrames = function () { return Math.max(1, Math.round(CFG.stepMs * 60 / 1000)); };
  var isPlaytest = function () { return !!($gameTemp && $gameTemp.isPlaytest()); };
  var log = function (kind, msg) { if (isPlaytest()) console[kind]('[FPDungeon] ' + msg); };

  //---------------------------------------------------------------------------
  // Public API
  //---------------------------------------------------------------------------
  var FPD = window.FPD = window.FPD || {};
  FPD.Logic = L;
  FPD.config = CFG;

  // C1: first-person mode only on maps whose note has <FPDungeon>.
  FPD.isActive = function () {
    return !!(window.$dataMap && L.isDungeonNote($dataMap.note));
  };

  // The grid reads the live region layer. Cached per loaded map; never stored
  // on save-serialized objects (it holds functions).
  var gridCache = { data: null, grid: null };
  FPD.grid = function () {
    if (gridCache.data !== $dataMap) {
      gridCache.data = $dataMap;
      gridCache.grid = L.createGrid({
        width: $dataMap.width,
        height: $dataMap.height,
        regionAt: function (x, y) { return $gameMap.regionId(x, y); },
      }, CFG);
    }
    return gridCache.grid;
  };

  FPD.facingName = function () { return L.facingName($gamePlayer.direction()); };

  // Bumped by anything that changes what the view shows without moving the
  // player (e.g. a door unlocking), to force a redraw.
  FPD.viewVersion = 0;
  FPD.refreshView = function () { FPD.viewVersion++; };

  // C13/C14: slot images for a theme, from img/dungeon/<theme>/.
  // Loaded WITHOUT MV's retry loader: MV stops the game on a missing image,
  // but a missing slot must only be skipped (with one warning in test play).
  function loadOptionalBitmap(url) {
    var bitmap = Object.create(Bitmap.prototype);
    bitmap._defer = true;
    bitmap.initialize();
    bitmap._requestImage(url);        // no retry loader: a missing file -> 'error'
    bitmap._decodeAfterRequest = true; // decode as soon as it arrives
    return bitmap;
  }
  var themes = {};
  FPD.theme = function (name) {
    if (!themes[name]) {
      var folder = 'img/dungeon/' + encodeURIComponent(name) + '/';
      themes[name] = L.createThemeCache(
        function (slot) { return loadOptionalBitmap(folder + slot.split('/').map(encodeURIComponent).join('/') + '.png'); },
        function (slot) { log('warn', 'Missing view image ' + folder + slot + '.png (skipped)'); });
    }
    return themes[name];
  };

  // C15: billboard sprites. Event._fpdSprite is set from the active page.
  var visibleSpriteEvents = function () {
    return $gameMap.events().filter(function (e) { return e._fpdSprite && !e._erased; });
  };
  FPD.spritesAt = function (x, y) {
    return visibleSpriteEvents()
      .filter(function (e) { return e.x === x && e.y === y; })
      .map(function (e) { return e._fpdSprite; });
  };
  // C23: wall objects on the wall cell at (x, y).
  var wallObjectEvents = function (x, y) {
    return $gameMap.eventsXy(x, y).filter(function (e) { return e._fpdWallSprite && !e._erased; });
  };
  FPD.wallSpritesAt = function (x, y) {
    return wallObjectEvents(x, y).map(function (e) { return e._fpdWallSprite; });
  };
  // With the face each one is on (0 = every face), for the renderer.
  FPD.wallObjectsAt = function (x, y) {
    return wallObjectEvents(x, y).map(function (e) { return { name: e._fpdWallSprite, face: e._fpdWallFace || 0 }; });
  };

  // Changes whenever a billboard appears, moves, changes or disappears.
  FPD.spriteKey = function () {
    return $gameMap.events()
      .filter(function (e) { return (e._fpdSprite || e._fpdWallSprite) && !e._erased; })
      .map(function (e) { return e.eventId() + ':' + e.x + ':' + e.y + ':' + e._fpdSprite + ':' + e._fpdWallSprite + ':' + (e._fpdWallFace || 0); })
      .join('|') + '#' + lockedEvents().map(function (e) { return e.x + ':' + e.y; }).join('|');
  };

  //---------------------------------------------------------------------------
  // Locks and signals (specs/dungeon-locks.md). Both stores write straight
  // into $gameSystem, so they save with it; old saves start empty (L14).
  //---------------------------------------------------------------------------
  var signalStore = function () {
    if (!$gameSystem._fpdSignals) $gameSystem._fpdSignals = {};
    return L.createSignalStore($gameSystem._fpdSignals, function (id) { return $gameSwitches.value(id); });
  };
  var unlockStore = function () {
    if (!$gameSystem._fpdUnlocked) $gameSystem._fpdUnlocked = {};
    return L.createUnlockStore($gameSystem._fpdUnlocked);
  };
  var playSe = function (name) {
    if (name) AudioManager.playSe({ name: name, volume: 90, pitch: 100, pan: 0 });
  };

  FPD.hasSignal = function (name) { return signalStore().has(String(name)); };

  // L10-L13: true if the signal was newly turned on.
  FPD.signal = function (name) {
    var fired;
    try {
      fired = signalStore().fire(String(name));
    } catch (e) {
      log('error', e.message);
      return false;
    }
    if (fired && FPD.isActive()) FPD.unlockReady(true);
    return fired;
  };

  // Events on this map whose active page holds a lock that is still shut.
  var lockedEvents = function () {
    var store = unlockStore();
    var mapId = $gameMap.mapId();
    return $gameMap.events().filter(function (e) {
      return e._fpdLock && !e._erased && !store.isUnlocked(mapId, e.eventId());
    });
  };
  var lockedEventsAt = function (x, y) {
    return lockedEvents().filter(function (e) { return e.x === x && e.y === y; });
  };
  FPD.isLockedAt = function (x, y) { return lockedEventsAt(x, y).length > 0; };

  var unlockEvent = function (e) {
    unlockStore().unlock($gameMap.mapId(), e.eventId());
    FPD.refreshView();
  };

  // Unlock notices (SE + optional text) wait until no event is running and
  // no message is open, so they never mix into another message (L13, L15).
  var pendingNotices = [];
  var queueNotice = function (text) { pendingNotices.push({ text: text }); };
  var flushNotices = function () {
    if (!pendingNotices.length || $gameMap.isEventRunning() || $gameMessage.isBusy()) return;
    var n = pendingNotices.shift();
    playSe(CFG.unlockSe);
    if (n.text) $gameMessage.add(n.text);
  };

  // L13: opens every lock on this map that its signals alone now satisfy.
  // announce = true: SE + message once the running event is done; false
  // (map load): silent.
  FPD.unlockReady = function (announce) {
    var opened = lockedEvents().filter(function (e) {
      return L.isRemoteUnlockable(e._fpdLock, FPD.hasSignal);
    });
    opened.forEach(unlockEvent);
    if (opened.length && announce) queueNotice(CFG.remoteUnlockMessage);
    return opened.length;
  };

  var lockContext = function (moveDir, via) {
    return {
      moveDir: moveDir,
      via: via,
      hasSignal: FPD.hasSignal,
      hasItem: function (id) { return !!$dataItems[id] && $gameParty.hasItem($dataItems[id]); },
      itemName: function (id) { return $dataItems[id] ? $dataItems[id].name : null; },
      messages: {
        locked: CFG.lockedMessage, oneSide: CFG.oneSideMessage,
        usedKey: CFG.usedKeyMessage, useKey: CFG.useKeyPrompt,
      },
    };
  };
  var evaluateAt = function (x, y, d, via) {
    var events = lockedEventsAt(x, y);
    var results = events.map(function (e) {
      var r = L.evaluateLock(e._fpdLock, lockContext(d, via));
      if (r.error) log('error', 'Event ' + e.eventId() + ' at ' + x + ',' + y + ': ' + r.error);
      return r;
    });
    return { events: events, results: results };
  };

  // L5-L7: the player moves into the locked door at (x, y) heading moveDir.
  // Unlocks it (true) or shows why not (false; message only on a fresh press).
  // Key locks never open this way (L5): see FPD.useLockedDoor.
  FPD.tryUnlock = function (x, y, moveDir, explicit) {
    var at = evaluateAt(x, y, moveDir, 'move');
    var shut = at.results.filter(function (r) { return !r.open; })[0];
    if (shut) {
      if (explicit && shut.message) $gameMessage.add(shut.message);
      return false;
    }
    at.events.forEach(unlockEvent);
    playSe(CFG.unlockSe);
    return true;
  };

  // L15: OK pressed while facing the door at (x, y) (facing d). Returns true
  // if the lock answered (message or Yes/No question); false if the door is
  // not locked or would open by walking in, so OK goes on to normal events.
  FPD.useLockedDoor = function (x, y, d) {
    var at = evaluateAt(x, y, d, 'ok');
    if (!at.events.length) return false;
    var shut = at.results.filter(function (r) { return !r.open && !r.askKey; })[0];
    if (shut) {
      if (shut.message) $gameMessage.add(shut.message);
      return true;
    }
    var asks = at.results.filter(function (r) { return r.askKey; }).map(function (r) { return r.askKey; });
    if (!asks.length) return false;
    $gameMessage.add(asks[0].prompt);
    $gameMessage.setChoices([CFG.yesText, CFG.noText], 0, 1);
    $gameMessage.setChoiceCallback(function (n) {
      if (n !== 0) return;
      at.events.forEach(unlockEvent);
      asks.forEach(function (k) { if (k.consume) $gameParty.loseItem($dataItems[k.itemId], 1); });
      queueNotice(asks[0].used); // MV clears the message box after a choice
    });
    return true;
  };

  //---------------------------------------------------------------------------
  // Automap (C17, C20). The store holds functions, so it lives outside the
  // save data; $gameSystem._fpdAutomap holds its plain-data form.
  //---------------------------------------------------------------------------
  var automapStore = null;
  var lastRevealKey = '';
  FPD.automapVersion = 0; // bumped on every change, for redraws

  var getStore = function () {
    if (!automapStore) automapStore = L.createAutomapStore($gameSystem._fpdAutomap);
    return automapStore;
  };
  FPD.resetAutomapStore = function () {
    automapStore = null;
    lastRevealKey = '';
    FPD.automapVersion++;
  };
  FPD.automap = function () {
    return getStore().forMap($gameMap.mapId(), $dataMap.width, $dataMap.height);
  };
  FPD.beforeSave = function () {
    if (automapStore) $gameSystem._fpdAutomap = automapStore.toSave();
  };
  // Marks the player's cell visited (and its neighbours seen) once per arrival.
  FPD.revealHere = function () {
    var p = $gamePlayer;
    var key = $gameMap.mapId() + ':' + p.x + ':' + p.y;
    if (key === lastRevealKey) return;
    lastRevealKey = key;
    FPD.automap().visit(p.x, p.y);
    FPD.automapVersion++;
  };

  // Events with <FPMapIcon: n> whose cell has been visited.
  FPD.mapIcons = function () {
    var map = FPD.automap();
    return $gameMap.events()
      .filter(function (e) { return e._fpdMapIcon > 0 && !e._erased && map.get(e.x, e.y) === L.MAPSTATE.VISITED; })
      .map(function (e) { return { x: e.x, y: e.y, icon: e._fpdMapIcon }; });
  };

  // C19: the Full Map input opens the map only when the player could move.
  FPD.mapRequested = function () {
    return FPD.isActive() && Input.isTriggered(CFG.keys.map) &&
      $gamePlayer.canMove() && !$gamePlayer.fpdIsBusy();
  };

  var commentLines = function (list) {
    return (list || [])
      .filter(function (cmd) { return cmd.code === 108 || cmd.code === 408; })
      .map(function (cmd) { return String(cmd.parameters[0]); });
  };

  //---------------------------------------------------------------------------
  // Game_Event: read view tags from the active page
  //---------------------------------------------------------------------------
  var _Game_Event_setupPage = Game_Event.prototype.setupPage;
  Game_Event.prototype.setupPage = function () {
    _Game_Event_setupPage.call(this);
    var page = this._pageIndex >= 0 ? this.page() : null;
    var lines = page ? commentLines(page.list) : [];
    this._fpdSprite = L.readTag(lines, 'FPSprite');
    this._fpdMapIcon = Number(L.readTag(lines, 'FPMapIcon')) || 0;
    var wallTag = L.readTag(lines, 'FPWallSprite');
    var wall = wallTag ? L.parseWallSpriteTag(wallTag) : null;
    this._fpdWallSprite = wall ? wall.name : null;
    this._fpdWallFace = wall ? wall.face : 0;
    if (wall && wall.error) log('error', 'Event ' + this.eventId() + ' at ' + this.x + ',' + this.y + ': ' + wall.error);
    if (this._fpdWallSprite && FPD.isActive()) {
      var grid = FPD.grid();
      if (grid.cellAt(this.x, this.y) !== L.CELL.WALL) {
        log('error', 'Event ' + this.eventId() + ' at ' + this.x + ',' + this.y + ' has <FPWallSprite> but is not on a wall cell; ignored.');
        this._fpdWallSprite = null;
      } else if (!this._fpdWallFace) {
        // C23: with no face set, it shows on every open side of the wall.
        var self = this;
        var open = [8, 6, 2, 4].filter(function (d) {
          var o = L.offset(d);
          return grid.cellAt(self.x + o.dx, self.y + o.dy) !== L.CELL.WALL;
        });
        if (open.length > 1) {
          log('warn', 'Event ' + this.eventId() + ' at ' + this.x + ',' + this.y + ': <FPWallSprite: ' + wallTag +
            '> shows on ' + open.length + ' sides of its wall. Add the side, e.g. <FPWallSprite: ' + wallTag + ' ' +
            L.facingName(open[0]) + '>.');
        }
      }
    }
    var where = 'Event ' + this.eventId() + ' at ' + this.x + ',' + this.y + ': ';
    var lockTags = L.parseLockTags(lines);
    lockTags.errors.forEach(function (e) { log('error', where + e); });
    this._fpdLock = lockTags.lock;
    if (this._fpdLock && FPD.isActive() && FPD.grid().cellAt(this.x, this.y) !== L.CELL.DOOR) {
      log('error', where + 'has <FPLock> but is not on a door cell; ignored.');
      this._fpdLock = null;
    }
    var triggerTags = L.parseTriggerTags(lines);
    triggerTags.errors.forEach(function (e) { log('error', where + e); });
    this._fpdTriggers = triggerTags.names;
  };

  //---------------------------------------------------------------------------
  // Game_Interpreter: triggers (L10) and the plugin command (L11)
  //---------------------------------------------------------------------------
  // Every way an event page starts (OK, touch, autorun, parallel) sets up an
  // interpreter with that page's list.
  var _Game_Interpreter_setup = Game_Interpreter.prototype.setup;
  Game_Interpreter.prototype.setup = function (list, eventId) {
    _Game_Interpreter_setup.call(this, list, eventId);
    if (!eventId || this._mapId !== $gameMap.mapId()) return;
    var ev = $gameMap.event(eventId);
    if (ev && ev._fpdTriggers && ev._fpdTriggers.length && ev.list() === list) {
      ev._fpdTriggers.forEach(function (n) { FPD.signal(n); });
    }
  };

  var _Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
  Game_Interpreter.prototype.pluginCommand = function (command, args) {
    _Game_Interpreter_pluginCommand.call(this, command, args);
    if (command !== 'FPD') return;
    if (args[0] === 'signal' && args.length > 1) {
      args.slice(1).forEach(function (n) { FPD.signal(n); });
    } else {
      log('error', 'Unknown plugin command: FPD ' + args.join(' ') + '. Use: FPD signal <name>');
    }
  };

  //---------------------------------------------------------------------------
  // Game_Map
  //---------------------------------------------------------------------------
  var _Game_Map_setup = Game_Map.prototype.setup;
  Game_Map.prototype.setup = function (mapId) {
    _Game_Map_setup.call(this, mapId);
    pendingNotices = [];
    if (FPD.isActive()) FPD.unlockReady(false); // L13: other floors' signals
    if (FPD.isActive() && $dataMap.scrollType) {
      log('warn', 'Map ' + mapId + ' is set to loop. Looping is not supported on <FPDungeon> maps; the edges act as walls.');
    }
  };

  var _Game_Map_update = Game_Map.prototype.update;
  Game_Map.prototype.update = function (sceneActive) {
    _Game_Map_update.call(this, sceneActive);
    if (FPD.isActive()) flushNotices();
  };

  //---------------------------------------------------------------------------
  // Game_Player: grid movement (C4-C10)
  //---------------------------------------------------------------------------
  var inputBuffer = L.createInputBuffer();

  var firstAction = function (actions, test) {
    for (var i = 0; i < actions.length; i++) {
      if (test(CFG.keys[actions[i]])) return actions[i];
    }
    return null;
  };
  var triggeredAction = function () {
    return firstAction(ALL_ACTIONS, function (s) { return Input.isTriggered(s); });
  };
  var heldAction = function () {
    return firstAction(MOVE_ACTIONS, function (s) { return Input.isPressed(s); }) ||
      firstAction(TURN_ACTIONS, function (s) { return Input.isRepeated(s); });
  };

  var _Game_Player_initMembers = Game_Player.prototype.initMembers;
  Game_Player.prototype.initMembers = function () {
    _Game_Player_initMembers.call(this);
    this.fpdClearMotion();
  };

  Game_Player.prototype.fpdClearMotion = function () {
    this._fpdPath = [];
    this._fpdMoveDir = 0;
    this._fpdDist = 0;
    this._fpdTurnFrames = 0;
  };

  Game_Player.prototype.fpdIsBusy = function () {
    return this.isMoving() || (this._fpdTurnFrames || 0) > 0 || (this._fpdPath && this._fpdPath.length > 0);
  };

  var _Game_Player_update = Game_Player.prototype.update;
  Game_Player.prototype.update = function (sceneActive) {
    if (this._fpdTurnFrames > 0) this._fpdTurnFrames--;
    _Game_Player_update.call(this, sceneActive);
    if (FPD.isActive()) FPD.revealHere();
  };

  var _Game_Player_moveByInput = Game_Player.prototype.moveByInput;
  Game_Player.prototype.moveByInput = function () {
    if (!FPD.isActive()) {
      _Game_Player_moveByInput.call(this);
      return;
    }
    $gameTemp.clearDestination(); // no click-to-move in first person
    if (!this.canMove()) {
      inputBuffer.clear();
      return;
    }
    if (this.fpdIsBusy()) {
      var queued = triggeredAction();
      if (queued) inputBuffer.push(queued); // C9: at most one buffered action
      return;
    }
    var action = inputBuffer.take() || triggeredAction();
    var explicit = !!action;
    if (!action) action = heldAction();
    if (action) this.fpdAct(action, explicit);
  };

  // explicit = a fresh press (or buffered one) rather than a held key; only
  // fresh presses play the bump SE, so holding against a wall is silent.
  Game_Player.prototype.fpdAct = function (action, explicit) {
    var self = this;
    // Lock events never block as characters: the lock decides (locks L1).
    var blocked = function (x, y) {
      return $gameMap.eventsXyNt(x, y).some(function (e) { return e.isNormalPriority() && !e._fpdLock; }) ||
        self.isCollidedWithVehicles(x, y);
    };
    var pos = { x: this.x, y: this.y, d: this.direction() };
    var r = L.resolveMove(FPD.grid(), pos, action, blocked, FPD.isLockedAt);
    if (r.locked && FPD.tryUnlock(r.locked.x, r.locked.y, r.moveDir, explicit)) {
      r = L.resolveMove(FPD.grid(), pos, action, blocked, FPD.isLockedAt); // L5: on through
    }
    if (r.error) log('error', r.error);

    if (TURN_ACTIONS.indexOf(action) >= 0) {
      this.setDirection(r.d);
      this._fpdTurnFrames = stepFrames();
      return;
    }
    if (!r.moved) {
      if (r.bump && explicit && CFG.bumpSe) {
        AudioManager.playSe({ name: CFG.bumpSe, volume: 90, pitch: 100, pan: 0 });
      }
      // MV: bumping fires Event Touch -- except wall objects, which only OK uses (C24).
      if (r.bump && !this.fpdHasWallObjects(r.moveDir)) this.checkEventTriggerTouchFront(r.moveDir);
      return;
    }
    this._fpdPath = r.path.slice();
    this._fpdMoveDir = r.moveDir;
    // A door pass covers 2 cells in one step's time (C8, C9).
    this._fpdDist = 1 / Math.max(1, Math.round(stepFrames() / r.path.length));
    this.fpdStepNext();
  };

  // C24: wall objects start only through fpdStartWallObjects (OK, right
  // side). MV's own checks (OK in front, touch on bump) skip them.
  var _Game_Player_startMapEvent = Game_Player.prototype.startMapEvent;
  Game_Player.prototype.startMapEvent = function (x, y, triggers, normal) {
    if (!FPD.isActive()) return _Game_Player_startMapEvent.call(this, x, y, triggers, normal);
    if ($gameMap.isEventRunning()) return;
    $gameMap.eventsXy(x, y).forEach(function (event) {
      if (!event._fpdWallSprite && event.isTriggerIn(triggers) && event.isNormalPriority() === normal) event.start();
    });
  };

  // C24: wall objects on the wall in direction d, on the face toward the
  // player (or on every face).
  Game_Player.prototype.fpdWallObjectsToward = function (d) {
    var face = this.reverseDir(d);
    return wallObjectEvents($gameMap.roundXWithDirection(this.x, d), $gameMap.roundYWithDirection(this.y, d))
      .filter(function (e) { return !e._fpdWallFace || e._fpdWallFace === face; });
  };
  Game_Player.prototype.fpdHasWallObjects = function (d) {
    return this.fpdWallObjectsToward(d).length > 0;
  };
  // Starts them (OK button only). True if any.
  Game_Player.prototype.fpdStartWallObjects = function (d) {
    var events = this.fpdWallObjectsToward(d);
    events.forEach(function (e) { e.start(); });
    return events.length > 0;
  };

  // Moves into the next path cell without turning. Steps are counted once,
  // on the last cell, so a door pass is a single step (C8).
  Game_Player.prototype.fpdStepNext = function () {
    var c = this._fpdPath.shift();
    var back = this.reverseDir(this._fpdMoveDir);
    this._x = c.x;
    this._y = c.y;
    this._realX = $gameMap.xWithDirection(c.x, back);
    this._realY = $gameMap.yWithDirection(c.y, back);
    this.setMovementSuccess(true);
    if (this._fpdPath.length === 0) this.increaseSteps();
  };

  var _Game_Player_updateNonmoving = Game_Player.prototype.updateNonmoving;
  Game_Player.prototype.updateNonmoving = function (wasMoving) {
    if (FPD.isActive() && this._fpdPath && this._fpdPath.length > 0) {
      this.fpdStepNext(); // mid-door: no touch events or encounter tick here
      return;
    }
    this._fpdDist = 0;
    _Game_Player_updateNonmoving.call(this, wasMoving);
  };

  // C21: OK checks the facing cell first (what the player is looking at),
  // then the cell they stand on. Trigger types, priorities and counters
  // follow MV's own rules (checkEventTriggerThere / checkEventTriggerHere).
  var _Game_Player_triggerButtonAction = Game_Player.prototype.triggerButtonAction;
  Game_Player.prototype.triggerButtonAction = function () {
    if (!FPD.isActive()) return _Game_Player_triggerButtonAction.call(this);
    if (Input.isTriggered('ok')) {
      if (this.getOnOffVehicle()) return true;
      // L15 (locks): a locked door answers OK itself (message or "Use the key?").
      var d = this.direction();
      if (FPD.useLockedDoor($gameMap.roundXWithDirection(this.x, d), $gameMap.roundYWithDirection(this.y, d), d)) return true;
      this.checkEventTriggerThere([0, 1, 2]);
      if ($gameMap.setupStartingEvent()) return true;
      // C24: wall objects respond to OK whatever their priority.
      if (this.fpdStartWallObjects(this.direction()) && $gameMap.setupStartingEvent()) return true;
      this.checkEventTriggerHere([0]);
      if ($gameMap.setupStartingEvent()) return true;
    }
    return false;
  };

  var _Game_Player_distancePerFrame = Game_Player.prototype.distancePerFrame;
  Game_Player.prototype.distancePerFrame = function () {
    if (this._fpdDist && FPD.isActive()) return this._fpdDist;
    return _Game_Player_distancePerFrame.call(this);
  };

  // C22: MV already keeps the facing when the transfer direction is "Retain"
  // (direction 0). We only reset motion and check the landing cell.
  var _Game_Player_performTransfer = Game_Player.prototype.performTransfer;
  Game_Player.prototype.performTransfer = function () {
    var transferring = this.isTransferring();
    _Game_Player_performTransfer.call(this);
    if (!transferring) return;
    this.fpdClearMotion();
    inputBuffer.clear();
    if (FPD.isActive() && FPD.grid().cellAt(this.x, this.y) !== L.CELL.FLOOR) {
      log('error', 'Player was transferred onto a wall or door cell at ' + this.x + ',' + this.y +
        ' on map ' + $gameMap.mapId() + '. Place transfers on floor cells.');
    }
    if (FPD.isActive()) FPD.revealHere();
  };

  //---------------------------------------------------------------------------
  // Spriteset_Map: replace the top-down view (C11)
  //---------------------------------------------------------------------------
  function Sprite_FPDView() {
    this.initialize.apply(this, arguments);
  }
  Sprite_FPDView.prototype = Object.create(Sprite.prototype);
  Sprite_FPDView.prototype.constructor = Sprite_FPDView;

  Sprite_FPDView.prototype.initialize = function () {
    Sprite.prototype.initialize.call(this);
    this.bitmap = new Bitmap(Graphics.width, Graphics.height);
    this._theme = FPD.theme(L.themeFromNote($dataMap.note));
    this._theme.preload(L.VIEW_SLOTS);
    this._stateKey = '';
    this._list = [];
    this._dirty = true;
  };

  Sprite_FPDView.prototype.update = function () {
    Sprite.prototype.update.call(this);
    var p = $gamePlayer;
    var key = [p.x, p.y, p.direction(), FPD.viewVersion, FPD.spriteKey()].join(',');
    if (key !== this._stateKey) {
      this._stateKey = key;
      this._list = L.viewDrawList(FPD.grid(), p.x, p.y, p.direction(), FPD.spritesAt, FPD.wallObjectsAt, FPD.isLockedAt);
      this._names = this._list.map(imageName);
      this._dirty = true;
    }
    // Draw only once every image has loaded (or failed), so a view never
    // appears half-built.
    if (this._dirty && this._theme.isReady(this._names)) {
      this._dirty = false;
      this.redraw();
    }
  };

  // Draw-list entry -> image path inside the theme folder.
  var imageName = function (entry) {
    if (typeof entry === 'string') return entry;
    return entry.wall ? 'walls/' + entry.wall : 'sprites/' + entry.sprite;
  };

  // C13: stack full-screen slot images, farthest first. Art made at another
  // resolution is scaled to the view. C15: billboards are drawn at their
  // authored size at depth 1, scaled down with distance, standing on the floor.
  var ART_WIDTH = 816; // slot art and billboard art are authored for an 816-wide view
  Sprite_FPDView.prototype.redraw = function () {
    var b = this.bitmap;
    b.clear();
    for (var i = 0; i < this._list.length; i++) {
      var entry = this._list[i];
      var src = this._theme.usable(this._names[i]);
      if (!src) continue;
      if (typeof entry === 'string') {
        b.blt(src, 0, 0, src.width, src.height, 0, 0, b.width, b.height);
      } else if (entry.wall) {
        drawWallObject(b, src, entry);
      } else {
        var s = L.billboardScale(entry.depth) * (b.width / ART_WIDTH);
        var a = L.billboardAnchor(entry.depth, entry.col, b.width, b.height);
        var w = src.width * s, h = src.height * s;
        b.blt(src, 0, 0, src.width, src.height, Math.round(a.x - w / 2), Math.round(a.y - h), Math.round(w), Math.round(h));
      }
    }
  };

  // C23: a flat image stretched onto a wall face. Side faces are drawn as
  // 2-px vertical strips, each scaled to the wall's height at that column,
  // which gives correct perspective without slanted art.
  var STRIP = 2;
  function drawWallObject(b, src, entry) {
    if (entry.face === 'front') {
      var r = L.frontFaceRect(entry.depth, entry.col, b.width, b.height);
      b.blt(src, 0, 0, src.width, src.height, Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h));
      return;
    }
    var span = L.sideFaceSpan(entry.depth, entry.col, b.width, b.height);
    var x0 = Math.max(0, Math.floor(span.x0)), x1 = Math.min(b.width, Math.ceil(span.x1));
    for (var sx = x0; sx < x1; sx += STRIP) {
      var at = L.sideFaceAt(entry.depth, entry.col, b.width, b.height, sx + STRIP / 2);
      var u = Math.max(0, Math.min(0.999, at.u));
      var srcX = Math.floor(u * src.width);
      b.blt(src, srcX, 0, 1, src.height, sx, Math.round(at.top), STRIP, Math.round(at.bottom - at.top));
    }
  }

  window.Sprite_FPDView = Sprite_FPDView;

  //---------------------------------------------------------------------------
  // Sprite_FPDCompass (C16): facing in the middle, neighbours either side.
  //---------------------------------------------------------------------------
  function Sprite_FPDCompass() {
    this.initialize.apply(this, arguments);
  }
  Sprite_FPDCompass.prototype = Object.create(Sprite.prototype);
  Sprite_FPDCompass.prototype.constructor = Sprite_FPDCompass;

  Sprite_FPDCompass.prototype.initialize = function () {
    Sprite.prototype.initialize.call(this);
    this.bitmap = new Bitmap(168, 48);
    this.x = Math.round((Graphics.width - this.bitmap.width) / 2);
    this.y = 8;
    this._facing = 0;
  };

  Sprite_FPDCompass.prototype.update = function () {
    Sprite.prototype.update.call(this);
    var d = $gamePlayer.direction();
    if (d !== this._facing) {
      this._facing = d;
      this.redraw();
    }
  };

  Sprite_FPDCompass.prototype.redraw = function () {
    var b = this.bitmap;
    var labels = L.compassLabels(this._facing);
    b.clear();
    b.fillRect(0, 0, b.width, b.height, 'rgba(0, 0, 0, 0.55)');
    b.fillRect(0, b.height - 3, b.width, 3, 'rgba(255, 255, 255, 0.25)');
    b.fillRect(b.width / 2 - 1, b.height - 9, 2, 9, '#ffd060');
    b.fontSize = 18;
    b.textColor = '#a0a0b0';
    b.drawText(labels.left, 4, 6, 40, 32, 'left');
    b.drawText(labels.right, b.width - 44, 6, 40, 32, 'right');
    b.fontSize = 30;
    b.textColor = '#ffffff';
    b.drawText(labels.center, 0, 4, b.width, 36, 'center');
  };

  window.Sprite_FPDCompass = Sprite_FPDCompass;

  var _Spriteset_Map_createLowerLayer = Spriteset_Map.prototype.createLowerLayer;
  Spriteset_Map.prototype.createLowerLayer = function () {
    _Spriteset_Map_createLowerLayer.call(this);
    if (!FPD.isActive()) return;
    this._fpdView = new Sprite_FPDView();
    // Directly above the tilemap, so weather, pictures and screen tint still draw on top.
    var i = this._baseSprite.children.indexOf(this._tilemap);
    this._baseSprite.addChildAt(this._fpdView, i + 1);
    this._characterSprites.forEach(function (s) { s.hide(); });
    // HUD: above weather, below pictures and screen fades (upper layer).
    this._fpdCompass = new Sprite_FPDCompass();
    this.addChild(this._fpdCompass);
    this._fpdMinimap = new Sprite_FPDMinimap();
    this.addChild(this._fpdMinimap);
  };

  var _Spriteset_Map_update = Spriteset_Map.prototype.update;
  Spriteset_Map.prototype.update = function () {
    _Spriteset_Map_update.call(this);
    if (!this._fpdView) return;
    this._tilemap.visible = false;
    this._parallax.visible = false;
    if (this._shadowSprite) this._shadowSprite.visible = false;
    if (this._destinationSprite) this._destinationSprite.visible = false;
  };
  //---------------------------------------------------------------------------
  // Automap drawing, shared by the minimap and the full map
  //---------------------------------------------------------------------------
  var MAP_COLORS = { wall: '#80808f', door: '#c88a48', locked: '#d84040', seen: '#34384a', visited: '#5d7fa6' };

  // Draws map cells (mx0, my0)..(mx0+cols-1, my0+rows-1) at (ox, oy).
  function drawAutomapCells(b, ox, oy, px, mx0, my0, cols, rows) {
    var grid = FPD.grid();
    var map = FPD.automap();
    var gap = px >= 8 ? 1 : 0;
    for (var j = 0; j < rows; j++) {
      for (var i = 0; i < cols; i++) {
        var cell = grid.cellAt(mx0 + i, my0 + j);
        var locked = cell === L.CELL.DOOR && FPD.isLockedAt(mx0 + i, my0 + j);
        var style = L.automapCellStyle(cell, map.get(mx0 + i, my0 + j), locked);
        if (style === 'unseen') continue;
        b.fillRect(ox + i * px, oy + j * px, px - gap, px - gap, MAP_COLORS[style]);
        if (style === 'locked') drawLockMark(b, ox + i * px, oy + j * px, px - gap);
      }
    }
    var iconSet = ImageManager.loadSystem('IconSet');
    FPD.mapIcons().forEach(function (ic) {
      var i = ic.x - mx0, j = ic.y - my0;
      if (i < 0 || j < 0 || i >= cols || j >= rows) return;
      var sw = Window_Base._iconWidth, sh = Window_Base._iconHeight;
      b.blt(iconSet, (ic.icon % 16) * sw, Math.floor(ic.icon / 16) * sh, sw, sh, ox + i * px, oy + j * px, px - gap, px - gap);
    });
  }

  // L9: a small padlock (shackle + body) on a locked door's map cell.
  function drawLockMark(b, x, y, px) {
    if (px < 6) return;
    var u = px / 8;
    var dark = '#401010';
    b.fillRect(x + 2.5 * u, y + 1.5 * u, 3 * u, u, dark);
    b.fillRect(x + 2.5 * u, y + 1.5 * u, u, 2.5 * u, dark);
    b.fillRect(x + 4.5 * u, y + 1.5 * u, u, 2.5 * u, dark);
    b.fillRect(x + 1.5 * u, y + 3.5 * u, 5 * u, 3.5 * u, '#ffd060');
    b.fillRect(x + 3.5 * u, y + 4.5 * u, u, 1.5 * u, dark);
  }

  // Player arrow pointing in the facing direction, inside a px-sized cell at (x, y).
  function drawPlayerArrow(b, x, y, px, d) {
    var ctx = b._context;
    var c = px / 2, r = px * 0.42;
    var ang = { 8: 0, 6: Math.PI / 2, 2: Math.PI, 4: -Math.PI / 2 }[d];
    ctx.save();
    ctx.translate(x + c, y + c);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.8, r);
    ctx.lineTo(0, r * 0.45);
    ctx.lineTo(-r * 0.8, r);
    ctx.closePath();
    ctx.fillStyle = '#ffd060';
    ctx.fill();
    ctx.restore();
    b._setDirty();
  }

  //---------------------------------------------------------------------------
  // Sprite_FPDMinimap (C18)
  //---------------------------------------------------------------------------
  function Sprite_FPDMinimap() {
    this.initialize.apply(this, arguments);
  }
  Sprite_FPDMinimap.prototype = Object.create(Sprite.prototype);
  Sprite_FPDMinimap.prototype.constructor = Sprite_FPDMinimap;

  var MINIMAP_CELL = 14, MINIMAP_PAD = 4, MINIMAP_MARGIN = 8;

  Sprite_FPDMinimap.prototype.initialize = function () {
    Sprite.prototype.initialize.call(this);
    var size = CFG.minimapSize * MINIMAP_CELL + MINIMAP_PAD * 2;
    this.bitmap = new Bitmap(size, size);
    var pos = CFG.minimapPosition;
    this.x = pos.indexOf('left') >= 0 ? MINIMAP_MARGIN : Graphics.width - size - MINIMAP_MARGIN;
    this.y = pos.indexOf('bottom') >= 0 ? Graphics.height - size - MINIMAP_MARGIN : MINIMAP_MARGIN;
    this._iconSet = ImageManager.loadSystem('IconSet');
    this._key = '';
  };

  Sprite_FPDMinimap.prototype.update = function () {
    Sprite.prototype.update.call(this);
    var p = $gamePlayer;
    var key = [p.x, p.y, p.direction(), FPD.automapVersion, JSON.stringify(FPD.mapIcons())].join('|');
    if (key !== this._key && this._iconSet.isReady()) {
      this._key = key;
      this.redraw();
    }
  };

  Sprite_FPDMinimap.prototype.redraw = function () {
    var b = this.bitmap;
    var n = CFG.minimapSize;
    var o = L.minimapOrigin($gamePlayer.x, $gamePlayer.y, n);
    b.clear();
    b.fillRect(0, 0, b.width, b.height, 'rgba(0, 0, 0, 0.55)');
    drawAutomapCells(b, MINIMAP_PAD, MINIMAP_PAD, MINIMAP_CELL, o.x, o.y, n, n);
    var mid = MINIMAP_PAD + Math.floor(n / 2) * MINIMAP_CELL;
    drawPlayerArrow(b, mid, mid, MINIMAP_CELL, $gamePlayer.direction());
  };

  window.Sprite_FPDMinimap = Sprite_FPDMinimap;

  //---------------------------------------------------------------------------
  // Scene_FPDMap (C19): the whole floor. Pauses the game like MV's menu.
  //---------------------------------------------------------------------------
  function Scene_FPDMap() {
    this.initialize.apply(this, arguments);
  }
  Scene_FPDMap.prototype = Object.create(Scene_MenuBase.prototype);
  Scene_FPDMap.prototype.constructor = Scene_FPDMap;

  Scene_FPDMap.prototype.create = function () {
    Scene_MenuBase.prototype.create.call(this);
    ImageManager.loadSystem('IconSet'); // the scene starts once it has loaded
    this._mapSprite = new Sprite(new Bitmap(Graphics.width, Graphics.height));
    this.addChild(this._mapSprite);
  };

  Scene_FPDMap.prototype.start = function () {
    Scene_MenuBase.prototype.start.call(this);
    this.redraw();
  };

  Scene_FPDMap.prototype.redraw = function () {
    var b = this._mapSprite.bitmap;
    var w = $dataMap.width, h = $dataMap.height;
    var top = 64, bottom = 56;
    var px = Math.max(4, Math.min(32, Math.floor(Math.min((b.width - 48) / w, (b.height - top - bottom) / h))));
    var ox = Math.floor((b.width - w * px) / 2);
    var oy = top + Math.floor((b.height - top - bottom - h * px) / 2);
    b.clear();
    b.fillRect(ox - 6, oy - 6, w * px + 12, h * px + 12, 'rgba(0, 0, 0, 0.7)');
    drawAutomapCells(b, ox, oy, px, 0, 0, w, h);
    drawPlayerArrow(b, ox + $gamePlayer.x * px, oy + $gamePlayer.y * px, px, $gamePlayer.direction());
    b.fontSize = 28;
    b.textColor = '#ffffff';
    b.drawText($gameMap.displayName() || ('Map ' + $gameMap.mapId()), 0, 16, b.width, 36, 'center');
    b.fontSize = 20;
    b.drawText('X ' + $gamePlayer.x + '   Y ' + $gamePlayer.y + '   Facing ' + FPD.facingName(),
      0, b.height - 48, b.width, 28, 'center');
    b.fontSize = 16;
    b.textColor = '#a0a0b0';
    b.drawText('Shift / Esc: close', 0, b.height - 24, b.width - 12, 20, 'right');
  };

  Scene_FPDMap.prototype.update = function () {
    Scene_MenuBase.prototype.update.call(this);
    if (Input.isTriggered('cancel') || Input.isTriggered(CFG.keys.map) || TouchInput.isCancelled()) {
      SoundManager.playCancel();
      this.popScene();
    }
  };

  window.Scene_FPDMap = Scene_FPDMap;

  var _Scene_Map_updateScene = Scene_Map.prototype.updateScene;
  Scene_Map.prototype.updateScene = function () {
    _Scene_Map_updateScene.call(this);
    if (!SceneManager.isSceneChanging() && FPD.mapRequested()) {
      SoundManager.playOk();
      SceneManager.push(Scene_FPDMap);
    }
  };

  //---------------------------------------------------------------------------
  // Save data (C20)
  //---------------------------------------------------------------------------
  var _DataManager_setupNewGame = DataManager.setupNewGame;
  DataManager.setupNewGame = function () {
    _DataManager_setupNewGame.call(this);
    FPD.resetAutomapStore();
  };

  var _DataManager_makeSaveContents = DataManager.makeSaveContents;
  DataManager.makeSaveContents = function () {
    FPD.beforeSave();
    return _DataManager_makeSaveContents.call(this);
  };

  var _DataManager_extractSaveContents = DataManager.extractSaveContents;
  DataManager.extractSaveContents = function (contents) {
    _DataManager_extractSaveContents.call(this, contents);
    FPD.resetAutomapStore();
  };
})();
