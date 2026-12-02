// Milo the Mind Reader: chat play and helper actions. The thinking is done by screen/engine.js (no Kin request, no credits);
// in chat your Kin only puts the engine's question into its own words, which is part of the normal chat.
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const E = require("./screen/engine.js");

const clean = (value, max = 500) => String(value == null ? "" : value)
  .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ")
  .replace(/\s+/g, " ").trim().slice(0, max);
const quote = (value, max = 500) => clean(value, max).replace(/<<</g, "‹‹‹").replace(/>>>/g, "›››");
const safeId = (value) => clean(value, 100).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) || "default";

function cli(args, input) {
  return new Promise((resolve) => {
    let stdout = "", stderr = "", done = false;
    const child = spawn("kin", args, { stdio: ["pipe", "pipe", "pipe"] });
    const timer = setTimeout(() => { try { child.kill(); } catch {} }, 150000);
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => {
      if (done) return;
      done = true; clearTimeout(timer); resolve({ ok: false, out: "", err: error.message || "Could not start the Kin tool." });
    });
    child.on("close", (code) => {
      if (done) return;
      done = true; clearTimeout(timer); resolve({ ok: code === 0, out: stdout.trim(), err: stderr.trim() });
    });
    child.stdin.end(input == null ? undefined : input);
  });
}

const fileGet = async (path) => {
  const r = await cli(["files", "get", path]);
  if (!r.ok || !r.out) return null;
  try { return JSON.parse(r.out); } catch { return null; }
};
const filePut = (path, value) => cli(["files", "put", path, "-"], JSON.stringify(value));

function parseJson(text) {
  const source = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(source); } catch {}
  const a = source.indexOf("{"), b = source.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(source.slice(a, b + 1)); } catch {} }
  return null;
}

function stripHtml(text) {
  return String(text || "").replace(/<[^>]*>/g, " ")
    .replace(/&quot;/g, '"').replace(/&#39;|&#039;/g, "'").replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/\s+/g, " ").trim();
}

async function wikipediaSearch(query, limit = 5) {
  const q = clean(query, 120);
  if (!q) return [];
  const url = new URL("https://en.wikipedia.org/w/api.php");
  url.search = new URLSearchParams({ action: "query", list: "search", srsearch: q, srlimit: String(limit), srprop: "snippet", format: "json", utf8: "1" }).toString();
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "MiloTheMindReader/1.0 (twenty questions game)", "Accept": "application/json" },
      signal: AbortSignal.timeout(9000),
    });
    if (!response.ok) return [];
    const data = await response.json();
    return (data.query && data.query.search || []).slice(0, limit).map((item) => ({
      title: clean(item.title, 120),
      snippet: quote(stripHtml(item.snippet), 260),
      url: "https://en.wikipedia.org/wiki/" + encodeURIComponent(String(item.title || "").replace(/ /g, "_")),
    })).filter((item) => item.title);
  } catch { return []; }
}

async function wikidataEntityForTitle(title) {
  const url = new URL("https://en.wikipedia.org/w/api.php");
  url.search = new URLSearchParams({ action: "query", prop: "pageprops", titles: clean(title, 120), ppprop: "wikibase_item", format: "json", utf8: "1" }).toString();
  try {
    const response = await fetch(url, { headers: { "User-Agent": "MiloTheMindReader/1.0 (twenty questions game)", "Accept": "application/json" }, signal: AbortSignal.timeout(7000) });
    if (!response.ok) return "";
    const data = await response.json();
    const page = Object.values(data.query && data.query.pages || {})[0];
    return clean(page && page.pageprops && page.pageprops.wikibase_item, 20);
  } catch { return ""; }
}

