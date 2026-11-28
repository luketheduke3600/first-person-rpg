'use strict';
// Placeholder art for the first-person view: draws every slot image from one
// shared perspective, so artists have a correct template to paint over.
// No dependencies: a tiny polygon rasterizer and PNG encoder.
const zlib = require('node:zlib');
const L = require('../../js/plugins/FPDungeon_Logic.js');

const W = 816, H = 624;          // MV default screen size (spec: Interfaces)
const CX = W / 2, CY = H / 2;
const FX = W / 2, FY = H / 2;    // a cell face at z = 0.5 fills the screen

// 3D: X = right, Y = up (floor -0.5, ceiling 0.5), z = forward from the eye.
// Cell at depth d spans z in [d + 0.5, d + 1.5].
const project = ([x, y, z]) => [CX + (x * FX) / z, CY - (y * FY) / z];

function createImage(w = W, h = H) {
  return { w, h, px: new Uint8Array(w * h * 4) };
}

// Convex polygon fill (scanline), opaque.
function fillPoly(img, pts, [r, g, b]) {
  const ys = pts.map((p) => p[1]);
  const y0 = Math.max(0, Math.floor(Math.min(...ys)));
  const y1 = Math.min(img.h - 1, Math.ceil(Math.max(...ys)));
  for (let y = y0; y <= y1; y++) {
    const sy = y + 0.5;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) {
        const x = ax + ((sy - ay) / (by - ay)) * (bx - ax);
        lo = Math.min(lo, x); hi = Math.max(hi, x);
      }
    }
    if (lo > hi) continue;
    const xa = Math.max(0, Math.round(lo)), xb = Math.min(img.w - 1, Math.round(hi) - 1);
    for (let x = xa; x <= xb; x++) {
      const i = (y * img.w + x) * 4;
      img.px[i] = r; img.px[i + 1] = g; img.px[i + 2] = b; img.px[i + 3] = 255;
    }
  }
}

// A face is P(u, v) -> 3D point, u/v in [0, 1]; v = 0 at the top.
const quad = (img, P, u0, u1, v0, v1, color) =>
  fillPoly(img, [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)].map(project), color);

const fog = (z) => Math.max(0.12, 1 - (z - 0.5) / 4.2);
const shade = (rgb, k) => rgb.map((c) => Math.round(c * k));

// Colour palettes, one per placeholder theme.
const PALETTES = {
  default: {
    stone: [128, 126, 140], mortar: [52, 50, 60], ceiling: [44, 42, 58], floor: [62, 56, 48],
    floorLine: [92, 84, 72], ceilingLine: [64, 62, 82],
  },
  cave: {
    stone: [132, 104, 76], mortar: [56, 40, 28], ceiling: [40, 32, 26], floor: [70, 56, 40],
    floorLine: [104, 84, 60], ceilingLine: [66, 52, 40],
  },
};
let PAL = PALETTES.default;
function setPalette(name) {
  if (!PALETTES[name]) throw new Error('Unknown palette "' + name + '". Known: ' + Object.keys(PALETTES).join(', '));
  PAL = PALETTES[name];
}
const WOOD = [150, 98, 54];
const WOOD_DARK = [70, 44, 24];
const IRON = [60, 60, 66];

function drawWallFace(img, P, zMid, side, door) {
  const k = fog(zMid) * (side ? 0.72 : 1);
  const e = 0.025;
  quad(img, P, 0, 1, 0, 1, shade(PAL.mortar, k));
  // Bricks: 4 rows, staggered.
  const rows = 4;
  for (let r = 0; r < rows; r++) {
    const v0 = r / rows + e / 2, v1 = (r + 1) / rows - e / 2;
    const cuts = r % 2 === 0 ? [0, 0.5, 1] : [0, 0.25, 0.75, 1];
    for (let i = 0; i < cuts.length - 1; i++) {
      const u0 = cuts[i] + (i === 0 ? e : e / 2), u1 = cuts[i + 1] - (i === cuts.length - 2 ? e : e / 2);
      const tint = 0.9 + 0.1 * (((r * 7 + i * 3) % 5) / 4);
      quad(img, P, u0, u1, v0, v1, shade(PAL.stone, k * tint));
    }
  }
  if (door) {
    // Door: frame, planks, handle. Opening = u 0.25..0.75, v 0.25..1.
    quad(img, P, 0.22, 0.78, 0.22, 1, shade(WOOD_DARK, k));
    quad(img, P, 0.26, 0.74, 0.26, 1, shade(WOOD, k));
    for (const u of [0.38, 0.5, 0.62]) quad(img, P, u - 0.006, u + 0.006, 0.26, 1, shade(WOOD_DARK, k));
    quad(img, P, 0.64, 0.69, 0.6, 0.66, shade(IRON, k * 1.4));
  }
}

