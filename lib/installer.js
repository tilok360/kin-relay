// Adding a game: the file Kindroid gives you from an app's "Get its code" (a .gz: a gzipped tar of kin.json, main.js,
// screen/ and the rest), or the same thing as .tgz, .tar or .zip. Nothing in it is run while it is added.
//  - Read in memory only, with limits: 25 MB download, 80 MB unpacked, 3,000 files, 15 MB a file.
//  - Only plain files and folders are kept: links, devices and anything else are skipped and listed.
//  - Every path is checked: no absolute paths, no "..", no drive letters, nothing outside the game's own folder.
//  - node_modules and .git are left out; packages are never installed and install scripts never run.
//  - It is written to a staging folder first and moved into games/<name> only when everything is in place.
// A Kindroid backup ("export": programs.json + code/<name>.tar.gz + data/<name>/...) is also accepted: each app's code is
// added as above (from its nested archive, or failing that its git .bundle, read by hand and never run), and its saved
// data is handed back for the caller to copy in without overwriting anything that is already there.
// analyze() then says plainly what works here, what Kin Relay stands in for, and what can't work outside Kindroid.
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");

const LIMITS = { download: 25 * 1024 * 1024, unpacked: 80 * 1024 * 1024, files: 3000, file: 15 * 1024 * 1024,
  // a whole backup (code and saved data, with cached voice clips) may be bigger than one app's code
  upload: 100 * 1024 * 1024, wrapUnpacked: 160 * 1024 * 1024, wrapFiles: 8000, wrapFile: 25 * 1024 * 1024 };
const NARROW = { unpacked: LIMITS.unpacked, files: LIMITS.files, file: LIMITS.file };
const WIDE = { unpacked: LIMITS.wrapUnpacked, files: LIMITS.wrapFiles, file: LIMITS.wrapFile };
const ACCEPTED = "Kin Relay adds an app from its \"Get its code\" file (a .gz, .tgz, .tar or .zip with kin.json in it) or from a Kindroid backup/export (a file with programs.json and a code/ folder).";
class InstallError extends Error { constructor(msg) { super(msg); this.install = true; } }

