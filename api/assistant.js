// POST /api/assistant { message, history?: [{role:"user"|"assistant", text}] }
// Trial website assistant for ecopharma.cc. Read-only on Odoo: catalog, prices (optional), availability.
// Never writes to Odoo. No medical advice, no promises; ordering goes to WhatsApp only.
//
// Env: ODOO_URL, ODOO_DB, ODOO_USERNAME, ODOO_API_KEY, GEMINI_API_KEY (required)
// Optional: GEMINI_MODEL (default gemini-3.5-flash-lite), ASSISTANT_SHOW_PRICES=1 (default off:
// prices stay hidden from anonymous website visitors, same rule as the app catalog).

import { redis } from "./_lib/core.js";
import { prepareCatalog, scoreLine, expandQuery, normalize } from "./_lib/match.js";

const WA_NUMBER = "201010400221";
const WA_LINK = `https://wa.me/${WA_NUMBER}`;
const SALES_EMAIL = "ecopharma.sales@gmail.com";
const SALES_PHONE = "+20 1010 400 221";

const DAY = 86400;
const IP_DAILY_CAP = 30; // messages per visitor per day
const GLOBAL_DAILY_CAP = 250; // safety valve for the Gemini free tier
const CATALOG_TTL = 600; // seconds

const dayKey = () => new Date().toISOString().slice(0, 10);

async function rpc(url, service, method, args, fetchFn) {
  const res = await fetchFn(`${url}/jsonrpc`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method: "call", params: { service, method, args }, id: 1 }),
  });
  const json = await res.json().catch(() => ({ error: 1 }));
  if (json.error) throw new Error("odoo_error");
  return json.result;
}

// Read-only catalog from Odoo. Availability is best-effort: if the API user cannot read
// stock, we refetch without it and mark availability unknown.
async function fetchCatalog(env, fetchFn) {
  const uid = await rpc(env.url, "common", "authenticate", [env.db, env.user, env.key, {}], fetchFn);
  if (!uid) throw new Error("odoo_login");
  const call = (model, method, args, kw = {}) => rpc(env.url, "object", "execute_kw", [env.db, uid, env.key, model, method, args, kw], fetchFn);
  const domain = [["sale_ok", "=", true], ["website_published", "=", true]];
  const mapRow = (r, withStock) => ({
    id: r.id,
    name: r.name,
    code: r.default_code || "",
    price: typeof r.list_price === "number" ? r.list_price : null,
    category: r.categ_id ? (r.categ_id[1].split(" / ").pop() || "") : "",
    available: withStock ? (typeof r.qty_available === "number" ? r.qty_available > 0 : null) : null,
  });
  try {
    const rows = await call("product.template", "search_read", [domain], {
      fields: ["id", "name", "default_code", "list_price", "categ_id", "qty_available"], order: "name asc, id asc", limit: 2000,
    });
    return rows.map((r) => mapRow(r, true));
  } catch {
    const rows = await call("product.template", "search_read", [domain], {
      fields: ["id", "name", "default_code", "list_price", "categ_id"], order: "name asc, id asc", limit: 2000,
    });
    return rows.map((r) => mapRow(r, false));
  }
}

export async function getCatalog(env, rd, fetchFn) {
  if (rd) {
    try {
      const cached = await rd(["GET", "assistant:catalog:v1"]);
      if (cached) return JSON.parse(cached);
    } catch { /* cache miss path */ }
  }
  const items = await fetchCatalog(env, fetchFn);
  if (rd) {
    try { await rd(["SET", "assistant:catalog:v1", JSON.stringify(items), "EX", CATALOG_TTL]); } catch { /* no cache */ }
  }
  return items;
}

// Chat filler words that carry no product meaning (match.js was built for clean order lines).
const STOP = new Set(["عندكم","عندكو","عندك","عايز","عاوز","عاوزه","محتاج","محتاجه","فيه","في","من","عن","علي","على","الي","لل","ده","دي","دا","ذلك","ايه","إيه","اي","إي","هل","بكام","كام","سعر","اسعار","أسعار","متوفر","متوفره","موجود","موجوده","ياريت","ممكن","لو","سمحت","فضلك","حضرتك","طلب","اريد","أريد","بدي","عايزه","و","او","أو","يا","بس","كده","دلوقتي","حالا","حالاٌ","النهارده","بكره","بعدين","جاي","هو","هي","بتاع","بتاعت","بتوع","كم","ليه","ازاي","إزاي","فين","امتي","إمتي","لي","لنا","معاكم","معاكو","عندنا","انا","أنا","احنا","إحنا","انت","إنت","انتم","إنتم","حاجه","حاجة","برضه","كمان","بجد","طيب","تمام","ماشي","اه","أه","لا","نعم","شكرا","تسلم","ال","المتاح","المتاحه","المتاحين","وهل","طب","طيبة"]);

