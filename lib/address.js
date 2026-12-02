// Table addresses. A game made for Kindroid Apps gets its inbound address from `kin address <id>` and checks that it
// looks like https://in.kinusercontent.com/... before it puts it in an invite code. Kin Relay hands out addresses of the
// same shape whose path names a Kin Relay and a mailbox on it:
//   https://in.kinusercontent.com/kr/<relay address, base64url>/<mailbox, 32 hex>
// Nothing is ever sent to in.kinusercontent.com: the shim inside each game catches these and posts to the relay.
//
// This file is required by the game shim (under Node's permission model). It must only load modules from lib/, never
// public/, or table games cannot start.
"use strict";
const HOST = "in.kinusercontent.com";
const b64u = (s) => Buffer.from(String(s), "utf8").toString("base64url");
// ---------- relay privacy: HTTPS only, except for this PC and your own home network ----------
// A remote relay must be reached over https:// (wss:// for the live socket), so nobody on the path can read or alter
// what passes through. Plain http:// / ws:// is accepted only for localhost, loopback, link-local and private LAN
// addresses (a relay run on this PC or at home).
function isLocalHost(h) {
  h = String(h || "").toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!h) return false;
  if (h === "localhost" || h.endsWith(".localhost") || h === "::1" || h === "0:0:0:0:0:0:0:1") return true;
  let m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (m) {
    const o = m.slice(1).map(Number); if (o.some((n) => n > 255)) return false;
    return o[0] === 10 || o[0] === 127 || (o[0] === 192 && o[1] === 168) || (o[0] === 172 && o[1] >= 16 && o[1] <= 31) || (o[0] === 169 && o[1] === 254);
  }
  if (h.includes(":")) return /^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h) || /^::ffff:(127\.|10\.|192\.168\.)/.test(h);
  return false;
}
const INSECURE_RELAY = "That relay address isn't secure. A relay on the internet must start with https:// (plain http:// is only for this PC or your home network).";
// "" when the relay address is acceptable, otherwise a message for the person.
function relayProblem(relay) {
  let u; try { u = new URL(String(relay || "")); } catch { return "A relay address starts with https:// (or http:// on a home network)."; }
  if (u.protocol === "https:" || u.protocol === "wss:") return "";
  if ((u.protocol === "http:" || u.protocol === "ws:") && isLocalHost(u.hostname)) return "";
  return INSECURE_RELAY;
}
function make(relay, box) { return `https://${HOST}/kr/${b64u(relay)}/${box}`; }
function parse(addr) {
  try {
    const u = new URL(String(addr));
    if (u.hostname !== HOST) return null;
    const m = /^\/kr\/([A-Za-z0-9_-]+)\/([0-9a-f]{32})$/.exec(u.pathname);
    if (!m) return { kindroid: true };
    const relay = Buffer.from(m[1], "base64url").toString("utf8");
    const r = new URL(relay);
    if (!/^https?:$/.test(r.protocol)) return null;
    if (relayProblem(relay)) return { insecure: true, relay, box: m[2] }; // an http:// relay on the internet is never used
    return { relay, box: m[2] };
  } catch { return null; }
}

function asUrl(relay) {
  try { return new URL(String(relay || "")); } catch { return null; }
}
function accessCode(relay) {
  const u = asUrl(relay);
  return u ? (u.searchParams.get("k") || "") : "";
}
function withAccessCode(relay, code) {
  const u = asUrl(relay);
  if (!u) return String(relay || "");
  const c = String(code == null ? "" : code).replace(/\s+/g, "").trim();
  if (c) u.searchParams.set("k", c);
  else u.searchParams.delete("k");
  if (!u.pathname || u.pathname === "/") u.pathname = "/";
  return u.toString();
}
function originPath(relay) {
  const u = asUrl(relay);
  if (!u) return "";
  return u.protocol + "//" + u.host + (u.pathname || "/").replace(/\/+$/, "");
}
function sameRelay(a, b) { return originPath(a) && originPath(a) === originPath(b); }
function mergeAccessCode(target, saved) {
  if (!target) return target;
  if (accessCode(target)) return target;
  const k = accessCode(saved);
  if (k && sameRelay(target, saved)) return withAccessCode(target, k);
  return target;
}
function healthUrl(relay) {
  const u = asUrl(relay);
  if (!u) return "";
  u.pathname = (u.pathname || "/").replace(/\/+$/, "") + "/health";
  u.searchParams.delete("k"); // /health is public and reports whether a code is set
  u.hash = "";
  return u.toString();
}
function probeUrl(relay) {
  const u = asUrl(relay);
  if (!u) return "";
  u.pathname = (u.pathname || "/").replace(/\/+$/, "") + "/d/" + "0".repeat(32);
  u.hash = "";
  return u.toString();
}
const NEEDS_CODE = "This relay is locked. Enter the access code the host gave you.";
const WRONG_CODE = "That access code is wrong. Ask the host for the current code, then save it in Settings → Relay address.";
async function probeRelay(relay) {
  const u = asUrl(relay);
  if (!u || !/^https?:$/.test(u.protocol)) return { ok: false, error: "A relay address starts with https:// (or http:// on a home network)." };
  if (relayProblem(relay)) return { ok: false, insecure: true, error: INSECURE_RELAY };
  const hasCode = !!accessCode(relay);
  let locked = false;
  try {
    const h = await fetch(healthUrl(relay), { method: "GET", cache: "no-store" });
    if (h.ok) {
      const j = await h.json().catch(() => ({}));
      locked = !!(j && j.code);
    }
  } catch {
    return { ok: false, error: "Can't reach that relay. Check the address and that the relay is running." };
  }
  let status = 0;
  try {
    const r = await fetch(probeUrl(relay), { method: "GET", cache: "no-store" });
    status = r.status;
  } catch {
    // A failed GET can still mean the relay is up (CORS is open on the official relay).
  }
  if (status === 403) {
    if (!hasCode) return { ok: false, locked: true, needsCode: true, error: NEEDS_CODE };
    return { ok: false, locked: true, wrongCode: true, error: WRONG_CODE };
  }
  if (locked && !hasCode) return { ok: false, locked: true, needsCode: true, error: NEEDS_CODE };
  return { ok: true, locked, needsCode: false, wrongCode: false };
}

// The relay's delivery and socket URLs, keeping an access code (?k=...) if the relay address has one.
function deliveryUrl(relay, box) { if (relayProblem(relay)) throw new Error(INSECURE_RELAY); const u = new URL(relay); u.pathname = u.pathname.replace(/\/+$/, "") + "/d/" + box; return u.toString(); }
function socketUrl(relay) { if (relayProblem(relay)) throw new Error(INSECURE_RELAY); const u = new URL(relay); u.protocol = u.protocol === "https:" ? "wss:" : "ws:"; u.pathname = u.pathname.replace(/\/+$/, "") + "/ws"; return u.toString(); }

module.exports = {
  HOST, isLocalHost, relayProblem, INSECURE_RELAY, make, parse, deliveryUrl, socketUrl,
  accessCode, withAccessCode, mergeAccessCode, originPath, healthUrl, probeUrl, probeRelay,
};
