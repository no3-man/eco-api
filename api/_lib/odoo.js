// Odoo access for the app. Only these operations exist: read-only checks and searches,
// create a partner, create a DRAFT quotation (and set discount on its own lines).
// It never confirms, cancels or deletes anything.

export function odooEnv(env = process.env) {
  const url = (env.ODOO_URL || "").replace(/\/+$/, "");
  if (!url || !env.ODOO_DB || !env.ODOO_USERNAME || !env.ODOO_API_KEY) throw new Error("not_configured");
  return { url, db: env.ODOO_DB, user: env.ODOO_USERNAME, key: env.ODOO_API_KEY };
}

export async function jsonRpc(url, service, method, args, fetchFn = fetch) {
  const res = await fetchFn(`${url}/jsonrpc`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", method: "call", params: { service, method, args }, id: 1 }) });
  const json = await res.json().catch(() => ({ error: { message: "bad_json" } }));
  if (json.error) throw new Error("odoo_error:" + String(json.error?.data?.message || json.error?.message || "").slice(0, 200));
  return json.result;
}

export const digits = (v) => String(v ?? "").replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/\D/g, "");
export const last10 = (v) => digits(v).slice(-10);

// Odoo client bound to an rpc function: rpc(service, method, args)
export function client(rpc, env) {
  let uid = null;
  const call = async (model, method, args, kw = {}) => {
    if (!uid) {
      uid = await rpc("common", "authenticate", [env.db, env.user, env.key, {}]);
      if (!uid) throw new Error("odoo_login");
    }
    return rpc("object", "execute_kw", [env.db, uid, env.key, model, method, args, kw]);
  };
  const getUid = async () => { await call("res.users", "check_access_rights", ["read", false]); return uid; };

  return {
    getUid,
    // Read-only: can this user create/read what we need? Returns { model: { create, read } }
    async checkRights() {
      const out = {};
      for (const [model, ops] of [["res.partner", ["read", "create"]], ["sale.order", ["read", "create"]], ["sale.order.line", ["read", "create", "write"]], ["account.move", ["read"]], ["stock.picking", ["read"]]]) {
        out[model] = {};
        for (const op of ops) {
          try { out[model][op] = !!(await call(model, "check_access_rights", [op, false])); } catch { out[model][op] = "error"; }
        }
      }
      return out;
    },
    async findPartners(phone, name) {
      const l10 = last10(phone), tail = l10.slice(-4);
      const nm = String(name || "").trim();
      const domain = ["|", "|", ["phone", "ilike", tail], ["mobile", "ilike", tail], ["name", "ilike", nm.slice(0, 20) || "\u0000"]];
      const rows = await call("res.partner", "search_read", [domain], { fields: ["id", "name", "phone", "mobile", "is_company", "parent_id"], limit: 30 });
      return rows.map((r) => ({
        id: r.id, name: r.name, phone: r.phone || r.mobile || "",
        phoneMatch: [r.phone, r.mobile].some((p) => p && last10(p) === l10),
        nameMatch: nm.length >= 3 && String(r.name || "").toLowerCase().includes(nm.toLowerCase()),
        isContact: !!r.parent_id,
      })).filter((r) => r.phoneMatch || r.nameMatch).sort((a, b) => (b.phoneMatch - a.phoneMatch) || (a.isContact - b.isContact));
    },
    async createPartner({ lab, contact, phone }) {
      const ref = `APP-${digits(phone)}`;
      const id = await call("res.partner", "create", [{ name: lab, is_company: true, phone: `+${digits(phone)}`, ref, comment: "Created from the Eco Pharma app" }]);
      let contactId = null;
      if (contact && contact.trim()) contactId = await call("res.partner", "create", [{ name: contact, parent_id: id, type: "contact", phone: `+${digits(phone)}` }]);
      return { id, contactId, ref };
    },
    // Creates one DRAFT quotation. items: [{ templateId, qty }]. Applies 3% line discount when untaxed total before discount >= threshold.
    async createDraft({ partnerId, ref, note, items, discountPct = 3, threshold = 1000 }) {
      const uid = await getUid();
      const existing = await call("sale.order", "search_read", [[["client_order_ref", "=", ref], ["partner_id", "=", partnerId]]], { fields: ["id", "name", "state"], limit: 1 });
      if (existing.length) return { id: existing[0].id, name: existing[0].name, state: existing[0].state, duplicate: true };
      const tmpls = await call("product.template", "read", [items.map((i) => i.templateId)], { fields: ["id", "product_variant_id", "name"] });
      const variant = new Map(tmpls.map((t) => [t.id, t.product_variant_id && t.product_variant_id[0]]));
      for (const i of items) if (!variant.get(i.templateId)) throw new Error("no_variant");
      const lines = items.map((i) => [0, 0, { product_id: variant.get(i.templateId), product_uom_qty: i.qty }]);
      const id = await call("sale.order", "create", [{ partner_id: partnerId, user_id: uid, client_order_ref: ref, note: note || "", order_line: lines }]);
      let [o] = await call("sale.order", "read", [[id]], { fields: ["name", "state", "amount_untaxed", "amount_total", "order_line", "user_id"] });
      const before = o.amount_untaxed;
      let discounted = false;
      if (o.state === "draft" && before >= threshold) {
        await call("sale.order.line", "write", [o.order_line, { discount: discountPct }]);
        discounted = true;
        [o] = await call("sale.order", "read", [[id]], { fields: ["name", "state", "amount_untaxed", "amount_total", "order_line", "user_id"] });
      }
      return { id, name: o.name, state: o.state, before, after: o.amount_untaxed, total: o.amount_total, discounted, salesperson: o.user_id && o.user_id[1] };
    },
    // Read-only: pick products with a price, for tests
    async sampleProducts() {
      return call("product.template", "search_read", [[["sale_ok", "=", true], ["website_published", "=", true], ["list_price", ">", 0]]], { fields: ["id", "name", "list_price"], limit: 20, order: "list_price asc" });
    },
  };
}

export const THRESHOLD = 1000;
