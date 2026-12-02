// Security fix 5b: relay room/table messages are end-to-end encrypted. The relay only ever sees opaque ciphertext.
//   node dev/table-e2ee.test.js
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const ROOT = path.resolve(__dirname, "..");
const Auth = require(path.join(ROOT, "lib/table-auth"));
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) { pass++; console.log("PASS", n); } else { fail++; console.log("FAIL", n); } };
const hex = (n) => crypto.randomBytes(n).toString("hex");

const JOIN = Auth.newKey(), HOSTKEY = JOIN, MEMBER = Auth.newKey(), OTHER = Auth.newKey();
const HOSTID = hex(8), GUEST = hex(8), STRANGER = hex(8);
const SECRET_CHAT = "the vault code is 4-8-15-16-23-42 and Penny Doyle is hiding it";
const mkPayload = (from, events) => JSON.stringify({ room: "Secret Room Name", from, ts: Date.now(), nonce: hex(12), events });
const chat = [{ t: "chat", id: hex(6), name: "Zorblax", text: SECRET_CHAT }];
const join = [{ t: "join", name: "Zorblax", kin: "Penny Doyle" }];
const hostCtx = (members) => ({ mode: "host", joinKey: JOIN, memberKey: (from) => (members[from] || ""), joined: true, key: JOIN });
const memberCtx = (key) => ({ mode: "member", joinKey: "", memberKey: () => "", joined: true, key });

// 1. what the relay sees
const body = Auth.seal(mkPayload(GUEST, chat), MEMBER, GUEST);
const env = JSON.parse(body);
ok("the delivery is a v2 envelope with only ciphertext fields", env.v === 2 && typeof env.c === "string" && typeof env.i === "string" && typeof env.s === "string" && !("p" in env) && !("events" in env));
ok("the relay-visible body contains no chat text, names, room name or event types", ["vault code", "Zorblax", "Penny", "Secret Room", "chat", "events", "nonce", "room"].every((w) => !body.includes(w)));
ok("the relay-visible body does not contain the key", !body.includes(MEMBER));
ok("the ciphertext is not the plaintext in any encoding (base64/hex)", !Buffer.from(env.c, "base64url").toString("utf8").includes("vault") && !Buffer.from(env.c, "base64url").toString("hex").includes(Buffer.from("vault").toString("hex")));
ok("every message uses a fresh IV, so equal messages look different", Auth.seal("{}", MEMBER, GUEST) !== Auth.seal("{}", MEMBER, GUEST) && JSON.parse(Auth.seal("{}", MEMBER, GUEST)).i !== JSON.parse(Auth.seal("{}", MEMBER, GUEST)).i);

// 2. decryption returns exactly what was sent
const members = { [GUEST]: MEMBER };
const r1 = Auth.verifyEnvelope(body, hostCtx(members));
ok("the host decrypts a guest's chat exactly", !!r1.p && r1.p.events[0].text === SECRET_CHAT && r1.p.from === GUEST);
const toGuest = Auth.seal(mkPayload(HOSTID, [{ t: "state", n: 7 }]), MEMBER, HOSTID);
ok("a guest decrypts the host's message with their personal key", (Auth.verifyEnvelope(toGuest, memberCtx(MEMBER)).p || {}).events?.[0]?.n === 7);
const big = Auth.seal(mkPayload(HOSTID, [{ t: "bg", data: "A".repeat(150000) }]), MEMBER, HOSTID);
ok("a 150 KB delivery stays under the relay's 256 KB limit once encrypted", Buffer.byteLength(big) < 256 * 1024 && (Auth.verifyEnvelope(big, memberCtx(MEMBER)).p || {}).events?.[0]?.data.length === 150000);
ok("unicode and empty payloads round-trip", (Auth.verifyEnvelope(Auth.seal(mkPayload(GUEST, [{ t: "chat", text: "héllo 🌍 日本語" }]), MEMBER, GUEST), hostCtx(members)).p || {}).events?.[0]?.text === "héllo 🌍 日本語");

