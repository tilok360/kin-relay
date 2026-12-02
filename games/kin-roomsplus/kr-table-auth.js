// Per-guest signing keys for Kin Relay tables and rooms.
// The invite key (inside a TABLE- / ROOM- code) may only authorize a join request and the pre-admit handshake (RoomsPlus rulesack).
// After the host admits a guest, the host issues that guest their own key.
// Every later chat or move must be signed with that guest's key; the host checks it
// against the claimed `from` id. Removing a guest drops their key immediately
// (no grace period).
// Messages are signed AND end-to-end encrypted (envelope v2): the relay in the middle only ever carries opaque ciphertext
// (plus the sender's random id), never chat, moves, names or game state. See sealV2 / openV2 below.
// v1 envelopes (signed, not encrypted: older copies) are still accepted when they arrive, but nothing is sent as v1.
// Apps can only load files in their own folder: dev/sync-table-auth.js copies this
// to games/<app>/kr-table-auth.js.
"use strict";
const crypto = require("crypto");

const hmac = (key, text) => crypto.createHmac("sha256", String(key)).update(text).digest("hex");
const sameHex = (a, b) => {
  try {
    const x = Buffer.from(String(a), "hex"), y = Buffer.from(String(b), "hex");
    return x.length === 32 && x.length === y.length && crypto.timingSafeEqual(x, y);
  } catch { return false; }
};
const isKey = (k) => /^[0-9a-f]{64}$/.test(String(k || ""));
const newKey = () => crypto.randomBytes(32).toString("hex");

// True when every event is a join request (and there is at least one).
function isJoinOnly(events) {
  const evs = Array.isArray(events) ? events : [];
  return evs.length > 0 && evs.every((e) => e && e.t === "join");
}

// Pre-admit handshake: a join, or RoomsPlus "I reviewed the rules" (rulesack).
// Chat and moves are never in this set, so the invite key cannot spoof them.
const PRE_ADMIT = new Set(["join", "rulesack"]);
function isJoinHandshake(events) {
  const evs = Array.isArray(events) ? events : [];
  return evs.length > 0 && evs.every((e) => e && PRE_ADMIT.has(e.t));
}

// Keys the host will accept for a delivery claimed to be from `from`.
// memberKey(from) is that admitted guest's personal key, or a falsy value if they are not admitted.
function keysForHost(joinKey, memberKey, from, events) {
  const mk = typeof memberKey === "function" ? memberKey(from) : "";
  if (isKey(mk)) return [mk]; // admitted: invite key must not validate chat or moves
  if (isJoinHandshake(events) && isKey(joinKey)) return [joinKey];
  return [];
}

// Keys a guest will accept from the host.
// Before admission, only the invite key (used for joinack / declined / welcome).
// After admission, only the personal key the host issued (the invite key must fail).
function keysForMember({ joined, key }) {
  return isKey(key) ? [key] : [];
}

// Check the HMAC on a v1 envelope against the given keys. Does not inspect timestamps or nonces.
function signatureOk(env, keys) {
  if (!env || env.v !== 1 || typeof env.p !== "string" || typeof env.s !== "string") return false;
  return (keys || []).some((k) => isKey(k) && sameHex(hmac(k, env.p), env.s));
}

function sign(payload, key) {
  const p = typeof payload === "string" ? payload : JSON.stringify(payload);
  return { v: 1, p, s: hmac(key, p) };
}

// ---------- end-to-end encryption (envelope v2) ----------
// Key: the 32-byte table/room key already shared by the people at the table (the invite key before admission, a guest's
// personal key after). It never leaves the players' copies, so the relay cannot derive it.
//   HKDF-SHA256 (extract + expand, RFC 5869) turns it into two independent keys: one to encrypt, one to authenticate.
//   Encrypt: HMAC-SHA256 as a PRF in counter mode (keystream block i = HMAC(encKey, iv || i)), a fresh random 128-bit iv.
//   Authenticate: encrypt-then-MAC, tag = HMAC-SHA256(macKey, "v2|from|" || iv || ciphertext), checked in constant time
//   BEFORE anything is decrypted. Built only from SHA-256/HMAC so it runs identically on the PC (Node) and the phone app.
// Envelope: { v: 2, f: <sender id, 16 hex>, i: <iv, base64url>, c: <ciphertext, base64url>, s: <tag, hex> }
const E2EE_SALT = "kin-relay/e2ee/v2";
const hm = (key, data) => crypto.createHmac("sha256", key).update(data).digest();
function subkeys(keyHex) {
  const prk = hm(Buffer.from(E2EE_SALT, "utf8"), Buffer.from(String(keyHex), "hex")); // HKDF-Extract
  return { enc: hm(prk, Buffer.from("kin-relay enc\x01", "latin1")), mac: hm(prk, Buffer.from("kin-relay mac\x01", "latin1")) }; // HKDF-Expand (T1)
}
function xorStream(encKey, iv, data) {
  const out = Buffer.alloc(data.length);
  for (let off = 0, i = 0; off < data.length; off += 32, i++) {
    const ctr = Buffer.alloc(4); ctr[0] = (i >>> 24) & 255; ctr[1] = (i >>> 16) & 255; ctr[2] = (i >>> 8) & 255; ctr[3] = i & 255;
    const ks = hm(encKey, Buffer.concat([iv, ctr]));
    for (let j = 0; j < 32 && off + j < data.length; j++) out[off + j] = data[off + j] ^ ks[j];
  }
  return out;
}
const tagOf = (macKey, from, iv, ct) => hm(macKey, Buffer.concat([Buffer.from("v2|" + from + "|", "utf8"), iv, ct])).toString("hex");

