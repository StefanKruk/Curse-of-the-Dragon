/* smoke.js - headless tests for the open-world game logic.
   Run: node test/smoke.js */
"use strict";

// Browser-ish globals the modules expect.
global.window = global;
global.localStorage = {
  _m: {},
  get length() { return Object.keys(this._m).length; },
  key(i) { const ks = Object.keys(this._m); return i < ks.length ? ks[i] : null; },
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._m, k) ? this._m[k] : null; },
  setItem(k, v) { this._m[k] = String(v); },
  removeItem(k) { delete this._m[k]; },
};

require("../js/rng.js");
require("../js/storage.js");
require("../js/events.js");
require("../js/i18n.js");
require("../js/sound.js");
require("../js/music.js");
require("../js/data.js");
require("../js/schema.js");
require("../js/achievements/core.js");
require("../js/achievements/firstkill.js");
require("../js/achievements/unique.js");
require("../js/achievements/ring5.js");
require("../js/achievements/survive.js");
require("../js/achievements/win.js");
require("../js/world.js");
require("../js/game/core.js");
require("../js/game/items.js");
require("../js/game/world.js");
require("../js/game/combat.js");
require("../js/game/turns.js");
require("../js/game/economy.js");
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

// ---------------------------------------------------------------- sound
section("Sound");
{
  const fs = require("fs");
  check("sound registry exists", RL.SFX && Object.keys(RL.SFX).length >= 15);
  // every effect the game triggers must be declared in the registry
  // (the rules core is split across js/game/*.js; scan them all)
  const used = {};
  fs.readdirSync(__dirname + "/../js/game").forEach((f) => {
    const src = fs.readFileSync(__dirname + "/../js/game/" + f, "utf8");
    const fileRe = /sfx\("([a-z]+)"\)/g;
    let mm;
    while ((mm = fileRe.exec(src))) used[mm[1]] = true;
  });
  check("game.js triggers a healthy number of effects", Object.keys(used).length >= 12,
    "used=" + Object.keys(used).length);
  const missing = Object.keys(used).filter(n => !RL.SFX[n]);
  check("every sfx() name is declared in RL.SFX", missing.length === 0, missing.join(","));
  // headless (no WebAudio): play/toggle/unlock must be safe no-ops
  let threw = false;
  try { RL.Sound.play("hit"); RL.Sound.play("nope"); RL.Sound.unlock(); } catch (e) { threw = true; }
  check("sound degrades gracefully without WebAudio", !threw);
  const wasMuted = RL.Sound.muted();
  const nowMuted = RL.Sound.toggle();
  check("mute toggle flips state", nowMuted === !wasMuted);
  RL.Sound.toggle(); // restore
}

// ---------------------------------------------------------------- music
section("Music");
{
  check("music module loads alongside sound", !!RL.Music);
  const scenes = RL.Music.scenes();
  check("three scenes defined: title, town, wild",
    scenes.indexOf("title") !== -1 && scenes.indexOf("town") !== -1 && scenes.indexOf("wild") !== -1,
    scenes.join(","));
  // headless (no WebAudio): every entry point must be a safe no-op
  let threw = false;
  try {
    RL.Music.setScene("title");
    RL.Music.setScene("town");
    RL.Music.setScene("wild");
    RL.Music.setScene("bogus-scene"); // unknown scenes ignored
    RL.Music.setScene("town");
  } catch (e) { threw = true; }
  check("music degrades gracefully without WebAudio", !threw);
  const wasOn = RL.Music.enabled();
  const nowOn = RL.Music.toggle();
  check("music toggle flips state", nowOn === !wasOn);
  RL.Music.toggle(); // restore

  // rapid scene switches interleaved with toggles must stay safe
  let churnThrew = false;
  try {
    for (let i = 0; i < 30; i++) {
      RL.Music.setScene(i % 3 === 0 ? "title" : i % 3 === 1 ? "town" : "wild");
      RL.Music.toggle();
      RL.Music.setScene("wild");
    }
  } catch (e) { churnThrew = true; }
  check("rapid scene/toggle churn stays safe", !churnThrew);
  if (!RL.Music.enabled()) RL.Music.toggle(); // leave music on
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
  check("bosses exist", ["bonelord", "voidmaw", "dragon"].every(b => st.monsters.some(m => m.type === b)));
  let monsOnLand = true, npcsOnLand = true;
  for (const m of st.monsters) if (!World.passAt(st.map, m.x, m.y)) monsOnLand = false;
  for (const n of st.npcs) if (!World.passAt(st.map, n.x, n.y)) npcsOnLand = false;
  check("all monsters on passable ground", monsOnLand);
  check("all npcs on passable ground", npcsOnLand);
  let noMonstersInTowns = true;
  for (const m of st.monsters) if (RL.Game.inTown(st, m.x, m.y)) noMonstersInTowns = false;
  check("no monsters spawn inside towns", noMonstersInTowns);
}

// ---------------------------------------------------------------- dungeons & doors
section("Dungeons, locked doors & keys");
{
  const g1 = World.generate("dun-gen");
  check("bigger world", RL.CFG.MAP_W >= 300 && RL.CFG.MAP_H >= 180);
  check("four towns", g1.towns.length === 4);
  check("dungeons generated", g1.dungeons.length === RL.CFG.DUNGEONS,
    String(g1.dungeons.length));
  check("dungeons deterministic",
    JSON.stringify(g1.dungeons) === JSON.stringify(World.generate("dun-gen").dungeons));
  check("dungeon tiers valid", g1.dungeons.every(d => d.tier >= 0 && d.tier <= 2));
  let dunOk = true;
  for (const d of g1.dungeons) {
    if (g1.biome[World.idx(d.doorX, d.doorY)] !== 15) dunOk = false;      // door locked
    if (g1.pass[World.idx(d.doorX, d.doorY)]) dunOk = false;              // ...and impassable
    if (g1.biome[World.idx(d.x0, d.y0)] !== 13) dunOk = false;            // corner wall solid
    if (!g1.pass[World.idx((d.x0 + d.x1) >> 1, (d.y0 + d.y1) >> 1)]) dunOk = false; // floor open
    // door sits on the perimeter
    const onRing = d.doorX === d.x0 || d.doorX === d.x1 || d.doorY === d.y0 || d.doorY === d.y1;
    if (!onRing) dunOk = false;
  }
  check("dungeon walls solid, door locked & on the ring", dunOk);

  // contents: monsters, raw-material loot, guard keys
  const st = RL.Game.newGame("dungeon-test", "warrior");
  let withMonsters = 0, withLoot = 0, withMat = 0, keysGuarded = 0, tiered = 0;
  for (const dg of st.dungeons) {
    const inD = (e) => e.x >= dg.x0 && e.x <= dg.x1 && e.y >= dg.y0 && e.y <= dg.y1;
    const mons = st.monsters.filter(m => inD(m)).length;
    const loot = st.items.filter(it => inD(it));
    if (mons >= 4) withMonsters++;
    if (loot.length >= 3) withLoot++;
    if (loot.some(it => it.kind === "material")) withMat++;
    if (dg.tier >= 1) { tiered++; if (loot.some(it => it.kind === "key")) keysGuarded++; }
  }
  check("every dungeon holds monsters", withMonsters === st.dungeons.length,
    withMonsters + "/" + st.dungeons.length);
  check("every dungeon holds loot", withLoot === st.dungeons.length);
  check("dungeons hold raw materials", withMat >= st.dungeons.length - 1);
  check("keeps & vaults guard a key", keysGuarded === tiered,
    keysGuarded + "/" + tiered);

  // locked-door interaction
  const dg = st.dungeons[0];
  let spot = null;
  for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (World.passAt(st.map, dg.doorX + d[0], dg.doorY + d[1])) { spot = d; break; }
  }
  check("door has a passable outside", !!spot);
  st.player.x = dg.doorX + spot[0]; st.player.y = dg.doorY + spot[1];
  RL.Game.act(st, { type: "move", dx: -spot[0], dy: -spot[1] });
  check("locked door refuses without a key",
    st.map.biome[World.idx(dg.doorX, dg.doorY)] === 15);
  const turnBefore = st.turn;
  RL.Game.act(st, { type: "move", dx: -spot[0], dy: -spot[1] });
  check("refusal is a free action", st.turn === turnBefore);
  // now with a key
  st.player.inv.push({ kind: "key", nameKey: "item.key" });
  RL.Game.act(st, { type: "move", dx: -spot[0], dy: -spot[1] });
  check("key opens the door",
    st.map.biome[World.idx(dg.doorX, dg.doorY)] === 14 &&
    World.passAt(st.map, dg.doorX, dg.doorY) === 1);
  check("key is consumed", !st.player.inv.some(i => i.kind === "key"));
  check("turning the key costs a turn", st.turn === turnBefore + 1);
  check("opened door recorded", st.openedDoors.indexOf(dg.id) !== -1);
  RL.Game.act(st, { type: "move", dx: -spot[0], dy: -spot[1] });
  check("player walks through the open door",
    st.player.x === dg.doorX && st.player.y === dg.doorY);
  check("region names the dungeon", RL.Game.regionName(st) === RL.t(dg.nameKey));

  // opened door survives save/load
  RL.Save.write(st);
  const loaded = RL.Save.read();
  check("opened door persists",
    loaded.map.biome[World.idx(dg.doorX, dg.doorY)] === 14 &&
    loaded.map.pass[World.idx(dg.doorX, dg.doorY)] === 1);

  // keys: wizard stocks them, elites drop them
  const wizard = st.shops.find(s => s.kind === "wizard");
  check("wizard sells a key", wizard.stock.some(i => i.kind === "key"));
  const st2 = RL.Game.newGame("keydrop-test", "warrior");
  st2.monsters = [];
  for (let i = 0; i < 30; i++) {
    st2.monsters.push({
      id: 80000 + i, type: "rat", x: st2.player.x + 1, y: st2.player.y,
      hp: 1, maxHp: 1, dmg: [0, 0], xp: 1, evd: 0, aggro: false, phase: 0, elite: true,
    });
    RL.Game.act(st2, { type: "move", dx: 1, dy: 0 }); // bump-kill
  }
  const keyDrops = st2.items.filter(it => it.kind === "key").length;
  check("elites drop keys (statistical)", keyDrops >= 1, "drops=" + keyDrops);
  // shops refuse to buy keys back
  const st3 = RL.Game.newGame("keysell-test", "warrior");
  st3.player.inv.push({ kind: "key", nameKey: "item.key" });
  const shop3 = st3.shops.find(s => s.kind === "merchant");
  check("shops do not buy keys",
    RL.Game.sellItem(st3, shop3, 0) === false &&
    st3.player.inv.some(i => i.kind === "key"));
}

