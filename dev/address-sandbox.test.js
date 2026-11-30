// Game runs are sandboxed (Node --permission) to lib/ + the app folder. address.js
// must load in that sandbox so table games can start. Never prints keys.
"use strict";
const assert = require("assert");
const path = require("path");
const { spawnSync } = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const LIB = path.join(ROOT, "lib");

let passed = 0, failed = 0;
function ok(name, cond, d) {
  if (cond) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, d || ""); }
}

ok("address.js does not require public/", !/require\([^)]*public\//.test(require("fs").readFileSync(path.join(LIB, "address.js"), "utf8")));

const script = [
  "const A = require(" + JSON.stringify(path.join(LIB, "address.js")) + ");",
  "if (typeof A.deliveryUrl !== 'function' || typeof A.mergeAccessCode !== 'function' || typeof A.probeRelay !== 'function') process.exit(2);",
  "const u = A.deliveryUrl('http://127.0.0.1:9/?k=AB-CD', 'ab'.repeat(16));",
  "if (!u.includes('/d/') || !u.includes('k=AB-CD')) process.exit(3);",
  "const m = A.mergeAccessCode('http://127.0.0.1:9/', 'http://127.0.0.1:9/?k=ZZ');",
  "if (!String(m).includes('k=ZZ')) process.exit(4);",
].join("");

const r = spawnSync(process.execPath, [
  "--permission",
  "--allow-fs-read=" + LIB,
  "-e", script,
], { encoding: "utf8" });

ok("address.js loads under the game filesystem permission model", r.status === 0, "status=" + r.status + " stderr=" + String(r.stderr || "").slice(0, 300));

// A require of public/join.js in the same sandbox must still be refused (the guard is on).
const bad = spawnSync(process.execPath, [
  "--permission",
  "--allow-fs-read=" + LIB,
  "-e", "require(" + JSON.stringify(path.join(ROOT, "public", "join.js")) + ");",
], { encoding: "utf8" });
ok("the sandbox still refuses public/ (so we didn't just turn the guard off)", bad.status !== 0);

console.log(`address sandbox: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
