// "m h dom mon dow" schedules (numbers, lists, ranges, */n, jan-dec / sun-sat names) checked against a Date in this PC's
// time zone. Like cron itself, when both day-of-month and day-of-week are restricted either one matching is enough, and
// 7 means Sunday in the day-of-week field.
"use strict";
const NAMES = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12, sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const num = (s) => (/^\d+$/.test(s) ? Number(s) : Object.prototype.hasOwnProperty.call(NAMES, String(s).toLowerCase()) ? NAMES[String(s).toLowerCase()] : NaN);
function fieldMatches(part, value, dow) {
  const top = dow ? 7 : 99;
  return part.split(",").some((p) => {
    const m = /^(\*|[A-Za-z0-9]+(?:-[A-Za-z0-9]+)?)(?:\/(\d+))?$/.exec(p); if (!m) return false;
    const step = m[2] ? Number(m[2]) : 1; if (!step) return false;
    let lo = 0, hi = top;
    if (m[1] !== "*") { const r = m[1].split("-").map(num); if (r.some(Number.isNaN)) return false; lo = r[0]; hi = r.length > 1 ? r[1] : (m[2] ? top : r[0]); }
    for (let v = lo; v <= hi; v += step) if ((dow ? v % 7 : v) === value) return true;
    return false;
  });
}
function cronMatches(expr, d) {
  const f = String(expr || "").trim().split(/\s+/); if (f.length !== 5) return false;
  const vals = [d.getMinutes(), d.getHours(), d.getDate(), d.getMonth() + 1, d.getDay()];
  const ok = f.map((part, i) => fieldMatches(part, vals[i], i === 4));
  if (!(ok[0] && ok[1] && ok[3])) return false;
  const domAny = f[2].startsWith("*"), dowAny = f[4].startsWith("*");
  return domAny || dowAny ? ok[2] && ok[4] : ok[2] || ok[4];
}

module.exports = { cronMatches };
