// Security fix 5a: remote relays must be https:// / wss://. Plain http:// / ws:// only for this PC or a private home network.
//   node dev/relay-https.test.js
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), http = require("http");
const { spawnSync, spawn } = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const A = require(path.join(ROOT, "lib/address"));
const J = require(path.join(ROOT, "public/join"));
const { RelayLink: RL } = require(path.join(ROOT, "lib/relay-link"));
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) { pass++; console.log("PASS", n); } else { fail++; console.log("FAIL", n); } };
const BOX = "ab".repeat(16);

for (const u of ["https://relay.example.com/", "https://relay.example.com/?k=ABCD", "wss://relay.example.com/ws", "http://localhost:8787/", "http://127.0.0.1:8787/", "http://[::1]:8787/", "http://192.168.1.20:8787/", "http://10.0.0.5:8787/", "http://172.16.4.4:8787/", "http://172.31.255.1/", "ws://192.168.0.2:8787/ws", "http://169.254.10.10/"])
  ok("accepted: " + u, A.relayProblem(u) === "" && (/^https?:/.test(u) ? J.relayProblem(u) === "" : true));
for (const u of ["http://relay.example.com/", "http://8.8.8.8:8787/", "ws://relay.example.com/ws", "http://172.32.0.1/", "http://192.169.1.1/", "http://11.0.0.1/", "http://localhost.evil.example/", "http://127.0.0.1.evil.example/", "http://relay.example.com@127.0.0.1/".replace("127.0.0.1", "evil.example"), "http://[2001:db8::1]/", "ftp://relay.example.com/", "not a url", ""])
  ok("rejected: " + (u || "(empty)"), A.relayProblem(u) !== "" && (/^https?:/.test(u) ? J.relayProblem(u) !== "" : true));

ok("the address.js and join.js rules agree on every host class", ["localhost", "127.0.0.1", "10.1.2.3", "192.168.9.9", "172.20.0.1", "169.254.1.1", "example.com", "8.8.8.8", "172.15.0.1", "172.32.0.1"].every((h) => A.isLocalHost(h) === J.isLocalHost(h)));

// delivery / socket URL builders refuse an insecure remote relay
let t1 = null, t2 = null; try { A.deliveryUrl("http://relay.example.com/", BOX); } catch (e) { t1 = e; } try { A.socketUrl("http://relay.example.com/"); } catch (e) { t2 = e; }
ok("deliveryUrl and socketUrl throw for an insecure remote relay", !!t1 && !!t2 && /https/.test(t1.message));
ok("they still build https and local URLs", A.deliveryUrl("https://r.example/", BOX).startsWith("https://r.example/d/") && A.socketUrl("https://r.example/").startsWith("wss://") && A.socketUrl("http://192.168.1.2:8787/").startsWith("ws://"));

// a table address that names an insecure remote relay is never used
const bad = A.make("http://relay.example.com/", BOX), good = A.make("https://relay.example.com/", BOX), local = A.make("http://192.168.1.2:8787/", BOX);
ok("address.parse flags an insecure relay and accepts https / local", A.parse(bad).insecure === true && A.parse(good).relay === "https://relay.example.com/" && !A.parse(local).insecure);
ok("join.js parse drops an insecure relay address", J.parseAddress ? J.parseAddress(bad) === null : true);

