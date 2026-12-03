// CORS for the website widget: only ecopharma.cc and our preview host may call from a browser.
const ALLOWED = new Set(["https://ecopharma.cc", "https://www.ecopharma.cc", "https://eco-api-nu.vercel.app"]);
// Returns true if the request was a preflight and has been answered.
export function cors(req, res) {
  const origin = String((req.headers && req.headers.origin) || "");
  if (ALLOWED.has(origin)) { res.setHeader("Access-Control-Allow-Origin", origin); res.setHeader("Vary", "Origin"); }
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Access-Control-Max-Age", "86400");
    res.status(204).end();
    return true;
  }
  return false;
}