// Lock decal (locks spec L9): an iron bar across the door and a brass
// padlock, on the same face geometry as the door slot; transparent elsewhere.
const BRASS = [214, 172, 64];
function drawLockDecal(img, P, zMid, side) {
  const k = fog(zMid) * (side ? 0.72 : 1);
  quad(img, P, 0.24, 0.76, 0.52, 0.6, shade(IRON, k * 1.2));
  quad(img, P, 0.455, 0.475, 0.4, 0.56, shade(IRON, k * 1.6));
  quad(img, P, 0.525, 0.545, 0.4, 0.56, shade(IRON, k * 1.6));
  quad(img, P, 0.455, 0.545, 0.38, 0.41, shade(IRON, k * 1.6));
  quad(img, P, 0.43, 0.57, 0.5, 0.68, shade(BRASS, k));
  quad(img, P, 0.49, 0.51, 0.56, 0.63, shade(WOOD_DARK, k));
}

function drawSlot(name) {
  const img = createImage();
  if (name === 'back') return drawBack(img);
  let m;
  if ((m = /^lock_front_d(\d)$/.exec(name))) {
    const z = +m[1] + 0.5;
    drawLockDecal(img, (u, v) => [-0.5 + u, 0.5 - v, z], z, false);
    return img;
  }
  if ((m = /^lock_side_d(\d)_([LR])$/.exec(name))) {
    const c = m[2] === 'L' ? -1 : 1, x = c > 0 ? 0.5 : -0.5, z0 = +m[1] + 0.5;
    drawLockDecal(img, (u, v) => [x, 0.5 - v, z0 + u], z0 + 0.5, true);
    return img;
  }
  if ((m = /^(door_)?front_d(\d)_x(-?\d)$/.exec(name))) {
    const d = +m[2], c = +m[3], z = d + 0.5;
    const P = (u, v) => [c - 0.5 + u, 0.5 - v, z];
    drawWallFace(img, P, z, false, !!m[1]);
  } else if ((m = /^side_d(\d)_x(-?\d)$/.exec(name)) || (m = /^door_side_d(\d)_([LR])$/.exec(name))) {
    const d = +m[1];
    const c = m[2] === 'L' ? -1 : m[2] === 'R' ? 1 : +m[2];
    const x = c > 0 ? c - 0.5 : c + 0.5;
    const z0 = d + 0.5;
    const P = (u, v) => [x, 0.5 - v, z0 + u];
    drawWallFace(img, P, z0 + 0.5, true, name.startsWith('door_'));
  } else {
    throw new Error('Unknown slot: ' + name);
  }
  return img;
}

// Floor and ceiling with grid lines fading into the dark.
function drawBack(img) {
  for (let y = 0; y < H; y++) {
    const t = Math.abs(y - CY) / CY; // 0 at horizon, 1 at edge
    const base = y < CY ? PAL.ceiling : PAL.floor;
    const c = shade(base, Math.pow(t, 1.4));
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      img.px[i] = c[0]; img.px[i + 1] = c[1]; img.px[i + 2] = c[2]; img.px[i + 3] = 255;
    }
  }
  for (const [Y, base] of [[-0.5, PAL.floorLine], [0.5, PAL.ceilingLine]]) {
    const plane = (X, z) => [X, Y, z];
    for (let z = 1.5; z <= 4.5; z += 1) {
      const P = (u, v) => plane(-3 + 6 * u, z - 0.008 + 0.016 * v);
      quad(img, P, 0, 1, 0, 1, shade(base, fog(z)));
    }
    for (const X of [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5]) {
      for (let z = 0.5; z < 4.5; z += 0.5) {
        const P = (u, v) => plane(X - 0.008 + 0.016 * u, z + 0.5 * v);
        quad(img, P, 0, 1, 0, 1, shade(base, fog(z + 0.25)));
      }
    }
  }
  return img;
}

