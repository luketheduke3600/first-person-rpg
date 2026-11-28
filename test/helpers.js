'use strict';
// Builds a fake region layer from an ASCII picture, so tests read like maps.
//   '#' = wall region, 'D' = door region, '.' = floor (region 0)
// Row 0 is the top (north) of the map, matching MV coordinates.
const REGION = { '#': 1, 'D': 2, '.': 0 };

function regionsFromAscii(rows) {
  const height = rows.length;
  const width = rows[0].length;
  return {
    width,
    height,
    regionAt(x, y) {
      const ch = rows[y][x];
      if (!(ch in REGION)) throw new Error(`Unknown map char '${ch}' at ${x},${y}`);
      return REGION[ch];
    },
  };
}

module.exports = { regionsFromAscii };
