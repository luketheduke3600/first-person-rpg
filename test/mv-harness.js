'use strict';
// Loads RPG Maker MV's real game objects (js/rpg_objects.js) plus our plugins
// into an isolated VM context, with small stubs for the rendering, audio and
// input layers. Lets us test plugin glue against MV's actual Game_Player /
// Game_Map code without launching NW.js.
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// rpg_core.js lines before `function Utils()` are plain JS extensions
// (Math.randomInt, Number.prototype.clamp, ...) with no PIXI dependency.
const CORE_PRELUDE = (() => {
  const src = read('js/rpg_core.js');
  return src.slice(0, src.indexOf('function Utils()'));
})();
const OBJECTS = read('js/rpg_objects.js');
const PLUGINS = ['FPDungeon_Logic', 'FPDungeon_Core'];

function makeInput() {
  const pressed = new Set();
  const triggered = new Set();
  return {
    pressed, triggered,
    isPressed: (s) => pressed.has(s),
    isTriggered: (s) => triggered.has(s),
    isRepeated: (s) => triggered.has(s),
    dir4: 0,
    update() { triggered.clear(); },
    // helpers for tests
    tap(sym) { triggered.add(sym); },
    hold(sym) { pressed.add(sym); triggered.add(sym); },
    release(sym) { pressed.delete(sym); },
  };
}

// map: { width, height, regions: [[...row]], note, events, encounterStep }
function makeDataMap(map) {
  const { width, height } = map;
  const data = new Array(width * height * 6).fill(0);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data[(5 * height + y) * width + x] = map.regions[y][x];
  }
  return {
    width, height, data,
    note: map.note || '',
    tilesetId: 1,
    scrollType: map.scrollType || 0,
    encounterStep: map.encounterStep || 30,
    encounterList: [],
    parallaxName: '', parallaxLoopX: false, parallaxLoopY: false, parallaxSx: 0, parallaxSy: 0, parallaxShow: false,
    battleback1Name: '', battleback2Name: '',
    autoplayBgm: false, autoplayBgs: false, disableDashing: false,
    events: [null].concat(map.events || []),
    meta: {},
  };
}

// Builds a minimal event: one page, no image, blocking if priority 1.
function makeEvent(id, x, y, opts = {}) {
  return {
    id, x, y, name: 'EV' + id, note: '', meta: {},
    pages: [{
      conditions: {
        actorId: 1, actorValid: false, itemId: 1, itemValid: false, selfSwitchCh: 'A', selfSwitchValid: false,
        switch1Id: 1, switch1Valid: false, switch2Id: 1, switch2Valid: false, variableId: 1, variableValid: false, variableValue: 0,
      },
      image: { tileId: 0, characterName: '', direction: 2, pattern: 0, characterIndex: 0 },
      moveType: 0, moveSpeed: 3, moveFrequency: 3,
      moveRoute: { list: [{ code: 0, parameters: [] }], repeat: true, skippable: false, wait: false },
      walkAnime: true, stepAnime: false, directionFix: false, through: false,
      priorityType: opts.priorityType === undefined ? 1 : opts.priorityType,
      trigger: opts.trigger || 0,
      list: (opts.list || []).concat([{ code: 0, indent: 0, parameters: [] }]),
    }],
  };
}

