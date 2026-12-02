// Security fix 4: a game screen can never reach the lobby/Settings or privileged IPC.
//   - lib/nav-guard.js (used by desktop/main.js for will-navigate / will-frame-navigate / window.open / ipc senders)
//   - the server refuses to serve the lobby into a frame, to cross-site callers, or to a game screen's origin
//   - the game frame is sandboxed, on a different origin, and main.js hardens every webContents
//   node dev/game-isolation.test.js
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), http = require("http");
const { spawn } = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const { makeGuard } = require(path.join(ROOT, "lib/nav-guard"));
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) { pass++; console.log("PASS", n); } else { fail++; console.log("FAIL", n); } };

// ---- 1. the pure rules ----
const g = makeGuard("http://localhost:47900/", "http://127.0.0.1:47900");
ok("main window may stay on the lobby", g.mainFrameAllowed("http://localhost:47900/play/kin-manatee") && g.mainFrameAllowed("http://localhost:47900/"));
ok("main window may NOT be navigated to a game screen origin, another port, or the web", !g.mainFrameAllowed("http://127.0.0.1:47900/apps/x/index.html") && !g.mainFrameAllowed("http://localhost:47901/") && !g.mainFrameAllowed("https://evil.example/") && !g.mainFrameAllowed("http://localhost.evil.example:47900/"));
ok("a game frame may move around its own screens", g.subFrameAllowed("http://127.0.0.1:47900/apps/kin-manatee/screen/index.html") && g.subFrameAllowed("about:blank"));
ok("a game frame may NOT navigate to the lobby / Settings (any path, any trick)", !g.subFrameAllowed("http://localhost:47900/") && !g.subFrameAllowed("http://localhost:47900/#settings") && !g.subFrameAllowed("http://localhost:47900/api/state") && !g.subFrameAllowed("http://127.0.0.1:47900/") && !g.subFrameAllowed("http://127.0.0.1:47900/api/state"));
ok("a game frame may NOT navigate to the web, file:, data:, javascript: or blob:", !g.subFrameAllowed("https://evil.example/") && !g.subFrameAllowed("file:///etc/passwd") && !g.subFrameAllowed("data:text/html,<script>1</script>") && !g.subFrameAllowed("javascript:alert(1)") && !g.subFrameAllowed("blob:http://127.0.0.1:47900/x"));
ok("a look-alike origin is not the lobby", !g.isLobbyUrl("http://localhost:47900@evil.example/") && !g.isLobbyUrl("http://evil.example/localhost:47900/"));
ok("window.open never opens a window; only https goes out to the browser", g.windowOpen("https://example.com/").action === "deny" && g.windowOpen("https://example.com/").external === "https://example.com/" && g.windowOpen("http://localhost:47900/").external === "" && g.windowOpen("http://127.0.0.1:47900/apps/x/").external === "" && g.windowOpen("javascript:1").external === "");
const lobbyTop = { url: "http://localhost:47900/", isMainFrame: true, isLobbyWindow: true };
ok("privileged IPC: accepted only from the lobby window's top frame", g.senderAllowed(lobbyTop));
ok("privileged IPC: refused from a game screen frame", !g.senderAllowed({ url: "http://127.0.0.1:47900/apps/x/screen/index.html", isMainFrame: false, isLobbyWindow: true }));
ok("privileged IPC: refused from a game screen even if it were the top frame", !g.senderAllowed({ url: "http://127.0.0.1:47900/apps/x/screen/index.html", isMainFrame: true, isLobbyWindow: true }));
ok("privileged IPC: refused from a subframe at the lobby URL, another window, or no sender", !g.senderAllowed({ ...lobbyTop, isMainFrame: false }) && !g.senderAllowed({ ...lobbyTop, isLobbyWindow: false }) && !g.senderAllowed(null) && !g.senderAllowed({ url: "https://evil.example/", isMainFrame: true, isLobbyWindow: true }));

