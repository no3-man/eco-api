// POST /api/widget-auth  same body as /api/auth ({action: register|login|me, ...}); CORS-enabled copy for the website widget.
import { handle } from "./auth.js";
import { readBody } from "./_lib/core.js";
import { cors } from "./_lib/cors.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (cors(req, res)) return;
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  try {
    const [code, out] = await handle(await readBody(req), req);
    res.status(code).json(out);
  } catch { res.status(500).json({ error: "server_error" }); }
}