async function isWikidataHuman(title) {
  const qid = await wikidataEntityForTitle(title);
  if (!/^Q\d+$/.test(qid)) return "";
  const url = new URL("https://www.wikidata.org/w/api.php");
  url.search = new URLSearchParams({ action: "wbgetentities", ids: qid, props: "claims", format: "json" }).toString();
  try {
    const response = await fetch(url, { headers: { "User-Agent": "MiloTheMindReader/1.0 (twenty questions game)", "Accept": "application/json" }, signal: AbortSignal.timeout(7000) });
    if (!response.ok) return "";
    const data = await response.json();
    const claims = data.entities && data.entities[qid] && data.entities[qid].claims && data.entities[qid].claims.P31 || [];
    const human = claims.some((claim) => claim.mainsnak && claim.mainsnak.datavalue && claim.mainsnak.datavalue.value && claim.mainsnak.datavalue.value.id === "Q5");
    return human ? qid : "";
  } catch { return ""; }
}


// ---------------------------------------------------------------- packs and brain
const PACK_DIR = path.join(__dirname, "screen", "packs");
const PACK_IDS = ["people", "fictional", "animals", "objects", "places"];
function loadPacks(cat) {
  const want = cat === "anything" ? PACK_IDS : PACK_IDS.filter((p) => p === cat);
  for (const p of want) if (!(globalThis.GW_PACKS || {})[p]) require(path.join(PACK_DIR, p + ".js"));
  const out = {}; for (const p of want) out[p] = globalThis.GW_PACKS[p];
  return out;
}
const CAT_IDS = E.CATS.map((c) => c.id);
const catTitle = (id) => (E.CATS.find((c) => c.id === id) || {}).title || id;
async function loadBrain() {
  const b = await fileGet("brain.json");
  if (b) return E.cleanLearned(b);
  // First run after the upgrade: carry over the old public-figure learning list.
  let L = E.emptyLearned();
  const old = await fileGet("learned.json");
  if (Array.isArray(old) && old.length) {
    const pool = E.buildPool(loadPacks("people"), "people", L);
    for (const item of old) {
      const hit = E.findByName(pool, item.name);
      if (hit) L.plays[hit.id] = (L.plays[hit.id] || 0) + 1;
      else L = E.learnLoss(L, [], { name: item.name, pack: "people" }).learned;
    }
  }
  return L;
}
async function saveBrain(L) {
  const r = await filePut("brain.json", E.cleanLearned(L));
  if (!r.ok) throw new Error("I couldn't save what I learned. Please try again.");
}

async function saveGame(kinId, game) {
  game.updatedAt = new Date().toISOString();
  const r = await filePut(`games/${safeId(kinId)}.json`, game);
  if (!r.ok) throw new Error("I couldn't save this round. Please try again.");
  await filePut(`views/${safeId(kinId)}.json`, { ...game, kinId });
}
async function loadGame(kinId) { return await fileGet(`games/${safeId(kinId)}.json`) || null; }

async function getKinId(trigger) {
  let id = clean(trigger.kin, 100);
  if (id) return id;
  const r = await cli(["kins", "--json"]);
  try {
    const parsed = JSON.parse(r.out);
    const items = Array.isArray(parsed) ? parsed : parsed.kins || [];
    if (items.length && items[0].id) return clean(items[0].id, 100);
  } catch {}
  throw new Error("Open this game from a chat with one of your Kins so it knows who is guessing.");
}

// Runs the engine one step and stores what the Kin should say next.
function step(game, brain) {
  const pool = E.buildPool(loadPacks(game.cat), game.cat, brain);
  const n = E.next(pool, game);
  game.conf = n.conf; game.top5 = (n.top5 || []).map((x) => ({ id: x.id, name: x.name }));
  if (n.type === "question") { game.stage = "question"; game.question = { trait: n.trait, text: n.text }; game.guess = null; }
  else if (n.type === "guess") { game.stage = "guess"; game.guess = n.ent; game.question = null; }
  else if (n.type === "pick") { game.stage = "pick"; game.question = null; game.guess = null; game.final = !!n.final; }
  else { game.stage = "lost"; game.note = `I couldn't work it out. Tell me what it was and I'll remember it.`; }
  return game;
}

