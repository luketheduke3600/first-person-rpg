#!/usr/bin/env node
'use strict';
// Renders what the player would see, without launching MV, using the same
// draw list as the game and the placeholder slot art.
//   node tools/preview-view.js <mapId> <x> <y> <N|E|S|W> <out.png>
const fs = require('node:fs');
const path = require('node:path');
const L = require('../js/plugins/FPDungeon_Logic.js');
const art = require('./lib/placeholder-art.js');

const [mapId, x, y, facing, out] = process.argv.slice(2);
if (!out) {
  console.error('usage: node tools/preview-view.js <mapId> <x> <y> <N|E|S|W> <out.png>');
  process.exit(2);
}
const root = path.join(__dirname, '..');
const map = JSON.parse(fs.readFileSync(path.join(root, 'data', `Map${String(mapId).padStart(3, '0')}.json`), 'utf8'));
const grid = L.createGrid({
  width: map.width,
  height: map.height,
  regionAt: (cx, cy) => map.data[(5 * map.height + cy) * map.width + cx],
}, { wallRegion: 1, doorRegion: 2 });

// Billboards (<FPSprite>) and wall objects (<FPWallSprite>) from each event's
// FIRST page (previews ignore page conditions).
const spriteTable = {};
const wallTable = {};
for (const ev of map.events) {
  if (!ev) continue;
  const lines = ev.pages[0].list.filter((c) => c.code === 108 || c.code === 408).map((c) => String(c.parameters[0]));
  const name = L.readTag(lines, 'FPSprite');
  if (name) (spriteTable[`${ev.x},${ev.y}`] = spriteTable[`${ev.x},${ev.y}`] || []).push(name);
  const wallTag = L.readTag(lines, 'FPWallSprite');
  if (wallTag) (wallTable[`${ev.x},${ev.y}`] = wallTable[`${ev.x},${ev.y}`] || []).push(L.parseWallSpriteTag(wallTag));
}
// Use the theme palette when the placeholder generator knows it.
const theme = L.themeFromNote(map.note);
art.setPalette(art.PALETTES[theme] ? theme : "default");
// Locked doors: first-page <FPLock> on a door cell (previews ignore unlocks).
const lockTable = {};
for (const ev of map.events) {
  if (!ev) continue;
  const lines = ev.pages[0].list.filter((c) => c.code === 108 || c.code === 408).map((c) => String(c.parameters[0]));
  if (L.parseLockTags(lines).lock && grid.cellAt(ev.x, ev.y) === L.CELL.DOOR) lockTable[`${ev.x},${ev.y}`] = true;
}
const list = L.viewDrawList(grid, +x, +y, L.DIR[facing], (cx, cy) => spriteTable[`${cx},${cy}`] || [], (cx, cy) => wallTable[`${cx},${cy}`] || [], (cx, cy) => !!lockTable[`${cx},${cy}`]);
const img = art.createImage();
for (const entry of list) {
  if (typeof entry === 'string') { art.composite(img, art.drawSlot(entry)); continue; }
  if (entry.wall) {
    const src = art.drawWallSprite(entry.wall);
    if (entry.face === 'front') {
      const r = L.frontFaceRect(entry.depth, entry.col, art.W, art.H);
      art.compositeScaled(img, src, Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h));
    } else {
      const span = L.sideFaceSpan(entry.depth, entry.col, art.W, art.H);
      for (let sx = Math.max(0, Math.floor(span.x0)); sx < Math.min(art.W, Math.ceil(span.x1)); sx += 2) {
        const at = L.sideFaceAt(entry.depth, entry.col, art.W, art.H, sx + 1);
        const srcX = Math.floor(Math.max(0, Math.min(0.999, at.u)) * src.w);
        art.compositeColumn(img, src, srcX, sx, Math.round(at.top), 2, Math.round(at.bottom - at.top));
      }
    }
    continue;
  }
  const src = art.drawSprite(entry.sprite);
  const s = L.billboardScale(entry.depth);
  const a = L.billboardAnchor(entry.depth, entry.col, art.W, art.H);
  const w = Math.round(src.w * s), h = Math.round(src.h * s);
  art.compositeScaled(img, src, Math.round(a.x - w / 2), Math.round(a.y - h), w, h);
}
fs.writeFileSync(out, art.encodePng(img));
console.log(`${list.length} entries: ${list.map((e) => (typeof e === 'string' ? e : e.wall ? `[wall:${e.wall}/${e.face}@d${e.depth}c${e.col}]` : `[${e.sprite}@d${e.depth}c${e.col}]`)).join(' ')}`);