// payload: the JSON string of the delivery ({ from, ts, nonce, events ... }); returns the JSON string to POST.
function sealV2(payload, key, from) {
  if (!isKey(key)) throw new Error("no table key");
  if (!/^[0-9a-f]{16}$/.test(String(from))) throw new Error("bad sender id");
  const k = subkeys(key), iv = crypto.randomBytes(16), ct = xorStream(k.enc, iv, Buffer.from(String(payload), "utf8"));
  return JSON.stringify({ v: 2, f: String(from), i: iv.toString("base64url"), c: ct.toString("base64url"), s: tagOf(k.mac, String(from), iv, ct) });
}
// Opens a v2 envelope with the first candidate key that authenticates AND is allowed for this payload. { p } or { why }.
function openV2(env, ctx) {
  const why = (w) => ({ why: w });
  if (!env || env.v !== 2 || !/^[0-9a-f]{16}$/.test(String(env.f)) || typeof env.i !== "string" || typeof env.c !== "string" || !/^[0-9a-f]{64}$/.test(String(env.s)) || env.c.length > 420000 || env.i.length > 64) return why("not a signed room delivery");
  let iv, ct; try { iv = Buffer.from(env.i, "base64url"); ct = Buffer.from(env.c, "base64url"); } catch { return why("unreadable"); }
  if (iv.length !== 16) return why("unreadable");
  const host = ctx.mode === "host";
  const cands = host ? [typeof ctx.memberKey === "function" ? ctx.memberKey(env.f) : "", ctx.joinKey] : [ctx.key];
  for (const key of cands) {
    if (!isKey(key)) continue;
    const k = subkeys(key);
    if (!sameHex(tagOf(k.mac, env.f, iv, ct), env.s)) continue;
    let p; try { p = JSON.parse(xorStream(k.enc, iv, ct).toString("utf8")); } catch { return why("unreadable"); }
    if (!p || typeof p.nonce !== "string" || String(p.from) !== env.f || !Array.isArray(p.events)) return why("malformed");
    const allowed = host ? keysForHost(ctx.joinKey, typeof ctx.memberKey === "function" ? ctx.memberKey : () => "", p.from, p.events) : keysForMember({ joined: !!ctx.joined, key: ctx.key });
    if (allowed.includes(key)) return { p };
  }
  return why("wrong or unexpected key (the invite code only authorizes a join; admitted guests use their own key)");
}
// One entry point for a game: v2 (encrypted) or v1 (older, signed only). ctx: { mode: "host"|"member", joinKey, memberKey(from), joined, key }
// Returns { p } or { why }. Staleness and replay checks stay in the game.
function verifyEnvelope(body, ctx) {
  let env = body;
  if (typeof env === "string") { try { env = JSON.parse(env); } catch { return { why: "not room data" }; } }
  if (env && env.v === 2) return openV2(env, ctx);
  if (!env || env.v !== 1 || typeof env.p !== "string" || typeof env.s !== "string" || env.p.length > 300000) return { why: "not a signed room delivery" };
  let p; try { p = JSON.parse(env.p); } catch { return { why: "unreadable" }; }
  if (!p || typeof p.nonce !== "string" || !/^[0-9a-f]{16}$/.test(String(p.from)) || !Array.isArray(p.events)) return { why: "malformed" };
  const keys = ctx.mode === "host" ? keysForHost(ctx.joinKey, ctx.memberKey, p.from, p.events) : keysForMember({ joined: !!ctx.joined, key: ctx.key });
  if (!signatureOk({ v: 1, p: env.p, s: env.s }, keys)) return { why: "wrong or unexpected key (the invite code only authorizes a join; admitted guests use their own key)" };
  return { p };
}

function parseEnvelope(body) {
  let env = body;
  if (typeof env === "string") { try { env = JSON.parse(env); } catch { return null; } }
  if (!env || env.v !== 1 || typeof env.p !== "string" || typeof env.s !== "string" || env.p.length > 300000) return null;
  let p; try { p = JSON.parse(env.p); } catch { return null; }
  if (!p || typeof p.nonce !== "string" || !/^[0-9a-f]{16}$/.test(String(p.from)) || !Array.isArray(p.events)) return null;
  return { env, p };
}

module.exports = { seal: sealV2, sealV2, openV2, verifyEnvelope, hmac, sameHex, isKey, newKey, isJoinOnly, isJoinHandshake, keysForHost, keysForMember, signatureOk, sign, parseEnvelope };
