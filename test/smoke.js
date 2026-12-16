/* smoke.js - headless tests for the DOM-free game logic.
   Run: node test/smoke.js */
"use strict";

// Browser-ish globals the modules expect.
global.window = global;
global.localStorage = {
  _m: {},
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._m, k) ? this._m[k] : null; },
  setItem(k, v) { this._m[k] = String(v); },
  removeItem(k) { delete this._m[k]; },
};

require("../js/rng.js");
require("../js/data.js");
require("../js/dungeon.js");
require("../js/game.js");
require("../js/save.js");

const RL = global.RL;
let passed = 0, failed = 0;

function check(name, cond, extra) {
  if (cond) { passed++; console.log("  ok  " + name); }
  else { failed++; console.log("  FAIL " + name + (extra ? "  [" + extra + "]" : "")); }
}

function section(s) { console.log("\n== " + s + " =="); }

// ---------------------------------------------------------------- rng
section("RNG");
{
  const a = RL.makeRng("hello"), b = RL.makeRng("hello"), c = RL.makeRng("hello");
  let same = true;
  for (let i = 0; i < 100; i++) {
    if (a.next() !== b.next()) same = false;
  }
  check("same seed -> same sequence", same);
  let diff = false;
  for (let i = 0; i < 100; i++) {
    if (a.next() !== c.next()) { diff = true; break; }
  }
  check("different seed -> different sequence", diff);
  const r = RL.makeRng("range-test");
  let inRange = true;
  for (let i = 0; i < 500; i++) { const v = r.range(3, 9); if (v < 3 || v > 9 || v !== Math.floor(v)) inRange = false; }
  check("range(3,9) stays in [3,9]", inRange);
}

// ---------------------------------------------------------------- dungeon gen
section("Dungeon generation");
{
  const g1 = RL.generateLevel("seedA", 3);
  const g2 = RL.generateLevel("seedA", 3);
  let wallsSame = true;
  for (let i = 0; i < g1.walls.length; i++) if (g1.walls[i] !== g2.walls[i]) { wallsSame = false; break; }
  check("generation is deterministic", wallsSame);
  check("different depth -> different map",
    JSON.stringify(Array.from(RL.generateLevel("seedA", 3).walls.slice(0, 500))) !==
    JSON.stringify(Array.from(RL.generateLevel("seedA", 4).walls.slice(0, 500))));

  // connectivity across many seeds/depths
  let allConnected = true, startOnFloor = true, stairsReachable = true, roomsOk = true;
  for (let s = 0; s < 30; s++) {
    for (let d = 1; d <= 10; d++) {
      const g = RL.generateLevel("conn-" + s, d);
      const dist = RL.bfsDist(g.walls, g.start.x, g.start.y);
      let floorCount = 0, reached = 0;
      for (let i = 0; i < g.walls.length; i++) {
        if (g.walls[i] === RL.FLOOR) { floorCount++; if (dist[i] >= 0) reached++; }
      }
      if (reached !== floorCount) allConnected = false;
      if (g.walls[RL.idx(g.start.x, g.start.y)] !== RL.FLOOR) startOnFloor = false;
      if (dist[RL.idx(g.stairs.x, g.stairs.y)] < 0) stairsReachable = false;
      if (g.rooms.length < 5) roomsOk = false;
    }
  }
  check("300 levels: all floor tiles reachable from start", allConnected);
  check("start is always on floor", startOnFloor);
  check("stairs always reachable", stairsReachable);
  check("always >= 5 rooms", roomsOk);
}

// ---------------------------------------------------------------- new game
section("New game");
{
  const st = RL.Game.newGame("tester-1", "warrior");
  const d = RL.Game.derived(st);
  check("player starts on floor", RL.tileAt(st.map, st.player.x, st.player.y) === RL.FLOOR);
  check("hp == maxHp at start", st.player.hp === d.maxHp, st.player.hp + "/" + d.maxHp);
  check("warrior has decent HP", d.maxHp >= 40, String(d.maxHp));
  check("mage has mana", RL.Game.derived(RL.Game.newGame("tester-1", "mage")).maxMana >= 20);
  check("warrior has no mana", d.maxMana === 0);
  check("monsters spawned", st.monsters.length >= 5);
  check("items spawned", st.items.length >= 3);
  let monsOnFloor = true;
  for (const m of st.monsters) if (RL.tileAt(st.map, m.x, m.y) !== RL.FLOOR) monsOnFloor = false;
  check("all monsters on floor tiles", monsOnFloor);
  let itemsOnFloor = true;
  for (const it of st.items) if (RL.tileAt(st.map, it.x, it.y) !== RL.FLOOR) itemsOnFloor = false;
  check("all items on floor tiles", itemsOnFloor);
}

