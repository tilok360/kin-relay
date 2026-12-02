// Kin Relay for Windows: the same Kin Relay as the zip, in its own window. Electron runs Kin Relay's server inside
// this app (no Node.js to install) and shows the lobby. Your API key is encrypted with Windows (DPAPI, via safeStorage).
"use strict";
const { app, BrowserWindow, Menu, shell, dialog, safeStorage, session, ipcMain } = require("electron");
const path = require("path");

// Games that come with Kin Relay live in the program folder; games you add, your key and your saves live in
// %APPDATA%\KinRelay (the program folder is replaced on every update).
// SECURITY: in the packaged app the Kindroid API address is pinned to https://api.kindroid.ai/v1. The environment can
// never redirect your Bearer key: KGR_API_BASE / KGR_API_VERSION are removed and test mode is switched off here.
if (app.isPackaged) {
  process.env.KGR_PACKAGED = "1"; process.env.NODE_ENV = "production";
  for (const k of ["KGR_API_BASE", "KGR_API_VERSION", "KGR_TEST_VAULT", "KGR_PLAINTEXT_SECRETS"]) delete process.env[k];
}
process.env.KGR_USER_GAMES = "1";
process.env.KGR_BUILTIN_GAMES = path.join(__dirname, "games");

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.setAppUserModelId("com.tilok360.kinrelay");

let win = null, kr = null, base = "", secureIpc = null;
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function useWindowsEncryption(S) {
  // Windows and macOS keep the key with the OS's own encryption. On Linux, only with a real keyring.
  if (process.platform === "linux" && process.env.KGR_TEST_VAULT) safeStorage.setUsePlainTextEncryption(true); // tests only
  if (!safeStorage.isEncryptionAvailable()) return;
  if (process.platform === "linux" && safeStorage.getSelectedStorageBackend() === "basic_text" && !process.env.KGR_TEST_VAULT) return;
  S.useVault({ kind: process.platform === "win32" ? "dpapi" : "os", encrypt: (s) => safeStorage.encryptString(s), decrypt: (b) => safeStorage.decryptString(b) });
}

async function boot() {
  const S = require("./lib/store");
  useWindowsEncryption(S);
  kr = require("./server.js");
  let info;
  try { info = await kr.start({ quiet: !process.env.KGR_VERBOSE }); }
  catch (e) { dialog.showErrorBox("Kin Relay couldn't start", "Ports 47900 to 47910 are all in use on this PC (" + e.message + "). Close other copies of Kin Relay and try again."); return app.quit(); }
  base = info.url; // http://localhost:<port>/
  const screens = base.replace("localhost", "127.0.0.1");

  // Nothing here needs the camera, microphone, location or notifications.
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(["clipboard-sanitized-write", "fullscreen"].includes(perm)));

  win = new BrowserWindow({
    width: 1320, height: 900, minWidth: 720, minHeight: 520, show: false, backgroundColor: "#0f0a1c", title: "Kin Relay",
    icon: path.join(__dirname, "icon.png"), autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  Menu.setApplicationMenu(null);
  const guard = require("./lib/nav-guard").makeGuard(base, screens);
  // Links to the web open in your browser; dropping a file never replaces the page (the page itself takes the drop).
  // No page can open a new window: a game screen could otherwise open the lobby or a look-alike of it.
  const openOut = (u) => { const r = guard.windowOpen(u); if (r.external) shell.openExternal(r.external); return { action: "deny" }; };
  win.webContents.setWindowOpenHandler(({ url }) => openOut(url));
  win.webContents.on("will-navigate", (e, url) => { if (!guard.mainFrameAllowed(url)) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
  // A game screen is an iframe: it may only move around inside its own screens (http://127.0.0.1:<port>/apps/...), never to the lobby/Settings.
  win.webContents.on("will-frame-navigate", (e) => { if (e.isMainFrame ? !guard.mainFrameAllowed(e.url) : !guard.subFrameAllowed(e.url)) e.preventDefault(); });
  // Anything else that gets a web page (a <webview>, a popup, a new window) is locked the same way.
  app.on("web-contents-created", (_e, wc) => {
    wc.setWindowOpenHandler(({ url }) => openOut(url));
    wc.on("will-attach-webview", (ev) => ev.preventDefault());
    if (wc !== win.webContents) wc.on("will-navigate", (ev, url) => { if (!guard.mainFrameAllowed(url) && !guard.subFrameAllowed(url)) ev.preventDefault(); });
  });
  // Privileged IPC: there are no ipcMain channels today and the pages have no preload. If one is ever added it MUST go
  // through these two, which accept only the top frame of the lobby window (a game screen can never call them).
  const trusted = (ev) => guard.senderAllowed({ url: ev.senderFrame && ev.senderFrame.url, isMainFrame: !!ev.senderFrame && ev.senderFrame === ev.sender.mainFrame, isLobbyWindow: !!win && ev.sender === win.webContents });
  secureIpc = {
    handle: (ch, fn) => ipcMain.handle(ch, (ev, ...a) => { if (!trusted(ev)) throw new Error("not allowed"); return fn(ev, ...a); }),
    on: (ch, fn) => ipcMain.on(ch, (ev, ...a) => { if (trusted(ev)) fn(ev, ...a); }),
  };
  win.webContents.on("before-input-event", (e, input) => { // F5 reload, Ctrl+Shift+I stays off in the shipped app
    if (input.type === "keyDown" && (input.key === "F5" || (input.control && input.key.toLowerCase() === "r"))) win.webContents.reload();
  });
  win.once("ready-to-show", () => win.show());
  win.on("closed", () => { win = null; });
  await win.loadURL(base);
}

app.whenReady().then(boot).catch((e) => { console.error(e); dialog.showErrorBox("Kin Relay couldn't start", String((e && e.stack) || e).slice(0, 800)); app.quit(); });
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => { try { kr && kr.stop(); } catch {} });
