// Kin Relay QR helper: draws a scannable code locally from a vendored MIT library
// (Kazuhiko Arase, public/vendor/qrcode-generator.js). No QR web service is used.
(function (root, factory) {
  const qrcode = (typeof module === "object" && module.exports)
    ? require("./vendor/qrcode-generator.js")
    : (root.QRCodeGenerator || root.qrcode);
  const api = factory(qrcode);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.KRQR = api;
})(typeof self !== "undefined" ? self : this, function (qrcode) {
  "use strict";
  if (typeof qrcode !== "function") throw new Error("QR library is missing");

  function encode(text, eclName) {
    const ecl = String(eclName || "M").toUpperCase();
    const qr = qrcode(0, ecl); // type 0: smallest version that fits
    qr.addData(String(text), "Byte");
    qr.make();
    const n = qr.getModuleCount();
    const modules = Array.from({ length: n }, (_, y) => {
      const row = new Uint8Array(n);
      for (let x = 0; x < n; x++) row[x] = qr.isDark(y, x) ? 1 : 0;
      return row;
    });
    return { modules, size: n, version: Math.round((n - 17) / 4), ecl, _qr: qr };
  }

  function escapeXml(s) { return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
  function escapeAttr(s) { return escapeXml(s).replace(/"/g, "&quot;"); }

  function toSvg(text, opts) {
    const o = opts || {}, qr = encode(text, o.ecl);
    const m = qr.modules, n = m.length, quiet = o.quiet == null ? 4 : o.quiet, scale = o.scale || 8;
    const dim = (n + quiet * 2) * scale;
    const dark = o.dark || "#12081c", light = o.light || "#ffffff";
    let path = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) path += `M${quiet + x} ${quiet + y}h1v1h-1z`;
    const label = o.alt || "QR code";
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + quiet * 2} ${n + quiet * 2}" width="${dim}" height="${dim}" role="img" aria-label="${escapeAttr(label)}"><title>${escapeXml(label)}</title><rect width="100%" height="100%" fill="${light}"/><path fill="${dark}" d="${path}"/></svg>`,
      ...qr,
    };
  }

  function toDataURL(text, opts) {
    const { svg } = toSvg(text, opts);
    const b64 = (typeof Buffer === "function") ? Buffer.from(svg, "utf8").toString("base64") : btoa(unescape(encodeURIComponent(svg)));
    return "data:image/svg+xml;base64," + b64;
  }

  function drawCanvas(canvas, text, opts) {
    const o = opts || {}, qr = encode(text, o.ecl);
    const m = qr.modules, n = m.length, quiet = o.quiet == null ? 4 : o.quiet, scale = o.scale || 6;
    const dim = (n + quiet * 2) * scale;
    canvas.width = dim; canvas.height = dim;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = o.light || "#ffffff"; ctx.fillRect(0, 0, dim, dim);
    ctx.fillStyle = o.dark || "#12081c";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) ctx.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
    if (o.alt) canvas.setAttribute("aria-label", o.alt);
    canvas.setAttribute("role", "img");
    return qr;
  }

  function svgElement(text, opts) {
    const { svg, ...info } = toSvg(text, opts);
    const wrap = (typeof document !== "undefined") ? document.createElement("div") : null;
    if (wrap) { wrap.innerHTML = svg.trim(); info.el = wrap.firstChild; }
    info.svg = svg;
    return info;
  }

  return { encode, toSvg, toDataURL, drawCanvas, svgElement };
});
