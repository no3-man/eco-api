// GET /api/promos -> { promos: [...], orderNote: "" } (public, no prices, edited from the admin area)
import { redis } from "./_lib/core.js";

export async function loadPromos(rd = redis, now = Date.now()) {
  const raw = await rd(["GET", "promos"]);
  const data = raw ? JSON.parse(raw) : { promos: [], orderNote: "" };
  const promos = (data.promos || []).filter((p) => {
    if (!p.active) return false;
    if (p.start && Date.parse(p.start) > now) return false;
    if (p.end && Date.parse(p.end) + 864e5 <= now) return false;
    return true;
  });
  return { promos, orderNote: data.orderNote || "" };
}

export default async function handler(req, res) {
  try {
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
    res.status(200).json(await loadPromos());
  } catch (e) {
    res.status(200).json({ promos: [], orderNote: "" });
  }
}
