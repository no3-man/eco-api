// Read-only public catalog for the Eco Pharma native app (separate from the live website project).
// GET /api/catalog?offset=0&limit=100 -> { total, offset, limit, items: [{ id, name, code, price, category, image }] }
// No stock, no writes. Odoo credentials come from Vercel environment variables only.

async function rpc(url, service, method, args) {
  const res = await fetch(`${url}/jsonrpc`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method: "call", params: { service, method, args }, id: 1 }),
  });
  const json = await res.json().catch(() => ({ error: 1 }));
  if (json.error) throw new Error("odoo_error_" + service + "_" + method);
  return json.result;
}

export async function buildCatalogPage(rpcFn, env, offset, limit) {
  const uid = await rpcFn("common", "authenticate", [env.db, env.user, env.key, {}]);
  if (!uid) throw new Error("odoo_login");
  const call = (model, method, args, kw = {}) => rpcFn("object", "execute_kw", [env.db, uid, env.key, model, method, args, kw]);
  const domain = [["sale_ok", "=", true], ["website_published", "=", true]];
  const total = await call("product.template", "search_count", [domain]);
  const rows = await call("product.template", "search_read", [domain], {
    fields: ["id", "name", "default_code", "list_price", "categ_id", "image_128"],
    offset, limit, order: "name asc, id asc",
  });
  const items = rows.map((r) => ({
    id: r.id,
    name: r.name,
    code: r.default_code || "",
    price: typeof r.list_price === "number" ? r.list_price : null,
    category: r.categ_id ? (r.categ_id[1].split(" / ").pop() || "") : "",
    image: r.image_128 ? `${env.url}/web/image/product.template/${r.id}/image_512` : "",
  }));
  return { total, offset, limit, items };
}

export default async function handler(req, res) {
  try {
    const q = req.query || {};
    const offset = Math.max(0, Math.floor(Number(q.offset ?? 0)) || 0);
    const limit = Math.min(200, Math.max(1, Math.floor(Number(q.limit ?? 100)) || 100));
    const url = (process.env.ODOO_URL || "").replace(/\/+$/, "");
    const env = { url, db: process.env.ODOO_DB, user: process.env.ODOO_USERNAME, key: process.env.ODOO_API_KEY };
    if (!url || !env.db || !env.user || !env.key) throw new Error("not_configured");
    const body = await buildCatalogPage((s, m, a) => rpc(url, s, m, a), env, offset, limit);
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    res.status(200).json(body);
  } catch (e) {
    res.status(502).json({ error: "catalog_unavailable", reason: String((e && e.message) || "unknown").slice(0, 40) });
  }
}
