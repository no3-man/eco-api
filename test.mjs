import assert from "node:assert";
process.env.ADMIN_SECRET = "test-admin-secret-123";
const core = await import("./api/_lib/core.js");
const auth = await import("./api/auth.js");
const admin = await import("./api/admin.js");
const promos = await import("./api/promos.js");
const store = new Map(), sets = new Map();
const rd = async (c) => {
  const [op, k, v] = c;
  if (op === "GET") return store.get(k) ?? null;
  if (op === "SET") { store.set(k, v); return "OK"; }
  if (op === "EXISTS") return store.has(k) ? 1 : 0;
  if (op === "SADD") { (sets.get(k) || sets.set(k, new Set()).get(k)).add(v); return 1; }
  if (op === "SMEMBERS") return [...(sets.get(k) || [])];
  if (op === "INCR") { store.set(k, String((Number(store.get(k)) || 0) + 1)); return 1; }
  if (op === "EXPIRE") return 1;
  if (op === "DEL") { store.delete(k); return 1; }
};
let r = await auth.handle({ action: "register", phone: "01012345678", pin: "123456", lab: "Lab X", name: "Ahmed" }, {}, rd);
assert.equal(r[0], 200); assert.equal(r[1].user.status, "pending"); assert.equal(r[1].user.phone, "201012345678");
r = await auth.handle({ action: "register", phone: "+20 101 2345678", pin: "123456", lab: "Lab X", name: "Ahmed" }, {}, rd);
assert.equal(r[0], 409);
r = await auth.handle({ action: "login", phone: "01012345678", pin: "123456" }, {}, rd);
assert.equal(r[0], 200); const tok = r[1].token; assert.equal(r[1].user.status, "pending");
const req = { headers: { authorization: "Bearer " + tok } };
assert.equal(await core.authedUser(req, rd), null); // pending: no prices
await admin.handle({ action: "set_status", phone: "201012345678", status: "approved" }, rd);
assert.equal((await core.authedUser(req, rd)).lab, "Lab X");
assert.equal(await core.authedUser({ headers: { authorization: "Bearer " + tok + "x" } }, rd), null);
for (let i = 0; i < 5; i++) await auth.handle({ action: "login", phone: "01012345678", pin: "000000" }, {}, rd);
r = await auth.handle({ action: "login", phone: "01012345678", pin: "123456" }, {}, rd);
assert.equal(r[0], 429);
r = await admin.handle({ action: "list_users" }, rd); assert.equal(r[1].users.length, 1); assert.ok(!("hash" in r[1].users[0]));
await admin.handle({ action: "set_promos", orderNote: "خصم 3%", promos: [{ title: "T", active: true, theme: 1 }, { title: "", active: true }, { title: "Old", end: "2020-01-01" }] }, rd);
const p = await promos.loadPromos(rd);
assert.equal(p.promos.length, 1); assert.equal(p.orderNote, "خصم 3%");
assert.ok(core.isAdmin({ headers: { "x-admin-secret": "test-admin-secret-123" } }));
assert.ok(!core.isAdmin({ headers: { "x-admin-secret": "nope" } }));
console.log("ALL OK");
{
  const c = await import("./api/_lib/core.js");
  assert.equal(c.normPhone("٠١٠١٢٣٤٥٦٧٨"), "201012345678");
  assert.ok(c.validPin("٤٨٢٩١٣"));
  const h = c.hashPin("٤٨٢٩١٣");
  assert.ok(c.checkPin("482913", h.salt, h.hash));
  console.log("DIGITS OK");
}