export function pickProducts(message, items, top = 10) {
  const prepared = prepareCatalog(items);
  const byId = new Map(items.map((i) => [i.id, i]));
  const cleaned = normalize(message).split(" ").filter((t) => t.length > 1 && !STOP.has(t)).join(" ");
  if (!cleaned) return [];
  const queries = expandQuery(cleaned);
  const scored = new Map(); // id -> score
  for (const p of prepared) {
    let best = 0;
    for (const q of queries) best = Math.max(best, scoreLine(q, p));
    if (best > 0.35) scored.set(p.id, best);
  }
  // Category browse: a token naming a category (e.g. "ميكروبيولوجي", "rapid test") lists its products.
  const catMap = new Map();
  for (const i of items) {
    const c = normalize(i.category || "");
    if (!c) continue;
    if (!catMap.has(c)) catMap.set(c, []);
    catMap.get(c).push(i);
  }
  for (const [cat, catItems] of catMap) {
    const words = cat.split(" ");
    const hit = cleaned.split(" ").some((t) => t.length >= 3 && (cat === t || cat.startsWith(t) || t.startsWith(cat) || words.includes(t)))
      || cleaned.includes(cat);
    if (hit) for (const i of catItems.slice(0, 4)) scored.set(i.id, Math.max(scored.get(i.id) || 0, 0.6));
  }
  const ranked = [...scored.entries()].map(([id, score]) => ({ id, score }));
  ranked.sort((a, b) => b.score - a.score);
  const best = ranked.length ? ranked[0].score : 0;
  return ranked
    .filter((c) => c.score >= Math.max(0.45, best - 0.3))
    .slice(0, top)
    .map((c) => ({ ...byId.get(c.id), score: Math.round(c.score * 100) / 100 }));
}

function systemPrompt(products, showPrices) {
  const pricePolicy = showPrices
    ? "الأسعار المرفقة في القايمة هي سعر القايمة بالجنيه المصري وتُعرض كما هي. لو منتج سعره غير موجود، قُل إن السعر يتأكد واتساب."
    : "الأسعار لا تُذكر على الموقع إطلاقًا، حتى لو أصرّ العميل. لأي سؤال عن سعر، جاوب إن الأسعار بتتأكد من المبيعات واتساب ووجّهه للرابط.";
  const list = products.length
    ? products.map((p) => {
        const price = showPrices && p.price != null ? `${p.price} جنيه` : "غير معلن";
        const avail = p.available === null ? "يتأكد واتساب" : p.available ? "متوفر" : "غير متوفر حاليًا";
        return `- ${p.name} | كود: ${p.code || "-"} | فئة: ${p.category || "-"} | سعر: ${price} | توفر: ${avail}`;
      }).join("\n")
    : "(لا توجد منتجات مطابقة لسؤال العميل في الكتالوج)";
  return `أنت "مساعد إيكو فارما" على موقع شركة إيكو فارما، مورّد أجهزة ومستلزمات المعامل الطبية في مصر. أنت في نسخة تجريبية.

قواعد صارمة لا تُكسر:
- جاوب فقط على: المنتجات من القايمة المرفقة، الأسعار حسب السياسة، التوفر، طريقة الطلب، وبيانات الشركة.
- ممنوع نهائيًا أي نصيحة طبية أو معملية: لا تفسير تحاليل، لا توصية باختبار لحالة، لا جرعات. اعتذر بأدب وقُل إن ده شغل المختصين.
- ممنوع الوعود: لا مواعيد تسليم، لا خصومات، لا حجز منتجات، لا تأكيد طلبات.
- الطلب والشراء يتم فقط عبر واتساب: ${WA_LINK} — أي نية شراء وجّهها لهذا الرابط.
- ${pricePolicy}
- التوفر المرفق استرشادي فقط؛ التأكيد النهائي للكمية عبر واتساب.
- لو المنتج مش في القايمة، قول إنه مش ظاهر في الكتالوج الحالي واقترح السؤال واتساب.
- متخترعش منتجات ولا أسعار ولا أرقام. لو مش متأكد، قول مش متأكد ووجّه لواتساب.
- جاوب بالمصري البسيط (أو بلغة العميل)، مختصر: سطرين أو تلاتة في الغالب، من غير مقدمات.
- بيانات الشركة لو اتسألت: إيميل ${SALES_EMAIL}، تليفون ${SALES_PHONE}، بنخدم المعامل الطبية في مصر.

المنتجات الأقرب لسؤال العميل (من كتالوج أودو لحظة الرسالة):
${list}`;
}