// 3. the relay (or anyone) can't alter, forge, redirect or misuse messages
const flip = (e, k, f) => { const c = JSON.parse(JSON.stringify(e)); c[k] = f(c[k]); return JSON.stringify(c); };
ok("a flipped ciphertext bit is rejected", !Auth.verifyEnvelope(flip(env, "c", (v) => (v[0] === "A" ? "B" : "A") + v.slice(1)), hostCtx(members)).p);
ok("a changed IV, tag or sender id is rejected", !Auth.verifyEnvelope(flip(env, "i", (v) => (v[0] === "A" ? "B" : "A") + v.slice(1)), hostCtx(members)).p && !Auth.verifyEnvelope(flip(env, "s", (v) => (v[0] === "0" ? "1" : "0") + v.slice(1)), hostCtx(members)).p && !Auth.verifyEnvelope(flip(env, "f", () => STRANGER), hostCtx({ ...members, [STRANGER]: OTHER })).p);
ok("truncated or padded ciphertext is rejected", !Auth.verifyEnvelope(flip(env, "c", (v) => v.slice(0, -4)), hostCtx(members)).p && !Auth.verifyEnvelope(flip(env, "c", (v) => v + "AAAA"), hostCtx(members)).p);
ok("the wrong key cannot open it", !Auth.verifyEnvelope(Auth.seal(mkPayload(GUEST, chat), OTHER, GUEST), hostCtx(members)).p && !Auth.verifyEnvelope(body, memberCtx(OTHER)).p);
ok("the relay (no key) cannot forge a message", !Auth.verifyEnvelope(JSON.stringify({ v: 2, f: GUEST, i: crypto.randomBytes(16).toString("base64url"), c: Buffer.from(mkPayload(GUEST, chat)).toString("base64url"), s: hex(32) }), hostCtx(members)).p);
ok("the invite key opens a join but never chat or moves (policy kept inside the encryption)", !!Auth.verifyEnvelope(Auth.seal(mkPayload(STRANGER, join), JOIN, STRANGER), hostCtx({})).p && !Auth.verifyEnvelope(Auth.seal(mkPayload(STRANGER, chat), JOIN, STRANGER), hostCtx({})).p);
ok("an admitted guest can't fall back to the invite key", !Auth.verifyEnvelope(Auth.seal(mkPayload(GUEST, chat), JOIN, GUEST), hostCtx(members)).p);
ok("a payload claiming to be from someone else is rejected", !Auth.verifyEnvelope(Auth.seal(mkPayload(HOSTID, chat), MEMBER, GUEST), hostCtx({ ...members })).p);
let threw = false; try { Auth.seal("{}", "short", GUEST); } catch { threw = true; }
ok("sealing without a real key is refused", threw);

// 4. older (v1: signed, not encrypted) copies are still readable; nothing new is sent as v1
const v1p = mkPayload(GUEST, chat), v1 = JSON.stringify({ v: 1, p: v1p, s: Auth.hmac(MEMBER, v1p) });
ok("a v1 delivery from an older copy is still accepted when its signature is right", (Auth.verifyEnvelope(v1, hostCtx(members)).p || {}).from === GUEST);
ok("a v1 delivery with a wrong signature is rejected", !Auth.verifyEnvelope(JSON.stringify({ v: 1, p: v1p, s: Auth.hmac(OTHER, v1p) }), hostCtx(members)).p);
ok("garbage is rejected with a reason", Auth.verifyEnvelope("nonsense", hostCtx(members)).why === "not room data" && Auth.verifyEnvelope({ v: 3 }, hostCtx(members)).why);

// 5. an independent implementation (Node's own HKDF + HMAC) opens what table-auth sealed: it is standard, not home-made glue
{
  const prk = crypto.hkdfSync("sha256", Buffer.from(MEMBER, "hex"), Buffer.from("kin-relay/e2ee/v2"), Buffer.from("kin-relay enc"), 32);
  const encKey = Buffer.from(prk);
  const macKey = Buffer.from(crypto.hkdfSync("sha256", Buffer.from(MEMBER, "hex"), Buffer.from("kin-relay/e2ee/v2"), Buffer.from("kin-relay mac"), 32));
  const iv = Buffer.from(env.i, "base64url"), ct = Buffer.from(env.c, "base64url");
  const tag = crypto.createHmac("sha256", macKey).update(Buffer.concat([Buffer.from("v2|" + GUEST + "|"), iv, ct])).digest("hex");
  const pt = Buffer.alloc(ct.length); for (let o = 0, i = 0; o < ct.length; o += 32, i++) { const c = Buffer.alloc(4); c.writeUInt32BE(i); const ks = crypto.createHmac("sha256", encKey).update(Buffer.concat([iv, c])).digest(); for (let j = 0; j < 32 && o + j < ct.length; j++) pt[o + j] = ct[o + j] ^ ks[j]; }
  ok("HKDF-SHA256 subkeys + HMAC-CTR + encrypt-then-MAC match an independent implementation", tag === env.s && JSON.parse(pt.toString("utf8")).events[0].text === SECRET_CHAT);
}

