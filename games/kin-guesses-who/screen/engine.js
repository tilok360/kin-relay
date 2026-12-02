/* Milo the Mind Reader engine ("Milo the Mind Reader's brain").
   Pure JS, no network, no credits. Used by the screen (Solo + Kin mode), by main.js (chat play) and by the tests.
   - Candidates are weighted by a prior (popularity) and updated softly with Bayes for 5 answers.
   - The next question is the one with the lowest expected remaining entropy (highest information gain).
   - It guesses at ~80% confidence, or 55% with a clear lead; forced guesses at questions 20, 25 and 30;
     after 3 wrong guesses it shows its top 5. Nobody is ever ruled out completely, so a wrong answer can be survived.
   - Learning (local only): answer votes per entity/trait, new entities, new questions, popularity nudges. */
(function (root) {
  "use strict";
  const CODES = "Nn?myY", B36 = "0123456789abcdefghijklmnopqrstuvwxyz";
  const ANSWERS = ["yes", "probably", "dont_know", "probably_not", "no"];
  const ANSWER_LABEL = { yes: "Yes", probably: "Probably", dont_know: "Don't know", probably_not: "Probably not", no: "No" };
  // P(answer | stored value). Index order follows ANSWERS.
  const LIK = {
    Y: [0.78, 0.12, 0.04, 0.03, 0.03],
    y: [0.48, 0.26, 0.1, 0.1, 0.06],
    m: [0.18, 0.2, 0.24, 0.2, 0.18],
    "?": [0.2, 0.2, 0.2, 0.2, 0.2],
    n: [0.06, 0.1, 0.1, 0.26, 0.48],
    N: [0.03, 0.03, 0.04, 0.12, 0.78],
  };
  const LIKC = CODES.split("").map((c) => LIK[c]);           // by code index
  const LOGC = LIKC.map((r) => r.map(Math.log));
  const ANSWER_CODE = ["Y", "y", "?", "n", "N"];
  const VOTE_K = 4;            // Dirichlet weight of the stored value against learned votes
  const REJECT_LOG = Math.log(0.002);
  const MAX_Q = 30, CHECKPOINTS = [20, 25, 30], MISS_PICK = 3;
  const CATS = [
    { id: "anything", title: "Anything", blurb: "Any of the categories below, mixed together" },
    { id: "people", title: "Famous People" }, { id: "fictional", title: "Fictional Characters" }, { id: "animals", title: "Animals" },
    { id: "objects", title: "Objects & Foods" }, { id: "places", title: "Places" }, { id: "mykins", title: "My Kins", blurb: "Characters you add yourself" },
  ];
  const MYKIN_TRAITS = [
    ["mk.female", "Is this Kin female?"], ["mk.human", "Is this Kin human?"], ["mk.creature", "Is this Kin a creature, monster or magical being?"],
    ["mk.young", "Is this Kin under 30?"], ["mk.older", "Is this Kin older (over 50)?"], ["mk.dark", "Does this Kin have dark hair?"],
    ["mk.blonde", "Does this Kin have blonde hair?"], ["mk.red", "Does this Kin have red hair?"], ["mk.long", "Does this Kin have long hair?"],
    ["mk.glasses", "Does this Kin wear glasses?"], ["mk.tattoo", "Does this Kin have tattoos?"], ["mk.funny", "Is this Kin mostly funny or playful?"],
    ["mk.romantic", "Is this Kin a romantic partner?"], ["mk.friend", "Is this Kin a friend or companion (not romantic)?"], ["mk.serious", "Is this Kin serious or stern?"],
    ["mk.dark2", "Does this Kin have a dark or villainous side?"], ["mk.magic", "Does this Kin have magic or special powers?"], ["mk.fighter", "Is this Kin a warrior or fighter?"],
    ["mk.royal", "Is this Kin royalty or nobility?"], ["mk.job", "Does this Kin have an everyday job?"], ["mk.modern", "Does this Kin live in the modern world?"],
    ["mk.fantasy", "Does this Kin live in a fantasy or historical world?"], ["mk.book", "Is this Kin based on a book or film character?"], ["mk.helper", "Is this Kin a helper or assistant type?"],
  ];
  const ROOT_MYKIN = { "root.real": "m", "root.person": "y", "root.living": "y", "root.animal": "N", "root.place": "N", "root.eat": "N", "root.object": "N" };

  function rng(seed) { let a = (seed >>> 0) || 1; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const slug = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "x";
  const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

  function decodeVals(code, n) {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i += 2) {
      const x = B36.indexOf(code[i >> 1]); const v = x < 0 ? 14 : x;   // 14 = "?","?"
      out[i] = Math.floor(v / 6); if (i + 1 < n) out[i + 1] = v % 6;
    }
    return out;
  }

  function emptyLearned() { return { v: 2, votes: {}, plays: {}, added: [], traits: [], mykins: [], stats: {} }; }
  function cleanLearned(x) {
    const L = emptyLearned();
    if (!x || typeof x !== "object") return L;
    if (x.votes && typeof x.votes === "object") L.votes = x.votes;
    if (x.plays && typeof x.plays === "object") L.plays = x.plays;
    if (Array.isArray(x.added)) L.added = x.added.slice(-500);
    if (Array.isArray(x.traits)) L.traits = x.traits.slice(-200);
    if (Array.isArray(x.mykins)) L.mykins = x.mykins.slice(-200);
    if (x.stats && typeof x.stats === "object") L.stats = x.stats;
    return L;
  }

  // Build the candidate pool for a category from loaded packs + learned data.
  function buildPool(packs, cat, learned) {
    learned = cleanLearned(learned);
    const use = cat === "anything" ? Object.keys(packs).filter((k) => packs[k]) : [cat];
    const traits = [], tIndex = new Map();
    const addTrait = (id, q, pack) => { if (!tIndex.has(id)) { tIndex.set(id, traits.length); traits.push({ id, q, packs: new Set([pack]) }); } else traits[tIndex.get(id)].packs.add(pack); };
    const ents = [];
    for (const pid of use) {
      if (pid === "mykins") continue;
      const p = packs[pid]; if (!p) continue;
      p.traits.forEach(([id, q]) => addTrait(id, q, pid));
    }
    const wantMy = (cat === "mykins" || cat === "anything") && learned.mykins.length;
    if (wantMy) { Object.keys(ROOT_MYKIN).forEach((id) => addTrait(id, (packs.objects && packs.objects.traits.find((t) => t[0] === id) || [id, rootText(id)])[1], "mykins")); addTrait("sh.female", "Is it female?", "mykins"); addTrait("sh.human", "Is it human?", "mykins"); MYKIN_TRAITS.forEach(([id, q]) => addTrait(id, q, "mykins")); }
    for (const t of learned.traits) if (use.includes(t.pack) || (cat === "anything") || (cat === t.pack)) addTrait(t.id, t.q, t.pack);
    const T = traits.length, NIDX = CODES.indexOf("N"), UIDX = CODES.indexOf("?");
    const userTrait = new Map(learned.traits.map((t) => [t.id, t]));
    function mkEnt(name, key, prior, pack, setter, sub) {
      const vals = new Uint8Array(T).fill(NIDX);
      traits.forEach((t, i) => { if (t.packs.has(pack) && userTrait.has(t.id)) vals[i] = UIDX; });
      setter(vals);
      for (const t of learned.traits) { const i = tIndex.get(t.id); if (i != null && t.vals && t.vals[pack + ":" + key]) vals[i] = CODES.indexOf(t.vals[pack + ":" + key]); }
      const plays = learned.plays[pack + ":" + key] || 0;
      ents.push({ name, key, pack, sub: sub || "", prior: prior + 0.35 * Math.log(1 + plays), vals, id: pack + ":" + key });
    }
    for (const pid of use) {
      const p = packs[pid]; if (!p || pid === "mykins") continue;
      const map = p.traits.map(([id]) => tIndex.get(id));
      for (const e of p.ents) {
        const raw = decodeVals(e[3], p.traits.length);
        mkEnt(e[0], e[1], e[2], pid, (vals) => { for (let j = 0; j < raw.length; j++) vals[map[j]] = raw[j]; }, e[4]);
      }
      for (const a of learned.added) if (a.pack === pid) {
        mkEnt(a.n, a.k, 4.6, pid, (vals) => { traits.forEach((t, i) => { if (t.packs.has(pid)) vals[i] = UIDX; }); for (const [tid, c] of Object.entries(a.vals || {})) { const i = tIndex.get(tid); if (i != null && CODES.includes(c)) vals[i] = CODES.indexOf(c); } });
      }
    }
    if (wantMy) for (const k of learned.mykins) {
      mkEnt(k.n, k.k || slug(k.n), 5, "mykins", (vals) => {
        for (const [id, c] of Object.entries(ROOT_MYKIN)) vals[tIndex.get(id)] = CODES.indexOf(c);
        const f = k.vals || {};
        for (const [id] of MYKIN_TRAITS) { const i = tIndex.get(id); vals[i] = CODES.indexOf(CODES.includes(f[id]) ? f[id] : "?"); }
        vals[tIndex.get("sh.female")] = vals[tIndex.get("mk.female")]; vals[tIndex.get("sh.human")] = vals[tIndex.get("mk.human")];
      });
    }
    // dedupe entities by id (learned additions may repeat a pack entity)
    const seen = new Set(); const uniq = [];
    for (const e of ents) { if (seen.has(e.id)) continue; seen.add(e.id); uniq.push(e); }
    // learned vote overrides: per entity, per trait, a 5-number distribution
    const over = new Map();
    uniq.forEach((e, ei) => {
      const v = learned.votes[e.id]; if (!v) return;
      for (const [tid, c] of Object.entries(v)) {
        const ti = tIndex.get(tid); if (ti == null || !Array.isArray(c)) continue;
        const base = LIKC[e.vals[ti]], n = c.reduce((s, x) => s + (+x || 0), 0); if (!n) continue;
        over.set(ei * T + ti, base.map((b, a) => (b * VOTE_K + (+c[a] || 0)) / (VOTE_K + n)));
      }
    });
    return { cat, traits, tIndex, ents: uniq, over, T };
  }
  function rootText(id) { return { "root.real": "Is it real (not made up)?", "root.person": "Is it a person?", "root.living": "Is it a living thing (person, animal or plant)?", "root.animal": "Is it an animal?", "root.place": "Is it a place?", "root.eat": "Is it something you eat or drink?", "root.object": "Is it a man-made object?" }[id] || id; }

  const lik = (pool, ei, ti, a) => { const o = pool.over.get(ei * pool.T + ti); return o ? o[a] : LIKC[pool.ents[ei].vals[ti]][a]; };

  // Posterior over entities after a history of answers and rejected guesses.
  function posterior(pool, history) {
    const N = pool.ents.length, lw = new Float64Array(N);
    for (let i = 0; i < N; i++) lw[i] = pool.ents[i].prior;
    for (const h of history) {
      if (h.t != null) {
        const ti = pool.tIndex.get(h.t); if (ti == null) continue; const a = ANSWERS.indexOf(h.a); if (a < 0) continue;
        for (let i = 0; i < N; i++) { const o = pool.over.get(i * pool.T + ti); lw[i] += o ? Math.log(o[a]) : LOGC[pool.ents[i].vals[ti]][a]; }
      } else if (h.hunch) {
        const f = Math.log(Math.max(0.01, Math.min(50, +h.f || 1)));
        for (let i = 0; i < N; i++) if (pool.ents[i].id === h.hunch) lw[i] += f;
      } else if (h.guess && h.ok === false) {
        for (let i = 0; i < N; i++) if (pool.ents[i].id === h.guess) lw[i] += REJECT_LOG;
      }
    }
    let m = -Infinity; for (let i = 0; i < N; i++) if (lw[i] > m) m = lw[i];
    let s = 0; const p = new Float64Array(N); for (let i = 0; i < N; i++) { p[i] = Math.exp(lw[i] - m); s += p[i]; }
    for (let i = 0; i < N; i++) p[i] /= s;
    return p;
  }

  function ranked(pool, p, exclude) {
    const idx = []; for (let i = 0; i < p.length; i++) if (!exclude || !exclude.has(pool.ents[i].id)) idx.push(i);
    idx.sort((a, b) => p[b] - p[a]); return idx;
  }

  // Pick the most informative unasked question.
  function pickQuestion(pool, p, asked, rand) {
    const order = ranked(pool, p);
    const cand = []; let mass = 0;
    for (const i of order) { cand.push(i); mass += p[i]; if ((mass > 0.9995 && cand.length >= 40) || cand.length >= 700) break; }
    const scored = [];
    for (let ti = 0; ti < pool.T; ti++) {
      if (asked.has(pool.traits[ti].id)) continue;
      let eh = 0, first = -1, same = true;
      const S = [0, 0, 0, 0, 0], Q = [0, 0, 0, 0, 0];
      for (const i of cand) {
        const pi = p[i] / mass; if (pi <= 0) continue;
        const v = pool.ents[i].vals[ti]; if (first < 0) first = v; else if (v !== first) same = false;
        const o = pool.over.get(i * pool.T + ti); if (o) same = false;
        for (let a = 0; a < 5; a++) { const w = pi * (o ? o[a] : LIKC[v][a]); S[a] += w; if (w > 0) Q[a] += w * Math.log(w); }
      }
      if (same) continue;
      for (let a = 0; a < 5; a++) if (S[a] > 0) eh += S[a] * Math.log(S[a]) - Q[a];
      scored.push([eh, ti]);
    }
    if (!scored.length) return null;
    scored.sort((a, b) => a[0] - b[0]);
    const best = scored[0][0], near = scored.filter((s) => s[0] - best < 0.025).slice(0, 3);
    const pick = near[Math.floor((rand ? rand() : Math.random()) * near.length)] || scored[0];
    return pool.traits[pick[1]];
  }

  const qCount = (h) => h.filter((x) => x.t != null).length;
  const misses = (h) => h.filter((x) => x.guess && x.ok === false).length;

  // Decide the next step for a game state { cat, history, seed }.
  function next(pool, state) {
    const h = state.history || [];
    const p = posterior(pool, h);
    const rejected = new Set(h.filter((x) => x.guess).map((x) => x.guess));
    const order = ranked(pool, p, rejected);
    const q = qCount(h), miss = misses(h), last = h[h.length - 1];
    const top = order[0], p1 = top != null ? p[top] : 0, p2 = order[1] != null ? p[order[1]] : 0;
    const conf = Math.round(p1 * 100);
    const top5 = order.slice(0, 5).map((i) => ({ id: pool.ents[i].id, name: pool.ents[i].name, p: p[i], pack: pool.ents[i].pack }));
    const lastIsGuess = last && last.guess;
    const picked = h.filter((x) => x.pick).length;
    if (top == null) return { type: "lost", conf: 0, top5 };
    if (miss >= MISS_PICK && picked === 0 && lastIsGuess) return { type: "pick", conf, top5, q };
    if (q >= MAX_Q && lastIsGuess && last.ok === false) return picked < 2 ? { type: "pick", conf, top5, q, final: true } : { type: "lost", conf, top5, q };
    const ent = pool.ents[top];
    const guessNow = !lastIsGuess && (
      (q >= 3 && (p1 >= 0.8 || (p1 >= 0.55 && p1 >= 4 * p2))) ||
      CHECKPOINTS.includes(q) && !h.some((x) => x.guess && x.atQ === q) ||
      q >= MAX_Q);
    if (guessNow) return { type: "guess", ent: { id: ent.id, name: ent.name, pack: ent.pack, key: ent.key }, conf, top5, q, forced: !(p1 >= 0.8 || (p1 >= 0.55 && p1 >= 4 * p2)) };
    const asked = new Set(h.filter((x) => x.t != null).map((x) => x.t));
    const rand = rng((state.seed || 1) + q * 7919 + miss * 104729);
    const t = pickQuestion(pool, p, asked, rand);
    if (!t) return { type: "guess", ent: { id: ent.id, name: ent.name, pack: ent.pack, key: ent.key }, conf, top5, q, forced: true };
    return { type: "question", trait: t.id, text: t.q, conf, top5, q: q + 1 };
  }

  // ---- history helpers
  const answer = (state, traitId, a) => { state.history.push({ t: traitId, a }); return state; };
  const guessResult = (state, entId, ok) => { state.history.push({ guess: entId, ok: !!ok, atQ: qCount(state.history) }); return state; };
  const markPick = (state) => { state.history.push({ pick: true, atQ: qCount(state.history) }); return state; };
  const undo = (state) => { state.history.pop(); return state; };

  // ---- learning
  function vote(learned, entId, history) {
    const v = (learned.votes[entId] = learned.votes[entId] || {});
    for (const h of history) if (h.t != null) {
      const a = ANSWERS.indexOf(h.a); if (a < 0 || h.a === "dont_know") continue;
      const c = (v[h.t] = Array.isArray(v[h.t]) ? v[h.t] : [0, 0, 0, 0, 0]);
      if (c.reduce((s, x) => s + x, 0) < 30) c[a] += 1;
    }
  }
  function learnWin(learned, entId, history) {
    learned = cleanLearned(learned); vote(learned, entId, history);
    learned.plays[entId] = (learned.plays[entId] || 0) + 1;
    return learned;
  }
  // The person tells us who it was: an existing entity id, or a new name (+ which pack).
  function learnLoss(learned, history, opts) {
    learned = cleanLearned(learned);
    let id = opts.entId;
    if (!id && opts.name) {
      const pack = opts.pack || "objects", key = slug(opts.name);
      id = pack + ":" + key;
      if (pack === "mykins") {
        if (!learned.mykins.some((k) => (k.k || slug(k.n)) === key)) learned.mykins.push({ n: String(opts.name).slice(0, 80), k: key, vals: {} });
      } else if (!learned.added.some((a) => a.pack === pack && a.k === key)) {
        const vals = {};
        for (const h of history) if (h.t != null) { const a = ANSWERS.indexOf(h.a); if (a >= 0) vals[h.t] = ANSWER_CODE[a]; }
        learned.added.push({ pack, n: String(opts.name).slice(0, 80), k: key, vals, at: new Date().toISOString() });
      }
    }
    if (id) { vote(learned, id, history); learned.plays[id] = (learned.plays[id] || 0) + 1; }
    if (id && opts.question && opts.answer) {
      const q = String(opts.question).trim().slice(0, 140);
      if (q) {
        const pack = id.split(":")[0], tid = "u." + slug(q).slice(0, 40);
        let t = learned.traits.find((x) => x.id === tid);
        if (!t) { t = { id: tid, q: /\?$/.test(q) ? q : q + "?", pack, vals: {} }; learned.traits.push(t); }
        t.vals[id] = ANSWER_CODE[Math.max(0, ANSWERS.indexOf(opts.answer))];
        if (opts.otherId && opts.otherAnswer) t.vals[opts.otherId] = ANSWER_CODE[Math.max(0, ANSWERS.indexOf(opts.otherAnswer))];
      }
    }
    return { learned, id };
  }
  function addMyKin(learned, name, vals) {
    learned = cleanLearned(learned);
    const k = slug(name), clean = {};
    for (const [id] of MYKIN_TRAITS) { const a = vals && vals[id]; clean[id] = ANSWERS.includes(a) ? ANSWER_CODE[ANSWERS.indexOf(a)] : (CODES.includes(a) ? a : "?"); }
    learned.mykins = learned.mykins.filter((x) => (x.k || slug(x.n)) !== k);
    learned.mykins.push({ n: String(name).trim().slice(0, 80), k, vals: clean });
    return learned;
  }
  function exportLearned(learned) { return JSON.stringify({ app: "kin-guesses-who", kind: "learned", ...cleanLearned(learned), exportedAt: new Date().toISOString() }, null, 1); }
  function importLearned(current, text, merge) {
    let x; try { x = typeof text === "string" ? JSON.parse(text) : text; } catch { throw new Error("That file isn't valid JSON."); }
    if (!x || x.app !== "kin-guesses-who") throw new Error("That file isn't a Milo the Mind Reader brain export.");
    const inc = cleanLearned(x);
    if (!merge) return inc;
    const L = cleanLearned(current);
    for (const [e, tv] of Object.entries(inc.votes)) { const d = (L.votes[e] = L.votes[e] || {}); for (const [t, c] of Object.entries(tv)) { const o = d[t] || [0, 0, 0, 0, 0]; d[t] = o.map((v, i) => Math.min(30, v + (+c[i] || 0))); } }
    for (const [e, n] of Object.entries(inc.plays)) L.plays[e] = Math.max(L.plays[e] || 0, +n || 0);
    for (const a of inc.added) if (!L.added.some((b) => b.pack === a.pack && b.k === a.k)) L.added.push(a);
    for (const t of inc.traits) { const o = L.traits.find((x) => x.id === t.id); if (!o) L.traits.push(t); else Object.assign(o.vals, t.vals || {}); }
    for (const k of inc.mykins) if (!L.mykins.some((m) => m.k === k.k)) L.mykins.push(k);
    return L;
  }
  function search(pool, text, limit) {
    const n = norm(text); if (!n) return [];
    const out = [];
    for (const e of pool.ents) { const m = norm(e.name); const at = m.indexOf(n); if (at >= 0) out.push([at === 0 ? 0 : 1, -e.prior, e]); }
    out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return out.slice(0, limit || 8).map((x) => ({ id: x[2].id, name: x[2].name, pack: x[2].pack }));
  }
  function findByName(pool, name) { const n = norm(name); return pool.ents.find((e) => norm(e.name) === n) || null; }
  function nudge(state, entId, factor) { state.history.push({ hunch: entId, f: factor }); return state; }

  const api = { CODES, ANSWERS, ANSWER_LABEL, ANSWER_CODE, LIK, MAX_Q, CHECKPOINTS, MISS_PICK, CATS, MYKIN_TRAITS, rng, slug, norm, decodeVals, emptyLearned, cleanLearned,
    buildPool, posterior, ranked, pickQuestion, next, answer, guessResult, markPick, undo, learnWin, learnLoss, addMyKin, exportLearned, importLearned, search, findByName, nudge, qCount, misses };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.GWEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
