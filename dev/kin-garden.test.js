// Kin Garden (a Kindroid app that keeps all its state in `kin files get/put gardens.json`) loaded into Kin Relay's own
// runtime: load the garden, change season, buy a seed, plant, water, harvest, sell, Kin partner switching, the daily
// schedule run. The bundle is the real "Get its code" download (dev/fixtures/kin-garden.gz, or KIN_GARDEN_GZ).
// It never contacts Kindroid. A "Could not access the garden" answer anywhere is a failure.
"use strict";
const fs = require("fs"), os = require("os"), path = require("path");
const ROOT = path.resolve(__dirname, "..");
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "kr-garden-"));
process.env.KGR_DATA = DATA;
let pass = 0, fail = 0;
const check = (n, ok, d = "") => { (ok ? pass++ : fail++); console.log((ok ? "PASS " : "FAIL ") + n, ok ? "" : d); };
const I = require(path.join(ROOT, "lib/installer"));
const S = require(path.join(ROOT, "lib/store"));
const { Runner } = require(path.join(ROOT, "lib/runtime"));
const K = require(path.join(ROOT, "lib/kin-commands"));

const GZ = process.env.KIN_GARDEN_GZ || path.join(__dirname, "fixtures", "kin-garden.gz");
const KINS = [{ id: "kr-penny", name: "Penny" }, { id: "kr-dex", name: "Dex" }];
const hex = (s) => Buffer.from(s).toString("hex");
let BAD = [];

