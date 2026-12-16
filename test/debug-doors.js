/* debug-doors.js - one-off diagnostic for door integrity */
"use strict";
global.window = global;
require("../js/rng.js");
require("../js/data.js");
require("../js/world.js");
const RL = global.RL, W = RL.World;

const seeds = process.argv[2] ? [process.argv[2]] : ["towns-test", "conn-0", "conn-1", "conn-2", "conn-3", "conn-4", "conn-5"];
for (const seed of seeds) {
  const g = W.generate(seed);
  for (const b of g.buildings) {
    const bio = g.biome[W.idx(b.doorX, b.doorY)];
    const ps = g.pass[W.idx(b.doorX, b.doorY)];
    if (bio !== 12 || ps !== 1) {
      console.log(seed, "BAD DOOR", b.name, "town", b.town, "at", b.doorX, b.doorY, "biome", bio, "pass", ps);
      for (const o of g.buildings) {
        if (o === b) continue;
        if (b.doorX >= o.x0 && b.doorX <= o.x1 && b.doorY >= o.y0 && b.doorY <= o.y1) {
          console.log("   door inside rect of", o.kind, "town", o.town, o.x0, o.y0, o.x1, o.y1);
        }
      }
      const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(d => g.biome[W.idx(b.doorX + d[0], b.doorY + d[1])]);
      console.log("   neighbors:", nb.join(","), "townCenter", g.towns[b.town].x, g.towns[b.town].y);
    }
  }
  const dist = W.bfsDist(g, g.towns[0].x, g.towns[0].y);
  for (const b of g.buildings) {
    if (dist[W.idx(b.doorX, b.doorY)] < 0) console.log(seed, "UNREACHABLE DOOR", b.name, "town", b.town);
  }
}
console.log("done");