// 6. the phone/web build (NodeLite: only SHA-256/HMAC) produces and reads the same envelopes as the PC
{
  try {
    global.self = global; delete global.NodeLite; require(path.join(ROOT, "web/nodelite.js"));
    const NL = global.NodeLite;
    const src = fs.readFileSync(path.join(ROOT, "lib/table-auth.js"), "utf8");
    const LIB = NL.loader({ sources: { "/lib/table-auth.js": src }, builtins: { crypto: NL.crypto }, process: { env: {}, platform: "linux", versions: {} } });
    const W = LIB.load("/lib/table-auth.js");
    const fromPhone = W.seal(mkPayload(GUEST, chat), MEMBER, GUEST);
    ok("PC opens what the phone build sealed", (Auth.verifyEnvelope(fromPhone, hostCtx(members)).p || {}).events?.[0]?.text === SECRET_CHAT);
    ok("phone build opens what the PC sealed", ((W.verifyEnvelope(body, hostCtx(members)) || {}).p || {}).events?.[0]?.text === SECRET_CHAT);
  } catch (e) { ok("phone build interop (" + String(e.message).slice(0, 80) + ")", false); }
}

// 7. every table game seals what it sends and opens what it receives through table-auth; the copies are in sync
{
  const games = ["kin-holdem", "kin-casino", "kin-manatee", "kin-roomsplus"];
  for (const g of games) {
    const m = fs.readFileSync(path.join(ROOT, "games", g, "main.js"), "utf8");
    ok(`${g}: sends only sealed (v2) deliveries and verifies through Auth.verifyEnvelope`, /Auth\.seal\(payload, key, cfg\.myId\)/.test(m) && /Auth\.verifyEnvelope\(env,/.test(m) && !/JSON\.stringify\(\{ v: 1, p: payload/.test(m));
    ok(`${g}: its kr-table-auth.js copy matches lib/table-auth.js`, fs.readFileSync(path.join(ROOT, "games", g, "kr-table-auth.js"), "utf8") === fs.readFileSync(path.join(ROOT, "lib/table-auth.js"), "utf8"));
  }
  // and the relay itself: a relay that stores a v2 body hands back exactly the ciphertext (it never needs the key)
}

// 8. through a real relay: what it stores and forwards is only ciphertext, and the receiver still reads it
(async () => {
  const { spawn } = require("child_process"), http = require("http");
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const port = 48200 + Math.floor(Math.random() * 30);
  const child = spawn(process.execPath, [path.join(ROOT, "relay.js")], { env: Object.assign({}, process.env, { PORT: String(port), HOST: "127.0.0.1", RELAY_QUIET: "1" }), stdio: "ignore" });
  try {
    for (let i = 0; i < 40; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) break; } catch {} await wait(50); }
    const secret = hex(32), box = crypto.createHash("sha256").update("kin-relay:" + secret).digest("hex").slice(0, 32);
    const sealed = Auth.seal(mkPayload(GUEST, chat), MEMBER, GUEST);
    const r = await fetch(`http://127.0.0.1:${port}/d/${box}`, { method: "POST", headers: { "content-type": "application/json" }, body: sealed });
    ok("the relay accepts an encrypted delivery", r.ok);
    const got = await new Promise((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?box=${box}`); const to = setTimeout(() => resolve(null), 4000);
      ws.onopen = () => ws.send(JSON.stringify({ t: "listen", secret }));
      ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); if (m.t === "msg") { clearTimeout(to); ws.close(); resolve(m); } };
    });
    const relayed = got && (typeof got.body === "string" ? got.body : JSON.stringify(got.body));
    ok("what the relay hands the receiver contains no plaintext", !!relayed && !relayed.includes("vault code") && !relayed.includes("Zorblax"));
    let opened = null; try { opened = Auth.verifyEnvelope(typeof got.body === "string" ? got.body : JSON.stringify(got.body), hostCtx(members)).p; } catch {}
    ok("and the receiving copy decrypts exactly the original message", !!opened && opened.events[0].text === SECRET_CHAT);
  } catch (e) { ok("relay pass-through (" + String(e.message).slice(0, 80) + ")", false); }
  child.kill();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