(async () => {
  // the live socket never opens to an insecure remote relay
  const states = [];
  const link = new RL({ relay: "http://relay.example.com/", secret: "a".repeat(64), onMessage() {}, onStatus: (s, w) => states.push([s, w]) });
  ok("RelayLink refuses to connect to an insecure remote relay", link.state === "error" && /https/.test(String(link.why)));
  link.stop();
  // probe
  const pr = await A.probeRelay("http://relay.example.com/");
  ok("probeRelay says insecure without touching the network", pr.ok === false && pr.insecure === true);

  // the game shim: deliveries to an insecure remote relay are refused (403) and never sent; local/https go out; secrets only over secure transports
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kr-shim-"));
  const script = path.join(tmp, "probe.js");
  fs.writeFileSync(script, `
    const sent = [];
    globalThis.fetch = async (u, init) => { sent.push({ url: String(u), body: init && init.body }); return new Response("ok", { status: 200 }); };
    require(${JSON.stringify(path.join(ROOT, "lib/kin-shim.js"))});
    const A = require(${JSON.stringify(path.join(ROOT, "lib/address.js"))});
    (async () => {
      const out = {};
      out.bad = (await fetch(${JSON.stringify(bad)}, { method: "POST", body: "x" })).status;
      out.good = (await fetch(${JSON.stringify(good)}, { method: "POST", body: "x" })).status;
      out.local = (await fetch(${JSON.stringify(local)}, { method: "POST", body: "x" })).status;
      await fetch("http://api.example.org/hook?t={{secret:tw}}", { method: "POST", body: "{{secret:tw}}" });
      await fetch("https://api.example.org/hook?t={{secret:tw}}", { method: "POST", body: "{{secret:tw}}" });
      await fetch("https://other.example.net/hook?t={{secret:tw}}", { method: "POST", body: "{{secret:tw}}" });
      await fetch("http://127.0.0.1:9/hook?t={{secret:loc}}", { method: "POST", body: "x" });
      out.sent = sent;
      console.log(JSON.stringify(out));
    })();
  `);
  const r = spawnSync(process.execPath, [script], { encoding: "utf8", env: Object.assign({}, process.env, { KGR_SECRETS: JSON.stringify({ tw: { host: "api.example.org", value: "SECRETVALUE123" }, loc: { host: "127.0.0.1", value: "LOCALSECRET456" } }) }) });
  let o = {}; try { o = JSON.parse(r.stdout.trim().split("\n").pop()); } catch {}
  ok("shim: a table delivery to an insecure remote relay is refused (403)", o.bad === 403);
  ok("shim: the insecure delivery was never sent anywhere", !(o.sent || []).some((s) => /relay\.example\.com\/d\//.test(s.url) && s.url.startsWith("http://")));
  ok("shim: https and local relays still deliver", o.good === 200 && o.local === 200 && (o.sent || []).some((s) => s.url.startsWith("https://relay.example.com/d/")) && (o.sent || []).some((s) => s.url.startsWith("http://192.168.1.2:8787/d/")));
  const find = (re) => (o.sent || []).find((s) => re.test(s.url));
  ok("shim: a sign-in is NOT filled into a plain-http request to the internet", find(/^http:\/\/api\.example\.org/) && find(/^http:\/\/api\.example\.org/).url.includes("{{secret:tw}}") && !JSON.stringify(find(/^http:\/\/api\.example\.org/)).includes("SECRETVALUE123"));
  ok("shim: it is filled over https, only for the host it was granted to", find(/^https:\/\/api\.example\.org/).url.includes("SECRETVALUE123") && !find(/^https:\/\/other\.example\.net/).url.includes("SECRETVALUE123"));
  ok("shim: a local service (this PC) may receive its own sign-in over http", find(/^http:\/\/127\.0\.0\.1:9/).url.includes("LOCALSECRET456"));

  // the lobby refuses to save an insecure remote relay
  const wait = (ms) => new Promise((r2) => setTimeout(r2, ms));
  const req = (port, p, headers, body) => new Promise((resolve, reject) => { const q = http.request({ host: "127.0.0.1", port, path: p, method: body ? "POST" : "GET", headers: Object.assign({ host: "localhost:" + port }, headers || {}) }, (res) => { let d = ""; res.on("data", (c) => d += c); res.on("end", () => resolve({ status: res.statusCode, body: d })); }); q.on("error", reject); if (body) q.write(body); q.end(); });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kr-rl-")), port = 48100 + Math.floor(Math.random() * 50);
  const child = spawn(process.execPath, [path.join(ROOT, "server.js")], { env: Object.assign({}, process.env, { KGR_PORT: String(port), KGR_DATA: dir, KGR_NO_OPEN: "1" }), stdio: "ignore" });
  try {
    let page = null; for (let i = 0; i < 50 && !page; i++) { try { page = await req(port, "/"); } catch { await wait(100); } }
    const token = (/name="room-token" content="([0-9a-f]+)"/.exec(page.body) || [])[1];
    const H = { "x-room-token": token, origin: "http://localhost:" + port, "content-type": "application/json" };
    const post = (relay) => req(port, "/api/settings", H, JSON.stringify({ relay }));
    const a = await post("http://relay.example.com/"), b = await post("https://relay.example.com/"), c = await post("http://192.168.1.20:8787/");
    ok("lobby: saving http://relay.example.com/ is rejected with a clear message", a.status === 400 && /https/.test(JSON.parse(a.body).error));
    ok("lobby: https and home-network relays are accepted", b.status === 200 && c.status === 200);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, "settings.json"), "utf8"));
    ok("lobby: the rejected address was not stored", saved.relay !== "http://relay.example.com/");
  } catch (e) { ok("lobby checks ran (" + e.message + ")", false); }
  child.kill();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
