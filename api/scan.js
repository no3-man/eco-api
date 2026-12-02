// POST /api/scan (approved customers only)
//  { action: "sheet", image: "<base64 jpeg>" }  -> reads the photo, matches lines
//  { action: "lines", lines: ["5 x gloves", ...] } -> typed list, matches lines (no image AI)
// Returns { lines: [{ text, qty, unit, candidates: [{id,name,code,score}], confident }], remaining }
// Matching is local fuzzy search first; AI is used only to read the photo and to rephrase unmatched lines.
import { redis, authedUser, readBody } from "./_lib/core.js";
import { prepareCatalog, matchLine, parseTypedLine, CONFIDENT } from "./_lib/match.js";
import { readSheet, suggestAlternatives } from "./_lib/llm.js";
import { buildCatalogPage } from "./catalog.js";

let cache = { at: 0, catalog: null };

async function rpc(url, service, method, args) {
  const res = await fetch(`${url}/jsonrpc`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", method: "call", params: { service, method, args }, id: 1 }) });
  const json = await res.json().catch(() => ({ error: 1 }));
  if (json.error) throw new Error("odoo_error");
  return json.result;
}

async function loadCatalog() {
  if (cache.catalog && Date.now() - cache.at < 10 * 60 * 1000) return cache.catalog;
  const url = (process.env.ODOO_URL || "").replace(/\/+$/, "");
  const env = { url, db: process.env.ODOO_DB, user: process.env.ODOO_USERNAME, key: process.env.ODOO_API_KEY };
  if (!url || !env.db || !env.user || !env.key) throw new Error("not_configured");
  const items = [];
  let offset = 0, total = 1;
  while (offset < total) {
    const page = await buildCatalogPage((s, m, a) => rpc(url, s, m, a), env, offset, 200);
    total = page.total;
    if (!page.items.length) break;
    items.push(...page.items);
    offset += page.items.length;
  }
  const visible = items.filter((i) => i.category !== "Expenses");
  cache = { at: Date.now(), catalog: prepareCatalog(visible) };
  return cache.catalog;
}

export async function matchLines(lines, catalog, alternatives) {
  const out = lines.map((l) => ({ ...l, candidates: matchLine(l.text, catalog) }));
  const weak = out.map((l, i) => i).filter((i) => (out[i].candidates[0]?.score ?? 0) < CONFIDENT);
  if (weak.length && alternatives) {
    let alts = [];
    try { alts = await alternatives(weak.map((i) => out[i].text)); } catch { alts = []; }
    weak.forEach((i, k) => {
      const variants = [out[i].text, ...(alts[k] || [])];
      out[i].candidates = matchLine(variants, catalog);
    });
  }
  return out.map((l) => ({ ...l, confident: (l.candidates[0]?.score ?? 0) >= CONFIDENT }));
}

export async function handle(body, user, deps = {}) {
  const rd = deps.redis || redis;
  const limit = Number(process.env.SCAN_DAILY_LIMIT) || 10;
  const day = new Date().toISOString().slice(0, 10);
  const key = `scan:${user.phone}:${day}`;
  const used = await rd(["INCR", key]);
  if (used === 1) await rd(["EXPIRE", key, 172800]);
  if (used > limit) return [429, { error: "daily_limit", limit }];
  const catalog = deps.catalog || (await loadCatalog());
  const alt = deps.alternatives || ((t) => suggestAlternatives(t));
  let lines;
  if (body.action === "sheet") {
    const img = String(body.image || "");
    if (!img || img.length > 2_500_000) return [400, { error: "bad_image" }];
    try {
      lines = await (deps.readSheet || readSheet)(img, "image/jpeg");
    } catch (e) {
      const code = String((e && e.message) || "");
      return [code === "ai_busy" ? 503 : 502, { error: code === "ai_busy" ? "ai_busy" : code === "ai_not_configured" ? "ai_not_configured" : "ai_failed" }];
    }
  } else if (body.action === "lines") {
    const raw = Array.isArray(body.lines) ? body.lines.slice(0, 40) : [];
    lines = raw.map((t) => parseTypedLine(t)).filter((l) => l.text).map((l) => ({ ...l, unit: "" }));
  } else return [400, { error: "bad_action" }];
  const matched = await matchLines(lines, catalog, body.action === "lines" ? alt : alt);
  return [200, { lines: matched, remaining: Math.max(0, limit - used) }];
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") return res.status(200).json({ ai: !!process.env.GEMINI_API_KEY, provider: (process.env.LLM_PROVIDER || "gemini").toLowerCase() });
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  try {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "not_approved" });
    const [code, out] = await handle(await readBody(req), user);
    res.status(code).json(out);
  } catch (e) {
    res.status(500).json({ error: "server_error" });
  }
}
