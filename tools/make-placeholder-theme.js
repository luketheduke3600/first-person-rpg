#!/usr/bin/env node
'use strict';
// Writes the placeholder theme: one PNG per view slot.
//   node tools/make-placeholder-theme.js [themeName] [palette]
// themeName defaults to "default"; palette defaults to the theme name when a
// palette of that name exists (default, cave), else "default".
// Output: img/dungeon/<theme>/<slot>.png
const fs = require('node:fs');
const path = require('node:path');
const art = require('./lib/placeholder-art.js');

const theme = process.argv[2] || 'default';
if (!/^[A-Za-z0-9_-]+$/.test(theme)) throw new Error('Theme name may only use letters, digits, _ and -');
art.setPalette(process.argv[3] || (art.PALETTES[theme] ? theme : 'default'));
const outDir = path.join(__dirname, '..', 'img', 'dungeon', theme);
fs.mkdirSync(outDir, { recursive: true });

let bytes = 0;
for (const slot of art.SLOTS) {
  const png = art.encodePng(art.drawSlot(slot));
  fs.writeFileSync(path.join(outDir, slot + '.png'), png);
  bytes += png.length;
}
fs.mkdirSync(path.join(outDir, 'sprites'), { recursive: true });
for (const name of art.SPRITES) {
  const png = art.encodePng(art.drawSprite(name));
  fs.writeFileSync(path.join(outDir, 'sprites', name + '.png'), png);
  bytes += png.length;
}
fs.mkdirSync(path.join(outDir, 'walls'), { recursive: true });
for (const name of art.WALL_SPRITES) {
  const png = art.encodePng(art.drawWallSprite(name));
  fs.writeFileSync(path.join(outDir, 'walls', name + '.png'), png);
  bytes += png.length;
}
console.log(`Wrote ${art.SLOTS.length} slot images, ${art.WALL_SPRITES.length} wall objects and ${art.SPRITES.length} sprites (${Math.round(bytes / 1024)} KB) to ${path.relative(process.cwd(), outDir)}`);
