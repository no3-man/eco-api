// Shared helpers: Upstash Redis (REST), PIN hashing, signed session tokens, admin check.
import crypto from "node:crypto";

export function redisConf(env = process.env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

// Run one Redis command, e.g. redis(["GET","key"]). Returns the result value.
export async function redis(cmd, conf = redisConf(), fetchFn = fetch) {
  if (!conf) throw new Error("storage_not_configured");
  const r = await fetchFn(conf.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${conf.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
  });
  const j = await r.json().catch(() => ({}));
  if (j.error) throw new Error("storage_error");
  return j.result;
}

export const latinDigits = (v) => String(v ?? "").replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x6f0));

export const normPhone = (p) => {
  let d = latinDigits(p).replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = "20" + d.slice(1);
  return d;
};
export const validPhone = (d) => /^\d{10,15}$/.test(d);
export const validPin = (p) => /^\d{6}$/.test(latinDigits(p).trim());

export function hashPin(pin, salt = crypto.randomBytes(16).toString("hex")) {
  const h = crypto.scryptSync(latinDigits(pin).trim(), salt, 32).toString("hex");
  return { salt, hash: h };
}
export function checkPin(pin, salt, hash) {
  const h = crypto.scryptSync(latinDigits(pin).trim(), salt, 32);
  const b = Buffer.from(hash, "hex");
  return b.length === h.length && crypto.timingSafeEqual(h, b);
}

function secretFor(label, env = process.env) {
  const base = env.ADMIN_SECRET || "";
  if (!base) throw new Error("not_configured");
  return crypto.createHmac("sha256", base).update(label).digest();
}

export function signToken(phone, days = 30, env = process.env) {
  const body = Buffer.from(JSON.stringify({ p: phone, e: Date.now() + days * 864e5 })).toString("base64url");
  const sig = crypto.createHmac("sha256", secretFor("session", env)).update(body).digest("base64url");
  return `${body}.${sig}`;
}
export function readToken(tok, env = process.env) {
  try {
    const [body, sig] = String(tok || "").split(".");
    if (!body || !sig) return null;
    const exp = crypto.createHmac("sha256", secretFor("session", env)).update(body).digest("base64url");
    const a = Buffer.from(sig), b = Buffer.from(exp);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const d = JSON.parse(Buffer.from(body, "base64url").toString());
    if (!d.p || d.e < Date.now()) return null;
    return d.p;
  } catch { return null; }
}

export function bearer(req) {
  const h = (req.headers && (req.headers.authorization || req.headers.Authorization)) || "";
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? m[1].trim() : "";
}

export function isAdmin(req, env = process.env) {
  const got = String((req.headers && (req.headers["x-admin-secret"] || req.headers["X-Admin-Secret"])) || "");
  const want = env.ADMIN_SECRET || "";
  if (!want || !got) return false;
  const a = crypto.createHash("sha256").update(got).digest();
  const b = crypto.createHash("sha256").update(want).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch { return {}; } }
  return {};
}

// Returns the approved user record for a request's bearer token, or null.
export async function authedUser(req, rd = redis) {
  const phone = readToken(bearer(req));
  if (!phone) return null;
  const raw = await rd(["GET", `user:${phone}`]);
  if (!raw) return null;
  const u = JSON.parse(raw);
  return u.status === "approved" ? u : null;
}

export const publicUser = (u) => ({ phone: u.phone, lab: u.lab, name: u.name, status: u.status });
