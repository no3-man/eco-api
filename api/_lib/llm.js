// Provider-switchable AI calls. LLM_PROVIDER (default "gemini"), GEMINI_MODEL (default below).
// Only two jobs: read an order-sheet photo into lines, and suggest alternative spellings for unmatched lines.

const DEFAULT_MODEL = "gemini-3.5-flash-lite";

function parseJson(text) {
  const t = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  return JSON.parse(t);
}

async function geminiGenerate(parts, env, fetchFn) {
  const key = env.GEMINI_API_KEY;
  if (!key) throw new Error("ai_not_configured");
  const model = env.GEMINI_MODEL || DEFAULT_MODEL;
  const r = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { responseMimeType: "application/json", temperature: 0 } }),
  });
  if (r.status === 429) throw new Error("ai_busy");
  if (!r.ok) throw new Error("ai_error_" + r.status);
  const j = await r.json();
  const text = j?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  return parseJson(text);
}

function provider(env) {
  const p = (env.LLM_PROVIDER || "gemini").toLowerCase();
  if (p === "gemini") return geminiGenerate;
  throw new Error("ai_provider_unknown");
}

const SHEET_PROMPT = `You read a photo of a customer's order sheet for a medical laboratory supplier in Egypt.
The sheet may be handwritten or printed, in Arabic, English or mixed.
Return JSON only: {"lines":[{"text":"item name exactly as written","qty":number,"unit":"unit if written, else empty"}]}.
Rules: read EVERY line of the sheet from top to bottom, including short or messy lines, one entry per ordered item. Do not stop early and do not merge lines. Do not translate. Do not guess missing words. If a quantity is not written, use 1.
Ignore headers, names, phone numbers, prices, dates and totals. Maximum 40 lines.`;

export async function readSheet(base64, mime, env = process.env, fetchFn = fetch) {
  const out = await provider(env)([{ text: SHEET_PROMPT }, { inlineData: { mimeType: mime || "image/jpeg", data: base64 } }], env, fetchFn);
  const lines = Array.isArray(out?.lines) ? out.lines : [];
  return lines.slice(0, 40).map((l) => ({
    text: String(l.text ?? "").slice(0, 120).trim(),
    qty: Math.max(1, Math.min(9999, Math.round(Number(l.qty)) || 1)),
    unit: String(l.unit ?? "").slice(0, 20),
  })).filter((l) => l.text);
}

const ALT_PROMPT = `These are item names from a customer's order for medical laboratory supplies (Egypt). They did not match the catalog.
For each, give up to 4 alternative spellings or translations that a catalog might use (Arabic and English, common brand or generic names, singular/plural).
Return JSON only: {"alts":[["variant1","variant2"],...]} with exactly one array per input, in the same order.
Input:
`;

export async function suggestAlternatives(texts, env = process.env, fetchFn = fetch) {
  if (!texts.length) return [];
  const out = await provider(env)([{ text: ALT_PROMPT + JSON.stringify(texts) }], env, fetchFn);
  const alts = Array.isArray(out?.alts) ? out.alts : [];
  return texts.map((_, i) => (Array.isArray(alts[i]) ? alts[i].map((s) => String(s).slice(0, 100)).slice(0, 4) : []));
}
