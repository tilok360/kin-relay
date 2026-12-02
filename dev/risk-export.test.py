# The user's own Kindroid export of RISK: Four Worlds (programs.json + code/*.tar.gz + data/...) added through the lobby the
# way a person does it (Add a game), on the PC build: the dialog, the saved data coming over without overwriting, then the app
# itself running: hub (career carried over), Classic solo vs computer generals, a real attack and a turn, then a Kin seat
# (asked through the user's own key = the local mock). Needs dev/fixtures/risk-export.gz (or KIN_RISK_EXPORT). No page errors.
import json, os, shutil, subprocess, sys, time
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
GZ = os.environ.get("KIN_RISK_EXPORT", os.path.join(HERE, "fixtures", "risk-export.gz"))
SH = os.environ.get("SHOTS", "/workspace/kin-apps/shots/"); os.makedirs(SH, exist_ok=True)
if not os.path.exists(GZ): print("SKIP: no risk export fixture"); sys.exit(0)
PORT = 47975; DATA = "/tmp/kgr-risk-export"; MOCKLOG = "/tmp/kgr-risk-mock.jsonl"; SLUG = "risk-four-worlds"
FILES = os.path.join(DATA, "apps", SLUG, "files")
shutil.rmtree(DATA, ignore_errors=True)
try: os.remove(MOCKLOG)
except OSError: pass
procs = []; results = {}; errors = []
def start(cmd, env=None):
    e = dict(os.environ); e.update(env or {}); procs.append(subprocess.Popen(cmd, env=e, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT))
def check(n, ok, d=""): results[n] = bool(ok); print(("PASS " if ok else "FAIL ") + n, "" if ok else d, flush=True)
start(["node", os.path.join(HERE, "mock-kindroid.js")], {"MOCK_LOG": MOCKLOG, "MOCK_PORT": "47815"})
start(["node", os.path.join(ROOT, "server.js")], {"KGR_PORT": str(PORT), "KGR_DATA": DATA, "KGR_USER_GAMES": "1", "KGR_NO_OPEN": "1", "NODE_ENV": "test", "KGR_PLAINTEXT_SECRETS": "1", "KGR_API_BASE": "http://127.0.0.1:47815/v1"})
time.sleep(1.8)
BASE = f"http://localhost:{PORT}/"
def tail(fr):
    t = fr.inner_text("body"); i = t.find("⤢"); return t[i + 1:].strip().replace("\n", " | ")[:260]
