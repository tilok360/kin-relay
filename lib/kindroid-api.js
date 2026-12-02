// Kin Relay — Kindroid API adapter.
// Every public Kindroid REST call should go through this module so a later
// permissioned API v2 can be switched on from Settings without hunting call sites.
//
// Research on this box (2026-11-14 Discord #api-discussions dig, plus
// kindroid.ai/v2/docs/api-documentation/ as of Kin Studio's 1.16 notes,
// "Updated Oct 6 2026"):
//   - Nov 3 2026 Kin Talk: staff said there was no v2 of the API planned.
//   - Nov 10 2026 Kin Talk: staff said they may deprecate the current public API
//     in favour of a more robust, permissioned v2. No timeline, no sunset date,
//     no confirmation that v1 keys keep working, no public v2 docs or endpoints.
//     "This may change."
//   - A browser-dev-tools observation of https://api.kindroid.ai/v2/rooms/access
//     is the Kindroid web app's own path (the web UI lives at kindroid.ai/v2/),
//     not a published developer API. Do not call it from this adapter.
// Until Kindroid publishes official v2 developer endpoints, v2 paths stay TODO
// and the v2 setting refuses to guess. Default remains v1.
// SECURITY: the API address is pinned to https://api.kindroid.ai/v1. Your key is sent as a Bearer token to this
// address, so nothing in the environment may redirect it. KGR_API_BASE (and the apiBase option) is honoured ONLY in
// explicit test mode: NODE_ENV=test, never in the packaged app (KGR_PACKAGED=1, set by the desktop app when
// app.isPackaged), and only for https:// or a loopback http:// mock. Anything else is ignored.
// KGR_API_VERSION overrides the saved setting only in test mode, too.
// The key is never logged or put in an error message.
"use strict";

const V1_BASE = "https://api.kindroid.ai/v1";
// TODO: set when Kindroid publishes the permissioned public API v2.
// Do not invent a base URL or path list.
const V2_BASE = null;

const V1_PATHS = {
  sendMessage: "/send-message",
  getChatMessages: "/get-chat-messages",
  discordBot: "/discord-bot",
  updateInfo: "/update-info",
  chatBreak: "/chat-break",
  rewindMessages: "/rewind-messages",
};
// TODO: fill in when official v2 developer endpoints are published.
const V2_PATHS = {};

const V2_UNREADY =
  "Kindroid has not published the permissioned API v2 yet, so there are no official v2 addresses to call. " +
  "Kin Relay is ready to switch once those docs are out. Use v1 in Settings for now.";
const CHANGE_410 =
  "Kindroid's current API (v1) looks like it has been turned off (the server answered 410 Gone). " +
  "This is not a problem with your Kin ID or your key. The public API may have been replaced. " +
  "Stay on v1 until Kindroid publishes v2, and look for a Kin Relay update.";
const CHANGE_404 =
  "Kindroid's API looks different than this app expects (the v1 address returned 404, and the reply was not the usual 'Kin not found' message). " +
  "The public API may have changed. This is not the everyday missing-Kin error. " +
  "Stay on v1 until Kindroid publishes v2, and look for a Kin Relay update.";
const CHANGE_SHAPE =
  "Kindroid answered, but the reply was not in the form this app expects (for example a web page instead of a chat reply). " +
  "The public API may have changed. Your key is never shown. Try again in a moment, or look for a Kin Relay update.";

let currentVersion = "v1";

function normalizeVersion(v) {
  v = String(v == null ? "" : v).trim().toLowerCase();
  if (v === "v2" || v === "2") return "v2";
  return "v1";
}

const env = () => (typeof process !== "undefined" && process.env) || {};
// True only when a developer or test explicitly asked for it, and never in the packaged desktop app.
function testMode() { const e = env(); return e.NODE_ENV === "test" && e.KGR_PACKAGED !== "1"; }
function isLoopbackHost(h) { h = String(h || "").toLowerCase().replace(/^\[|\]$/g, ""); return h === "localhost" || h === "::1" || /^127\.\d+\.\d+\.\d+$/.test(h); }
// An override is usable only in test mode, and only if it is https or a loopback http mock.
function safeOverride(raw) {
  if (!testMode() || !raw) return "";
  try {
    const u = new URL(String(raw));
    if (u.protocol === "https:" || (u.protocol === "http:" && isLoopbackHost(u.hostname))) return String(raw).replace(/\/$/, "");
  } catch {}
  return "";
}

function envVersion() {
  if (testMode() && process.env.KGR_API_VERSION) return normalizeVersion(process.env.KGR_API_VERSION);
  return null;
}

function setVersion(v) {
  currentVersion = normalizeVersion(v);
  return currentVersion;
}

function getVersion() {
  return envVersion() || currentVersion;
}

function v2Ready() {
  return !!(V2_BASE && Object.keys(V2_PATHS).length);
}

function v2UnavailableMessage() {
  return V2_UNREADY;
}

function v1Base() {
  return safeOverride(env().KGR_API_BASE) || V1_BASE;
}

