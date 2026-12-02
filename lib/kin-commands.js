// The `kin` command, as Kindroid Apps gives it to a run, re-made for a run on this PC. Used by kin-shim.js, inside the
// game's own process.
//   kin files get|put|ls|rm <path>     the game's own folder under the Kin Relay data folder
//   kin kins [--json]                  the Kins you added in Kin Relay Settings (short stand-in ids, never AI IDs)
//   kin ask "<question>" [--kin id]    asks your Kin through Kin Relay, which uses your own Kindroid API key
//   kin tell "<fact>" [--key k]        kept in the game's tells.json on this PC (not sent to Kindroid)
//   kin address <id>                   this copy's table address on your Kin Relay
//   kin end [--failed] [--next <time>] "<summary>"     how the run went, and when to wake it again
//   kin return '<text>'                accepted and ignored
//   kin chat [--days N] [--kin id]     the recent chat with that Kin, read through Kindroid's API (JSON)
//   kin fetch <url> [-X M] [-H h] [-d x]   one web request from this PC; {{secret:name}} is filled from Settings > App sign-ins
//   kin secret <name>                  the sign-in you saved in Kin Relay for that name
// Voice, pictures, video, avatars and raw connections are Kindroid's own services: Kindroid's public API has no endpoint
// for them, so those commands say so plainly (exit 3) and the app shows that message.
"use strict";
const fs = require("fs");
const path = require("path");

const ENV = () => ({
  files: process.env.KGR_FILES, shared: process.env.KGR_SHARED || "", result: process.env.KGR_RESULT, port: process.env.KGR_PORT, token: process.env.KGR_RUN_TOKEN,
  kins: (() => { try { return JSON.parse(process.env.KGR_KINS || "[]"); } catch { return []; } })(),
  addrs: (() => { try { return JSON.parse(process.env.KGR_ADDRS || "{}"); } catch { return {}; } })(),
  current: process.env.KGR_CURRENT_KIN || "",
  secrets: (() => { try { return JSON.parse(process.env.KGR_SECRETS || "{}"); } catch { return {}; } })(),
});
const R = (code, out, err) => ({ code, out: out == null ? "" : String(out), err: err == null ? "" : String(err) });

function flag(args, name) { const i = args.indexOf(name); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v == null ? "" : v; }
function bool(args, name) { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; }

// A path starting shared/ is the person's shared folder (all their own programs read and write it; shared/look/ is read-only).
// On the PC that is a folder of its own next to the apps; in the phone/web version it is kept in the app's files under shared/.
function filePath(env, p) {
  const rel = String(p || "").replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
  if (rel.split("/").some((x) => x === "..")) return null;
  const shared = env.shared && (rel === "shared" || rel.startsWith("shared/"));
  const baseDir = shared ? path.join(env.shared) : env.files;
  const full = path.resolve(baseDir, shared ? rel.slice(7) || "." : rel || ".");
  const base = path.resolve(baseDir);
  return full === base || full.startsWith(base + path.sep) ? full : null;
}
const isLook = (p) => /^shared\/look(\/|$)/.test(String(p || "").replace(/\\/g, "/").replace(/^\/+/, ""));
function listFiles(dir, rel, out) {
  let items = []; try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const it of items) { const r = rel ? rel + "/" + it.name : it.name; if (it.isDirectory()) listFiles(path.join(dir, it.name), r, out); else if (!it.name.endsWith(".tmp")) out.push(r); }
  return out;
}

