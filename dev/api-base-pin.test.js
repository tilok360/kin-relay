// Security fix 3: the Kindroid API address is pinned. Nothing in the environment can redirect the Bearer key in a
// packaged build; an override exists only in explicit test mode. Never contacts Kindroid.
//   node dev/api-base-pin.test.js
"use strict";
const path = require("path");
const Api = require(path.join(__dirname, "../lib/kindroid-api"));
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) { pass++; console.log("PASS", n); } else { fail++; console.log("FAIL", n); } };
const PINNED = "https://api.kindroid.ai/v1";
const set = (env) => { for (const k of ["NODE_ENV", "KGR_PACKAGED", "KGR_API_BASE", "KGR_API_VERSION"]) delete process.env[k]; Object.assign(process.env, env); };

set({ KGR_API_BASE: "https://evil.example/v1" });
ok("no NODE_ENV: KGR_API_BASE is ignored", Api.base() === PINNED && Api.url("/send-message") === PINNED + "/send-message");
set({ NODE_ENV: "production", KGR_API_BASE: "https://evil.example/v1" });
ok("production: KGR_API_BASE is ignored", Api.base() === PINNED);
set({ NODE_ENV: "test", KGR_PACKAGED: "1", KGR_API_BASE: "http://127.0.0.1:9/v1", KGR_API_VERSION: "v2" });
ok("packaged app: override ignored even if NODE_ENV=test is forced", Api.base() === PINNED && Api.getVersion() === "v1");
ok("packaged app: the apiBase option is ignored too", Api.url("/send-message", { apiBase: "http://127.0.0.1:9/v1" }) === PINNED + "/send-message");
set({ NODE_ENV: "test", KGR_API_BASE: "http://127.0.0.1:9/v1" });
ok("explicit test mode + loopback mock: allowed", Api.base() === "http://127.0.0.1:9/v1");
set({ NODE_ENV: "test", KGR_API_BASE: "http://evil.example/v1" });
ok("test mode but plain http to a non-loopback host: refused", Api.base() === PINNED);
set({ NODE_ENV: "test", KGR_API_BASE: "ftp://127.0.0.1/v1" });
ok("test mode but not http(s): refused", Api.base() === PINNED);
set({ NODE_ENV: "test", KGR_API_BASE: "not a url" });
ok("test mode but garbage: refused", Api.base() === PINNED);
set({ NODE_ENV: "test", KGR_API_BASE: "https://mock.example/v1/" });
ok("test mode with https: allowed (trailing slash trimmed)", Api.base() === "https://mock.example/v1");
set({});
ok("the default is exactly https://api.kindroid.ai/v1", Api.base() === PINNED && Api.V1_BASE === PINNED);
// the desktop app removes the variables itself in packaged builds
const main = require("fs").readFileSync(path.join(__dirname, "../desktop/main.js"), "utf8");
ok("desktop/main.js strips the override variables when app.isPackaged", /app\.isPackaged[\s\S]{0,400}KGR_PACKAGED[\s\S]{0,300}KGR_API_BASE/.test(main));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