// ---------------------------------------------------------------- enchanting
section("Enchanting");
{
  const st = RL.Game.newGame("ench-test", "warrior");
  const p = st.player;
  p.gold = 1000;
  for (let i = 0; i < 10; i++) p.inv.push({ kind: "material", mat: "dust", nameKey: "mat.dust" });

  const list = RL.Game.enchantable(st);
  check("enchantable lists worn pieces", list.length >= 2);

  // enchant the weapon (pool: might/keen)
  const base = RL.Game.derived(st);
  check("weapon enchant succeeds", RL.Game.doEnchant(st, { item: p.weapon }) === true);
  check("weapon carries an enchant", !!p.weapon.ench);
  check("weapon enchant from the weapon pool",
    RL.ENCH.weapon.indexOf(p.weapon.ench) !== -1);
  check("dust consumed", RL.Game.countMat(st, "dust") === 10 - RL.CFG.ENCH_DUST);
  check("gold consumed", p.gold === 1000 - RL.CFG.ENCH_GOLD);
  let d = RL.Game.derived(st);
  let fx = RL.ENCH_FX[p.weapon.ench];
  check("weapon enchant effect applied",
    fx.melee ? d.melee[0] === base.melee[0] + fx.melee
      : Math.abs(d.crit - (base.crit + fx.crit)) < 1e-9);
  check("second enchant on same piece refused",
    RL.Game.doEnchant(st, { item: p.weapon }) === false);

  // enchant the armor (pool: turtle/vigor/swift)
  const base2 = RL.Game.derived(st);
  check("armor enchant succeeds", RL.Game.doEnchant(st, { item: p.armor }) === true);
  check("armor enchant from the armor pool",
    RL.ENCH.armor.indexOf(p.armor.ench) !== -1);
  d = RL.Game.derived(st);
  fx = RL.ENCH_FX[p.armor.ench];
  check("armor enchant effect applied",
    fx.def ? d.def === base2.def + fx.def
      : fx.hp ? d.maxHp === base2.maxHp + fx.hp
      : Math.abs(d.dodge - (base2.dodge + fx.dodge)) < 1e-9);

  // refusal without gold / without dust
  p.gold = 0;
  p.inv.push({ kind: "gear", slot: "head", name: "Spare Helm", def: 1 });
  const helm = p.inv[p.inv.length - 1];
  check("enchant without gold refused", RL.Game.doEnchant(st, { item: helm }) === false);
  p.gold = 1000;
  // drain all dust, then a fresh piece must be refused
  st.player.inv = st.player.inv.filter(i => !(i.kind === "material" && i.mat === "dust"));
  p.inv.push({ kind: "gear", slot: "feet", name: "Last Boots", def: 1 });
  const lastBoot = p.inv[p.inv.length - 1];
  check("enchant without dust refused", RL.Game.doEnchant(st, { item: lastBoot }) === false);

  // enchant persists through save
  p.gold = 1000;
  RL.Save.write(st);
  const loaded = RL.Save.read();
  check("enchant persists", loaded.player.weapon.ench === st.player.weapon.ench &&
    loaded.player.armor.ench === st.player.armor.ench);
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

// ---------------------------------------------------------------- class skills
section("Class skills (cooldown abilities)");
{
  // every class now has exactly two skills, all referencing real definitions
  const classKeys = Object.keys(RL.CLASSES);
  let kitOk = true, known = true;
  for (const k of classKeys) {
    const c = RL.CLASSES[k];
    if ((c.spells.length + (c.abilities || []).length) !== 2) kitOk = false;
    for (const a of c.abilities || []) if (!RL.ABILITIES[a]) known = false;
    for (const s of c.spells) if (!RL.SPELLS[s]) known = false;
  }
  check("every class carries exactly 2 skills", kitOk);
  check("all skill ids resolve", known);

  const st = RL.Game.newGame("skills-test", "warrior");
  const p = st.player;
  // dummy foe next to the player
  const m = { id: 99999, type: "orc", x: p.x + 1, y: p.y, hp: 500, maxHp: 500, dmg: [0, 1], xp: 5, evd: 0, aggro: false, phase: 0, elite: false };
  st.monsters.push(m);
  // keep other monsters away so the test is deterministic
  st.monsters = st.monsters.filter(mm => mm.id === 99999);
  const d = RL.Game.derived(st);

  // --- Mighty Slam: double melee damage, cooldown enforced
  const hpBefore = m.hp;
  RL.Game.act(st, { type: "ability", ability: "slam" });
  const dealt = hpBefore - m.hp;
  check("slam deals 2x melee damage", dealt >= d.melee[0] * 2 && dealt <= d.melee[1] * 2,
    "dealt=" + dealt);
  // the cooldown is stamped on the acting turn; act() then advances the turn
  check("slam sets its cooldown", p.cds && p.cds.slam === st.turn - 1 + RL.ABILITIES.slam.cd);
  m.hp = 500;
  RL.Game.act(st, { type: "ability", ability: "slam" });
  check("slam on cooldown is refused (free action)", m.hp === 500);
  const msgsBefore = st.msgs.length;
  RL.Game.act(st, { type: "ability", ability: "slam" });
  check("cooldown refusal is logged", st.msgs.length > msgsBefore);

  // --- Second Wind: heals ~25% max HP, cooldown enforced
  p.hp = 1;
  const maxHp = RL.Game.derived(st).maxHp;
  RL.Game.act(st, { type: "ability", ability: "secondwind" });
  check("secondwind heals a quarter of max HP",
    p.hp >= 1 + Math.floor(maxHp * 0.25) && p.hp <= 1 + Math.floor(maxHp * 0.25) + 5);
  check("secondwind sets its cooldown", p.cds.secondwind === st.turn - 1 + RL.ABILITIES.secondwind.cd);
  const hpAfterHeal = p.hp;
  p.hp = 1; // force low again; cooldown must still block
  RL.Game.act(st, { type: "ability", ability: "secondwind" });
  check("secondwind on cooldown is refused", p.hp === 1 && hpAfterHeal > 1);

  // --- class gating: mage cannot slam
  const st2 = RL.Game.newGame("skills-gate", "mage");
  check("wrong class cannot use the ability",
    RL.Game.act(st2, { type: "ability", ability: "slam" }) === false);
  check("unknown ability id refused",
    RL.Game.act(st, { type: "ability", ability: "hurtsfun" }) === false);

  // --- Backstab: triple damage, guaranteed
  const st3 = RL.Game.newGame("skills-rogue", "rogue");
  const p3 = st3.player;
  st3.monsters = st3.monsters.filter(mm => {
    const far = Math.max(Math.abs(mm.x - p3.x), Math.abs(mm.y - p3.y)) > 4;
    return far;
  });
  const m3 = { id: 99998, type: "rat", x: p3.x + 1, y: p3.y, hp: 500, maxHp: 500, dmg: [0, 1], xp: 5, evd: 0, aggro: false, phase: 0, elite: false };
  st3.monsters.push(m3);
  const d3 = RL.Game.derived(st3);
  const hp3 = m3.hp;
  RL.Game.act(st3, { type: "ability", ability: "backstab" });
  const dealt3 = hp3 - m3.hp;
  check("backstab deals 3x melee damage", dealt3 >= d3.melee[0] * 3 && dealt3 <= d3.melee[1] * 3,
    "dealt=" + dealt3);
  check("backstab sets its cooldown", p3.cds.backstab === st3.turn - 1 + RL.ABILITIES.backstab.cd);

  // --- Vanish: clears nearby aggro, refuses when nobody tracks you
  const st4 = RL.Game.newGame("skills-vanish", "rogue");
  const p4 = st4.player;
  st4.monsters = st4.monsters.filter(mm => Math.max(Math.abs(mm.x - p4.x), Math.abs(mm.y - p4.y)) > 8);
  check("vanish with nobody nearby is refused",
    RL.Game.act(st4, { type: "ability", ability: "vanish" }) === false);
  const chasers = [];
  for (let i = 0; i < 3; i++) {
    chasers.push({ id: 90000 + i, type: "orc", x: p4.x + 1 + i, y: p4.y, hp: 30, maxHp: 30, dmg: [2, 5], xp: 5, evd: 5, aggro: true, phase: 0, elite: false });
  }
  st4.monsters.push(...chasers);
  RL.Game.act(st4, { type: "ability", ability: "vanish" });
  check("vanish clears nearby aggro", chasers.every(c => c.aggro === false));
  check("vanish sets its cooldown", p4.cds.vanish === st4.turn - 1 + RL.ABILITIES.vanish.cd);

  // cooldowns tick with turns
  const st5 = RL.Game.newGame("skills-tick", "warrior");
  st5.player.cds = { slam: st5.turn + 3 };
  check("ability reports not ready during cooldown", RL.Game.abilityReady(st5, "slam") === false);
  for (let i = 0; i < 4; i++) RL.Game.act(st5, { type: "wait" });
  check("ability ready again after the cooldown passes", RL.Game.abilityReady(st5, "slam") === true);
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

// ---------------------------------------------------------------- gear slots
section("Gear slots");
{
  // smiths stock head/hands/feet gear
  const saw = { head: false, hands: false, feet: false };
  for (let s = 0; s < 6; s++) {
    const stx = RL.Game.newGame("gear-seed-" + s, "warrior");
    for (const shop of stx.shops) {
      for (const it of shop.stock) {
        if (it.kind === "gear" && saw[it.slot] !== undefined) saw[it.slot] = true;
      }
    }
  }
  check("smiths sell head/hands/feet gear", saw.head && saw.hands && saw.feet);

  const st = RL.Game.newGame("gear-test", "warrior");
  const p = st.player;
  check("new slots start empty", p.head === null && p.hands === null && p.feet === null);
  const defBefore = RL.Game.derived(st).def;
  p.inv.push({ kind: "gear", slot: "head", name: "Iron Helm", def: 3, tier: 2 });
  RL.Game.useItem(st, p.inv.length - 1);
  check("gear equips to its slot", p.head && p.head.name === "Iron Helm" && p.head.kind === "gear");
  check("head adds defense", RL.Game.derived(st).def === defBefore + 3);
  // swapping returns the old piece to the inventory (with kind intact)
  p.inv.push({ kind: "gear", slot: "head", name: "Great Helm", def: 4, tier: 3 });
  RL.Game.useItem(st, p.inv.length - 1);
  check("swap: new piece worn", p.head.name === "Great Helm");
  check("swap: old piece back in inventory, re-equipable",
    p.inv.some(i => i.name === "Iron Helm" && i.kind === "gear"));

  // auto-equip on pickup goes to the right slot and only when better
  const st3 = RL.Game.newGame("autoequip-test", "warrior");
  let spot = null;
  for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (World.passAt(st3.map, st3.player.x + d[0], st3.player.y + d[1])) { spot = d; break; }
  }
  check("autoequip test: passable neighbor found", !!spot);
  st3.items.push({ id: 900001, kind: "gear", slot: "feet", name: "Test Boots", def: 2, tier: 1, x: st3.player.x + spot[0], y: st3.player.y + spot[1] });
  RL.Game.act(st3, { type: "move", dx: spot[0], dy: spot[1] });
  check("picked-up gear auto-equips to feet", st3.player.feet && st3.player.feet.name === "Test Boots");
  // worse gear on the ground stays in the pack
  st3.items.push({ id: 900002, kind: "gear", slot: "feet", name: "Poor Boots", def: 1, tier: 0, x: st3.player.x, y: st3.player.y });
  // walk off and back onto the tile to pick it up again
  if (World.passAt(st3.map, st3.player.x - spot[0], st3.player.y - spot[1])) {
    RL.Game.act(st3, { type: "move", dx: -spot[0], dy: -spot[1] });
    RL.Game.act(st3, { type: "move", dx: spot[0], dy: spot[1] });
    check("worse gear is kept, not auto-equipped",
      st3.player.inv.some(i => i.name === "Poor Boots") && st3.player.feet.name === "Test Boots");
  }

  // gear-menu shortcut: equip the best spare for a slot
  const st4 = RL.Game.newGame("equipbest-test", "warrior");
  check("equipBestFor: no spares -> false", RL.Game.equipBestFor(st4, "head") === false);
  check("equipBestFor: unknown slot -> false", RL.Game.equipBestFor(st4, "ring") === false);
  st4.player.inv.push({ kind: "gear", slot: "head", name: "Cap", def: 1 });
  st4.player.inv.push({ kind: "gear", slot: "head", name: "Great Helm", def: 4 });
  st4.player.inv.push({ kind: "gear", slot: "head", name: "Better Helm", def: 3 });
  check("equipBestFor: picks the best spare", RL.Game.equipBestFor(st4, "head") === true);
  check("equipBestFor: best piece worn", st4.player.head.name === "Great Helm" && st4.player.head.def === 4);
  check("equipBestFor: spares stay in pack",
    st4.player.inv.some(i => i.name === "Cap") && st4.player.inv.some(i => i.name === "Better Helm"));
  // equipping again swaps: best spare wins, worn piece returns to the pack
  st4.player.inv.push({ kind: "gear", slot: "head", name: "Iron Helm", def: 2 });
  RL.Game.equipBestFor(st4, "head");
  check("equipBestFor: swap returns old piece",
    st4.player.head.name === "Better Helm" && st4.player.inv.some(i => i.name === "Great Helm"));
  // weapon slot works through the same helper
  st4.player.inv.push({ kind: "weapon", name: "Test Axe", dmg: [3, 7] });
  RL.Game.equipBestFor(st4, "weapon");
  check("equipBestFor: weapon slot equips", st4.player.weapon.name === "Test Axe");
}

// ---------------------------------------------------------------- gathering
section("Gather nodes & materials");
{
  const g1 = World.generate("node-seed");
  const g2 = World.generate("node-seed");
  check("node placement is deterministic", JSON.stringify(g1.nodes) === JSON.stringify(g2.nodes));
  check("both node kinds generated",
    g1.nodes.some(n => n.kind === "ore") && g1.nodes.some(n => n.kind === "herb"),
    "ore=" + g1.nodes.filter(n => n.kind === "ore").length + " herb=" + g1.nodes.filter(n => n.kind === "herb").length);
  let onLand = true, notTown = true;
  for (const n of g1.nodes) {
    if (!World.passAt(g1, n.x, n.y)) onLand = false;
    for (const t of g1.towns) {
      if (Math.max(Math.abs(n.x - t.x), Math.abs(n.y - t.y)) <= RL.CFG.TOWN_SAFE) notTown = false;
    }
  }
  check("nodes stand on passable ground", onLand);
  check("no nodes inside town sanctuaries", notTown);

  const st = RL.Game.newGame("gather-test", "warrior");
  check("state carries live nodes", st.nodes.length > 50 && st.nodes.every(n => n.ready === true));

  // find a node with a passable, monster-free east neighbor to walk onto it from
  let target = null;
  for (const n of st.nodes) {
    if (!World.passAt(st.map, n.x + 1, n.y)) continue;
    if (st.monsters.some(m => m.hp > 0 && Math.max(Math.abs(m.x - n.x), Math.abs(m.y - n.y)) <= 3)) continue;
    target = n; break;
  }
  check("found a harvestable node", !!target);
  // clear the area so wandering monsters can't interrupt the walk
  st.monsters = st.monsters.filter(m =>
    Math.max(Math.abs(m.x - target.x), Math.abs(m.y - target.y)) > 3);
  st.player.x = target.x + 1; st.player.y = target.y;
  const turnAtStep = st.turn;
  RL.Game.act(st, { type: "move", dx: -1, dy: 0 });
  const mats = st.player.inv.filter(i => i.kind === "material");
  check("stepping on a node gathers materials", mats.length >= 1);
  check("gathered material is ore or dust",
    mats.every(i => i.mat === "ore" || i.mat === "dust"));
  check("node is spent with a respawn turn",
    target.ready === false && target.respawnAt === turnAtStep + RL.CFG.NODE_RESPAWN);

  // walking over it again while spent yields nothing
  // (count UNITS: harvesting merges into stacks, entries stay put)
  const matUnits = () => st.player.inv.filter(i => i.kind === "material")
    .reduce((a, i) => a + (i.count || 1), 0);
  const matCount = matUnits();
  RL.Game.act(st, { type: "move", dx: 1, dy: 0 });
  RL.Game.act(st, { type: "move", dx: -1, dy: 0 });
  check("spent node yields nothing", matUnits() === matCount);

  // after the respawn interval it works again
  // (the player stands ON the node after the check above: step off, then back on)
  target.respawnAt = st.turn;
  RL.Game.act(st, { type: "wait" });
  check("node respawns after its interval", target.ready === true);
  RL.Game.act(st, { type: "move", dx: 1, dy: 0 });
  RL.Game.act(st, { type: "move", dx: -1, dy: 0 });
  check("respawned node yields again", matUnits() > matCount);
}

// ---------------------------------------------------------------- smithing
section("Smith upgrades");
{
  const st = RL.Game.newGame("smith-test", "warrior");
  const p = st.player;
  p.gold = 100000;

  // weapons run on ore
  const wpn = p.weapon;
  const cost = RL.Game.upgradeCost(wpn);
  check("weapon upgrade costs ore", cost.mat === "ore" && cost.mats === 1 && cost.gold === 25);
  const meleeBefore = RL.Game.derived(st).melee[1];
  p.inv.push({ kind: "material", mat: "ore", nameKey: "mat.ore" });
  check("upgrade succeeds with mats + gold", RL.Game.doUpgrade(st, { item: wpn }) === true);
  check("plus increments", wpn.plus === 1);
  check("ore consumed", RL.Game.countMat(st, "ore") === 0);
  check("melee damage raised by 1", RL.Game.derived(st).melee[1] === meleeBefore + 1);
  check("second upgrade costs more", RL.Game.upgradeCost(wpn).mats === 2 && RL.Game.upgradeCost(wpn).gold === 50);
  check("upgrade without materials refused", RL.Game.doUpgrade(st, { item: wpn }) === false && wpn.plus === 1);

  // armor & slot gear run on dust
  const arm = p.armor;
  const defBefore = RL.Game.derived(st).def;
  const acost = RL.Game.upgradeCost(arm);
  check("armor upgrade costs dust", acost.mat === "dust");
  for (let i = 0; i < acost.mats; i++) p.inv.push({ kind: "material", mat: "dust", nameKey: "mat.dust" });
  RL.Game.doUpgrade(st, { item: arm });
  check("armor def raised", arm.plus === 1 && RL.Game.derived(st).def === defBefore + 1);

  p.gold = 0;
  for (let i = 0; i < 20; i++) p.inv.push({ kind: "material", mat: "dust", nameKey: "mat.dust" });
  check("upgrade without gold refused", RL.Game.doUpgrade(st, { item: arm }) === false);

  // hard cap
  p.gold = 1000000;
  for (let i = 0; i < 200; i++) p.inv.push({ kind: "material", mat: "dust", nameKey: "mat.dust" });
  for (let k = 0; k < RL.CFG.UPGRADE_MAX + 3; k++) RL.Game.doUpgrade(st, { item: arm });
  check("upgrade capped at UPGRADE_MAX", arm.plus === RL.CFG.UPGRADE_MAX, "plus=" + arm.plus);

  // the workbench list covers worn pieces and spare gear
  p.inv.push({ kind: "gear", slot: "hands", name: "Spare Gauntlets", def: 2 });
  const list = RL.Game.upgradable(st);
  check("workbench lists weapon + chest + spare gear", list.length >= 3 && list[0].item === p.weapon);

  // materials are sellable loot with trade value
  check("materials have sell value",
    RL.Game.sellPrice({ kind: "material", mat: "ore", nameKey: "mat.ore" }) > 0);
  check("upgraded gear sells for more",
    RL.Game.sellPrice({ kind: "armor", name: "X", def: 2, plus: 2 }) >
    RL.Game.sellPrice({ kind: "armor", name: "X", def: 2 }));
}

// ---------------------------------------------------------------- city fog lift
section("City fog lift");
{
  const R = RL.CFG.TOWN_SAFE;
  function areaState(map, town, arr) {
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        if (arr[World.idx(town.x + dx, town.y + dy)] !== 1) return false;
      }
    }
    return true;
  }

  const st = RL.Game.newGame("fog-test", "warrior");
  const town0 = st.map.towns[0];
  // spawn is at the gate, inside the sanctuary: the city is lit, the wilds are not
  check("gate spawn: the city precinct is fully lit", areaState(st.map, town0, st.map.visible));
  check("gate spawn: the wilds stay fogged", !st.map.visible.every(v => v === 1));

  // far land outside every city is neither visible nor remembered at spawn
  function farWildTile() {
    for (let i = 0; i < 4000; i++) {
      const x = 5 + (i * 37) % (RL.CFG.MAP_W - 10);
      const y = 5 + (i * 53) % (RL.CFG.MAP_H - 10);
      let near = false;
      for (const t of st.map.towns) {
        if (Math.max(Math.abs(x - t.x), Math.abs(y - t.y)) <= R + 3) near = true;
      }
      if (!near) return { x, y };
    }
    return null;
  }
  const far = farWildTile();
  check("found a far wild tile", !!far);
  check("far wilds stay unexplored at spawn",
    st.map.explored[World.idx(far.x, far.y)] !== 1 && st.map.visible[World.idx(far.x, far.y)] !== 1);

  // stand in the second city: it lights up, the rest of the world does not
  const town1 = st.map.towns[1];
  st.player.x = town1.x; st.player.y = town1.y;
  RL.Game.act(st, { type: "wait" });
  check("in a city: that city is fully lit", areaState(st.map, town1, st.map.visible));
  check("in a city: the rest of the map stays fogged", !st.map.visible.every(v => v === 1));
  check("in a city: the visited city is remembered", areaState(st.map, town1, st.map.explored));

  // step out into the wilds: normal fog of war
  let wild = null;
  for (let i = 0; i < 2000 && !wild; i++) {
    const wx = 5 + (i * 37) % (RL.CFG.MAP_W - 10);
    const wy = 5 + (i * 53) % (RL.CFG.MAP_H - 10);
    if (!World.passAt(st.map, wx, wy)) continue;
    if (RL.Game.inTown(st, wx, wy)) continue;
    let near = false;
    for (const t of st.map.towns) {
      if (Math.max(Math.abs(wx - t.x), Math.abs(wy - t.y)) <= R + 2) near = true;
    }
    if (!near) wild = { x: wx, y: wy };
  }
  check("found a wild spot outside every city", !!wild);
  st.player.x = wild.x; st.player.y = wild.y;
  RL.Game.act(st, { type: "wait" });
  check("outside cities: fog of war applies", !st.map.visible.every(v => v === 1));
  check("outside: the city you left stays remembered", areaState(st.map, town1, st.map.explored));
  let localVisible = false;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (st.map.visible[World.idx(wild.x + dx, wild.y + dy)]) localVisible = true;
    }
  }
  check("local vision still works outside", localVisible);

  // re-entering a city lights it up again
  st.player.x = town0.x; st.player.y = town0.y;
  RL.Game.act(st, { type: "wait" });
  check("re-entering a city lights it again", areaState(st.map, town0, st.map.visible));
}