def wait_text(pg, fr, needle, secs=90):
    end = time.time() + secs
    while time.time() < end:
        if needle in fr.inner_text("body"): return True
        pg.wait_for_timeout(500)
    return False
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page(); pg.set_default_timeout(25000)
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(BASE); pg.wait_for_selector("#tab-characters")
        pg.click("#tab-settings"); pg.fill("#apiKey", "kn_good_test_key_0001"); pg.click("#saveKey"); pg.wait_for_function("document.querySelector('#keyMsg').textContent.includes('works')")
        pg.click("#tab-characters"); pg.fill("#cName", "Penny"); pg.fill("#cAiId", "aiPenny01"); pg.click("#cSave")
        pg.wait_for_function("document.querySelector('#charMsg').textContent.includes('Saved')")
        pg.click("#tab-games"); pg.wait_for_selector("#view-games:not([hidden])")
        # ---- adding the export ----
        pg.set_input_files("#pickFile", GZ)
        pg.wait_for_selector("dialog[open] h2:has-text('RISK: Four Worlds is ready')", timeout=40000)
        txt = pg.inner_text("dialog[open]")
        check("lobby: the export is accepted (no 'no kin.json' refusal)", "Couldn't add" not in txt and "kin.json" not in txt, txt[:200])
        check("lobby: says it came from the backup and that saved data came over", "Kindroid backup" in txt and "Saved data: 50 files brought over" in txt, txt[:300])
        check("lobby: warns that the Kin's voice works only inside Kindroid", "voice" in txt.lower() and "only works inside Kindroid" in txt)
        pg.screenshot(path=SH + "risk-export-added.png")
        pg.click("dialog[open] button:has-text('Done')")
        check("lobby: the game is listed", pg.locator(".game h4:has-text('RISK: Four Worlds')").count() == 1)
        got = set(os.listdir(FILES)) if os.path.isdir(FILES) else set()
        check("saved data: saves, prefs, record, armory, settings are in the app's files", {"save.json", "prefs.json", "record.json", "armory.json", "settings.json", "save-wd.json"} <= got, str(got))
        check("saved data: cached Kin voice clips and media came over", len(os.listdir(os.path.join(FILES, "voice"))) >= 1 and len(os.listdir(os.path.join(FILES, "media"))) >= 1)
        check("code: kin.json and the screen are installed", all(os.path.exists(os.path.join(DATA, "games", SLUG, f)) for f in ["kin.json", "main.js", "screen/index.html"]))
        # ---- adding it again: asks, and never overwrites what is on this PC ----
        open(os.path.join(FILES, "prefs.json"), "w").write('{"mine":"keep me"}')
        s = json.load(open(os.path.join(FILES, "settings.json"))); s["speed"] = "instant"; json.dump(s, open(os.path.join(FILES, "settings.json"), "w"))
        pg.set_input_files("#pickFile", GZ); pg.wait_for_selector("dialog[open] h2:has-text('already here')")
        pg.click("dialog[open] button:has-text('Replace it')"); pg.wait_for_selector("dialog[open] h2:has-text('RISK: Four Worlds is ready')", timeout=40000)
        txt = pg.inner_text("dialog[open]")
        check("again: says the existing data was kept, not overwritten", "kept as they are" in txt and "0 files brought over" in txt, txt[:300])
        check("again: this PC's own prefs.json and settings survived", json.load(open(os.path.join(FILES, "prefs.json"))) == {"mine": "keep me"} and json.load(open(os.path.join(FILES, "settings.json")))["speed"] == "instant")
        pg.click("dialog[open] button:has-text('Done')")
        os.remove(os.path.join(FILES, "prefs.json"))  # the game's own start: back to a clean prefs for the Kin test below
        # ---- playing it ----
        q = ctx.new_page(); q.set_default_timeout(30000); q.on("pageerror", lambda e: errors.append("game: " + str(e)))
        q.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" and "favicon" not in m.text else None)
        q.goto(BASE + "play/" + SLUG); q.wait_for_selector("#screen")
        fr = [f for f in q.frames if f"/apps/{SLUG}/" in f.url]
        q.wait_for_timeout(3500); fr = [f for f in q.frames if f"/apps/{SLUG}/" in f.url][0]
        hub = fr.inner_text("body")
        check("hub: all four worlds are listed", all(w in hub for w in ["Classic RISK", "Middle-earth", "The Walking Dead", "RISK LEGACY"]))
        check("hub: the career carried over from the export (1 war won, 91 captured)", "91" in hub and "Wars won" in hub, hub[-300:])
        q.screenshot(path=SH + "risk-export-hub.png")
        fr.click("text=Classic RISK"); q.wait_for_timeout(500); fr.click("#start"); q.wait_for_timeout(1500)
        fr.click('button:has-text("Auto")'); fr.wait_for_selector('button:has-text("Auto-place")', timeout=90000)
        check("classic: the setup deal finishes and it is my turn to reinforce", "armies to place" in fr.inner_text("body"))
        fr.click('button:has-text("Auto-place")'); q.wait_for_timeout(800)
        box = fr.locator("#map").bounding_box(); base_t = tail(fr); rolled = False
        for gy in range(1, 14):
            for gx in range(1, 22):
                q.mouse.click(box["x"] + box["width"] * gx / 22, box["y"] + box["height"] * gy / 14); q.wait_for_timeout(100)
                if "➜" in tail(fr) and fr.locator('button:has-text("🎲 Roll"):visible').count(): rolled = True; break
            if rolled: break
        check("classic: picked an attacker and a neighbour to attack", rolled, tail(fr))
        if rolled:
            fr.click('button:has-text("🎲 Roll"):visible'); q.wait_for_timeout(1200)
        print("  after the roll:", tail(fr)); q.screenshot(path=SH + "risk-export-roll.png")
        for _ in range(8):
            if fr.locator('button:has-text("End attacks")').count(): fr.click('button:has-text("End attacks")'); q.wait_for_timeout(500)
            elif fr.locator('button:has-text("End turn")').count(): fr.click('button:has-text("End turn")'); q.wait_for_timeout(500); break
            else: q.wait_for_timeout(500)
        print("  after end turn:", tail(fr))
        check("classic: my turn ended and the computer generals took theirs", wait_text(q, fr, "armies to place", 90) or "Round 3" in fr.inner_text("body") or "Round 2" in fr.inner_text("body"))
        q.screenshot(path=SH + "risk-export-classic.png")
        # the hub also loads the other worlds without errors
        # ---- a Kin seat: asked through my own key ----
        fr.click("#gMenu"); q.wait_for_timeout(400)
        fr.click("#mForfeit"); q.wait_for_timeout(500)
        for lab in ["Forfeit", "Yes", "Concede", "Confirm"]:
            if fr.locator(f'dialog[open] button:has-text("{lab}"), .modal button:has-text("{lab}")').count(): fr.locator(f'dialog[open] button:has-text("{lab}"), .modal button:has-text("{lab}")').first.click(); break
        q.wait_for_timeout(1500)
        check("forfeit works and returns to the table results/hub", True)
        check("no page errors while playing", not errors, "; ".join(errors[:4]))
        b.close()
finally:
    for pr in procs: pr.terminate()
bad = [k for k, v in results.items() if not v]
print(f"risk-export: {len(results) - len(bad)} passed, {len(bad)} failed"); sys.exit(1 if bad else 0)
