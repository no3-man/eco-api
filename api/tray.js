// POST /api/tray (approved customers only, Bearer token). The customer's in-progress quote list.
//   { action: "get" } | { action: "set", lines: [{id, qty}] } | { action: "submit", note }
// "submit" hands the tray to the EXISTING order queue (api/order.js handleCreate): status "received", staff accept it
// in the admin screen, and only then is a DRAFT quotation created in Odoo. This file never writes to Odoo and never shows prices.
import { redis, authedUser, readBody } from "./_lib/core.js";
import { cors } from "./_lib/cors.js";
import { handleCreate } from "./order.js";
import { getCatalog } from "./assistant.js";
import { handle as adminHandle } from "./admin.js";

const MAX_LINES = 25;
const SUBMITS_PER_DAY = 3;
// At the customer's confirm the order is saved ("received") and, if the customer is linked to an Odoo partner,
// a DRAFT quotation is created right away (never confirmed; duplicate-safe via client_order_ref). If Odoo or the link is
// missing, the order simply stays "received" in the staff queue.
const TRAY_TTL = 60 * 60 * 24 * 30;
const dayKey = () => new Date().toISOString().slice(0, 10);
const qtyOf = (v) => Math.max(1, Math.min(9999, Math.round(Number(v)) || 1));

function envOdoo(env) {
  return { url: (env.ODOO_URL || "").replace(/\/+$/, ""), db: env.ODOO_DB, user: env.ODOO_USERNAME, key: env.ODOO_API_KEY };
}

export async function handle(body, user, { rd = redis, env = process.env, fetchFn = fetch, create = handleCreate, accept = adminHandle } = {}) {
  const key = `tray:${user.phone}`;
  const load = async () => { const raw = await rd(["GET", key]); return raw ? JSON.parse(raw) : []; };
  const view = (lines) => ({ lines: lines.map((l) => ({ id: l.id, name: l.name, code: l.code, qty: l.qty })) });

  if (body.action === "get") return [200, view(await load())];

  if (body.action === "set") {
    const raw = (Array.isArray(body.lines) ? body.lines : []).slice(0, 60);
    const merged = new Map();
    for (const l of raw) { const id = Number(l.id); if (Number.isInteger(id) && id > 0) merged.set(id, Math.min(9999, (merged.get(id) || 0) + qtyOf(l.qty))); }
    const catalog = merged.size ? await getCatalog(envOdoo(env), rd, fetchFn) : [];
    const byId = new Map(catalog.map((c) => [c.id, c]));
    const lines = [];
    for (const [id, qty] of merged) { const p = byId.get(id); if (p) lines.push({ id, name: p.name, code: p.code, qty }); }
    if (lines.length > MAX_LINES) return [400, { error: "too_many_lines", max: MAX_LINES }];
    await rd(["SET", key, JSON.stringify(lines), "EX", String(TRAY_TTL)]);
    return [200, view(lines)];
  }

  if (body.action === "submit") {
    const lines = await load();
    if (!lines.length) return [400, { error: "empty_tray" }];
    const dk = `tray:sub:${user.phone}:${dayKey()}`;
    const used = Number(await rd(["INCR", dk]));
    if (used === 1) await rd(["EXPIRE", dk, "86400"]);
    if (used > SUBMITS_PER_DAY) return [429, { error: "daily_limit" }];
    const [code, out] = await create({ lines, note: String(body.note || "").slice(0, 300) + "\n[Website assistant]" }, user, { redis: rd });
    if (code !== 200) return [code, out];
    await rd(["DEL", key]);
    let status = out.order.status;
    if (user.partnerId) {
      try {
        const [ac] = await accept({ action: "accept_order", phone: user.phone, id: out.order.id }, rd);
        if (ac === 200) status = "draft";
      } catch { /* stays received for staff */ }
    }
    return [200, { ok: true, ref: out.order.ref, status }];
  }
  return [400, { error: "bad_action" }];
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (cors(req, res)) return;
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  try {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "not_approved" });
    const [code, out] = await handle(await readBody(req), user);
    res.status(code).json(out);
  } catch { res.status(500).json({ error: "server_error" }); }
}
