/* dungeon.js - seeded map generation + field of view. DOM-free. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var CFG = RL.CFG;

  var WALL = 1, FLOOR = 0;

  function idx(x, y) { return y * CFG.MAP_W + x; }
  function inBounds(x, y) { return x >= 0 && y >= 0 && x < CFG.MAP_W && y < CFG.MAP_H; }

  /* Generate a dungeon level deterministically from (seed, depth).
     Returns { walls, rooms, start, stairs }. */
  RL.generateLevel = function (seedStr, depth) {
    var rng = RL.depthRng(seedStr, depth);
    var W = CFG.MAP_W, H = CFG.MAP_H;
    var walls = new Uint8Array(W * H);
    walls.fill(WALL);

    // --- place rooms ---
    var rooms = [];
    var targetRooms = 11 + rng.int(4);
    var attempts = 0;
    while (rooms.length < targetRooms && attempts < 400) {
      attempts++;
      var w = rng.range(4, 9);
      var h = rng.range(4, 8);
      var x = rng.range(1, W - w - 2);
      var y = rng.range(1, H - h - 2);
      var room = { x: x, y: y, w: w, h: h, cx: x + (w >> 1), cy: y + (h >> 1) };
      var overlaps = false;
      for (var i = 0; i < rooms.length; i++) {
        var o = rooms[i];
        if (x - 1 < o.x + o.w && x + w + 1 > o.x && y - 1 < o.y + o.h && y + h + 1 > o.y) {
          overlaps = true; break;
        }
      }
      if (!overlaps) rooms.push(room);
    }

    function carveRect(x, y, w, h) {
      for (var yy = y; yy < y + h; yy++)
        for (var xx = x; xx < x + w; xx++)
          walls[idx(xx, yy)] = FLOOR;
    }
    function carveH(x1, x2, y) {
      for (var x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) walls[idx(x, y)] = FLOOR;
    }
    function carveV(y1, y2, x) {
      for (var y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) walls[idx(x, y)] = FLOOR;
    }
    function connect(a, b) {
      if (rng.chance(0.5)) { carveH(a.cx, b.cx, a.cy); carveV(a.cy, b.cy, b.cx); }
      else { carveV(a.cy, b.cy, a.cx); carveH(a.cx, b.cx, b.cy); }
    }

    for (var r = 0; r < rooms.length; r++) carveRect(rooms[r].x, rooms[r].y, rooms[r].w, rooms[r].h);
    // connect rooms in a chain (guarantees full connectivity)
    for (var c = 1; c < rooms.length; c++) connect(rooms[c - 1], rooms[c]);
    // a couple of extra loops so maps aren't pure trees
    var extra = 2 + rng.int(2);
    for (var e = 0; e < extra && rooms.length > 2; e++) {
      var a = rooms[rng.int(rooms.length)], b = rooms[rng.int(rooms.length)];
      if (a !== b) connect(a, b);
    }

    // --- start & stairs ---
    var start = { x: rooms[0].cx, y: rooms[0].cy };
    var dist = bfsDist(walls, start.x, start.y);
    var stairs = { x: start.x, y: start.y, best: -1 };
    for (var y2 = 1; y2 < H - 1; y2++) {
      for (var x2 = 1; x2 < W - 1; x2++) {
        var d = dist[idx(x2, y2)];
        if (d > stairs.best) { stairs.best = d; stairs.x = x2; stairs.y = y2; }
      }
    }
    delete stairs.best;

    return { walls: walls, rooms: rooms, start: start, stairs: stairs };
  };

  /* BFS distances over floor tiles. -1 = unreachable. */
  function bfsDist(walls, sx, sy) {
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
        if (walls[ni] === WALL || dist[ni] !== -1) continue;
        dist[ni] = dist[cur] + 1;
        queue.push(ni);
      }
    }
    return dist;
  }
  RL.bfsDist = bfsDist;

  /* Bresenham line of sight. Walls block; the target tile itself does not
     (so walls can be "seen" and marked). */
  function losClear(walls, x0, y0, x1, y1) {
    var dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    var sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    var err = dx - dy;
    var x = x0, y = y0;
    while (!(x === x1 && y === y1)) {
      var e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
      if (x === x1 && y === y1) break;
      if (walls[idx(x, y)] === WALL) return false;
    }
    return true;
  }
  RL.losClear = losClear;

  /* Recompute visibility around (px,py). Sets map.visible and map.explored. */
  RL.computeFov = function (map, px, py, radius) {
    var W = CFG.MAP_W, H = CFG.MAP_H;
    var R = radius || CFG.FOV_RADIUS;
    map.visible.fill(0);
    var R2 = (R + 0.5) * (R + 0.5);
    for (var dy = -R; dy <= R; dy++) {
      for (var dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > R2) continue;
        var x = px + dx, y = py + dy;
        if (!inBounds(x, y)) continue;
        if (losClear(map.walls, px, py, x, y)) {
          map.visible[idx(x, y)] = 1;
          map.explored[idx(x, y)] = 1;
        }
      }
    }
    map.explored[idx(px, py)] = 1;
    map.visible[idx(px, py)] = 1;
  };

  RL.tileAt = function (map, x, y) {
    if (!inBounds(x, y)) return WALL;
    return map.walls[idx(x, y)];
  };
  RL.inBounds = inBounds;
  RL.idx = idx;
  RL.WALL = WALL;
  RL.FLOOR = FLOOR;
})();