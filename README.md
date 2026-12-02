# Kin Relay

Play your Kindroid games on Windows, Mac, Android and iPhone, add any Kindroid app by dragging in its **Get its code** file, and host tables for friends. Kin Relay does not use Kindroid **Apps credits** (the monthly pool for building and running apps inside Kindroid). Playing with a Kin still needs a Kindroid subscription and goes through Kindroid's public API; see About credits below.

Made by tilok360 · free and open source (MIT) · play chips only · a fan-made tool, not made by or connected to Kindroid.

## Download

Pick your device. Every link always points at the newest version.

| Device | Download | Notes |
|---|---|---|
| **Windows 10/11** | **[Kin-Relay-Setup.exe](https://github.com/tilok360/kin-relay/releases/latest/download/Kin-Relay-Setup.exe)** (about 110 MB) | Installer. Also: [portable zip](https://github.com/tilok360/kin-relay/releases/latest/download/Kin-Relay-Portable.zip) |
| **Mac, Apple Silicon** (M1 or newer) | **[Kin-Relay-Mac-AppleSilicon.zip](https://github.com/tilok360/kin-relay/releases/latest/download/Kin-Relay-Mac-AppleSilicon.zip)** | Unzip, drag **Kin Relay** into Applications |
| **Mac, Intel** | **[Kin-Relay-Mac-Intel.zip](https://github.com/tilok360/kin-relay/releases/latest/download/Kin-Relay-Mac-Intel.zip)** | Same steps |
| **Android** | **[Kin-Relay.apk](https://github.com/tilok360/kin-relay/releases/latest/download/Kin-Relay.apk)** (about 1 MB) | Sideload (not on Google Play) |
| **iPhone / iPad** | **[Open Kin Relay in Safari](https://tilok360.github.io/kin-relay/)** | Free web app, add it to your Home Screen |
| Checksums | [SHA256SUMS.txt](https://github.com/tilok360/kin-relay/releases/latest/download/SHA256SUMS.txt) | |

### Adding your own Kindroid apps
Drop the file from an app's **Get its code**, or a whole Kindroid backup/export (it holds `programs.json`, `code/` and `data/`). Backups add every app in them and bring their saves over without overwriting anything you already have here.

### Windows
1. Double-click **Kin-Relay-Setup.exe**.
2. Windows may show **"Windows protected your PC"**. Kin Relay is free and isn't code-signed (a signing certificate costs money every year), so Windows doesn't recognise it yet. Click **More info**, then **Run anyway**.
3. Click **Install**. It installs just for you (no administrator needed), adds Kin Relay to your Start menu and desktop, and opens it.

To remove it, go to Windows Settings > Apps > Kin Relay > Uninstall. No installer? Unzip the portable zip and double-click `Start Kin Relay.bat`. It runs in your browser and downloads a private copy of Node.js the first time if you don't have one. On Linux, run `start-kin-relay.sh` (Node.js 22 or newer).

### Mac
Kin Relay for Mac is free and not signed by Apple (that needs a paid developer account), so the first time macOS will say it can't verify it. The app is ad-hoc signed, and this is how to open it:
1. Unzip the download and drag **Kin Relay** into **Applications**.
2. In Applications, **right-click (or Control-click) Kin Relay and choose Open**, then click **Open** in the box that appears.
3. If macOS only offers "Done" or "Move to Trash", press **Done**, open **System Settings > Privacy & Security**, scroll down to "Kin Relay was blocked" and click **Open Anyway**. Enter your password, then **Open**.
4. Still says the app is "damaged"? Open Terminal and run `xattr -cr "/Applications/Kin Relay.app"`, then open it again. That only removes the "downloaded from the internet" flag.

You only do this once. It hasn't been tried on a real Mac yet (it was built and checked on Linux), so tell tilok360 if something doesn't open. There's no .dmg because a .dmg can only be built on a Mac.

### Android
1. On your phone, open the **Kin-Relay.apk** link and download it.
2. Open the file. Android asks permission to **install unknown apps** for the app you opened it from (Chrome, Files...). Turn on **Allow from this source**, go back, and tap **Install**. Google Play Protect may say it hasn't seen the app before: choose **Install anyway**.
3. Open **Kin Relay**. Turn the permission off again afterwards if you like.

The app is signed with its own free key, not Google Play's, so it's installed by hand and updated by installing a newer .apk over it. It asks for the Internet permission only. Android 8 or newer.

### iPhone and iPad
1. Open **[tilok360.github.io/kin-relay](https://tilok360.github.io/kin-relay/)** in **Safari**.
2. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
3. Open Kin Relay from your Home Screen. It opens full screen like an app and works offline after the first visit.

It's a free web app, so there's no App Store and no download to approve. iPhone keeps a Home Screen app's storage apart from Safari's, so set up your key and Kins in the Home Screen app (or move Kins with Export and Import).

### What works on each device
| | Windows / Mac | Android / iPhone |
|---|---|---|
| The 16 games and apps that come with it | yes | yes (Co-Host and KinTouch need the Windows, Mac or Android app) |
| Play with your Kin (your key, Kindroid's API) | yes | yes |
| Characters, Import and Export | yes | yes |
| Add a game from a "Get its code" file | drag and drop | tap to pick the file |
| Tables with friends | yes (also host a relay on your PC) | yes, while the app is open on screen |
| Added games that wait for your Kin to answer in a single blocking step | yes | no (the games that come with Kin Relay are fine) |
| Run a relay for others on your device | yes | no (use the free Cloudflare relay) |
| Apps that stay on (Co-Host), app sign-ins, daily updates | yes, while Kin Relay is open | Android app: yes while open; web/iPhone: daily updates when you open the app, no sign-ins |

On a phone or in the web app there's no PC behind it: the games run inside the app, your API key stays in that app's storage on the device, and nothing but Kindroid's API and your relay is contacted. Kindroid's API accepts calls straight from the app, so no go-between server is involved and your key is never sent anywhere else.

## First start

![Welcome](docs/screenshots/welcome.png)

Solo games work right away, offline. To play with your Kin, there are two short steps:

1. **Settings.** Paste your Kindroid API key (Kindroid: Profile > Preferences > API & Integrations; it starts with `kn_`), then press **Test**. Kin Relay tells you plainly whether Kindroid accepted it. The key is saved only on your PC. In the Windows app it's encrypted by Windows for your account (DPAPI), and so are app sign-ins, relay codes and table secrets; without system encryption they're kept in memory only unless you opt in (see `SECURITY-NOTES.md`).
2. **Characters.** Add your Kin: a name and its **AI ID** (at the very bottom of the Kin's settings in Kindroid). You can also add a picture and notes. Add as many Kins as you like, and pick which ones play each game.

| Settings | Characters |
|---|---|
| ![Settings](docs/screenshots/settings.png) | ![Characters](docs/screenshots/characters.png) |

### Import and Export your Kins
On **Characters**, **Import** reads the **data export** from Kindroid (the `.jsonl` file), a file saved by Kin Relay's own **Export**, or a Kin Studio character file. Chat history in the file is skipped and never leaves your device. You get a list with a picture, name and AI ID for each Kin, tick the ones you want, and if a Kin is already there you choose **Update** or **Skip**. API keys are never imported. **Export** saves a Kin Relay file (with pictures, never your key) or a Kin Studio file. Everything stays on your device; keep exported files private because they hold your Kins' profiles.

| Import | On Android |
|---|---|
| ![Import](docs/screenshots/import-picker.png) | ![Import on Android](docs/screenshots/android-import.png) |

(These pictures use made-up example Kins.)

### Picking a Kin inside a game
Every game gets **all** your saved Kins (each needs an AI ID, which Kin Relay checks when you add or import it). Inside a game, the lists where you pick a Kin show every one of them with a picture, and a **search box** appears when you have more than 8. The **Kins** button at the top of a game narrows which Kins that game gets (leave it unticked to give the game all of them).

**About "credits":** games made for Kindroid label some modes "uses credits". In Kin Relay those labels are rewritten: the game runs on your device, and when a Kin plays it answers through **your own Kindroid API key** (`kn_`, from Profile → Preferences → API & Integrations) as a normal Kin message, not **Kindroid Apps credits**. Kindroid's published docs (updated 30 Nov 2026) treat Apps credits as a separate pool for building and running apps *inside Kindroid* (600 / month on a standard plan, 1,500 Ultra, 3,600 Max; runtime uses a small number of those credits). The public `kn_` API is documented to need an active subscription or trial (or leftover preview messages); subscribers are described as having unlimited access to Kindroid's flagship models, with a shared limit of 10 API requests per 30 seconds. Kindroid does not document a per-message Apps-credit charge for API calls. Kin Relay cannot see your account, so check it after a first session. Voice and selfie credits are not used here: Kindroid's public API has no voice or picture endpoint. If you instead run the same app as a Library copy *inside Kindroid*, that copy's runtime still uses Apps credits, and voice or selfies there use your usual audio and selfie credits. A coding-tools key from Apps settings is a different key: it is for building apps in Claude Code, Codex or similar, and Kindroid says that work runs on the coding tool's subscription, not your Apps credits.

### Table chat: the Kins talk back
At a Kin Hold'em or Kin Casino table, anyone's chat line (yours, a friend's, or a Kin's) can get a reply from a Kin, so the table talks like a table. Whoever you speak to (`@Name`, or "Name, ..." at the start) answers first; otherwise the Kin that has been quiet longest chimes in, and a Kin's reply can start one more reply. It never goes past **3 Kin lines in a row** without a person speaking, each Kin rests a bit between lines, and Kin Relay waits out Kindroid's limit of **10 requests per 30 seconds** while **"X is typing..."** shows. After a big hand one Kin may react. Each Kin speaks through its **owner's** key on the owner's PC. If a Kin can't answer (no key, wrong key, offline, hourly limit) the chat says so. The OOC tab is people only: a Kin never sees it. Your name at tables comes from Settings (or the persona in your Kindroid export when you import). The **Kins** panel in Hold'em can turn Kin chat off, or make a Kin's lines wait for your OK.

### Rooms, Kin-manatee and group chat
**kin-roomsPlus** is a chat room for people and their Kins. Host a room, share the invite code, and friends join from their own Kin Relay through the relay. Every Kin in the room can answer anyone (a person or another Kin) the same way as at the card tables: the Kin you name answers first, at most 3 Kin lines in a row, **"X is typing..."** on every screen, and a plain reason in the chat if a Kin can't answer. Each Kin answers through its own person's key. What the room tells a Kin is kept on your PC and given to that Kin with its next questions in that app. Kindroid's API has no voice or picture endpoint, so Kin voice notes and selfies can't be made here; **Read aloud** uses your device's own voice instead. **Cards Against Kin-manatee** table chat works the same way (Solo, My Kins and hosted tables).

**One group-chat conductor for every table.** Hold'em, Casino, Cards Against Kin-manatee and RoomsPlus all use the same speaker picker (`lib/conductor.js`, copied into each app by `dev/sync-conductor.js`), modelled on Kindroid group chat. After each line it picks ONE next speaker, or nobody: a Kin spoken to (`@Name`, or `Name,` at the start; `@all` answers one after another), otherwise by how well the line fits each Kin, who has been quiet longest, who the last speaker was talking with, and each Kin's personality (read from its profile on your PC). Only one Kin writes at a time, after a short natural pause, and a different Kin may follow up (3 Kin lines in a row at most; a person speaking resets it). In hosted play only the host decides. It asks the owner's own copy to write the line (so that person's key is used) with a request id that is answered once, so no line is written twice. Apps with one Kin (Kin Games, Battleship, Chess Clash, Guesses Who, Co-Host) have nobody to choose between.

### The apps that come with Kin Relay
Each card's **What works here** says how well it works here and what was tested.

| App | Here | Notes |
|---|---|---|
| Kin Hold'em, Kin Casino | works fully | group table chat |
| Cards Against Kin-manatee | works fully | group table chat, your name instead of "Host" |
| Kin Games: Table & Arcade, Board & Cards | works fully | Kins talk with each move (no table chat in these) |
| Kin Battleship, Chess Clash | works fully | solo free, or your Kin plays through your key |
| Milo the Mind Reader (kin-guesses-who) | works fully | solo is free and offline; "With my Kin" uses your key; hunches are checked on Wikipedia (internet) |
| Kin Backup, Kin Workshop, Vignette Prompt Workshop, Vignette Prompt Partner | works fully | exports save to Downloads |
| kin-roomsPlus | mostly | no Kin voice notes or selfies (not in Kindroid's API) |
| Sky Watch | mostly | daily update only while Kin Relay is open (catches up when opened) |
| Kin Co-Host | mostly | stays connected while Kin Relay is open; Twitch/Joystick sign-ins go in Settings > App sign-ins; not tested live |
| KinTouch | mostly | needs your Lovense developer token (App sign-ins) and a relay; not tested with a real toy |

**App sign-ins** (Settings): an app that needs a sign-in (a Twitch chat token, a Lovense token) asks for it here. It's saved only on your PC and is only ever sent to the one site the app named.

## What's inside

- **Games and apps that come with it:** the 16 above (tilok360's Kindroid apps).
- **Drag and drop any Kindroid app:** in Kindroid, open an app's menu and tap **Get its code**, then drag the `.gz` onto the Kin Relay window. Kin Relay checks it safely: no files outside its folder, size limits, and nothing in it runs while it's added. It then tells you what works here and what can't work outside Kindroid.
- **Play with your Kin:** your Kin is asked through Kindroid's public API with your own key. These are normal Kin messages, not Apps runs.
- **Tables with friends:** everyone uses the same free relay, which you can run on your PC, on a free tunnel, or on a free Cloudflare Workers or Render host. On a PC you can **lock the relay with a code** (Settings → Run a relay on this PC → Lock my relay with a code). Host screens show a **QR code and a short invite link** so friends can join with the room already filled in; you choose whether that link also includes the lock code. The host deals with secure random numbers, hidden cards go only to their owner, and each player's Kin uses that player's own key on their own PC. An invite code only authorizes a join request; after the host admits a guest, that guest gets their own signing key for every move and chat line, and removing them drops that key immediately. See `README.txt`, "How to host".

![Games](docs/screenshots/games.png)

## Good to know

- Kindroid allows 10 API requests every 30 seconds per account, and Kin Relay waits its turn.
- In "In your chat" mode, the game's questions and your Kin's answers show up in your chat with that Kin. "Quietly" mode needs a share code and a subscription.
- Kindroid's public docs do not charge Apps credits for `kn_` API messages, and they describe subscriber chat as unlimited (rate-limited). Kin Relay still cannot see your account, so check it after a first session, and read Kindroid's current terms (the API is public and documented, but the terms do not spell out third-party tools like this in detail).
- Your Kin's voice and selfies don't work outside Kindroid (its API has no voice or picture endpoint). Apps can read your recent chat with a Kin (`kin chat`) but can't post into it. Scheduled and always-on apps run only while Kin Relay is open.

## For app makers and developers

- `SECURITY-NOTES.md`: how secrets are stored (OS-encrypted, never silently in plain text), the pinned API address, game-screen isolation, HTTPS-only remote relays and end-to-end encrypted tables (1.3.4).
- `ADAPTER-GUIDE.md`: how Kin Relay runs Kindroid apps (the screen bridge, the `kin` command shim, and the relay protocol).
- `server.js` is the app (plain Node.js with no packages). `relay.js` is the relay. `cloudflare/` has the Workers relay. `desktop/` builds the Windows installer and the Mac zips (Electron and electron-builder; `cd desktop && npm install && node build.js dist` or `node build.js mac`; the Windows build needs wine on Linux, and `desktop/zipapp.py` zips a Mac app). `web/` builds the web and iPhone app (`node web/build.js`, output in `web-dist/`, which can be hosted anywhere static), and `android/` builds the Android app (`android/build.sh`, needs a JDK and the Android SDK command-line tools; set `KR_KEYSTORE` to your own key file, and keep that file safe, because updates need the same key).
- Tests are in `dev/`: `smoke.py` (headless Chrome: solo, Kin via a mock API, a two-player table, drag-and-drop), `desktop-ui.test.py` (the Electron window), `chario.test.js` and `chars-ui.test.py` (Import and Export, with made-up fixtures in `dev/fixtures/`), `kins-in-games.test.py` and `web-kins.py` (44 Kins imported, every game lists them), `table-chat.test.py` (Kins answer in Chat at Hold'em and Casino tables, one PC and two PCs, against a mock API), `rooms-chat.test.py` and `manatee-chat.test.py` (group chat in kin-roomsPlus and Kin-manatee across two PCs), `apps.test.py` and `apps-deep.test.py` (every bundled app opens and does its main thing), `runtime-cmds.test.js` (the `kin` commands, sign-ins, always-on apps), `kin-spec.test.js` and `kin-spec-web.test.py` (the Kindroid Workshop guide's runtime rules: trigger JSON, KIN_API, shared/, action schemas, tells, KIN_MOCK), `kin-garden.test.js` and `kin-garden-web.test.py` (a real added app, Kin Garden, on the PC runtime and in the phone/web build; its "Get its code" file is in `dev/fixtures/`), `web-smoke.py` (the phone/web app as two phones), `installer.test.js`, and `relay-protocol.test.js <relay URL>`, and `relay-lock.test.js` (lock codes, QR invites, join links), `table-keys.test.js` (per-guest signing keys: spoofing and kicked keys fail). They never contact Kindroid. The drag-and-drop tests need a "Get its code" download saved as `samples/kindroid-get-code-sample.gz`, which isn't included here.
