"""Browser smoke test of the screen inside test/harness.html. Needs: python3 -m http.server 8765 from the app folder.
Usage: python3 test/ui_smoke.py [shots_dir]"""
import sys, json
from playwright.sync_api import sync_playwright
SHOTS = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
URL = "http://127.0.0.1:8765/test/harness.html"
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 900, "height": 1000})
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(800)
    fr = pg.frame_locator("#f")
    pg.screenshot(path=f"{SHOTS}/01-home.png", full_page=True)
    # Solo, Animals: think of "Penguin" and answer truthfully from the pack data
    fr.get_by_role("button", name="Solo · Free, no credits").click()
    fr.get_by_role("button", name="Animals").first.click()
    fr.get_by_role("button", name="Play").click(); pg.wait_for_timeout(600)
    pg.screenshot(path=f"{SHOTS}/02-question.png", full_page=True)
    frame = pg.frames[1]
    truth = frame.evaluate("""() => { const P = globalThis.GW_PACKS.animals; const e = P.ents.find(x => x[0] === 'Penguin');
        const v = GWEngine.decodeVals(e[3], P.traits.length); const o = {}; P.traits.forEach((t, i) => o[t[1]] = 'Nn?myY'[v[i]]); return o; }""")
    result = None
    for i in range(45):
        txt = frame.evaluate("() => document.body.innerText")
        if "Are you thinking of" in txt:
            name = frame.evaluate("() => document.querySelector('.guesscard .name').textContent")
            if name == "Penguin":
                if i > 2: pg.screenshot(path=f"{SHOTS}/03-guess.png", full_page=True)
                pg.keyboard.press("y"); result = ("won", i); break
            pg.keyboard.press("n"); pg.wait_for_timeout(100); continue
        if "Is it one of these" in txt:
            result = ("pick", i); break
        q = frame.evaluate("() => (document.getElementById('qtext')||{}).textContent")
        if not q: result = ("other", txt[:200]); break
        code = truth.get(q, "N")
        key = {"Y": "1", "y": "2", "?": "3", "m": "3", "n": "4", "N": "5"}[code]
        if i == 3: key = {"1": "5", "5": "1"}.get(key, key)   # one deliberately wrong answer
        if i == 4:  # try Undo then re-answer
            pg.keyboard.press("u"); pg.wait_for_timeout(80)
            q2 = frame.evaluate("() => (document.getElementById('qtext')||{}).textContent")
            pg.keyboard.press({"Y": "1", "y": "2", "?": "3", "m": "3", "n": "4", "N": "5"}[truth.get(q2, "N")]); pg.wait_for_timeout(80); continue
        pg.keyboard.press(key); pg.wait_for_timeout(80)
    pg.wait_for_timeout(500)
    pg.screenshot(path=f"{SHOTS}/04-end.png", full_page=True)
    print("solo animals penguin:", result)
    # Stump it in Places: give up, teach a new place
    fr.get_by_role("button", name="Menu").click()
    fr.get_by_role("button", name="Places").first.click()
    fr.get_by_role("button", name="Play").click(); pg.wait_for_timeout(500)
    for k in "35353": pg.keyboard.press(k); pg.wait_for_timeout(60)
    fr.get_by_role("button", name="Give up").click(); pg.wait_for_timeout(300)
    fr.locator("#tname").fill("Tiny Test Island"); fr.locator("#tq").fill("Is it made up for a test?"); fr.locator("#ta").select_option("yes")
    pg.screenshot(path=f"{SHOTS}/05-teach.png", full_page=True)
    fr.get_by_role("button", name="Remember it").click(); pg.wait_for_timeout(300)
    brain = json.loads(pg.evaluate("() => FILES['brain.json']"))
    print("taught:", [a["n"] for a in brain["added"]], [t["q"] for t in brain["traits"]])
    # My Kins
    fr.get_by_role("button", name="Menu").click()
    fr.locator("button.ghost", has_text="My Kins").click()
    fr.get_by_role("button", name="+ Nova").click()
    fr.get_by_role("group", name="Is this Kin female?").get_by_role("button", name="Yes").click()
    pg.screenshot(path=f"{SHOTS}/06-mykins.png", full_page=True)
    fr.get_by_role("button", name="Save").click(); pg.wait_for_timeout(200)
    # Kin mode, anything, big moments
    fr.get_by_role("button", name="Back").click()
    fr.get_by_role("button", name="With Nova · uses credits").click()
    fr.get_by_role("button", name="Anything").first.click()
    fr.get_by_role("button", name="Play").click(); pg.wait_for_timeout(900)
    pg.screenshot(path=f"{SHOTS}/07-kinmode.png", full_page=True)
    for k in "1515151515151": pg.keyboard.press(k); pg.wait_for_timeout(60)
    asks = pg.evaluate("() => ASKS.length")
    print("kin asks after 13 answers (big moments):", asks)
    # memory view
    pg.evaluate("() => 0")
    print("console errors:", errors)
    b.close()
