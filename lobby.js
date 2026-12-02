// Kin Relay lobby: Games, Characters and Settings (and a Welcome page the first time). Talks only to this device's Kin Relay.
(function () {
  "use strict";
  const TOKEN = document.querySelector('meta[name="room-token"]').content;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const api = async (path, body) => {
    const r = await fetch(path, { method: body ? "POST" : "GET", headers: { "x-room-token": TOKEN, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    return r.json();
  };
  let state = null, toastT = 0, avVer = Date.now();
  const toast = (t) => { const x = $("toast"); x.textContent = t; x.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => x.classList.remove("on"), 3800); };
  const msg = (id, text, ok) => { const m = $(id); m.textContent = text || ""; m.className = m.className.replace(/\s*\b(ok|bad|busy)\b/g, "") + (text ? (ok === true ? " ok" : ok === false ? " bad" : " busy") : ""); };
  const WEB = !!window.KR; // the phone / web version: same page, answered by kr-web.js instead of the device's server
  const avatarUrl = (k) => (WEB ? window.KR.avatarUrl(k) : `/avatars/${k.cid}?t=${TOKEN}&v=${avVer}`);
  const playUrl = (slug) => (WEB ? window.KR.playUrl(slug) : "/play/" + encodeURIComponent(slug));
  const where = () => (WEB ? "device" : "device");
  function avatarEl(k, cls) {
    const d = el("div", "avatar " + (cls || ""));
    if (k && k.avatar) { const i = el("img"); i.src = avatarUrl(k); i.alt = ""; d.append(i); }
    else d.textContent = ((k && k.name) || "?").trim().charAt(0).toUpperCase() || "?";
    return d;
  }

  document.body.classList.toggle("web", WEB);
  // ---------- views ----------
  const VIEWS = ["welcome", "games", "characters", "settings", "downloads"];
  function route() {
    let v = location.hash.slice(1);
    if (!VIEWS.includes(v)) v = state && !state.settings.welcomeDone ? "welcome" : "games";
    for (const name of VIEWS) $("view-" + name).hidden = name !== v;
    for (const name of VIEWS.slice(1)) { const t = $("tab-" + name); t.setAttribute("aria-selected", String(name === v)); t.classList.toggle("on", name === v); }
    if (v === "settings" && !$("apiKey").value) setTimeout(() => $("apiKey").focus(), 30);
    if (v === "characters" && state && !state.settings.kins.length && !$("cName").value) setTimeout(() => $("cName").focus(), 30);
    window.scrollTo(0, 0);
  }
  addEventListener("hashchange", route);

  // ---------- games ----------
  const LEVEL = { full: ["full", "Works fully here"], mostly: ["mostly", "Mostly works here"], limited: ["limited", "Limited here"] };
  function renderGames() {
    const g = $("games"); g.replaceChildren();
    if (!state.apps.length) { g.append(el("p", "hint", "No games yet. Drop a game's \"Get its code\" file on this window to add it.")); return; }
    for (const a of state.apps) {
      const card = el("article", "game");
      const img = el("img"); img.src = (WEB ? "" : "/") + "art/" + a.art + ".svg"; img.alt = ""; img.loading = "lazy";
      const lv = LEVEL[(a.report && a.report.level) || "full"];
      const badge = el("span", "tag level " + lv[0], lv[1]);
      const body = el("div", "body");
      body.append(el("h4", null, a.name), el("p", null, a.purpose.replace(/\s*\([^)]*credits[^)]*\)/gi, "").replace(/uses? Kindroid credits/gi, "free here")));
      const tags = el("div", "tags");
      if (a.screen) tags.append(el("span", "tag free", "Solo · free"));
      if (a.report && a.report.shim.some((x) => /asked/.test(x))) tags.append(el("span", "tag kin", "With your Kin"));
      if (a.tables) tags.append(el("span", "tag tables", "Tables via relay"));
      if (a.builtin) tags.append(el("span", "tag", "Comes with Kin Relay"));
      const b = el("button", "primary play", a.screen ? "Play" : "No screen to open"); b.disabled = !a.screen;
      b.onclick = () => { location.href = playUrl(a.slug); };
      b.setAttribute("aria-label", "Play " + a.name);
      const more = el("div", "more");
      const info = el("button", "ghost", "What works here"); info.onclick = () => showReport(a.name, a.report);
      more.append(info);
      if (!a.builtin) {
        const rm = el("button", "ghost danger", "Remove"); rm.setAttribute("aria-label", "Remove " + a.name);
        rm.onclick = () => dialog("Remove " + a.name + "?", [el("p", null, "The game is deleted from Kin Relay. Your saves for it stay on this device, so adding it again picks up where you left off.")], [["Cancel", null], ["Remove", async () => { const r = await api("/api/remove", { slug: a.slug }); if (r.ok) { state = r.state; renderGames(); toast(a.name + " removed."); } else toast(r.error || "Couldn't remove it."); }, "primary"]]);
        more.append(rm);
      }
      body.append(tags, b, more); card.append(img, badge, body); g.append(card);
    }
  }
  // ---------- dialogs ----------
  function dialog(title, nodes, buttons) {
    const d = $("dlg"); $("dlgH").textContent = title; $("dlgBody").replaceChildren(...nodes);
    const row = $("dlgBtns"); row.replaceChildren();
    for (const [label, fn, cls] of buttons) { const b = el("button", cls || "ghost", label); b.onclick = () => { d.close(); if (fn) fn(); }; row.append(b); }
    d.showModal(); (row.lastChild || d).focus();
  }
  function list(head, items) { const out = []; if (!items || !items.length) return out; out.push(el("h5", null, head)); const ul = el("ul"); for (const t of items) ul.append(el("li", null, t)); out.push(ul); return out; }
  function reportNodes(r) { return [...list("Works here", r.works), ...list("Tested in Kin Relay", r.tested || []), ...list("Kin Relay stands in for Kindroid", r.shim), ...list("Won't work outside Kindroid", r.warnings)]; }
  function showReport(name, r) { dialog(name, reportNodes(r || { works: [], shim: [], warnings: [] }), [["Close", null, "primary"]]); }

  // ---------- adding a game ----------
  async function addFile(file, replace) {
    if (!file) return;
    if (file.size > 100 * 1024 * 1024) return toast("That file is too big (over 100 MB).");
    toast("Adding " + file.name + "…");
    const r = await (await fetch("/api/install", { method: "POST", headers: { "x-room-token": TOKEN, "content-type": "application/octet-stream", "x-file-name": encodeURIComponent(file.name), "x-replace": replace ? "1" : "0" }, body: file })).json();
    if (r.conflict) return dialog(r.name + " is already here", [el("p", null, "Replace it with the one you dropped? Your saves for it are kept.")], [["Keep the old one", null], ["Replace it", () => addFile(file, true), "primary"]]);
    if (!r.ok) return dialog("Couldn't add that file", [el("p", null, r.error)], [["OK", null, "primary"]]);
    state = r.state; renderGames();
    if (location.hash !== "#games") location.hash = "#games";
    const gm = r.game, progs = gm.programs && gm.programs.length > 1 ? gm.programs : [gm];
    const nodes = [el("p", null, gm.backup ? `Added from your Kindroid backup${progs.length > 1 ? " (" + progs.length + " apps)" : ""}. Nothing in it was run.` : `Added (${gm.files} files). Nothing in it was run.`)];
    for (const g of progs) {
      if (progs.length > 1) nodes.push(el("h4", null, g.name));
      if (g.data) nodes.push(el("p", null, g.data.found ? `Saved data: ${g.data.imported} file${g.data.imported === 1 ? "" : "s"} brought over` + (g.data.kept ? `; ${g.data.kept} already on this ${/Android|iPhone|iPad/.test(navigator.userAgent) ? "device" : "device"} kept as they are (not overwritten)` : "") + (g.data.failed ? `; ${g.data.failed} couldn't be copied` : "") + "." : "The backup had no saved data for it."));
      nodes.push(...reportNodes(g.report));
      if (g.skipped && g.skipped.length) nodes.push(...list("Left out", g.skipped.slice(0, 12)));
      if (g.data && g.data.leftOut && g.data.leftOut.length) nodes.push(...list("Saved data left out", g.data.leftOut));
    }
    for (const f of gm.failed || []) nodes.push(el("p", null, `Couldn't add ${f.name}: ${f.error}`));
    const btns = [["Done", null]];
    for (const g of progs.slice(0, 3)) btns.push([progs.length > 1 ? "Play " + g.name : "Play now", () => { location.href = playUrl(g.slug); }, "primary"]);
    dialog(progs.length > 1 ? progs.length + " apps are ready" : gm.name + " is ready", nodes, btns);
  }
  $("addGame").onclick = () => $("pickFile").click();
  $("dropzone").onclick = () => $("pickFile").click();
  $("dropzone").onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("pickFile").click(); } };
  $("pickFile").onchange = () => { const f = $("pickFile").files[0]; $("pickFile").value = ""; addFile(f); };
  let dragDepth = 0;
  const hasFiles = (e) => e.dataTransfer && [...(e.dataTransfer.types || [])].includes("Files");
  const overPhoto = (e) => e.target && e.target.closest && e.target.closest("#charForm");
  addEventListener("dragenter", (e) => { if (!hasFiles(e)) return; e.preventDefault(); if (overPhoto(e)) return; dragDepth++; $("dropcover").classList.add("on"); });
  addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
  addEventListener("dragleave", () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $("dropcover").classList.remove("on"); });
  addEventListener("drop", (e) => {
    if (!hasFiles(e)) return; e.preventDefault(); dragDepth = 0; $("dropcover").classList.remove("on");
    const f = e.dataTransfer.files[0]; if (!f) return;
    if (/^image\//.test(f.type) && !$("view-characters").hidden) return pickPhoto(f); // a picture dropped on Characters
    addFile(f);
  });

  // ---------- characters ----------
  let editing = null, pendingPhoto = null; // pendingPhoto: Blob waiting for Save, or "clear"
  function renderChars() {
    const box = $("charList"); box.replaceChildren();
    const kins = state.settings.kins;
    if (!kins.length) {
      const e = el("div", "empty"); e.append(el("strong", null, "No Kins yet"), el("span", null, "Add your Kin with the form. You only need a name and the AI ID."));
      box.append(e);
    }
    for (const k of kins) {
      const c = el("article", "charcard" + (editing === k.cid ? " on" : ""));
      const info = el("div", "info");
      info.append(el("h4", null, k.name), el("code", null, k.ai_id));
      if (k.notes) info.append(el("p", null, k.notes.length > 110 ? k.notes.slice(0, 110) + "…" : k.notes));
      if (k.id === state.settings.currentKin) info.append(el("span", "tag kin", "Plays by default"));
      const btns = el("div", "cbtns");
      const ed = el("button", "ghost", "Edit"); ed.setAttribute("aria-label", "Edit " + k.name); ed.onclick = () => editChar(k);
      const def = el("button", "ghost", "Make default"); def.hidden = k.id === state.settings.currentKin; def.setAttribute("aria-label", "Make " + k.name + " the default Kin");
      def.onclick = async () => { const r = await api("/api/settings", { currentKin: k.id }); state = r.state; renderAll(); toast(k.name + " now plays by default."); };
      const del = el("button", "ghost danger", "Delete"); del.setAttribute("aria-label", "Delete " + k.name); del.onclick = () => deleteChar(k);
      btns.append(ed, def, del);
      c.append(avatarEl(k), info, btns); box.append(c);
    }
  }
  function editChar(k) {
    editing = k ? k.cid : null; pendingPhoto = null;
    $("edH").textContent = k ? "Edit " + k.name : "Add a Kin";
    $("cCid").value = k ? k.cid : ""; $("cName").value = k ? k.name : ""; $("cAiId").value = k ? k.ai_id : "";
    $("cNotes").value = k ? k.notes || "" : ""; $("cShare").value = k ? k.share_code || "" : "";
    $("cDelete").hidden = !k; msg("charMsg", "");
    fillDetails(k);
    for (const f of ["cName", "cAiId"]) $(f).removeAttribute("aria-invalid");
    paintPreview(); renderChars();
    if (k) $("cName").focus();
  }
  // Profile details (backstory, memories ...). Loaded on demand so the page state stays small.
  let detailsLoaded = true;
  const IO = window.KinRelayIO;
  (function buildDetails() {
    const box = $("cDetails");
    for (const [key, label] of IO.FIELDS) {
      const l = el("label", null, label); l.htmlFor = "cd_" + key;
      const t = el("textarea"); t.id = "cd_" + key; t.rows = key === "gender" || key === "tagline" ? 1 : 3; t.maxLength = 12000; t.spellcheck = false;
      box.append(l, t);
    }
  })();
  const readDetails = () => { const d = {}; for (const key of IO.FIELD_KEYS) { const v = $("cd_" + key).value; if (v.trim()) d[key] = v; } return d; };
  async function fillDetails(k) {
    for (const key of IO.FIELD_KEYS) $("cd_" + key).value = "";
    detailsLoaded = !k || !k.hasDetails;
    $("cDetailsBox").open = false;
    if (!k || !k.hasDetails) return;
    const r = await api("/api/character", { op: "get", cid: k.cid });
    if (editing !== k.cid) return;
    if (r.ok) { for (const key of IO.FIELD_KEYS) $("cd_" + key).value = (r.details || {})[key] || ""; detailsLoaded = true; }
  }
  function paintPreview() {
    const k = state.settings.kins.find((x) => x.cid === editing);
    const prev = $("cAvPrev"); prev.replaceChildren();
    if (pendingPhoto && pendingPhoto !== "clear") { const i = el("img"); i.src = URL.createObjectURL(pendingPhoto); i.alt = ""; prev.append(i); }
    else if (k && k.avatar && pendingPhoto !== "clear") { const i = el("img"); i.src = avatarUrl(k); i.alt = ""; prev.append(i); }
    else prev.textContent = ($("cName").value || "?").trim().charAt(0).toUpperCase() || "?";
    const has = !!prev.querySelector("img");
    $("cPhotoClear").hidden = !has; $("cPhoto").textContent = has ? "Change picture" : "Add a picture";
  }
  // A picture becomes a 256 px square JPEG here, before it is saved.
  async function pickPhoto(file) {
    if (!file || !/^image\//.test(file.type)) return msg("charMsg", "That isn't a picture.", false);
    if (file.size > 15 * 1024 * 1024) return msg("charMsg", "That picture is too big (over 15 MB).", false);
    try {
      const bmp = await createImageBitmap(file);
      const s = Math.min(bmp.width, bmp.height), cv = document.createElement("canvas"); cv.width = cv.height = 256;
      cv.getContext("2d").drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 256, 256);
      pendingPhoto = await new Promise((res) => cv.toBlob(res, "image/jpeg", 0.88));
      paintPreview(); msg("charMsg", "Picture ready. Press Save Kin to keep it.", null);
    } catch { msg("charMsg", "That picture couldn't be opened. Try a PNG or JPEG.", false); }
  }
  $("cPhoto").onclick = () => $("cPhotoFile").click();
  $("cPhotoFile").onchange = () => { const f = $("cPhotoFile").files[0]; $("cPhotoFile").value = ""; pickPhoto(f); };
  $("cPhotoClear").onclick = () => { pendingPhoto = "clear"; paintPreview(); };
  $("cName").oninput = () => { if (!$("cAvPrev").querySelector("img")) paintPreview(); };
  $("newChar").onclick = () => { editChar(null); $("cName").focus(); };
  $("cCancel").onclick = () => { editChar(null); $("cName").focus(); };
  $("cDelete").onclick = () => { const k = state.settings.kins.find((x) => x.cid === editing); if (k) deleteChar(k); };
  function deleteChar(k) {
    dialog("Delete " + k.name + "?", [el("p", null, "This removes the character from Kin Relay on this device. Your Kin in Kindroid isn't touched.")], [["Cancel", null], ["Delete", async () => {
      const r = await api("/api/character", { op: "delete", cid: k.cid });
      if (r.ok) { state = r.state; if (editing === k.cid) editChar(null); renderAll(); msg("charMsg", ""); toast(k.name + " deleted."); }
    }, "primary"]]);
  }
  $("charForm").onsubmit = async (e) => {
    e.preventDefault();
    for (const f of ["cName", "cAiId"]) $(f).removeAttribute("aria-invalid");
    const kin = { cid: $("cCid").value, name: $("cName").value, ai_id: $("cAiId").value, notes: $("cNotes").value, share_code: $("cShare").value };
    if (detailsLoaded) kin.details = readDetails(); // not sent while still loading, so it can't blank what's saved
    const r = await api("/api/character", { op: "save", kin });
    if (!r.ok) { msg("charMsg", r.error, false); if (r.field) { const f = r.field === "name" ? "cName" : "cAiId"; $(f).setAttribute("aria-invalid", "true"); $(f).focus(); } return; }
    state = r.state;
    if (pendingPhoto === "clear") { const x = await api("/api/character", { op: "clearAvatar", cid: r.cid }); state = x.state; }
    else if (pendingPhoto) {
      const x = await (await fetch("/api/avatar", { method: "POST", headers: { "x-room-token": TOKEN, "x-cid": r.cid, "content-type": "application/octet-stream" }, body: pendingPhoto })).json();
      if (x.ok) state = x.state; else toast(x.error || "The picture couldn't be saved.");
    }
    avVer = Date.now();
    const k = state.settings.kins.find((x) => x.cid === r.cid);
    editChar(null); renderAll();
    msg("charMsg", `Saved ${k ? k.name : "your Kin"}.`, true);
    toast(`Saved ${k ? k.name : "your Kin"}.`);
  };


  // ---------- import and export ----------
  const BADGE = (cls, t) => el("span", "badge " + cls, t);
  function thumb(k) {
    const d = el("div", "avatar");
    const src = k.avatar || k.avatar_url;
    if (src) { const i = el("img"); i.alt = ""; i.loading = "lazy"; i.referrerPolicy = "no-referrer"; i.src = src; i.onerror = () => { i.remove(); d.textContent = (k.name || "?").trim().charAt(0).toUpperCase() || "?"; }; d.append(i); }
    else d.textContent = (k.name || "?").trim().charAt(0).toUpperCase() || "?";
    return d;
  }
  let imp = null; // { result, rows: [{k, row, box, sel, problem, dup}] }
  async function startImport(file) {
    if (!file) return;
    msg("charMsg", `Reading ${file.name}… (this stays on this ${where()})`, null);
    let result;
    try { result = await IO.parseChunks(IO.textPieces(file.stream())); }
    catch (e) { msg("charMsg", "", null); return dialog("Couldn't read that file", [el("p", null, e && e.message ? e.message : "That file isn't a characters file Kin Relay knows.")], [["OK", null, "primary"]]); }
    msg("charMsg", "", null);
    if (!result.kins.length) return dialog("No Kins in that file", [el("p", null, "The file was read, but no characters were found in it.")], [["OK", null, "primary"]]);
    const have = new Map(state.settings.kins.map((k) => [k.ai_id, k]));
    const rows = result.kins.map((k) => {
      const ai = IO.cleanAiId(k.ai_id), problem = IO.aiIdProblem(ai), dup = have.get(ai) || null;
      return { k, ai, problem, dup, sel: !problem && !dup, action: "skip" };
    });
    imp = { result, rows };
    const bits = [];
    if (result.format === "kindroid-export") bits.push(`Kindroid data export: ${result.kins.length} Kin${result.kins.length === 1 ? "" : "s"} found.`, `The ${result.ignored.chatMessages.toLocaleString()} chat messages${result.ignored.other ? " and other data" : ""} in the file were not used, and the file never leaves this ${where()}.`);
    else bits.push(`${result.label}: ${result.kins.length} character${result.kins.length === 1 ? "" : "s"} found.`);
    bits.push("API keys are never imported.");
    $("impInfo").textContent = bits.join(" ");
    $("impFind").value = ""; $("impMsg").textContent = ""; $("impMsg").className = "msg";
    renderImport(); $("impDlg").showModal();
  }
  function renderImport() {
    const box = $("impList"), q = $("impFind").value.trim().toLowerCase(); box.replaceChildren();
    for (const r of imp.rows) {
      const row = el("div", "improw" + (r.problem ? " off" : ""));
      r.row = row;
      const cb = el("input"); cb.type = "checkbox"; cb.checked = r.sel; cb.disabled = !!r.problem; cb.setAttribute("aria-label", "Import " + r.k.name);
      cb.onchange = () => { r.sel = cb.checked; if (r.dup && r.sel && r.action === "skip") { r.action = "update"; renderImport(); } else updCount(); };
      r.box = cb;
      const info = el("div"); info.append(el("div", "nm", r.k.name), el("code", null, /^kn_/i.test(r.ai) ? "(looks like an API key)" : r.ai || "(no AI ID)"));
      const n = Object.keys(r.k.details || {}).length; if (n) info.append(el("div", "why", `${n} profile field${n === 1 ? "" : "s"}${r.k.avatar_url || r.k.avatar ? " + picture" : ""}`));
      if (r.problem) info.append(el("div", "why", r.problem));
      const side = el("div");
      if (r.problem) side.append(BADGE("bad", "Can't import"));
      else if (r.dup) {
        side.append(BADGE("dup", "Already here"), document.createTextNode(" "));
        const sel = el("select"); sel.setAttribute("aria-label", "What to do with " + r.k.name);
        for (const [v, t] of [["update", "Update it"], ["skip", "Skip it"]]) { const o = el("option", null, t); o.value = v; sel.append(o); }
        sel.value = r.sel ? "update" : "skip"; if (!r.sel) sel.value = "skip";
        sel.onchange = () => { r.action = sel.value; r.sel = sel.value === "update"; cb.checked = r.sel; updCount(); };
        side.append(sel);
      } else side.append(BADGE("new", "New"));
      row.append(cb, thumb(r.k), info, side);
      row.hidden = !!q && !(r.k.name || "").toLowerCase().includes(q);
      box.append(row);
    }
    updCount();
  }
  const impChosen = () => imp.rows.filter((r) => r.sel && !r.problem);
  function updCount() { const n = impChosen().length; $("impCount").textContent = `${n} selected`; $("impGo").textContent = n ? `Import ${n}` : "Import"; $("impGo").disabled = !n; }
  const setAll = (fn) => { for (const r of imp.rows) { if (r.problem) continue; r.sel = fn(r); if (r.dup) r.action = r.sel ? "update" : "skip"; } renderImport(); };
  $("impAll").onclick = () => setAll(() => true);
  $("impNone").onclick = () => setAll(() => false);
  $("impNew").onclick = () => setAll((r) => !r.dup);
  $("impFind").oninput = renderImport;
  $("impCancel").onclick = () => { $("impDlg").close(); imp = null; };
  $("impGo").onclick = async () => {
    const chosen = impChosen(); if (!chosen.length) return;
    $("impGo").disabled = true; msg("impMsg", `Importing ${chosen.length}…`, null);
    const total = { added: 0, updated: 0, skipped: 0, pictures: 0, problems: [] };
    try {
      for (let i = 0; i < chosen.length; i += 8) {
        const items = chosen.slice(i, i + 8).map((r) => ({ ai_id: r.ai, name: r.k.name, share_code: r.k.share_code, notes: r.k.notes || "", details: r.k.details, avatar: r.k.avatar || "", avatar_url: r.k.avatar_url || "", action: r.dup ? "update" : "add" }));
        const x = await api("/api/import", { items, userName: (imp && imp.result && imp.result.userName) || "" });
        if (!x.ok) throw new Error(x.error || "The import failed.");
        for (const k of ["added", "updated", "skipped", "pictures"]) total[k] += x[k]; total.problems.push(...x.problems); state = x.state;
        msg("impMsg", `Imported ${Math.min(i + 8, chosen.length)} of ${chosen.length}…`, null);
      }
    } catch (e) { msg("impMsg", e.message, false); $("impGo").disabled = false; return; }
    avVer = Date.now(); $("impDlg").close(); imp = null; renderAll();
    const parts = []; if (total.added) parts.push(`${total.added} added`); if (total.updated) parts.push(`${total.updated} updated`); if (total.skipped) parts.push(`${total.skipped} skipped`);
    const nodes = [el("p", null, (parts.join(", ") || "Nothing changed") + "." + (total.pictures ? ` ${total.pictures} picture${total.pictures === 1 ? "" : "s"} saved.` : "") + " No API key was imported.")];
    if (total.problems.length) nodes.push(...list("Not imported", total.problems.slice(0, 12)));
    dialog("Import done", nodes, [["Done", null, "primary"]]);
  };
  $("impDlg").addEventListener("close", () => { imp = null; });
  $("importChars").onclick = () => $("importFile").click();
  $("importFile").onchange = () => { const f = $("importFile").files[0]; $("importFile").value = ""; startImport(f); };

  let expSel = new Set();
  function openExport() {
    const kins = state.settings.kins;
    if (!kins.length) return dialog("Nothing to export", [el("p", null, "Add a Kin first, or import some.")], [["OK", null, "primary"]]);
    expSel = new Set(kins.map((k) => k.cid)); $("expMsg").textContent = ""; $("expMsg").className = "msg";
    renderExport(); $("expDlg").showModal();
  }
  function renderExport() {
    const box = $("expList"); box.replaceChildren();
    for (const k of state.settings.kins) {
      const row = el("label", "improw"), cb = el("input"); cb.type = "checkbox"; cb.checked = expSel.has(k.cid);
      cb.onchange = () => { cb.checked ? expSel.add(k.cid) : expSel.delete(k.cid); updExp(); };
      const info = el("div"); info.append(el("div", "nm", k.name), el("code", null, k.ai_id));
      row.append(cb, avatarEl(k, ""), info, el("span")); box.append(row);
    }
    updExp();
  }
  function updExp() { $("expCount").textContent = `${expSel.size} selected`; $("expGo").disabled = !expSel.size; $("expGo").textContent = expSel.size ? `Export ${expSel.size}` : "Export"; }
  $("expAll").onclick = () => { expSel = new Set(state.settings.kins.map((k) => k.cid)); renderExport(); };
  $("expNone").onclick = () => { expSel = new Set(); renderExport(); };
  $("expCancel").onclick = () => $("expDlg").close();
  $("exportChars").onclick = openExport;
  $("expGo").onclick = async () => {
    const fmt = document.querySelector('input[name="expFmt"]:checked').value;
    const x = await api("/api/export", { cids: [...expSel], format: fmt });
    if (!x.ok) return msg("expMsg", x.error, false);
    const blob = new Blob([JSON.stringify(x.file, null, 1)], { type: "application/json" });
    const how = await saveBlob(blob, x.filename);
    $("expDlg").close(); toast(how === "shared" ? "Choose where to save it." : `Exported ${x.count} Kin${x.count === 1 ? "" : "s"} to ${x.filename}.`);
  };
  // Saves a file: the phone app's own saver, the share sheet where there is one, or an ordinary download.
  async function saveBlob(blob, name) {
    if (window.KinRelayNative && window.KinRelayNative.saveFile) return window.KinRelayNative.saveFile(blob, name);
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000); return "downloaded";
  }

  // ---------- settings ----------
  // sign-ins an app asks for (grants like "secret:twitchchat@irc-ws.chat.twitch.tv"): typed here, kept on this device only
  function renderSecrets() {
    const list = state.secrets || [], panel = $("secretsPanel"), box = $("secretsList");
    panel.hidden = !list.length; if (!list.length) return;
    if (box.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return; // don't wipe what is being typed
    box.replaceChildren();
    for (const sc of list) {
      const row = el("div", "secretrow"), id = "sec-" + sc.slug + "-" + sc.name;
      const lab = el("label", null, `${sc.app}: ${sc.name} (for ${sc.host})`); lab.htmlFor = id;
      const inp = el("input"); inp.type = "password"; inp.id = id; inp.autocomplete = "off"; inp.spellcheck = false; inp.placeholder = sc.set ? "Saved. Paste a new one to replace it" : "Paste it here";
      const save = el("button", "primary", "Save"), clr = el("button", "ghost danger", "Remove"); clr.hidden = !sc.set;
      const res = el("span", "hint", sc.set ? "Saved." : "Not saved yet.");
      save.onclick = async () => { if (!inp.value.trim()) { res.textContent = "Paste it first."; return; } const r = await api("/api/secret", { slug: sc.slug, name: sc.name, value: inp.value }); if (r.state) { state = r.state; inp.value = ""; renderSecrets(); toast("Saved."); } else res.textContent = r.error || "Couldn't save."; };
      clr.onclick = async () => { const r = await api("/api/secret", { slug: sc.slug, name: sc.name, value: "" }); if (r.state) { state = r.state; renderSecrets(); toast("Removed."); } };
      const line = el("div", "row"); line.append(inp, save, clr); inp.classList.add("grow");
      row.append(lab, line, res); box.append(row);
    }
  }

  const J = window.KRJoin, QR = window.KRQR;
  const copyText = async (text, okMsg) => {
    try { await navigator.clipboard.writeText(text); toast(okMsg || "Copied."); }
    catch { toast("Could not copy. Select the text and copy it yourself."); }
  };
  function fillQr(box, text, alt) {
    if (!box) return;
    box.replaceChildren();
    if (!text || !QR) return;
    const { el } = QR.svgElement(text, { alt: alt || "QR code", scale: 6, quiet: 4 });
    if (el) box.append(el);
  }
  function shareRelayLink() {
    const urls = state.shareRelays || [];
    return urls[0] || "";
  }
  function renderLock() {
    const box = $("relayLock"); if (!box) return;
    box.hidden = !state.ownRelay;
    if (!state.ownRelay) return;
    const locked = !!state.ownRelayLocked;
    $("lockOpen").hidden = locked;
    $("lockOn").hidden = !locked;
    const st = $("lockState"); st.replaceChildren();
    if (locked) {
      st.append(el("span", "dot on"), el("span", null, "This relay is locked. Only people with the code can use it."));
      $("lockCode").value = state.ownRelayCode || "";
      $("lockCode").type = "password";
      if ($("showLock")) { $("showLock").textContent = "Show"; $("showLock").setAttribute("aria-pressed", "false"); }
    } else {
      st.append(el("span", "dot"), el("span", null, "This relay is open. Anyone with the address can use it."));
    }
    const link = shareRelayLink();
    $("relayInvite").hidden = !link;
    if (link) {
      $("relayShareLink").value = link;
      const lockedHint = locked ? " If the relay is locked, this link already includes the code." : "";
      $("relayShareHint").textContent = "Friends can scan the QR or paste the link into Settings → Relay address." + lockedHint;
      fillQr($("relayQr"), link, locked ? "QR code: invite to this locked Kin Relay" : "QR code: invite to this Kin Relay");
    }
  }
  function askText(title, body, opts) {
    return new Promise((resolve) => {
      const o = opts || {};
      const nodes = [];
      if (body) nodes.push(el("p", null, body));
      if (o.hint) nodes.push(el("p", "hint", o.hint));
      let inp = null;
      if (o.field) {
        const lab = el("label", null, o.label || "Code"); lab.htmlFor = "krAskField";
        inp = el("input"); inp.id = "krAskField"; inp.type = o.password ? "password" : "text";
        inp.autocomplete = "off"; inp.spellcheck = false; inp.value = o.value || ""; inp.placeholder = o.placeholder || "";
        inp.maxLength = o.maxLength || 64;
        nodes.push(lab, inp);
      }
      dialog(title, nodes, [
        ["Cancel", () => resolve(null)],
        [o.okText || "OK", () => resolve(o.field ? (inp.value || "") : true), "primary"],
      ]);
      if (inp) setTimeout(() => inp.focus(), 30);
    });
  }
  async function applyJoin(p) {
    if (!J || !p) return false;
    let relay = J.relayForPayload(p);
    if (!relay) { toast("That invite is missing a relay address. Ask the host for a new link."); return false; }
    const check = await J.probeRelay(relay);
    if (check.needsCode) {
      const typed = await askText("This relay is locked", J.NEEDS_CODE, { field: true, label: "Access code", placeholder: "The code the host gave you", okText: "Continue", password: true });
      if (typed == null) return false;
      const code = J.cleanRelayCode(typed);
      if (!code) { toast("That code doesn't look right."); return false; }
      relay = J.withAccessCode(relay, code);
      const again = await J.probeRelay(relay);
      if (again.wrongCode || again.needsCode) { msg("relayMsg", again.error || J.WRONG_CODE, false); toast(again.error || J.WRONG_CODE); return false; }
    } else if (check.wrongCode) {
      msg("relayMsg", check.error || J.WRONG_CODE, false); toast(check.error || J.WRONG_CODE); return false;
    } else if (!check.ok && check.error) {
      toast(check.error);
    }
    const r = await api("/api/settings", { relay, welcomeDone: true });
    if (!r.ok) { msg("relayMsg", r.error, false); return false; }
    state = r.state; renderSettings(true);
    try { sessionStorage.setItem("kr-pending-join", JSON.stringify({ slug: p.g, code: p.c })); } catch {}
    toast("Opening the table you were invited to…");
    location.href = playUrl(p.g);
    return true;
  }
  async function consumeJoinHash() {
    if (!J) return false;
    const p = J.parseJoinInput(location.href);
    if (!p) return false;
    try { history.replaceState(null, "", location.pathname + location.search); } catch { location.hash = ""; }
    return applyJoin(p);
  }
  async function promptRelayCode(addr) {
    if (!J) return addr;
    let url = addr.trim();
    const asJoin = J.parseJoinInput(url);
    if (asJoin) { await applyJoin(asJoin); return null; }
    let check;
    try { check = await J.probeRelay(url); } catch { return url; }
    if (check.needsCode) {
      const typed = await askText("This relay is locked", J.NEEDS_CODE, { field: true, label: "Access code", placeholder: "The code the host gave you", okText: "Save", password: true });
      if (typed == null) return null;
      const code = J.cleanRelayCode(typed);
      if (!code) { toast("That code doesn't look right."); return null; }
      url = J.withAccessCode(url, code);
      check = await J.probeRelay(url);
    }
    if (check && check.wrongCode) { msg("relayMsg", check.error || J.WRONG_CODE, false); return null; }
    return url;
  }

  function renderSettings(full) {
    const s = state.settings;
    $("dataFolder").textContent = state.dataFolder;
    $("helloName").textContent = s.name ? "Welcome back, " + s.name : "Welcome";
    $("keyDot").className = "dot " + (state.key.set ? "on" : "");
    $("keyTxt").textContent = state.key.set ? "Key saved" : "No key yet";
    const ks = $("keyState"); ks.replaceChildren();
    if (state.key.set) ks.append(el("span", "dot on"), el("span", null, "A key is saved (" + state.key.hint + ")."));
    else if (state.key.protection === "locked") ks.append(el("span", "dot err"), el("span", null, "A saved key can't be unlocked on this device. Paste it again."));
    else ks.append(el("span", "dot"), el("span", null, "No key saved yet. Solo games don't need one."));
    $("apiKey").placeholder = state.key.set ? "Paste a new key to replace the saved one" : "kn_…";
    $("keyWhere").textContent = state.key.protection === "memory" ? "Held in memory for this session only: this device can't encrypt it and you haven't chosen to save it unencrypted, so it is not written to disk. It's never put in a game, a file you share or a message to another player."
      : WEB ? "Saved only on this device, in this app's own storage (sealed with a key the browser keeps non-extractable). It's never put in a game, a file you export or a message to another player. Anyone who can unlock this device can use the app, so keep it locked."
      : state.key.protection === "encrypted"
      ? "Saved only on this device, encrypted by Windows for your account. It's never put in a game, a file you share or a message to another player."
      : "Saved as a plain file in your data folder (not encrypted), readable only by your account. It's never put in a game, a file you share or a message to another player.";
    // How secrets are held: sealed by the OS, memory only (nothing written), or plain (only if the person opted in)
    { const ss = state.secretStorage || { mode: "encrypted" }, box = $("secretStore");
      if (box) {
        const m = ss.mode, note = m === "encrypted" ? "" : m === "memory"
          ? "This device can't encrypt secrets (no system keyring), so your Kindroid key and app sign-ins are kept in memory only: you'll need to paste them again each time Kin Relay starts. Nothing secret is written to disk."
          : "You chose to keep secrets as plain, unencrypted data on this device. Anyone who can read this device's files can read them.";
        const legacy = ss.legacyPlaintext && m !== "plaintext" ? " Older plain copies are still on disk from a previous version. Remove and re-add them, or turn on encryption." : "";
        const locked = ss.locked ? " Some saved secrets were encrypted by another account and can't be opened here; they were left untouched." : "";
        box.hidden = !(note || legacy || locked) && m === "encrypted";
        $("secretStoreMsg").textContent = (note + legacy + locked).trim();
        const cb = $("plainOptIn"); cb.checked = m === "plaintext"; cb.closest("label").hidden = m === "encrypted";
      } }
    if (full) { $("relay").value = s.relay || ""; $("myName").value = s.name || ""; }
    if ($("apiVersion")) $("apiVersion").value = s.apiVersion === "v2" ? "v2" : "v1";
    if ($("apiVersion") && $("apiHealthMsg") && !$("apiHealthMsg").dataset.held) {
      $("apiHealthMsg").textContent = s.apiVersion === "v2"
        ? "API v2 is not published yet. Switch back to v1 to talk to your Kins."
        : "Using the current public API (v1).";
    }
    for (const r of document.querySelectorAll('input[name="askStyle"]')) r.checked = r.value === (s.askStyle || "chat");
    $("ownRelay").checked = !!state.ownRelay;
    const own = $("ownRelayAddr");
    own.hidden = !state.ownRelay;
    if (state.ownRelay) {
      const urls = state.shareRelays && state.shareRelays.length ? state.shareRelays : (state.lan.length ? state.lan.map((ip) => `http://${ip}:${s.ownRelayPort}/`) : [`http://localhost:${s.ownRelayPort}/`]);
      own.textContent = "Share with friends on your network: " + urls.join("  or  ");
    }
    renderLock();
    const st = state.relay, dot = $("relayDot");
    dot.className = "dot " + (st === "online" ? "on" : st === "error" ? "err" : st === "off" ? "" : "warn");
    $("relayTxt").textContent = st === "online" ? "Relay connected" : st === "error" ? "Relay problem" : st === "off" ? "No relay" : "Relay connecting";
    if (st === "error" && state.relayWhy) msg("relayMsg", state.relayWhy, false);
    renderSecrets();
    // checklists (Games page and Welcome)
    const cl = $("checklist"); cl.replaceChildren();
    const item = (ok, text, href) => { const f = el("div", "fact"); const t = el("span", "tag " + (ok ? "free" : "tables"), ok ? "Ready" : "To do"); const x = href && !ok ? el("a", null, text) : el("span", null, text); if (href && !ok) x.href = href; f.append(t, x); cl.append(f); };
    item(true, "Solo games: ready, no setup needed.");
    item(state.key.set, state.key.set ? "API key saved." : "Add your API key in Settings.", "#settings");
    item(s.kins.length > 0, s.kins.length ? `${s.kins.length} Kin${s.kins.length > 1 ? "s" : ""} on Characters.` : "Add a Kin on Characters.", "#characters");
    item(st === "online", st === "online" ? "Tables with friends: relay connected." : "Tables with friends: set a relay (optional).", "#settings");
    $("wStepKey").classList.toggle("done", state.key.set); $("wStepKin").classList.toggle("done", s.kins.length > 0);
    $("wStepKey").querySelector(".num").textContent = state.key.set ? "✓" : "1";
    $("wStepKin").querySelector(".num").textContent = s.kins.length ? "✓" : "2";
  }
  function renderAll(full) { renderGames(); renderChars(); renderSettings(full); }
  async function load(full) { state = await api("/api/state"); renderAll(full); if (!(await consumeJoinHash())) route(); }

  $("showKey").onclick = () => {
    const shown = $("apiKey").type === "text";
    $("apiKey").type = shown ? "password" : "text"; $("showKey").textContent = shown ? "Show" : "Hide"; $("showKey").setAttribute("aria-pressed", String(!shown));
  };
  const keyResult = (r) => { msg("keyMsg", (r.ok ? "✓ " : "✕ ") + r.message, !!r.ok); };
  $("saveKey").onclick = async () => {
    const k = $("apiKey").value.trim(); if (!k) return msg("keyMsg", "Paste your key in the box first.", false);
    msg("keyMsg", "Checking with Kindroid…", null);
    const r = await api("/api/key", { apiKey: k });
    keyResult(r);
    if (r.saved) { $("apiKey").value = ""; $("apiKey").type = "password"; $("showKey").textContent = "Show"; }
    if (r.state) { state = r.state; renderSettings(); }
  };
  $("testKey").onclick = async () => {
    msg("keyMsg", "Testing with Kindroid…", null);
    const r = await api("/api/key", { test: $("apiKey").value.trim() });
    keyResult(r);
  };
  $("clearKey").onclick = () => dialog("Remove your API key?", [el("p", null, "Kin play stops until you add a key again. Solo games keep working.")], [["Cancel", null], ["Remove", async () => { const r = await api("/api/key", { clear: true }); state = r.state; renderSettings(); msg("keyMsg", r.message, true); }, "primary"]]);
  if ($("plainOptIn")) $("plainOptIn").onchange = async (e) => {
    const on = e.target.checked;
    if (on && !confirm("Save your Kindroid key and sign-ins as plain, unencrypted data on this device? Anyone who can read your files could use them.")) { e.target.checked = false; return; }
    const r = await api("/api/settings", { plaintextSecrets: on }); if (r.state) { state = r.state; renderSettings(); } toast(on ? "Secrets will be saved unencrypted on this device." : "Secrets are kept in memory only again.");
  };
  $("myName").onchange = async () => { const r = await api("/api/settings", { name: $("myName").value }); state = r.state; renderSettings(); toast("Name saved."); };
  if ($("apiVersion")) $("apiVersion").onchange = async () => {
    const v = $("apiVersion").value === "v2" ? "v2" : "v1";
    const r = await api("/api/settings", { apiVersion: v });
    if (r.state) state = r.state;
    if ($("apiHealthMsg")) { delete $("apiHealthMsg").dataset.held; }
    renderSettings();
    toast(v === "v2" ? "Saved. API v2 is not published yet — switch back to v1 to talk to your Kins." : "Saved. Using the current public API (v1).");
  };
  if ($("checkApiHealth")) $("checkApiHealth").onclick = async () => {
    const box = $("apiHealthMsg");
    if (box) { box.textContent = "Checking Kindroid's API…"; box.dataset.held = "1"; }
    const r = await api("/api/api-health", { apiKey: $("apiKey").value.trim() });
    if (box) {
      box.textContent = (r.ok ? "✓ " : "✕ ") + (r.message || "No reply.");
      box.dataset.held = "1";
    }
    if (r.changed) toast("Kindroid's API looks changed. " + (r.message || ""));
  };
  for (const r of document.querySelectorAll('input[name="askStyle"]')) r.onchange = async () => {
    if (r.value === "quiet" && !state.settings.kins.some((k) => k.share_code)) toast("Add a share code to your Kin on Characters for quiet asking. Until then, asks go to your chat.");
    const x = await api("/api/settings", { askStyle: r.value }); state = x.state; renderSettings();
  };
  $("saveRelay").onclick = async () => {
    const typed = $("relay").value;
    if (!typed.trim()) {
      const r = await api("/api/settings", { relay: "" });
      if (!r.ok) return msg("relayMsg", r.error, false);
      state = r.state; renderSettings(true); msg("relayMsg", "Relay turned off.", true);
      return;
    }
    const addr = await promptRelayCode(typed);
    if (addr == null) return;
    const r = await api("/api/settings", { relay: addr });
    if (!r.ok) return msg("relayMsg", r.error, false);
    state = r.state; $("relay").value = addr; renderSettings(true);
    msg("relayMsg", addr ? "Saved. Connecting…" : "Relay turned off.", true);
    setTimeout(load, 2500);
  };
  async function lockRelay(change) {
    const title = change ? "Change the lock code" : "Lock my relay with a code";
    const body = change
      ? "People already using the old code will need the new one."
      : "Only people with this code can use your relay. You can make one or type your own.";
    const typed = await askText(title, body, { field: true, label: "Lock code (leave blank to have Kin Relay make one)", placeholder: "Leave blank to make a code", okText: change ? "Change code" : "Lock relay" });
    if (typed == null) return;
    const r = await api("/api/own-relay", { lock: true, generate: !String(typed).trim(), code: String(typed).trim() });
    if (!r.ok) return msg("relayMsg", r.error || "Couldn't lock the relay.", false);
    state = r.state; renderSettings(true);
    msg("relayMsg", change ? "Lock code changed." : "Relay locked. Share the new address (it includes the code).", true);
    setTimeout(load, 2500);
  }
  if ($("lockRelay")) $("lockRelay").onclick = () => lockRelay(false);
  if ($("changeLock")) $("changeLock").onclick = () => lockRelay(true);
  if ($("unlockRelay")) $("unlockRelay").onclick = () => dialog("Unlock this relay?", [el("p", null, "Anyone with the address can use the relay until you lock it again.")], [["Cancel", null], ["Unlock", async () => { const r = await api("/api/own-relay", { unlock: true }); if (r.state) { state = r.state; renderSettings(true); msg("relayMsg", "Relay unlocked.", true); setTimeout(load, 2500); } }, "primary"]]);
  if ($("showLock")) $("showLock").onclick = () => {
    const shown = $("lockCode").type === "text";
    $("lockCode").type = shown ? "password" : "text"; $("showLock").textContent = shown ? "Show" : "Hide"; $("showLock").setAttribute("aria-pressed", String(!shown));
  };
  if ($("copyLock")) $("copyLock").onclick = () => copyText($("lockCode").value, "Lock code copied.");
  if ($("copyRelayLink")) $("copyRelayLink").onclick = () => copyText($("relayShareLink").value, "Invite link copied.");
  $("ownRelay").onchange = async () => {
    const r = await api("/api/own-relay", { on: $("ownRelay").checked }); state = r.state; renderSettings(true);
    msg("relayMsg", state.ownRelay ? "Relay running on this device." : "Relay on this device stopped.", true);
    setTimeout(load, 2500);
  };
  // Welcome: leaving it for any page counts as seen, so it shows only the first time (Getting started brings it back).
  const seen = async () => { if (!state.settings.welcomeDone) { const r = await api("/api/settings", { welcomeDone: true }); state = r.state; } };
  for (const id of ["wGoKey", "wGoKin", "wGoGames"]) $(id).addEventListener("click", seen);
  $("wDone").onclick = async () => { await seen(); location.hash = "#games"; route(); };

  load(true).then(() => editChar(null));
  setInterval(() => { if (!document.hidden) api("/api/state").then((s) => { const was = state && state.relay; state = s; if (s.relay !== was) renderSettings(); }); }, 5000);
})();
