// Public: which build of the Android app customers should be on.
// The app sends nothing and compares `code` with its own build number; if `code` is
// higher it shows a bar linking to `url`. Bump BOTH values here right after a new APK
// is uploaded to the public repo (no3-man/Eco-Pharma-App), so older installs update.
// code 0 = nothing newer published yet, so no customer is prompted.
const LATEST = {
  version: "1.0.0",
  code: 1,
  url: "https://github.com/no3-man/Eco-Pharma-App/releases/latest/download/EcoPharma.apk",
};

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.status(200).json(LATEST);
}
