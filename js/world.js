/* world.js - seeded open-world generation (noise biomes, towns, roads,
   shrine) + field of view / line-of-sight helpers. DOM-free. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var CFG = RL.CFG;

  function idx(x, y) { return y * CFG.MAP_W + x; }
  function inBounds(x, y) { return x >= 0 && y >= 0 && x < CFG.MAP_W && y < CFG.MAP_H; }
  function cheb(x1, y1, x2, y2) { return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2)); }

  // ------------------------------------------------------------ noise
  function makeNoise(rng) {
    var SIZE = 256;
    var vals = new Float32Array(SIZE * SIZE);
    for (var i = 0; i < vals.length; i++) vals[i] = rng.next();
    function at(ix, iy) { return vals[((iy & 255) * 256) + (ix & 255)]; }
    function smooth(t) { return t * t * (3 - 2 * t); }
    function noise(x, y) {
      var x0 = Math.floor(x), y0 = Math.floor(y);
      var fx = smooth(x - x0), fy = smooth(y - y0);
      var v00 = at(x0, y0), v10 = at(x0 + 1, y0);
      var v01 = at(x0, y0 + 1), v11 = at(x0 + 1, y0 + 1);
      var a = v00 + (v10 - v00) * fx;
      var b = v01 + (v11 - v01) * fx;
      return a + (b - a) * fy;
    }
    function fbm(x, y, octaves) {
      var amp = 1, freq = 1, sum = 0, tot = 0;
      for (var o = 0; o < octaves; o++) {
        sum += noise(x * freq, y * freq) * amp;
        tot += amp;
        amp *= 0.5;
        freq *= 2;
      }
      return sum / tot;
    }
    return { noise: noise, fbm: fbm };
  }

  // ------------------------------------------------------------ generation
  /* Generate the world deterministically from a seed string.
     Returns { pass, biome, towns, shrine }. */
  RL.World = {};

  RL.World.generate = function (seedStr) {
    var rng = RL.makeRng(seedStr + "::world");
    var W = CFG.MAP_W, H = CFG.MAP_H;
    var elevN = makeNoise(RL.makeRng(seedStr + "::elev"));
    var moistN = makeNoise(RL.makeRng(seedStr + "::moist"));

    var biome = new Uint8Array(W * H);
    var pass = new Uint8Array(W * H);

    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var e = elevN.fbm(x / 30, y / 30, 4);
        var m = moistN.fbm(x / 44 + 91.7, y / 44 + 17.3, 3);
        // ocean around the edges
        var edge = Math.min(x, y, W - 1 - x, H - 1 - y);
        if (edge < 8) e -= (8 - edge) / 8 * 0.45;
        var b;
        if (e < 0.30) b = 0;          // deep water
        else if (e < 0.36) b = 1;     // shallows
        else if (e < 0.40) b = 2;     // sand
        else if (e > 0.80) b = 6;     // mountains
        else if (e > 0.70) b = 5;     // hills
        else if (e < 0.47 && m > 0.52) b = 7;   // swamp
        else if (m > 0.62) b = 4;     // forest
        else if (m < 0.30) b = 2;     // dunes
        else b = 3;                   // plains
        biome[idx(x, y)] = b;
        pass[idx(x, y)] = RL.BIOMES[b].solid ? 0 : 1;
      }
    }

    // ------------------------------------------------------------ towns
    var towns = [];
    var names = rng.shuffle(RL.TOWN_NAMES.slice());
    function isLand(b) { return !RL.BIOMES[b].solid && b !== 2; }
    function farEnough(x, y, minD) {
      for (var i = 0; i < towns.length; i++) {
        var d = Math.max(Math.abs(x - towns[i].x), Math.abs(y - towns[i].y));
        if (d < minD) return false;
      }
      return true;
    }
    // spawn town near the middle
    var sx = -1, sy = -1;
    for (var t = 0; t < 600; t++) {
      var tx = rng.range(30, W - 31), ty = rng.range(25, H - 26);
      if (isLand(biome[idx(tx, ty)]) && farEnough(tx, ty, 55)) { sx = tx; sy = ty; break; }
    }
    if (sx < 0) { sx = W >> 1; sy = H >> 1; }
    towns.push({ x: sx, y: sy, name: names[0] });
    // two more towns, spread out
    for (var k = 1; k < CFG.TOWNS; k++) {
      var best = null, bestScore = -1;
      for (var s = 0; s < 500; s++) {
        var px = rng.range(15, W - 16), py = rng.range(15, H - 16);
        if (!isLand(biome[idx(px, py)])) continue;
        var minD = 1e9;
        for (var q = 0; q < towns.length; q++) {
          var dd = Math.max(Math.abs(px - towns[q].x), Math.abs(py - towns[q].y));
          if (dd < minD) minD = dd;
        }
        if (minD > bestScore) { bestScore = minD; best = { x: px, y: py }; }
      }
      if (best) towns.push({ x: best.x, y: best.y, name: names[k] });
    }

    // plazas
    function clearPlaza(cx, cy, r, biomeId) {
      for (var yy = cy - r; yy <= cy + r; yy++) {
        for (var xx = cx - r; xx <= cx + r; xx++) {
          if (!inBounds(xx, yy)) continue;
          var d = Math.max(Math.abs(xx - cx), Math.abs(yy - cy));
          if (d > r) continue;
          // keep a slightly ragged edge
          if (d === r && ((xx * 7 + yy * 13) % 5 === 0)) continue;
          biome[idx(xx, yy)] = biomeId;
          pass[idx(xx, yy)] = 1;
        }
      }
    }
    for (var ti = 0; ti < towns.length; ti++) clearPlaza(towns[ti].x, towns[ti].y, 6, 8);

    // roads: connect towns in a chain, then to the shrine site.
    // Monotone single-step staircase: guarantees a 4-connected carved path.
    function carveRoad(x1, y1, x2, y2) {
      var x = x1, y = y1;
      var guard = 0;
      function carve(cx, cy) {
        if (!inBounds(cx, cy)) return;
        biome[idx(cx, cy)] = 8;
        pass[idx(cx, cy)] = 1;
      }
      while ((x !== x2 || y !== y2) && guard++ < 5000) {
        carve(x, y);
        if (x !== x2 && (y === y2 || rng.chance(0.5))) {
          x += x < x2 ? 1 : -1;
        } else {
          y += y < y2 ? 1 : -1;
        }
      }
      carve(x2, y2);
    }
    for (var rc = 1; rc < towns.length; rc++) {
      carveRoad(towns[rc - 1].x, towns[rc - 1].y, towns[rc].x, towns[rc].y);
    }

    // ------------------------------------------------------------ shrine
    // farthest passable land point from the spawn town, kept clear of towns
    var shrine = null, shrineD = -1;
    for (var sp = 0; sp < 3000; sp++) {
      var ax = rng.range(10, W - 11), ay = rng.range(10, H - 11);
      if (!isLand(biome[idx(ax, ay)])) continue;
      var tooClose = false;
      for (var tq = 0; tq < towns.length; tq++) {
        if (cheb(ax, ay, towns[tq].x, towns[tq].y) <= 12) { tooClose = true; break; }
      }
      if (tooClose) continue;
      var d0 = Math.max(Math.abs(ax - towns[0].x), Math.abs(ay - towns[0].y));
      if (d0 > shrineD) { shrineD = d0; shrine = { x: ax, y: ay }; }
    }
    if (!shrine) shrine = { x: W - 15, y: H - 15 };
    clearPlaza(shrine.x, shrine.y, 4, 9);
    carveRoad(towns[0].x, towns[0].y, shrine.x, shrine.y);

    return { pass: pass, biome: biome, towns: towns, shrine: shrine };
  };

  // ------------------------------------------------------------ helpers
  RL.World.passAt = function (map, x, y) {
    if (!inBounds(x, y)) return 0;
    return map.pass[idx(x, y)];
  };
  RL.World.biomeAt = function (map, x, y) {
    if (!inBounds(x, y)) return 0;
    return map.biome[idx(x, y)];
  };
  RL.World.inBounds = inBounds;
  RL.World.idx = idx;

  /* Bresenham LOS. Solid tiles block; the target tile itself never blocks
     (so walls/mountains can be seen). */
  RL.World.losClear = function (map, x0, y0, x1, y1) {
    var dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    var sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    var err = dx - dy;
    var x = x0, y = y0;
    while (!(x === x1 && y === y1)) {
      var e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
      if (x === x1 && y === y1) break;
      if (!RL.World.passAt(map, x, y)) return false;
    }
    return true;
  };

  RL.World.bfsDist = function (map, sx, sy) {
    var W = CFG.MAP_W, H = CFG.MAP_H;
    var dist = new Int32Array(W * H);
    dist.fill(-1);
    var queue = [idx(sx, sy)];
    dist[idx(sx, sy)] = 0;
    var head = 0;
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (head < queue.length) {
      var cur = queue[head++];
      var cx = cur % W, cy = (cur / W) | 0;
      for (var i = 0; i < 4; i++) {
        var nx = cx + dirs[i][0], ny = cy + dirs[i][1];
        if (!inBounds(nx, ny)) continue;
        var ni = idx(nx, ny);
        if (!map.pass[ni] || dist[ni] !== -1) continue;
        dist[ni] = dist[cur] + 1;
        queue.push(ni);
      }
    }
    return dist;
  };

  RL.World.computeFov = function (map, px, py, radius) {
    var R = radius || CFG.FOV_RADIUS;
    map.visible.fill(0);
    var R2 = (R + 0.5) * (R + 0.5);
    for (var dy = -R; dy <= R; dy++) {
      for (var dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > R2) continue;
        var x = px + dx, y = py + dy;
        if (!inBounds(x, y)) continue;
        if (RL.World.losClear(map, px, py, x, y)) {
          map.visible[idx(x, y)] = 1;
          map.explored[idx(x, y)] = 1;
        }
      }
    }
    map.explored[idx(px, py)] = 1;
    map.visible[idx(px, py)] = 1;
  };
})();