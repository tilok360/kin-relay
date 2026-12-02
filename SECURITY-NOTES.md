# Kin Relay: security notes (changes after the v1.3.3 community audit)

1. **Connected-service credentials are sealed at rest.** The Kindroid API key, app sign-ins (`secrets.json`: Twitch, Joystick,
   Lovense...), a relay's lock code (`relay-code.json`), a relay address's `?k=` access code (`relay-access.json`; it is
   no longer left in `settings.json`) and each game's mailbox secrets (`apps/<slug>/relay.json`) are all encrypted with the
   OS (Electron `safeStorage`: Windows DPAPI / macOS Keychain / Linux keyring). Files written by v1.3.3 or earlier are sealed
   automatically the first time the app starts with OS encryption. A sign-in is handed only to the game that asked for it,
   only toward the host named in its grant, and only over https/wss (or a local address). Logs scrub every secret value.
   Phone/web: AES-GCM with a non-extractable WebCrypto key kept in the app's own storage.
2. **No silent plaintext fallback.** Without OS encryption (the zip, Linux/Wine without a keyring) secrets are held in memory
   for the session only and Settings says so. Plain files are written only if the person ticks the opt-in in Settings
   (or sets `KGR_PLAINTEXT_SECRETS=1` for headless/test use; ignored in the packaged app).
3. **API address pinned.** `https://api.kindroid.ai/v1`. `KGR_API_BASE` / `KGR_API_VERSION` / `apiBase` work only when
   `NODE_ENV=test` and never in the packaged app (`desktop/main.js` strips them when `app.isPackaged`); an override must be
   https or a loopback http mock.
4. **Game screens are isolated.** Screens run in a sandboxed iframe on a different origin (`127.0.0.1`) from the lobby
   (`localhost`). `lib/nav-guard.js` (used by `desktop/main.js`) blocks a game frame from navigating anywhere but its own
   `/apps/<slug>/` pages, blocks every `window.open`/`<webview>`, and any IPC must come from the lobby window's top frame.
   The server refuses to serve the lobby into a frame (`Sec-Fetch-Dest`), to cross-site callers, or on the screens origin.
5. **Relay privacy.** Remote relays must be `https://` (`wss://`); `http://`/`ws://` only for localhost/loopback/link-local
   and private LAN addresses. Table/room deliveries are end-to-end encrypted (envelope v2, `lib/table-auth.js`:
   HKDF-SHA256 from the table key, HMAC-SHA256 counter-mode stream, encrypt-then-MAC). The relay sees only ciphertext plus
   the sender's random id and the mailbox name. Older v1 (signed, unencrypted) deliveries are still *accepted*; nothing is
   sent as v1, so copies on older versions cannot read newer ones: everyone at a table should update.

Not covered: files a *game itself* writes into its own folder (a room's saved invite key, `apps/<slug>/files/cfg.json`) are
game data and are not encrypted by Kin Relay.

Tests: `node dev/secrets-at-rest.test.js`, `api-base-pin.test.js`, `game-isolation.test.js`, `relay-https.test.js`,
`table-e2ee.test.js`.
