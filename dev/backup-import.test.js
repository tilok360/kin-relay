// A Kindroid backup/export (programs.json + code/<name>.tar.gz [+ .bundle] + data/<name>/...) adds its apps and brings the
// saved data over without overwriting. Synthetic backups always run; the user's real export runs when
// dev/fixtures/risk-export.gz (or KIN_RISK_EXPORT) is there. Also: the .bundle reader gives the same files as the archive,
// the old "no kin.json" refusal stays (and names both formats), and nothing unsafe in a nested archive gets out.
"use strict";
const assert = require("assert");
const fs = require("fs"), os = require("os"), path = require("path"), zlib = require("zlib");
const { execFileSync } = require("child_process");
const I = require("../lib/installer");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kr-backup-"));
let pass = 0; const ok = (name, fn) => { fn(); pass++; console.log("PASS", name); };

function entry(name, data, type = "0", link = "") {
  const h = Buffer.alloc(512); const body = Buffer.from(data || "");
  h.write(name.slice(0, 100), 0); h.write("0000644\0", 100); h.write("0001750\0", 108); h.write("0001750\0", 116);
  h.write(body.length.toString(8).padStart(11, "0") + "\0", 124); h.write("15302105725\0", 136); h.write(type, 156); h.write(link, 157); h.write("ustar\0", 257); h.write("00", 263);
  h.write("        ", 148); let sum = 0; for (const b of h) sum += b; h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
  return Buffer.concat([h, body, Buffer.alloc((512 - (body.length % 512)) % 512)]);
}
const tar = (...e) => Buffer.concat([...e, Buffer.alloc(1024)]);
const tgz = (...e) => zlib.gzipSync(tar(...e));
const kin = (name) => JSON.stringify({ kin: 1, name, screens: [{ slot: "panel", entry: "screen/index.html" }] });
const app = (name) => tgz(entry("kin.json", kin(name)), entry("main.js", "// x"), entry("screen/index.html", "<p>" + name));
const programs = (...items) => JSON.stringify(items.map(([name, short]) => ({ name, short_name: short, status: "active" })));
const backup = (...e) => tgz(...e);
const imp = (r, dir) => { for (const g of r.programs || [r]) I.importData(g, io(dir)); };
let n = 0; const fresh = () => ({ games: path.join(tmp, "g" + ++n), files: path.join(tmp, "f" + n) });
// where the caller's saved data goes (as server.js does it)
const io = (dir) => ({ exists: (rel) => fs.existsSync(path.join(dir, rel)), write: (rel, buf) => { const f = path.join(dir, rel); assert(path.resolve(f).startsWith(path.resolve(dir) + path.sep)); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf); } });

