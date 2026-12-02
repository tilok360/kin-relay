// Where Kin Relay keeps your own things on this PC. Your key, your characters and your saves never live in the
// program's folder, so that folder can be zipped and shared with friends safely:
//   Windows: %APPDATA%\KinRelay\      Mac/Linux: ~/.kin-relay/      (KGR_DATA overrides, for tests)
//   settings.json   your characters (name, AI ID, notes), relay address, which Kins play which game
//   key.json        your Kindroid API key. In the Windows app it is encrypted with Windows (DPAPI, through Electron's
//                   safeStorage), so only your Windows account can read it.
//   secrets.json    sign-ins apps asked for (Twitch, Joystick, Lovense...), relay-code.json (the lock code of the relay you
//   relay-access.json (the access code of the relay address in settings), apps/<slug>/relay.json (a game's mailbox secrets):
//                   ALL sealed with the same OS encryption as the key. Nothing secret is ever left in settings.json.
//                   Without OS encryption (the zip, Linux without a keyring) secrets are kept in memory for the session
//                   only, and written to disk as plain files only if you explicitly opt in (Settings, or KGR_PLAINTEXT_SECRETS=1).
//   avatars/        your characters' pictures
//   games/          games you added (Windows app; the zip keeps them in its own games/ folder)
//   apps/<slug>/    each game's own files (what the game saves with files.write / kin files put)
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");

const ROOT = process.env.KGR_DATA || (process.platform === "win32" && process.env.APPDATA ? path.join(process.env.APPDATA, "KinRelay") : path.join(os.homedir(), ".kin-relay"));
fs.mkdirSync(ROOT, { recursive: true });

const file = (name) => path.join(ROOT, name);
function readJSON(p, d) { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } }
function writeJSON(p, obj, secret) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = p + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), secret ? { mode: 0o600 } : undefined);
  fs.renameSync(tmp, p);
}

// A Kin's id inside games is a short stand-in made from its AI ID, so the real AI ID never reaches a game,
// a save file or another player.
const kinAlias = (aiId) => "k" + crypto.createHash("sha256").update("kgr:" + aiId).digest("hex").slice(0, 15);

