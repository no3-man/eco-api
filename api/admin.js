// POST /api/admin  (header x-admin-secret)  { action: "get_promos"|"set_promos"|"list_users"|"set_status" }
import { redis, isAdmin, readBody, publicUser } from "./_lib/core.js";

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

export async function handle(body, rd = redis) {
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
        if (raw) { const u = JSON.parse(raw); users.push({ ...publicUser(u), created: u.created }); }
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
