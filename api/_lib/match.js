import { ALIAS_GROUPS } from "./aliases.js";

// Fuzzy matching of free-text order lines to catalog products (Arabic and English). No AI.

export function normalize(s) {
  return String(s ?? "")
    .toLowerCase()
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x6f0))
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[\[\]()\/\\,.;:_*+\-–—"'`~!?|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Very generic words carry little weight (a tube cap is not a tube).
const GENERIC = new Set(["tube", "tubes", "انبوبه", "انبوب", "انابيب", "علبه", "كيس", "اكياس", "جهاز", "عدد", "قطعه"]);

const tokens = (s) => normalize(s).split(" ").filter((t) => t.length > 0);

function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}
const tokSim = (a, b) => {
  if (a === b) return 1;
  if (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a))) return 0.9;
  return Math.max(0, 1 - lev(a, b) / Math.max(a.length, b.length));
};

function trigrams(s) {
  const t = ` ${s.replace(/ /g, "  ")} `;
  const out = new Map();
  for (let i = 0; i < t.length - 2; i++) out.set(t.slice(i, i + 3), (out.get(t.slice(i, i + 3)) || 0) + 1);
  return out;
}
function dice(a, b) {
  const A = trigrams(a), B = trigrams(b);
  let inter = 0, sa = 0, sb = 0;
  for (const v of A.values()) sa += v;
  for (const v of B.values()) sb += v;
  for (const [k, v] of A) if (B.has(k)) inter += Math.min(v, B.get(k));
  return sa + sb ? (2 * inter) / (sa + sb) : 0;
}

// Prepare catalog once: [{id, name, code, norm, toks}]
export function prepareCatalog(items) {
  return items.map((i) => ({ id: i.id, name: i.name, code: String(i.code || ""), category: i.category || "", norm: normalize(i.name + " " + (i.code || "")), toks: tokens(i.name) }));
}

export function scoreLine(query, p) {
  const q = normalize(query);
  if (!q) return 0;
  const qt = q.split(" ").filter(Boolean);
  if (p.code && qt.includes(normalize(p.code))) return 1;
  // each query token finds its best matching product token
  let sum = 0, weight = 0, matchedW = 0, leadHit = false;
  for (const t of qt) {
    const w = /^\d+$/.test(t) ? 0.5 : GENERIC.has(t) ? 0.3 : Math.min(1.5, 0.6 + t.length / 6);
    let best = 0, atLead = false;
    for (let i = 0; i < p.toks.length; i++) {
      const s = tokSim(t, p.toks[i]);
      if (s > best) { best = s; atLead = i === 0; }
    }
    if (best < 0.6) { best = 0; atLead = false; }
    if (best > 0) matchedW += w;
    if (atLead) leadHit = true;
    sum += best * w;
    weight += w;
  }
  const tokScore = weight ? sum / weight : 0;
  // penalise products with many unmatched tokens a little so the closest name wins
  const lenPenalty = Math.min(0.1, Math.max(0, p.toks.length - qt.length) * 0.015);
  // A query word matching the start of the product name is a stronger signal than one buried later.
  const v = Math.max(0, 0.7 * tokScore + 0.3 * dice(q, p.norm) - lenPenalty + (leadHit ? 0.04 : 0));
  // If the words that matter in the query are mostly missing from the product, it is not a match.
  return weight && matchedW / weight < 0.55 ? Math.min(v, 0.35) : v;
}

// Alias expansion: if the query contains a known term, also try the equivalent terms of its group.
const ALIASES = ALIAS_GROUPS.map((g) => g.map((t) => normalize(t)).filter(Boolean));
export function expandQuery(query) {
  const q = normalize(query);
  const out = [q];
  if (!q) return out;
  const padded = ` ${q} `;
  for (const group of ALIASES) {
    for (const term of group) {
      if (term.length < 2 || !padded.includes(` ${term} `)) continue;
      for (const other of group) {
        if (other === term) continue;
        const v = padded.replace(` ${term} `, ` ${other} `).trim();
        if (v && !out.includes(v)) out.push(v);
      }
      break;
    }
    if (out.length >= 14) break;
  }
  return out.slice(0, 14);
}

// Returns top candidates for one or more query variants (the best score per product wins).
export function matchLine(queries, catalog, top = 3) {
  const qs = (Array.isArray(queries) ? queries : [queries]).filter((q) => normalize(q)).flatMap((q) => expandQuery(q));
  const scored = [];
  for (const p of catalog) {
    let best = 0;
    for (const q of qs) best = Math.max(best, scoreLine(q, p));
    if (best > 0.2) scored.push({ id: p.id, name: p.name, code: p.code, score: Math.round(best * 100) / 100 });
  }
  scored.sort((a, b) => b.score - a.score);
  // Drop weak tail: keep candidates that are reasonably close to the best one and not just noise.
  const best = scored.length ? scored[0].score : 0;
  return scored.filter((c) => c.score >= Math.max(0.4, best - 0.25)).slice(0, top);
}

export const CONFIDENT = 0.62;

// Pull a quantity out of a typed line: "5 x gloves", "gloves 5", "٥ علبة جوانتي".
export function parseTypedLine(line) {
  let text = String(line ?? "").trim();
  let qty = 1;
  const norm = text.replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660));
  let m = /^\s*(\d{1,4})\s*[x×*]?\s+(.+)$/i.exec(norm) || /^(.+?)\s*[x×*]\s*(\d{1,4})\s*$/i.exec(norm);
  if (m) {
    if (/^\d/.test(m[1])) { qty = Number(m[1]); text = m[2]; } else { text = m[1]; qty = Number(m[2]); }
  }
  return { text: text.trim(), qty: Math.max(1, Math.min(9999, qty)) };
}