// Everything that can be answered without the network, synchronously. Returns null for commands that need run().
function local(argv, input) {
  const mocked = mock(argv, input);
  if (mocked) return mocked;
  const env = ENV(), args = argv.slice(), cmd = args.shift();
  if (cmd === "files") {
    const sub = args.shift(), p = args.find((a) => a !== "-");
    if (sub === "get") {
      // Kindroid's own `kin` prints "kin: <HTTP status> <message>" on stderr and exits 1. Apps rely on that text: Kin Garden,
      // for one, treats stderr starting "kin: 404 " as "this file doesn't exist yet" (a first run) and starts from an empty
      // state; anything else is a failure ("Could not access the garden").
      const f = filePath(env, p); if (!f) return R(1, "", "kin: 400 bad path");
      try { return R(0, fs.readFileSync(f)); } catch { return R(1, "", "kin: 404 no such file: " + p); }
    }
    if (sub === "put") {
      const f = filePath(env, p); if (!f || f === path.resolve(env.files)) return R(1, "", "kin: 400 bad path");
      if (isLook(p)) return R(1, "", "kin: 403 shared/look/ is read-only");
      fs.mkdirSync(path.dirname(f), { recursive: true });
      const tmp = f + "." + process.pid + "." + Date.now() + ".tmp";
      fs.writeFileSync(tmp, input == null ? "" : input); fs.renameSync(tmp, f);
      return R(0, "");
    }
    if (sub === "ls") {
      const rel = String(p || "").replace(/^\/+|\/+$/g, ""), f = filePath(env, rel); if (!f) return R(1, "", "kin: 400 bad path");
      return R(0, listFiles(f, rel, []).sort().join("\n"));
    }
    if (sub === "rm") {
      const f = filePath(env, p); if (!f || f === path.resolve(env.files)) return R(1, "", "kin: 400 bad path");
      if (isLook(p)) return R(1, "", "kin: 403 shared/look/ is read-only");
      try { fs.rmSync(f, { recursive: true, force: true }); } catch {}
      return R(0, "");
    }
    return R(2, "", "kin files: get, put, ls or rm");
  }
  if (cmd === "kins") {
    const json = bool(args, "--json");
    // --json also lists each Kin's group chats the app is in (id, name); Kin Relay has no group chats, so it is always empty.
    return R(0, json ? JSON.stringify(env.kins.map((k) => Object.assign({ groups: [] }, k))) : env.kins.map((k) => k.id + "\t" + k.name).join("\n"));
  }
  if (cmd === "address") {
    const id = args[0] || "";
    return env.addrs[id] ? R(0, env.addrs[id]) : R(1, "", "No Kin Relay is set yet. Open Kin Relay > Settings > Relay address to play with other people.");
  }
  if (cmd === "end") {
    const failed = bool(args, "--failed"), next = flag(args, "--next");
    const summary = args.join(" ").slice(0, 4000);
    try { fs.writeFileSync(env.result, JSON.stringify({ ok: !failed, summary, next: next || null })); } catch {}
    return R(0, "");
  }
  if (cmd === "tell") {
    // What an app tells a Kin is kept here and put in front of that Kin's next questions from this app (see server.js memoryFor).
    // Kindroid's rules: a fact is up to 1,000 characters; --key is up to 40 letters, digits, . - _ and a new tell under the same
    // key replaces the old one; a fact lasts 24 hours unless --ttl (hours, up to 168) says otherwise; --ttl 0 with --key takes it back.
    const key = flag(args, "--key"), ttl = flag(args, "--ttl"), kin = flag(args, "--kin"), reach = flag(args, "--reach-out"); flag(args, "--group");
    if (key !== null && !/^[A-Za-z0-9._-]{1,40}$/.test(key)) return R(1, "", "kin: 400 --key is up to 40 letters, digits, . - or _");
    if (ttl !== null && !(/^\d+(\.\d+)?$/.test(ttl) && Number(ttl) <= 168)) return R(1, "", "kin: 400 --ttl is a number of hours, 0 to 168");
    if (reach !== null && !["soon", "today", "now"].includes(reach)) return R(1, "", "kin: 400 --reach-out is soon, today or now");
    const f = path.join(env.files, "..", "tells.json");
    let list = []; try { list = JSON.parse(fs.readFileSync(f, "utf8")); } catch {}
    list = (Array.isArray(list) ? list : []).filter((t) => !(key && t.key === key && t.kin === (kin || ""))); // a keyed fact replaces the older one
    const text = args.join(" ").trim();
    // (--reach-out can't make a Kin message you from here: Kindroid's public API has no way to start a chat, so it stays a fact the Kin knows, as Kindroid does past its own limits.)
    if (!(key && ttl !== null && Number(ttl) === 0)) {
      if (!text) return R(1, "", "kin: 400 tell what?");
      list.push({ at: new Date().toISOString(), kin: kin || "", key: key || "", ttl: ttl !== null && Number(ttl) > 0 ? Number(ttl) : 24, text: text.slice(0, 1000) });
    }
    try { fs.writeFileSync(f, JSON.stringify(list.slice(-100), null, 1)); } catch {}
    return R(0, "");
  }
  if (cmd === "return" || cmd === "progress") return R(0, "");
  if (cmd === "check") return R(0, "");
  if (cmd === "ask" || cmd === "chat" || cmd === "fetch") return null;
  if (cmd === "secret") {
    const name = args[0] || "", sec = env.secrets[name];
    return sec && sec.value ? R(0, sec.value) : R(1, "", `No sign-in saved for "${name}". Add it in Kin Relay Settings > App sign-ins.`);
  }
  const NO = {
    say: "Your Kin's own voice can't be made in Kin Relay: Kindroid's public API has no voice endpoint (it only works inside Kindroid Apps).",
    picture: "Pictures of your Kin can't be made in Kin Relay: Kindroid's public API has no selfie endpoint (it only works inside Kindroid Apps).",
    video: "Video selfies can't be made in Kin Relay: Kindroid's public API has no video endpoint (it only works inside Kindroid Apps).",
    avatar: "A Kin's avatar can't be fetched in Kin Relay (set a picture on the Characters tab instead).",
    media: "Voice, picture and video jobs aren't available in Kin Relay: Kindroid's public API can't make them.",
    tcp: "Raw connections (kin tcp) aren't available in Kin Relay.",
    shortcut: "iPhone shortcuts (kin shortcut) need a paired Mac in Kindroid Apps and aren't available in Kin Relay.",
    device: "Your computer's folders (kin device) aren't available in Kin Relay.",
  };
  if (NO[cmd]) return R(3, "", NO[cmd]);
  return R(2, "", `"kin ${cmd || ""}" isn't something Kin Relay knows.`);
}

