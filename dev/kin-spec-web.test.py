# The Workshop guide's runtime rules in the phone/web build (headless Chrome, a Web Worker per run): deferred and module scripts in a
# screen, the trigger JSON, KIN_API/KIN_TOKEN, the shared/ folder, the light model at $KIN_API answered by the Kin (mock API),
# the avatar request, and a wake. Needs web-dist built (node web/build.js). Nothing reaches Kindroid.
import io, json, os, subprocess, sys, tarfile, time
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
WEBDIR = os.path.join(ROOT, "web-dist"); WEBPORT = 47954; WEB = f"http://127.0.0.1:{WEBPORT}/"; MOCK = "http://127.0.0.1:47815"
procs = []; results = {}; errors = []
def start(cmd, env=None, cwd=None):
    e = dict(os.environ); e.update(env or {}); procs.append(subprocess.Popen(cmd, env=e, cwd=cwd, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT))
def check(name, ok, detail=""):
    results[name] = bool(ok); print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)

MANIFEST = {"kin": 1, "name": "Spec Web", "purpose": "Checks the Kindroid runtime rules.", "run": {"entry": "node main.js", "timeout": "30s"},
  "screens": [{"slot": "panel", "entry": "screen/index.html", "title": "Spec"}],
  "actions": [{"name": "go", "description": "d", "input": {"type": "object", "properties": {"n": {"type": "integer", "maximum": 9}}, "additionalProperties": False}, "by": ["user"]}]}
MAIN = r'''
const { execFileSync } = require("child_process"); const fs = require("fs");
const kin = (a, o) => execFileSync("kin", a, Object.assign({ encoding: "utf8" }, o));
(async () => {
  const trig = JSON.parse(fs.readFileSync(0, "utf8"));
  kin(["files", "put", "trigger.json"], { input: JSON.stringify(trig) });
  kin(["files", "put", "shared/note.txt"], { input: "shared by " + trig.trigger });
  let lookErr = ""; try { kin(["files", "put", "shared/look/x"], { input: "no" }); } catch (e) { lookErr = e.stderr; }
  let ai = { status: 0 };
  if (trig.trigger === "action") {
    const r = await fetch(process.env.KIN_API + "/ai/chat/completions", { method: "POST", body: JSON.stringify({ model: "kin/flash", messages: [{ role: "user", content: "say hi" }] }) });
    const j = await r.json(); ai = { status: r.status, text: j.choices && j.choices[0].message.content };
  }
  kin(["files", "put", "out.json"], { input: JSON.stringify({ api: process.env.KIN_API, token: !!process.env.KIN_TOKEN, lookErr, ai, groups: JSON.parse(kin(["kins", "--json"]))[0].groups }) });
  kin(["end", "ran " + trig.trigger]);
})();
'''
HTML = '''<!doctype html><html><head><meta charset="utf-8"><title>Spec</title>
<script src="d.js" defer></script><script type="module" src="m.js"></script></head>
<body><p id="d">no</p><p id="m">no</p><p id="r">-</p><p id="a">-</p></body></html>'''
DJS = '''document.getElementById("d").textContent = "deferred ok";
window.addEventListener("message", (e) => { const m = e.data; if (!m || !m.kin) return; if (m.kin === "action") document.getElementById("r").textContent = (m.ok ? "ok:" : "fail:") + m.summary; if (m.kin === "avatar") document.getElementById("a").textContent = m.ok && m.body instanceof Blob ? "avatar blob" : "no avatar"; });
window.go = (n) => parent.postMessage({ kin: "action", name: "go", input: { n } }, "*");
window.av = () => parent.postMessage({ kin: "avatar" }, "*");'''
MJS = 'document.getElementById("m").textContent = "module ok";'
def tarball():
    b = io.BytesIO()
    with tarfile.open(fileobj=b, mode="w:gz") as t:
        for name, text in (("kin.json", json.dumps(MANIFEST)), ("main.js", MAIN), ("screen/index.html", HTML), ("screen/d.js", DJS), ("screen/m.js", MJS)):
            data = text.encode(); ti = tarfile.TarInfo(name); ti.size = len(data); t.addfile(ti, io.BytesIO(data))
    return b.getvalue()
GZ = "/tmp/kin-spec-web.gz"; open(GZ, "wb").write(tarball())

start(["node", os.path.join(HERE, "mock-kindroid.js")], {"MOCK_LOG": "/tmp/kgr-specmock.jsonl", "MOCK_PORT": "47815"})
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
        pg.click("#tab-characters"); pg.fill("#cName", "Ann"); pg.fill("#cAiId", "aiAnn0001"); pg.click("#cSave")
        pg.wait_for_function("document.querySelector('#charMsg').textContent.includes('Saved')")
        pg.click("#tab-games"); pg.wait_for_selector(".game")
        pg.set_input_files("#pickFile", GZ)
        pg.wait_for_selector("dialog[open] h2:has-text('Spec Web is ready')", timeout=20000); pg.click("dialog[open] button:has-text('Done')")
        pg.goto(WEB + "play.html?g=spec-web"); pg.wait_for_timeout(2500)
        fr = pg.query_selector("#screen").content_frame()
        fr.wait_for_selector("#d"); pg.wait_for_timeout(500)
        check("web screen: a <script defer src> runs after the page is read", fr.inner_text("#d") == "deferred ok")
        check("web screen: a <script type=module src> with no imports runs", fr.inner_text("#m") == "module ok")
        fr.evaluate("go(99)"); pg.wait_for_timeout(1500)
        check("web: an action whose input doesn't fit its schema is refused before the run", fr.inner_text("#r").startswith("fail:") and "n is above 9" in fr.inner_text("#r"), fr.inner_text("#r"))
        fr.evaluate("go(3)"); fr.wait_for_function("document.getElementById('r').textContent.startsWith('ok:')", timeout=30000)
        check("web: a valid action runs", "ran action" in fr.inner_text("#r"), fr.inner_text("#r"))
        trig = json.loads(idb_get(pg, "spec-web|trigger.json") or "{}")
        check('web: stdin is {"trigger":"action","action","input","kin"}', trig.get("trigger") == "action" and trig.get("action") == "go" and trig.get("input") == {"n": 3} and trig.get("kin"), json.dumps(trig))
        out = json.loads(idb_get(pg, "spec-web|out.json") or "{}")
        check("web: KIN_API and KIN_TOKEN are set", str(out.get("api", "")).startswith("https://api.kinusercontent.com") and out.get("token") is True, json.dumps(out))
        check("web: $KIN_API/ai/chat/completions is answered by the Kin (through your key, mock API)", (out.get("ai") or {}).get("status") == 200 and (out.get("ai") or {}).get("text"), json.dumps(out.get("ai")))
        check("web: shared/look/ is read-only and kin kins --json has groups", "kin: 403" in str(out.get("lookErr")) and out.get("groups") == [], json.dumps(out))
        check("web: shared/ is kept apart from the app's own files", idb_get(pg, "_shared|note.txt") == "shared by action" and idb_get(pg, "spec-web|shared/note.txt") is None)
        fr.evaluate("av()"); pg.wait_for_timeout(1000)
        check("web: the avatar request is answered (no picture saved for this Kin, so ok:false, never a crash)", fr.inner_text("#a") in ("no avatar", "avatar blob"), fr.inner_text("#a"))
        check("web: no page errors", not errors, str(errors[:2]))
        b.close()
finally:
    for pr in procs: pr.terminate()
bad = [k for k, v in results.items() if not v]
print(f"kin-spec-web: {len(results) - len(bad)} passed, {len(bad)} failed"); sys.exit(1 if bad else 0)