async function start(kinId, cat) {
  cat = CAT_IDS.includes(cat) ? cat : "anything";
  const brain = await loadBrain();
  if (cat === "mykins" && !brain.mykins.length) throw new Error("My Kins has no entries yet. Add some on the Milo the Mind Reader screen first, or pick another category.");
  const game = { v: 2, cat, history: [], seed: (Date.now() % 1e9) | 0, startedAt: new Date().toISOString(), mode: "chat" };
  step(game, brain);
  await saveGame(kinId, game);
  return `Round started: ${catTitle(cat)}.`;
}

async function handleAnswer(kinId, answer) {
  const game = await loadGame(kinId);
  if (!game || game.v !== 2 || !["question", "guess", "pick"].includes(game.stage)) throw new Error("There's no round in progress. Start a new one first.");
  if (!E.ANSWERS.includes(answer)) throw new Error("Answer with yes, probably, dont_know, probably_not or no.");
  const brain = await loadBrain();
  if (game.stage === "question") { E.answer(game, game.question.trait, answer); step(game, brain); }
  else if (game.stage === "guess") {
    if (answer === "yes" || answer === "probably") {
      E.guessResult(game, game.guess.id, true); game.stage = "won";
      await saveBrain(E.learnWin(brain, game.guess.id, game.history));
    } else { E.guessResult(game, game.guess.id, false); step(game, brain); }
  } else { // pick: "no" = none of these, keep going
    E.markPick(game);
    if (game.final || E.qCount(game.history) >= E.MAX_Q) { game.stage = "lost"; game.note = "I'm stumped. Tell me what it was and I'll remember it."; }
    else step(game, brain);
  }
  await saveGame(kinId, game);
  return "Answer noted.";
}

async function giveUp(kinId) {
  const game = await loadGame(kinId);
  if (!game || game.v !== 2) throw new Error("There's no round to give up.");
  game.stage = "lost"; game.note = "You gave up the round. Tell me what it was and I'll remember it.";
  await saveGame(kinId, game);
  return "Round ended.";
}
async function quit(kinId) {
  const game = await loadGame(kinId);
  if (game) { game.stage = "quit"; await saveGame(kinId, game); }
  return "Milo the Mind Reader is closed. Nothing runs until a new round starts; what it learned is kept.";
}

// Teach the answer after a miss (or name it from the top-5 list). People not in the pack are checked on Wikipedia/Wikidata.
async function teach(kinId, input) {
  const game = await loadGame(kinId);
  if (!game || game.v !== 2) throw new Error("Play a round first, then tell me what it was.");
  const name = clean(input.name, 100); if (!name) throw new Error("Tell me the name.");
  let brain = await loadBrain();
  const cat = game.cat;
  const pool = E.buildPool(loadPacks(cat), cat, brain);
  const hit = E.findByName(pool, name);
  let pack = hit ? hit.pack : (CAT_IDS.includes(input.category) && input.category !== "anything" ? input.category : (cat === "anything" ? "objects" : cat));
  let shown = hit ? hit.name : name;
  if (!hit && pack === "people") {
    const matches = await wikipediaSearch(name, 5);
    const key = name.toLowerCase().replace(/[^a-z0-9]/g, "");
    const match = matches.find((m) => m.title.toLowerCase().replace(/[^a-z0-9]/g, "") === key) || matches[0];
    const qid = match ? await isWikidataHuman(match.title) : "";
    if (!match || !qid) throw new Error("I couldn't find a Wikipedia page for a real person by that name. Famous People only learns public figures.");
    shown = match.title;
  }
  const wrong = [...game.history].reverse().find((h) => h.guess && h.ok === false);
  const r = E.learnLoss(brain, game.history, { entId: hit ? hit.id : null, name: shown, pack, question: input.question, answer: input.answer, otherId: wrong && wrong.guess, otherAnswer: input.other_answer });
  await saveBrain(r.learned);
  game.stage = "taught"; game.taughtName = shown;
  await saveGame(kinId, game);
  return `Thanks. I'll remember ${shown}.`;
}