ok("a backup's nested code archive is installed and its saved data comes back", () => {
  const { games, files } = fresh();
  const r = I.install(backup(entry("programs.json", programs(["My Game", "my-game"])), entry("code/my-game.tar.gz", app("My Game")), entry("data/my-game/save.json", '{"v":1}'), entry("data/my-game/media/a.mp3", "ID3"), entry("data/other/x.json", "{}")), games, {});
  assert.equal(r.slug, "my-game"); assert.equal(r.backup, true); assert.equal(r.fromBackup, "archive");
  assert(fs.existsSync(path.join(games, "my-game", "kin.json")) && fs.existsSync(path.join(games, "my-game", "screen", "index.html")));
  JSON.stringify(r); // (the answer is sent as JSON: it must not loop back on itself)
  assert.equal(r.data.found, 2); assert.deepEqual(Object.keys(r).includes("dataFiles"), false);
  imp(r, files);
  assert.equal(fs.readFileSync(path.join(files, "save.json"), "utf8"), '{"v":1}'); assert(fs.existsSync(path.join(files, "media", "a.mp3")));
  assert.equal(r.data.imported, 2); assert.equal(r.data.kept, 0);
});
ok("saved data that is already there is kept, not overwritten", () => {
  const { games, files } = fresh(); fs.mkdirSync(files, { recursive: true }); fs.writeFileSync(path.join(files, "save.json"), '{"mine":true}');
  const r = I.install(backup(entry("programs.json", programs(["My Game", "my-game"])), entry("code/my-game.tar.gz", app("My Game")), entry("data/my-game/save.json", '{"old":1}'), entry("data/my-game/prefs.json", "{}")), games, {});
  imp(r, files);
  assert.equal(fs.readFileSync(path.join(files, "save.json"), "utf8"), '{"mine":true}'); assert(fs.existsSync(path.join(files, "prefs.json")));
  assert.equal(r.data.imported, 1); assert.equal(r.data.kept, 1);
});
ok("a backup with several apps adds each one; one that can't be added is reported", () => {
  const { games } = fresh();
  const r = I.install(backup(entry("programs.json", programs(["One", "one"], ["Two", "two"], ["Gone", "gone"])), entry("code/one.tar.gz", app("One")), entry("code/two.tgz", app("Two")), entry("data/two/a.json", "{}")), games, {});
  JSON.stringify(r); assert.equal(r.programs.length, 2); assert.deepEqual(r.programs.map((p) => p.slug).sort(), ["one", "two"]);
  assert.equal(r.failed.length, 1); assert.match(r.failed[0].error, /no code for Gone/);
  assert(fs.existsSync(path.join(games, "one", "kin.json")) && fs.existsSync(path.join(games, "two", "kin.json")));
});
ok("an existing app asks before it is replaced (once), then replaces", () => {
  const { games } = fresh(); const b = backup(entry("programs.json", programs(["One", "one"])), entry("code/one.tar.gz", app("One")));
  I.install(b, games, {}); const c = I.install(b, games, {});
  assert.equal(c.conflict, true); assert.equal(c.slug, "one");
  assert.equal(I.install(b, games, { replace: true }).slug, "one");
});
ok("a backup wrapped in one folder is unwrapped", () => {
  const { games } = fresh();
  const r = I.install(backup(entry("export/programs.json", programs(["One", "one"])), entry("export/code/one.tar.gz", app("One")), entry("export/data/one/s.json", "{}")), games, {});
  assert.equal(r.slug, "one"); assert.equal(r.data.found, 1);
});
ok("path traversal, links and node_modules inside the nested archive and the data are refused or left out", () => {
  const { games, files } = fresh();
  const code = tgz(entry("kin.json", kin("Evil")), entry("../escape.txt", "x"), entry("/abs.txt", "x"), entry("link", "", "2", "/etc/passwd"), entry("node_modules/x.js", "x"), entry("screen/index.html", "<p>"));
  const r = I.install(backup(entry("programs.json", programs(["Evil", "evil"])), entry("code/evil.tar.gz", code), entry("data/evil/../../up.json", "x"), entry("data/evil/ok.json", "{}"), entry("data/evil/a/../../b.json", "x")), games, {});
  imp(r, files);
  assert(!fs.existsSync(path.join(games, "escape.txt")) && !fs.existsSync(path.join(tmp, "escape.txt")) && !fs.existsSync(path.join(games, "evil", "link")) && !fs.existsSync(path.join(games, "evil", "node_modules")));
  assert(!fs.existsSync(path.join(tmp, "up.json")) && !fs.existsSync(path.join(files, "..", "up.json")));
  assert(fs.existsSync(path.join(files, "ok.json"))); assert(r.skipped.length >= 3, JSON.stringify(r.skipped));
});
ok("a data file over 15 MB is left out and listed; the app still installs", () => {
  const { games } = fresh();
  const r = I.install(backup(entry("programs.json", programs(["One", "one"])), entry("code/one.tar.gz", app("One")), entry("data/one/huge.mp3", Buffer.alloc(16 * 1024 * 1024)), entry("data/one/s.json", "{}")), games, {});
  assert.equal(r.data.found, 1); assert.match(r.data.leftOut[0], /huge\.mp3.*too big/);
});
ok("code archive with no kin.json inside fails clearly; no kin.json anywhere keeps the old refusal naming both formats", () => {
  const { games } = fresh();
  assert.throws(() => I.install(backup(entry("programs.json", programs(["Bad", "bad"])), entry("code/bad.tar.gz", tgz(entry("readme.txt", "hi")))), games, {}), /no kin\.json/);
  assert.throws(() => I.install(backup(entry("programs.json", "[]"), entry("notes.txt", "x")), games, {}), /no app code/);
  assert.throws(() => I.install(tgz(entry("readme.txt", "hi")), games, {}), (e) => /no kin\.json/.test(e.message) && /Get its code/.test(e.message) && /backup/.test(e.message) && /programs\.json/.test(e.message));
});
ok("a plain app (kin.json at the top) is never mistaken for a backup", () => {
  const { games } = fresh(); const r = I.install(tgz(entry("kin.json", kin("Plain")), entry("programs.json", "[]"), entry("screen/index.html", "<p>")), games, {});
  assert.equal(r.slug, "plain"); assert(!r.backup);
});