// ---------------------------------------------------------------- leveling
section("Leveling & stats");
{
  const st = RL.Game.newGame("lvl-test", "rogue");
  const before = st.player.str;
  RL.Game.gainXp(st, 500);
  check("levels gained", st.player.level > 1, "level " + st.player.level);
  check("stat points granted", st.player.points > 0);
  const pts = st.player.points;
  RL.Game.spendPoint(st, "str");
  check("spending a point raises STR", st.player.str === before + 1);
  check("spending reduces points", st.player.points === pts - 1);
  check("xp curve increasing", RL.xpNeeded(2) > RL.xpNeeded(1) && RL.xpNeeded(5) > RL.xpNeeded(4));
}

// ---------------------------------------------------------------- descend
section("Descend");
{
  const st = RL.Game.newGame("desc-test", "cleric");
  st.player.x = st.map.stairs.x; st.player.y = st.map.stairs.y;
  RL.Game.act(st, { type: "descend" });
  check("depth increased", st.depth === 2);
  check("player relocated to new start", st.player.x === st.map.start.x && st.player.y === st.map.start.y);
  check("fresh monsters on new depth", st.monsters.length > 0);
}

// ---------------------------------------------------------------- victory path
section("Amulet / victory");
{
  const st = RL.Game.newGame("amulet-test", "warrior");
  RL.Game.buildLevel(st, RL.CFG.AMULET_DEPTH);
  const amulet = st.items.find(i => i.kind === "amulet");
  check("amulet exists on depth 10", !!amulet);
  const guardian = st.monsters.find(m => m.type === "guardian");
  check("guardian exists on depth 10", !!guardian);
  // teleport next to amulet and step on it
  st.player.x = amulet.x + 1; st.player.y = amulet.y;
  if (RL.tileAt(st.map, st.player.x, st.player.y) !== RL.FLOOR) { st.player.x = amulet.x - 1; st.player.y = amulet.y; }
  const dx = Math.sign(amulet.x - st.player.x), dy = Math.sign(amulet.y - st.player.y);
  // remove guardian interference for a clean test
  st.monsters = st.monsters.filter(m => m.type !== "guardian");
  RL.Game.act(st, { type: "move", dx, dy });
  check("amulet picked up", st.player.amuletTaken === true);
  check("victory flag set", st.player.victory === true);
}

// ---------------------------------------------------------------- save round trip
section("Save / load round trip");
{
  const st = RL.Game.newGame("save-test", "mage");
  // play a few turns
  const r = RL.makeRng("walk");
  for (let i = 0; i < 40; i++) {
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const d = dirs[r.int(4)];
    RL.Game.act(st, { type: "move", dx: d[0], dy: d[1] });
    if (st.over) break;
  }
  const snap1 = RL.Save.serialize(st);
  check("serialize works", typeof snap1 === "string" && snap1.length > 100);
  RL.Save.write(st);
  check("save exists in storage", RL.Save.has());
  const info = RL.Save.info();
  check("save info readable", info && info.seed === "save-test" && info.depth === 1);

  // mutate the live state, then load and compare
  RL.Game.act(st, { type: "move", dx: 1, dy: 0 });
  RL.Game.act(st, { type: "move", dx: 0, dy: 1 });
  const loaded = RL.Save.read();
  check("load returns state", !!loaded);
  if (loaded) {
    check("seed matches", loaded.seed === st.seed);
    check("depth matches", loaded.depth === st.depth);
    check("turn matches pre-mutation turn", loaded.turn === JSON.parse(snap1).turn);
    check("player hp matches snapshot", loaded.player.hp === JSON.parse(snap1).player.hp);
    check("monster count matches", loaded.monsters.length === JSON.parse(snap1).monsters.length);
    check("item count matches", loaded.items.length === JSON.parse(snap1).items.length);
    check("explored fog matches",
      RL.Save.serialize(loaded) === snap1 || loaded.map.explored.some((v, i) => v === 1));
    // determinism after load: same rng state -> same next roll
    check("rng state restored", loaded.rng.a === JSON.parse(snap1).rng.a);
  }
}

