// POST /api/order (approved labs only)  { lines: [{ id, qty }], note }
// Saves the order under the lab's own phone, then tries to create a DRAFT quotation in Odoo for the lab's partner.
// If Odoo fails or the lab has no partner yet, the order is saved as "not synced". WhatsApp ordering is unaffected.
// GET /api/order -> the lab's own orders only (keyed by the phone in the token).
import { redis, authedUser, readBody } from "./_lib/core.js";
import { client, odooEnv, jsonRpc } from "./_lib/odoo.js";

function liveOdoo() {
  const env = odooEnv();
  return client((sv, m, a) => jsonRpc(env.url, sv, m, a), env);
}

export async function handleCreate(body, user, deps = {}) {
  const rd = deps.redis || redis;
  const raw = Array.isArray(body.lines) ? body.lines.slice(0, 60) : [];
  const items = raw.map((l) => ({ templateId: Number(l.id), qty: Math.max(1, Math.min(9999, Math.round(Number(l.qty)) || 1)) })).filter((l) => Number.isInteger(l.templateId) && l.templateId > 0);
  if (!items.length) return [400, { error: "empty_order" }];
  const seq = await rd(["INCR", `orderseq:${user.phone}`]);
  const ref = `APP-${user.phone}-${seq}`;
  const note = `Lab: ${user.lab} / ${user.name} / +${user.phone}${body.note ? "\n" + String(body.note).slice(0, 300) : ""}`;
  const order = { id: seq, ref, created: new Date().toISOString(), items, synced: false };
  const fresh = await rd(["GET", `user:${user.phone}`]);
  const partnerId = fresh ? JSON.parse(fresh).partnerId : null;
  if (partnerId) {
    try {
      const d = await (deps.odoo || liveOdoo()).createDraft({ partnerId, ref, note, items });
      Object.assign(order, { synced: true, odooId: d.id, odooName: d.name, discounted: !!d.discounted });
    } catch (e) {
      order.syncError = String((e && e.message) || "").slice(0, 100);
    }
  } else order.syncError = "no_partner";
  await rd(["SET", `order:${user.phone}:${seq}`, JSON.stringify(order)]);
  await rd(["LPUSH", `orders:${user.phone}`, String(seq)]);
  return [200, { order: { id: seq, ref, synced: order.synced, odooName: order.odooName || null, discounted: !!order.discounted } }];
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
      const ids = (await redis(["LRANGE", `orders:${user.phone}`, "0", "49"])) || [];
      const orders = [];
      for (const id of ids) {
        const raw = await redis(["GET", `order:${user.phone}:${id}`]);
        if (raw) { const o = JSON.parse(raw); orders.push({ id: o.id, ref: o.ref, created: o.created, synced: o.synced, odooName: o.odooName || null, items: o.items.length }); }
      }
      return res.status(200).json({ orders });
    }
    res.status(405).json({ error: "method" });
  } catch (e) {
    res.status(500).json({ error: "server_error" });
  }
}
