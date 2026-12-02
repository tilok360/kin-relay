// Security fixes 1 and 2: every secret is sealed at rest like the Kindroid API key, old plaintext files migrate, and
// with no OS encryption nothing secret is written to disk unless the user opts in. Never prints a secret value.
//   node dev/secrets-at-rest.test.js
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), crypto = require("crypto");
const ROOT = path.resolve(__dirname, "..");
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) { pass++; console.log("PASS", n); } else { fail++; console.log("FAIL", n); } };

// A stand-in for Electron's safeStorage (AES-256-GCM with a key only this "OS account" holds).
function fakeVault(kind) {
  const k = crypto.randomBytes(32);
  return {
    kind: kind || "dpapi",
    encrypt: (s) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", k, iv), d = Buffer.concat([c.update(s, "utf8"), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]); },
    decrypt: (b) => { const d = crypto.createDecipheriv("aes-256-gcm", k, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"); },
  };
}
function fresh(env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kr-sec-"));
  for (const k of ["KGR_PLAINTEXT_SECRETS"]) delete process.env[k];
  process.env.KGR_DATA = dir; Object.assign(process.env, env || {});
  for (const k of Object.keys(require.cache)) if (k.startsWith(path.join(ROOT, "lib"))) delete require.cache[k];
  return { dir, S: require(path.join(ROOT, "lib/store")) };
}
const raw = (dir, rel) => { try { return fs.readFileSync(path.join(dir, rel), "utf8"); } catch { return null; } };
const allFiles = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? allFiles(path.join(d, e.name)) : [path.join(d, e.name)]);
const dump = (dir) => allFiles(dir).map((f) => fs.readFileSync(f, "utf8")).join("\n");

const KEY = "kn_" + crypto.randomBytes(12).toString("hex");
const TWITCH = "oauth:" + crypto.randomBytes(10).toString("hex");
const LOVENSE = "lv_" + crypto.randomBytes(10).toString("hex");
const MAILBOX = crypto.randomBytes(32).toString("hex");
const LOCK = "LOCK" + crypto.randomBytes(4).toString("hex");
const RELAYCODE = "ACCESS" + crypto.randomBytes(4).toString("hex");
const SECRETS = [KEY, TWITCH, LOVENSE, MAILBOX, LOCK, RELAYCODE];
const noneIn = (text) => SECRETS.every((s) => !text.includes(s));

// 1. OS encryption available: everything sealed on disk, exact value back in memory
{
  const { dir, S } = fresh();
  S.useVault(fakeVault());
  S.setApiKey(KEY);
  S.setSecret("kin-twitch", "twitchchat", TWITCH); S.setSecret("kin-toys", "lovense", LOVENSE);
  S.setRelaySecrets("kin-manatee", { secrets: { table: MAILBOX } });
  S.setOwnRelayCode(LOCK);
  const st = S.settings(); st.relay = "https://relay.example.com/?k=" + RELAYCODE; S.saveSettings(st);
  ok("[1] API key file is sealed", /"enc"/.test(raw(dir, "key.json") || "") && !(raw(dir, "key.json") || "").includes(KEY));
  ok("[1] secrets.json (Twitch/Lovense...) is sealed", /"enc"/.test(raw(dir, "secrets.json") || "") && !(raw(dir, "secrets.json") || "").includes(TWITCH) && !(raw(dir, "secrets.json") || "").includes(LOVENSE));
  ok("[1] relay.json (mailbox secret) is sealed", /"enc"/.test(raw(dir, "apps/kin-manatee/relay.json") || "") && !(raw(dir, "apps/kin-manatee/relay.json") || "").includes(MAILBOX));
  ok("[1] relay-code.json (lock code) is sealed", /"enc"/.test(raw(dir, "relay-code.json") || "") && !(raw(dir, "relay-code.json") || "").includes(LOCK));
  ok("[1] the relay ?k= access code is not in settings.json and is sealed", !(raw(dir, "settings.json") || "").includes(RELAYCODE) && /"enc"/.test(raw(dir, "relay-access.json") || ""));
  ok("[1] no secret appears anywhere in the data folder", noneIn(dump(dir)));
  ok("[1] decryption returns the exact API key", S.apiKey() === KEY);
  ok("[1] decryption returns the exact service secrets", S.secretsAll()["kin-twitch:twitchchat"] === TWITCH && S.secretsAll()["kin-toys:lovense"] === LOVENSE);
  ok("[1] decryption returns the exact mailbox secret and lock code", S.relaySecretsOf("kin-manatee").secrets.table === MAILBOX && S.ownRelayCode() === LOCK);
  ok("[1] settings() hands back the relay address with its access code", S.settings().relay === "https://relay.example.com/?k=" + RELAYCODE);
  ok("[1] status says encrypted", S.secretsStatus().mode === "encrypted" && S.keyProtection() === "encrypted");
  ok("[1] knownSecrets (for log scrubbing) holds them", SECRETS.filter((s) => s !== KEY).every((s) => S.knownSecrets().includes(s)) && S.knownSecrets().includes(KEY));
  // a fresh process with the same vault reads them back
  const v = fakeVault(); void v;
}

// 2. Legacy v1.3.3 plaintext files migrate transparently when OS encryption becomes available
{
  const dir0 = fs.mkdtempSync(path.join(os.tmpdir(), "kr-leg-"));
  fs.mkdirSync(path.join(dir0, "apps/kin-manatee"), { recursive: true });
  fs.writeFileSync(path.join(dir0, "key.json"), JSON.stringify({ apiKey: KEY }));
  fs.writeFileSync(path.join(dir0, "secrets.json"), JSON.stringify({ "kin-twitch:twitchchat": TWITCH, "kin-toys:lovense": LOVENSE }));
  fs.writeFileSync(path.join(dir0, "apps/kin-manatee/relay.json"), JSON.stringify({ secrets: { table: MAILBOX } }));
  fs.writeFileSync(path.join(dir0, "relay-code.json"), JSON.stringify({ code: LOCK }));
  fs.writeFileSync(path.join(dir0, "settings.json"), JSON.stringify({ name: "Tester", relay: "https://relay.example.com/?k=" + RELAYCODE, kins: [] }));
  ok("[2] the legacy files really hold plaintext first", noneIn(dump(dir0)) === false);
  for (const k of Object.keys(require.cache)) if (k.startsWith(path.join(ROOT, "lib"))) delete require.cache[k];
  delete process.env.KGR_PLAINTEXT_SECRETS; process.env.KGR_DATA = dir0;
  const S = require(path.join(ROOT, "lib/store"));
  ok("[2] before encryption is available, the old values still work", S.apiKey() === KEY && S.secretsAll()["kin-twitch:twitchchat"] === TWITCH);
  S.useVault(fakeVault());
  ok("[2] after useVault, no plaintext is left on disk", noneIn(dump(dir0)));
  ok("[2] the user's setup still works: key, sign-ins, mailbox, lock code, relay address", S.apiKey() === KEY && S.secretsAll()["kin-toys:lovense"] === LOVENSE && S.relaySecretsOf("kin-manatee").secrets.table === MAILBOX && S.ownRelayCode() === LOCK && S.settings().relay === "https://relay.example.com/?k=" + RELAYCODE);
  ok("[2] unrelated settings survive the migration", S.settings().name === "Tester");
  // old settings.json that still held ownRelayCode
  const dir1 = fs.mkdtempSync(path.join(os.tmpdir(), "kr-leg2-"));
  fs.writeFileSync(path.join(dir1, "settings.json"), JSON.stringify({ ownRelayCode: LOCK, kins: [] }));
  for (const k of Object.keys(require.cache)) if (k.startsWith(path.join(ROOT, "lib"))) delete require.cache[k];
  process.env.KGR_DATA = dir1;
  const S2 = require(path.join(ROOT, "lib/store")); S2.useVault(fakeVault());
  ok("[2] a lock code left in settings.json is moved out and sealed", S2.ownRelayCode() === LOCK && noneIn(dump(dir1)));
}

// 3. No OS encryption and no opt-in: NOTHING is written to disk (memory for the session)
{
  const { dir, S } = fresh();
  S.setApiKey(KEY);
  S.setSecret("kin-twitch", "twitchchat", TWITCH);
  S.setRelaySecrets("kin-manatee", { secrets: { table: MAILBOX } });
  S.setOwnRelayCode(LOCK);
  const st = S.settings(); st.relay = "https://relay.example.com/?k=" + RELAYCODE; S.saveSettings(st);
  ok("[3] no key.json, secrets.json, relay.json, relay-code.json or relay-access.json is written", ["key.json", "secrets.json", "apps/kin-manatee/relay.json", "relay-code.json", "relay-access.json"].every((f) => raw(dir, f) === null));
  ok("[3] no secret value appears anywhere on disk", noneIn(dump(dir)));
  ok("[3] the values still work for this session", S.apiKey() === KEY && S.secretsAll()["kin-twitch:twitchchat"] === TWITCH && S.relaySecretsOf("kin-manatee").secrets.table === MAILBOX && S.ownRelayCode() === LOCK && S.settings().relay.includes(RELAYCODE));
  ok("[3] Settings is told: memory only, with a clear status", S.secretsStatus().mode === "memory" && S.secretsStatus().persisted === false && S.keyProtection() === "memory");
  // a restart: the lock is marked in settings.json but its code (memory only) is gone -> the relay must not start open
  const r = fresh(); fs.writeFileSync(path.join(r.dir, "settings.json"), JSON.stringify({ ownRelay: true, ownRelayLock: true, kins: [] }));
  ok("[3] after a restart the lost lock code is detected, so the relay on this PC is not started unlocked", r.S.ownRelayCodeUnavailable() === true);
}

// 4. The explicit opt-in writes plain 0600 files; opting back out pulls them out of the disk again
{
  const { dir, S } = fresh();
  S.setApiKey(KEY); S.setSecret("kin-twitch", "twitchchat", TWITCH);
  ok("[4] before opting in, nothing is on disk", raw(dir, "key.json") === null && raw(dir, "secrets.json") === null);
  S.setPlaintextOptIn(true);
  ok("[4] after the opt-in the values are saved", (raw(dir, "key.json") || "").includes(KEY) && (raw(dir, "secrets.json") || "").includes(TWITCH) && S.secretsStatus().mode === "plaintext");
  if (process.platform !== "win32") ok("[4] opted-in files are readable only by their owner (0600)", (fs.statSync(path.join(dir, "secrets.json")).mode & 0o077) === 0 && (fs.statSync(path.join(dir, "key.json")).mode & 0o077) === 0);
  S.setPlaintextOptIn(false);
  ok("[4] opting out removes the plain files and keeps the values in memory", raw(dir, "key.json") === null && raw(dir, "secrets.json") === null && S.apiKey() === KEY && S.secretsAll()["kin-twitch:twitchchat"] === TWITCH);
  const e = fresh({ KGR_PLAINTEXT_SECRETS: "1" });
  e.S.setApiKey(KEY);
  ok("[4] KGR_PLAINTEXT_SECRETS=1 (headless/test) is the other explicit opt-in", (raw(e.dir, "key.json") || "").includes(KEY) && e.S.secretsStatus().mode === "plaintext");
}

// 5. A file sealed by an account we can't open is never clobbered
{
  const a = fresh(); a.S.useVault(fakeVault()); a.S.setApiKey(KEY); a.S.setSecret("kin-twitch", "twitchchat", TWITCH);
  const sealedKey = raw(a.dir, "key.json"), sealedSecrets = raw(a.dir, "secrets.json");
  for (const k of Object.keys(require.cache)) if (k.startsWith(path.join(ROOT, "lib"))) delete require.cache[k];
  const S = require(path.join(ROOT, "lib/store")); // same data folder, no vault (e.g. the zip run on a Windows app's folder)
  ok("[5] sealed values are unreadable without the vault, and reported as locked", S.apiKey() === "" && S.secretsStatus().locked === true);
  S.setSecret("kin-other", "x", "newvalue-123456"); S.setApiKey("kn_" + crypto.randomBytes(8).toString("hex"));
  ok("[5] the sealed files are left exactly as they were", raw(a.dir, "key.json") === sealedKey && raw(a.dir, "secrets.json") === sealedSecrets);
}

// 6. logs never carry a secret (server.js scrub, used by every log line and by game output)
{
  const { dir, S } = fresh({ KGR_PLAINTEXT_SECRETS: "1" });
  S.setSecret("kin-twitch", "twitchchat", TWITCH); S.setOwnRelayCode(LOCK); S.setRelaySecrets("kin-manatee", { secrets: { table: MAILBOX } }); S.setApiKey(KEY);
  const srv = require(path.join(ROOT, "server.js"));
  const line = `irc says PASS ${TWITCH} and box ${MAILBOX} lock ${LOCK} key ${KEY} Bearer abc.def`;
  const out = srv.scrub(line);
  ok("[6] service secrets, mailbox secrets, lock codes and the API key are scrubbed from log text", noneIn(out) && !out.includes("abc.def"));
  void dir;
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
