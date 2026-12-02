// POST /api/admin  (header x-admin-secret)  { action: "get_promos"|"set_promos"|"list_users"|"set_status" }
import { redis, isAdmin, readBody, publicUser } from "./_lib/core.js";
import { client, odooEnv, jsonRpc, THRESHOLD } from "./_lib/odoo.js";

function liveOdoo() {
  const env = odooEnv();
  return client((sv, m, a) => jsonRpc(env.url, sv, m, a), env);
}

const s = (v, n) => String(v ?? "").trim().slice(0, n);

export function sanitizePromos(input) {
  const list = Array.isArray(input.promos) ? input.promos.slice(0, 10) : [];
  const promos = list.map((p, i) => ({
    id: s(p.id || `p${Date.now()}${i}`, 40),
    title: s(p.title, 80),
    subtitle: s(p.subtitle, 120),
    badge: s(p.badge, 60),
    category: s(p.category, 60),
    theme: [0, 1, 2].includes(Number(p.theme)) ? Number(p.theme) : 0,
    active: p.active !== false,
    start: /^\d{4}-\d{2}-\d{2}$/.test(p.start || "") ? p.start : "",
    end: /^\d{4}-\d{2}-\d{2}$/.test(p.end || "") ? p.end : "",
  })).filter((p) => p.title);
  return { promos, orderNote: s(input.orderNote, 200) };
}

