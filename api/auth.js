// POST /api/auth  { action: "register"|"login"|"me", ... }
import { redis, normPhone, validPhone, signToken, readToken, bearer, readBody, publicUser, latinDigits } from "./_lib/core.js";

const clean = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);

// ---------------------------------------------------------------------------
// Odoo end-user authentication (added).
// A customer now logs in with their Odoo portal account: login = phone number,
// password = the same phone number. No API key is used here - this is the same
// call the Odoo web login form makes, so the customer's own rights apply.
// ---------------------------------------------------------------------------
function odooBase(env = process.env) {
  const url = (env.ODOO_URL || "").replace(/\/+$/, "");
  const db = env.ODOO_DB || "";
  if (!url || !db) throw new Error("not_configured");
  return { url, db };
}

// Odoo logins are stored as the local Egyptian number ("01159843311").
// Accept the same number typed as 01159843311, +201159843311, 0020..., 2011... or 1159843311.
function loginForms(phone) {
  const raw = latinDigits(phone).replace(/\D/g, "");
  if (!raw) return [];
  const local = raw.startsWith("20") ? "0" + raw.slice(2) : raw.startsWith("0") ? raw : "0" + raw;
  const intl = local.startsWith("0") ? "20" + local.slice(1) : local;
  return intl === local ? [local] : [local, intl];
}

// Returns { uid, partnerId, name } or null. Odoo answers the same AccessDenied
// error for a wrong password and for an unknown login, so null means "no match".
async function odooAuthenticate(login, password, fetchFn = fetch, env = process.env) {
  const { url, db } = odooBase(env);
  const res = await fetchFn(`${url}/web/session/authenticate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method: "call", params: { db, login, password } }),
  });
  const json = await res.json().catch(() => ({}));
  const r = json && json.result;
  if (!r || !r.uid) return null;
  return { uid: r.uid, partnerId: r.partner_id || null, name: r.name || r.partner_display_name || "" };
}

export async function handle(body, req, rd = redis) {
  const action = body.action;
  if (action === "me") {
    const phone = readToken(bearer(req));
    if (!phone) return [401, { error: "not_signed_in" }];
    const raw = await rd(["GET", `user:${phone}`]);
    if (!raw) return [401, { error: "not_signed_in" }];
    return [200, { user: publicUser(JSON.parse(raw)) }];
  }
  const phone = normPhone(body.phone);
  if (!validPhone(phone)) return [400, { error: "bad_phone" }];
  if (action === "register") {
    // A registration is only a REQUEST. Nothing is created in Odoo from here and no
    // password is stored: the admin creates the portal user in Odoo, and the customer
    // then logs in against Odoo. Any pin/password the app sends is ignored.
    const lab = clean(body.lab, 80), name = clean(body.name, 60);
    if (lab.length < 2 || name.length < 2) return [400, { error: "bad_fields" }];
    const exists = await rd(["EXISTS", `user:${phone}`]);
    if (exists) return [409, { error: "phone_exists" }];
    const u = { phone, lab, name, status: "pending", created: new Date().toISOString() };
    await rd(["SET", `user:${phone}`, JSON.stringify(u)]);
    await rd(["SADD", "users", phone]);
    return [200, { user: publicUser(u) }];
  }
  if (action === "login") {
    // Was: a six-digit PIN checked against a hash in Redis.
    // Now: whatever the customer typed, verified by Odoo itself.
    // No six-digit rule any more: any password the customer set in Odoo, letters included.
    const password = String(body.password ?? body.pin ?? "").trim();
    if (!password || password.length > 128) return [400, { error: "bad_pin" }];
    const lockKey = `fail:${phone}`;
    const fails = Number(await rd(["GET", lockKey])) || 0;
    if (fails >= 5) return [429, { error: "locked" }];
    let who = null;
    try {
      for (const login of loginForms(body.phone)) {
        who = await odooAuthenticate(login, password);
        if (who) break;
      }
    } catch {
      return [503, { error: "server_error" }];
    }
    if (!who) {
      await rd(["INCR", lockKey]);
      await rd(["EXPIRE", lockKey, 900]);
      return [401, { error: "bad_credentials" }];
    }
    await rd(["DEL", lockKey]);
    // Keep the Redis record the rest of the API reads (order/scan/tray/admin expect
    // an approved user with a partnerId). The password itself no longer lives here.
    const key = `user:${phone}`;
    const raw = await rd(["GET", key]);
    const prev = raw ? JSON.parse(raw) : null;
    const u = { ...(prev || {}), phone, lab: who.name, name: who.name, status: "approved", partnerId: who.partnerId, odooUid: who.uid, updated: new Date().toISOString() };
    if (!u.created) u.created = u.updated;
    delete u.salt;
    delete u.hash;
    await rd(["SET", key, JSON.stringify(u)]);
    await rd(["SADD", "users", phone]);
    return [200, { user: { ...publicUser(u), partnerId: u.partnerId }, token: signToken(phone) }];
  }
  return [400, { error: "bad_action" }];
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  try {
    const [code, out] = await handle(await readBody(req), req);
    res.status(code).json(out);
  } catch (e) {
    res.status(500).json({ error: "server_error" });
  }
}