// ---------- reading the archive ----------
function cleanPath(p) {
  let s = String(p || "").replace(/\\/g, "/");
  if (s.includes("\0")) return null;
  while (s.startsWith("./")) s = s.slice(2);
  if (!s || s.startsWith("/") || /^[A-Za-z]:/.test(s)) return null;
  const parts = s.split("/").filter((x) => x !== "" && x !== ".");
  if (!parts.length || parts.some((x) => x === ".." || /[<>:"|?*\u0000-\u001f]/.test(x))) return null;
  return parts.join("/");
}
const octal = (buf, a, n) => { const s = buf.toString("latin1", a, a + n).replace(/\0.*$/s, "").trim(); return s ? parseInt(s, 8) : 0; };
const cstr = (buf, a, n) => { const s = buf.toString("utf8", a, a + n); const i = s.indexOf("\0"); return i >= 0 ? s.slice(0, i) : s; };

function readTar(buf, lim = NARROW) {
  const files = [], skipped = [];
  let off = 0, longName = null, paxPath = null, total = 0;
  while (off + 512 <= buf.length) {
    const h = buf.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    let sum = 0; for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
    if (sum !== octal(h, 148, 8)) throw new InstallError("This file isn't a readable app download (damaged archive).");
    const size = octal(h, 124, 12), type = String.fromCharCode(h[156] || 48);
    const magic = h.toString("latin1", 257, 262);
    let name = cstr(h, 0, 100);
    if (magic === "ustar") { const pre = cstr(h, 345, 155); if (pre) name = pre + "/" + name; }
    const dataStart = off + 512, dataEnd = dataStart + size;
    if (dataEnd > buf.length) throw new InstallError("This app download is cut short. Try downloading it again.");
    const data = buf.subarray(dataStart, dataEnd);
    off = dataStart + Math.ceil(size / 512) * 512;
    if (type === "L") { longName = cstr(data, 0, data.length); continue; }
    if (type === "x") { const m = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(data.toString("utf8")); paxPath = m ? m[1] : null; continue; }
    if (type === "g") continue;
    if (longName) { name = longName; longName = null; }
    if (paxPath) { name = paxPath; paxPath = null; }
    if (type === "5") continue; // folders are made as needed
    if (type !== "0" && type !== "\0" && type !== "7") { skipped.push(`${name} (not a plain file)`); continue; }
    total += size; push(files, skipped, name, data, total, lim);
  }
  return { files, skipped };
}
function push(files, skipped, name, data, total, lim = NARROW) {
  const p = cleanPath(name);
  if (!p) { skipped.push(`${name} (unsafe path)`); return; }
  if (/(^|\/)(node_modules|\.git)(\/|$)/.test(p)) { skipped.push(`${p} (left out)`); return; }
  if (data.length > lim.file) throw new InstallError(`${p} is too big (over ${Math.round(lim.file / 1048576)} MB).`);
  if (total > lim.unpacked) throw new InstallError(`This app is too big to add (over ${Math.round(lim.unpacked / 1048576)} MB unpacked).`);
  if (files.length >= lim.files) throw new InstallError(`This app has too many files (over ${lim.files.toLocaleString("en-US")}).`);
  files.push({ path: p, data: Buffer.from(data) });
}

function readZip(buf, lim = NARROW) {
  const files = [], skipped = [];
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new InstallError("This .zip can't be read.");
  const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16), total = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new InstallError("This .zip is damaged.");
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    const attrs = buf.readUInt32LE(p + 38) >>> 16, name = buf.toString("utf8", p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;
    if (name.endsWith("/")) continue;
    if ((attrs & 0o170000) === 0o120000) { skipped.push(`${name} (link)`); continue; }
    if (usize > lim.file) throw new InstallError(`${name} is too big (over ${Math.round(lim.file / 1048576)} MB).`);
    const lp = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(lp, lp + csize);
    let data;
    if (method === 0) data = raw;
    else if (method === 8) data = zlib.inflateRawSync(raw, { maxOutputLength: lim.file + 1 });
    else { skipped.push(`${name} (packed in a way Kin Relay can't read)`); continue; }
    total += data.length; push(files, skipped, name, data, total, lim);
  }
  return { files, skipped };
}

// wide: reading a whole backup, which can hold cached voice clips (bigger limits; the app's own code is checked against
// the normal limits once it is found).
function unpack(buf, wide) {
  const lim = wide ? WIDE : NARROW;
  if (!Buffer.isBuffer(buf) || buf.length < 4) throw new InstallError("That file is empty.");
  if (buf.length > (wide ? LIMITS.upload : LIMITS.download)) throw new InstallError(`That file is too big (over ${wide ? 100 : 25} MB).`);
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    try { buf = zlib.gunzipSync(buf, { maxOutputLength: lim.unpacked + 1024 * 1024 }); }
    catch (e) { throw new InstallError(/maxOutputLength|buffer/i.test(String(e.message)) ? `This app is too big to add (over ${Math.round(lim.unpacked / 1048576)} MB unpacked).` : "This .gz file can't be unpacked. Try downloading it again."); }
  }
  if (buf.readUInt32LE(0) === 0x04034b50) return readZip(buf, lim);
  if (buf.length >= 512 && (buf.toString("latin1", 257, 262) === "ustar" || /^[0-7 \0]{7}/.test(buf.toString("latin1", 148, 156)))) return readTar(buf, lim);
  if (buf.toString("latin1", 0, 16).startsWith("# v") && /^# v\d git bundle\n/.test(buf.toString("latin1", 0, 20))) return readBundle(buf, lim);
  throw new InstallError("That isn't a Kindroid app download. Use the .gz file from the app's \"Get its code\", or a Kindroid backup/export.");
}

// ---------- a git bundle, read by hand (no git, nothing run): the newest commit's files ----------
function sha1(data) {
  try { return crypto.createHash("sha1").update(data).digest("hex"); } catch {}
  const w = new Array(80), bytes = data.length, padded = Buffer.alloc(((bytes + 9 + 63) >> 6) << 6);
  padded.set(data); padded[bytes] = 0x80; padded.writeUInt32BE(Math.floor(bytes / 0x20000000), padded.length - 8); padded.writeUInt32BE((bytes << 3) >>> 0, padded.length - 4);
  let h0 = 0x67452301, h1 = 0xefcdab89 | 0, h2 = 0x98badcfe | 0, h3 = 0x10325476, h4 = 0xc3d2e1f0 | 0;
  const rol = (x, n) => (x << n) | (x >>> (32 - n));
  for (let o = 0; o < padded.length; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = padded.readInt32BE(o + i * 4);
    for (let i = 16; i < 80; i++) w[i] = rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let i = 0; i < 80; i++) {
      const f = i < 20 ? (b & c) | (~b & d) : i < 40 ? b ^ c ^ d : i < 60 ? (b & c) | (b & d) | (c & d) : b ^ c ^ d;
      const k = i < 20 ? 0x5a827999 : i < 40 ? 0x6ed9eba1 : i < 60 ? 0x8f1bbcdc | 0 : 0xca62c1d6 | 0;
      const t = (rol(a, 5) + f + e + k + w[i]) | 0; e = d; d = c; c = rol(b, 30); b = a; a = t;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
  }
  const out = Buffer.alloc(20); [h0, h1, h2, h3, h4].forEach((h, i) => out.writeInt32BE(h, i * 4)); return out.toString("hex");
}
function applyDelta(base, delta) {
  let p = 0; const varint = () => { let r = 0, s = 0, c; do { c = delta[p++]; r += (c & 0x7f) * 2 ** s; s += 7; } while (c & 0x80); return r; };
  if (varint() !== base.length) throw new InstallError("This backup's code bundle is damaged.");
  const size = varint(); if (size > LIMITS.wrapFile * 4) throw new InstallError("This backup's code bundle is too big.");
  const out = Buffer.alloc(size); let o = 0;
  while (p < delta.length) {
    const c = delta[p++];
    if (c & 0x80) {
      let off = 0, n = 0;
      if (c & 1) off = delta[p++]; if (c & 2) off |= delta[p++] << 8; if (c & 4) off |= delta[p++] << 16; if (c & 8) off |= delta[p++] << 24;
      if (c & 16) n = delta[p++]; if (c & 32) n |= delta[p++] << 8; if (c & 64) n |= delta[p++] << 16;
      off >>>= 0; if (!n) n = 0x10000;
      if (off + n > base.length || o + n > size) throw new InstallError("This backup's code bundle is damaged.");
      base.copy(out, o, off, off + n); o += n;
    } else if (c) { if (o + c > size || p + c > delta.length) throw new InstallError("This backup's code bundle is damaged."); delta.copy(out, o, p, p + c); o += c; p += c; }
    else throw new InstallError("This backup's code bundle is damaged.");
  }
  if (o !== size) throw new InstallError("This backup's code bundle is damaged.");
  return out;
}
function readBundle(buf, lim = NARROW) {
  const bad = () => new InstallError("This backup's code bundle can't be read.");
  let p = 0; const refs = [];
  const line = () => { const i = buf.indexOf(10, p); if (i < 0 || i - p > 4096) throw bad(); const s = buf.toString("latin1", p, i); p = i + 1; return s; };
  const first = line(); if (!/^# v[23] git bundle$/.test(first)) throw bad();
  for (let l = line(); l !== ""; l = line()) {
    if (l[0] === "-") throw new InstallError("This code bundle is only part of the history, so it can't be unpacked here.");
    if (l[0] === "@") continue;
    const m = /^([0-9a-f]{40}) (.+)$/.exec(l); if (m) refs.push({ sha: m[1], ref: m[2] });
  }
  const pick = ["HEAD", "refs/heads/main", "refs/heads/master"].map((n) => refs.find((r) => r.ref === n)).find(Boolean) || refs.find((r) => /^refs\/heads\//.test(r.ref)) || refs[0];
  if (!pick) throw bad();
  if (buf.toString("latin1", p, p + 4) !== "PACK" || buf.readUInt32BE(p + 4) !== 2) throw bad();
  const count = buf.readUInt32BE(p + 8); if (count > 200000) throw bad();
  p += 12;
  const TYPES = { 1: "commit", 2: "tree", 3: "blob", 4: "tag" };
  const byOfs = new Map(), bySha = new Map(), pending = []; let budget = 0;
  const add = (type, data, ofs) => { const o = { type, data }; o.sha = sha1(Buffer.concat([Buffer.from(`${type} ${data.length}\0`), data])); bySha.set(o.sha, o); if (ofs !== undefined) byOfs.set(ofs, o); return o; };
  for (let n = 0; n < count; n++) {
    const start = p; let c = buf[p++], t = (c >> 4) & 7, size = c & 15, shift = 4;
    while (c & 0x80) { c = buf[p++]; size += (c & 0x7f) * 2 ** shift; shift += 7; }
    if (size > lim.file * 4) throw new InstallError("This backup's code bundle holds a file that is too big.");
    let baseOfs = -1, baseSha = "";
    if (t === 6) { c = buf[p++]; let off = c & 0x7f; while (c & 0x80) { c = buf[p++]; off = (off + 1) * 128 + (c & 0x7f); } baseOfs = start - off; }
    else if (t === 7) { baseSha = buf.toString("hex", p, p + 20); p += 20; }
    else if (!TYPES[t]) throw bad();
    let r; try { r = zlib.inflateSync(buf.subarray(p), { info: true, maxOutputLength: size + 1 }); } catch { throw bad(); }
    const data = r.buffer, used = r.engine.bytesWritten; p += used;
    if (data.length !== size) throw bad();
    if ((budget += size) > lim.unpacked) throw new InstallError("This backup's code bundle is too big.");
    if (t === 6) pending.push({ start, baseOfs, delta: data }); else if (t === 7) pending.push({ start, baseSha, delta: data }); else add(TYPES[t], data, start);
  }
  for (let guard = 0; pending.length && guard < 64; guard++) {
    for (let i = pending.length - 1; i >= 0; i--) {
      const d = pending[i], base = d.baseSha ? bySha.get(d.baseSha) : byOfs.get(d.baseOfs);
      if (!base) continue;
      add(base.type, applyDelta(base.data, d.delta), d.start); pending.splice(i, 1);
    }
  }
  if (pending.length) throw bad();
  let tip = bySha.get(pick.sha);
  while (tip && tip.type === "tag") { const m = /^object ([0-9a-f]{40})/.exec(tip.data.toString("latin1")); tip = m && bySha.get(m[1]); }
  const cm = tip && tip.type === "commit" ? /^tree ([0-9a-f]{40})/.exec(tip.data.toString("latin1")) : null;
  if (!cm) throw bad();
  const files = [], skipped = []; let total = 0;
  const walk = (sha, prefix, depth) => {
    const t = bySha.get(sha); if (!t || t.type !== "tree" || depth > 30) throw bad();
    const d = t.data; let q = 0;
    while (q < d.length) {
      const sp = d.indexOf(32, q), nul = d.indexOf(0, sp); if (sp < 0 || nul < 0 || nul + 21 > d.length) throw bad();
      const mode = d.toString("latin1", q, sp), name = d.toString("utf8", sp + 1, nul), id = d.toString("hex", nul + 1, nul + 21); q = nul + 21;
      const full = prefix + name;
      if (mode === "40000") walk(id, full + "/", depth + 1);
      else if (mode === "120000" || mode === "160000") skipped.push(`${full} (not a plain file)`);
      else { const b = bySha.get(id); if (!b || b.type !== "blob") throw bad(); total += b.data.length; push(files, skipped, full, b.data, total, lim); }
    }
  };
  walk(cm[1], "", 0);
  return { files, skipped };
}

// ---------- what an app needs, in plain words ----------
const SCREEN_MSGS = new Set(["files.read", "files.write", "action", "kins", "ask", "open", "save", "avatar"]);
function analyze(manifest, readFile) {
  const m = manifest || {}, works = [], shim = [], warnings = [];
  const grants = (m.grants || []).map(String), triggers = m.triggers || [];
  const screen = (m.screens || [])[0], entry = m.run && m.run.entry ? String(m.run.entry) : "";
  const text = (p) => { try { return readFile(p) || ""; } catch { return ""; } };
  if (screen && screen.entry) {
    if (text(String(screen.entry))) works.push("Its screen opens here in your browser.");
    else warnings.push(`Its screen file (${screen.entry}) is missing.`);
  } else warnings.push("It has no screen, so there is nothing to open here; a Kin uses it in Kindroid chat.");
  if (entry) {
    if (/^node\s/.test(entry)) works.push("Its runs happen on this PC (no Kindroid Apps credits).");
    else warnings.push(`Its runs use "${entry}". Kin Relay runs only Node.js entries (not python3), so its actions won't work here.`);
    if (m.run && m.run.executor === "device") warnings.push("It asks to run on your own computer through the Kindroid desktop app, which only works inside Kindroid.");
  }
  let code = "";
  if (/^node\s/.test(entry)) { const f = entry.split(/\s+/)[1]; code = text(f); }
  const screenCode = screen ? text(String(screen.entry)) : "";
  shim.push("Saving and loading (files) are kept on this PC.");
  if (grants.includes("kin:read") || /["']ask["']/.test(code) || /kin\s*:\s*["']ask["']/.test(screenCode)) shim.push("Your Kin is asked through Kindroid's API with your own key (normal Kin messages, not Apps credits).");
  if (triggers.some((t) => t && t.on === "inbound" && t.wait)) warnings.push("It answers the sender of a delivery (kin return), and Kin Relay tables don't wait for that answer.");
  if (Array.isArray(m.links) && m.links.length) warnings.push("It offers download links for its files (links), which Kin Relay doesn't serve.");
  if (triggers.some((t) => t && t.on === "inbound")) shim.push("Tables with other people go through the relay instead of Kindroid's inbound addresses.");
  if (/["']tell["']/.test(code)) shim.push("What it tells your Kin to remember is kept on this PC and put in front of that Kin's next questions from this app (it isn't added to the Kin's own memory in Kindroid).");
  const nope = { "kin:voice": "your Kin's voice", "kin:picture": "pictures and video selfies of your Kin", "kin:message": "messages from your Kin into your Kindroid chat" };
  for (const g of grants) {
    if (nope[g]) warnings.push(`It uses ${nope[g]}, which only works inside Kindroid.`);
    else if (g.startsWith("secret:")) shim.push(`It needs a sign-in for ${g.replace(/^secret:[^@]*@/, "")}: paste it in Settings > App sign-ins (kept only on this device, sent only to that site).`);
    else if (g.startsWith("chat:read")) shim.push("Your Kin won't see your recent chat when asked here.");
    else if (g.startsWith("net:") && !/kinusercontent\.com/.test(g)) works.push(`It may reach ${g.slice(4)} from this PC.`);
    else if (g === "always") shim.push("It stays running (connected) for as long as Kin Relay is open.");
    else if (g.startsWith("ai:")) shim.push("Its model calls (" + g.slice(3) + ") are answered by your Kin as ordinary Kin messages through your own Kindroid key, not by Kindroid's own model.");
    else if (g.startsWith("device:")) warnings.push("It asks to use your computer (" + g + "), which only works inside Kindroid.");
  }
  for (const c of ["say", "picture", "video", "media", "secret", "tcp", "message", "chat"]) if (new RegExp(`\\[\\s*["']${c}["']`).test(code)) warnings.push(`Its code uses "kin ${c}", which only works inside Kindroid; that part will say it isn't available.`);
  if (triggers.some((t) => t && t.on === "schedule")) shim.push("Its scheduled runs happen while Kin Relay is open, and it catches up the first time you open it after being away.");
  const used = new Set([...screenCode.matchAll(/kin\s*:\s*["']([a-z.]+)["']/g)].map((x) => x[1]));
  for (const k of used) if (!SCREEN_MSGS.has(k) && !["moves", "shots", "cheer"].includes(k)) warnings.push(`Its screen asks Kindroid for "${k}", which Kin Relay doesn't know; that part may do nothing.`);
  const pkg = text("package.json");
  if (pkg) { try { const j = JSON.parse(pkg); if (Object.keys(j.dependencies || {}).length) warnings.push("It needs npm packages. Kin Relay never installs packages, so its runs may fail."); } catch {} }
  if (text("requirements.txt")) warnings.push("It needs Python packages, which Kin Relay doesn't install.");
  const level = warnings.some((w) => /no screen|won't work|missing/.test(w)) ? "limited" : warnings.length ? "mostly" : "full";
  return { works, shim, warnings, level, tables: triggers.some((t) => t && t.on === "inbound") };
}

function slugOf(name) {
  return String(name || "game").toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").replace(/[\s_]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "game";
}

// A download wrapped in one folder (my-app/kin.json ...) is unwrapped.
function unwrapFolder(files, marker) {
  if (files.some((f) => f.path === marker)) return files;
  const tops = new Set(files.map((f) => f.path.split("/")[0]));
  if (tops.size === 1 && files.some((f) => f.path.split("/").length === 2 && f.path.endsWith("/" + marker))) {
    const top = [...tops][0] + "/"; return files.map((f) => ({ path: f.path.slice(top.length), data: f.data })).filter((f) => f.path);
  }
  return files;
}
// Narrow limits for one app's own code, whatever it was wrapped in.
function checkAppLimits(files, bytes) {
  if (files.length > LIMITS.files) throw new InstallError("This app has too many files (over 3,000).");
  for (const f of files) if (f.data.length > LIMITS.file) throw new InstallError(`${f.path} is too big (over 15 MB).`);
  if (files.reduce((n, f) => n + f.data.length, 0) > LIMITS.unpacked) throw new InstallError("This app is too big to add (over 80 MB unpacked).");
}

// Is this a Kindroid backup/export? programs.json (the list of apps) with each app's code in code/<name>.tar.gz (or .bundle)
// and its saved data in data/<name>/. Returns the apps found, or null when it isn't one.
function findBackup(files) {
  files = unwrapFolder(files, "programs.json");
  const pj = files.find((f) => f.path === "programs.json");
  if (!pj || files.some((f) => f.path === "kin.json")) return null;
  let list = []; try { const j = JSON.parse(pj.data.toString("utf8")); list = Array.isArray(j) ? j : Array.isArray(j && j.programs) ? j.programs : []; } catch {}
  const CODE = /^code\/([^/]+?)(\.tar\.gz|\.tgz|\.tar|\.zip|\.bundle)$/i;
  const code = new Map(); // short name -> { archive, bundle }
  for (const f of files) { const m = CODE.exec(f.path); if (!m) continue; const e = code.get(m[1]) || {}; if (/bundle/i.test(m[2])) e.bundle = f; else e.archive = e.archive || f; code.set(m[1], e); }
  const names = new Map(); // short name -> what programs.json calls it
  for (const x of list) if (x && typeof x === "object" && /^[\w.-]{1,80}$/.test(String(x.short_name || ""))) names.set(String(x.short_name), String(x.name || x.short_name).slice(0, 60));
  for (const k of code.keys()) if (!names.has(k)) names.set(k, k);
  if (!code.size && !names.size) return { files, apps: [] };
  const apps = [];
  for (const [short, label] of names) {
    const c = code.get(short) || {}, pre = `data/${short}/`;
    apps.push({ short, label, archive: c.archive, bundle: c.bundle, data: files.filter((f) => f.path.startsWith(pre) && f.path.length > pre.length).map((f) => ({ path: f.path.slice(pre.length), data: f.data })) });
  }
  return { files, apps };
}
// One backed-up app's code: its nested archive, or (if that's missing or broken) its git bundle.
function backupCode(app) {
  let firstError = null;
  for (const src of [app.archive, app.bundle]) {
    if (!src) continue;
    try {
      const u = unpack(src.data, false);
      const files = unwrapFolder(u.files, "kin.json");
      if (files.some((f) => f.path === "kin.json")) return { files, skipped: u.skipped, from: src === app.bundle ? "bundle" : "archive" };
      firstError = firstError || new InstallError(`The code for ${app.label} in this backup has no kin.json.`);
    } catch (e) { if (!e.install) throw e; firstError = firstError || e; }
  }
  throw firstError || new InstallError(`This backup has no code for ${app.label} (no code/${app.short}.tar.gz or .bundle).`);
}

// Add (or with replace, update) a game in gamesDir. Returns {slug, name, purpose, report, skipped, files, bytes}.
// Given a Kindroid backup it adds every app in it: the first is the result, the rest are in .programs, any that couldn't be
// added in .failed, and each app's saved data comes back in .dataFiles (not enumerable: the caller copies it in without
// overwriting what is already there, then fills in r.data).
function install(buf, gamesDir, opts = {}) {
  const all = unpack(buf, true);
  let { files, skipped } = all;
  const backup = findBackup(files);
  if (backup && backup.apps.length) return installBackup(backup, all.skipped, gamesDir, opts);
  if (backup) throw new InstallError("This looks like a Kindroid backup, but it has no app code in it (no code/ folder).");
  if (buf.length > LIMITS.download) throw new InstallError("That file is too big (over 25 MB).");
  files = unwrapFolder(files, "kin.json");
  checkAppLimits(files);
  return installFiles(files, skipped, gamesDir, opts);
}

function installBackup(backup, outerSkipped, gamesDir, opts) {
  const plans = [], failed = [];
  for (const app of backup.apps) {
    try {
      const code = backupCode(app); const mf = code.files.find((f) => f.path === "kin.json");
      let m; try { m = JSON.parse(mf.data.toString("utf8")); } catch { throw new InstallError("Its kin.json can't be read."); }
      if (!m || typeof m !== "object" || !m.name) throw new InstallError("Its kin.json has no app name.");
      checkAppLimits(code.files);
      plans.push({ app, code, name: String(m.name).slice(0, 60), slug: opts.slug || slugOf(m.name) });
    } catch (e) { if (!e.install) throw e; failed.push({ name: app.label, error: e.message }); }
  }
  if (!plans.length) throw new InstallError(failed.length === 1 ? failed[0].error : "None of the apps in this backup could be added: " + failed.map((f) => `${f.name} (${f.error})`).join("; "));
  // ask before replacing anything that is already here (once, for the whole backup)
  if (!opts.replace) { const c = plans.find((p) => fs.existsSync(path.join(gamesDir, p.slug))); if (c) return { conflict: true, slug: c.slug, name: c.name }; }
  const done = [];
  for (const p of plans) {
    try {
      const r = installFiles(p.code.files, p.code.skipped, gamesDir, Object.assign({}, opts, { slug: p.slug, replace: true, fromBackup: p.code.from }));
      const bytes = p.app.data.length; let data = [], leftOut = [];
      for (const f of p.app.data) {
        const rel = cleanPath(f.path);
        if (!rel) leftOut.push(`${f.path} (unsafe path)`);
        else if (f.data.length > LIMITS.file) leftOut.push(`${rel} (too big, over 15 MB)`);
        else data.push({ path: rel, data: f.data });
      }
      r.fromBackup = p.code.from; r.short = p.app.short;
      r.data = { found: data.length, bytes: data.reduce((n, f) => n + f.data.length, 0), imported: 0, kept: 0, failed: 0, leftOut: leftOut.slice(0, 12) };
      Object.defineProperty(r, "dataFiles", { value: data, enumerable: false, writable: true });
      done.push(r);
    } catch (e) { if (!e.install) throw e; failed.push({ name: p.name, error: e.message }); }
  }
  if (!done.length) throw new InstallError(failed.map((f) => `${f.name}: ${f.error}`).join("; "));
  // the result is a copy of the first app, so that .programs (the originals) doesn't point back at it
  const res = Object.assign({}, done[0], { backup: true, programs: done, failed });
  res.skipped = (res.skipped || []).concat(done.length === 1 ? outerSkipped.slice(0, 20) : []);
  return res;
}

// Copy a backed-up app's saved data in without overwriting: a file that is already there is kept (and counted).
// io: { exists(rel) -> bool, write(rel, buf) }, all synchronous.
function importData(r, io) {
  for (const f of r.dataFiles || []) {
    try {
      if (io.exists(f.path)) { r.data.kept++; continue; }
      io.write(f.path, f.data); r.data.imported++;
    } catch { r.data.failed++; }
  }
  return r.data;
}

function installFiles(files, skipped, gamesDir, opts) {
  const mf = files.find((f) => f.path === "kin.json");
  if (!mf) throw new InstallError("There's no kin.json in it, so it isn't a Kindroid app's code. " + ACCEPTED);
  let manifest; try { manifest = JSON.parse(mf.data.toString("utf8")); } catch { throw new InstallError("Its kin.json can't be read."); }
  if (!manifest || typeof manifest !== "object" || !manifest.name) throw new InstallError("Its kin.json has no app name.");
  const slug = opts.slug || slugOf(manifest.name);
  const dest = path.join(gamesDir, slug);
  if (fs.existsSync(dest) && !opts.replace) return { conflict: true, slug, name: String(manifest.name).slice(0, 60) };
  const map = new Map(files.map((f) => [f.path, f.data]));
  const report = analyze(manifest, (p) => { const d = map.get(cleanPath(p)); return d ? d.toString("utf8") : ""; });
  // Write everything to staging, then swap it in.
  fs.mkdirSync(gamesDir, { recursive: true });
  const stage = path.join(gamesDir, `.adding-${crypto.randomBytes(4).toString("hex")}`);
  const root = path.resolve(stage);
  try {
    for (const f of files) {
      const full = path.resolve(stage, f.path);
      if (!full.startsWith(root + path.sep)) throw new InstallError("Unsafe file path in the download.");
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, f.data, { mode: 0o644 });
    }
    fs.writeFileSync(path.join(stage, "kinrelay-added.json"), JSON.stringify({ added: new Date().toISOString(), from: String(opts.fileName || "").slice(0, 120), files: files.length, skipped }, null, 1));
    if (fs.existsSync(dest)) { const old = dest + `.old-${Date.now()}`; fs.renameSync(dest, old); fs.rmSync(old, { recursive: true, force: true }); }
    fs.renameSync(stage, dest);
  } catch (e) { fs.rmSync(stage, { recursive: true, force: true }); throw e; }
  return { slug, name: String(manifest.name).slice(0, 60), purpose: String(manifest.purpose || "").slice(0, 300), report, skipped, files: files.length, bytes: files.reduce((n, f) => n + f.data.length, 0) };
}

module.exports = { install, importData, analyze, unpack, readBundle, cleanPath, slugOf, InstallError, LIMITS };
