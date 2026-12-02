Milo the Mind Reader
=====================
A 20-questions-style game with a built-in engine (Milo, an original host character). You think of something;
Milo asks yes/no questions and guesses, up to 30 questions. Your Kin does not pick the questions.
Answer Yes, Probably, Don't know, Probably not or No.

Categories (pick one, or Anything to mix them all)
- Famous People: about 1,000 real public figures (Wikidata): stars, leaders, athletes, scientists, artists, historical,
  religious and notorious figures.
- Fictional Characters: about 600 characters from books, film, TV, games, anime, cartoons, myths and legends (Wikidata).
- Animals: 125 animals (original hand-written trait table).
- Objects & Foods: 200 everyday things, foods and drinks (original hand-written trait table).
- Places: about 560 countries, cities, landmarks and natural wonders (Wikidata).
- My Kins: your own Kins or characters, added on the screen with a short form. Stored in this app's files only.

Ways to play
- Solo (Free · no credits; the default): the whole game runs on the screen. No Kin request, no app run, nothing sent.
- With my Kin (uses credits): Milo still does all the thinking; your Kin only speaks. Choose how much:
  Big moments (start, first guess, result: about 3 Kin requests a round), Every question (about 15-25), or Quiet (0).
  When stuck (10+ questions, under 25% sure) you can ask your Kin for one hunch (1 request). In Famous People a hunch
  that isn't in the pack is checked on Wikipedia/Wikidata (check_name action) before it's offered as a guess.
- In chat: say "let's play Milo the Mind Reader". Your Kin starts a round (start_round), puts each of Milo's questions
  into its own words and passes your answers back (answer_question). The game itself makes no Kin requests; only the
  normal chat replies count.

How Milo thinks (screen/engine.js)
- Every candidate has a prior (how well known it is) and a stored value per question: Yes, probably yes, unknown,
  mixed, probably no, No. Each answer multiplies every candidate by how likely that answer is for it (soft Bayes), so
  nobody is ever ruled out and a wrong answer can be survived.
- The next question is the one that leaves the least expected uncertainty (information gain), with a little variety
  among near-ties.
- It guesses at about 80% confidence, or 55% with a 4x lead over the runner-up; it also guesses at questions 20, 25
  and 30. After 3 wrong guesses it shows its top 5. 30 questions at most.
- Undo (U) takes back the last answer or guess. Keys: 1-5 answers, Y/N for a guess.

Learning (local only, in brain.json)
- Wins: your answers are kept as votes for that answer, and it becomes a little more likely in future rounds.
- Losses: tell it what it was (search, or type something new and choose its category). New things are added with your
  answers as their profile. Optionally add one yes/no question that would have found it, with its answer (and the answer
  for its last wrong guess); that question joins the pool.
- Milo's memory screen exports, imports (merge or replace) and resets it. The old learned.json from version 1 is
  carried over on first chat use.

Files
- main.js: chat play and the check_name helper. screen/: index.html, style.css, app.js (the screen), engine.js (the
  brain, shared by screen, main.js and tests), art.js (Milo, drawn as inline SVG), packs/*.js (one per category,
  loaded only when needed).
- tools/: build_wikidata.py + wd.py (Wikidata via the free QLever SPARQL endpoint), handdata.py (original Animals and
  Objects & Foods tables), pack.py (writes screen/packs). Rebuild: python3 tools/build_wikidata.py && python3 tools/pack.py
- test/: engine.test.js (node --test test/engine.test.js), sim.js (node test/sim.js 300 1 = 300 games per category with
  one wrong answer each), harness.html + ui_smoke.py (browser smoke test with a fake host page).

Data and licences
- Wikidata facts are CC0 (public domain dedication). The questions, trait mapping, Animals and Objects & Foods tables,
  character and art are original. Questions name no franchises (a few name awards, e.g. Oscar, Grammy, Nobel).

Grants: kin:read (your Kin's lines in Kin mode and chat), net:en.wikipedia.org and net:www.wikidata.org (only to check a
new famous-person name you teach or your Kin's hunch).

Costs: Solo costs nothing. Kin mode: each Kin line is one Kin request (credits). Chat play: just the chat. App runs
(running time from the app allowance) happen only for chat actions and name checks.

Achievements in chat rounds (per Kin): Mind Reader, First Try, Buzzer Beater, Hot Streak (your Kin's); Stumper,
Red Herring, Teacher, Master of Mystery (yours).
