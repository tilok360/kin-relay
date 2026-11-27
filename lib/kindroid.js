// Talking to a Kin through Kindroid's public API (https://api.kindroid.ai/v1), with the person's own kn_ key.
// Two ways, picked per Kin in Settings:
//   "chat"  (default) POST /send-message {ai_id, message}: the question and the Kin's answer appear in your normal
//           chat with that Kin, and the Kin remembers the game.
//   "quiet" (needs the Kin's share code) POST /discord-bot: the endpoint Kindroid's Discord bot uses. The game's
//           question does not land in your one-to-one chat. Needs an active subscription.
// Every request shares one limiter: Kindroid allows 10 requests per 30 seconds per account.
// The key is never logged, returned or put in an error message.
"use strict";
const Api = require("./kindroid-api");
const TIMEOUT_MS = 75000;
const KEY_RE = /kn_[A-Za-z0-9_-]{4,}/g;
const redact = (s) => String(s == null ? "" : s).replace(KEY_RE, "kn_[hidden]").replace(/Bearer\s+\S+/gi, "Bearer [hidden]").replace(/([?&]k=)[^&\s]+/gi, "$1[hidden]");

class RateGate {
  constructor(max = 9, windowMs = 30000) { this.max = max; this.windowMs = windowMs; this.sent = []; this.blockedUntil = 0; }
  waitMs() {
    const now = Date.now();
    this.sent = this.sent.filter((t) => now - t < this.windowMs);
    const slot = this.sent.length < this.max ? 0 : this.windowMs - (now - this.sent[0]) + 50;
    return Math.max(0, this.blockedUntil - now, slot);
  }
  async acquire() { for (;;) { const ms = this.waitMs(); if (ms <= 0) { this.sent.push(Date.now()); return; } await new Promise((r) => setTimeout(r, Math.min(ms, 1000))); } }
  penalize(ms = 30000) { this.blockedUntil = Math.max(this.blockedUntil, Date.now() + ms); }
}
const gate = new RateGate();

class KinError extends Error { constructor(kind, msg, status) { super(redact(msg)); this.kind = kind; this.status = status || 0; } }

function explain(status, body) {
  const b = redact(String(body || "").slice(0, 200));
  const health = Api.inspectResponse(status, body, {});
  if (health.changed) return new KinError("api_changed", health.message, status);
  if (status === 401) return new KinError("auth", "Kindroid did not accept the API key. Paste it again in Kin Relay Settings.", 401);
  if (status === 403) return new KinError("forbidden", "Kindroid refused (403). The API needs an active subscription or trial. " + b, 403);
  if (status === 404) return new KinError("not_found", "Kindroid could not find that Kin. Check its AI ID (or share code) in Settings.", 404);
  if (status === 410) return new KinError("api_changed", Api.inspectResponse(410, body).message, 410);
  if (status === 429) return new KinError("rate_limit", "Kindroid is rate limiting (10 requests every 30 seconds). Waiting a moment.", 429);
  return new KinError("error", `Kindroid answered ${status}. ${b}`, status);
}

async function post(path, apiKey, body, extraHeaders) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(Api.url(path), {
      method: "POST", signal: ctrl.signal,
      headers: Object.assign({ Authorization: "Bearer " + apiKey, "Content-Type": "application/json", Accept: "text/plain, application/json" }, extraHeaders || {}),
      body: JSON.stringify(body),
    });
    const text = await r.text();
    return { status: r.status, text };
  } catch (e) {
    if (e && (e.kind === "api_unready" || e.kind === "api_changed")) throw e instanceof KinError ? e : new KinError(e.kind, e.message, e.status || 0);
    if (e && e.name === "AbortError") throw new KinError("timeout", "Kindroid took longer than 75 seconds.");
    throw new KinError("offline", "Could not reach Kindroid: " + (e && e.message));
  } finally { clearTimeout(t); }
}

// Ask one Kin one question. kin = {ai_id, share_code, name}; style "chat" or "quiet".
async function ask({ apiKey, kin, question, style, playerName, memory }) {
  if (!apiKey || !/^kn_[A-Za-z0-9_-]{8,}$/.test(apiKey)) throw new KinError("auth", "Add your Kindroid API key in Kin Relay Settings first.");
  if (!kin || !kin.ai_id) throw new KinError("no_kin", "Add a Kin (its AI ID) in Kin Relay Settings first.");
  const quiet = style === "quiet" && /^[A-Za-z0-9]{4,12}$/.test(kin.share_code || "");
  const mem = memory ? "[What this app has told you to remember: " + String(memory).slice(0, 900) + "]\n" : "";
  const message = "[Kin Relay: a game you are playing with me asks. Answer just as it asks.]\n" + mem + String(question || "").slice(0, 7900 - mem.length);
  for (let attempt = 0; attempt < 2; attempt++) {
    await gate.acquire();
    let r;
    if (quiet) {
      const who = String(playerName || "Player").slice(0, 40);
      const requester = Buffer.from(encodeURIComponent("kin-relay:" + who)).toString("base64").replace(/[^a-zA-Z0-9]/g, "").slice(0, 32);
      r = await post("/discord-bot", apiKey, { share_code: kin.share_code, enable_filter: false, conversation: [{ username: who, text: message, timestamp: new Date().toISOString() }] }, { "X-Kindroid-Requester": requester });
    } else {
      r = await post("/send-message", apiKey, { ai_id: kin.ai_id, message, stream: false });
    }
    if (r.status === 429 && attempt === 0) { gate.penalize(); continue; }
    if (r.status < 200 || r.status >= 300) { if (r.status === 429) gate.penalize(); throw explain(r.status, r.text); }
    const shape = Api.inspectResponse(r.status, r.text, { expectJson: quiet, allowHtml: false });
    if (shape.changed) throw new KinError("api_changed", shape.message, r.status);
    let text = r.text;
    if (quiet) { try { const j = JSON.parse(text); text = j.reply || ""; } catch {} }
    text = String(text || "");
    if (text.includes("<<HTTP_ERROR>>")) throw new KinError("error", "Kindroid stopped partway: " + text.split("<<HTTP_ERROR>>")[1].slice(0, 160));
    if (/^\s*< >/.test(text)) throw new KinError("generation", "The Kin could not answer just now (Kindroid said the reply failed).");
    return text.trim();
  }
  throw new KinError("rate_limit", "Kindroid is still rate limiting. Try again in 30 seconds.");
}