// --- Billboard sprites (authored at depth-1 size) ---------------------------
const SPRITES = ['chest', 'chest_open', 'stairs_down', 'stairs_up'];
const rect = (img, x, y, w, h, c) => fillPoly(img, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], c);

// Billboards are drawn at half size, then doubled: the art is authored for a
// cell 408 px wide at depth 1 (core C15).
function drawSprite(name) {
  const small = drawSpriteHalf(name);
  const img = createImage(small.w * 2, small.h * 2);
  return compositeScaled(img, small, 0, 0, img.w, img.h);
}

function drawSpriteHalf(name) {
  if (name === 'stairs_down' || name === 'stairs_up') return drawStairs(name === 'stairs_up');
  const img = createImage(132, 100);
  const OUT = [40, 24, 12], BODY = [150, 92, 44], LID = [176, 112, 56], GOLD = [222, 182, 70], DARK = [24, 14, 8];
  // shadow on the floor
  fillPoly(img, [[10, 96], [122, 96], [112, 100], [20, 100]], [0, 0, 0]);
  rect(img, 10, 44, 112, 54, OUT);           // body outline
  rect(img, 14, 48, 104, 46, BODY);
  for (const y of [62, 78]) rect(img, 14, y, 104, 2, OUT); // planks
  if (name === 'chest') {
    rect(img, 8, 14, 116, 34, OUT);          // lid
    rect(img, 12, 18, 108, 26, LID);
    rect(img, 60, 14, 12, 84, GOLD);         // band
    rect(img, 58, 40, 16, 18, OUT);
    rect(img, 61, 43, 10, 12, GOLD);         // lock
    rect(img, 65, 47, 2, 5, DARK);
  } else if (name === 'chest_open') {
    rect(img, 8, 0, 116, 26, OUT);           // lid tipped back
    rect(img, 12, 4, 108, 18, LID);
    rect(img, 14, 30, 104, 18, DARK);        // empty inside
    rect(img, 10, 26, 112, 4, OUT);
    rect(img, 60, 48, 12, 50, GOLD);
  } else {
    throw new Error('Unknown sprite: ' + name);
  }
  return img;
}

// Stairs: a frame with steps. Up = lit steps rising away; down = steps into a dark hole.
function drawStairs(up) {
  // Fills one cell at depth 1: about 204 x 156 px in the 816x624 view.
  const img = createImage(200, 156);
  const FRAME = [70, 66, 80], STEP = up ? [150, 146, 160] : [96, 92, 106], EDGE = [40, 38, 48];
  rect(img, 0, 0, 200, 156, FRAME);
  rect(img, 8, 8, 184, 148, up ? [30, 30, 40] : [6, 6, 10]);
  const steps = 6;
  for (let i = 0; i < steps; i++) {
    // Up: steps narrow and rise away. Down: steps drop away into the dark.
    const t = i / steps;
    const w = 184 * (1 - t * 0.55);
    const x = 8 + (184 - w) / 2;
    const y = up ? 156 - (i + 1) * 22 : 60 + i * 15;
    const h = up ? 20 : 12;
    rect(img, x, y, w, h, up ? STEP : STEP.map((c) => Math.round(c * (1 - t))));
    rect(img, x, y, w, 3, EDGE);
  }
  return img;
}

// --- Wall objects (C23): flat 272x208 images = a depth-1 front face ------------
const WALL_SPRITES = ['stairs_down', 'stairs_up', 'lever_up', 'lever_down'];

// Lever (locks spec): an iron plate with a handle pointing up or down.
function drawLever(up) {
  const img = createImage(272, 208);
  const PLATE = [70, 70, 78], PLATE_DARK = [36, 36, 42], HANDLE = [150, 110, 60], KNOB = [214, 60, 50];
  rect(img, 112, 74, 48, 64, PLATE_DARK);
  rect(img, 116, 78, 40, 56, PLATE);
  rect(img, 128, 100, 16, 12, PLATE_DARK); // pivot
  if (up) {
    rect(img, 132, 50, 8, 56, HANDLE);
    rect(img, 126, 40, 20, 16, KNOB);
  } else {
    rect(img, 132, 106, 8, 56, HANDLE);
    rect(img, 126, 156, 20, 16, KNOB);
  }
  return img;
}

