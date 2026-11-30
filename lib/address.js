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
function deliveryUrl(relay, box) { const u = new URL(relay); u.pathname = u.pathname.replace(/\/+$/, "") + "/d/" + box; return u.toString(); }
function socketUrl(relay) { const u = new URL(relay); u.protocol = u.protocol === "https:" ? "wss:" : "ws:"; u.pathname = u.pathname.replace(/\/+$/, "") + "/ws"; return u.toString(); }

module.exports = {
  HOST, make, parse, deliveryUrl, socketUrl,
  accessCode, withAccessCode, mergeAccessCode, originPath, healthUrl, probeUrl, probeRelay,
};
