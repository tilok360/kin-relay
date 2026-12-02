/* Milo the Mind Reader screen. Solo (free): everything runs here, no Kin request, no app run.
   With my Kin: the engine still thinks; the Kin only voices lines (about 3 requests a round by default). */
(function () {
  "use strict";
  const E = window.GWEngine, ART = window.GWArt;
  const $ = (id) => document.getElementById(id);
  const app = $("app");
  const h = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v; else if (k === "html") n.innerHTML = v; else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
    return n;
  };

  // ---------- the page around the screen
  let seq = 0; const waiting = {};
  function send(msg, ms) {
    const id = "m" + (++seq); msg.id = id;
    return new Promise((res) => { waiting[id] = res; parent.postMessage(msg, "*"); setTimeout(() => { if (waiting[id]) { delete waiting[id]; res(null); } }, ms || 10000); });
  }
  const read = async (p) => { const m = await send({ kin: "files.read", path: p }); try { return m && m.body ? JSON.parse(m.body) : null; } catch { return null; } };
  const write = (p, o) => send({ kin: "files.write", path: p, body: JSON.stringify(o) });
  const ask = async (q) => { const m = await send({ kin: "ask", question: q.slice(0, 7900) }, 40000); return m && m.ok && m.text ? String(m.text).trim() : null; };
  const action = (name, input) => send({ kin: "action", name, input: input || {} }, 60000);
  let kins = [], current = null;
  addEventListener("message", (e) => {
    const d = e.data || {};
    if (d.id && waiting[d.id]) { const f = waiting[d.id]; delete waiting[d.id]; f(d); }
    if (d.kin === "kins") { kins = Array.isArray(d.kins) ? d.kins : []; current = (typeof d.current === "string" && kins.find((k) => k.id === d.current)) || kins[0] || null; if (view === "home") render(); }
  });

  // ---------- state
  let settings = { mode: "solo", voice: "moments", cat: "anything", sound: true };
  let brain = E.emptyLearned(), stats = { played: 0, won: 0, byCat: {}, streak: 0, best: 0, fastest: null };
  let view = "home", game = null, pool = null, step = null, kinLine = "", kinAsks = 0, busy = false, hunchUsed = false, firstGuessVoiced = false, endInfo = null;
  const packs = {};
  const PACK_IDS = ["people", "fictional", "animals", "objects", "places"];
  function loadPack(id) {
    if ((globalThis.GW_PACKS || {})[id]) return Promise.resolve(globalThis.GW_PACKS[id]);
    return new Promise((res, rej) => { const s = document.createElement("script"); s.src = `packs/${id}.js`; s.onload = () => res(globalThis.GW_PACKS[id]); s.onerror = () => rej(new Error("Couldn't load the " + id + " pack.")); document.head.append(s); });
  }
  async function packsFor(cat) {
    const ids = cat === "anything" ? PACK_IDS : PACK_IDS.filter((p) => p === cat);
    for (const id of ids) packs[id] = await loadPack(id);
    const out = {}; ids.forEach((id) => (out[id] = packs[id])); return out;
  }
  const saveBrain = () => write("brain.json", brain);
  const saveStats = () => write("stats.json", stats);
  const saveSettings = () => write("settings.json", settings);
  const catInfo = (id) => E.CATS.find((c) => c.id === id) || E.CATS[0];
  const NOUN = { anything: "anything", people: "a famous person", fictional: "a fictional character", animals: "an animal", objects: "an object or a food", places: "a place", mykins: "one of your Kins" };
  const BLURB = { people: "Real public figures, past and present", fictional: "Books, films, TV, games, anime, cartoons, legends", animals: "Pets, wildlife, sea life, bugs, dinosaurs", objects: "Things around you and things you eat or drink", places: "Countries, cities, landmarks, natural wonders", mykins: "Characters you add yourself", anything: "Every category mixed together" };
  const kinName = () => (current && current.name) || "Your Kin";
  const kinMode = () => settings.mode === "kin" && current;

  // ---------- sound (Web Audio, made on the spot)
  let ac = null;
  function tone(freqs, dur, type) {
    if (!settings.sound) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const t = ac.currentTime;
      freqs.forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type || "sine"; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + i * dur); g.gain.exponentialRampToValueAtTime(0.12, t + i * dur + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + (i + 1) * dur + 0.15); o.connect(g).connect(ac.destination); o.start(t + i * dur); o.stop(t + (i + 1) * dur + 0.2); });
    } catch {}
  }
  const sfx = { tap: () => tone([660], 0.05, "triangle"), guess: () => tone([523, 659, 784], 0.09), win: () => tone([523, 659, 784, 1047], 0.11), miss: () => tone([392, 311], 0.12, "triangle"), lose: () => tone([440, 349, 262], 0.16, "triangle") };

  function toast(t) { const n = $("toast"); n.textContent = t; n.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => n.classList.remove("show"), 2600); }

  // ---------- views
  function header() {
    return h("header", null,
      h("div", { class: "brand" }, h("strong", null, "Milo the Mind Reader"), h("span", null, "Think of something. A built-in engine asks yes/no questions until it guesses.")),
      kinMode() ? h("span", { class: "pill cost", title: "Each Kin line is one Kin request and uses credits" }, `With ${kinName()} · uses credits`) : h("span", { class: "pill free" }, "Solo · Free, no credits"));
  }
  function render() {
    app.replaceChildren(header());
    ({ home: homeView, game: gameView, end: endView, mykins: myKinsView, brain: brainView, help: helpView }[view] || homeView)();
    const f = app.querySelector("[data-focus]"); if (f) f.focus({ preventScroll: true });
  }
  function homeView() {
    const hero = h("section", { class: "card hero" },
      h("div", { html: ART.milo("idle") }),
      h("div", null, h("div", { class: "eyebrow" }, "Milo the Mind Reader"), h("h1", null, "I can guess what you're thinking."),
        h("p", null, "Pick a category, think of something, and answer my questions with Yes, Probably, Don't know, Probably not or No. Wrong answers happen; I can cope.")));
    const modes = h("section", { class: "card" }, h("h2", null, "How to play"),
      h("div", { class: "seg", role: "group", "aria-label": "Mode" },
        h("button", { "aria-pressed": String(settings.mode === "solo"), onclick: () => { settings.mode = "solo"; saveSettings(); render(); } }, "Solo · Free, no credits"),
        h("button", { "aria-pressed": String(settings.mode === "kin"), disabled: !current, title: current ? "" : "Open the game from a chat with a Kin to play with it", onclick: () => { settings.mode = "kin"; saveSettings(); render(); } }, current ? `With ${kinName()} · uses credits` : "With my Kin (open from a chat)")),
      settings.mode === "kin" && current ? h("div", { style: "margin-top:10px" },
        h("div", { class: "muted tiny" }, "Milo still picks every question. Your Kin only speaks, and each line is one Kin request:"),
        h("div", { class: "seg", role: "group", "aria-label": "How much your Kin talks", style: "margin-top:6px" },
          ...[["moments", "Big moments (about 3 a round)"], ["every", "Every question (about 15–25)"], ["quiet", "Quiet (0)"]].map(([v, t]) => h("button", { class: "small", "aria-pressed": String(settings.voice === v), onclick: () => { settings.voice = v; saveSettings(); render(); } }, t)))) : null);
    const cats = h("section", { class: "card" }, h("h2", null, "Category"),
      h("div", { class: "cats", role: "group", "aria-label": "Category" }, ...E.CATS.map((c) => {
        const n = c.id === "mykins" ? brain.mykins.length : null;
        return h("button", { class: "cat", "aria-pressed": String(settings.cat === c.id), onclick: () => { settings.cat = c.id; saveSettings(); render(); } },
          h("div", { class: "ic", "aria-hidden": "true" }, ART.ICONS[c.id]), h("b", null, c.title), h("span", null, c.id === "mykins" ? (n ? `${n} added by you` : "Add your Kins first") : BLURB[c.id]));
      })),
      h("div", { class: "row end", style: "margin-top:14px" },
        h("button", { class: "ghost", onclick: () => { view = "help"; render(); } }, "How it works"),
        h("button", { class: "ghost", onclick: () => { view = "mykins"; render(); } }, "My Kins"),
        h("button", { class: "ghost", onclick: () => { view = "brain"; render(); } }, "Milo's memory"),
        h("button", { class: "primary", "data-focus": true, onclick: startGame, disabled: settings.cat === "mykins" && !brain.mykins.length }, "Play")));
    const st = h("section", { class: "card" }, h("h2", null, "Your record"), h("div", { class: "stats" },
      stat("Rounds", stats.played), stat("Milo wins", stats.won), stat("You stumped it", stats.played - stats.won), stat("Fastest win", stats.fastest ? stats.fastest + " Q" : "—")),
      h("div", { class: "row", style: "margin-top:8px" }, h("button", { class: "small ghost", onclick: () => { settings.sound = !settings.sound; saveSettings(); render(); } }, settings.sound ? "Sound: on" : "Sound: off")));
    app.append(hero, modes, cats, st, h("div", { class: "footer" }, "Data: Wikidata (CC0) and original trait tables. Characters and art are original. Fan-made; not affiliated with Kindroid or any franchise."));
  }
  const stat = (t, v) => h("div", { class: "stat" }, h("b", null, String(v)), h("span", { class: "muted tiny" }, t));

  async function startGame() {
    if (busy) return; busy = true;
    try {
      const cat = settings.cat;
      app.querySelector(".primary").textContent = "Booting up…";
      const p = await packsFor(cat);
      pool = E.buildPool(p, cat, brain);
      if (!pool.ents.length) throw new Error("Nothing to guess in this category yet.");
      game = { cat, history: [], seed: (Math.random() * 1e9) | 0, startedAt: Date.now() };
      kinLine = ""; kinAsks = 0; hunchUsed = false; firstGuessVoiced = false; endInfo = null;
      advance(); view = "game"; render();
      if (kinMode() && settings.voice !== "quiet") voice(`We're starting Milo the Mind Reader on the game screen. Your person is thinking of ${NOUN[cat]}. A built-in engine will pick every yes/no question; you only speak. In one or two short lines, in your own voice, invite them to think of one. Don't ask a question yet.`);
    } catch (e) { toast(e.message || String(e)); } finally { busy = false; }
  }
  function advance() {
    step = E.next(pool, game);
    if (step.type !== "guess") return;
    sfx.guess();
    if (kinMode() && settings.voice !== "quiet" && (settings.voice === "every" || !firstGuessVoiced)) {
      firstGuessVoiced = true; kinLine = "";
      voice(`In Milo the Mind Reader you're about to guess that your person is thinking of "${step.ent.name}". Say your guess in one short, playful line in your own voice.`);
    }
  }

  async function voice(prompt) {
    kinAsks++; const mine = kinAsks;
    const t = await ask(prompt + " Reply with only what you'd say, no stage directions longer than a few words.");
    if (t && mine === kinAsks) { kinLine = t.slice(0, 400); if (view === "game" || view === "end") render(); }
  }

  function gameView() {
    const cat = catInfo(game.cat), q = E.qCount(game.history), conf = step.conf || 0;
    const mood = step.type === "guess" ? "sure" : (game.history.length && game.history[game.history.length - 1].ok === false) ? "oops" : conf > 45 ? "sure" : "think";
    const top = h("div", { class: "top" },
      h("span", { class: "pill" }, ART.ICONS[game.cat] + " " + cat.title),
      h("span", null, step.type === "question" ? `Question ${step.q} of ${E.MAX_Q}` : `${q} questions`),
      h("div", { class: "meter", role: "meter", "aria-label": "How sure Milo is", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(conf) }, h("i", { style: `width:${Math.max(3, conf)}%` })),
      h("span", null, `${conf}% sure`),
      kinMode() && settings.voice !== "quiet" ? h("span", { class: "pill", title: "Kin requests used this round" }, `${kinAsks} Kin line${kinAsks === 1 ? "" : "s"}`) : null);
    let body;
    if (step.type === "question") {
      const answers = E.ANSWERS.map((a, i) => h("button", { class: a === "yes" ? "a-yes" : a === "no" ? "a-no" : "", "data-focus": i === 0 ? true : null, onclick: () => reply(a), "aria-keyshortcuts": String(i + 1) }, E.ANSWER_LABEL[a], h("kbd", null, String(i + 1))));
      body = h("div", null, h("div", { class: "eyebrow" }, "Milo asks"), h("div", { class: "qtext", id: "qtext" }, step.text),
        kinLine ? h("div", { class: "bubble" }, h("b", null, kinName() + ": "), kinLine) : null,
        h("div", { class: "answers", role: "group", "aria-label": "Your answer" }, answers));
    } else if (step.type === "guess") {
      body = h("div", { class: "guesscard" }, h("div", { class: "eyebrow" }, step.forced ? "Time for a guess" : "I've got it"), h("div", { class: "muted" }, "Are you thinking of…"),
        h("div", { class: "name" }, step.ent.name), kinLine ? h("div", { class: "bubble" }, h("b", null, kinName() + ": "), kinLine) : null,
        h("div", { class: "row", style: "justify-content:center;margin-top:12px" },
          h("button", { class: "primary", "data-focus": true, onclick: () => guessAnswer(true), "aria-keyshortcuts": "Y" }, "Yes, that's it! (Y)"),
          h("button", { onclick: () => guessAnswer(false), "aria-keyshortcuts": "N" }, "No (N)")));
    } else if (step.type === "pick") {
      body = h("div", null, h("div", { class: "eyebrow" }, step.final ? "Last chance" : "I'm torn"), h("h2", null, "Is it one of these?"),
        h("div", { class: "list" }, ...step.top5.map((x, i) => h("button", { "data-focus": i === 0 ? true : null, onclick: () => pickOne(x) }, h("span", null, x.name), h("span", { class: "muted tiny" }, Math.round(x.p * 100) + "%"))),
          h("button", { class: "ghost", onclick: () => pickNone() }, step.final ? "None of these" : "None of these, keep asking")));
    } else { finish(false); return; }
    const tools = h("div", { class: "row", style: "margin-top:14px" },
      h("button", { class: "small ghost", onclick: undo, disabled: !game.history.length, "aria-keyshortcuts": "U" }, "↶ Undo (U)"),
      kinMode() && !hunchUsed && q >= 10 && conf < 25 ? h("button", { class: "small", onclick: hunch, title: "One Kin request" }, `Ask ${kinName()} for a hunch`) : null,
      h("span", { style: "flex:1" }),
      h("button", { class: "small ghost", onclick: () => finish(false, true) }, "Give up"));
    app.append(h("section", { class: "card" }, top, h("div", { class: "stage" }, h("div", { html: ART.milo(mood) }), body), tools));
  }

  function reply(a) {
    if (step.type !== "question") return;
    sfx.tap(); E.answer(game, step.trait, a); advance();
    if (kinMode() && settings.voice === "every" && step.type === "question") { kinLine = ""; voice(`In Milo the Mind Reader, ask your person this yes/no question in your own words, in one short line, keeping its meaning exactly: "${step.text}"`); }
    render();
  }
  function guessAnswer(ok) {
    if (step.type !== "guess") return;
    E.guessResult(game, step.ent.id, ok);
    if (ok) { finish(true); return; }
    sfx.miss(); advance(); render();
  }
  function pickOne(x) { E.guessResult(game, x.id, true); finish(true, false, x); }
  function pickNone() { E.markPick(game); if (step.final || E.qCount(game.history) >= E.MAX_Q) { finish(false); return; } advance(); render(); }
  function undo() {
    if (!game.history.length) return;
    E.undo(game); const keep = firstGuessVoiced; firstGuessVoiced = true; advance(); firstGuessVoiced = keep; kinLine = ""; render();
  }
  async function hunch() {
    hunchUsed = true; render();
    const qa = game.history.filter((x) => x.t != null).map((x) => `${(pool.traits[pool.tIndex.get(x.t)] || {}).q} ${E.ANSWER_LABEL[x.a]}`).join("; ");
    const top = step.top5.map((x) => x.name).join(", ");
    kinAsks++;
    const t = await ask(`We're playing 20 questions. My person is thinking of ${NOUN[game.cat]}. Answers so far: ${qa}. The game's best candidates: ${top}. What's your hunch? Reply with only one name (it may be outside that list), or "none".`);
    const name = (t || "").replace(/^["'\s]+|["'.!\s]+$/g, "").slice(0, 100);
    if (!name || /^none$/i.test(name)) { toast(`${kinName()} has no hunch.`); return; }
    const hit = E.findByName(pool, name) || E.search(pool, name, 1).map((x) => pool.ents.find((e) => e.id === x.id))[0];
    if (hit) { E.nudge(game, hit.id, 25); advance(); kinLine = `My hunch: ${hit.name}.`; render(); return; }
    let shown = name;
    if (game.cat === "people") {
      const r = await action("check_name", { name });
      const m = r && r.summary && /^verified: (.+)$/.exec(r.summary);
      if (!m) { toast(`${kinName()} guessed "${name}", but that isn't a public figure on Wikipedia.`); return; }
      shown = m[1];
    }
    step = { type: "guess", ent: { id: "hunch:" + E.slug(shown), name: shown, pack: game.cat === "anything" ? "objects" : game.cat }, conf: step.conf, top5: step.top5, hunch: true, forced: true };
    kinLine = `My hunch: ${shown}.`; render();
  }

  function finish(won, gaveUp, picked) {
    const q = E.qCount(game.history);
    let entId = null, name = null;
    if (won) { const g = picked || (step && step.ent); entId = g && g.id; name = g && g.name; }
    if (won && step && step.hunch && !picked) { const r = E.learnLoss(brain, game.history, { name: step.ent.name, pack: step.ent.pack }); brain = r.learned; entId = r.id; }
    else if (won && entId) brain = E.learnWin(brain, entId, game.history);
    stats.played++; stats.byCat[game.cat] = stats.byCat[game.cat] || { played: 0, won: 0 }; stats.byCat[game.cat].played++;
    if (won) { stats.won++; stats.byCat[game.cat].won++; stats.streak++; if (!stats.fastest || q < stats.fastest) stats.fastest = q; sfx.win(); } else { stats.streak = 0; sfx.lose(); }
    saveBrain(); saveStats();
    endInfo = { won, q, name, gaveUp, misses: E.misses(game.history) };
    view = "end"; kinLine = ""; render();
    if (won) confetti();
    if (kinMode() && settings.voice !== "quiet") voice(won ? `In Milo the Mind Reader you guessed right: it was "${name}", in ${q} questions. React in one or two short lines in your own voice.` : `In Milo the Mind Reader your person stumped you after ${q} questions. React in one or two short lines in your own voice and ask what it was.`);
  }

  function endView() {
    const e = endInfo;
    const head = h("section", { class: "card hero" }, h("div", { html: ART.milo(e.won ? "win" : "lost") }),
      h("div", null, h("div", { class: "eyebrow" }, e.won ? "Mind read!" : e.gaveUp ? "Round ended" : "You stumped me"),
        h("h1", null, e.won ? `It was ${e.name}.` : "What were you thinking of?"),
        h("p", null, e.won ? `${e.q} question${e.q === 1 ? "" : "s"}${e.misses ? `, ${e.misses} wrong guess${e.misses === 1 ? "" : "es"}` : ", first guess"}. Your answers were saved so I get even sharper.` : "Tell me and I'll remember it next time. Teaching me stays on this device's app files."),
        kinLine ? h("div", { class: "bubble" }, h("b", null, kinName() + ": "), kinLine) : null));
    app.append(head);
    if (!e.won && !e.taught) app.append(teachForm());
    app.append(h("div", { class: "row end" }, h("button", { onclick: () => { view = "home"; render(); } }, "Menu"), h("button", { class: "primary", "data-focus": e.won || e.taught ? true : null, onclick: startGame }, "Play again")));
  }

  function teachForm() {
    const lastWrong = [...game.history].reverse().find((x) => x.guess && x.ok === false);
    const wrongName = lastWrong && (pool.ents.find((x) => x.id === lastWrong.guess) || {}).name;
    let chosen = null;
    const nameIn = h("input", { type: "search", id: "tname", autocomplete: "off", placeholder: "Start typing a name…", "data-focus": true, maxlength: "80" });
    const sug = h("div", { class: "suggest", role: "listbox", "aria-label": "Matches" });
    const catSel = h("select", { id: "tcat" }, ...E.CATS.filter((c) => c.id !== "anything").map((c) => h("option", { value: c.id, selected: (game.cat === "anything" ? "objects" : game.cat) === c.id ? true : null }, c.title)));
    const qIn = h("input", { type: "text", id: "tq", maxlength: "140", placeholder: "e.g. Does it have a long tail?" });
    const ansSel = (id) => h("select", { id }, h("option", { value: "" }, "—"), ...E.ANSWERS.map((a) => h("option", { value: a }, E.ANSWER_LABEL[a])));
    const aIn = ansSel("ta"), oIn = ansSel("to");
    nameIn.addEventListener("input", () => {
      chosen = null; sug.replaceChildren();
      for (const m of E.search(pool, nameIn.value, 6)) sug.append(h("button", { role: "option", onclick: () => { chosen = m; nameIn.value = m.name; sug.replaceChildren(h("div", { class: "muted tiny" }, "✓ I know this one: I'll learn from your answers.")); } }, m.name));
    });
    const save = async () => {
      const name = nameIn.value.trim(); if (!name) { toast("Type what it was first."); return; }
      const hit = chosen ? chosen : (E.findByName(pool, name) ? { id: E.findByName(pool, name).id, name } : null);
      let pack = hit ? hit.id.split(":")[0] : (game.cat === "anything" ? catSel.value : game.cat), shown = name;
      if (!hit && pack === "people") {
        const r = await action("check_name", { name });
        const m = r && r.summary && /^verified: (.+)$/.exec(r.summary);
        if (!m) { toast("I couldn't find a real public figure by that name on Wikipedia. Check the spelling, or pick another category."); return; }
        shown = m[1];
      }
      const r = E.learnLoss(brain, game.history, { entId: hit && hit.id, name: shown, pack, question: qIn.value, answer: aIn.value, otherId: lastWrong && lastWrong.guess, otherAnswer: oIn.value });
      brain = r.learned; await saveBrain();
      endInfo.taught = true; endInfo.name = shown; toast(`Thanks! I'll remember ${shown}.`); render();
    };
    return h("section", { class: "card" }, h("h2", null, "Teach Milo"),
      h("div", { class: "field" }, h("label", { for: "tname" }, "What was it?"), nameIn, sug),
      game.cat === "anything" ? h("div", { class: "field" }, h("label", { for: "tcat" }, "If it's new to me, which category is it?"), catSel) : null,
      h("div", { class: "field" }, h("label", { for: "tq" }, "Optional: one yes/no question that would have found it"), qIn),
      h("div", { class: "row" }, h("div", { class: "field", style: "flex:1" }, h("label", { for: "ta" }, "Its answer for yours"), aIn),
        wrongName ? h("div", { class: "field", style: "flex:1" }, h("label", { for: "to" }, `…and for ${wrongName}`), oIn) : null),
      h("div", { class: "row end" }, h("button", { class: "primary", onclick: save }, "Remember it")));
  }

  // ---------- My Kins
  let editing = null;
  function myKinsView() {
    const list = h("div", { class: "list" }, ...brain.mykins.map((k) => h("button", { onclick: () => { editing = { n: k.n, vals: Object.fromEntries(Object.entries(k.vals || {})) }; render(); } }, h("span", null, k.n), h("span", { class: "muted tiny" }, "Edit"))));
    const card = h("section", { class: "card" }, h("h2", null, "My Kins"),
      h("p", { class: "muted" }, "Add your own Kins (or any characters) and answer a few questions about each. They're stored in this app's files only, and included when you export Milo's memory."),
      brain.mykins.length ? list : h("p", { class: "muted" }, "None yet."),
      h("div", { class: "row", style: "margin-top:10px" },
        h("button", { class: "primary", onclick: () => { editing = { n: "", vals: {} }; render(); } }, "Add a Kin"),
        ...kins.filter((k) => !brain.mykins.some((m) => E.norm(m.n) === E.norm(k.name))).slice(0, 4).map((k) => h("button", { class: "small", onclick: () => { editing = { n: k.name, vals: {} }; render(); } }, `+ ${k.name}`)),
        h("span", { style: "flex:1" }), h("button", { class: "ghost", onclick: () => { editing = null; view = "home"; render(); } }, "Back")));
    app.append(card);
    if (editing) app.append(kinForm());
  }
  function kinForm() {
    const nameIn = h("input", { type: "text", id: "kname", value: editing.n, maxlength: "60", "data-focus": true });
    const rows = E.MYKIN_TRAITS.map(([id, q]) => {
      const cur = editing.vals[id] || "?";
      const btn = (code, label) => h("button", { "aria-pressed": String(cur === code), onclick: () => { editing.n = nameIn.value; editing.vals[id] = code; render(); } }, label);
      return h("div", { class: "trait" }, h("span", null, q), h("div", { class: "seg", role: "group", "aria-label": q }, btn("Y", "Yes"), btn("?", "Not sure"), btn("N", "No")));
    });
    const save = async () => {
      const n = nameIn.value.trim(); if (!n) { toast("Give it a name."); return; }
      brain = E.addMyKin(brain, n, editing.vals); await saveBrain(); editing = null; toast(`${n} saved.`); render();
    };
    const del = async () => { if (!confirm(`Remove ${editing.n}?`)) return; brain.mykins = brain.mykins.filter((k) => E.norm(k.n) !== E.norm(editing.n)); await saveBrain(); editing = null; render(); };
    return h("section", { class: "card" }, h("h2", null, editing.n ? `Edit ${editing.n}` : "New Kin"), h("div", { class: "field" }, h("label", { for: "kname" }, "Name"), nameIn),
      h("div", { class: "traits" }, rows),
      h("div", { class: "row end", style: "margin-top:10px" }, brain.mykins.some((k) => E.norm(k.n) === E.norm(editing.n)) ? h("button", { class: "ghost", onclick: del }, "Remove") : null,
        h("button", { class: "ghost", onclick: () => { editing = null; render(); } }, "Cancel"), h("button", { class: "primary", onclick: save }, "Save")));
  }

  // ---------- memory (export / import / reset)
  function brainView() {
    const votes = Object.values(brain.votes).reduce((s, v) => s + Object.keys(v).length, 0);
    const ta = h("textarea", { id: "bjson", "aria-label": "Memory file text", placeholder: "Paste an exported memory file here to import it." });
    const file = h("input", { type: "file", accept: "application/json,.json", "aria-label": "Choose a memory file" });
    file.addEventListener("change", async () => { const f = file.files && file.files[0]; if (f) ta.value = await f.text(); });
    const doExport = () => {
      const text = E.exportLearned(brain); ta.value = text; ta.select();
      try { const a = h("a", { href: URL.createObjectURL(new Blob([text], { type: "application/json" })), download: "kin-guesses-who-memory.json" }); document.body.append(a); a.click(); a.remove(); } catch {}
      toast("Exported. If no download started, copy the text below.");
    };
    const doImport = async (merge) => { try { brain = E.importLearned(brain, ta.value, merge); await saveBrain(); toast(merge ? "Merged into Milo's memory." : "Memory replaced."); render(); } catch (e) { toast(e.message); } };
    const reset = async () => { if (!confirm("Forget everything Milo learned, including My Kins?")) return; brain = E.emptyLearned(); await saveBrain(); render(); };
    app.append(h("section", { class: "card" }, h("h2", null, "Milo's memory"),
      h("div", { class: "stats" }, stat("Things taught", brain.added.length), stat("Your questions", brain.traits.length), stat("Answer notes", votes), stat("My Kins", brain.mykins.length)),
      h("p", { class: "muted tiny" }, "Everything it learns lives in this app's files (brain.json). Nothing is sent anywhere."),
      h("div", { class: "row" }, h("button", { class: "primary", onclick: doExport }, "Export"), file),
      h("div", { class: "field" }, ta),
      h("div", { class: "row" }, h("button", { onclick: () => doImport(true) }, "Import and merge"), h("button", { onclick: () => doImport(false) }, "Import and replace"), h("span", { style: "flex:1" }), h("button", { class: "ghost", onclick: reset }, "Reset memory"), h("button", { class: "ghost", "data-focus": true, onclick: () => { view = "home"; render(); } }, "Back"))));
  }
  function helpView() {
    app.append(h("section", { class: "card" }, h("h2", null, "How Milo thinks"),
      h("p", null, "Milo is a built-in engine — your Kin does not pick the questions. It keeps a score for every candidate it knows. Each answer nudges those scores up or down; it never fully rules anyone out, so one wrong answer won't ruin a round. It always asks the question that splits the remaining candidates best."),
      h("p", null, "It guesses when it's about 80% sure (or 55% and far ahead), and at questions 20, 25 and 30. After three wrong guesses it shows its top five. If you stump it, tell it the answer and, if you like, a question that would have found it. It learns from wins too."),
      h("p", null, "Keys: 1 Yes · 2 Probably · 3 Don't know · 4 Probably not · 5 No · Y / N for a guess · U undo."),
      h("p", { class: "muted" }, "Solo is free: it runs on this screen with no Kin request and no app run. With your Kin, the built-in engine still does the thinking; your Kin only speaks, and you choose how often. In chat, say “let's play Milo the Mind Reader” and your Kin hosts it by asking Milo's questions in its own words."),
      h("div", { class: "row end" }, h("button", { "data-focus": true, onclick: () => { view = "home"; render(); } }, "Back"))));
  }

  function confetti() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const c = h("canvas", { class: "confetti", "aria-hidden": "true" }); document.body.append(c);
    const x = c.getContext("2d"); c.width = innerWidth; c.height = innerHeight;
    const P = Array.from({ length: 90 }, () => ({ x: innerWidth / 2, y: innerHeight / 3, vx: (Math.random() - 0.5) * 9, vy: Math.random() * -9 - 2, c: ["#ffd58a", "#a78bfa", "#7bd5ab", "#f18c9a", "#fff"][Math.floor(Math.random() * 5)], r: Math.random() * 4 + 2 }));
    let n = 0; (function f() { x.clearRect(0, 0, c.width, c.height); for (const p of P) { p.x += p.vx; p.y += p.vy; p.vy += 0.25; x.fillStyle = p.c; x.fillRect(p.x, p.y, p.r, p.r * 1.6); } if (++n < 110) requestAnimationFrame(f); else c.remove(); })();
  }

  addEventListener("keydown", (e) => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (view !== "game" || !step) return;
    const k = e.key.toLowerCase();
    if (step.type === "question" && /^[1-5]$/.test(k)) { e.preventDefault(); reply(E.ANSWERS[+k - 1]); }
    else if (step.type === "guess" && (k === "y" || k === "1")) { e.preventDefault(); guessAnswer(true); }
    else if (step.type === "guess" && (k === "n" || k === "5")) { e.preventDefault(); guessAnswer(false); }
    else if (k === "u" || k === "backspace") { e.preventDefault(); undo(); }
  });

  (async function boot() {
    render();
    parent.postMessage({ kin: "kins" }, "*");
    const [s, b, st] = await Promise.all([read("settings.json"), read("brain.json"), read("stats.json")]);
    if (s) settings = Object.assign(settings, s);
    if (b) brain = E.cleanLearned(b);
    if (st) stats = Object.assign(stats, st);
    if (view === "home") render();
  })();
})();