// The full command, including `kin ask`, which goes to the Kin Relay server on this PC (it holds your API key).
const internal = async (env, route, body) => {
  const r = await fetch(`http://127.0.0.1:${env.port}/internal/${route}`, { method: "POST", headers: { "content-type": "application/json", "x-run-token": env.token }, body: JSON.stringify(body) });
  return r.json();
};
// Takes "--name value ..." pairs out of args; --attach takes every file name after it.
function takeAttach(args) {
  let n = 0;
  for (let i = args.indexOf("--attach"); i >= 0; i = args.indexOf("--attach")) { let j = i + 1; while (j < args.length && !args[j].startsWith("--")) j++; n += j - i - 1; args.splice(i, j - i); }
  return n;
}
function fillSecrets(env, text, host) {
  return String(text).replace(/\{\{secret:([A-Za-z0-9_.-]+)\}\}/g, (all, name) => { const s = env.secrets[name]; return s && s.value && hostMatches(s.host, host) ? s.value : all; });
}
const hostMatches = (granted, host) => String(granted || "").replace(/:\d+$/, "").toLowerCase() === String(host || "").toLowerCase();
async function run(argv, input) {
  const done = local(argv, input);
  if (done) return done;
  const env = ENV(), cmd = argv[0], args = argv.slice(1);
  try {
    if (cmd === "ask") {
      const kin = flag(args, "--kin"); flag(args, "--group");
      const attached = takeAttach(args);
      let question = args.join(" ");
      if (question.length > 8000) return R(1, "", "kin: 400 the question is over 8,000 characters");
      if (attached) question += "\n(" + attached + " picture/file" + (attached === 1 ? " was" : "s were") + " attached in the app, but Kin Relay can't send pictures to your Kin. Answer from the text alone and say so if you need to see it.)";
      const j = await internal(env, "ask", { question, kin: kin || env.current || "", slug: process.env.KGR_SLUG || "" });
      return j.ok ? R(0, j.text) : R(1, "", j.error || "the Kin could not answer");
    }
    if (cmd === "chat") {
      const kin = flag(args, "--kin"), days = flag(args, "--days"); bool(args, "--groups");
      const j = await internal(env, "chat", { kin: kin || env.current || "", days: Number(days) || 1, slug: process.env.KGR_SLUG || "" });
      return j.ok ? R(0, JSON.stringify(j.messages)) : R(1, "", j.error || "the chat could not be read");
    }
    if (cmd === "fetch") { // kin fetch <url> [-X METHOD] [-H "Name: value"]... [-d <text> | -d @file]
      let method = "GET", url = "", data = null; const headers = {};
      for (let i = 0; i < args.length; i++) {
        if (args[i] === "-X") method = String(args[++i] || "GET").toUpperCase();
        else if (args[i] === "-H") { const h = String(args[++i] || ""), k = h.indexOf(":"); if (k > 0) headers[h.slice(0, k).trim()] = h.slice(k + 1).trim(); }
        else if (args[i] === "-d") { data = String(args[++i] || ""); if (data.startsWith("@")) { try { data = fs.readFileSync(filePath(env, data.slice(1)), "utf8"); } catch { return R(1, "", "no such file: " + data.slice(1)); } } if (method === "GET") method = "POST"; }
        else if (!url) url = args[i];
      }
      let u; try { u = new URL(fillSecrets(env, url, new URL(url).hostname)); } catch { return R(2, "", "kin fetch needs a web address"); }
      if (!/^https?:$/.test(u.protocol)) return R(2, "", "kin fetch needs an http or https address");
      for (const k of Object.keys(headers)) headers[k] = fillSecrets(env, headers[k], u.hostname);
      const r = await fetch(u, { method, headers, body: data == null ? undefined : fillSecrets(env, data, u.hostname) });
      const text = await r.text();
      return r.ok ? R(0, text) : R(1, text.slice(0, 2000), `kin: ${r.status} ${text.slice(0, 200)}`);
    }
  } catch (e) { return R(1, "", "Kin Relay is not answering: " + (e && e.message)); }
  return R(2, "", `"kin ${cmd}" isn't something Kin Relay knows.`);
}