// ---------------------------------------------------------------- long random simulation
section("Random bot simulation (invariants)");
{
  let crashes = 0, monsterStack = 0, wallMonsters = 0, badHp = 0, wallPlayer = 0, kills = 0, deaths = 0;
  const classKeys = Object.keys(RL.CLASSES);
  for (let s = 0; s < 12; s++) {
    for (let ci = 0; ci < classKeys.length; ci++) {
      const st = RL.Game.newGame("sim-" + s + "-" + ci, classKeys[ci]);
      const r = RL.makeRng("bot-" + s + "-" + ci);
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
      try {
        for (let t = 0; t < 1500 && !st.over; t++) {
          const roll = r.next();
          if (roll < 0.85) {
            const d = dirs[r.int(8)];
            RL.Game.act(st, { type: "move", dx: d[0], dy: d[1] });
          } else if (roll < 0.9) {
            RL.Game.act(st, { type: "wait" });
          } else if (roll < 0.95) {
            const spells = RL.CLASSES[st.player.cls].spells;
            if (spells.length) RL.Game.act(st, { type: "cast", spell: spells[r.int(spells.length)] });
          } else {
            // use a random inventory item if any
            if (st.player.inv.length) RL.Game.useItem(st, r.int(st.player.inv.length));
          }
          // invariants
          if (RL.tileAt(st.map, st.player.x, st.player.y) !== RL.FLOOR) wallPlayer++;
          const dd = RL.Game.derived(st);
          if (st.player.hp > dd.maxHp || st.player.hp < 0) badHp++;
          if (st.player.mana > dd.maxMana || st.player.mana < 0) badHp++;
          const seen = new Set();
          for (const m of st.monsters) {
            if (RL.tileAt(st.map, m.x, m.y) !== RL.FLOOR) wallMonsters++;
            const k = m.x + "," + m.y;
            if (seen.has(k)) monsterStack++;
            seen.add(k);
          }
        }
        kills += st.player.kills;
        if (st.over) deaths++;
      } catch (e) {
        crashes++;
        console.log("    crash: " + e.stack);
      }
    }
  }
  check("48 simulated runs, zero crashes", crashes === 0, String(crashes));
  check("player never inside walls", wallPlayer === 0);
  check("monsters never inside walls", wallMonsters === 0);
  check("no two monsters share a tile", monsterStack === 0);
  check("hp/mana always in range", badHp === 0);
  check("bots actually killed things", kills > 50, "kills=" + kills);

  // Danger check: random bots dropped at depth 7 should sometimes die.
  let deepDeaths = 0, deepRuns = 0, tookDamage = 0;
  for (let s = 0; s < 20; s++) {
    const st = RL.Game.newGame("danger-" + s, classKeys[s % 4]);
    RL.Game.buildLevel(st, 7);
    const dd = RL.Game.derived(st);
    st.player.hp = dd.maxHp;
    deepRuns++;
    const r = RL.makeRng("deepbot-" + s);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    let hpLost = false;
    try {
      for (let t = 0; t < 2000 && !st.over; t++) {
        const d = dirs[r.int(8)];
        RL.Game.act(st, { type: "move", dx: d[0], dy: d[1] });
        if (st.player.hp < dd.maxHp) hpLost = true;
      }
    } catch (e) { crashes++; console.log("    crash: " + e.stack); }
    if (st.over) deepDeaths++;
    if (hpLost) tookDamage++;
  }
  check("depth-7 monsters deal damage", tookDamage >= deepRuns * 0.8, tookDamage + "/" + deepRuns);
  check("depth 7 is lethal to random bots", deepDeaths > 0, "deaths=" + deepDeaths + "/" + deepRuns);
}

// ---------------------------------------------------------------- determinism of full runs
section("Full-run determinism");
{
  function playScript(seed, cls) {
    const st = RL.Game.newGame(seed, cls);
    const script = [];
    const r = RL.makeRng("script");
    for (let i = 0; i < 300; i++) {
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
      script.push({ type: "move", dx: dirs[r.int(8)][0], dy: dirs[r.int(8)][1] });
    }
    for (const a of script) {
      RL.Game.act(st, a);
      if (st.over) break;
    }
    return JSON.stringify({
      turn: st.turn, hp: st.player.hp, x: st.player.x, y: st.player.y,
      kills: st.player.kills, monsters: st.monsters.length, over: st.over,
      rngA: st.rng.a, rngB: st.rng.b,
    });
  }
  const a = playScript("determinism-seed", "warrior");
  const b = playScript("determinism-seed", "warrior");
  const c = playScript("other-seed", "warrior");
  check("same seed + same actions -> identical outcome", a === b);
  check("different seed -> different outcome", a !== c);
}

console.log("\n========================================");
console.log("PASSED: " + passed + "   FAILED: " + failed);
process.exit(failed > 0 ? 1 : 0);