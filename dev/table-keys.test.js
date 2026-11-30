// Per-guest table/room keys: the invite key only authorizes a join; admitted
// guests get their own key; spoofing `from` with the invite key must fail;
// a kicked guest's key is dropped immediately (no grace). Never prints keys.
"use strict";
const assert = require("assert");
const Auth = require("../lib/table-auth");

let passed = 0, failed = 0;
function ok(name, cond) {
  if (cond) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name); }
}

const joinKey = Auth.newKey();
const aliceKey = Auth.newKey();
const bobKey = Auth.newKey();
assert(Auth.isKey(joinKey) && joinKey !== aliceKey && aliceKey !== bobKey);

function envelope(from, events, key, extra) {
  const payload = Object.assign({ from, ts: Date.now(), nonce: require("crypto").randomBytes(8).toString("hex"), events }, extra || {});
  return Auth.sign(payload, key);
}

function hostAccepts(env, members) {
  const parsed = Auth.parseEnvelope(env);
  if (!parsed) return false;
  const keys = Auth.keysForHost(joinKey, (from) => (members[from] || "").key, parsed.p.from, parsed.p.events);
  return Auth.signatureOk(parsed.env, keys);
}

function guestAccepts(env, { joined, key }) {
  const parsed = Auth.parseEnvelope(env);
  if (!parsed) return false;
  return Auth.signatureOk(parsed.env, Auth.keysForMember({ joined, key }));
}

// --- host side
ok("a join signed with the invite key is accepted before admission",
  hostAccepts(envelope("aaaaaaaaaaaaaaaa", [{ t: "join", name: "A", addr: "https://in.kinusercontent.com/x" }], joinKey), {}));

ok("a chat line signed with the invite key is refused before admission",
  !hostAccepts(envelope("aaaaaaaaaaaaaaaa", [{ t: "say", text: "hi" }], joinKey), {}));

ok("a RoomsPlus rulesack signed with the invite key is accepted before admission",
  hostAccepts(envelope("aaaaaaaaaaaaaaaa", [{ t: "rulesack", rulesHash: "ab" }], joinKey), {}));

ok("a mixed rulesack+chat package signed with the invite key is refused",
  !hostAccepts(envelope("aaaaaaaaaaaaaaaa", [{ t: "rulesack" }, { t: "say", text: "hi" }], joinKey), {}));

ok("a move signed with the invite key is refused before admission",
  !hostAccepts(envelope("aaaaaaaaaaaaaaaa", [{ t: "act", type: "call" }], joinKey), {}));

ok("a mixed join+move package signed with the invite key is refused",
  !hostAccepts(envelope("aaaaaaaaaaaaaaaa", [{ t: "join" }, { t: "act", type: "call" }], joinKey), {}));

const admitted = { aaaaaaaaaaaaaaaa: { key: aliceKey } };
ok("an admitted guest's move signed with their own key is accepted",
  hostAccepts(envelope("aaaaaaaaaaaaaaaa", [{ t: "act", type: "call" }], aliceKey), admitted));

ok("spoofing an admitted from-id with the invite key is refused",
  !hostAccepts(envelope("aaaaaaaaaaaaaaaa", [{ t: "act", type: "call" }], joinKey), admitted));

ok("spoofing an admitted from-id with someone else's guest key is refused",
  !hostAccepts(envelope("aaaaaaaaaaaaaaaa", [{ t: "act", type: "call" }], bobKey), admitted));

ok("an admitted guest cannot fall back to the invite key for chat",
  !hostAccepts(envelope("aaaaaaaaaaaaaaaa", [{ t: "say", text: "hi" }], joinKey), admitted));

ok("an admitted guest cannot fall back to the invite key for rulesack",
  !hostAccepts(envelope("aaaaaaaaaaaaaaaa", [{ t: "rulesack" }], joinKey), admitted));

// kick: drop key immediately, no grace
const afterKick = {};
ok("a kicked guest's key is refused immediately",
  !hostAccepts(envelope("aaaaaaaaaaaaaaaa", [{ t: "act", type: "call" }], aliceKey), afterKick));
ok("a kicked guest still cannot sign moves with the invite key",
  !hostAccepts(envelope("aaaaaaaaaaaaaaaa", [{ t: "act", type: "call" }], joinKey), afterKick));
ok("a kicked (banned) guest may only present a join, and only with the invite key",
  hostAccepts(envelope("aaaaaaaaaaaaaaaa", [{ t: "join", name: "A" }], joinKey), afterKick));

// --- guest side
ok("before admission the guest accepts a welcome signed with the invite key",
  guestAccepts(envelope("bbbbbbbbbbbbbbbb", [{ t: "welcome", key: aliceKey }], joinKey), { joined: false, key: joinKey }));

ok("after admission the guest accepts a state update signed with their key",
  guestAccepts(envelope("bbbbbbbbbbbbbbbb", [{ t: "state" }], aliceKey), { joined: true, key: aliceKey }));

ok("after admission a host message signed only with the invite key is refused",
  !guestAccepts(envelope("bbbbbbbbbbbbbbbb", [{ t: "state" }], joinKey), { joined: true, key: aliceKey }));

ok("after a kick the guest, back on the invite key, cannot read admitted traffic",
  !guestAccepts(envelope("bbbbbbbbbbbbbbbb", [{ t: "state" }], aliceKey), { joined: false, key: joinKey }));

ok("new keys are 32-byte hex and the module never treats a short string as a key",
  Auth.isKey(Auth.newKey()) && !Auth.isKey("short") && !Auth.isKey("") && !Auth.isKey(null));

console.log(`table keys: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