// ---------- KIN_MOCK: try an entry without touching anything real ----------
// With KIN_MOCK=<file>, every `kin` call is written to that file (one JSON line) and answered as if it worked; files an entry
// puts are kept (the files commands still run), and KIN_MOCK_ASK stands in for the Kin. `kin end` still reports the run.
function mock(argv, input) {
  const file = process.env.KIN_MOCK;
  if (!file) return null;
  const cmd = argv[0];
  try { fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), argv, input: input == null ? undefined : String(input).slice(0, 2000) }) + "\n"); } catch {}
  if (cmd === "files" || cmd === "end" || cmd === "kins" || cmd === "address") return null; // these run for real (files are kept for the next try)
  if (cmd === "ask") return R(0, process.env.KIN_MOCK_ASK || "");
  if (cmd === "chat") return R(0, "[]");
  if (cmd === "secret") return R(0, "mock-secret");
  return R(0, "");
}

// ---------- the light model: an OpenAI-style request to $KIN_API/ai/chat/completions (grant ai:kin/flash or ai:kin/mid) ----------
// Inside Kindroid the platform answers it with its own model. Kin Relay has none, so it asks the Kin the run is attached to, as an
// ordinary Kin message through your own Kindroid key, and shapes the reply like a chat completion. Nothing is ever sent to
// api.kinusercontent.com.
const AI_API = "https://api.kinusercontent.com";
const aiText = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => (x && x.type === "text" ? String(x.text || "") : x && /image|file|audio/.test(String(x.type)) ? "[a picture or file was attached; Kin Relay can't pass it on]" : "")).filter(Boolean).join("\n") : "");
function aiError(status, message, type) { return new Response(JSON.stringify({ error: { message, type: type || "invalid_request_error" } }), { status, headers: { "content-type": "application/json" } }); }
// Returns a Response for a request meant for Kindroid's platform API, or null for any other address.
async function aiChat(url, init) {
  let u; try { u = new URL(String(url)); } catch { return null; }
  if (u.hostname.toLowerCase() !== "api.kinusercontent.com") return null;
  if (!/\/ai\/chat\/completions\/?$/.test(u.pathname)) return aiError(404, "Kin Relay only stands in for the light model (/ai/chat/completions) of Kindroid's platform API.");
  let b; try { b = JSON.parse(init && typeof init.body === "string" ? init.body : "{}"); } catch { return aiError(400, "The request body must be JSON."); }
  if (b.model !== "kin/flash" && b.model !== "kin/mid") return aiError(400, 'The model must be "kin/flash" or "kin/mid".');
  if (b.stream) return aiError(400, "Streaming isn't available in Kin Relay; send the request without stream.");
  const msgs = Array.isArray(b.messages) ? b.messages : [];
  if (!msgs.length) return aiError(400, "messages is empty.");
  const wantJson = !!(b.response_format && /json/.test(String(b.response_format.type || "")));
  let prompt = "You are being used as a plain text tool, not in a conversation. Do exactly what the messages below ask and reply with only the result: no greeting, no roleplay, no commentary." + (wantJson ? " Reply with valid JSON only, no code fence." : "") + "\n\n" + msgs.map((m) => `[${String((m && m.role) || "user")}] ${aiText(m && m.content)}`).join("\n\n");
  if (prompt.length > 8000) return aiError(400, "That is too long for Kin Relay's stand-in (over 8,000 characters).");
  const r = await run(["ask", prompt]);
  if (r.code !== 0) return aiError(502, r.err || "The Kin could not answer.", "api_error");
  let text = String(r.out).trim();
  if (wantJson) text = text.replace(/^```(?:json)?\s*|\s*```$/gi, "").trim();
  const body = { id: "chatcmpl-kinrelay", object: "chat.completion", created: Math.floor(Date.now() / 1000), model: b.model, choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }], usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 } };
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