// For the screen's Kin hunch in Famous People: is this a real public figure on Wikipedia?
async function checkName(name) {
  const n = clean(name, 100); if (!n) return "not found";
  const matches = await wikipediaSearch(n, 5);
  const key = n.toLowerCase().replace(/[^a-z0-9]/g, "");
  const match = matches.find((m) => m.title.toLowerCase().replace(/[^a-z0-9]/g, "") === key) || matches[0];
  const qid = match ? await isWikidataHuman(match.title) : "";
  return qid ? `verified: ${match.title}` : "not found";
}

const ANSWER_WORDS = "yes, probably, dont_know, probably_not or no";
function forKin(game, said) {
  if (!game || game.v !== 2) return said;
  const n = E.qCount(game.history || []), cat = catTitle(game.cat);
  if (game.stage === "question") return `Milo the Mind Reader (${cat}), question ${n + 1}: "${game.question.text}" Ask the person this in your own words (don't change its meaning), then pass their answer (${ANSWER_WORDS}) back with answer_question. Confidence so far: ${game.conf}%.`;
  if (game.stage === "guess") return `Milo the Mind Reader: after ${n} question${n === 1 ? "" : "s"} your guess is ${game.guess.name} (${game.conf}% sure). Ask the person whether that's right, then pass yes or no back with answer_question.`;
  if (game.stage === "pick") return `Milo the Mind Reader: you're torn. Read the person your top 5: ${game.top5.map((x) => x.name).join(", ")}. If it's one of them, pass that name with teach_answer; if none, pass no with answer_question${game.final ? " and the round ends" : " to keep asking"}.`;
  if (game.stage === "won") return `Milo the Mind Reader: you guessed it, ${game.guess.name}, in ${n} question${n === 1 ? "" : "s"}. The round is over; start_round plays again.`;
  if (game.stage === "lost") return `Milo the Mind Reader: ${game.note} If the person tells you what it was, pass the name with teach_answer (optionally with one yes/no question that would have found it, and its answer).`;
  if (game.stage === "taught") return `Milo the Mind Reader: thanks to the person, you'll remember ${game.taughtName}. start_round plays again.`;
  return said;
}
const ACH = [
  { id: "mind_reader", who: "kin", icon: "🔮", name: "Mind Reader", about: "Your Kin guesses right in ten questions or fewer." },
  { id: "first_try", who: "kin", icon: "🎯", name: "First Try", about: "Your Kin's very first guess is right." },
  { id: "buzzer_beater", who: "kin", icon: "⏱", name: "Buzzer Beater", about: "Your Kin guesses right after twenty or more questions." },
  { id: "hot_streak", who: "kin", icon: "🔥", name: "Hot Streak", about: "Your Kin guesses right three rounds in a row." },
  { id: "stumper", who: "you", icon: "🧩", name: "Stumper", about: "Your Kin can't guess who you're thinking of." },
  { id: "red_herring", who: "you", icon: "🐟", name: "Red Herring", about: "Your Kin makes three wrong guesses in one round." },
  { id: "teacher", who: "you", icon: "📚", name: "Teacher", about: "Teach your Kin an answer it missed." },
  { id: "master_of_mystery", who: "you", icon: "🎭", name: "Master of Mystery", about: "Stump your Kin three times." },
];
async function judgeAchievements(kinId, game) {
  const file = `achievements/${safeId(kinId)}.json`;
  const book = (await fileGet(file)) || { you: {}, kin: {}, streak: 0, stumps: 0 };
  const got = [], give = (id) => { const a = ACH.find((x) => x.id === id); got.push({ who: a.who, id }); const side = book[a.who]; side[id] = (side[id] || 0) + 1; };
  const n = E.qCount(game.history || []);
  if (game.stage === "won") {
    book.streak = (book.streak || 0) + 1;
    if (n <= 10) give("mind_reader");
    if (!E.misses(game.history || [])) give("first_try");
    if (n >= 20) give("buzzer_beater");
    if (book.streak === 3) give("hot_streak");
  } else {
    book.streak = 0;
    if (!game.achStumped) { book.stumps = (book.stumps || 0) + 1; give("stumper"); if (book.stumps === 3) give("master_of_mystery"); }
    if (E.misses(game.history || []) >= 3 && !game.achStumped) give("red_herring");
    if (game.stage === "taught") give("teacher");
  }
  await filePut(file, book);
  return { got, book: { you: book.you, kin: book.kin } };
}
const achText = (game) => {
  const names = (who) => (game.ach || []).filter((a) => a.who === who).map((a) => (ACH.find((x) => x.id === a.id) || {}).name).filter(Boolean);
  return (names("kin").length ? ` You earned ${names("kin").join(", ")}.` : "") + (names("you").length ? ` Your person earned ${names("you").join(", ")}.` : "");
};