// the .bundle: git's own file, read without git; the files must equal what git itself checks out
let haveGit = true; try { execFileSync("git", ["--version"], { stdio: "ignore" }); } catch { haveGit = false; }
if (haveGit) {
  const repo = path.join(tmp, "repo"); fs.mkdirSync(path.join(repo, "screen"), { recursive: true });
  const git = (...a) => execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { stdio: "pipe" });
  git("init", "-q"); fs.writeFileSync(path.join(repo, "kin.json"), kin("Bundled")); fs.writeFileSync(path.join(repo, "main.js"), "// v1\n".repeat(400)); fs.writeFileSync(path.join(repo, "screen", "index.html"), "<p>v1");
  git("add", "-A"); git("commit", "-qm", "one");
  fs.writeFileSync(path.join(repo, "main.js"), "// v1\n".repeat(400) + "// v2\n"); fs.writeFileSync(path.join(repo, "screen", "big.txt"), "x".repeat(70000)); git("add", "-A"); git("commit", "-qm", "two");
  git("gc", "-q", "--aggressive"); git("bundle", "create", path.join(tmp, "b.bundle"), "--all");
  ok("a git bundle (delta-packed) gives the newest commit's files", () => {
    const u = I.unpack(fs.readFileSync(path.join(tmp, "b.bundle")), false);
    const want = execFileSync("git", ["-C", repo, "ls-files"], { encoding: "utf8" }).trim().split("\n").sort();
    assert.deepEqual(u.files.map((f) => f.path).sort(), want);
    assert.equal(u.files.find((f) => f.path === "main.js").data.toString(), fs.readFileSync(path.join(repo, "main.js"), "utf8"));
  });
  ok("with the code archive missing, a backup falls back to its .bundle", () => {
    const { games } = fresh();
    const r = I.install(backup(entry("programs.json", programs(["Bundled", "bundled"])), entry("code/bundled.bundle", fs.readFileSync(path.join(tmp, "b.bundle")))), games, {});
    assert.equal(r.slug, "bundled"); assert.equal(r.fromBackup, "bundle"); assert(fs.existsSync(path.join(games, "bundled", "screen", "index.html")));
  });
  ok("a damaged archive falls back to the .bundle; a damaged bundle is a plain error", () => {
    const { games } = fresh(); const bun = fs.readFileSync(path.join(tmp, "b.bundle"));
    const r = I.install(backup(entry("programs.json", programs(["Bundled", "bundled"])), entry("code/bundled.tar.gz", Buffer.from("not an archive at all")), entry("code/bundled.bundle", bun)), games, {});
    assert.equal(r.fromBackup, "bundle");
    const cut = bun.subarray(0, bun.length - 400);
    assert.throws(() => I.install(backup(entry("programs.json", programs(["Bundled", "bundled"])), entry("code/bundled.bundle", cut)), fresh().games, {}), /bundle|damaged|can't be read/i);
  });
}

// the user's real export (RISK: Four Worlds)
const REAL = process.env.KIN_RISK_EXPORT || path.join(__dirname, "fixtures", "risk-export.gz");
if (fs.existsSync(REAL)) {
  ok("the real RISK: Four Worlds export installs: code, data, and the same code from its .bundle", () => {
    const { games, files } = fresh(); const buf = fs.readFileSync(REAL);
    const r = I.install(buf, games, { fileName: "risk-conquest-export.tar.gz" });
    assert.equal(r.name, "RISK: Four Worlds"); assert.equal(r.backup, true); assert(r.files > 100, String(r.files));
    for (const f of ["kin.json", "main.js", "room.js", "screen/index.html", "screen/engine.js"]) assert(fs.existsSync(path.join(games, r.slug, f)), f);
    assert.equal(r.report.level === "limited", false);
    assert(r.report.warnings.some((w) => /voice/.test(w)));
    imp(r, files);
    for (const f of ["save.json", "prefs.json", "record.json", "armory.json", "save-wd.json", "settings.json"]) assert(fs.existsSync(path.join(files, f)), f);
    assert(fs.readdirSync(path.join(files, "media")).length >= 1 && fs.readdirSync(path.join(files, "voice")).length >= 1);
    assert.equal(r.data.imported, r.data.found); assert.equal(r.data.failed, 0);
    // same again: everything already here is kept
    const r2 = I.install(buf, games, { replace: true }); imp(r2, files); assert.equal(r2.data.imported, 0); assert.equal(r2.data.kept, r2.data.found);
    // its .bundle holds the same files as its code archive
    const u = I.unpack(buf, true).files; const bun = u.find((f) => /\.bundle$/.test(f.path)), arc = u.find((f) => /\.tar\.gz$/.test(f.path));
    const a = I.unpack(arc.data, false).files, b = I.unpack(bun.data, false).files;
    assert.equal(b.length, a.length); const m = new Map(a.map((f) => [f.path, f.data])); for (const f of b) assert(m.get(f.path) && m.get(f.path).equals(f.data), f.path);
  });
} else console.log("SKIP real RISK export (no dev/fixtures/risk-export.gz)");

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`backup-import: ${pass} checks passed`);