// ---------------------------------------------------------------- status effects
section("Status effects");
{
  // helpers: put the player in the open wilds, then an open neighbour tile
  function wildSpot(s) {
    for (let i = 0; i < 3000; i++) {
      const x = 5 + (i * 37) % (RL.CFG.MAP_W - 10);
      const y = 5 + (i * 53) % (RL.CFG.MAP_H - 10);
      if (RL.World.passAt(s.map, x, y) && !RL.Game.inTown(s, x, y)) return { x, y };
    }
    return null;
  }
  function openNeighbor(s, x, y) {
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    for (const d of dirs) {
      const nx = x + d[0], ny = y + d[1];
      if (RL.World.passAt(s.map, nx, ny) && RL.World.losClear(s.map, x, y, nx, ny)) return { x: nx, y: ny };
    }
    return null;
  }
  function dummy(s, type, x, y, id) {
    return { id, type, x, y, hp: 400, maxHp: 400, dmg: [0, 0], xp: 1, evd: 0, aggro: false, phase: 0, elite: false };
  }

  const st = RL.Game.newGame("status-test", "warrior");
  const p = st.player;
  st.monsters = [];
  const foe = dummy(st, "orc", p.x + 1, p.y, 70001);
  st.monsters.push(foe);

  // apply + refresh-not-stack + coexist cap
  RL.Game.addStatus(st, foe, "burn");
  check("burn applied", RL.Game.hasStatus(foe, "burn"));
  const t1 = foe.statuses[0].turns;
  RL.Game.addStatus(st, foe, "burn");
  check("re-apply refreshes, never stacks", foe.statuses.length === 1 && foe.statuses[0].turns >= t1);
  RL.Game.addStatus(st, foe, "poison");
  RL.Game.addStatus(st, foe, "bleed");
  RL.Game.addStatus(st, foe, "stun");
  check("four statuses coexist", foe.statuses.length === 4);
  RL.Game.addStatus(st, foe, "bone");
  check("cap rejects the fifth", foe.statuses.length === 4);

  // tick damage + decrement on an isolated burn, then expiry
  foe.statuses.length = 0;
  RL.Game.addStatus(st, foe, "burn");
  const hp0 = foe.hp;
  RL.Game.act(st, { type: "wait" });
  check("DoT ticks damage", foe.hp === hp0 - RL.STATUS.burn.power);
  const burnEntry = foe.statuses.find(s => s.id === "burn");
  check("DoT decrements turns", burnEntry && burnEntry.turns === RL.STATUS.burn.turns - 1);
  RL.Game.act(st, { type: "wait" });
  RL.Game.act(st, { type: "wait" });
  check("DoT expires at zero turns", !RL.Game.hasStatus(foe, "burn"));

  // stun blocks the action: a stunned, aggroed foe does not close distance
  st.monsters = [];
  const far = dummy(st, "orc", p.x + 3, p.y, 70002);
  far.aggro = true;
  st.monsters.push(far);
  RL.Game.addStatus(st, far, "stun");
  const fx = far.x;
  RL.Game.act(st, { type: "wait" });
  check("stunned monster idles", far.x === fx);

  // source: Fire Bolt burns a surviving foe (open wilds so LOS is clear)
  const stM = RL.Game.newGame("status-src", "mage");
  stM.monsters = [];
  stM.player.mana = 100;
  const wm = wildSpot(stM);
  stM.player.x = wm.x; stM.player.y = wm.y;
  const nb = openNeighbor(stM, wm.x, wm.y);
  const bf = dummy(stM, "orc", nb.x, nb.y, 70003);
  stM.monsters.push(bf);
  RL.World.computeFov(stM.map, wm.x, wm.y);
  RL.Game.act(stM, { type: "cast", spell: "firebolt" });
  check("Fire Bolt applies burn", RL.Game.hasStatus(bf, "burn"));

  // source: melee can stun ogres/trolls (probabilistic, fixed seed)
  const stO = RL.Game.newGame("status-stun", "warrior");
  stO.monsters = [];
  const wo = wildSpot(stO);
  stO.player.x = wo.x; stO.player.y = wo.y;
  const no = openNeighbor(stO, wo.x, wo.y);
  const og = dummy(stO, "ogre", no.x, no.y, 70004);
  stO.monsters.push(og);
  let stunned = false;
  for (let i = 0; i < 60 && !stunned; i++) {
    const ddx = Math.sign(og.x - stO.player.x), ddy = Math.sign(og.y - stO.player.y);
    RL.Game.act(stO, { type: "move", dx: ddx, dy: ddy });
    if (og.hp <= 0) og.hp = 400; // keep the dummy alive
    stunned = RL.Game.hasStatus(og, "stun");
  }
  check("melee can stun ogres", stunned);

  // source: serpent bites poison the player (probabilistic, fixed seed)
  const stS = RL.Game.newGame("status-poison", "warrior");
  stS.monsters = [];
  stS.player.hp = 400; stS.player.vit = 40;
  const ws = wildSpot(stS);
  stS.player.x = ws.x; stS.player.y = ws.y;
  const ns = openNeighbor(stS, ws.x, ws.y);
  const se = dummy(stS, "serpent", ns.x, ns.y, 70005);
  se.aggro = true;
  stS.monsters.push(se);
  let poisoned = false;
  for (let i = 0; i < 40 && !poisoned; i++) {
    RL.Game.act(stS, { type: "wait" });
    poisoned = RL.Game.hasStatus(stS.player, "poison");
  }
  check("serpent bite poisons", poisoned);

  // determinism: same seed + same script -> identical status outcomes
  function statusRun() {
    const s = RL.Game.newGame("status-det", "warrior");
    s.monsters = [];
    const f = dummy(s, "orc", s.player.x + 1, s.player.y, 70006);
    s.monsters.push(f);
    RL.Game.addStatus(s, f, "burn");
    RL.Game.addStatus(s, f, "poison");
    for (let i = 0; i < 12; i++) RL.Game.act(s, { type: "wait" });
    return JSON.stringify({ hp: f.hp, st: f.statuses, turn: s.turn });
  }
  check("status ticks are deterministic", statusRun() === statusRun());
}

