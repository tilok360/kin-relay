// Lock codes, QR invites and join links for Kin Relay. Never prints codes, tokens or keys.
//   node dev/relay-lock.test.js
"use strict";
const http = require("http");
const path = require("path");
const fs = require("fs");
const os = require("os");
const crypto = require("crypto");
const { spawn } = require("child_process");
const J = require("../public/join.js");
const QR = require("../public/qr.js");
const A = require("../lib/address");

const ROOT = path.resolve(__dirname, "..");
let pass = 0, fail = 0;
function ok(name, cond) {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
}
function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }
function freePort() { return new Promise((resolve, reject) => { const s = http.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on("error", reject); }); }
const silent = spawn; // child logs should stay off (RELAY_QUIET / KGR_NO_OPEN)

function fakeTable(relay, name) {
  const addr = A.make(relay, "ab".repeat(16));
  const payload = { a: addr, r: name, h: "hostidhostidhost", k: "aa".repeat(32) };
  return "TABLE-" + Buffer.from(JSON.stringify(payload)).toString("base64url");
}

async function startRelay(port, code) {
  const env = Object.assign({}, process.env, { PORT: String(port), HOST: "127.0.0.1", RELAY_QUIET: "1", RELAY_CODE: code || "" });
  const child = spawn(process.execPath, [path.join(ROOT, "relay.js")], { env, stdio: "ignore" });
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch("http://127.0.0.1:" + port + "/health"); if (r.ok) return child; } catch {}
    await wait(50);
  }
  child.kill(); throw new Error("relay did not start");
}

