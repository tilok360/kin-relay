// Kin Relay against Kindroid's Workshop guide (https://downloads.kinusercontent.com/workshop/GUIDE.md): what an entry gets on stdin and
// in its environment, the `kin` commands, shared/ files, action input checks, the light model at $KIN_API, KIN_MOCK, schedules.
// Local fake servers only; nothing reaches Kindroid.
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http");
const ROOT = path.resolve(__dirname, "..");
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "kr-spec-")); process.env.KGR_DATA = DATA;
let pass = 0, fail = 0;
const check = (n, ok, d = "") => { (ok ? pass++ : fail++); console.log((ok ? "PASS " : "FAIL ") + n, ok ? "" : d); };
const S = require(path.join(ROOT, "lib/store")), K = require(path.join(ROOT, "lib/kin-commands")), { Runner } = require(path.join(ROOT, "lib/runtime"));
const { cronMatches } = require(path.join(ROOT, "lib/cron"));

(async () => {
  const asked = [];
  const srv = http.createServer((q, s) => { let b = ""; q.on("data", (c) => b += c); q.on("end", () => { asked.push(JSON.parse(b || "{}")); s.writeHead(200, { "content-type": "application/json" }); s.end(JSON.stringify({ ok: true, text: "```json\n{\"label\":\"urgent\"}\n```" })); }); }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.on("listening", r));
  const PORT = srv.address().port;
  const manifest = {
    kin: 1, name: "Spec", purpose: "x", run: { entry: "node main.js", timeout: "20s" },
    triggers: [{ on: "schedule", cron: "0 8 * * *", tz: "user" }, { on: "schedule", cron: "30 17 * * 1-5" }, { on: "inbound", via: "webhook", id: "hook" }],
    actions: [{ name: "log_run", description: "d", input: { type: "object", properties: { km: { type: "number", minimum: 0 }, note: { type: "string", maxLength: 5 }, kind: { type: "string", enum: ["run", "walk"] } }, required: ["km"], additionalProperties: false }, by: ["kin", "user"] }, { name: "free", description: "d", by: ["user"] }],
  };
  const dir = path.join(DATA, "games", "spec"); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "kin.json"), JSON.stringify(manifest));
  fs.writeFileSync(path.join(dir, "main.js"), `
const { execFileSync } = require("child_process"); const fs = require("fs");
const kin = (a, o) => execFileSync("kin", a, Object.assign({ encoding: "utf8" }, o));
(async () => {
  const trig = JSON.parse(fs.readFileSync(0, "utf8"));
  kin(["files", "put", "trigger.json"], { input: JSON.stringify(trig) });
  kin(["files", "put", "env.json"], { input: JSON.stringify({ api: process.env.KIN_API || "", token: !!process.env.KIN_TOKEN, tz: process.env.TZ || "" }) });
  // shared folder
  kin(["files", "put", "shared/note.txt"], { input: "from " + (trig.action || trig.trigger) });
  let lookErr = ""; try { kin(["files", "put", "shared/look/x.txt"], { input: "no" }); } catch (e) { lookErr = e.stderr; }
  kin(["files", "put", "look-err.txt"], { input: lookErr });
  if (trig.action === "log_run") {
    const r = await fetch(process.env.KIN_API + "/ai/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + process.env.KIN_TOKEN }, body: JSON.stringify({ model: "kin/flash", response_format: { type: "json_object" }, messages: [{ role: "system", content: "Sort it." }, { role: "user", content: [{ type: "text", text: "Mail: the roof is leaking" }] }] }) });
    const j = await r.json(); kin(["files", "put", "ai.json"], { input: JSON.stringify({ status: r.status, content: j.choices && j.choices[0].message.content }) });
    const bad = await fetch("https://api.kinusercontent.com/v1/secrets", { headers: { authorization: "Bearer x" } }); kin(["files", "put", "other.json"], { input: JSON.stringify({ status: bad.status }) });
    const streamed = await fetch(process.env.KIN_API + "/ai/chat/completions", { method: "POST", body: JSON.stringify({ model: "kin/flash", stream: true, messages: [{ role: "user", content: "hi" }] }) }); kin(["files", "put", "stream.json"], { input: JSON.stringify({ status: streamed.status }) });
  }
  kin(["end", "done " + (trig.trigger)]);
})();
`);
  const app = { slug: "spec", dir, manifest };
  const run = new Runner(app, { port: PORT, runToken: "tok", env: () => ({ kins: [{ id: "k1", name: "Ann" }], addrs: {}, current: "k1", secrets: {} }), log: () => {} });
  const FILES = S.filesDir("spec");
  const rd = (f) => { try { return fs.readFileSync(path.join(FILES, f), "utf8"); } catch { return null; } };
  const rj = (f) => { try { return JSON.parse(rd(f)); } catch { return null; } };

  // ---- action input must fit its schema (before the entry runs) ----
  let r = await run.action("log_run", { km: -1 }, "k1"); check("action input below `minimum` is refused before the run", !r.ok && /km is below 0/.test(r.summary) && rd("trigger.json") === null, r.summary);
  r = await run.action("log_run", {}, "k1"); check("a missing required input is refused", !r.ok && /km is required/.test(r.summary), r.summary);
  r = await run.action("log_run", { km: 5, extra: 1 }, "k1"); check("additionalProperties:false refuses an unknown field", !r.ok && /extra/.test(r.summary), r.summary);
  r = await run.action("log_run", { km: 5, kind: "swim" }, "k1"); check("enum is checked", !r.ok && /one of/.test(r.summary), r.summary);
  r = await run.action("log_run", { km: 5, note: "toolong" }, "k1"); check("maxLength is checked", !r.ok && /longer than 5/.test(r.summary), r.summary);
  r = await run.action("log_run", { km: 5, note: "x".repeat(20000) }, "k1"); check("input over 16,000 characters is refused", !r.ok, r.summary);
  r = await run.action("nope", {}, "k1"); check("an unknown action is refused", !r.ok && /no action nope/.test(r.summary), r.summary);

  // ---- a valid action: trigger JSON, env, shared/, the light model ----
  r = await run.action("log_run", { km: 5 }, "k1");
  check("a valid action runs and ends done", r.ok && /done action/.test(r.summary), JSON.stringify(r));
  let t = rj("trigger.json"); check('stdin is {"trigger":"action","action","input","kin"}', t && t.trigger === "action" && t.action === "log_run" && t.input.km === 5 && t.kin === "k1", JSON.stringify(t));
  let e = rj("env.json"); check("KIN_API and KIN_TOKEN are set in a run; TZ is the run's clock", e && /^https:\/\/api\.kinusercontent\.com/.test(e.api) && e.token === true && e.tz !== "", JSON.stringify(e));
  check("kin files shared/... is the person's shared folder, outside the app's own folder", fs.readFileSync(path.join(DATA, "shared", "note.txt"), "utf8") === "from log_run" && rd("shared/note.txt") === null);
  check("shared/look/ is read-only (403)", /^kin: 403/.test(rd("look-err.txt") || ""), rd("look-err.txt"));
  const ai = rj("ai.json");
  check("$KIN_API/ai/chat/completions is answered by the Kin, shaped like a chat completion", ai && ai.status === 200 && ai.content === '{"label":"urgent"}', JSON.stringify(ai));
  check("... the question sent to the Kin holds the messages and asks for JSON only", asked.length === 1 && /Sort it\./.test(asked[0].question) && /roof is leaking/.test(asked[0].question) && /valid JSON only/.test(asked[0].question) && asked[0].kin === "k1", JSON.stringify(asked[0]));
  check("... any other address on Kindroid's platform API is refused, not sent out", (rj("other.json") || {}).status === 404, rd("other.json"));
  check("... streaming is refused plainly", (rj("stream.json") || {}).status === 400, rd("stream.json"));

  // ---- the other triggers, worded as Kindroid words them ----
  await run.enqueue({ trigger: "schedule" }); t = rj("trigger.json");
  check('a schedule run carries the cron that came due: {"trigger":"schedule","cron":"..."}', t.trigger === "schedule" && typeof t.cron === "string" && ["0 8 * * *", "30 17 * * 1-5"].includes(t.cron), JSON.stringify(t));
  await run.enqueue({ trigger: "schedule", wake: true }); t = rj("trigger.json");
  check('a `kin end --next` wake is {"trigger":"wake"}', t.trigger === "wake" && !("wake" in t), JSON.stringify(t));
  run.schedule(new Date(Date.now() + 1500).toISOString()); fs.rmSync(path.join(FILES, "trigger.json")); await new Promise((r2) => setTimeout(r2, 4500));
  t = rj("trigger.json"); check("a wake set with kin end --next fires as {\"trigger\":\"wake\"}", t && t.trigger === "wake", JSON.stringify(t));
  fs.mkdirSync(path.join(FILES, "inbox"), { recursive: true });
  fs.writeFileSync(path.join(FILES, "inbox", "100-a.json"), JSON.stringify({ body: "{}", content_type: "application/json", headers: {} }));
  fs.writeFileSync(path.join(FILES, "inbox", "200-b.json"), "{}");
  await run.enqueue({ trigger: "inbound", id: "hook" }); t = rj("trigger.json");
  check('an inbound run gets {"trigger":"inbound","id","file":"inbox/<name>.json"} (the oldest waiting)', t.trigger === "inbound" && t.id === "hook" && t.file === "inbox/100-a.json", JSON.stringify(t));
  check("a python3 entry is refused plainly", await (async () => { const a2 = { slug: "py", dir, manifest: { name: "p", run: { entry: "python3 main.py" } } }; const x = await new Runner(a2, { port: PORT, runToken: "t", env: () => ({ kins: [], addrs: {}, current: "", secrets: {} }), log: () => {} }).enqueue({ trigger: "action", action: "a", input: {} }); return !x.ok && /python3/.test(x.summary); })());

  // ---- kin commands run directly ----
  process.env.KGR_FILES = FILES; process.env.KGR_RESULT = path.join(DATA, "r.json"); process.env.KGR_SHARED = path.join(DATA, "shared");
  process.env.KGR_KINS = JSON.stringify([{ id: "k1", name: "Ann" }, { id: "k2", name: "Bo" }]);
  let c = await K.run(["kins", "--json"]); const kins = JSON.parse(c.out);
  check("kin kins --json lists each Kin with its group chats (id, name)", kins.length === 2 && kins.every((k) => k.id && k.name && Array.isArray(k.groups)), c.out);
  c = await K.run(["kins"]); check("kin kins prints id and name", c.out.split("\n")[0] === "k1\tAnn", c.out);
  const tells = () => JSON.parse(fs.readFileSync(path.join(FILES, "..", "tells.json"), "utf8"));
  await K.run(["tell", "plain fact"]); check("a tell lasts 24 hours unless --ttl says otherwise", tells().at(-1).ttl === 24 && tells().at(-1).text === "plain fact", JSON.stringify(tells().at(-1)));
  await K.run(["tell", "long", "--ttl", "168"]); check("--ttl up to 168 hours is kept", tells().at(-1).ttl === 168);
  c = await K.run(["tell", "x", "--ttl", "200"]); check("--ttl over 168 is refused", c.code === 1 && /kin: 400/.test(c.err), c.err);
  c = await K.run(["tell", "x", "--key", "bad key!"]); check("a --key with other characters is refused", c.code === 1 && /kin: 400/.test(c.err), c.err);
  c = await K.run(["tell", "x", "--key", "k".repeat(41)]); check("a --key over 40 characters is refused", c.code === 1);
  await K.run(["tell", "y".repeat(1500), "--key", "big"]); check("a fact is cut at 1,000 characters", tells().find((x) => x.key === "big").text.length === 1000);
  c = await K.run(["tell", "soon please", "--reach-out", "soon", "--kin", "k2"]); check("--reach-out soon|today|now is accepted (it stays a fact the Kin knows)", c.code === 0 && tells().at(-1).kin === "k2");
  c = await K.run(["tell", "x", "--reach-out", "later"]); check("a bad --reach-out is refused", c.code === 1);
  c = await K.run(["ask", "q".repeat(8001)]); check("kin ask over 8,000 characters is refused", c.code === 1 && /8,000/.test(c.err), c.err);
  c = await K.run(["files", "get", "missing.txt"]); check("kin files get: a missing file is `kin: 404 ...`, exit 1", c.code === 1 && /^kin: 404 /.test(c.err));
  // KIN_MOCK
  const mockFile = path.join(DATA, "try.jsonl"); process.env.KIN_MOCK = mockFile; process.env.KIN_MOCK_ASK = "mock answer";
  c = await K.run(["ask", "anything"]); check("KIN_MOCK: ask is answered with KIN_MOCK_ASK and logged", c.code === 0 && c.out === "mock answer" && /"ask"/.test(fs.readFileSync(mockFile, "utf8")), c.out);
  c = await K.run(["tell", "mock fact"]); check("KIN_MOCK: other commands succeed and are logged", c.code === 0 && fs.readFileSync(mockFile, "utf8").split("\n").filter(Boolean).length === 2);
  await K.run(["files", "put", "kept.txt"], Buffer.from("kept")); check("KIN_MOCK: files still work (kept for the next try)", rd("kept.txt") === "kept");
  delete process.env.KIN_MOCK; delete process.env.KIN_MOCK_ASK;

  // ---- schedules ----
  const sun = new Date(2026, 10, 29, 7, 0), thu = new Date(2026, 10, 26, 7, 0);
  check("cron: day-of-month and day-of-week are 'either', 7 is Sunday, names work", cronMatches("0 7 1 * 4", thu) && !cronMatches("0 7 1 * 5", thu) && cronMatches("0 7 * * 7", sun) && cronMatches("0 7 * nov thu", thu) && cronMatches("0 7 * * mon-fri", thu) && !cronMatches("0 7 * * sat,sun", thu));
  srv.close(); try { fs.rmSync(DATA, { recursive: true, force: true }); } catch {}
  console.log(`kin-spec: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("FAIL harness", e); process.exit(1); });