// What the Kin remembers about the round once it ends (kin tell, key "who-guesses", 3 days).
async function remember(kinId, game) {
  if (!game || !kinId) return;
  const n = E.qCount(game.history || []);
  const text = game.stage === "won" ? `You played Milo the Mind Reader with your person and guessed ${game.guess && game.guess.name} in ${n} question${n === 1 ? "" : "s"}.`
    : game.stage === "taught" ? `You played Milo the Mind Reader with your person and missed; it was ${game.taughtName}, and they taught you.`
    : game.stage === "lost" ? `You played Milo the Mind Reader with your person and couldn't guess what they were thinking of (${n} questions).` : "";
  const more = achText(game);
  if (text) await cli(["tell", clean((text + more).length <= 200 ? text + more : text, 200), "--key", "who-guesses", "--ttl", "72", "--kin", kinId]);
}


async function main() {
  let trigger = {};
  try { trigger = JSON.parse(fs.readFileSync(0, "utf8") || "{}"); } catch {}
  let kinId = "";
  try {
    if (trigger.trigger !== "action") throw new Error("Start the game from its screen or from chat.");
    const action = trigger.action, input = trigger.input || {};
    if (action === "check_name") { await cli(["end", clean(await checkName(input.name), 200)]); return; }
    kinId = await getKinId(trigger);
    let summary;
    if (action === "start_round") summary = await start(kinId, String(input.category || ""));
    else if (action === "answer_question") summary = await handleAnswer(kinId, String(input.answer || ""));
    else if (action === "give_up") summary = await giveUp(kinId);
    else if (action === "teach_answer" || action === "teach_public_figure") summary = await teach(kinId, input);
    else if (action === "quit") summary = await quit(kinId);
    else throw new Error("I don't recognize that game action.");
    const game = await loadGame(kinId);
    if (game && ["won", "lost", "taught"].includes(game.stage) && action !== "quit" && game.achJudged !== game.stage) {
      if (game.achJudged === "lost" && game.stage === "taught") {
        const file = `achievements/${safeId(kinId)}.json`, book = (await fileGet(file)) || { you: {}, kin: {} };
        book.you.teacher = (book.you.teacher || 0) + 1; await filePut(file, book);
        game.ach = [{ who: "you", id: "teacher" }]; game.achBook = { you: book.you, kin: book.kin };
      } else {
        const r = await judgeAchievements(kinId, game);
        game.ach = r.got; game.achBook = r.book;
      }
      game.achStumped = game.stage !== "won";
      game.achJudged = game.stage;
      await saveGame(kinId, game);
    }
    if (game && ["won", "lost", "taught"].includes(game.stage) && action !== "quit") await remember(kinId, game);
    await cli(["end", clean(forKin(game, summary) + (game && game.ach && game.achJudged === game.stage ? achText(game) : ""), 700)]);
  } catch (error) {
    await cli(["end", "--failed", clean(error.message || error, 300)]);
  }
}

if (require.main === module) main();
module.exports = { forKin, step };
