// Kindroid API adapter hedge: v1 default, v2 stub, health check. Uses a local mock (never contacts Kindroid).
"use strict";
const http = require("http");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");

let pass = 0, fail = 0;
const check = (n, ok, d = "") => { (ok ? pass++ : fail++); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };

function listen(handler) {
  const srv = http.createServer((req, res) => handler(req, res));
  return new Promise((resolve) => srv.listen(0, "127.0.0.1", () => resolve(srv)));
}

(async () => {
  process.env.NODE_ENV = "test"; // explicit test mode: the only time KGR_API_BASE / apiBase may redirect the API
  delete process.env.KGR_API_VERSION;
  const Api = require(path.join(ROOT, "lib/kindroid-api"));
  Api.setVersion("v1");

  check("v1 is the default", Api.getVersion() === "v1");
  check("default base is the public v1 URL", Api.base() === "https://api.kindroid.ai/v1");
  check("v1 send-message URL", Api.url("/send-message") === "https://api.kindroid.ai/v1/send-message");
  check("v1 pathFor sendMessage", Api.pathFor("sendMessage") === "/send-message");
  check("apiBase override (tests) is prefixed as today", Api.url("/send-message", { apiBase: "http://127.0.0.1:9/v1" }) === "http://127.0.0.1:9/v1/send-message");
  check("v2 paths are TODO and unpublished", Api.V2_BASE == null && Object.keys(Api.V2_PATHS).length === 0);

  Api.setVersion("v2");
  let threw = null;
  try { Api.url("/send-message"); } catch (e) { threw = e; }
  check("v2 setting refuses to invent an endpoint", threw && threw.kind === "api_unready" && /not published/i.test(threw.message));
  check("v2 message is plain language", /no official v2 addresses/i.test(Api.v2UnavailableMessage()));
  Api.setVersion("v1");

  check("ordinary Kin-not-found 404 is not an API change", Api.inspectResponse(404, "Kindroid could not find that Kin").changed === false);
  check("410 Gone is an API change", Api.inspectResponse(410, "Gone").changed === true && /410 Gone/.test(Api.inspectResponse(410, "Gone").message));
  check("HTML 404 is an API change", Api.inspectResponse(404, "<!DOCTYPE html><html><title>Not Found</title></html>").changed === true);
  check("missing-route 404 is an API change", Api.inspectResponse(404, "Cannot GET /v1/send-message").changed === true);
  check("HTML 200 is an unexpected shape", Api.inspectResponse(200, "<html><body>login</body></html>").changed === true);
  check("401/404 key-check still means v1 is there", Api.healthFromProbe({ status: 404, body: "AI not found" }).ok === true && Api.healthFromProbe({ status: 404, body: "AI not found" }).changed === false);

  // Live-style calls against a local mock, via kindroid.js
  const log = [];
  const srv = await listen((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      log.push({ url: req.url, method: req.method, auth: /Bearer kn_/.test(String(req.headers.authorization || "")), body });
      const mode = process.env.KGR_MOCK_MODE || "ok404";
      if (mode === "gone") { res.writeHead(410, { "content-type": "text/plain" }); return res.end("Gone"); }
      if (mode === "html") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<!DOCTYPE html><html><p>nope</p></html>"); }
      if (mode === "ok404") { res.writeHead(404, { "content-type": "text/plain" }); return res.end("AI not found"); }
      if (mode === "chat") {
        res.writeHead(200, { "content-type": "text/plain" });
        return res.end("Hello from the mock Kin.");
      }
      if (mode === "hist") {
        res.writeHead(200, { "content-type": "application/json" });
        return res.end(JSON.stringify({ messages: [{ sender_type: "ai", display_name: "Kin", message: "hi", timestamp: 1 }] }));
      }
      res.writeHead(500); res.end("unexpected");
    });
  });
  const base = "http://127.0.0.1:" + srv.address().port + "/v1";
  process.env.KGR_API_BASE = base;
  // kindroid.js reads Api.url() which reads KGR_API_BASE at call time (v1Base()), good.
  delete require.cache[require.resolve(path.join(ROOT, "lib/kindroid"))];
  const KD = require(path.join(ROOT, "lib/kindroid"));
  const KEY = "kn_TESTKEY_DO_NOT_SHIP_abcdefgh";
  const kin = { ai_id: "aiAlpha1", name: "Alpha" };

  process.env.KGR_MOCK_MODE = "ok404";
  const ck = await KD.checkKey(KEY);
  check("checkKey: a 404 for a fake AI ID still means the key works", ck.ok === true && !ck.changed, ck.message);
  check("checkKey hit /v1/send-message", log.some((l) => l.url === "/v1/send-message" && l.auth));

  process.env.KGR_MOCK_MODE = "gone";
  const gone = await KD.checkKey(KEY);
  check("checkKey: 410 is reported as an API change, not as a working key", gone.ok === false && gone.changed === true && /410 Gone|turned off/i.test(gone.message));

  log.length = 0;
  process.env.KGR_MOCK_MODE = "html";
  let askErr = null;
  try { await KD.ask({ apiKey: KEY, kin, question: "hi", style: "chat" }); } catch (e) { askErr = e; }
  check("ask: HTML 200 is a plain-language API-change error", askErr && askErr.kind === "api_changed" && /not in the form|web page|may have changed/i.test(askErr.message));
  check("ask still posted to /v1/send-message", log.some((l) => l.url === "/v1/send-message"));
  check("errors never include the kn_ key", !/kn_TESTKEY/.test(String(askErr && askErr.message)));

  process.env.KGR_MOCK_MODE = "chat";
  const reply = await KD.ask({ apiKey: KEY, kin, question: "hi", style: "chat" });
  check("ask: normal v1 text reply is unchanged", reply === "Hello from the mock Kin.");

  process.env.KGR_MOCK_MODE = "hist";
  const hist = await KD.history({ apiKey: KEY, kin, limit: 10 });
  check("history: normal v1 JSON is unchanged", Array.isArray(hist) && hist[0] && hist[0].text === "hi");
  check("history hit /v1/get-chat-messages", log.some((l) => String(l.url).startsWith("/v1/get-chat-messages")));

  Api.setVersion("v2");
  const before = log.length;
  let v2err = null;
  try { await KD.ask({ apiKey: KEY, kin, question: "hi", style: "chat" }); } catch (e) { v2err = e; }
  check("v2 setting blocks asks before the network", v2err && v2err.kind === "api_unready" && log.length === before);
  const healthV2 = await KD.checkHealth(KEY);
  check("checkHealth on v2 is unready, no extra call required", healthV2.state === "v2_unready" && /not published/i.test(healthV2.message));
  Api.setVersion("v1");

  process.env.KGR_MOCK_MODE = "ok404";
  const health = await KD.checkHealth(KEY);
  check("checkHealth on a normal 404 says v1 looks fine", health.ok === true && health.changed === false && /v1/i.test(health.message));

  srv.close();
  console.log(fail ? `\n${fail} failed, ${pass} passed` : `\n${pass} passed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
