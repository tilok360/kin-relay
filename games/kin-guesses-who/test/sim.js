// Simulates games against random targets with noisy answers. Usage: node test/sim.js [gamesPerCategory] [wrongAnswers]
const path = require("path"), fs = require("fs");
const E = require("../screen/engine.js");
const dir = path.join(__dirname, "..", "screen", "packs");
for (const f of fs.readdirSync(dir)) if (f.endsWith(".js")) require(path.join(dir, f));
const PACKS = globalThis.GW_PACKS;
// How a person answers, given the stored value (independent of the engine's own table, and noisier).
const HUMAN = { Y: [0.84, 0.08, 0.03, 0.02, 0.03], y: [0.45, 0.28, 0.1, 0.1, 0.07], m: [0.2, 0.2, 0.2, 0.2, 0.2], "?": [0.18, 0.12, 0.4, 0.12, 0.18], n: [0.07, 0.1, 0.1, 0.28, 0.45], N: [0.03, 0.02, 0.03, 0.08, 0.84] };
function sample(dist, r) { let x = r(), c = 0; for (let i = 0; i < 5; i++) { c += dist[i]; if (x < c) return i; } return 4; }
function play(pool, target, seed, wrong) {
  const r = E.rng(seed * 31 + 7); const st = { cat: pool.cat, history: [], seed };
  const ti = new Map(pool.traits.map((t, i) => [t.id, i]));
  const wrongAt = new Set(); while (wrongAt.size < wrong) wrongAt.add(1 + Math.floor(r() * 12));
  for (let step = 0; step < 80; step++) {
    const n = E.next(pool, st);
    if (n.type === "question") {
      const code = E.CODES[target.vals[ti.get(n.trait)]];
      let a = sample(HUMAN[code], r);
      if (wrongAt.has(n.q) && (code === "Y" || code === "N")) a = code === "Y" ? 4 : 0;   // a flat-out wrong answer
      E.answer(st, n.trait, E.ANSWERS[a]);
    } else if (n.type === "guess") {
      if (n.ent.id === target.id) return { win: true, q: E.qCount(st.history), misses: E.misses(st.history) };
      E.guessResult(st, n.ent.id, false);
    } else if (n.type === "pick") {
      if (n.top5.some((x) => x.id === target.id)) return { win: false, pick: true, q: E.qCount(st.history) };
      E.markPick(st);
    } else return { win: false, q: E.qCount(st.history) };
  }
  return { win: false, q: E.qCount(st.history) };
}
function run(cat, games, wrong) {
  const pool = E.buildPool(PACKS, cat, E.emptyLearned());
  const r = E.rng(12345 + cat.length);
  let wins = 0, picks = 0, qsum = 0, miss = 0, t0 = Date.now();
  for (let g = 0; g < games; g++) {
    const target = pool.ents[Math.floor(r() * pool.ents.length)];
    const res = play(pool, target, g + 1, wrong);
    if (res.win) { wins++; qsum += res.q; miss += res.misses; } else if (res.pick) picks++;
  }
  return { cat, entities: pool.ents.length, traits: pool.traits.length, games, wrongAnswers: wrong, winRate: +(wins / games).toFixed(3), foundInTop5: +(picks / games).toFixed(3),
    avgQuestionsWhenWon: +(qsum / Math.max(1, wins)).toFixed(1), avgWrongGuessesWhenWon: +(miss / Math.max(1, wins)).toFixed(2), msPerGame: Math.round((Date.now() - t0) / games) };
}
if (require.main === module) {
  const games = +process.argv[2] || 200, wrong = +(process.argv[3] || 0);
  const out = [];
  for (const cat of ["people", "fictional", "animals", "objects", "places", "anything"]) { const r = run(cat, games, wrong); out.push(r); console.log(JSON.stringify(r)); }
  if (process.argv[4]) fs.writeFileSync(process.argv[4], JSON.stringify(out, null, 1));
}
module.exports = { run, play };
