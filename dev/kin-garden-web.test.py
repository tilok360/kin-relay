# Kin Garden in the phone/web build of Kin Relay (headless Chrome, a Web Worker runs the app's main.js): open the garden,
# change season, buy a seed, check the coins and seed packets, and that "Could not access the garden" never shows.
# Needs web-dist built (node web/build.js). Kindroid's API is the local mock; nothing reaches Kindroid.
import json, os, subprocess, sys, time
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
GZ = os.environ.get("KIN_GARDEN_GZ", os.path.join(HERE, "fixtures", "kin-garden.gz"))
WEBDIR = os.path.join(ROOT, "web-dist"); WEBPORT = 47953; WEB = f"http://127.0.0.1:{WEBPORT}/"; MOCK = "http://127.0.0.1:47814"
procs = []; results = {}; errors = []
def start(cmd, env=None, cwd=None):
    e = dict(os.environ); e.update(env or {}); procs.append(subprocess.Popen(cmd, env=e, cwd=cwd, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT))
def check(name, ok, detail=""):
    results[name] = bool(ok); print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
start(["node", os.path.join(HERE, "mock-kindroid.js")], {"MOCK_LOG": "/tmp/kgr-gardenmock.jsonl", "MOCK_PORT": "47814"})
start(["python3", "-m", "http.server", str(WEBPORT), "--bind", "127.0.0.1"], cwd=WEBDIR)
time.sleep(1.5)
def kindroid_route(route):
    req = route.request; origin = req.headers.get("origin", "*")
    cors = {"access-control-allow-origin": origin, "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "POST,GET,OPTIONS"}
    if req.method == "OPTIONS": return route.fulfill(status=204, headers=cors)
    r = route.fetch(url=MOCK + req.url.split("api.kindroid.ai")[1], method=req.method, headers={k: v for k, v in req.headers.items() if k.lower() not in ("origin", "referer")}, post_data=req.post_data)
    route.fulfill(status=r.status, headers={**cors, "content-type": r.headers.get("content-type", "text/plain")}, body=r.body())
def idb_get(pg, key):
    return pg.evaluate("""async (key) => { const db = await new Promise((r) => { const q = indexedDB.open('kin-relay'); q.onsuccess = () => r(q.result); });
      return await new Promise((r) => { const q = db.transaction('files').objectStore('files').get(key); q.onsuccess = () => r(q.result ? new TextDecoder().decode(q.result) : null); }); }""", key)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        pg = b.new_context(viewport={"width": 412, "height": 860}, is_mobile=True, has_touch=True).new_page()
        pg.on("pageerror", lambda e: errors.append(str(e))); pg.set_default_timeout(25000)
        pg.route("https://api.kindroid.ai/**", kindroid_route)
        pg.goto(WEB + "index.html"); pg.wait_for_selector("#view-welcome:not([hidden])")
        pg.click("#wGoKey"); pg.wait_for_selector("#view-settings:not([hidden])")
        pg.fill("#apiKey", "kn_good_test_key_0001"); pg.click("#saveKey"); pg.wait_for_function("document.querySelector('#keyMsg').textContent.includes('works')")
        pg.click("#tab-characters"); pg.fill("#cName", "Penny"); pg.fill("#cAiId", "aiPenny01"); pg.click("#cSave")
        pg.wait_for_function("document.querySelector('#charMsg').textContent.includes('Saved')")
        pg.click("#tab-games"); pg.wait_for_selector(".game")
        pg.set_input_files("#pickFile", GZ)
        pg.wait_for_selector("dialog[open] h2:has-text('Kin Garden is ready')", timeout=20000); pg.click("dialog[open] button:has-text('Done')")
        pg.goto(WEB + "play.html?g=kin-garden"); pg.wait_for_timeout(2500)
        fr = pg.query_selector("#screen").content_frame()
        fr.wait_for_selector("#garden:not([hidden])", timeout=20000)
        check("web: the garden opens for the Kin", "Could not access" not in fr.inner_text("#status"), fr.inner_text("#status"))
        fr.click('nav button[data-view="catalogue"]'); pg.wait_for_timeout(300)
        fr.select_option("#season-mode", "manual"); pg.wait_for_timeout(1200)
        fr.select_option("#manual-season", "Spring"); pg.wait_for_timeout(2500)
        check("web: changing the season works", "Could not access" not in fr.inner_text("#status") and fr.inner_text("#season-chip").strip().startswith("Spring"), fr.inner_text("#status") + " / " + fr.inner_text("#season-chip"))
        coins0 = int(fr.inner_text("#coins").strip())
        btn = fr.locator('button[data-action="buy"]:not([disabled])').first
        btn.click(); pg.wait_for_timeout(3500)
        status = fr.inner_text("#status"); coins1 = int(fr.inner_text("#coins").strip())
        check("web: BUY SEEDS works (no 'Could not access the garden')", "Could not access" not in status and "Bought" in status, status)
        check("web: coins are deducted", coins1 < coins0, f"{coins0} -> {coins1}")
        state = json.loads(idb_get(pg, "kin-garden|gardens.json") or "{}")
        seeds = [g["seeds"] for g in (state.get("gardens") or {}).values()]
        check("web: seed inventory updated and saved on the device", seeds and sum(seeds[0].values()) == 1, json.dumps(seeds))
        check("web: no page errors", not errors, str(errors[:2]))
        b.close()
finally:
    for pr in procs: pr.terminate()
bad = [k for k, v in results.items() if not v]
print(f"kin-garden-web: {len(results) - len(bad)} passed, {len(bad)} failed"); sys.exit(1 if bad else 0)
