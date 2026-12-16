/* smoke.js - headless tests for the open-world game logic.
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
require("../js/i18n.js");
require("../js/data.js");
require("../js/world.js");
require("../js/game.js");
require("../js/save.js");

const RL = global.RL;
const World = RL.World;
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
  for (let i = 0; i < 100; i++) if (a.next() !== b.next()) same = false;
  check("same seed -> same sequence", same);
  let diff = false;
  for (let i = 0; i < 100; i++) if (a.next() !== c.next()) { diff = true; break; }
  check("different seed -> different sequence", diff);
  const r = RL.makeRng("range-test");
  let inRange = true;
  for (let i = 0; i < 500; i++) { const v = r.range(3, 9); if (v < 3 || v > 9 || v !== Math.floor(v)) inRange = false; }
  check("range(3,9) stays in [3,9]", inRange);
}

// ---------------------------------------------------------------- world gen
section("Open world generation");
{
  const g1 = World.generate("seedA");
  const g2 = World.generate("seedA");
  let same = true;
  for (let i = 0; i < g1.pass.length; i++) if (g1.pass[i] !== g2.pass[i] || g1.biome[i] !== g2.biome[i]) { same = false; break; }
  check("generation is deterministic", same);
  check("different seed -> different world",
    JSON.stringify(Array.from(World.generate("seedB").biome.slice(0, 400))) !==
    JSON.stringify(Array.from(g1.biome.slice(0, 400))));

  let allConnected = true, biomesSeen = new Set(), solidOk = true;
  for (let s = 0; s < 12; s++) {
    const g = World.generate("conn-" + s);
    for (let i = 0; i < g.biome.length; i++) {
      biomesSeen.add(g.biome[i]);
      const solid = RL.BIOMES[g.biome[i]].solid ? 0 : 1;
      if (solid !== g.pass[i]) solidOk = false;
    }
    // BFS from spawn town must reach every other town and the shrine
    const dist = World.bfsDist(g, g.towns[0].x, g.towns[0].y);
    const targets = g.towns.concat([g.shrine]);
    for (const t of targets) {
      if (dist[World.idx(t.x, t.y)] < 0) allConnected = false;
    }
  }
  check("12 worlds: all towns + shrine reachable from spawn", allConnected);
  check("passability matches biome solidity", solidOk);
  check("multiple biomes present", biomesSeen.size >= 5, "biomes=" + biomesSeen.size);
}

// ---------------------------------------------------------------- new game
section("New game");
{
  const st = RL.Game.newGame("tester-1", "warrior");
  const d = RL.Game.derived(st);
  check("player starts in a town", !!RL.Game.inTown(st, st.player.x, st.player.y));
  check("player on passable ground", World.passAt(st.map, st.player.x, st.player.y) === 1);
  check("hp == maxHp at start", st.player.hp === d.maxHp);
  check("starting gold", st.player.gold === 30);
  check("towns spawned", st.map.towns.length === RL.CFG.TOWNS);
  check("npcs spawned", st.npcs.length === RL.CFG.TOWNS * 10, String(st.npcs.length));
  check("shops per town", st.shops.length === RL.CFG.TOWNS * 3);
  check("shops have stock", st.shops.every(s => s.stock.length > 0));
  check("monsters spawned", st.monsters.length > 100, String(st.monsters.length));
  check("loot spawned", st.items.length > 40, String(st.items.length));
  check("amulet exists", st.items.some(i => i.kind === "amulet"));
  check("bosses exist", ["bonelord", "voidmaw", "guardian"].every(b => st.monsters.some(m => m.type === b)));
  let monsOnLand = true, npcsOnLand = true;
  for (const m of st.monsters) if (!World.passAt(st.map, m.x, m.y)) monsOnLand = false;
  for (const n of st.npcs) if (!World.passAt(st.map, n.x, n.y)) npcsOnLand = false;
  check("all monsters on passable ground", monsOnLand);
  check("all npcs on passable ground", npcsOnLand);
  let noMonstersInTowns = true;
  for (const m of st.monsters) if (RL.Game.inTown(st, m.x, m.y)) noMonstersInTowns = false;
  check("no monsters spawn inside towns", noMonstersInTowns);
}

// ---------------------------------------------------------------- towns & buildings
section("Towns & buildings");
{
  const st = RL.Game.newGame("towns-test", "cleric");
  let allHaveKinds = true, minB = 99;
  for (let t = 0; t < st.map.towns.length; t++) {
    const bs = st.map.buildings.filter(b => b.town === t);
    minB = Math.min(minB, bs.length);
    for (const k of ["shop", "smithy", "tower", "tavern"]) {
      if (!bs.some(b => b.kind === k)) allHaveKinds = false;
    }
  }
  check("every town has the four trade buildings", allHaveKinds);
  check("towns have >= 4 buildings", minB >= 4, "min=" + minB);

  let inside = true;
  for (const n of st.npcs) {
    if (n.kind === "villager") continue;
    const kind = { merchant: "shop", smith: "smithy", wizard: "tower", inn: "tavern" }[n.kind];
    const b = st.map.buildings.find(b2 => b2.town === n.town && b2.kind === kind);
    if (!b || n.x < b.x0 || n.x > b.x1 || n.y < b.y0 || n.y > b.y1) inside = false;
  }
  check("shopkeepers stand inside their buildings", inside);

  let doorsOk = true, wallsOk = true;
  for (const b of st.map.buildings) {
    if (World.biomeAt(st.map, b.doorX, b.doorY) !== 12) doorsOk = false;
    if (World.passAt(st.map, b.doorX, b.doorY) !== 1) doorsOk = false;
    if (World.passAt(st.map, b.x0, b.y0) !== 0) wallsOk = false;
    if (World.passAt(st.map, b.ix, b.iy) !== 1) wallsOk = false;
  }
  check("doors are passable", doorsOk);
  check("walls solid, interiors open", wallsOk);

  const dist = World.bfsDist(st.map, st.map.towns[0].x, st.map.towns[0].y);
  let allReach = true;
  for (const n of st.npcs) if (dist[World.idx(n.x, n.y)] < 0) allReach = false;
  for (const t of st.map.towns) if (dist[World.idx(t.x, t.y)] < 0) allReach = false;
  check("all npcs + towns reachable from spawn", allReach);

  // city walls & gates
  let wallsSolid = true, gatesOk = true;
  for (const town of st.map.towns) {
    const R = RL.CFG.TOWN_WALL;
    let gates = 0;
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== R) continue;
        const x = town.x + dx, y = town.y + dy;
        if (!World.inBounds(x, y)) continue;
        const b = st.map.biome[World.idx(x, y)];
        if (b === 13) { if (World.passAt(st.map, x, y)) wallsSolid = false; }
        else if (b === 14) { gates++; if (!World.passAt(st.map, x, y)) gatesOk = false; }
      }
    }
    if (gates < 1) gatesOk = false;
  }
  check("city walls are solid", wallsSolid);
  check("every town has at least one gate", gatesOk);
}

// ---------------------------------------------------------------- i18n
section("i18n");
{
  const saved = RL.lang;
  RL.lang = "de";
  check("de translation used", RL.t("game.title") === "Der Fluch des Drachen");
  RL.lang = "fr";
  check("param substitution", RL.t("log.hit", { m: "goblin", d: 5 }) === "Tu frappes goblin pour 5.");
  RL.lang = "xx";
  check("unknown lang falls back to en", RL.t("game.title") === "Curse of the Dragon");
  RL.lang = saved;
}

// ---------------------------------------------------------------- leveling
section("Leveling & stats");
{
  const st = RL.Game.newGame("lvl-test", "rogue");
  const before = st.player.str;
  RL.Game.gainXp(st, 500);
  check("levels gained", st.player.level > 1);
  check("stat points granted", st.player.points > 0);
  const pts = st.player.points;
  RL.Game.spendPoint(st, "str");
  check("spending a point raises STR", st.player.str === before + 1);
  check("spending reduces points", st.player.points === pts - 1);
  check("xp curve increasing", RL.xpNeeded(2) > RL.xpNeeded(1) && RL.xpNeeded(5) > RL.xpNeeded(4));
}

// ---------------------------------------------------------------- trading
section("Trading & inn");
{
  const st = RL.Game.newGame("trade-test", "warrior");
  const shop = st.shops.find(s => s.kind === "merchant");
  const item = shop.stock[0];
  st.player.gold = 1000;
  const goldBefore = st.player.gold, stockBefore = shop.stock.length;
  RL.Game.buyItem(st, shop, 0);
  check("buy: gold decreases", st.player.gold === goldBefore - item.price);
  check("buy: stock shrinks", shop.stock.length === stockBefore - 1);
  check("buy: item in inventory", st.player.inv.some(i => i.name === item.name));
  // can't afford
  st.player.gold = 0;
  const okBroke = RL.Game.buyItem(st, shop, 0);
  check("buy: broke -> refused", okBroke === false);
  // sell
  st.player.gold = 0;
  RL.Game.sellItem(st, shop, 0);
  check("sell: gold increases", st.player.gold > 0);
  check("sell: item leaves inventory, enters stock", shop.stock.length === stockBefore);
  // inn rest
  st.player.hp = 1;
  st.player.gold = 10000;
  const innNpc = st.npcs.find(n => n.kind === "inn");
  st.player.x = innNpc.x; st.player.y = innNpc.y + 1;
  check("inn rest heals", RL.Game.innRest(st) === true && st.player.hp === RL.Game.derived(st).maxHp);
  st.player.gold = 0;
  st.player.hp = 1;
  check("inn rest without gold refused", RL.Game.innRest(st) === false);
}

// ---------------------------------------------------------------- town sanctuary
section("Town sanctuary");
{
  const st = RL.Game.newGame("safe-test", "warrior");
  const town = st.map.towns[0];
  st.player.x = town.x; st.player.y = town.y;
  const m = { id: 99999, type: "orc", x: town.x + 1, y: town.y, hp: 50, maxHp: 50, dmg: [5, 9], xp: 10, evd: 10, aggro: true, phase: 0, elite: false };
  st.monsters.push(m);
  const hpBefore = st.player.hp;
  for (let i = 0; i < 10; i++) RL.Game.act(st, { type: "wait" });
  check("monsters cannot hurt you in town", st.player.hp === hpBefore);
  check("aggro resets in town", m.aggro === false);
}

// ---------------------------------------------------------------- victory path
section("Amulet / victory");
{
  const st = RL.Game.newGame("amulet-test", "warrior");
  const am = st.items.find(i => i.kind === "amulet");
  check("amulet exists", !!am);
  st.monsters = st.monsters.filter(m => m.type !== "guardian");
  st.player.x = am.x + 1; st.player.y = am.y;
  if (World.passAt(st.map, st.player.x, st.player.y) !== 1) st.player.x = am.x - 1;
  const dx = Math.sign(am.x - st.player.x);
  RL.Game.act(st, { type: "move", dx, dy: 0 });
  check("amulet picked up", st.player.amuletTaken === true);
  check("victory flag set", st.player.victory === true);
}

// ---------------------------------------------------------------- save round trip
section("Save / load round trip");
{
  const st = RL.Game.newGame("save-test", "mage");
  const r = RL.makeRng("walk");
  for (let i = 0; i < 40; i++) {
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const d = dirs[r.int(4)];
    RL.Game.act(st, { type: "move", dx: d[0], dy: d[1] });
    if (st.over) break;
  }
  // buy something so shops persist
  const shop = st.shops[0];
  st.player.gold = 500;
  RL.Game.buyItem(st, shop, 0);
  const snap1 = RL.Save.serialize(st);
  RL.Save.write(st);
  check("save exists in storage", RL.Save.has());
  const info = RL.Save.info();
  check("save info readable", info && info.seed === "save-test");

  RL.Game.act(st, { type: "move", dx: 1, dy: 0 });
  RL.Game.act(st, { type: "move", dx: 0, dy: 1 });
  const loaded = RL.Save.read();
  check("load returns state", !!loaded);
  if (loaded) {
    const orig = JSON.parse(snap1);
    check("seed matches", loaded.seed === st.seed);
    check("turn matches snapshot", loaded.turn === orig.turn);
    check("player hp matches snapshot", loaded.player.hp === orig.player.hp);
    check("monster count matches", loaded.monsters.length === orig.monsters.length);
    check("npc count matches", loaded.npcs.length === orig.npcs.length);
    check("shop stock matches (purchase persisted)",
      loaded.shops[0].stock.length === orig.shops[0].stock.length);
    check("explored fog restored", loaded.map.explored.some(v => v === 1));
    check("rng state restored", loaded.rng.a === orig.rng.a);
    check("terrain identical", loaded.map.pass.every((v, i) => v === World.generate(st.seed).pass[i]));
  }
}

// ---------------------------------------------------------------- long random simulation
section("Random bot simulation (invariants)");
{
  let crashes = 0, monsterStack = 0, badHp = 0, wallPlayer = 0, kills = 0;
  let monsterInTown = 0, npcStack = 0;
  const classKeys = Object.keys(RL.CLASSES);
  for (let s = 0; s < 3; s++) {
    for (let ci = 0; ci < classKeys.length; ci++) {
      const st = RL.Game.newGame("sim-" + s + "-" + ci, classKeys[ci]);
      const r = RL.makeRng("bot-" + s + "-" + ci);
      // drop the bot into the wilds: towns are walled and a random walker
      // would never find the gates, so simulate outside where the action is
      const t0 = st.map.towns[0];
      for (let tries = 0; tries < 400; tries++) {
        const wx = 5 + Math.floor(r.next() * (RL.CFG.MAP_W - 10));
        const wy = 5 + Math.floor(r.next() * (RL.CFG.MAP_H - 10));
        if (RL.World.passAt(st.map, wx, wy) && !RL.Game.inTown(st, wx, wy)) {
          st.player.x = wx; st.player.y = wy; break;
        }
      }
      RL.World.computeFov(st.map, st.player.x, st.player.y);
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
      try {
        for (let t = 0; t < 900 && !st.over; t++) {
          const roll = r.next();
          // fight back: bump an adjacent monster when one is there, else roam
          let adj = null;
          for (const m of st.monsters) {
            if (m.hp <= 0) continue;
            if (Math.max(Math.abs(m.x - st.player.x), Math.abs(m.y - st.player.y)) === 1) { adj = m; break; }
          }
          if (adj && roll < 0.8) {
            RL.Game.act(st, { type: "move", dx: Math.sign(adj.x - st.player.x), dy: Math.sign(adj.y - st.player.y) });
          } else if (roll < 0.9) {
            const d = dirs[r.int(8)];
            RL.Game.act(st, { type: "move", dx: d[0], dy: d[1] });
          } else if (roll < 0.95) {
            RL.Game.act(st, { type: "wait" });
          } else {
            const spells = RL.CLASSES[st.player.cls].spells;
            if (spells.length) RL.Game.act(st, { type: "cast", spell: spells[r.int(spells.length)] });
            else if (st.player.inv.length) RL.Game.useItem(st, r.int(st.player.inv.length));
          }
          // drink a healing potion when hurt, so runs last long enough to
          // exercise the invariants
          const dstat = RL.Game.derived(st);
          if (st.player.hp < dstat.maxHp * 0.4 && st.player.inv.length) {
            for (let ii = 0; ii < st.player.inv.length; ii++) {
              const it = st.player.inv[ii];
              if (it.kind === "potion" && it.ptype === "heal") { RL.Game.useItem(st, ii); break; }
            }
          }
          if (World.passAt(st.map, st.player.x, st.player.y) !== 1) wallPlayer++;
          const dd = RL.Game.derived(st);
          if (st.player.hp > dd.maxHp || st.player.hp < 0) badHp++;
          if (st.player.mana > dd.maxMana || st.player.mana < 0) badHp++;
          const seen = new Set(), seenNpc = new Set();
          for (const m of st.monsters) {
            if (World.passAt(st.map, m.x, m.y) !== 1) wallPlayer++;
            const k = m.x + "," + m.y;
            if (seen.has(k)) monsterStack++;
            seen.add(k);
            if (RL.Game.inTown(st, m.x, m.y)) monsterInTown++;
          }
          for (const n of st.npcs) {
            const k = n.x + "," + n.y;
            if (seenNpc.has(k)) npcStack++;
            seenNpc.add(k);
          }
        }
        kills += st.player.kills;
      } catch (e) {
        crashes++;
        console.log("    crash: " + e.stack);
      }
    }
  }
  check("12 simulated runs, zero crashes", crashes === 0, String(crashes));
  check("player/monsters never inside solids", wallPlayer === 0);
  check("no two monsters share a tile", monsterStack === 0);
  check("no two npcs share a tile", npcStack === 0);
  check("hp/mana always in range", badHp === 0);
  check("monsters stay out of towns", monsterInTown === 0, String(monsterInTown));
  check("bots actually killed things", kills > 10, "kills=" + kills);

  // Danger: bots dropped far from home should sometimes die.
  let deepDeaths = 0;
  for (let s = 0; s < 8; s++) {
    const st = RL.Game.newGame("danger-" + s, classKeys[s % 4]);
    const t0 = st.map.towns[0];
    // teleport to a far ring
    let best = null, bestD = -1;
    for (let i = 0; i < 400; i++) {
      const x = 5 + ((s * 37 + i * 91) % (RL.CFG.MAP_W - 10));
      const y = 5 + ((s * 53 + i * 67) % (RL.CFG.MAP_H - 10));
      if (World.passAt(st.map, x, y) !== 1) continue;
      const d = Math.hypot(x - t0.x, y - t0.y);
      if (d > bestD) { bestD = d; best = { x, y }; }
    }
    if (best) { st.player.x = best.x; st.player.y = best.y; }
    const r = RL.makeRng("deepbot-" + s);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    try {
      for (let t = 0; t < 1200 && !st.over; t++) {
        const d = dirs[r.int(8)];
        RL.Game.act(st, { type: "move", dx: d[0], dy: d[1] });
      }
    } catch (e) { crashes++; }
    if (st.over) deepDeaths++;
  }
  check("far lands are lethal to random bots", deepDeaths > 0, "deaths=" + deepDeaths + "/8");
}

// ---------------------------------------------------------------- determinism
section("Full-run determinism");
{
  function playScript(seed, cls) {
    const st = RL.Game.newGame(seed, cls);
    const script = [];
    const r = RL.makeRng("script");
    for (let i = 0; i < 300; i++) {
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
      const d = dirs[r.int(8)];
      script.push({ type: "move", dx: d[0], dy: d[1] });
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