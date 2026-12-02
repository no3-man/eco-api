// POST /api/order (approved labs only)  { lines: [{ id, qty }], note }
// Saves the order under the lab's own phone with status "received". NO Odoo write here:
// staff (owner admin screen) accept it, and only then a DRAFT quotation is created in Odoo.
// GET /api/order -> the lab's own orders only (keyed by the phone in the token), with live Odoo status for accepted ones.
import { redis, authedUser, readBody } from "./_lib/core.js";
import { client, odooEnv, jsonRpc } from "./_lib/odoo.js";

function liveOdoo() {
  const env = odooEnv();
  return client((sv, m, a) => jsonRpc(env.url, sv, m, a), env);
}

export async function handleCreate(body, user, deps = {}) {
  const rd = deps.redis || redis;
  const raw = Array.isArray(body.lines) ? body.lines.slice(0, 60) : [];
  const items = raw.map((l) => ({ templateId: Number(l.id), name: String(l.name || "").slice(0, 120), code: String(l.code || "").slice(0, 30), qty: Math.max(1, Math.min(9999, Math.round(Number(l.qty)) || 1)) })).filter((l) => Number.isInteger(l.templateId) && l.templateId > 0);
  // Special requests: free-text items not found in the catalog. Never sent to Odoo as products.
  const specials = (Array.isArray(body.specials) ? body.specials : []).slice(0, 20).map((x) => ({ text: String(x.text || "").replace(/\s+/g, " ").trim().slice(0, 120), qty: Math.max(1, Math.min(9999, Math.round(Number(x.qty)) || 1)) })).filter((x) => x.text);
  if (!items.length && !specials.length) return [400, { error: "empty_order" }];
  const seq = await rd(["INCR", `orderseq:${user.phone}`]);
  const ref = `APP-${user.phone}-${seq}`;
  const order = { id: seq, phone: user.phone, ref, created: new Date().toISOString(), items, specials, note: String(body.note || "").slice(0, 300), status: "received" };
  await rd(["SET", `order:${user.phone}:${seq}`, JSON.stringify(order)]);
  await rd(["LPUSH", `orders:${user.phone}`, String(seq)]);
  await rd(["SADD", "orders:open", `${user.phone}:${seq}`]);
  await rd(["SADD", "orders:all", `${user.phone}:${seq}`]);
  return [200, { order: { id: seq, ref, status: "received" } }];
}

export async function handleList(user, deps = {}) {
  const rd = deps.redis || redis;
  const ids = (await rd(["LRANGE", `orders:${user.phone}`, "0", "49"])) || [];
  const orders = [];
  for (const id of ids) {
    const raw = await rd(["GET", `order:${user.phone}:${id}`]);
    if (raw) orders.push(JSON.parse(raw));
  }
  const accepted = orders.filter((o) => o.odooId);
  let live = {};
  if (accepted.length) {
    try { live = await (deps.odoo || liveOdoo()).orderStatuses(accepted.map((o) => o.odooId)); } catch { live = {}; }
  }
  return [200, { orders: orders.map((o) => {
    const l = live[o.odooId];
    let status = o.status;
    if (l) status = l.invoices.length ? "invoiced" : l.state === "sale" ? "confirmed" : l.state === "cancel" ? "cancelled" : "draft";
    return { id: o.id, ref: o.ref, created: o.created, status, odooName: o.odooName || null, items: o.items.length + (o.specials || []).length, invoices: l ? l.invoices : [], lines: [...o.items.map((i) => ({ name: i.name, qty: i.qty })), ...(o.specials || []).map((i) => ({ name: i.text, qty: i.qty, special: true }))] };
  }) }];
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "not_approved" });
    if (req.method === "POST") {
      const [code, out] = await handleCreate(await readBody(req), user);
      return res.status(code).json(out);
    }
    if (req.method === "GET") {
      const [code, out] = await handleList(user);
      return res.status(code).json(out);
    }
    res.status(405).json({ error: "method" });
  } catch (e) {
    res.status(500).json({ error: "server_error" });
  }
}