// A stone archway in the middle of the face; transparent elsewhere so the
// theme's wall shows around it.
function drawWallSprite(name) {
  if (!WALL_SPRITES.includes(name)) throw new Error('Unknown wall sprite: ' + name);
  if (name.startsWith('lever_')) return drawLever(name === 'lever_up');
  const up = name === 'stairs_up';
  const img = createImage(272, 208);
  const FRAME = [96, 92, 104], FRAME_DARK = [44, 42, 50];
  // frame: outer, then inner opening reaching the floor
  rect(img, 70, 30, 132, 178, FRAME_DARK);
  rect(img, 74, 34, 124, 174, FRAME);
  rect(img, 86, 46, 100, 162, up ? [26, 26, 34] : [4, 4, 8]);
  const steps = 7;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const w = 100 * (1 - t * 0.5);
    const x = 86 + (100 - w) / 2;
    if (up) {
      // rising away: lit, narrowing toward the top
      const y = 208 - (i + 1) * 22;
      rect(img, x, y, w, 20, [158 - i * 10, 154 - i * 10, 168 - i * 10]);
      rect(img, x, y, w, 3, FRAME_DARK);
    } else {
      // dropping away into the dark
      const y = 120 + i * 12;
      const k = 1 - t;
      rect(img, x, y, w, 10, [Math.round(120 * k), Math.round(116 * k), Math.round(130 * k)]);
      rect(img, x, y, w, 2, FRAME_DARK);
    }
  }
  return img;
}

// One source column (srcX) stretched into a dw x dh box (for side-face strips).
function compositeColumn(dst, src, srcX, dx, dy, dw, dh) {
  for (let y = 0; y < dh; y++) {
    const ty = Math.round(dy + y);
    if (ty < 0 || ty >= dst.h) continue;
    const sy = Math.min(src.h - 1, Math.floor((y * src.h) / dh));
    const si = (sy * src.w + srcX) * 4;
    if (!src.px[si + 3]) continue;
    for (let x = 0; x < dw; x++) {
      const tx = Math.round(dx + x);
      if (tx < 0 || tx >= dst.w) continue;
      const di = (ty * dst.w + tx) * 4;
      dst.px[di] = src.px[si]; dst.px[di + 1] = src.px[si + 1]; dst.px[di + 2] = src.px[si + 2]; dst.px[di + 3] = 255;
    }
  }
  return dst;
}

// Nearest-neighbour scaled composite (for previews).
function compositeScaled(dst, src, dx, dy, dw, dh) {
  for (let y = 0; y < dh; y++) {
    const ty = Math.round(dy + y);
    if (ty < 0 || ty >= dst.h) continue;
    const sy = Math.min(src.h - 1, Math.floor((y * src.h) / dh));
    for (let x = 0; x < dw; x++) {
      const tx = Math.round(dx + x);
      if (tx < 0 || tx >= dst.w) continue;
      const sx = Math.min(src.w - 1, Math.floor((x * src.w) / dw));
      const si = (sy * src.w + sx) * 4, di = (ty * dst.w + tx) * 4;
      if (src.px[si + 3]) {
        dst.px[di] = src.px[si]; dst.px[di + 1] = src.px[si + 1]; dst.px[di + 2] = src.px[si + 2]; dst.px[di + 3] = 255;
      }
    }
  }
  return dst;
}

// "Over" composite of src onto dst (src alpha is 0 or 255 here).
function composite(dst, src) {
  for (let i = 0; i < dst.px.length; i += 4) {
    if (src.px[i + 3]) {
      dst.px[i] = src.px[i]; dst.px[i + 1] = src.px[i + 1]; dst.px[i + 2] = src.px[i + 2]; dst.px[i + 3] = 255;
    }
  }
  return dst;
}

// --- PNG encoding -----------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(img) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.w, 0); ihdr.writeUInt32BE(img.h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc((img.w * 4 + 1) * img.h);
  for (let y = 0; y < img.h; y++) {
    raw[y * (img.w * 4 + 1)] = 0;
    Buffer.from(img.px.buffer, y * img.w * 4, img.w * 4).copy(raw, y * (img.w * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

module.exports = { W, H, SLOTS: L.VIEW_SLOTS, SPRITES, WALL_SPRITES, drawWallSprite, compositeColumn, PALETTES, setPalette, drawSlot, drawSprite, createImage, composite, compositeScaled, encodePng };