// ---------------------------------------------------------------- uniques & the hunt
section("Uniques & the hunt");
{
  function openNbr(s, x, y) {
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    for (const d of dirs) {
      const nx = x + d[0], ny = y + d[1];
      if (RL.World.passAt(s.map, nx, ny)) return { x: nx, y: ny };
    }
    return null;
  }
  function ringTile(s, minRing) {
    for (let i = 0; i < 4000; i++) {
      const x = 5 + (i * 41) % (RL.CFG.MAP_W - 10);
      const y = 5 + (i * 67) % (RL.CFG.MAP_H - 10);
      if (!RL.World.passAt(s.map, x, y)) continue;
      if (RL.Game.inTown(s, x, y)) continue;
      if (RL.Game.ringAt(s, x, y) >= minRing) return { x, y };
    }
    return null;
  }

  // 2.1: shops and random loot never carry uniques
  let uniqueLeak = false;
  for (let s = 0; s < 6; s++) {
    const st = RL.Game.newGame("uniq-stock-" + s, "warrior");
    for (const shop of st.shops) for (const it of shop.stock) if (it.uid) uniqueLeak = true;
    for (const it of st.items) if (it.uid) uniqueLeak = true;
  }
  check("no uniques in shops or random loot", !uniqueLeak);

  // fixed stat block + guaranteed drop from the tied boss
  const st = RL.Game.newGame("uniq-drop", "warrior");
  const vm = st.monsters.find(m => m.type === "voidmaw");
  check("voidmaw exists", !!vm);
  vm.hp = 1;
  const nb = openNbr(st, vm.x, vm.y);
  st.player.x = nb.x; st.player.y = nb.y;
  RL.Game.act(st, { type: "move", dx: Math.sign(vm.x - st.player.x), dy: Math.sign(vm.y - st.player.y) });
  const fang = st.items.find(i => i.uid === "fang");
  check("voidmaw drops its unique", !!fang);
  check("unique has fixed dmg block", fang && fang.dmg[0] === 4 && fang.dmg[1] === 8);
  check("unique carries affix key", fang && fang.affixKey === "affix.void");
  // derived drop-state: once present, it is not dropped again
  check("uniquePresent sees the dropped unique", RL.Game.uniquePresent(st, "fang"));

  // 2.4: hunter spawns only on ring-3 crossing
  const stH = RL.Game.newGame("hunt-test", "warrior");
  check("no hunter at the gate", !stH.monsters.some(m => m.hunter));
  const r3 = ringTile(stH, 3);
  check("found a ring-3 tile", !!r3);
  stH.player.x = r3.x; stH.player.y = r3.y;
  RL.Game.act(stH, { type: "wait" });
  const hunter = stH.monsters.find(m => m.hunter);
  check("crossing ring 3 spawns the hunter", !!hunter && stH.hunterSpawned === true);
  check("hunter spawns away from player",
    hunter && Math.max(Math.abs(hunter.x - r3.x), Math.abs(hunter.y - r3.y)) >= 15);

  // tracking closes distance over turns
  const d0 = Math.max(Math.abs(hunter.x - stH.player.x), Math.abs(hunter.y - stH.player.y));
  for (let i = 0; i < 4; i++) RL.Game.act(stH, { type: "wait" });
  const d1 = Math.max(Math.abs(hunter.x - stH.player.x), Math.abs(hunter.y - stH.player.y));
  check("hunter closes distance", d1 < d0, d0 + "->" + d1);

  // sanctuary: hunter waits outside while the player is in a town
  const town = stH.map.towns[0];
  stH.player.x = town.x; stH.player.y = town.y;
  RL.Game.act(stH, { type: "wait" });
  check("hunter stays out of towns", !RL.Game.inTown(stH, hunter.x, hunter.y));

  // no respawn after death (retry the kill: a single bump can miss)
  hunter.hp = 1;
  for (let a = 0; a < 8 && stH.monsters.indexOf(hunter) !== -1; a++) {
    const hn = openNbr(stH, hunter.x, hunter.y);
    stH.player.x = hn.x; stH.player.y = hn.y;
    RL.Game.act(stH, { type: "move", dx: Math.sign(hunter.x - stH.player.x), dy: Math.sign(hunter.y - stH.player.y) });
  }
  if (stH.monsters.indexOf(hunter) !== -1) stH.monsters.splice(stH.monsters.indexOf(hunter), 1);
  for (let i = 0; i < 20; i++) RL.Game.act(stH, { type: "wait" });
  check("hunter does not respawn", !stH.monsters.some(m => m.hunter));
  check("hunterSpawned stays one-way", stH.hunterSpawned === true);
}

