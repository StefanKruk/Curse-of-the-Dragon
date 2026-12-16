/* quick-check.js - fast targeted check of recent game.js changes */
"use strict";
global.window = global;
global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
require("../js/rng.js");
require("../js/i18n.js");
require("../js/data.js");
require("../js/world.js");
require("../js/game.js");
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

console.log(fails === 0 ? "QUICK CHECK PASSED" : "QUICK CHECK FAILED");
process.exit(fails === 0 ? 0 : 1);