function createMv({ maps, startMap, start, params = {}, playtest = true }) {
  const input = makeInput();
  const audio = { se: [], playSe(se) { this.se.push(se.name); } };
  const logs = { warn: [], error: [] };

  const ctx = {
    console: {
      log() {}, info() {},
      warn: (...a) => logs.warn.push(a.join(' ')),
      error: (...a) => logs.error.push(a.join(' ')),
    },
    btoa, atob, Uint8Array,
    Input: input,
    TouchInput: { isTriggered: () => false, isPressed: () => false, isCancelled: () => false },
    AudioManager: audio,
    SoundManager: new Proxy({}, { get: () => () => {} }),
    ImageManager: {
      isObjectCharacter: (n) => /^[!$]*!/.test(n),
      isBigCharacter: (n) => /^[!$]*\$/.test(n),
      isZeroParallax: (n) => n.charAt(0) === '!',
      requestCharacter() {}, requestFace() {}, requestPicture() {},
    },
    Utils: { isOptionValid: (o) => o === 'test' && playtest, RPGMAKER_VERSION: '1.6.2', isMobileDevice: () => false },
    Graphics: { width: 816, height: 624, frameCount: 0, boxWidth: 816, boxHeight: 624 },
    PluginManager: { parameters: (name) => (name === 'FPDungeon_Core' ? params : {}) },
    // Rendering classes our plugin extends; real ones need PIXI.
    Sprite: function () {},
    Bitmap: function () {},
    Spriteset_Map: function () {},
    Scene_Map: function () {},
    Scene_MenuBase: function () {},
    DataManager: { isMapLoaded: () => true },
    ConfigManager: { alwaysDash: false },
    SceneManager: { isSceneChanging: () => false },
  };
  ctx.window = ctx;
  // Item kinds for Game_Party.gainItem / numItems.
  ctx.DataManager.isItem = (it) => !!it && ctx.$dataItems.includes(it);
  ctx.DataManager.isWeapon = (it) => !!it && ctx.$dataWeapons.includes(it);
  ctx.DataManager.isArmor = (it) => !!it && ctx.$dataArmors.includes(it);
  ctx.DataManager.isSkill = () => false;
  ctx.Spriteset_Map.prototype.createLowerLayer = function () {};
  ctx.Spriteset_Map.prototype.update = function () {};
  vm.createContext(ctx);

  vm.runInContext(CORE_PRELUDE, ctx, { filename: 'rpg_core.js' });
  vm.runInContext(OBJECTS, ctx, { filename: 'rpg_objects.js' });
  for (const p of PLUGINS) {
    vm.runInContext(read(`js/plugins/${p}.js`), ctx, { filename: `${p}.js` });
  }

  vm.runInContext(`
    $dataSystem = {
      optTransparent: true, optFollowers: false, partyMembers: [], startMapId: 1, startX: 0, startY: 0,
      boat: { bgm: {}, characterName: '', characterIndex: 0, startMapId: 0, startX: 0, startY: 0 },
      ship: { bgm: {}, characterName: '', characterIndex: 0, startMapId: 0, startX: 0, startY: 0 },
      airship: { bgm: {}, characterName: '', characterIndex: 0, startMapId: 0, startX: 0, startY: 0 },
      switches: new Array(101).fill(""), variables: new Array(101).fill(""), locale: 'en_US',
    };
    $dataTilesets = [null, { flags: new Array(8192).fill(0), mode: 1, tilesetNames: [] }];
    $dataCommonEvents = [null];
    $testEvent = null;
    $dataActors = [null]; $dataClasses = [null]; $dataStates = [null]; $dataItems = [null];
    $dataWeapons = [null]; $dataArmors = [null]; $dataTroops = [null]; $dataSkills = [null]; $dataEnemies = [null];
    $gameTemp = new Game_Temp(); $gameSystem = new Game_System(); $gameScreen = new Game_Screen();
    $gameTimer = new Game_Timer(); $gameMessage = new Game_Message(); $gameSwitches = new Game_Switches();
    $gameVariables = new Game_Variables(); $gameSelfSwitches = new Game_SelfSwitches(); $gameActors = new Game_Actors();
    $gameParty = new Game_Party(); $gameTroop = new Game_Troop(); $gameMap = new Game_Map(); $gamePlayer = new Game_Player();
  `, ctx);

  const run = (code) => vm.runInContext(code, ctx);

  const mv = {
    ctx, input, audio, logs, run,
    // Values copied out of the VM (arrays/objects from another realm fail deepStrictEqual).
    json: (code) => JSON.parse(run(`JSON.stringify(${code})`)),
    get player() { return ctx.$gamePlayer; },
    get map() { return ctx.$gameMap; },
    // Loads a map the way MV does on transfer: set $dataMap, then performTransfer.
    transfer(mapId, x, y, d = 0) {
      ctx.$dataMap = makeDataMap(maps[mapId]);
      ctx.$gamePlayer.reserveTransfer(mapId, x, y, d, 0);
      ctx.$gamePlayer.performTransfer();
    },
    // One game frame, in Scene_Map.updateMain order.
    frame() {
      ctx.$gameMap.update(true);
      ctx.$gamePlayer.update(true);
      input.update();
      ctx.Graphics.frameCount++;
    },
    frames(n) { for (let i = 0; i < n; i++) mv.frame(); },
    pos() { return [ctx.$gamePlayer.x, ctx.$gamePlayer.y, ctx.$gamePlayer.direction()]; },
  };
  mv.transfer(startMap, start[0], start[1], start[2] || 8);
  return mv;
}

module.exports = { createMv, makeEvent };
