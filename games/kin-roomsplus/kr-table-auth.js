// Per-guest signing keys for Kin Relay tables and rooms.
// The invite key (inside a TABLE- / ROOM- code) may only authorize a join request and the pre-admit handshake (RoomsPlus rulesack).
// After the host admits a guest, the host issues that guest their own key.
// Every later chat or move must be signed with that guest's key; the host checks it
// against the claimed `from` id. Removing a guest drops their key immediately
// (no grace period). Messages are signed, not encrypted.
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

function parseEnvelope(body) {
  let env = body;
  if (typeof env === "string") { try { env = JSON.parse(env); } catch { return null; } }
  if (!env || env.v !== 1 || typeof env.p !== "string" || typeof env.s !== "string" || env.p.length > 300000) return null;
  let p; try { p = JSON.parse(env.p); } catch { return null; }
  if (!p || typeof p.nonce !== "string" || !/^[0-9a-f]{16}$/.test(String(p.from)) || !Array.isArray(p.events)) return null;
  return { env, p };
}

module.exports = { hmac, sameHex, isKey, newKey, isJoinOnly, isJoinHandshake, keysForHost, keysForMember, signatureOk, sign, parseEnvelope };