// ---------- what started a run, as Kindroid words it ----------
// {"trigger":"schedule","cron":"..."} (cron: the schedule that came due, as kin.json writes it); {"trigger":"wake"} (a `kin end
// --next` came due); {"trigger":"inbound","id","file":"inbox/<name>.json"}; {"trigger":"action","action","input","kin"}.
// `inbox` is the list of files waiting in the program's inbox/ folder (oldest first).
function prepareTrigger(manifest, trig, inbox) {
  const t = Object.assign({}, trig);
  const triggers = (manifest && manifest.triggers) || [];
  if (t.trigger === "schedule" && t.wake) { delete t.wake; t.trigger = "wake"; }
  if (t.trigger === "schedule" && !t.cron) {
    const crons = triggers.filter((x) => x && x.on === "schedule" && x.cron).map((x) => String(x.cron));
    let cron = ""; try { const { cronMatches } = require("./cron"); cron = crons.find((c) => cronMatches(c, new Date())) || ""; } catch {}
    t.cron = cron || crons[0] || "";
    if (!t.cron) delete t.cron;
  }
  if (t.trigger === "inbound") {
    const ids = triggers.filter((x) => x && x.on === "inbound" && x.id).map((x) => String(x.id));
    if (!t.id && ids.length === 1) t.id = ids[0];
    if (!t.file) { const f = (inbox || []).filter((x) => /^inbox\/[^/]+$/.test(x) && !x.endsWith(".tmp")).sort()[0]; if (f) t.file = f; }
  }
  return t;
}

// ---------- an action's `input` must fit its small JSON Schema before the entry runs ----------
// (type, properties, required, additionalProperties, enum, minimum/maximum, minLength/maxLength, minItems/maxItems, items;
// Kindroid allows no pattern, format or $ref, so there is nothing else to check.) Returns "" or why it doesn't fit.
function validateInput(schema, value, where) {
  where = where || "input";
  if (!schema || typeof schema !== "object") return "";
  const t = schema.type, isInt = typeof value === "number" && Number.isInteger(value);
  const kind = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
  if (t) {
    const ok = [].concat(t).some((x) => x === kind || (x === "integer" && isInt) || (x === "number" && kind === "number"));
    if (!ok) return `${where} should be ${[].concat(t).join(" or ")}`;
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((x) => JSON.stringify(x) === JSON.stringify(value))) return `${where} should be one of ${schema.enum.map((x) => JSON.stringify(x)).join(", ")}`;
  if (kind === "string") {
    if (schema.maxLength != null && value.length > schema.maxLength) return `${where} is longer than ${schema.maxLength} characters`;
    if (schema.minLength != null && value.length < schema.minLength) return `${where} is shorter than ${schema.minLength} characters`;
  }
  if (kind === "number") {
    if (schema.maximum != null && value > schema.maximum) return `${where} is above ${schema.maximum}`;
    if (schema.minimum != null && value < schema.minimum) return `${where} is below ${schema.minimum}`;
  }
  if (kind === "array") {
    if (schema.maxItems != null && value.length > schema.maxItems) return `${where} has more than ${schema.maxItems} items`;
    if (schema.minItems != null && value.length < schema.minItems) return `${where} has fewer than ${schema.minItems} items`;
    if (schema.items) for (let i = 0; i < value.length; i++) { const e = validateInput(schema.items, value[i], `${where}[${i}]`); if (e) return e; }
  }
  if (kind === "object") {
    const props = schema.properties || {};
    for (const k of schema.required || []) if (value[k] === undefined) return `${where}.${k} is required`;
    for (const k of Object.keys(value)) {
      if (props[k]) { const e = validateInput(props[k], value[k], `${where}.${k}`); if (e) return e; }
      else if (schema.additionalProperties === false) return `${where}.${k} isn't allowed`;
    }
  }
  return "";
}
// Why an action can't be started with this input, or "": it must exist, the input must be JSON up to 16,000 characters and fit its schema.
function checkAction(manifest, name, input) {
  const a = ((manifest && manifest.actions) || []).find((x) => x && x.name === name);
  if (!a) return `This app has no action ${name}`;
  let size = 0; try { size = JSON.stringify(input == null ? {} : input).length; } catch { return "The input isn't JSON."; }
  if (size > 16000) return "The input is over 16,000 characters.";
  if (a.input) { const e = validateInput(Object.assign({ type: "object" }, a.input), input == null ? {} : input); if (e) return `That doesn't fit what ${name} takes: ${e}.`; }
  return "";
}

module.exports = { local, run, aiChat, prepareTrigger, validateInput, checkAction, AI_API };