// The recent chat with a Kin (official: GET /get-chat-messages, oldest first). Used by `kin chat`.
async function history({ apiKey, kin, limit }) {
  if (!apiKey || !/^kn_[A-Za-z0-9_-]{8,}$/.test(apiKey)) throw new KinError("auth", "Add your Kindroid API key in Kin Relay Settings first.");
  if (!kin || !kin.ai_id) throw new KinError("no_kin", "Add a Kin (its AI ID) in Kin Relay Settings first.");
  await gate.acquire();
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 30000);
  try {
    const r = await fetch(Api.url("/get-chat-messages?ai_id=" + encodeURIComponent(kin.ai_id) + "&limit=" + Math.max(1, Math.min(100, limit || 50))), { headers: { Authorization: "Bearer " + apiKey }, signal: ctrl.signal });
    const text = await r.text();
    if (r.status < 200 || r.status >= 300) throw explain(r.status, text);
    const shape = Api.inspectResponse(r.status, text, { expectJson: true });
    if (shape.changed) throw new KinError("api_changed", shape.message, r.status);
    let j = {}; try { j = JSON.parse(text); } catch {}
    return (Array.isArray(j.messages) ? j.messages : []).map((m) => ({ from: m.sender_type || m.sender || "", name: m.display_name || "", text: String(m.message || ""), at: m.timestamp || 0 }));
  } catch (e) {
    if (e instanceof KinError) throw e;
    if (e && (e.kind === "api_unready" || e.kind === "api_changed")) throw new KinError(e.kind, e.message, e.status || 0);
    throw new KinError("offline", "Could not reach Kindroid: " + (e && e.message));
  } finally { clearTimeout(t); }
}

// Check a key without sending anything to a real Kin: a made-up AI ID answers 404 (or 400) when the key works and 401
// when it does not. This is the same trick Kin Studio uses.
async function checkKey(apiKey) {
  if (!/^kn_[A-Za-z0-9_-]{8,}$/.test(String(apiKey || ""))) return { ok: false, refused: true, message: "That doesn't look like a Kindroid API key. It starts with kn_." };
  await gate.acquire();
  try {
    const r = await post("/send-message", apiKey, { ai_id: "kin-relay-key-check-" + Date.now().toString(36), message: "", stream: false });
    const health = Api.healthFromProbe({ status: r.status, body: r.text });
    if (health.changed) return { ok: false, changed: true, state: "api_changed", message: health.message };
    if (r.status === 401) return { ok: false, refused: true, message: "Kindroid did not accept that key. Check that you copied all of it." };
    if (r.status === 403) return { ok: false, message: "The key works, but Kindroid says the account can't use the API right now (403: subscription or trial needed)." };
    if (r.status === 429) { gate.penalize(); return { ok: true, message: "Kindroid is rate limiting right now; the key looks fine. Try a game in 30 seconds." }; }
    if (r.status >= 500) return { ok: false, message: `Kindroid's server had a problem (${r.status}), so the key couldn't be checked. Try again in a minute.` };
    return { ok: true, message: "Your key works. Kindroid accepted it.", health };
  } catch (e) {
    if (e && e.kind === "api_unready") return { ok: false, state: "v2_unready", message: e.message };
    if (e && e.kind === "api_changed") return { ok: false, changed: true, state: "api_changed", message: e.message };
    return { ok: false, message: "Couldn't reach Kindroid to check the key. Is this PC online? (" + redact(String(e.message || e)).slice(0, 120) + ")" };
  }
}

async function checkHealth(apiKey) {
  if (Api.getVersion() === "v2" && !Api.v2Ready()) return Api.healthFromProbe({ version: "v2" });
  if (!apiKey) return { ok: true, changed: false, state: "unchecked", version: Api.getVersion(), message: "Paste a kn_ key in Settings to check that Kindroid's API still looks like v1." };
  const c = await checkKey(apiKey);
  if (c.changed || c.state === "api_changed" || c.state === "v2_unready") {
    return { ok: false, changed: !!c.changed, state: c.state || "api_changed", version: Api.getVersion(), message: c.message };
  }
  if (c.health) return c.health;
  if (c.ok) return { ok: true, changed: false, state: "ok", version: Api.getVersion(), message: "Kindroid's v1 API answered in the form this app expects. You can keep using v1." };
  return { ok: false, changed: false, state: "error", version: Api.getVersion(), message: c.message };
}

module.exports = { ask, history, checkKey, checkHealth, redact, RateGate, KinError, Api };