(async () => {
  const games = path.join(DATA, "games");
  const inst = I.install(fs.readFileSync(GZ), games, { fileName: "kin-garden.gz" });
  check("Kin Garden installs from its Get-its-code file", inst.slug === "kin-garden" && inst.files >= 8, JSON.stringify(inst));
  const app = { slug: inst.slug, dir: path.join(games, inst.slug), manifest: JSON.parse(fs.readFileSync(path.join(games, inst.slug, "kin.json"), "utf8")) };
  const run = new Runner(app, { port: 1, runToken: "x", env: () => ({ kins: KINS, addrs: {}, current: "kr-penny", secrets: {} }), log: () => {} });
  const FILES = S.filesDir(inst.slug);
  const readState = () => { try { return JSON.parse(fs.readFileSync(path.join(FILES, "gardens.json"), "utf8")); } catch { return null; } };
  const panel = async (kin, operation, input = {}) => {
    const r = await run.action("garden_panel", { kin_id: kin, operation, ...input }, "kr-penny");
    if (/Could not access the garden/.test(r.summary)) BAD.push(operation + ": " + r.summary);
    return r;
  };
  const act = async (name, input, kin = "kr-penny") => {
    const r = await run.action(name, input, kin);
    if (/Could not access the garden/.test(r.summary)) BAD.push(name + ": " + r.summary);
    return r;
  };

  // `kin files get` on a file that was never written: Kindroid answers "kin: 404 ..." (the app relies on that text)
  process.env.KGR_FILES = FILES;
  const miss = K.local(["files", "get", "nope.json"]);
  check("kin files get on a missing file fails with Kindroid's 'kin: 404' text", miss.code === 1 && /^kin: 404 /.test(miss.err), JSON.stringify(miss.err));

  // 1. first open: no gardens.json yet (what the screen sees: files.read -> null). Reading actions must work.
  check("no gardens.json before the first run", readState() === null);
  let r = await act("garden_check", {});
  check("garden_check on a brand-new garden works", r.ok && /coins/.test(r.summary), r.summary);
  r = await act("garden_seeds", { availability: "all", query: "daisy" });
  check("garden_seeds works", r.ok && /daisy/i.test(r.summary), r.summary);

  // 2. season: preferences (a screen action)
  r = await panel("kr-penny", "preferences", { seasonMode: "manual", manualSeason: "Spring" });
  check("changing the season works", r.ok && /saved/i.test(r.summary), r.summary);
  let g = (readState() || { gardens: {} }).gardens[hex("kr-penny")];
  check("the season is saved", g && g.manualSeason === "Spring" && g.seasonMode === "manual", JSON.stringify(g && g.seasonMode));
  r = await panel("kr-penny", "preferences", { alerts: true, tending: false, journalName: "Penny's Plot" });
  check("care preferences and journal name save", r.ok, r.summary);

  // 3. buy a seed
  const coins0 = g.coins;
  r = await panel("kr-penny", "buy", { seed: "daisy" });
  check("BUY SEEDS works (no 'Could not access the garden')", r.ok && /^Bought/.test(r.summary), r.summary);
  g = readState().gardens[hex("kr-penny")];
  const price = coins0 - g.coins;
  check("coins are deducted", price > 0, `before ${coins0}, after ${g.coins}`);
  check("seed inventory updates", g.seeds.daisy === 1, JSON.stringify(g.seeds));
  r = await act("garden_buy", { seed: "lavender" });
  g = readState().gardens[hex("kr-penny")];
  check("garden_buy (the Kin's action) works too", r.ok && g.seeds.lavender === 1, r.summary);
  r = await act("garden_buy", { seed: "daisy", sow: true });
  g = readState().gardens[hex("kr-penny")];
  check("buy and sow from the Kin's action", r.ok && g.beds[0] && g.beds[0].seed === "daisy", r.summary);
  r = await panel("kr-penny", "buy", { seed: "zzzz-not-a-seed" });
  check("a bad seed name gets the app's own message, not a garden error", !r.ok && /No seed matches/.test(r.summary), r.summary);
  r = await panel("kr-penny", "buy", { seed: "daisy" });
  r = await panel("kr-penny", "buy", { seed: "daisy" }); // a second daisy; seeds.daisy is now 3
  g = readState().gardens[hex("kr-penny")];

  // 4. plant, water (care), harvest, sell
  r = await panel("kr-penny", "sow", { seed: "lavender", bed: 2 });
  g = readState().gardens[hex("kr-penny")];
  check("planting a seed you own works", r.ok && g.beds[1] && g.beds[1].seed === "lavender" && !g.seeds.lavender, r.summary);
  // push the plants' clocks into the past so care is due, then finish it
  let st = readState(); let gg = st.gardens[hex("kr-penny")];
  for (const p of gg.beds) if (p) { const d = 40 * 24 * 3600 * 1000; p.start -= d; p.ready -= d; p.care = p.care.map((c) => ({ ...c, at: c.at - d })); }
  fs.writeFileSync(path.join(FILES, "gardens.json"), JSON.stringify(st));
  r = await act("garden_check", {});
  check("garden_check lists beds and tasks", r.ok && /Bed 1/.test(r.summary), r.summary);
  let guard = 0;
  while (guard++ < 12) {
    const t = await act("garden_tend", { task: "all_due" });
    if (!t.ok || !/^Completed/.test(t.summary)) { if (!/No care tasks are due|No currently available/.test(t.summary) && !t.ok) BAD.push("tend: " + t.summary); break; }
    st = readState(); gg = st.gardens[hex("kr-penny")];
    for (const p of gg.beds) if (p) { const d = 40 * 24 * 3600 * 1000; p.start -= d; p.ready -= d; p.care = p.care.map((c) => ({ ...c, at: c.at - d })); }
    fs.writeFileSync(path.join(FILES, "gardens.json"), JSON.stringify(st));
  }
  check("tending (watering) works", guard > 1);
  st = readState(); gg = st.gardens[hex("kr-penny")]; for (const p of gg.beds) if (p) { p.care = []; p.ready = Date.now() - 1000; } fs.writeFileSync(path.join(FILES, "gardens.json"), JSON.stringify(st));
  r = await panel("kr-penny", "harvest", { bed: 1 });
  g = readState().gardens[hex("kr-penny")];
  check("harvesting works", r.ok && /^Harvested/.test(r.summary) && g.harvest.daisy > 0, r.summary);
  const before = g.coins; r = await panel("kr-penny", "sell", { seed: "daisy" });
  g = readState().gardens[hex("kr-penny")];
  check("the harvest market (sell) works and pays coins", r.ok && /^Sold/.test(r.summary) && g.coins > before && !g.harvest.daisy, r.summary);
  r = await panel("kr-penny", "expand");
  check("expanding the garden gives the app's own answer", /bed|coins/i.test(r.summary), r.summary);

  // 5. bed notes (overview, read + write), the shared "notes" action
  r = await panel("kr-penny", "bed_note", { bed: 1, note: "hello" });
  check("leaving a bed note works", r.ok && /Left a note/.test(r.summary), r.summary);
  r = await act("garden_notes", { bed: 1 });
  check("reading bed notes works", r.ok && /hello/.test(r.summary), r.summary);
  r = await panel("kr-penny", "read_bed_notes", { bed: 1, seen: 1 });
  check("marking notes read works", r.ok, r.summary);

  // 6. Kin partner switching: each Kin has its own garden, the first one is untouched
  const pennyCoins = readState().gardens[hex("kr-penny")].coins;
  r = await panel("kr-dex", "buy", { seed: "lettuce" });
  st = readState();
  check("a second Kin gets its own garden", r.ok !== undefined && st.gardens[hex("kr-dex")] && st.gardens[hex("kr-penny")].coins === pennyCoins, r.summary);
  r = await panel("not-a-kin", "buy", { seed: "daisy" });
  check("an unknown Kin gets the app's 'Choose an attached Kin' message", !r.ok && /Choose an attached Kin/.test(r.summary), r.summary);

  // 7. the daily/wake run (reads `kin kins --json`, tells/asks the Kin)
  const stBefore = JSON.stringify(readState());
  r = await run.enqueue({ trigger: "schedule", wake: true });
  check("the scheduled care run finishes cleanly", r.ok && /Garden care checked/.test(r.summary), r.summary);
  check("the scheduled run keeps the garden data", Object.keys(readState().gardens).length === 2 && stBefore.length > 100);

  check("zero 'Could not access the garden' errors in the whole session", BAD.length === 0, BAD.join(" | "));
  console.log(`kin-garden: ${pass} passed, ${fail} failed`);
  try { fs.rmSync(DATA, { recursive: true, force: true }); } catch {}
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("FAIL harness", e); process.exit(1); });