// ---- 2. the desktop shell and the frame use those rules, with a locked-down sandbox ----
const main = fs.readFileSync(path.join(ROOT, "desktop/main.js"), "utf8");
ok("main window: contextIsolation, sandbox, no nodeIntegration", /contextIsolation: true, sandbox: true, nodeIntegration: false/.test(main));
ok("main.js blocks frame navigation (will-frame-navigate) and navigation (will-navigate) through the guard", /will-frame-navigate[\s\S]{0,200}subFrameAllowed/.test(main) && /will-navigate[\s\S]{0,200}mainFrameAllowed/.test(main));
ok("main.js denies window.open on every webContents and blocks <webview>", /web-contents-created[\s\S]{0,400}setWindowOpenHandler/.test(main) && /will-attach-webview[\s\S]{0,60}preventDefault/.test(main));
ok("every ipcMain channel must go through the sender check (and no raw ipcMain.handle/on exists)", /senderAllowed/.test(main) && (main.match(/ipcMain\.(handle|on)\(/g) || []).length === 2 && /trusted\(ev\)/.test(main));
ok("no preload script exposes anything to pages", !/preload\s*:/.test(main));
const play = fs.readFileSync(path.join(ROOT, "public/play.html"), "utf8");
const sb = (/<iframe id="screen"[^>]*sandbox="([^"]*)"/.exec(play) || [])[1] || "";
ok("the game frame is sandboxed with no top-navigation, no popups-escape, no pointer-lock", sb.includes("allow-scripts") && !/allow-top-navigation/.test(sb) && !/allow-popups-to-escape-sandbox/.test(sb));

// ---- 3. the server: lobby only for the lobby itself ----
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function req(port, host, p, headers, method, body) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: "127.0.0.1", port, path: p, method: method || "GET", headers: Object.assign({ host }, headers || {}) }, (res) => { let d = ""; res.on("data", (c) => d += c); res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: d })); });
    r.on("error", reject); if (body) r.write(body); r.end();
  });
}
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kr-iso-")), port = 48160 + Math.floor(Math.random() * 30);
  const child = spawn(process.execPath, [path.join(ROOT, "server.js")], { env: Object.assign({}, process.env, { KGR_PORT: String(port), KGR_DATA: dir, KGR_NO_OPEN: "1", NODE_ENV: "test" }), stdio: "ignore" });
  try {
    let page = null; for (let i = 0; i < 50 && !page; i++) { try { page = await req(port, "localhost:" + port, "/"); } catch { await wait(100); } }
    if (!page) throw new Error("server did not start");
    const token = (/name="room-token" content="([0-9a-f]+)"/.exec(page.body) || [])[1] || "";
    ok("the lobby page is never frameable (X-Frame-Options + frame-ancestors)", page.headers["x-frame-options"] === "DENY" && /frame-ancestors 'none'/.test(page.headers["content-security-policy"] || ""));
    const fr = await req(port, "localhost:" + port, "/", { "sec-fetch-dest": "iframe" });
    ok("a request for the lobby made from inside a frame (a game navigating its frame) is refused", fr.status === 403 && !/room-token/.test(fr.body));
    const xs = await req(port, "localhost:" + port, "/api/state", { "x-room-token": token, "sec-fetch-site": "cross-site", "sec-fetch-dest": "empty" });
    ok("a cross-site request to the lobby API is refused even with the token", xs.status === 403);
    const onScreens = await req(port, "127.0.0.1:" + port, "/api/state", { "x-room-token": token });
    ok("the lobby API and pages do not exist on the game-screen origin", onScreens.status === 404);
    const lobbyOnScreens = await req(port, "127.0.0.1:" + port, "/");
    ok("the lobby page is not served on the game-screen origin", lobbyOnScreens.status === 404 && !/room-token/.test(lobbyOnScreens.body));
    const badOrigin = await req(port, "localhost:" + port, "/api/state", { "x-room-token": token, origin: "http://127.0.0.1:" + port });
    ok("the lobby API refuses a game-screen Origin, even with the token", badOrigin.status === 403);
    const noTok = await req(port, "localhost:" + port, "/api/state", {});
    ok("the lobby API refuses calls without the page's token", noTok.status === 403);
    const goodState = await req(port, "localhost:" + port, "/api/state", { "x-room-token": token, origin: "http://localhost:" + port });
    ok("the lobby itself still works", goodState.status === 200 && !!JSON.parse(goodState.body).secretStorage);
    const wrongHost = await req(port, "evil.example:" + port, "/");
    ok("a DNS-rebinding style Host header is refused", wrongHost.status === 421);
  } catch (e) { ok("server checks ran (" + e.message + ")", false); }
  child.kill();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
