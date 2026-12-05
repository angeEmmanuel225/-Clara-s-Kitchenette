// Protège l'espace « Publicités » (séparé de l'espace pro de Clara).
// Mot de passe : variable d'environnement ADS_PASSCODE sur Render (jamais dans le code).
// Envoyé par le site dans l'en-tête "x-ads-passcode".
// Anti-devinette : après 5 mauvais mots de passe, l'adresse IP est bloquée 15 minutes.
const crypto = require("crypto");

const fails = new Map();
const LIMIT = 5, BLOCK_MS = 15 * 60 * 1000;

function ipOf(req) { return String(req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim(); }
function same(a, b) {
  const x = crypto.createHash("sha256").update(String(a)).digest();
  const y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

module.exports = function requireAdsAdmin(req, res, next) {
  const expected = process.env.ADS_PASSCODE;
  if (!expected) return res.status(503).json({ error: "Espace publicités désactivé : ajoute ADS_PASSCODE sur Render." });
  const ip = ipOf(req), now = Date.now(), f = fails.get(ip);
  if (f && f.count >= LIMIT && now - f.at < BLOCK_MS) {
    return res.status(429).json({ error: "Trop d'essais. Réessaie dans 15 minutes." });
  }
  const provided = req.headers["x-ads-passcode"];
  if (provided && same(provided, expected)) { fails.delete(ip); return next(); }
  const n = f && now - f.at < BLOCK_MS ? f.count + 1 : 1;
  fails.set(ip, { count: n, at: now });
  if (fails.size > 5000) fails.clear();
  return res.status(401).json({ error: "Mot de passe incorrect." });
};