function base(opts) {
  if (opts && opts.apiBase && safeOverride(opts.apiBase)) return safeOverride(opts.apiBase);
  const ver = normalizeVersion((opts && opts.version) || getVersion());
  if (ver === "v2") return V2_BASE ? String(V2_BASE).replace(/\/$/, "") : null;
  return v1Base();
}

function pathFor(op, ver) {
  ver = normalizeVersion(ver || getVersion());
  if (ver === "v2") return (V2_PATHS && V2_PATHS[op]) || null;
  return (V1_PATHS && V1_PATHS[op]) || null;
}

function url(path, opts) {
  opts = opts || {};
  const ver = normalizeVersion(opts.version || getVersion());
  if (ver === "v2" && !v2Ready()) {
    const err = new Error(V2_UNREADY);
    err.kind = "api_unready";
    throw err;
  }
  let p = String(path == null ? "" : path);
  if (!p) throw new Error("Kindroid API path is missing.");
  if (!/^\//.test(p) && V1_PATHS[p]) p = pathFor(p, ver);
  const root = base(opts);
  if (!root) {
    const err = new Error(V2_UNREADY);
    err.kind = "api_unready";
    throw err;
  }
  if (/^https?:/i.test(p)) return p;
  return root + (p.charAt(0) === "/" ? p : "/" + p);
}

function looksLikeHtml(body) {
  const t = String(body == null ? "" : body).replace(/^\uFEFF/, "").trim();
  return /^\s*<(!DOCTYPE|html|head|body|title|meta|div)\b/i.test(t);
}

function looksLikeJson(body) {
  const t = String(body == null ? "" : body).trim();
  if (!t) return false;
  if ((t.charAt(0) === "{" && t.slice(-1) === "}") || (t.charAt(0) === "[" && t.slice(-1) === "]")) {
    try { JSON.parse(t); return true; } catch { return false; }
  }
  return false;
}

function looksLikeMissingRoute(body) {
  const t = String(body == null ? "" : body);
  return /cannot\s+get|cannot\s+post|unknown endpoint|no route|not implemented|method not allowed|nginx|cloudflare|error 404|404 (not found|page)|page not found/i.test(t) &&
    !/ai[_\s-]?id|kin[_\s-]?id|could not find that kin|does not (exist|recognize)|unknown ai|ai not found/i.test(t);
}

function inspectResponse(status, body, opts) {
  opts = opts || {};
  const text = String(body == null ? "" : body);
  const st = Number(status) || 0;
  if (st === 410) return { changed: true, kind: "api_changed", status: 410, message: CHANGE_410 };
  const html = looksLikeHtml(text);
  const missing = looksLikeMissingRoute(text);
  if (st === 404 && (html || missing)) return { changed: true, kind: "api_changed", status: 404, message: CHANGE_404 };
  if (html && st >= 200 && st < 300 && opts.allowHtml !== true) {
    return { changed: true, kind: "api_changed", status: st, message: CHANGE_SHAPE };
  }
  if (opts.expectJson && text && !looksLikeJson(text) && (html || missing || text.length > 80)) {
    return { changed: true, kind: "api_changed", status: st || 200, message: CHANGE_SHAPE };
  }
  return { changed: false, kind: "", status: st, message: "" };
}

function healthFromProbe(probe) {
  probe = probe || {};
  if (normalizeVersion(probe.version || getVersion()) === "v2" && !v2Ready()) {
    return { ok: false, changed: false, state: "v2_unready", version: "v2", message: V2_UNREADY };
  }
  const st = Number(probe.status) || 0;
  const changed = inspectResponse(st, probe.body, { expectJson: false });
  if (changed.changed) {
    return { ok: false, changed: true, state: "api_changed", version: getVersion(), message: changed.message, status: st };
  }
  if (!st && probe.offline) {
    return {
      ok: false, changed: false, state: "offline", version: getVersion(),
      message: "Could not reach Kindroid, so the API itself could not be checked. Check that this PC is online and try again.",
    };
  }
  if (st === 401 || st === 403 || st === 400 || st === 404 || st === 429 || (st >= 200 && st < 300) || st === 409) {
    return {
      ok: true, changed: false, state: "ok", version: getVersion(),
      message: "Kindroid's v1 API answered in the form this app expects. You can keep using v1.",
    };
  }
  if (st >= 500) {
    return {
      ok: false, changed: false, state: "server", version: getVersion(),
      message: "Kindroid had a server problem (" + st + "), so this was not a clear API-change signal. Try the check again in a minute.",
    };
  }
  return {
    ok: false, changed: false, state: "error", version: getVersion(),
    message: "Kindroid answered " + (st || "with no status") + ". That is not a clear API-change signal. Try again in a moment.",
  };
}

function syncFromSettings(s) {
  if (s && s.apiVersion) setVersion(s.apiVersion);
  return getVersion();
}

module.exports = {
  V1_BASE, V2_BASE, V1_PATHS, V2_PATHS,
  normalizeVersion, setVersion, getVersion, v2Ready, v2UnavailableMessage,
  base, pathFor, url, V1_BASE, testMode, inspectResponse, healthFromProbe, syncFromSettings,
  looksLikeHtml,
};
