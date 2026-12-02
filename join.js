// Kin Relay join links and relay access codes. Works in the browser and in Node.
// A join payload is { v:1, g:<game slug>, c:<TABLE-/ROOM- code>, k?:<lock code> }.
// MIT License, same as Kin Relay.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.KRJoin = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const JOIN_HOME = "https://tilok360.github.io/kin-relay/";
  const CODE_ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L
  const WRONG_CODE = "That access code is wrong. Ask the host for the current code, then save it in Settings → Relay address.";
  const NEEDS_CODE = "This relay is locked. Enter the access code the host gave you.";
  const BOX32 = "00000000000000000000000000000000";
  const HOST = "in.kinusercontent.com";

  function utf8(s) { return typeof TextEncoder === "function" ? new TextEncoder().encode(String(s)) : Buffer.from(String(s), "utf8"); }
  function fromUtf8(u8) {
    if (typeof TextDecoder === "function") return new TextDecoder().decode(u8);
    return Buffer.from(u8).toString("utf8");
  }
  function b64uEncode(str) {
    const bytes = utf8(str);
    let bin = "";
    if (typeof Buffer === "function") return Buffer.from(bytes).toString("base64url");
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }
  function b64uDecode(s) {
    const pad = s.length % 4 === 2 ? "==" : s.length % 4 === 3 ? "=" : "";
    const b64 = String(s).replace(/-/g, "+").replace(/_/g, "/") + pad;
    if (typeof Buffer === "function") return Buffer.from(b64, "base64").toString("utf8");
    const bin = atob(b64); const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return fromUtf8(out);
  }

  function cleanRelayCode(raw) {
    const s = String(raw == null ? "" : raw).replace(/\s+/g, "").trim();
    if (!s) return "";
    if (s.length < 4 || s.length > 64) return null;
    if (!/^[A-Za-z0-9._~-]+$/.test(s)) return null;
    return s;
  }
  function generateRelayCode() {
    const out = new Uint8Array(8);
    if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(out);
    else if (typeof require === "function") require("crypto").randomFillSync(out);
    else for (let i = 0; i < 8; i++) out[i] = Math.floor(Math.random() * 256);
    let s = "";
    for (let i = 0; i < 8; i++) s += CODE_ABC[out[i] % CODE_ABC.length];
    return s.slice(0, 4) + "-" + s.slice(4);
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
    const c = cleanRelayCode(code);
    if (c) u.searchParams.set("k", c);
    else u.searchParams.delete("k");
    // Keep a trailing slash on the path when it's a bare relay root.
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
    u.pathname = (u.pathname || "/").replace(/\/+$/, "") + "/d/" + BOX32;
    // keep ?k= so a wrong code is detectable
    u.hash = "";
    return u.toString();
  }
  // Same rule as lib/address.js: a remote relay needs https://; http:// only for this device or a private home network.
  function isLocalHost(h) {
    h = String(h || "").toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
    if (!h) return false;
    if (h === "localhost" || h.endsWith(".localhost") || h === "::1") return true;
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
    if (m) { const o = m.slice(1).map(Number); if (o.some((n) => n > 255)) return false; return o[0] === 10 || o[0] === 127 || (o[0] === 192 && o[1] === 168) || (o[0] === 172 && o[1] >= 16 && o[1] <= 31) || (o[0] === 169 && o[1] === 254); }
    return h.includes(":") && (/^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h));
  }
  function relayProblem(relay) {
    const u = asUrl(relay);
    if (!u) return "A relay address starts with https:// (or http:// on a home network).";
    if (u.protocol === "https:") return "";
    if (u.protocol === "http:" && isLocalHost(u.hostname)) return "";
    return "That relay address isn't secure. A relay on the internet must start with https:// (plain http:// is only for this device or your home network).";
  }
  function isLanHttp(relay) {
    const u = asUrl(relay);
    return !!u && u.protocol === "http:" && isLocalHost(u.hostname);
  }

  async function probeRelay(relay) {
    const u = asUrl(relay);
    if (!u || !/^https?:$/.test(u.protocol)) return { ok: false, error: "A relay address starts with https:// (or http:// on a home network)." };
    if (relayProblem(relay)) return { ok: false, insecure: true, error: relayProblem(relay) };
    const hasCode = !!accessCode(relay);
    let locked = false;
    try {
      const h = await fetch(healthUrl(relay), { method: "GET", cache: "no-store" });
      if (h.ok) {
        const j = await h.json().catch(() => ({}));
        locked = !!(j && j.code);
      }
    } catch (e) {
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

  function parseKindroidAddr(addr) {
    try {
      const u = new URL(String(addr));
      if (u.hostname !== HOST) return null;
      const m = /^\/kr\/([A-Za-z0-9_-]+)\/([0-9a-f]{32})$/.exec(u.pathname);
      if (!m) return null;
      const relay = (typeof Buffer === "function")
        ? Buffer.from(m[1], "base64url").toString("utf8")
        : b64uDecode(m[1]);
      const r = new URL(relay);
      if (!/^https?:$/.test(r.protocol)) return null;
      if (relayProblem(relay)) return null;
      return { relay, box: m[2] };
    } catch { return null; }
  }

  function parseTableCode(code) {
    const raw = String(code || "").trim().replace(/\s+/g, "");
    const m = /^(TABLE|ROOM)-([A-Za-z0-9_-]+)$/i.exec(raw);
    if (!m) return null;
    try {
      const j = JSON.parse(b64uDecode(m[2]));
      if (!j || typeof j !== "object" || !j.a || !j.k) return null;
      const addr = parseKindroidAddr(j.a);
      return {
        kind: m[1].toUpperCase(),
        raw,
        addr: j.a,
        room: String(j.r || ""),
        hostId: j.h,
        key: j.k,
        relay: addr ? addr.relay : "",
      };
    } catch { return null; }
  }

  function buildPayload({ slug, code, k }) {
    const table = parseTableCode(code);
    if (!table) return null;
    const g = String(slug || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 60);
    if (!g) return null;
    const p = { v: 1, g, c: table.raw };
    const lock = cleanRelayCode(k);
    if (lock) p.k = lock;
    return p;
  }
  function parsePayload(raw) {
    let p = raw;
    if (typeof p === "string") {
      const s = p.trim();
      if (!s) return null;
      try { p = JSON.parse(/^[A-Za-z0-9_-]+$/.test(s) ? b64uDecode(s) : s); } catch { return null; }
    }
    if (!p || typeof p !== "object" || Number(p.v) !== 1) return null;
    const table = parseTableCode(p.c);
    if (!table) return null;
    const g = String(p.g || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 60);
    if (!g) return null;
    const k = p.k ? cleanRelayCode(p.k) : "";
    if (p.k && k == null) return null;
    return { v: 1, g, c: table.raw, k: k || "", table };
  }
  function encodePayload(p) { return b64uEncode(JSON.stringify({ v: 1, g: p.g, c: p.c, ...(p.k ? { k: p.k } : {}) })); }

  function formatLink(base, payload) {
    const p = parsePayload(payload) || payload;
    if (!p || !p.g) return "";
    const token = encodePayload(p);
    const b = String(base || JOIN_HOME).trim() || JOIN_HOME;
    try {
      const u = new URL(b);
      const path = (u.pathname || "/").replace(/\/+$/, "");
      // Only a relay you can reach on a home network serves the /i landing page. Public hosts use the web app link.
      if (/\/i$/.test(path) || isLanHttp(u.toString())) {
        u.pathname = (path.replace(/\/i$/, "") || "") + "/i";
        u.search = ""; u.searchParams.set("j", token); u.hash = "";
        return u.toString();
      }
      u.hash = "join=" + token;
      u.search = "";
      return u.toString();
    } catch {
      return JOIN_HOME + "#join=" + token;
    }
  }

  function parseJoinInput(input) {
    const s = String(input || "").trim();
    if (!s) return null;
    // Full URL, maybe with #join= or ?j=
    try {
      const u = new URL(s);
      const q = u.searchParams.get("j") || u.searchParams.get("join");
      if (q) return parsePayload(q);
      const h = u.hash.replace(/^#/, "");
      const m = /^(?:join=|join\/)([A-Za-z0-9_-]+)/.exec(h);
      if (m) return parsePayload(m[1]);
    } catch {}
    const hm = /^(?:#)?(?:join=|join\/)([A-Za-z0-9_-]+)$/.exec(s);
    if (hm) return parsePayload(hm[1]);
    return parsePayload(s);
  }

  function relayForPayload(p) {
    if (!p || !p.table) return "";
    const fromCode = p.table.relay || "";
    if (p.k) return withAccessCode(fromCode || "", p.k);
    return fromCode;
  }

  const GAME_NAMES = {
    "kin-holdem": "Kin Hold'em",
    "kin-casino": "Kin Casino",
    "kin-manatee": "Cards Against Kin-manatee",
    "kin-roomsplus": "kin-roomsPlus",
  };

  return {
    JOIN_HOME, WRONG_CODE, NEEDS_CODE, GAME_NAMES,
    b64uEncode, b64uDecode,
    cleanRelayCode, generateRelayCode,
    accessCode, withAccessCode, sameRelay, mergeAccessCode, originPath,
    healthUrl, probeUrl, isLanHttp, isLocalHost, relayProblem, probeRelay,
    parseKindroidAddr, parseTableCode,
    buildPayload, parsePayload, encodePayload, formatLink, parseJoinInput, relayForPayload,
  };
});