// ---------------------------------------------------------------- day/night & weather
section("Day/night & weather");
{
  // pure functions of the turn counter, no stored state
  check("phase cycles by PHASE_LEN",
    RL.Game.phase({ turn: 0 }) === 0 &&
    RL.Game.phase({ turn: RL.CFG.PHASE_LEN }) === 1 &&
    RL.Game.phase({ turn: 2 * RL.CFG.PHASE_LEN }) === 2 &&
    RL.Game.phase({ turn: 3 * RL.CFG.PHASE_LEN }) === 3 &&
    RL.Game.phase({ turn: 4 * RL.CFG.PHASE_LEN }) === 0);
  check("isNight at phase 3", RL.Game.isNight({ turn: 3 * RL.CFG.PHASE_LEN }) === true &&
    RL.Game.isNight({ turn: 0 }) === false);
  check("weather cycles by WEATHER_LEN",
    RL.Game.weather({ turn: 0 }) === 0 &&
    RL.Game.weather({ turn: RL.CFG.WEATHER_LEN }) === 1 &&
    RL.Game.weather({ turn: 2 * RL.CFG.WEATHER_LEN }) === 2 &&
    RL.Game.weather({ turn: 3 * RL.CFG.WEATHER_LEN }) === 0);

  // shop hours: smith/merchant shut at night, inn/wizard open
  const st = RL.Game.newGame("hours-test", "warrior");
  st.turn = 3 * RL.CFG.PHASE_LEN; // night
  const smith = st.npcs.find(n => n.kind === "smith");
  const inn = st.npcs.find(n => n.kind === "inn");
  const wiz = st.npcs.find(n => n.kind === "wizard");
  st._pendingShop = null;
  RL.Game.talkTo(st, smith);
  check("smith closed at night", !st._pendingShop &&
    st.msgs.some(m => m.t.indexOf("closed") !== -1 || m.t.indexOf("geschlossen") !== -1 || m.t.indexOf("chiuso") !== -1 || m.t.indexOf("fermé") !== -1 || m.t.indexOf("gesloten") !== -1));
  st._pendingShop = null;
  RL.Game.talkTo(st, inn);
  check("inn open at night", st._pendingShop && st._pendingShop.type === "inn");
  st._pendingShop = null;
  RL.Game.talkTo(st, wiz);
  check("wizard open at night", st._pendingShop && st._pendingShop.type === "shop");
  // daytime: smith trades again
  st.turn = 0;
  st._pendingShop = null;
  RL.Game.talkTo(st, smith);
  check("smith open by day", st._pendingShop && st._pendingShop.type === "shop");
}

