// POST /api/auth  { action: "register"|"login"|"me", ... }
import { redis, normPhone, validPhone, validPin, hashPin, checkPin, signToken, readToken, bearer, readBody, publicUser } from "./_lib/core.js";

const clean = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);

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
  if (!validPin(body.pin)) return [400, { error: "bad_pin" }];
  if (action === "register") {
    const lab = clean(body.lab, 80), name = clean(body.name, 60);
    if (lab.length < 2 || name.length < 2) return [400, { error: "bad_fields" }];
    const exists = await rd(["EXISTS", `user:${phone}`]);
    if (exists) return [409, { error: "phone_exists" }];
    const { salt, hash } = hashPin(body.pin);
    const u = { phone, lab, name, salt, hash, status: "pending", created: new Date().toISOString() };
    await rd(["SET", `user:${phone}`, JSON.stringify(u)]);
    await rd(["SADD", "users", phone]);
    return [200, { user: publicUser(u) }];
  }
  if (action === "login") {
    const lockKey = `fail:${phone}`;
    const fails = Number(await rd(["GET", lockKey])) || 0;
    if (fails >= 5) return [429, { error: "locked" }];
    const raw = await rd(["GET", `user:${phone}`]);
    const u = raw ? JSON.parse(raw) : null;
    if (!u || !checkPin(body.pin, u.salt, u.hash)) {
      await rd(["INCR", lockKey]);
      await rd(["EXPIRE", lockKey, 900]);
      return [401, { error: "bad_credentials" }];
    }
    await rd(["DEL", lockKey]);
    return [200, { user: publicUser(u), token: signToken(phone) }];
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