export async function handle(body, rd = redis, odooFactory = liveOdoo) {
  switch (body.action) {
    case "get_promos": {
      const raw = await rd(["GET", "promos"]);
      return [200, raw ? JSON.parse(raw) : { promos: [], orderNote: "" }];
    }
    case "set_promos": {
      const data = sanitizePromos(body);
      await rd(["SET", "promos", JSON.stringify(data)]);
      return [200, data];
    }
    case "list_users": {
      const phones = (await rd(["SMEMBERS", "users"])) || [];
      const users = [];
      for (const p of phones) {
        const raw = await rd(["GET", `user:${p}`]);
        if (raw) { const u = JSON.parse(raw); users.push({ ...publicUser(u), created: u.created, partnerId: u.partnerId || null }); }
      }
      users.sort((a, b) => String(b.created).localeCompare(String(a.created)));
      return [200, { users }];
    }
    case "set_status": {
      const phone = s(body.phone, 20).replace(/\D/g, "");
      if (!["approved", "rejected", "pending"].includes(body.status)) return [400, { error: "bad_status" }];
      const raw = await rd(["GET", `user:${phone}`]);
      if (!raw) return [404, { error: "no_user" }];
      const u = JSON.parse(raw);
      u.status = body.status;
      await rd(["SET", `user:${phone}`, JSON.stringify(u)]);
      return [200, { user: publicUser(u) }];
    }
    case "odoo_check": {
      const o = odooFactory();
      return [200, { uid: await o.getUid(), rights: await o.checkRights() }];
    }
    case "partner_candidates": {
      const phone = s(body.phone, 20).replace(/\D/g, "");
      const raw = await rd(["GET", `user:${phone}`]);
      if (!raw) return [404, { error: "no_user" }];
      const u = JSON.parse(raw);
      return [200, { linked: u.partnerId || null, candidates: await odooFactory().findPartners(phone, u.lab) }];
    }
    case "link_partner": {
      const phone = s(body.phone, 20).replace(/\D/g, "");
      const raw = await rd(["GET", `user:${phone}`]);
      if (!raw) return [404, { error: "no_user" }];
      const u = JSON.parse(raw);
      const pid = Number(body.partnerId);
      if (!Number.isInteger(pid) || pid <= 0) return [400, { error: "bad_partner" }];
      const found = await odooFactory().findPartners(phone, u.lab);
      if (!found.some((c) => c.id === pid)) return [400, { error: "not_a_candidate" }];
      u.partnerId = pid;
      await rd(["SET", `user:${phone}`, JSON.stringify(u)]);
      return [200, { linked: pid }];
    }
    case "create_partner": {
      const phone = s(body.phone, 20).replace(/\D/g, "");
      const raw = await rd(["GET", `user:${phone}`]);
      if (!raw) return [404, { error: "no_user" }];
      const u = JSON.parse(raw);
      if (u.partnerId) return [409, { error: "already_linked", linked: u.partnerId }];
      if (u.status !== "approved") return [400, { error: "not_approved" }];
      const o = odooFactory();
      const exact = (await o.findPartners(phone, u.lab)).filter((c) => c.phoneMatch);
      if (exact.length && !body.force) return [409, { error: "phone_exists_in_odoo", candidates: exact }];
      const made = await o.createPartner({ lab: u.lab, contact: u.name, phone });
      u.partnerId = made.id;
      await rd(["SET", `user:${phone}`, JSON.stringify(u)]);
      return [200, { created: made }];
    }
    case "test_drafts": {
      const phone = s(body.phone, 20).replace(/\D/g, "");
      const raw = await rd(["GET", `user:${phone}`]);
      if (!raw) return [404, { error: "no_user" }];
      const u = JSON.parse(raw);
      if (!/test/i.test(u.lab) || !u.partnerId) return [400, { error: "test_lab_only" }];
      const o = odooFactory();
      const sample = (await o.sampleProducts()).filter((p) => p.list_price > 0);
      const cheap = sample.find((p) => p.list_price < 300) || sample[0];
      if (!cheap) return [500, { error: "no_products" }];
      const big = Math.ceil((THRESHOLD * 1.25) / cheap.list_price);
      const note = `TEST - delete me. Lab: ${u.lab} / ${u.name} / +${phone}`;
      const low = await o.createDraft({ partnerId: u.partnerId, ref: `APP-${phone}-T1`, note, items: [{ templateId: cheap.id, qty: 1 }] });
      const high = await o.createDraft({ partnerId: u.partnerId, ref: `APP-${phone}-T2`, note, items: [{ templateId: cheap.id, qty: big }] });
      return [200, { product: cheap.name, unit: cheap.list_price, low, high }];
    }
    case "list_orders": {
      const keys = (await rd(["SMEMBERS", body.all ? "orders:all" : "orders:open"])) || [];
      const orders = [];
      for (const k of keys.slice(0, 200)) {
        const raw = await rd(["GET", `order:${k.replace(":", ":")}`]);
        if (!raw) continue;
        const o = JSON.parse(raw);
        const ur = await rd(["GET", `user:${o.phone}`]);
        const u = ur ? JSON.parse(ur) : {};
        orders.push({ id: o.id, phone: o.phone, lab: u.lab || "", partnerId: u.partnerId || null, ref: o.ref, created: o.created, status: o.status, odooName: o.odooName || null, note: o.note, lines: [...o.items.map((i) => ({ name: i.name, code: i.code, qty: i.qty })), ...(o.specials || []).map((i) => ({ name: i.text, qty: i.qty, special: true }))] });
      }
      orders.sort((a, b) => String(b.created).localeCompare(String(a.created)));
      return [200, { orders }];
    }
    case "accept_order": {
      const phone = s(body.phone, 20).replace(/\D/g, "");
      const id = Number(body.id);
      const raw = await rd(["GET", `order:${phone}:${id}`]);
      if (!raw) return [404, { error: "no_order" }];
      const o = JSON.parse(raw);
      if (o.odooId) return [409, { error: "already_accepted", odooName: o.odooName }];
      if (o.status !== "received") return [409, { error: "not_open" }];
      const ur = await rd(["GET", `user:${phone}`]);
      const u = ur ? JSON.parse(ur) : null;
      if (!u || !u.partnerId) return [400, { error: "link_partner_first" }];
      if (!o.items.length) return [400, { error: "special_only" }];
      const sp = (o.specials || []).map((x) => `- ${x.text} x ${x.qty}`).join("\n");
      const note = `Lab: ${u.lab} / ${u.name} / +${phone}${o.note ? "\n" + o.note : ""}${sp ? "\nSPECIAL REQUESTS (not in catalog, check supply):\n" + sp : ""}`;
      const d = await odooFactory().createDraft({ partnerId: u.partnerId, ref: o.ref, note, items: o.items });
      Object.assign(o, { status: "accepted", odooId: d.id, odooName: d.name, discounted: !!d.discounted, acceptedAt: new Date().toISOString() });
      await rd(["SET", `order:${phone}:${id}`, JSON.stringify(o)]);
      await rd(["SREM", "orders:open", `${phone}:${id}`]);
      return [200, { odooName: d.name, discounted: !!d.discounted, before: d.before, after: d.after }];
    }
    case "mark_handled": {
      const phone = s(body.phone, 20).replace(/\D/g, "");
      const id = Number(body.id);
      const raw = await rd(["GET", `order:${phone}:${id}`]);
      if (!raw) return [404, { error: "no_order" }];
      const o = JSON.parse(raw);
      if (o.status !== "received") return [409, { error: "not_open" }];
      o.status = "handled";
      await rd(["SET", `order:${phone}:${id}`, JSON.stringify(o)]);
      await rd(["SREM", "orders:open", `${phone}:${id}`]);
      return [200, { status: "handled" }];
    }
    case "decline_order": {
      const phone = s(body.phone, 20).replace(/\D/g, "");
      const id = Number(body.id);
      const raw = await rd(["GET", `order:${phone}:${id}`]);
      if (!raw) return [404, { error: "no_order" }];
      const o = JSON.parse(raw);
      if (o.status !== "received") return [409, { error: "not_open" }];
      o.status = "declined";
      await rd(["SET", `order:${phone}:${id}`, JSON.stringify(o)]);
      await rd(["SREM", "orders:open", `${phone}:${id}`]);
      return [200, { status: "declined" }];
    }
    case "reconcile": {
      const keys = (await rd(["SMEMBERS", "orders:all"])) || [];
      const appOrders = [];
      for (const k of keys.slice(0, 500)) {
        const raw = await rd(["GET", `order:${k}`]);
        if (raw) { const o = JSON.parse(raw); appOrders.push({ ref: o.ref, odooId: o.odooId, odooName: o.odooName, status: o.status }); }
      }
      return [200, { appOrders: appOrders.length, ...(await odooFactory().reconcile(appOrders.filter((o) => o.odooId))) }];
    }
    default:
      return [400, { error: "bad_action" }];
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  if (!process.env.ADMIN_SECRET) return res.status(503).json({ error: "admin_not_configured" });
  if (!isAdmin(req)) return res.status(401).json({ error: "unauthorized" });
  try {
    const [code, out] = await handle(await readBody(req));
    res.status(code).json(out);
  } catch (e) {
    res.status(500).json({ error: "server_error" });
  }
}
