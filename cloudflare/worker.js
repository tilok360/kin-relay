// Kin Relay on Cloudflare Workers (free plan): the same protocol as relay.js, with one Durable Object per mailbox.
// Deploy: see cloudflare/README.md. No Kindroid keys or credits are involved; it only passes table messages along.
const KEEP_MS = 15 * 60000, MAX_BODY = 256 * 1024, MAX_MSGS = 300;
const BOX_RE = /^[0-9a-f]{32}$/, SECRET_RE = /^[0-9a-f]{64}$/;
// Same caps as relay.js (token buckets per minute). The IP bucket is per isolate; the mailbox bucket is in the Durable Object.
const IP_PER_MIN = 900, BOX_PER_MIN = 600, MAX_SOCKS_PER_IP = 40;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "access-control-allow-origin": "*", "cache-control": "no-store" } });
const ipBuckets = new Map(), socksPerIp = new Map();
function allow(map, key, perMin) {
  const now = Date.now();
  let b = map.get(key);
  if (!b) { b = { n: perMin, at: now }; map.set(key, b); }
  b.n = Math.min(perMin, b.n + ((now - b.at) / 60000) * perMin); b.at = now;
  if (b.n < 1) return false;
  b.n -= 1; return true;
}
function clientIp(req) {
  return String(req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "?";
}
async function boxOf(secret) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("kin-relay:" + secret));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
function codeOk(url, env) {
  const code = env.RELAY_CODE || "";
  return !code || url.searchParams.get("k") === code;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    // Browsers (the phone and web versions of Kin Relay) ask permission first before posting JSON from another address.
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, GET, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" } });
    if (url.pathname === "/health") return json({ ok: true, relay: "kin-relay", protocol: 1, host: "cloudflare", code: !!env.RELAY_CODE });
    if (url.pathname === "/" && req.method === "GET") {
      const locked = !!env.RELAY_CODE;
      const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kin Relay</title>
<style>html,body{margin:0;min-height:100vh;background:#120d1f;color:#f3ecff;font:16px/1.5 system-ui,sans-serif}main{max-width:520px;margin:0 auto;padding:28px;border-radius:18px;background:#2a1d48;box-shadow:0 18px 50px #0006}h1{font-size:1.6rem;margin:0 0 10px}p{margin:0 0 10px;color:#d8cbf5} .note{color:#cbb8f0;font-size:.95rem}</style>
<body style="display:grid;place-items:center"><main>
<h1>Kin Relay is running</h1>
<p>Paste this page's address into Kin Relay → Settings → Relay address, and give it to the friends you play with.</p>
${locked ? "<p class=\"note\"><b>This relay is locked.</b> Friends need the access code as well as the address (or an invite link the host shares).</p>" : ""}
</main>`;
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    }
    if (!codeOk(url, env)) return json({ ok: false, error: "This relay is locked. Add the access code the host gave you to the address (?k=...), or enter it when Kin Relay asks." }, 403);
    const ip = clientIp(req);
    if (!allow(ipBuckets, "ip:" + ip, IP_PER_MIN)) return json({ ok: false, error: "slow down" }, 429);
    const d = /^\/d\/([0-9a-f]{32})$/.exec(url.pathname);
    if (d && req.method === "POST") {
      const len = Number(req.headers.get("content-length") || 0);
      if (len > MAX_BODY) return json({ ok: false, error: "too large" }, 413);
      return env.MAILBOX.get(env.MAILBOX.idFromName(d[1])).fetch(new Request("https://box/deliver", { method: "POST", headers: req.headers, body: req.body }));
    }
    if (url.pathname === "/ws") {
      const box = url.searchParams.get("box") || "";
      if (req.headers.get("upgrade") !== "websocket" || !BOX_RE.test(box)) return json({ ok: false, error: "expected a WebSocket with ?box=" }, 400);
      if ((socksPerIp.get(ip) || 0) >= MAX_SOCKS_PER_IP) return json({ ok: false, error: "slow down" }, 429);
      socksPerIp.set(ip, (socksPerIp.get(ip) || 0) + 1);
      const res = await env.MAILBOX.get(env.MAILBOX.idFromName(box)).fetch(new Request("https://box/listen?box=" + box, { headers: req.headers }));
      // The count is approximate (per isolate) and is decremented when this isolate is recycled; it still caps floods.
      return res;
    }
    return json({ ok: false, error: "not found" }, 404);
  },
};

export class Mailbox {
  constructor(ctx) { this.ctx = ctx; }
  async queue() { return (await this.ctx.storage.get("q")) || []; }
  live() { return this.ctx.getWebSockets().filter((ws) => (ws.deserializeAttachment() || {}).ready); }
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/deliver") {
      const now = Date.now();
      let bucket = (await this.ctx.storage.get("rate")) || { n: BOX_PER_MIN, at: now };
      bucket.n = Math.min(BOX_PER_MIN, bucket.n + ((now - bucket.at) / 60000) * BOX_PER_MIN); bucket.at = now;
      if (bucket.n < 1) { await this.ctx.storage.put("rate", bucket); return json({ ok: false, error: "slow down" }, 429); }
      bucket.n -= 1; await this.ctx.storage.put("rate", bucket);
      const body = await req.text();
      if (body.length > MAX_BODY) return json({ ok: false, error: "too large" }, 413);
      const msg = { id: crypto.randomUUID().replace(/-/g, "").slice(0, 16), at: Date.now(), ct: (req.headers.get("content-type") || "application/json").slice(0, 100), body };
      const q = (await this.queue()).filter((m) => m.at > Date.now() - KEEP_MS);
      q.push(msg); while (q.length > MAX_MSGS) q.shift();
      await this.ctx.storage.put("q", q);
      if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
      const live = this.live();
      for (const ws of live) ws.send(JSON.stringify({ t: "msg", id: msg.id, at: msg.at, ct: msg.ct, body: msg.body }));
      return json({ ok: true, online: live.length > 0 }, 202);
    }
    if (url.pathname === "/listen") {
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      pair[1].serializeAttachment({ ready: false, box: url.searchParams.get("box") });
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    return json({ ok: false }, 404);
  }
  async webSocketMessage(ws, data) {
    let m; try { m = JSON.parse(typeof data === "string" ? data : new TextDecoder().decode(data)); } catch { return; }
    const att = ws.deserializeAttachment() || {};
    if (m.t === "ping") return ws.send('{"t":"pong"}');
    if (m.t === "listen" && !att.ready) {
      if (!SECRET_RE.test(String(m.secret)) || (await boxOf(m.secret)) !== att.box) { ws.send('{"t":"error","error":"bad secret"}'); return ws.close(1008, "bad secret"); }
      for (const other of this.live()) { try { other.send('{"t":"replaced"}'); other.close(1000, "replaced"); } catch {} }
      ws.serializeAttachment({ ready: true, box: att.box });
      ws.send(JSON.stringify({ t: "ready", box: att.box }));
      for (const msg of await this.queue()) if (msg.at > Date.now() - KEEP_MS) ws.send(JSON.stringify({ t: "msg", id: msg.id, at: msg.at, ct: msg.ct, body: msg.body }));
      return;
    }
    if (m.t === "ack" && att.ready) { const q = (await this.queue()).filter((x) => x.id !== m.id); await this.ctx.storage.put("q", q); }
  }
  async webSocketClose(ws) { try { ws.close(); } catch {} }
  async alarm() {
    const q = (await this.queue()).filter((m) => m.at > Date.now() - KEEP_MS);
    if (q.length) { await this.ctx.storage.put("q", q); await this.ctx.storage.setAlarm(Date.now() + KEEP_MS); }
    else await this.ctx.storage.deleteAll();
  }
}