// ---------------------------------------------------------------- phase 4: quests, alchemy, necro, puzzles, achievements
section("Quests, alchemy, necromancer, puzzles, achievements");
{
  // quest offers deterministic per seed
  const q1 = RL.Game.newGame("quest-det", "warrior");
  const q2 = RL.Game.newGame("quest-det", "warrior");
  check("quest pool deterministic per seed", JSON.stringify(q1.quests) === JSON.stringify(q2.quests));
  check("one quest per town", q1.quests.length === q1.map.towns.length);

  // offer on bump, then turn in a fetch quest
  const st = RL.Game.newGame("quest-life", "warrior");
  const q = st.quests[0];
  const giver = st.npcs.find(n => n.id === q.giverId);
  st.player.x = giver.x; st.player.y = giver.y + 1;
  RL.Game.act(st, { type: "move", dx: 0, dy: -1 }); // bump giver -> offer/accept
  check("bump giver accepts quest", st.player.quests.length === 1);
  if (q.type === "fetch") {
    for (let i = 0; i < q.n; i++) st.player.inv.push({ kind: "material", mat: q.mat, nameKey: "mat." + q.mat, count: 1 });
    const goldB = st.player.gold;
    RL.Game.act(st, { type: "move", dx: 0, dy: -1 }); // turn in
    check("fetch turn-in consumes mats", RL.Game.countMat(st, q.mat) === 0);
    check("fetch turn-in pays gold", st.player.gold === goldB + q.gold);
    check("quest moved to done", st.player.questsDone.indexOf(q.qid) !== -1 && st.player.quests.length === 0);
    RL.Game.act(st, { type: "move", dx: 0, dy: -1 });
    check("no double completion", st.player.gold === goldB + q.gold);
  } else {
    check("kill quest accepted with progress 0", st.player.quests[0].progress === 0);
  }

  // alchemy: brew consumes materials and yields a potion; refuses when short
  const stB = RL.Game.newGame("brew-test", "warrior");
  const rec = RL.RECIPES[0];
  for (const m in rec.cost) {
    for (let i = 0; i < rec.cost[m]; i++) stB.player.inv.push({ kind: "material", mat: m, nameKey: "mat." + m, count: 1 });
  }
  check("brew succeeds with materials", RL.Game.brew(stB, 0) === true);
  check("brew consumed materials", RL.Game.countMat(stB, "ore") === (rec.cost.ore || 0) - (rec.cost.ore || 0) &&
    stB.player.inv.some(i => i.kind === "potion" && i.ptype === rec.out));
  check("brew refuses when short", RL.Game.brew(stB, 2) === false);

  // necromancer: drain heals, boneshield buffs then expires
  const stN = RL.Game.newGame("necro-test", "necromancer");
  check("necromancer class exists with two abilities",
    !!RL.CLASSES.necromancer && RL.CLASSES.necromancer.abilities.length === 2);
  stN.monsters = [];
  const nf = { id: 71001, type: "orc", x: stN.player.x + 1, y: stN.player.y, hp: 100, maxHp: 100, dmg: [0, 0], xp: 1, evd: 0, aggro: false, phase: 0, elite: false };
  stN.monsters.push(nf);
  stN.player.hp = 10;
  RL.Game.act(stN, { type: "ability", ability: "drain" });
  check("drain damages and heals", nf.hp < 100 && stN.player.hp > 10);
  const defBefore = RL.Game.derived(stN).def;
  RL.Game.act(stN, { type: "ability", ability: "boneshield" });
  check("boneshield adds def", RL.Game.derived(stN).def === defBefore + RL.STATUS.bone.power);
  for (let i = 0; i < RL.STATUS.bone.turns + 1; i++) RL.Game.act(stN, { type: "wait" });
  check("boneshield expires", RL.Game.derived(stN).def === defBefore);

  // puzzles: deterministic placement, lever opens door, trap relocates
  const p1 = RL.Game.newGame("puz-det", "warrior");
  const p2 = RL.Game.newGame("puz-det", "warrior");
  check("puzzle placement deterministic", JSON.stringify(p1.puzzles) === JSON.stringify(p2.puzzles));
  const lever = p1.puzzles.find(z => z.type === "lever");
  check("some dungeon has a lever", !!lever);
  if (lever) {
    const dg = p1.dungeons[lever.d];
    // stand next to the lever and bump it
    let lx = null;
    for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (RL.World.passAt(p1.map, lever.x + d[0], lever.y + d[1])) { lx = d; break; }
    }
    p1.player.x = lever.x + lx[0]; p1.player.y = lever.y + lx[1];
    RL.Game.act(p1, { type: "move", dx: -lx[0], dy: -lx[1] });
    check("lever opens the dungeon door",
      RL.World.biomeAt(p1.map, dg.doorX, dg.doorY) === 14);
  }
  const trap = p1.puzzles.find(z => z.type === "trap");
  check("some dungeon has a trap", !!trap);
  if (trap) {
    // step onto the trap from a passable neighbour
    let tx = null;
    for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (RL.World.passAt(p1.map, trap.x + d[0], trap.y + d[1])) { tx = d; break; }
    }
    p1.player.x = trap.x + tx[0]; p1.player.y = trap.y + tx[1];
    const before = { x: p1.player.x, y: p1.player.y };
    RL.Game.act(p1, { type: "move", dx: -tx[0], dy: -tx[1] });
    check("trap relocates the player",
      !(p1.player.x === before.x && p1.player.y === before.y) ||
      (p1.player.x === trap.x && p1.player.y === trap.y));
  }

  // achievements persist in their own storage keys, untouched by permadeath
  RL.Achievements.unlock("testmark");
  check("achievement unlocks persist across new games",
    RL.Game.newGame("achv-new", "warrior") !== null &&
    RL.Achievements.count() >= 1);
  const scoreB = RL.Achievements.getScore();
  RL.Achievements.addScore(10);
  check("score accumulates", RL.Achievements.getScore() === scoreB + 10);
  RL.Save.clear();
  check("permadeath leaves achievements intact", localStorage.getItem("curse-of-dragon-achv") !== null);
}

// ---------------------------------------------------------------- villager talkability
section("Villager talkability");
{
  // Villagers must hold their ground so bump-to-talk (and thus quest offers)
  // works: chase one from an adjacent tile over a few turns and talk must land.
  let talkedSeeds = 0;
  for (let s = 0; s < 6; s++) {
    const st = RL.Game.newGame("villager-talk-" + s, "warrior");
    const vil = st.npcs.find(n => n.kind === "villager");
    if (!vil) continue;
    // stand on a passable tile next to the villager
    let placed = false;
    const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
    for (const [dx, dy] of dirs) {
      const x = vil.x + dx, y = vil.y + dy;
      if (RL.World.passAt(st.map, x, y)) { st.player.x = x; st.player.y = y; placed = true; break; }
    }
    if (!placed) continue;
    const npcMsgs0 = st.msgs.filter(m => m.c === "npc").length;
    let talked = false;
    for (let t = 0; t < 6 && !talked; t++) {
      const dx = Math.sign(vil.x - st.player.x);
      const dy = Math.sign(vil.y - st.player.y);
      RL.Game.act(st, { type: "move", dx, dy });
      talked = st.msgs.filter(m => m.c === "npc").length > npcMsgs0;
    }
    if (talked) talkedSeeds++;
  }
  check("villagers can be reached and talked to", talkedSeeds >= 5);
}

// ---------------------------------------------------------------- night activity
section("Night activity");
{
  const st = RL.Game.newGame("night-test", "warrior");
  // stand in the wilds (a town would reset the creatures' aggro)
  for (let i = 0; i < 4000; i++) {
    const wx = 5 + (i * 37) % (RL.CFG.MAP_W - 10);
    const wy = 5 + (i * 53) % (RL.CFG.MAP_H - 10);
    if (RL.World.passAt(st.map, wx, wy) && !RL.Game.inTown(st, wx, wy)) {
      st.player.x = wx; st.player.y = wy; break;
    }
  }
  // move to the turn before nightfall (phase 2 dusk -> 3 night at turn 360)
  st.turn = 359;
  st.lastPhase = 2;
  const before = st.monsters.length;
  RL.Game.act(st, { type: "wait" }); // turn 360 -> night transition
  check("nightfall spawns night creatures",
    st.monsters.some(m => m.nightSpawn) && st.monsters.length > before);
  check("night creatures hunt (aggro)",
    st.monsters.filter(m => m.nightSpawn).every(m => m.aggro));
  // night creatures never spawn inside a town
  check("no night creature in a town",
    st.monsters.filter(m => m.nightSpawn).every(m => !RL.Game.inTown(st, m.x, m.y)));
  // dawn dissolves them
  st.turn = 479;
  st.lastPhase = 3;
  RL.Game.act(st, { type: "wait" }); // turn 480 -> dawn
  check("dawn dissolves night creatures",
    !st.monsters.some(m => m.nightSpawn));
}

// ---------------------------------------------------------------- stock variety & speed
section("Stock variety & attack speed");
{
  // stock composition varies across seeds but every price stays sane
  let varied = false, prevSig = null, badPrice = false;
  for (let s = 0; s < 8; s++) {
    const st = RL.Game.newGame("stock-" + s, "warrior");
    const sig = st.shops.map(sh => sh.kind + ":" +
      sh.stock.map(i => i.kind + (i.sid || i.ptype || i.slot || "") + "@" + i.price).join(",")).join("|");
    if (prevSig && sig !== prevSig) varied = true;
    prevSig = sig;
    for (const sh of st.shops) for (const it of sh.stock) if (!(it.price >= 0)) badPrice = true;
  }
  check("shop stock varies across seeds", varied);
  check("stock prices are sane", !badPrice);

  const stS = RL.Game.newGame("stock-gear", "warrior");
  const smith = stS.shops.find(s => s.kind === "smith");
  check("smith still stocks slot gear", smith.stock.some(i => i.kind === "gear"));

  // generated weapons carry an attack-speed field in 0..2, some fast
  let speedSeen = false, badSpeed = false;
  for (let s = 0; s < 20; s++) {
    const st = RL.Game.newGame("spd-" + s, "warrior");
    const weapons = st.items.filter(i => i.kind === "weapon")
      .concat.apply([], st.shops.map(sh => sh.stock.filter(i => i.kind === "weapon")));
    for (const w of weapons) {
      if (w.speed == null || w.speed < 0 || w.speed > 2) badSpeed = true;
      else if (w.speed > 0) speedSeen = true;
    }
  }
  check("weapons carry speed in 0..2", !badSpeed);
  check("some weapons are fast (speed > 0)", speedSeen);

  // using one unit of a stack consumes exactly one
  const stU = RL.Game.newGame("stack-use2", "warrior");
  stU.player.inv = [{ kind: "potion", ptype: "heal", nameKey: "item.heal", count: 3 }];
  stU.player.hp = 1;
  RL.Game.useItem(stU, 0);
  check("using a stack consumes one", stU.player.inv[0].count === 2 && stU.player.hp > 1);
}

