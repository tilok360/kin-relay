// Run: node --test test/   (engine unit tests, chat-play test with a fake kin CLI, and a short noisy simulation)
const test = require("node:test"), assert = require("node:assert");
const path = require("path"), fs = require("fs"), os = require("os"), { execFileSync } = require("child_process");
const E = require("../screen/engine.js");
const dir = path.join(__dirname, "..", "screen", "packs");
for (const f of fs.readdirSync(dir)) if (f.endsWith(".js")) require(path.join(dir, f));
const PACKS = globalThis.GW_PACKS;
const truthOf = (pool, ent) => (tid) => E.CODES[ent.vals[pool.tIndex.get(tid)]];
const honest = { Y: "yes", y: "probably", "?": "dont_know", m: "dont_know", n: "probably_not", N: "no" };
function playHonest(pool, ent, opts = {}) {
  const st = { cat: pool.cat, history: [], seed: opts.seed || 3 }, truth = truthOf(pool, ent);
  for (let i = 0; i < 90; i++) {
    const n = E.next(pool, st);
    if (n.type === "question") { let a = honest[truth(n.trait)]; if (opts.wrongAt === n.q && (a === "yes" || a === "no")) a = a === "yes" ? "no" : "yes"; E.answer(st, n.trait, a); }
    else if (n.type === "guess") { if (n.ent.id === ent.id) return { won: true, st, n }; E.guessResult(st, n.ent.id, false); }
    else if (n.type === "pick") { if (n.top5.some((x) => x.id === ent.id)) return { won: false, picked: true, st }; E.markPick(st); }
    else return { won: false, st };
  }
  return { won: false, st };
}

test("every pack decodes, has unique ids, licence and source", () => {
  for (const [id, p] of Object.entries(PACKS)) {
    assert.ok(p.licence && p.source, id + " licence/source");
    const keys = new Set(p.ents.map((e) => e[1])); assert.equal(keys.size, p.ents.length, id + " unique keys");
    for (const e of p.ents) { const v = E.decodeVals(e[3], p.traits.length); assert.equal(v.length, p.traits.length); assert.ok([...v].every((x) => x < 6)); }
    assert.ok(p.traits.some((t) => t[0] === "root.real"), id + " has shared root traits");
  }
});

test("a Yes answer raises candidates whose stored value is Yes", () => {
  const pool = E.buildPool(PACKS, "animals", E.emptyLearned());
  const ti = pool.tIndex.get("a.bird"), p0 = E.posterior(pool, []), p1 = E.posterior(pool, [{ t: "a.bird", a: "yes" }]);
  const mass = (p) => pool.ents.reduce((s, e, i) => s + (E.CODES[e.vals[ti]] === "Y" ? p[i] : 0), 0);
  assert.ok(mass(p1) > 0.8 && mass(p1) > 2 * mass(p0), `${mass(p0)} -> ${mass(p1)}`);
});

test("famous animals are found with honest answers", () => {
  const pool = E.buildPool(PACKS, "animals", E.emptyLearned());
  for (const name of ["Dog", "Penguin", "Octopus", "Giraffe", "Bee"]) assert.ok(playHonest(pool, E.findByName(pool, name)).won, name);
});

test("one flat-out wrong answer is survived (soft updates, nobody eliminated)", () => {
  const pool = E.buildPool(PACKS, "animals", E.emptyLearned());
  let won = 0; const names = ["Dog", "Penguin", "Octopus", "Giraffe", "Bee", "Shark", "Owl", "Frog", "Camel", "Koala"];
  for (const n of names) if (playHonest(pool, E.findByName(pool, n), { wrongAt: 2 }).won) won++;
  assert.ok(won >= 8, `won ${won}/10 with a wrong answer at question 2`);
});

test("undo gives back the same question", () => {
  const pool = E.buildPool(PACKS, "objects", E.emptyLearned());
  const st = { cat: "objects", history: [], seed: 9 };
  const a = E.next(pool, st); E.answer(st, a.trait, "yes"); E.next(pool, st); E.undo(st);
  assert.equal(E.next(pool, st).trait, a.trait);
});

test("checkpoint: a forced guess happens by question 20 even with no information", () => {
  const pool = E.buildPool(PACKS, "people", E.emptyLearned());
  const st = { cat: "people", history: [], seed: 1 }; let guessedAt = null;
  for (let i = 0; i < 40 && guessedAt == null; i++) { const n = E.next(pool, st); if (n.type === "guess") guessedAt = n.q; else E.answer(st, n.trait, "dont_know"); }
  assert.ok(guessedAt != null && guessedAt <= 20, "guessed at " + guessedAt);
});

test("guess threshold: confident guesses need about 80% (or 55% with a 4x lead)", () => {
  const pool = E.buildPool(PACKS, "animals", E.emptyLearned());
  const r = playHonest(pool, E.findByName(pool, "Penguin"));
  assert.ok(r.won && (r.n.forced || r.n.conf >= 55));
});

test("after 3 wrong guesses the top 5 is offered", () => {
  const pool = E.buildPool(PACKS, "animals", E.emptyLearned());
  const st = { cat: "animals", history: [], seed: 2 }; let picks = 0;
  for (let i = 0; i < 80 && !picks; i++) { const n = E.next(pool, st); if (n.type === "question") E.answer(st, n.trait, "dont_know"); else if (n.type === "guess") E.guessResult(st, n.ent.id, false); else if (n.type === "pick") { picks++; assert.equal(n.top5.length, 5); } }
  assert.equal(E.misses(st.history), 3); assert.equal(picks, 1);
});

