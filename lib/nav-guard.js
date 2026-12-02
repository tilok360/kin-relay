// Who may load what inside the Kin Relay desktop window. Pure functions (no Electron needed) so they can be tested.
//
// Kin Relay's own pages (the lobby, Settings, where keys are typed) live on one web origin: http://localhost:<port>.
// An imported game's screen is served from a DIFFERENT origin, http://127.0.0.1:<port>/apps/<slug>/..., inside a
// sandboxed iframe. These rules keep a game screen from ever reaching the lobby or anything privileged:
//   - the main window may only navigate within the lobby origin (everything else opens in your browser);
//   - a frame (a game screen) may only navigate within the screens origin, under /apps/ (never the lobby, never the web);
//   - a window.open from anywhere is refused (https links are handed to your browser instead);
//   - a privileged IPC message is accepted only from the top frame of the lobby window, at the lobby origin.
"use strict";

function originOf(u) { try { const x = new URL(String(u)); return x.origin === "null" ? "" : x.origin; } catch { return ""; } }
function pathOf(u) { try { return new URL(String(u)).pathname; } catch { return ""; } }

function makeGuard(base, screens) {
  const lobby = originOf(base), screenOrigin = originOf(screens);
  const isLobbyUrl = (u) => !!lobby && originOf(u) === lobby;
  const isScreenUrl = (u) => !!screenOrigin && originOf(u) === screenOrigin && /^\/apps\/[a-z0-9-]+\//.test(pathOf(u));
  return {
    lobby, screenOrigin, isLobbyUrl, isScreenUrl,
    // top-level navigation of the Kin Relay window
    mainFrameAllowed: (u) => isLobbyUrl(u),
    // navigation of any iframe (a game screen): only its own screens, or a blank frame
    subFrameAllowed: (u) => isScreenUrl(u) || /^about:(blank|srcdoc)$/.test(String(u)),
    // window.open / target=_blank from any page: never opens a window; only https goes to the browser
    windowOpen: (u) => ({ action: "deny", external: /^https:\/\//i.test(String(u)) && !isLobbyUrl(u) && !originOf(u).startsWith("http://127.0.0.1") ? String(u) : "" }),
    // privileged IPC: the sender must be the top frame of the lobby window, showing a lobby page
    senderAllowed: (s) => !!s && s.isMainFrame === true && s.isLobbyWindow === true && isLobbyUrl(s.url),
  };
}

module.exports = { makeGuard, originOf };
