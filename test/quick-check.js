/* quick-check.js - fast targeted check of recent game.js changes */
"use strict";
global.window = global;
global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
require("../js/rng.js");
require("../js/storage.js");
require("../js/events.js");
require("../js/i18n.js");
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
const RL = global.RL;

let fails = 0;
function check(name, cond, extra) {
  if (cond) console.log("  ok  " + name);
  else { fails++; console.log("  FAIL " + name + (extra ? " [" + extra + "]" : "")); }
}

// villager spawn distance + no npc stacking over a short run
const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
let minStart = 99, stackSeen = 0;
for (let s = 0; s < 4; s++) {
  const st = RL.Game.newGame("qc-" + s, "warrior");
  for (const n of st.npcs) {
    if (n.kind !== "villager") continue;
    const d = Math.max(Math.abs(n.x - st.player.x), Math.abs(n.y - st.player.y));
    if (d < minStart) minStart = d;
  }
  const r = RL.makeRng("qc-bot-" + s);
  for (let t = 0; t < 250 && !st.over; t++) {
    const d = dirs[r.int(8)];
    RL.Game.act(st, { type: "move", dx: d[0], dy: d[1] });
    const seen = {};
    for (const n of st.npcs) {
      const k = n.x + "," + n.y;
      if (seen[k]) stackSeen++;
      seen[k] = 1;
    }
  }
}
check("villagers start >= 3 tiles from player", minStart >= 3, "min=" + minStart);
check("no npc stacking in short runs", stackSeen === 0, "stacks=" + stackSeen);

// killLead placeholder substitution
const st2 = RL.Game.newGame("qc-kill", "warrior");
const m = st2.monsters[0];
m.hp = 1;
st2.player.x = m.x - 1; st2.player.y = m.y;
RL.World.computeFov(st2.map, st2.player.x, st2.player.y);
const before = st2.msgs.length;
RL.Game.act(st2, { type: "move", dx: 1, dy: 0 });
const last = st2.msgs.length > before ? st2.msgs[st2.msgs.length - 1].t : "";
check("kill message has no raw placeholders", last.indexOf("{") === -1 && last.indexOf("}") === -1, last);

// gather nodes: exist, harvest on step, respawn on schedule
{
  const st = RL.Game.newGame("qc-nodes", "warrior");
  check("nodes generated", st.nodes.length > 50 && st.nodes.every(n => n.ready));
  let target = null;
  for (const n of st.nodes) {
    if (!RL.World.passAt(st.map, n.x + 1, n.y)) continue;
    if (st.monsters.some(m => m.hp > 0 && Math.max(Math.abs(m.x - n.x), Math.abs(m.y - n.y)) <= 3)) continue;
    target = n; break;
  }
  check("harvestable node found", !!target);
  st.monsters = st.monsters.filter(m => Math.max(Math.abs(m.x - target.x), Math.abs(m.y - target.y)) > 3);
  st.player.x = target.x + 1; st.player.y = target.y;
  const t0 = st.turn;
  RL.Game.act(st, { type: "move", dx: -1, dy: 0 });
  check("step harvests materials", st.player.inv.some(i => i.kind === "material"));
  check("respawn scheduled", target.ready === false && target.respawnAt === t0 + RL.CFG.NODE_RESPAWN);
  target.respawnAt = st.turn;
  RL.Game.act(st, { type: "wait" });
  check("node respawns", target.ready === true);
}

// smith upgrade: consume mats + gold, raise stats, refuse when short
{
  const st = RL.Game.newGame("qc-smith", "warrior");
  const p = st.player;
  p.gold = 1000;
  const before = RL.Game.derived(st).melee[1];
  check("upgrade refused without materials", RL.Game.doUpgrade(st, { item: p.weapon }) === false);
  p.inv.push({ kind: "material", mat: "ore", nameKey: "mat.ore" });
  check("upgrade works with materials", RL.Game.doUpgrade(st, { item: p.weapon }) === true);
  check("damage raised", RL.Game.derived(st).melee[1] === before + 1 && p.weapon.plus === 1);
  check("materials consumed", RL.Game.countMat(st, "ore") === 0);
}