// ---------- AI IDs (same cleaning as Kin Studio) ----------
const INVISIBLE = /[\u0000-\u001F\u007F-\u009F\u00A0\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u2000-\u200F\u2028-\u202F\u205F-\u206F\u3000\u3164\uFE00-\uFE0F\uFEFF\uFFA0]/g;
function cleanAiId(raw) {
  let s = String(raw == null ? "" : raw).replace(INVISIBLE, "").trim();
  s = s.replace(/^["'`\u2018\u2019\u201C\u201D]+|["'`\u2018\u2019\u201C\u201D.,;]+$/g, "").trim();
  const url = s.match(/\/(?:chat\/group|group|chat|kin|ai)\/([A-Za-z0-9_-]{6,64})/i);
  if (url) return url[1];
  return s.replace(/^(?:kin\s*id|ai\s*id|ai_id|id)\s*[:=#-]?\s*/i, "").replace(/\s+/g, "");
}
function aiIdProblem(id) {
  id = String(id || "");
  if (!id) return "Add the Kin's AI ID. It's at the bottom of the Kin's settings in Kindroid.";
  if (/^kn_/i.test(id)) return "That is your API key, not an AI ID. Put the key in Settings. The AI ID is at the bottom of the Kin's settings.";
  if (/^[A-Za-z0-9]{5}$/.test(id)) return "That looks like a 5-letter share code. Kindroid's API needs the AI ID from the bottom of the Kin's settings.";
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) return "An AI ID is 6 to 64 letters, numbers, - or _. Copy it again from the bottom of the Kin's settings.";
  return "";
}

// ---------- settings and characters ----------
const CHARIO = require("../public/chario.js");
const A = require("./address");
const DEFAULTS = { name: "", kins: [], currentKin: "", games: {}, relay: "", ownRelay: false, ownRelayPort: 8787, askStyle: "chat", welcomeDone: false, apiVersion: "v1", plaintextSecrets: false, ownRelayLock: false };
const cleanKin = (k) => ({
  cid: /^[a-z0-9]{6,20}$/.test(k.cid || "") ? k.cid : "c" + crypto.randomBytes(5).toString("hex"),
  name: String(k.name || "My Kin").trim().slice(0, 40) || "My Kin",
  ai_id: cleanAiId(k.ai_id).slice(0, 64),
  share_code: String(k.share_code || "").trim().slice(0, 12),
  notes: String(k.notes || "").slice(0, 1000),
  details: CHARIO.cleanDetails(k.details), // profile text kept for reference (backstory, memories ...), never sent anywhere
  avatar: !!k.avatar,
});
// A short profile text for choosing who speaks next in group chats (stays inside the app run on this device).
const kinProfile = (k) => [k.notes || ""].concat(Object.values(k.details || {})).join(" ").replace(/\s+/g, " ").trim().slice(0, 1200);
function settings() {
  const raw = readJSON(file("settings.json"), {});
  const s = Object.assign({}, DEFAULTS, raw);
  let migrated = false;
  // v1.3.3 and earlier kept the relay lock code in settings.json (ownRelayCode) and inside the relay address (?k=).
  // Both now live sealed in their own files; this moves any that are still in settings.json.
  if (typeof raw.ownRelayCode === "string" && raw.ownRelayCode) {
    if (!readSecretFile(file("relay-code.json"), {}).code) writeSecretFile(file("relay-code.json"), { code: raw.ownRelayCode });
    delete s.ownRelayCode; migrated = true;
  }
  if (s.relay && A.accessCode(s.relay)) migrated = true; // saveSettings below splits the code out of the address
  else if (s.relay) { const c = readSecretFile(file("relay-access.json"), {}).code; if (typeof c === "string" && c) s.relay = A.withAccessCode(s.relay, c); }
  s.kins = (Array.isArray(s.kins) ? s.kins : []).filter((k) => k && k.ai_id).map((k) => { if (!k.cid) migrated = true; return Object.assign(cleanKin(k), { id: kinAlias(cleanAiId(k.ai_id)) }); });
  if (!s.games || typeof s.games !== "object") s.games = {};
  s.apiVersion = s.apiVersion === "v2" ? "v2" : "v1";
  if (migrated) saveSettings(s); // give older characters a lasting id (for their picture)
  return s;
}
const stored = (s) => { const out = Object.assign({}, s, { kins: s.kins.map((k) => { const c = cleanKin(k); return c; }) }); delete out.ownRelayCode; return out; };
// settings.json never holds a secret: a relay address's ?k= access code is moved into relay-access.json (sealed).
function saveSettings(s) {
  const out = stored(s);
  const code = out.relay ? A.accessCode(out.relay) : "";
  if (code) out.relay = A.withAccessCode(out.relay, "");
  const had = readSecretFile(file("relay-access.json"), {}).code || "";
  if (code !== had) writeSecretFile(file("relay-access.json"), code ? { code } : {});
  writeJSON(file("settings.json"), out);
}

// Which Kins a game gets, and which one is "your Kin" there. Every game gets all your characters unless you chose.
function gameKins(s, slug) {
  const g = (s.games && s.games[slug]) || {};
  const ids = new Set(s.kins.map((k) => k.id));
  let list = Array.isArray(g.kins) ? g.kins.filter((id) => ids.has(id)) : null;
  if (!list || !list.length) list = s.kins.map((k) => k.id);
  const current = list.includes(g.current) ? g.current : list.includes(s.currentKin) ? s.currentKin : list[0] || "";
  return { kins: list.map((id) => s.kins.find((k) => k.id === id)), current, chosen: !!(g.kins && g.kins.length) };
}

// ---------- avatars ----------
const avatarFile = (cid) => /^[a-z0-9]{6,20}$/.test(cid || "") ? path.join(ROOT, "avatars", cid + ".img") : null;

// ---------- secrets at rest ----------
// ONE rule for every secret (the Kindroid API key, app sign-ins, relay lock/access codes, a game's mailbox secrets):
//   1. OS encryption is available (Windows DPAPI / macOS Keychain / Linux keyring, via Electron safeStorage): the
//      value is sealed ({enc, data}) and only your OS account can open it.
//   2. It is not available: the value is kept in MEMORY for this session only. It is NOT written to disk unless you
//      explicitly opt in to plain files (Settings, or KGR_PLAINTEXT_SECRETS=1 for headless/test use).
// A file that was sealed by an OS account we cannot open is never overwritten (it is "locked"; new values stay in memory).
// Older plain files (v1.3.3 and earlier) are sealed automatically the moment OS encryption is available.
let vault = null; // { encrypt(string) -> Buffer, decrypt(Buffer) -> string, kind }
const mem = new Map(); // absolute file path -> value held only for this session
const KEYFILE = () => file("key.json");
const allowPlain = () => process.env.KGR_PLAINTEXT_SECRETS === "1" || readJSON(file("settings.json"), {}).plaintextSecrets === true;
const isSealed = (j) => !!j && typeof j === "object" && typeof j.enc === "string" && typeof j.data === "string";
const unlink = (p) => { try { fs.unlinkSync(p); } catch {} };
function secretMode() { return vault ? "encrypted" : allowPlain() ? "plaintext" : "memory"; }

// What is on disk at a secret file: { state: "none" | "plain" | "sealed" | "locked", value }
function diskSecret(p) {
  let j; try { j = JSON.parse(fs.readFileSync(p, "utf8")); } catch { return { state: "none" }; }
  if (isSealed(j)) {
    if (!vault) return { state: "locked" };
    try { return { state: "sealed", value: JSON.parse(vault.decrypt(Buffer.from(j.data, "base64"))) }; } catch { return { state: "locked" }; }
  }
  return j && typeof j === "object" ? { state: "plain", value: j } : { state: "none" };
}
const clone = (o) => JSON.parse(JSON.stringify(o));
function readSecretFile(p, d) {
  if (mem.has(p)) return clone(mem.get(p));
  const ds = diskSecret(p);
  return ds.value !== undefined ? ds.value : d;
}
// Returns where the value went: "encrypted" | "plaintext" | "memory".
function writeSecretFile(p, obj) {
  const empty = !obj || !Object.keys(obj).length;
  if (vault) {
    if (empty) unlink(p); else writeJSON(p, { enc: vault.kind || "os", data: vault.encrypt(JSON.stringify(obj)).toString("base64") }, true);
    mem.delete(p); return "encrypted";
  }
  const ds = diskSecret(p);
  if (ds.state === "locked") { mem.set(p, clone(obj || {})); return "memory"; }
  if (allowPlain()) { if (empty) unlink(p); else writeJSON(p, obj, true); mem.delete(p); return "plaintext"; }
  mem.set(p, clone(obj || {}));
  if (ds.state === "plain") unlink(p); // the old plain copy is superseded; never rewrite it
  return "memory";
}
function secretFileState(p) { if (mem.has(p)) return "memory"; return diskSecret(p).state; }
function secretPaths() {
  const out = [file("secrets.json"), file("relay-code.json"), file("relay-access.json")];
  try { for (const d of fs.readdirSync(path.join(ROOT, "apps"))) out.push(path.join(ROOT, "apps", d, "relay.json")); } catch {}
  for (const p of mem.keys()) if (!out.includes(p)) out.push(p);
  return out;
}

// Seal (or, with the opt-in, write) whatever is still plain on disk or only in memory. Safe to call any time.
function migrateSecrets() {
  let moved = 0;
  const raw = readJSON(file("settings.json"), {});
  if (typeof raw.ownRelayCode === "string" && raw.ownRelayCode) { setOwnRelayCode(raw.ownRelayCode); moved++; }
  const k = apiKey(); if (k && (vault || allowPlain())) { const before = readJSON(KEYFILE(), {}); if (!isSealed(before) || memKey()) { setApiKey(k); moved++; } }
  if (vault || allowPlain()) for (const p of secretPaths()) {
    if (mem.has(p)) { const v = mem.get(p); writeSecretFile(p, v); moved++; continue; }
    const ds = diskSecret(p);
    if (vault && ds.state === "plain") { writeSecretFile(p, ds.value); moved++; }
  }
  const st = readJSON(file("settings.json"), null);
  if (st && st.relay && A.accessCode(st.relay)) { saveSettings(settings()); moved++; } // moves a ?k= code out of settings.json
  return moved;
}
function useVault(v) { vault = v && typeof v.encrypt === "function" ? v : null; if (vault) migrateSecrets(); }

// ---------- the API key ----------
let memKeyValue = null;
const memKey = () => (memKeyValue !== null && memKeyValue !== undefined);
function apiKey() {
  if (memKey()) return memKeyValue;
  const j = readJSON(KEYFILE(), {});
  if (j.enc && j.data) { try { return vault ? vault.decrypt(Buffer.from(j.data, "base64")) : ""; } catch { return ""; } }
  return typeof j.apiKey === "string" ? j.apiKey : "";
}
// "encrypted" (sealed by the OS), "memory" (this session only), "file" (a plain file: an old version's, or opted in), "none"
function keyProtection() {
  if (memKey() && memKeyValue) return "memory";
  const j = readJSON(KEYFILE(), {});
  return j.enc ? "encrypted" : j.apiKey ? "file" : "none";
}
function setApiKey(k) {
  if (!k) { unlink(KEYFILE()); memKeyValue = null; return "none"; }
  if (vault) { writeJSON(KEYFILE(), { enc: vault.kind || "os", data: vault.encrypt(k).toString("base64") }, true); memKeyValue = null; return "encrypted"; }
  const j = readJSON(KEYFILE(), {});
  if (isSealed(j)) { memKeyValue = k; return "memory"; } // sealed by an account we can't open: never clobber it
  if (allowPlain()) { writeJSON(KEYFILE(), { apiKey: k }, true); memKeyValue = null; return "plaintext"; }
  memKeyValue = k; unlink(KEYFILE()); return "memory"; // memory only: a plain copy is never written, and an old one is dropped
}

// The explicit, user-chosen opt-in to plain files when OS encryption is not available. Turning it on writes what is
// held in memory; turning it off pulls plain files back into memory and deletes them.
function setPlaintextOptIn(on) {
  const st = readJSON(file("settings.json"), {}); st.plaintextSecrets = !!on; writeJSON(file("settings.json"), st);
  if (vault) return secretMode();
  if (on) { migrateSecrets(); }
  else {
    const k = apiKey(); const j = readJSON(KEYFILE(), {});
    if (k && j.apiKey) { memKeyValue = k; unlink(KEYFILE()); }
    for (const p of secretPaths()) { const ds = diskSecret(p); if (ds.state === "plain") { mem.set(p, clone(ds.value)); unlink(p); } }
  }
  return secretMode();
}

// A summary for Settings: how secrets are held right now, and whether older plain copies are still on disk.
function secretsStatus() {
  const mode = secretMode();
  const plainOnDisk = [KEYFILE()].some((p) => !!readJSON(p, {}).apiKey) || secretPaths().some((p) => diskSecret(p).state === "plain");
  const locked = (isSealed(readJSON(KEYFILE(), {})) || secretPaths().some((p) => diskSecret(p).state === "locked")) && !vault;
  return { mode, kind: vault ? (vault.kind || "os") : "", persisted: mode !== "memory", legacyPlaintext: mode !== "plaintext" && plainOnDisk, locked };
}
// Every secret value this PC holds (for scrubbing logs). Never sent anywhere.
function knownSecrets() {
  const out = new Set(); const add = (v) => { if (typeof v === "string" && v.length >= 6) out.add(v); };
  add(apiKey());
  for (const v of Object.values(readSecretFile(file("secrets.json"), {}))) add(v);
  add(readSecretFile(file("relay-code.json"), {}).code); add(readSecretFile(file("relay-access.json"), {}).code);
  for (const p of secretPaths()) if (/relay\.json$/.test(p)) for (const v of Object.values((readSecretFile(p, {}) || {}).secrets || {})) add(v);
  return [...out];
}

const appDir = (slug) => path.join(ROOT, "apps", slug);
const filesDir = (slug) => path.join(appDir(slug), "files");

// A game's file path, kept inside its own folder.
function safeFile(slug, p) {
  const rel = String(p || "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (!rel || rel.split("/").some((x) => x === ".." || x === "") || rel.length > 300) return null;
  const base = filesDir(slug), full = path.resolve(base, rel);
  return full.startsWith(path.resolve(base) + path.sep) ? full : null;
}

// Sign-ins an app asks for (Twitch, Lovense...): sealed in secrets.json, never shown again, never in a game's own files.
const secretsAll = () => readSecretFile(file("secrets.json"), {});
function setSecret(slug, name, value) {
  const all = secretsAll(), k = slug + ":" + name;
  if (value) all[k] = String(value).slice(0, 4000); else delete all[k];
  return writeSecretFile(file("secrets.json"), all);
}
// A game's mailbox secrets (the relay mailbox each table address is made from), sealed per game.
const relayFile = (slug) => path.join(appDir(slug), "relay.json");
const relaySecretsOf = (slug) => readSecretFile(relayFile(slug), {});
const setRelaySecrets = (slug, obj) => writeSecretFile(relayFile(slug), obj);
// The lock code for a relay run on this PC. Sealed in relay-code.json, never in settings.json or a file you export.
function ownRelayCode() {
  const j = readSecretFile(file("relay-code.json"), {});
  if (typeof j.code === "string" && j.code) return j.code;
  const s = readJSON(file("settings.json"), {});
  return typeof s.ownRelayCode === "string" ? s.ownRelayCode : "";
}
function setOwnRelayCode(c) {
  const v = String(c || "");
  writeSecretFile(file("relay-code.json"), v ? { code: v } : {});
  const s = readJSON(file("settings.json"), {});
  if (s && Object.prototype.hasOwnProperty.call(s, "ownRelayCode")) { delete s.ownRelayCode; writeJSON(file("settings.json"), s); }
}
// True when a lock code was set but this session cannot read it (so a relay must not start unlocked by mistake).
const ownRelayCodeUnavailable = () => !!readJSON(file("settings.json"), {}).ownRelayLock && !ownRelayCode();
module.exports = { kinProfile, secretsAll, setSecret, readSecretFile, writeSecretFile, secretFileState, secretsStatus, secretMode, setPlaintextOptIn, migrateSecrets, knownSecrets, relaySecretsOf, setRelaySecrets, ownRelayCodeUnavailable, ROOT, file, readJSON, writeJSON, settings, saveSettings, gameKins, cleanKin, cleanAiId, aiIdProblem, avatarFile, useVault, apiKey, keyProtection, setApiKey, appDir, filesDir, safeFile, kinAlias, ownRelayCode, setOwnRelayCode };