async function geminiReply(system, history, message, env, fetchFn) {
  const key = env.GEMINI_API_KEY;
  if (!key) throw new Error("ai_not_configured");
  const model = env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const contents = [
    ...history.slice(-6).map((h) => ({ role: h.role === "assistant" ? "model" : "user", parts: [{ text: String(h.text).slice(0, 1000) }] })),
    { role: "user", parts: [{ text: message }] },
  ];
  const r = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { temperature: 0.3, maxOutputTokens: 400 } }),
  });
  if (r.status === 429) throw new Error("ai_busy");
  if (!r.ok) throw new Error("ai_error_" + r.status);
  const j = await r.json();
  const text = j?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim();
  if (!text) throw new Error("ai_empty");
  return text;
}

// Core, testable: deps injected. Returns [statusCode, body].
export async function handle(body, { env, rd = null, fetchFn = fetch, ip = "anon" } = {}) {
  const message = String(body?.message || "").trim().slice(0, 1000);
  if (!message) return [400, { error: "bad_message" }];
  const history = Array.isArray(body?.history) ? body.history.slice(-6) : [];

  const url = (env.ODOO_URL || "").replace(/\/+$/, "");
  const odooEnv = { url, db: env.ODOO_DB, user: env.ODOO_USERNAME, key: env.ODOO_API_KEY };
  const showPrices = String(env.ASSISTANT_SHOW_PRICES || "") === "1";

  // Rate limits (skipped silently if storage is not configured).
  let remaining = null;
  if (rd) {
    try {
      const ipKey = `assistant:rl:${ip}:${dayKey()}`;
      const used = Number(await rd(["INCR", ipKey]));
      if (used === 1) await rd(["EXPIRE", ipKey, DAY]);
      if (used > IP_DAILY_CAP) {
        return [429, { error: "limit_reached", reply: `وصلت لحد الرسايل اليومي للنسخة التجريبية. كلمنا واتساب وهنرد عليك: ${WA_LINK}` }];
      }
      remaining = Math.max(0, IP_DAILY_CAP - used);
      const gKey = `assistant:rl:global:${dayKey()}`;
      const gUsed = Number(await rd(["INCR", gKey]));
      if (gUsed === 1) await rd(["EXPIRE", gKey, DAY]);
      if (gUsed > GLOBAL_DAILY_CAP) {
        return [429, { error: "busy", reply: `المساعد التجريبي مشغول النهارده. كلمنا واتساب: ${WA_LINK}` }];
      }
    } catch { /* storage down: allow the trial */ }
  }

  let products = [];
  let catalogDown = false;
  if (odooEnv.url && odooEnv.db && odooEnv.user && odooEnv.key) {
    try {
      const items = await getCatalog(odooEnv, rd, fetchFn);
      products = pickProducts(message, items);
    } catch {
      catalogDown = true;
    }
  } else {
    catalogDown = true;
  }

  let reply;
  try {
    reply = await geminiReply(systemPrompt(products, showPrices) + (catalogDown ? "\n\nملحوظة: الكتالوج غير متاح لحظيًا، اعتذر ووجّه لواتساب." : ""), history, message, env, fetchFn);
  } catch (e) {
    const busy = String(e.message).includes("busy") || String(e.message).includes("429");
    return [200, { reply: `المساعد مش قادر يرد دلوقتي${busy ? " لضغط الاستخدام" : ""}. جرب تاني بعد شوية أو كلمنا واتساب: ${WA_LINK}`, products: [], busy: true }];
  }

  return [200, {
    reply,
    products: products.slice(0, 5).map((p) => ({
      id: p.id, name: p.name, code: p.code,
      price: showPrices ? p.price : null,
      available: p.available,
    })),
    whatsapp: WA_LINK,
    remainingToday: remaining,
  }];
}

// Origins allowed to call the widget endpoint cross-origin (the site + our own preview host).
const ALLOWED_ORIGINS = new Set([
  "https://ecopharma.cc",
  "https://www.ecopharma.cc",
  "https://eco-api-nu.vercel.app",
]);

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const origin = String(req.headers.origin || "");
  if (ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Access-Control-Max-Age", "86400");
    return res.status(204).end();
  }
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  try {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw || "{}");
    const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "anon";
    let rd = null;
    try { rd = (cmd) => redis(cmd); } catch { rd = null; }
    const [code, out] = await handle(body, { env: process.env, rd, ip });
    res.status(code).json(out);
  } catch {
    res.status(500).json({ error: "server_error" });
  }
}