// ---------------------------------------------------------------- item stacking
section("Item stacking");
{
  const st = RL.Game.newGame("stack-test", "warrior");
  const p = st.player;

  // materials merge into counted stacks
  RL.Game.addToInv(st, { kind: "material", mat: "ore", nameKey: "mat.ore" });
  RL.Game.addToInv(st, { kind: "material", mat: "ore", nameKey: "mat.ore", count: 2 });
  check("materials merge into one stack", p.inv.length === 1 && p.inv[0].count === 3);
  RL.Game.addToInv(st, { kind: "material", mat: "dust", nameKey: "mat.dust" });
  check("different materials stay separate", p.inv.length === 2);
  check("countMat sums stack counts", RL.Game.countMat(st, "ore") === 3);

  // potions stack and are consumed one at a time
  RL.Game.addToInv(st, { kind: "potion", ptype: "heal", nameKey: "item.heal", count: 2 });
  const potIdx = p.inv.findIndex(i => i.kind === "potion");
  p.hp = 1;
  RL.Game.useItem(st, potIdx);
  check("drinking decrements the stack", p.inv[potIdx].count === 1);
  RL.Game.useItem(st, potIdx);
  check("last potion is removed", !p.inv.some(i => i.kind === "potion"));

  // scrolls stack
  RL.Game.addToInv(st, { kind: "scroll", sid: "mapping", nameKey: "item.scroll.mapping" });
  RL.Game.addToInv(st, { kind: "scroll", sid: "mapping", nameKey: "item.scroll.mapping" });
  const scrollEntry = p.inv.find(i => i.sid === "mapping");
  check("scrolls merge into one entry", scrollEntry && scrollEntry.count === 2);

  // gear never stacks, even when identical
  RL.Game.addToInv(st, { kind: "weapon", name: "Dagger A", dmg: [1, 3] });
  RL.Game.addToInv(st, { kind: "weapon", name: "Dagger A", dmg: [1, 3] });
  check("identical gear stays separate entries",
    p.inv.filter(i => i.name === "Dagger A").length === 2);

  // selling takes one unit from a stack
  const shop = st.shops.find(s => s.kind === "merchant");
  const oreIdx = p.inv.findIndex(i => i.kind === "material");
  const goldB = p.gold;
  RL.Game.sellItem(st, shop, oreIdx);
  check("sell takes one unit from the stack", p.inv[oreIdx].count === 2);
  check("gold paid for a single unit",
    p.gold === goldB + RL.Game.sellPrice({ kind: "material", mat: "ore", nameKey: "mat.ore" }));
  check("sold unit enters stock without a count",
    shop.stock.some(i => i.kind === "material" && i.count == null));

  // upgrades consume from stacks (isolated: exactly one dust stack present)
  st.player.inv = st.player.inv.filter(i => i.kind !== "material");
  p.gold = 1000;
  p.inv.push({ kind: "material", mat: "dust", nameKey: "mat.dust", count: 5 });
  const dustEntry = p.inv[p.inv.length - 1];
  RL.Game.doUpgrade(st, { item: p.armor }); // +1 level costs 1 dust
  check("upgrade consumed one unit from the stack", dustEntry.count === 4);
  RL.Game.doUpgrade(st, { item: p.armor }); // +2 level costs 2 dust
  check("second upgrade consumed two units", dustEntry.count === 2 && p.armor.plus === 2);

  // harvesting yields one stacked entry
  const st2 = RL.Game.newGame("stack-harvest", "warrior");
  let target = null;
  for (const n of st2.nodes) {
    if (!RL.World.passAt(st2.map, n.x + 1, n.y)) continue;
    st2.monsters = st2.monsters.filter(m => Math.max(Math.abs(m.x - n.x), Math.abs(m.y - n.y)) > 3);
    target = n; break;
  }
  st2.monsters = st2.monsters.filter(m =>
    Math.max(Math.abs(m.x - target.x), Math.abs(m.y - target.y)) > 3);
  st2.player.x = target.x + 1; st2.player.y = target.y;
  RL.Game.act(st2, { type: "move", dx: -1, dy: 0 });
  check("harvest yields a single stacked entry",
    st2.player.inv.filter(i => i.kind === "material").length === 1 &&
    (st2.player.inv[0].count || 1) >= 1);

  // stack counts survive save/load
  RL.Save.write(st);
  const loaded = RL.Save.read();
  check("stack counts persist through save",
    loaded.player.inv.some(i => i.kind === "material" && i.count === 2));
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
  // the seal requires three dragon sigils before the amulet can be taken
  st.player.inv.push({ kind: "sigil", nameKey: "item.sigil.bonelord" });
  st.player.inv.push({ kind: "sigil", nameKey: "item.sigil.voidmaw" });
  st.player.inv.push({ kind: "sigil", nameKey: "item.sigil.dragon" });
  st.player.x = am.x + 1; st.player.y = am.y;
  if (World.passAt(st.map, st.player.x, st.player.y) !== 1) st.player.x = am.x - 1;
  const dx = Math.sign(am.x - st.player.x);
  RL.Game.act(st, { type: "move", dx, dy: 0 });
  check("amulet picked up", st.player.amuletTaken === true);
  check("victory flag set", st.player.victory === true);
}

// ---------------------------------------------------------------- dungeon arc
section("Dungeon arc");
{
  // the three sigil bosses must guard dungeons (so the seals are findable),
  // and the dragon's lair must hold the sealed Star Amulet
  let okAll = true, lairOk = true, distinct = true;
  for (let s = 0; s < 6; s++) {
    const st = RL.Game.newGame("dungeon-arc-" + s, "warrior");
    const seenDg = new Set();
    for (const type of ["bonelord", "voidmaw", "dragon"]) {
      const m = st.monsters.find(mm => mm.type === type);
      const dg = st.dungeons.find(d => m.x >= d.x0 && m.x <= d.x1 && m.y >= d.y0 && m.y <= d.y1);
      if (!m || !dg) { okAll = false; continue; }
      if (dg.boss !== type) { okAll = false; continue; }
      if (seenDg.has(dg.id)) distinct = false;
      seenDg.add(dg.id);
      if (type === "dragon") {
        const am = st.items.find(i => i.kind === "amulet");
        if (!am || am.x < dg.x0 || am.x > dg.x1 || am.y < dg.y0 || am.y > dg.y1) lairOk = false;
      }
    }
    // the shrine must be clear of the victory package now
    if (st.monsters.some(mm => mm.type === "guardian")) okAll = false;
  }
  check("arc bosses guard dungeons", okAll);
  check("boss dungeons are distinct", distinct);
  check("dragon lair holds the Star Amulet", lairOk);

  // dungeons are harder than the wilds: vault crypts field more, tougher foes
  const stV = RL.Game.newGame("dungeon-hard", "warrior");
  const vault = stV.dungeons.find(d => d.tier === 2);
  const inVault = stV.monsters.filter(m => m.x >= vault.x0 && m.x <= vault.x1 && m.y >= vault.y0 && m.y <= vault.y1);
  check("vault dungeon fields a crowd", inVault.length >= 9);
  check("vault fields deep-ring monsters",
    inVault.some(m => RL.MONSTERS[m.type].minTier >= 3));
  const crypt = stV.dungeons.find(d => d.tier === 0);
  const inCrypt = stV.monsters.filter(m => !RL.MONSTERS[m.type].boss &&
    m.x >= crypt.x0 && m.x <= crypt.x1 && m.y >= crypt.y0 && m.y <= crypt.y1);
  check("crypt stays shallow", inCrypt.every(m => RL.MONSTERS[m.type].minTier <= 2));
}

// ---------------------------------------------------------------- achievement engine
section("Achievement engine");
{
  // one module per achievement, ids matching the i18n keys
  check("achievement modules registered", RL.Achievements.list.length === 5);
  check("ids match i18n keys",
    ["firstkill", "unique", "ring5", "survive", "win"].every(
      id => !!RL.Achievements.byId[id] && !!RL.t("achv." + id)));

  // evaluation is automatic: the action that meets a condition unlocks it
  RL.Achievements.unlocked = {}; // isolate from earlier sections' unlocks
  const st = RL.Game.newGame("achv-engine", "warrior");
  st.turn = RL.CFG.SURVIVE_TURNS - 1;
  RL.Game.act(st, { type: "wait" });
  check("evaluate unlocks on the qualifying action", RL.Achievements.unlocked.survive === true);
  check("firstkill stays locked at zero kills", !RL.Achievements.unlocked.firstkill);
  check("progress tracks the state",
    RL.Achievements.progressOf(st, "survive") === Math.min(RL.CFG.SURVIVE_TURNS, st.turn));
}

// ---------------------------------------------------------------- storage & events
section("Storage adapter & event bus");
{
  const S = RL.Storage;
  S.set("rl-test-obj", { a: 1, b: [2] });
  check("storage round-trips JSON",
    JSON.stringify(S.get("rl-test-obj", null)) === '{"a":1,"b":[2]}');
  check("storage fallback on missing key", S.get("rl-test-missing", "fb") === "fb");
  localStorage.setItem("rl-test-bad", "{not json");
  check("storage survives corrupt JSON", S.get("rl-test-bad", "fb") === "fb");
  S.setRaw("rl-test-raw", "0");
  check("storage raw round-trip", S.getRaw("rl-test-raw", null) === "0");
  S.remove("rl-test-obj"); S.remove("rl-test-bad"); S.remove("rl-test-raw");

  let got = [];
  const fn = (info) => got.push(info.id);
  RL.Events.on("rl-test", fn);
  RL.Events.emit("rl-test", { id: "a" });
  RL.Events.off("rl-test", fn);
  RL.Events.emit("rl-test", { id: "b" });
  check("event bus delivers and unsubscribes", got.length === 1 && got[0] === "a");

  // unlocks announce themselves on the bus
  const seen = [];
  RL.Events.on("achv:unlocked", (info) => seen.push(info.id));
  RL.Achievements.unlock("rl-bus-probe");
  check("unlock emits on the bus", seen.indexOf("rl-bus-probe") !== -1);
  delete RL.Achievements.unlocked["rl-bus-probe"];
  RL.Achievements.persist();
}

// ---------------------------------------------------------------- data schema
section("Data schema");
{
  // the schema is built from objects: SchemaType instances with prototype
  // methods, frozen field descriptor objects, enumerable kinds
  check("schema types are objects with check methods",
    typeof RL.Schema.types.state.check === "function" &&
    typeof RL.Schema.types.player.check === "function");
  check("schema field descriptors are objects",
    RL.Schema.types.state.fields.seed.type === "string" &&
    RL.Schema.types.player.fields.head.optional !== true &&
    RL.Schema.types.player.fields.head.nullable === true);
  check("schema kinds enumerable via getter",
    RL.Schema.kindNames.indexOf("state") !== -1 &&
    RL.Schema.kindNames.indexOf("save") !== -1);

  const st = RL.Game.newGame("schema-shape", "warrior");
  let r = RL.Schema.validateState(st);
  check("fresh state matches the schema", r.ok, r.missing.concat(r.wrong).join(","));
  // the shape holds mid-run: moving, bumping and waiting all keep it valid
  for (let i = 0; i < 30; i++) {
    RL.Game.act(st, i % 3 === 0 ? { type: "wait" } : { type: "move", dx: (i % 2) * 2 - 1, dy: 0 });
  }
  r = RL.Schema.validateState(st);
  check("mid-run state matches the schema", r.ok, r.missing.concat(r.wrong).join(","));
  // save payload and the restored state match their contracts too
  RL.Save.write(st);
  const payload = JSON.parse(localStorage.getItem("curse-of-dragon-save"));
  r = RL.Schema.validateSave(payload);
  check("save payload matches the schema", r.ok, r.missing.concat(r.wrong).join(","));
  const back = RL.Save.read();
  r = RL.Schema.validateState(back);
  check("loaded state matches the schema", r.ok, r.missing.concat(r.wrong).join(","));
  // states are objects with behavior, not literal blobs
  check("states are GameState instances with prototype behavior",
    st instanceof RL.Game.State && back instanceof RL.Game.State &&
    typeof st.phase === "function" && typeof st.inTown === "function" &&
    typeof st.log === "function");
  // and the validator actually catches drift
  const broken = RL.Schema.check({ seed: "x" }, "state");
  check("validator reports missing fields", !broken.ok && broken.missing.length > 0);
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
    // regenerate ONCE outside the loop (per-element generate was O(n²))
    const regen = World.generate(st.seed);
    check("terrain identical", loaded.map.pass.every((v, i) => v === regen.pass[i]));
  }
}