test("learning from a loss: a new entity is added and found next time", () => {
  let L = E.emptyLearned();
  const hist = [{ t: "root.place", a: "no" }, { t: "root.object", a: "yes" }, { t: "o.elec", a: "yes" }, { t: "o.screen", a: "no" }, { t: "o.kitchen", a: "yes" }, { t: "o.noise", a: "yes" }, { t: "o.metal", a: "yes" }, { t: "o.heavy", a: "no" }];
  L = E.learnLoss(L, hist, { name: "Espresso grinder", pack: "objects", question: "Does it grind beans?", answer: "yes" }).learned;
  const pool = E.buildPool(PACKS, "objects", L);
  const ent = E.findByName(pool, "Espresso grinder"); assert.ok(ent);
  assert.ok(pool.traits.some((t) => t.q === "Does it grind beans?"));
  const st = { cat: "objects", history: [], seed: 5 }; let found = false;
  for (let i = 0; i < 60; i++) { const n = E.next(pool, st); if (n.type === "question") { const c = E.CODES[ent.vals[pool.tIndex.get(n.trait)]]; E.answer(st, n.trait, c === "?" ? "dont_know" : honest[c]); } else if (n.type === "guess") { if (n.ent.id === ent.id) { found = true; break; } E.guessResult(st, n.ent.id, false); } else if (n.type === "pick") { found = n.top5.some((x) => x.id === ent.id); break; } else break; }
  assert.ok(found);
});

test("wins nudge popularity and answer votes", () => {
  const pool = E.buildPool(PACKS, "animals", E.emptyLearned()), dog = E.findByName(pool, "Dog");
  const L = E.learnWin(E.emptyLearned(), dog.id, [{ t: "a.pet", a: "yes" }]);
  const pool2 = E.buildPool(PACKS, "animals", L), dog2 = E.findByName(pool2, "Dog");
  assert.ok(dog2.prior > dog.prior); assert.ok(pool2.over.size >= 1);
});

test("export / import round trip and merge", () => {
  let L = E.learnLoss(E.emptyLearned(), [], { name: "Test Thing", pack: "objects" }).learned;
  L = E.addMyKin(L, "Nova", { "mk.female": "yes", "mk.magic": "no" });
  const text = E.exportLearned(L), back = E.importLearned(E.emptyLearned(), text, false);
  assert.equal(back.added.length, 1); assert.equal(back.mykins[0].vals["mk.female"], "Y");
  const merged = E.importLearned(L, text, true); assert.equal(merged.added.length, 1);
  assert.throws(() => E.importLearned(L, '{"x":1}', true));
});

test("My Kins: the right Kin is guessed from the form answers", () => {
  let L = E.emptyLearned();
  const kinsDef = { Nova: { "mk.female": "Y", "mk.magic": "Y", "mk.fantasy": "Y", "mk.long": "Y" }, Rook: { "mk.female": "N", "mk.fighter": "Y", "mk.dark": "Y", "mk.serious": "Y" }, Juniper: { "mk.female": "Y", "mk.funny": "Y", "mk.modern": "Y", "mk.glasses": "Y" }, Ash: { "mk.female": "N", "mk.romantic": "Y", "mk.modern": "Y", "mk.tattoo": "Y" } };
  for (const [n, v] of Object.entries(kinsDef)) { const full = {}; for (const [id] of E.MYKIN_TRAITS) full[id] = v[id] || "N"; L = E.addMyKin(L, n, full); }
  const pool = E.buildPool(PACKS, "mykins", L);
  for (const n of Object.keys(kinsDef)) assert.ok(playHonest(pool, E.findByName(pool, n)).won, n);
});

test("chat play through main.js uses no Kin asks and learns the win", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gw-")), env = { ...process.env, GW_FAKE_DIR: tmp, PATH: path.join(__dirname, "fake-bin") + path.delimiter + process.env.PATH };
  const run = (action, input) => execFileSync(process.execPath, [path.join(__dirname, "..", "main.js")], { env, input: JSON.stringify({ trigger: "action", action, input, kin: "k1" }) });
  run("start_round", { category: "animals" });
  const pool = E.buildPool({ animals: PACKS.animals }, "animals", E.emptyLearned()), ent = E.findByName(pool, "Elephant");
  let won = false;
  for (let i = 0; i < 50 && !won; i++) {
    const g = JSON.parse(fs.readFileSync(path.join(tmp, "games", "k1.json")));
    if (g.stage === "question") run("answer_question", { answer: honest[E.CODES[ent.vals[pool.tIndex.get(g.question.trait)]]] });
    else if (g.stage === "guess") run("answer_question", { answer: g.guess.name === "Elephant" ? "yes" : "no" });
    else if (g.stage === "won") won = true;
    else break;
  }
  assert.ok(won, "won in chat");
  const ends = fs.readFileSync(path.join(tmp, "_ends.log"), "utf8"); assert.match(ends, /question 1/); assert.match(ends, /you guessed it, Elephant/);
  assert.ok(!fs.existsSync(path.join(tmp, "_asks.log")), "no kin ask calls");
  const brain = JSON.parse(fs.readFileSync(path.join(tmp, "brain.json"))); assert.ok(brain.plays["animals:elephant"] >= 1);
});

test("noisy simulation: every category finds most targets", () => {
  const { run } = require("./sim.js");
  for (const cat of ["people", "fictional", "animals", "objects", "places"]) { const r = run(cat, 25, 1); assert.ok(r.winRate + r.foundInTop5 >= 0.7, JSON.stringify(r)); }
});
