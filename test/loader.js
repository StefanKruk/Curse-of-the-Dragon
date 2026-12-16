/* loader.js - headless bootstrap for the test harnesses: shims the browser
   globals and requires every script in index.html order, so the harnesses can
   never drift from the load order the browser uses. Run via the harnesses. */
"use strict";
const fs = require("fs");
const path = require("path");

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

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const re = /<script src="(js\/[^"]+)"><\/script>/g;
let m;
while ((m = re.exec(html))) {
  // the DOM layer is browser-only; the rule core is everything else
  if (m[1] === "js/ui.js" || m[1] === "js/main.js") continue;
  require(path.join(root, m[1]));
}