// ---------------------------------------------------------------- gear/material saves
section("Save / load with gear, materials & nodes");
{
  const st = RL.Game.newGame("save-gear-test", "rogue");
  st.player.gold = 5000;
  st.player.inv.push({ kind: "material", mat: "ore", nameKey: "mat.ore" });
  st.player.inv.push({ kind: "gear", slot: "feet", name: "Iron Boots", def: 2 });
  st.player.weapon.plus = 2;
  const spent = st.nodes.find(n => n.ready);
  spent.ready = false;
  spent.respawnAt = st.turn + 500;
  RL.Save.write(st);
  const loaded = RL.Save.read();
  check("load works with new fields", !!loaded);
  if (loaded) {
    check("nodes persist (count)", loaded.nodes.length === st.nodes.length);
    const back = loaded.nodes.find(n => n.x === spent.x && n.y === spent.y);
    check("spent node stays spent", back && back.ready === false && back.respawnAt === spent.respawnAt);
    check("materials persist", loaded.player.inv.some(i => i.kind === "material" && i.mat === "ore"));
    check("gear in pack persists", loaded.player.inv.some(i => i.kind === "gear" && i.slot === "feet"));
    check("upgrade level persists", loaded.player.weapon.plus === 2);
    check("gear slots exist after load",
      loaded.player.head === null && loaded.player.hands === null);
  }

  // the night-transition tracker round-trips through the save
  st.lastPhase = 2;
  RL.Save.write(st);
  const loadedPh = RL.Save.read();
  check("lastPhase persists across save/load", loadedPh && loadedPh.lastPhase === 2);
  // an older save without the field loads with the dawn default ...
  const rawPh = JSON.parse(localStorage.getItem("curse-of-dragon-save"));
  delete rawPh.lastPhase;
  localStorage.setItem("curse-of-dragon-save", JSON.stringify(rawPh));
  const loadedOld = RL.Save.read();
  check("missing lastPhase defaults to dawn", loadedOld && loadedOld.lastPhase === 0);
  // ... and triggers no night boundary on load (no spawns, no dissolves)
  check("default tracker triggers no night boundary",
    loadedOld && !loadedOld.monsters.some(m => m.nightSpawn));

  // v2 save under the legacy key -> migrated on load
  const raw = JSON.parse(localStorage.getItem("curse-of-dragon-save"));
  raw.v = 2;
  delete raw.nodes;
  delete raw.player.head; delete raw.player.hands; delete raw.player.feet;
  delete raw.player.weapon.kind; delete raw.player.armor.kind;
  localStorage.setItem("seeded-deep-save-v2", JSON.stringify(raw));
  localStorage.removeItem("curse-of-dragon-save"); // force the legacy path
  const info2 = RL.Save.info();
  check("legacy v2 save accepted (not incompatible)", info2 && !info2.incompatible);
  const loaded2 = RL.Save.read();
  check("legacy v2 save migrates and loads", !!loaded2);
  check("legacy key removed after migration",
    localStorage.getItem("seeded-deep-save-v2") === null &&
    localStorage.getItem("curse-of-dragon-save") !== null);

  // ancient fossils are pruned
  localStorage.setItem("seeded-deep-save-v1", '{"v":1,"player":{"cls":"mage"}}');
  RL.Save.prune();
  check("v1 fossil pruned from storage", localStorage.getItem("seeded-deep-save-v1") === null);
  if (loaded2) {
    check("v2 migration: nodes regenerated ready",
      loaded2.nodes.length === st.nodes.length && loaded2.nodes.every(n => n.ready === true));
    check("v2 migration: missing slots default to null",
      loaded2.player.head === null && loaded2.player.hands === null && loaded2.player.feet === null);
    check("v2 migration: equipped pieces get kinds back",
      loaded2.player.weapon.kind === "weapon" && loaded2.player.armor.kind === "armor");
    // migrated state is playable: defense derives fine
    check("v2 migration: derived stats work", RL.Game.derived(loaded2).def > 0);
  }
}

// ---------------------------------------------------------------- new-key i18n coverage
section("i18n coverage for gear & materials");
{
  const keys = [
    "slot.weapon", "slot.chest", "slot.head", "slot.hands", "slot.feet",
    "mat.ore", "mat.dust",
    "log.gather", "log.upgraded", "log.needmat", "log.upgradepoor", "log.upgrademax",
    "shop.upgrade", "shop.upgradehint", "shop.smithhint",
    "help.mat", "help.m1", "help.m2", "help.m3",
    "gear.title", "st.empty", "gear.stats", "gear.mats", "gear.hint", "gear.close",
    "help.cgear", "help.csound", "log.soundon", "log.soundoff", "bar.muted",
    "ability.slam", "ability.secondwind", "ability.backstab", "ability.vanish",
    "cls.skills", "cls.cool", "bar.skills", "st.ready",
    "log.slam", "log.backstab", "log.secondwind", "log.vanish", "log.vanishnone",
    "log.noslam", "log.notready", "lead.slam", "lead.backstab",
    "log.mustion", "log.musicoff", "bar.musicoff", "help.cmusic",
    "shop.moreitems",
    "menu.title", "menu.save", "menu.load", "menu.sound", "menu.music",
    "menu.on", "menu.off", "menu.hint", "help.cmenu",
    "bio.lockeddoor", "item.key", "log.locked", "log.dooropen", "log.keydrop",
    "log.nosellkey", "dungeon.crypt", "dungeon.keep", "dungeon.vault",
    "ench.might", "ench.keen", "ench.turtle", "ench.vigor", "ench.swift",
    "log.enchanted", "log.enchpoor", "log.enchalready",
    "shop.enchant", "shop.enchanthint", "shop.wizardhint",
    "help.dun", "help.d1", "help.d2", "help.e1",
    "st.sound", "st.music",
    // phase 1: status effects + dragon arc
    "st.status", "status.poison", "status.burn", "status.bleed", "status.stun",
    "status.bone", "log.statusTick", "log.statusTickYou",
    "item.sigil.bonelord", "item.sigil.voidmaw", "item.sigil.dragon",
    "log.sealed", "mob.dragon",
    // phase 2: uniques + the hunt
    "mob.hunter", "item.unique.fang", "item.unique.crown", "item.unique.scale",
    "item.unique.greaves", "affix.void", "affix.bone", "affix.dragon", "affix.hunt",
    "log.huntspawn",
    // phase 3: rhythm + journal
    "journal.title", "journal.legend", "menu.journal", "log.shopclosed",
    // phase 4: quests, alchemy, necromancer, puzzles, achievements
    "quest.fetch", "quest.kill", "quest.offer", "quest.progress", "quest.reward",
    "quest.done", "ability.drain", "ability.boneshield", "cls.necromancer",
    "cls.necromancer.desc", "log.drain", "log.boneshield", "inn.brewtitle",
    "inn.brew", "inn.brewhint", "log.brewshort", "log.brewed", "log.lever",
    "log.plate", "log.trap", "journal.quests", "journal.questsdone",
    "achv.line", "achv.titleline", "item.speed", "log.flurry",
    "phase.label", "phase.dawn", "phase.day", "phase.dusk", "phase.night",
    "log.nightfall", "log.dawndissolve",
    "achv.title", "achv.firstkill", "achv.unique", "achv.ring5", "achv.survive",
    "achv.win", "achv.close", "menu.achv", "st.quests", "log.achv",
  ];
  const saved = RL.lang;
  const missing = [];
  for (const lang of RL.LANGS) {
    RL.lang = lang;
    for (const k of keys) if (RL.t(k) === k) missing.push(lang + ":" + k);
  }
  RL.lang = saved;
  check("all gear/material keys translated in all 5 languages", missing.length === 0, missing.join(","));
}

// ---------------------------------------------------------------- long random simulation
section("Random bot simulation (invariants)");
{
  let crashes = 0, monsterStack = 0, badHp = 0, wallPlayer = 0, kills = 0, badStatus = 0;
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
            // use whatever skills this class has: mana spells or cooldown abilities
            const clsDef = RL.CLASSES[st.player.cls];
            const opts = clsDef.spells.map(s => ({ type: "cast", spell: s }))
              .concat((clsDef.abilities || []).map(a => ({ type: "ability", ability: a })));
            if (opts.length) RL.Game.act(st, opts[r.int(opts.length)]);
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
          // status + hunter invariants: bounded statuses, valid ids, one hunter
          let hunters = 0;
          for (const m of st.monsters) {
            if (m.hunter) hunters++;
            const ss = m.statuses || [];
            if (ss.length > RL.STATUS_CAP) badStatus++;
            for (const s of ss) if (!RL.STATUS[s.id]) badStatus++;
          }
          if (hunters > 1) badStatus++;
          const pst = st.player.statuses || [];
          if (pst.length > RL.STATUS_CAP) badStatus++;
          for (const ps of pst) if (!RL.STATUS[ps.id]) badStatus++;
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
  check("statuses bounded, ids valid, one hunter", badStatus === 0, String(badStatus));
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