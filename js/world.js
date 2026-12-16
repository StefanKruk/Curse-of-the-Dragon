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
        var px = rng.range(24, W - 25), py = rng.range(22, H - 23);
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
    for (var ti = 0; ti < towns.length; ti++) clearPlaza(towns[ti].x, towns[ti].y, CFG.TOWN_PLAZA, 8);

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
        if (cheb(ax, ay, towns[tq].x, towns[tq].y) <= CFG.TOWN_SAFE + 4) { tooClose = true; break; }
      }
      if (tooClose) continue;
      var d0 = Math.max(Math.abs(ax - towns[0].x), Math.abs(ay - towns[0].y));
      if (d0 > shrineD) { shrineD = d0; shrine = { x: ax, y: ay }; }
    }
    if (!shrine) shrine = { x: W - 15, y: H - 15 };
    clearPlaza(shrine.x, shrine.y, 4, 9);
    carveRoad(towns[0].x, towns[0].y, shrine.x, shrine.y);

    // ------------------------------------------------------------ buildings
    // Houses ring each plaza: walls, a door facing the square, and a road
    // stub linking the door back to the plaza. Required kinds come first.
    var buildings = [];
    var HOUSE_KEYS = ["bld.cottage", "bld.house", "bld.longhouse", "bld.shed"];
    var REQUIRED_KINDS = ["shop", "smithy", "tower", "tavern"];
    var SLOTS = [
      [-14, -14], [0, -14], [14, -14], [14, 0], [14, 14], [0, 14], [-14, 14], [-14, 0],
    ];
    for (var bt2 = 0; bt2 < towns.length; bt2++) {
      var ct = towns[bt2];
      var placed = 0;
      for (var sl = 0; sl < SLOTS.length; sl++) {
        var scx = ct.x + SLOTS[sl][0] + rng.range(-1, 1);
        var scy = ct.y + SLOTS[sl][1] + rng.range(-1, 1);
        var w = rng.range(5, 6), h = rng.range(4, 5);
        var x0 = scx - (w >> 1), y0 = scy - (h >> 1);
        var x1 = x0 + w - 1, y1 = y0 + h - 1;
        if (x0 < 2 || y0 < 2 || x1 > W - 3 || y1 > H - 3) continue;
        // keep clear of the plaza
        var rdx = Math.max(x0 - ct.x, ct.x - x1, 0);
        var rdy = Math.max(y0 - ct.y, ct.y - y1, 0);
        if (Math.max(rdx, rdy) < CFG.TOWN_PLAZA + 1) continue;
        // keep clear of roads
        var blocked = false;
        for (var ry2 = y0 - 1; ry2 <= y1 + 1 && !blocked; ry2++) {
          for (var rx2 = x0 - 1; rx2 <= x1 + 1; rx2++) {
            if (!inBounds(rx2, ry2)) continue;
            if (biome[idx(rx2, ry2)] === 8) { blocked = true; break; }
          }
        }
        if (blocked) continue;
        // keep clear of other buildings in this town
        var overlaps = false;
        for (var bi = 0; bi < buildings.length; bi++) {
          var ob = buildings[bi];
          if (ob.town === bt2 && x0 - 2 <= ob.x1 && ob.x0 - 2 <= x1 && y0 - 2 <= ob.y1 && ob.y0 - 2 <= y1) {
            overlaps = true; break;
          }
        }
        if (overlaps) continue;

        var kind = placed < REQUIRED_KINDS.length ? REQUIRED_KINDS[placed] : "house";
        var bname;
        if (kind === "shop") bname = "bld.shop";
        else if (kind === "smithy") bname = "bld.smithy";
        else if (kind === "tower") bname = "bld.tower";
        else if (kind === "tavern") bname = "bld.tavern";
        else bname = HOUSE_KEYS[rng.int(HOUSE_KEYS.length)];

        for (var byy = y0; byy <= y1; byy++) {
          for (var bxx = x0; bxx <= x1; bxx++) {
            var per = (bxx === x0 || bxx === x1 || byy === y0 || byy === y1);
            biome[idx(bxx, byy)] = per ? 10 : 11;
            pass[idx(bxx, byy)] = per ? 0 : 1;
          }
        }
        // door on the face pointing at the square
        var doorX, doorY;
        if (Math.abs(scx - ct.x) >= Math.abs(scy - ct.y)) {
          doorX = scx < ct.x ? x1 : x0;
          doorY = (y0 + y1) >> 1;
        } else {
          doorY = scy < ct.y ? y1 : y0;
          doorX = (x0 + x1) >> 1;
        }
        biome[idx(doorX, doorY)] = 12;
        pass[idx(doorX, doorY)] = 1;

        buildings.push({
          town: bt2, kind: kind, name: bname,
          x0: x0, y0: y0, x1: x1, y1: y1,
          doorX: doorX, doorY: doorY,
          ix: (x0 + x1) >> 1, iy: (y0 + y1) >> 1,
        });
        placed++;
      }
    }

    // pass 2: link every door to its plaza with a road stub, snaking around
    // house tiles so no wall or door is ever buried. The stub is always
    // orthogonally connected: sidesteps originate from the last carved tile.
    for (var sp2 = 0; sp2 < buildings.length; sp2++) {
      var sb = buildings[sp2];
      var sct = towns[sb.town];
      var scx2 = (sb.x0 + sb.x1) >> 1, scy2 = (sb.y0 + sb.y1) >> 1;
      var sdx = 0, sdy = 0;
      if (Math.abs(scx2 - sct.x) >= Math.abs(scy2 - sct.y)) sdx = sct.x > sb.doorX ? 1 : -1;
      else sdy = sct.y > sb.doorY ? 1 : -1;
      var lx = sb.doorX, ly = sb.doorY; // last carved anchor (the door)
      var gx = sb.doorX + sdx, gy = sb.doorY + sdy;
      var dbgFirst = inBounds(gx, gy) ? biome[idx(gx, gy)] : -1;
      for (var g2 = 0; g2 < 160; g2++) {
        if (!inBounds(gx, gy)) break;
        if (biome[idx(gx, gy)] === 10 || biome[idx(gx, gy)] === 11 || biome[idx(gx, gy)] === 12) {
          // blocked by a house: sidestep perpendicular from the last anchor
          var onX = sdx !== 0;
          var d2 = onX ? (sct.y > ly ? 1 : -1) : (sct.x > lx ? 1 : -1);
          var px = onX ? lx : lx + d2;
          var py = onX ? ly + d2 : ly;
          if (!inBounds(px, py)) break;
          var pb = biome[idx(px, py)];
          if (pb === 10 || pb === 11 || pb === 12) break;
          gx = px; gy = py;
        }
        biome[idx(gx, gy)] = 8;
        pass[idx(gx, gy)] = 1;
        lx = gx; ly = gy;
        if (cheb(gx, gy, sct.x, sct.y) <= CFG.TOWN_PLAZA - 1) break;
        var adx = Math.abs(sct.x - gx), ady = Math.abs(sct.y - gy);
        if (adx >= ady && adx > 0) gx += sct.x > gx ? 1 : -1;
        else if (ady > 0) gy += sct.y > gy ? 1 : -1;
        else break;
      }
      if (typeof process !== "undefined" && process.env.RL_DEBUG) {
        console.log("STUB", sb.name, "town", sb.town, "door", sb.doorX, sb.doorY,
          "sdx", sdx, "sdy", sdy, "firstTile", dbgFirst, "end", lx, ly,
          "endCheb", cheb(lx, ly, sct.x, sct.y));
      }
    }

    // safety net: guarantee every door connects to its plaza; if a stub ever
    // got buried, carve a repair road straight to the square
    for (var rp = 0; rp < buildings.length; rp++) {
      var bb = buildings[rp];
      var ct2 = towns[bb.town];
      var seenD = {};
      var q = [[bb.doorX, bb.doorY]];
      seenD[bb.doorX + "," + bb.doorY] = 1;
      var head = 0, reached = false;
      var DX = [1, -1, 0, 0], DY = [0, 0, 1, -1];
      while (head < q.length && head < 6000) {
        var cur = q[head++];
        if (cur[0] === ct2.x && cur[1] === ct2.y) { reached = true; break; }
        for (var d4 = 0; d4 < 4; d4++) {
          var nx2 = cur[0] + DX[d4], ny2 = cur[1] + DY[d4];
          if (!inBounds(nx2, ny2)) continue;
          var key = nx2 + "," + ny2;
          if (seenD[key] || !pass[idx(nx2, ny2)]) continue;
          seenD[key] = 1;
          q.push([nx2, ny2]);
        }
      }
      if (!reached) {
        if (typeof process !== "undefined" && process.env.RL_DEBUG) {
          console.log("REPAIR fired:", bb.name, "town", bb.town, "door", bb.doorX, bb.doorY, "explored", head);
        }
        carveRoad(bb.doorX, bb.doorY, ct2.x, ct2.y);
      }
    }

    // ------------------------------------------------------------ city walls
    // A solid ring around every town; tiles where a road exits become gates.
    for (var wt = 0; wt < towns.length; wt++) {
      var wc = towns[wt];
      var R = CFG.TOWN_WALL;
      for (var wy = wc.y - R; wy <= wc.y + R; wy++) {
        for (var wx = wc.x - R; wx <= wc.x + R; wx++) {
          if (!inBounds(wx, wy)) continue;
          if (Math.max(Math.abs(wx - wc.x), Math.abs(wy - wc.y)) !== R) continue;
          if (biome[idx(wx, wy)] === 8) {
            biome[idx(wx, wy)] = 14; // gate: road crossing the ring
            pass[idx(wx, wy)] = 1;
          } else {
            biome[idx(wx, wy)] = 13;
            pass[idx(wx, wy)] = 0;
          }
        }
      }
    }

    // ------------------------------------------------------------ dungeons
    // Walled compounds with a locked door, stamped only onto natural
    // terrain and kept clear of towns, the shrine and each other. Tier
    // follows the danger ring at the site: crypt / keep / vault.
    var dungeons = [];
    var puzzles = [];
    var drng = RL.makeRng(seedStr + "::dungeon");
    var DUNGEON_TIERS = ["crypt", "keep", "vault"];
    function ringAtPt(x, y) {
      var ddx = x - towns[0].x, ddy = y - towns[0].y;
      return Math.min(CFG.RING_MAX, Math.floor(Math.sqrt(ddx * ddx + ddy * ddy) / CFG.RING_SIZE));
    }
    for (var dgTry = 0; dgTry < CFG.DUNGEONS * 60 && dungeons.length < CFG.DUNGEONS; dgTry++) {
      var dw = drng.range(11, 17), dh = drng.range(9, 13);
      var dcx = drng.range(20, W - 21), dcy = drng.range(18, H - 19);
      var dx0 = dcx - (dw >> 1), dy0 = dcy - (dh >> 1);
      var dx1 = dx0 + dw - 1, dy1 = dy0 + dh - 1;
      if (dx0 < 2 || dy0 < 2 || dx1 > W - 3 || dy1 > H - 3) continue;
      // clear of towns, shrine and other dungeons
      var dgOk = true;
      for (var dtt = 0; dtt < towns.length; dtt++) {
        if (cheb(dcx, dcy, towns[dtt].x, towns[dtt].y) <= CFG.TOWN_SAFE + 8) { dgOk = false; break; }
      }
      if (dgOk && cheb(dcx, dcy, shrine.x, shrine.y) <= 10) dgOk = false;
      for (var dot = 0; dot < dungeons.length && dgOk; dot++) {
        var od = dungeons[dot];
        if (cheb(dcx, dcy, (od.x0 + od.x1) >> 1, (od.y0 + od.y1) >> 1) <= Math.max(dw, dh) + 10) dgOk = false;
      }
      if (!dgOk) continue;
      // only stamp onto natural, passable terrain (no roads/houses/water)
      for (var dyy = dy0 - 1; dyy <= dy1 + 1 && dgOk; dyy++) {
        for (var dxx = dx0 - 1; dxx <= dx1 + 1; dxx++) {
          if (!inBounds(dxx, dyy)) { dgOk = false; break; }
          var db = biome[idx(dxx, dyy)];
          if (db !== 2 && db !== 3 && db !== 4 && db !== 5 && db !== 7) { dgOk = false; break; }
        }
      }
      if (!dgOk) continue;

      var ring = ringAtPt(dcx, dcy);
      var tier = ring <= 1 ? 0 : ring <= 3 ? 1 : 2;
      // stamp: floor inside, wall ring, one locked door
      for (var dby = dy0; dby <= dy1; dby++) {
        for (var dbx = dx0; dbx <= dx1; dbx++) {
          var per = (dbx === dx0 || dbx === dx1 || dby === dy0 || dby === dy1);
          biome[idx(dbx, dby)] = per ? 13 : 11;
          pass[idx(dbx, dby)] = per ? 0 : 1;
        }
      }
      var side = drng.int(4);
      var doorX, doorY;
      if (side === 0) { doorX = (dx0 + dx1) >> 1; doorY = dy0; }
      else if (side === 1) { doorX = (dx0 + dx1) >> 1; doorY = dy1; }
      else if (side === 2) { doorX = dx0; doorY = (dy0 + dy1) >> 1; }
      else { doorX = dx1; doorY = (dy0 + dy1) >> 1; }
      biome[idx(doorX, doorY)] = 15; // locked until a key turns it
      pass[idx(doorX, doorY)] = 0;

      dungeons.push({
        id: dungeons.length, tier: tier, nameKey: "dungeon." + DUNGEON_TIERS[tier],
        x0: dx0, y0: dy0, x1: dx1, y1: dy1, doorX: doorX, doorY: doorY,
      });
      // every other dungeon carries a puzzle: a lever (bumped to pull), a
      // step-plate and a teleport trap, at deterministic interior tiles.
      // The lever stays on walkable floor; doMove intercepts the bump.
      if (dungeons.length % 2 === 0) {
        var pzIdx = dungeons.length - 1;
        puzzles.push({ type: "lever", x: dx0 + 2, y: dy0 + 2, d: pzIdx });
        puzzles.push({ type: "plate", x: dx1 - 2, y: dy1 - 2, d: pzIdx });
        puzzles.push({ type: "trap", x: (dx0 + dx1) >> 1, y: dy0 + 2, d: pzIdx });
      }
    }

    // ------------------------------------------------------------ gather nodes
    // Deterministic hash scatter (no game RNG): ore veins on hills, herb
    // patches in forests & swamps. Town sanctuaries and the shrine precinct
    // stay node-free, so materials always mean leaving the city.
    var nodes = [];
    for (var ny = 2; ny < H - 2; ny++) {
      for (var nx = 2; nx < W - 2; nx++) {
        var nbi = biome[idx(nx, ny)];
        var nkind = nbi === 5 ? "ore" : (nbi === 4 || nbi === 7) ? "herb" : null;
        if (!nkind || !pass[idx(nx, ny)]) continue;
        var nearTownN = false;
        for (var ntt = 0; ntt < towns.length; ntt++) {
          if (cheb(nx, ny, towns[ntt].x, towns[ntt].y) <= CFG.TOWN_SAFE + 2) { nearTownN = true; break; }
        }
        if (nearTownN) continue;
        if (cheb(nx, ny, shrine.x, shrine.y) <= 6) continue;
        var nh = (Math.imul(nx + 1, 73856093) ^ Math.imul(ny + 1, 19349663)) >>> 0;
        if (nh % (nkind === "ore" ? 34 : 30) !== 0) continue;
        nodes.push({ x: nx, y: ny, kind: nkind });
      }
    }

    return {
      pass: pass, biome: biome, towns: towns, shrine: shrine,
      buildings: buildings, nodes: nodes, dungeons: dungeons, puzzles: puzzles,
    };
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

    // standing inside a walled city: the city precinct itself is fully lit
    // and remembered (cities are lantern-lit sanctuaries) - but the world
    // beyond the walls stays fogged exactly as before
    var towns = map.towns || [];
    for (var ti = 0; ti < towns.length; ti++) {
      if (cheb(px, py, towns[ti].x, towns[ti].y) > CFG.TOWN_SAFE) continue;
      var ct = towns[ti], CR = CFG.TOWN_SAFE;
      for (var cdy = -CR; cdy <= CR; cdy++) {
        for (var cdx = -CR; cdx <= CR; cdx++) {
          var cx = ct.x + cdx, cy2 = ct.y + cdy;
          if (!inBounds(cx, cy2)) continue;
          map.visible[idx(cx, cy2)] = 1;
          map.explored[idx(cx, cy2)] = 1;
        }
      }
      break; // only the city you are standing in
    }
  };
})();