(async () => {
  // ----- codes and addresses -----
  const made = J.generateRelayCode();
  ok("generated codes have two groups of 4", /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(made));
  ok("generated codes never use 0, O, 1, I or L", !/[01IOL]/.test(made));
  ok("cleanRelayCode keeps a dashed code", J.cleanRelayCode("Abcd-efgh") === "Abcd-efgh");
  ok("cleanRelayCode rejects short or odd characters", J.cleanRelayCode("ab") == null && J.cleanRelayCode("bad code!") == null);
  ok("cleanRelayCode treats empty as off", J.cleanRelayCode("  ") === "");

  const base = "http://192.168.1.20:8787/";
  const withK = J.withAccessCode(base, "TEST-CODE");
  ok("withAccessCode adds ?k= without logging it", withK.startsWith(base) && J.accessCode(withK) === "TEST-CODE" && !withK.includes("undefined"));
  ok("withAccessCode can strip a code", J.accessCode(J.withAccessCode(withK, "")) === "");
  ok("sameRelay ignores the lock query", J.sameRelay(base, withK));
  ok("mergeAccessCode copies k onto the same host", J.accessCode(J.mergeAccessCode(base, withK)) === "TEST-CODE");
  ok("mergeAccessCode leaves a different host alone", J.accessCode(J.mergeAccessCode("http://10.0.0.2:8787/", withK)) === "");
  ok("healthUrl is public (no k)", !J.healthUrl(withK).includes("k="));

  // ----- join payloads and links -----
  const room = "Friday table";
  const table = fakeTable("http://192.168.1.20:8787/", room);
  const parsed = J.parseTableCode(table);
  ok("parseTableCode reads the room name and relay", !!(parsed && parsed.room === room && parsed.relay.startsWith("http://192.168.1.20:8787")));
  const payload = J.buildPayload({ slug: "kin-holdem", code: table, k: "TEST-CODE" });
  ok("buildPayload keeps slug, room code and optional lock", !!(payload && payload.g === "kin-holdem" && payload.c === table && payload.k === "TEST-CODE"));
  const noK = J.buildPayload({ slug: "kin-holdem", code: table });
  ok("buildPayload omits the lock unless asked", !!(noK && !noK.k));
  const token = J.encodePayload(payload);
  ok("payload token is URL-safe", /^[A-Za-z0-9_-]+$/.test(token));
  const lanLink = J.formatLink("http://192.168.1.20:8787/", payload);
  ok("LAN invite uses the relay /i landing", lanLink.startsWith("http://192.168.1.20:8787/i") && lanLink.includes("j="));
  const webLink = J.formatLink(J.JOIN_HOME, noK);
  ok("public invite uses the web app hash", webLink.startsWith(J.JOIN_HOME) && webLink.includes("#join="));
  ok("parseJoinInput reads a LAN link", J.parseJoinInput(lanLink).c === table && J.parseJoinInput(lanLink).k === "TEST-CODE");
  ok("parseJoinInput reads a web hash", J.parseJoinInput(webLink).c === table && !J.parseJoinInput(webLink).k);
  ok("parseJoinInput rejects junk", J.parseJoinInput("not-an-invite") == null);
  ok("relayForPayload applies a lock when present", J.accessCode(J.relayForPayload(J.parsePayload(token))) === "TEST-CODE");

  // ----- QR (local, no web service) -----
  const qr = QR.encode(webLink, "M");
  ok("QR has a standard version size", qr.size === 17 + 4 * qr.version && qr.size >= 21);
  const m = qr.modules;
  const finder = (x, y) => {
    for (let dy = 0; dy < 7; dy++) for (let dx = 0; dx < 7; dx++) {
      const on = dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4);
      if (!!m[y + dy][x + dx] !== on) return false;
    }
    return true;
  };
  ok("QR has three finder patterns", finder(0, 0) && finder(qr.size - 7, 0) && finder(0, qr.size - 7));
  const svg = QR.toSvg(webLink, { alt: "QR code: invite to Friday table on Kin Relay" }).svg;
  ok("SVG QR has accessibility text and no network URL", svg.includes("role=\"img\"") && svg.includes("QR code: invite to Friday table on Kin Relay") && !/https?:\/\/[^"']*qr/i.test(svg));
  ok("SVG QR sits on a light quiet zone", svg.includes('fill="#ffffff"') && /viewBox="0 0 \d+ \d+"/.test(svg));

  // ----- locked Node relay -----
  const port = await freePort();
  const lock = "T3ST-" + crypto.randomBytes(2).toString("hex").slice(0, 4).toUpperCase().replace(/[01IOL]/g, "2");
  const child = await startRelay(port, lock);
  try {
    const origin = "http://127.0.0.1:" + port + "/";
    const health = await (await fetch(origin + "health")).json();
    ok("health stays public and reports that a code is set", health.ok === true && health.code === true);
    const bare = await fetch(origin + "d/" + "ab".repeat(16), { method: "POST", body: "{}" });
    ok("locked relay refuses a delivery without a code", bare.status === 403);
    const wrongD = await fetch(A.deliveryUrl(J.withAccessCode(origin, "NOPE-CODE"), "ab".repeat(16)), { method: "POST", body: "{}" });
    ok("locked relay refuses a wrong code", wrongD.status === 403);
    const goodD = await fetch(A.deliveryUrl(J.withAccessCode(origin, lock), "ab".repeat(16)), { method: "POST", body: "{}" });
    ok("locked relay accepts a delivery with the right code", goodD.status === 202);
    const need = await J.probeRelay(origin);
    ok("probe without a code says the relay is locked", need.needsCode === true && typeof need.error === "string" && /locked/i.test(need.error));
    const bad = await J.probeRelay(J.withAccessCode(origin, "NOPE-CODE"));
    ok("probe with a wrong code says so plainly", bad.wrongCode === true && typeof bad.error === "string" && /wrong/i.test(bad.error));
    const fine = await J.probeRelay(J.withAccessCode(origin, lock));
    ok("probe with the right code succeeds", fine.ok === true && fine.wrongCode !== true);

    const join = J.formatLink(origin, J.buildPayload({ slug: "kin-roomsplus", code: fakeTable(origin, "Den"), k: lock }));
    const landing = await (await fetch(join)).text();
    ok("invite landing is public and names the room", landing.includes("Den") && landing.includes("kin-roomsPlus") && landing.includes("You're invited"));
    ok("invite landing does not print the lock code", !landing.includes(lock));
    const landingOpen = await (await fetch(origin + "i")).text();
    ok("a bare /i page explains a bad link", /incomplete/i.test(landingOpen));
    ok("the running page mentions a lock without showing the code", (await (await fetch(origin)).text()).includes("This relay is locked") && !(await (await fetch(origin)).text()).includes(lock));
  } finally { child.kill(); }

  // ----- unlocked relay still works, probe is quiet -----
  const port2 = await freePort();
  const open = await startRelay(port2, "");
  try {
    const origin = "http://127.0.0.1:" + port2 + "/";
    const health = await (await fetch(origin + "health")).json();
    ok("open relay health says no code is set", health.ok === true && health.code === false);
    const p = await J.probeRelay(origin);
    ok("probe of an open relay succeeds", p.ok === true && !p.needsCode && !p.wrongCode);
    const d = await fetch(A.deliveryUrl(origin, "ab".repeat(16)), { method: "POST", body: "{}" });
    ok("open relay accepts a delivery", d.status === 202);
  } finally { open.kill(); }

  // ----- own-relay lock via the Kin Relay API (code stays out of settings.json) -----
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "kr-lock-"));
  const appPort = await freePort();
  const ownPort = await freePort();
  const srv = spawn(process.execPath, [path.join(ROOT, "server.js"), "--no-open"], {
    env: Object.assign({}, process.env, { KGR_DATA: data, KGR_PLAINTEXT_SECRETS: "1" /* this test reads the zip-mode file; the sealed/memory paths are covered by secrets-at-rest.test.js */, KGR_PORT: String(appPort), KGR_NO_OPEN: "1", KGR_APPS: path.join(data, "no-games") }),
    stdio: "ignore",
  });
  try {
    let html = "";
    for (let i = 0; i < 50; i++) {
      try { const r = await fetch("http://localhost:" + appPort + "/"); if (r.ok) { html = await r.text(); break; } } catch {}
      await wait(80);
    }
    const token = (html.match(/name="room-token" content="([^"]+)"/) || [])[1];
    ok("the lobby page started for the API check", !!token);
    const api = async (pathName, body) => {
      const r = await fetch("http://localhost:" + appPort + pathName, { method: "POST", headers: { "x-room-token": token, "content-type": "application/json" }, body: JSON.stringify(body) });
      return r.json();
    };
    const on = await api("/api/own-relay", { on: true, port: ownPort });
    ok("own relay starts", !!(on.ok && on.state && on.state.ownRelay));
    const locked = await api("/api/own-relay", { lock: true, generate: true });
    ok("one-click lock generates a code and marks the relay locked", !!(locked.ok && locked.state.ownRelayLocked && locked.state.ownRelayCode));
    const code = locked.state.ownRelayCode;
    ok("the generated code is well formed", !!J.cleanRelayCode(code));
    const settings = fs.readFileSync(path.join(data, "settings.json"), "utf8");
    ok("settings.json does not have an ownRelayCode field", !/"ownRelayCode"\s*:/.test(settings));
    const codeFile = path.join(data, "relay-code.json");
    ok("the lock code is kept in its own file", fs.existsSync(codeFile));
    try { ok("the lock-code file is account-readable only", (fs.statSync(codeFile).mode & 0o077) === 0); } catch { ok("the lock-code file is account-readable only", false); }
    const health = await (await fetch("http://127.0.0.1:" + ownPort + "/health")).json();
    ok("the PC relay actually requires the new code", health.code === true);
    const bare = await fetch("http://127.0.0.1:" + ownPort + "/d/" + "ab".repeat(16), { method: "POST", body: "{}" });
    ok("the locked PC relay refuses traffic without the code", bare.status === 403);
    const good = await fetch(A.deliveryUrl(J.withAccessCode("http://127.0.0.1:" + ownPort + "/", code), "ab".repeat(16)), { method: "POST", body: "{}" });
    ok("the locked PC relay accepts traffic with the code", good.status === 202);
    ok("the saved relay address carries the code as ?k=", J.accessCode(locked.state.settings.relay) === code);
    const unlocked = await api("/api/own-relay", { unlock: true });
    ok("unlock clears the lock", !!(unlocked.ok && !unlocked.state.ownRelayLocked && !unlocked.state.ownRelayCode));
    let health2 = null;
    for (let i = 0; i < 40; i++) {
      try { health2 = await (await fetch("http://127.0.0.1:" + ownPort + "/health")).json(); if (health2 && health2.ok) break; } catch {}
      await wait(50);
    }
    ok("the PC relay is open after unlock", !!(health2 && health2.ok && health2.code === false));
  } finally {
    srv.kill();
    try { fs.rmSync(data, { recursive: true, force: true }); } catch {}
  }

  console.log(`relay lock and QR: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message); process.exit(1); });