// gear menu: equip best spare per slot
{
  const st = RL.Game.newGame("qc-gear", "warrior");
  st.player.inv.push({ kind: "gear", slot: "feet", name: "Boots A", def: 1 });
  st.player.inv.push({ kind: "gear", slot: "feet", name: "Boots B", def: 3 });
  RL.Game.equipBestFor(st, "feet");
  check("gear menu equips best spare", st.player.feet && st.player.feet.name === "Boots B");
  check("worse spare stays", st.player.inv.some(i => i.name === "Boots A"));
}

// class skills: warrior slam + rogue backstab with cooldowns
{
  const st = RL.Game.newGame("qc-skills", "warrior");
  st.monsters = st.monsters.filter(m => Math.max(Math.abs(m.x - st.player.x), Math.abs(m.y - st.player.y)) > 4);
  st.monsters.push({ id: 99001, type: "orc", x: st.player.x + 1, y: st.player.y, hp: 500, maxHp: 500, dmg: [0, 1], xp: 5, evd: 0, aggro: false, phase: 0, elite: false });
  const d = RL.Game.derived(st);
  const foe = st.monsters.find(m => m.id === 99001);
  const before = foe.hp;
  RL.Game.act(st, { type: "ability", ability: "slam" });
  check("slam hits for 2x melee", before - foe.hp >= d.melee[0] * 2);
  RL.Game.act(st, { type: "ability", ability: "slam" });
  check("slam blocked by cooldown", st.player.cds.slam > st.turn);
}

// item stacking: materials merge, gear does not, sells decrement
{
  const st = RL.Game.newGame("qc-stack", "warrior");
  RL.Game.addToInv(st, { kind: "material", mat: "ore", nameKey: "mat.ore" });
  RL.Game.addToInv(st, { kind: "material", mat: "ore", nameKey: "mat.ore", count: 2 });
  check("materials stack into one entry", st.player.inv.length === 1 && st.player.inv[0].count === 3);
  RL.Game.addToInv(st, { kind: "weapon", name: "X", dmg: [1, 2] });
  RL.Game.addToInv(st, { kind: "weapon", name: "X", dmg: [1, 2] });
  check("gear does not stack", st.player.inv.filter(i => i.kind === "weapon").length === 2);
  const shop = st.shops.find(s => s.kind === "merchant");
  RL.Game.sellItem(st, shop, 0);
  check("selling decrements the stack", st.player.inv[0].count === 2);
}

// dungeons: locked door opens with a key, enchant applies
{
  const st = RL.Game.newGame("qc-dun", "warrior");
  check("dungeons exist", st.dungeons.length === RL.CFG.DUNGEONS);
  const dg = st.dungeons[0];
  let spot = null;
  for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (RL.World.passAt(st.map, dg.doorX + d[0], dg.doorY + d[1])) { spot = d; break; }
  }
  st.player.x = dg.doorX + spot[0]; st.player.y = dg.doorY + spot[1];
  RL.Game.act(st, { type: "move", dx: -spot[0], dy: -spot[1] });
  check("door locked without key", st.map.biome[RL.World.idx(dg.doorX, dg.doorY)] === 15);
  st.player.inv.push({ kind: "key", nameKey: "item.key" });
  RL.Game.act(st, { type: "move", dx: -spot[0], dy: -spot[1] });
  check("door opens with key", st.map.biome[RL.World.idx(dg.doorX, dg.doorY)] === 14);
  st.player.gold = 500;
  st.player.inv.push({ kind: "material", mat: "dust", nameKey: "mat.dust", count: 3 });
  RL.Game.doEnchant(st, { item: st.player.weapon });
  check("weapon enchanted", !!st.player.weapon.ench);
}

console.log(fails === 0 ? "QUICK CHECK PASSED" : "QUICK CHECK FAILED");
process.exit(fails === 0 ? 0 : 1);