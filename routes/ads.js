const router = require("express").Router();
const Ad = require("../models/Ad");
const AdConfig = require("../models/AdConfig");
const Stat = require("../models/Stat");
const requireAdmin = require("../middleware/requireAdsAdmin"); // mot de passe ADS_PASSCODE (espace pubs caché)

const ID = /^[a-f0-9]{24}$/;
const FIELDS = ["advertiser", "text", "image", "link", "cta", "zones", "start", "end", "active"];

function running(a, now = new Date()) {
  return a.active && (!a.start || new Date(a.start) <= now) && (!a.end || new Date(a.end) >= now);
}
function body(req) {
  const d = {};
  FIELDS.forEach((k) => { if (req.body && req.body[k] !== undefined) d[k] = req.body[k]; });
  if (d.zones !== undefined) d.zones = (Array.isArray(d.zones) ? d.zones : []).filter((z) => Ad.ZONES.includes(z));
  ["start", "end"].forEach((k) => { if (d[k] !== undefined) d[k] = d[k] ? new Date(d[k]) : null; });
  if (d.end && !isNaN(d.end)) d.end.setHours(23, 59, 59, 999); // valable jusqu'au soir du dernier jour
  if (d.active !== undefined) d.active = !!d.active;
  ["advertiser", "text", "link", "cta", "image"].forEach((k) => { if (d[k] !== undefined) d[k] = String(d[k]); });
  return d;
}
async function config() {
  let c = await AdConfig.findOne();
  if (!c) c = await AdConfig.create({});
  return c;
}

// Petit frein anti-abus (sans module en plus) : nombre d'appels par adresse IP sur 10 minutes
const hits = new Map();
function throttle(max) {
  return (req, res, next) => {
    const key = max + ":" + (req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim();
    const now = Date.now(), list = (hits.get(key) || []).filter((t) => now - t < 10 * 60 * 1000);
    list.push(now); hits.set(key, list);
    if (hits.size > 5000) hits.clear();
    if (list.length > max) return res.status(429).json({ ok: false });
    next();
  };
}

// GET /api/ads — pour les visiteurs : pubs en cours + emplacements + AdSense (sans liens ni statistiques)
router.get("/", async (req, res) => {
  try {
    const [ads, c] = await Promise.all([Ad.find(), config()]);
    res.set("Cache-Control", "public, max-age=120");
    res.json({
      ads: ads.filter((a) => running(a)).map((a) => ({ id: a._id, advertiser: a.advertiser, text: a.text, image: a.image, cta: a.cta, zones: a.zones })),
      zones: c.zones,
      level: c.level || "discret",
      adsense: c.adsense && c.adsense.enabled && c.adsense.client ? { client: c.adsense.client, slots: c.adsense.slots } : null,
    });
  } catch (e) { res.status(500).json({ error: "Erreur." }); }
});

// POST /api/ads/views — compte les affichages (pub vue au moins 1 seconde à l'écran)
router.post("/views", throttle(60), async (req, res) => {
  const ids = Array.from(new Set((Array.isArray(req.body && req.body.ids) ? req.body.ids : []).map(String).filter((i) => ID.test(i)))).slice(0, 10);
  for (const id of ids) await Ad.findByIdAndUpdate(id, { $inc: { views: 1 } }).catch(() => {});
  res.status(204).end();
});

// GET /api/ads/:id/go — compte le clic puis envoie vers le site de l'annonceur
router.get("/:id/go", throttle(40), async (req, res) => {
  try {
    if (!ID.test(req.params.id)) return res.redirect(302, "/");
    const a = await Ad.findById(req.params.id);
    if (!a || !/^https?:\/\//.test(a.link)) return res.redirect(302, "/");
    await Ad.findByIdAndUpdate(a._id, { $inc: { clicks: 1 } });
    res.redirect(302, a.link);
  } catch (e) { res.redirect(302, "/"); }
});

// POST /api/ads/pv — compteur de visites sans cookie (une page vue de plus pour aujourd'hui)
const PAGES = ["accueil", "carte", "tutos", "apropos", "avis"];
router.post("/pv", throttle(120), async (req, res) => {
  try {
    const page = String((req.body && req.body.page) || "");
    if (!PAGES.includes(page)) return res.status(204).end();
    const day = new Date().toISOString().slice(0, 10);
    await Stat.updateOne({ day }, { $inc: { views: 1, ["pages." + page]: 1 } }, { upsert: true });
  } catch (e) { /* le compteur ne doit jamais gêner le site */ }
  res.status(204).end();
});

// ---------- Espace pubs (caché, mot de passe séparé) ----------
router.post("/admin/login", requireAdmin, (req, res) => res.json({ ok: true }));
router.get("/admin/stats", requireAdmin, async (req, res) => {
  try {
    const since = new Date(Date.now() - 59 * 864e5).toISOString().slice(0, 10);
    const days = await Stat.find({ day: { $gte: since } }).sort({ day: 1 });
    res.json({ days: days.map((d) => ({ day: d.day, views: d.views, pages: d.pages })) });
  } catch (e) { res.status(500).json({ error: "Erreur lors de la lecture des visites." }); }
});
router.get("/admin/all", requireAdmin, async (req, res) => {
  try {
    const [ads, c] = await Promise.all([Ad.find().sort({ createdAt: -1 }), config()]);
    res.json({ ads: ads.map((a) => Object.assign(a.toObject ? a.toObject() : a, { running: running(a) })), config: c });
  } catch (e) { res.status(500).json({ error: "Erreur lors de la lecture des publicités." }); }
});
router.put("/admin/config", requireAdmin, async (req, res) => {
  try {
    const b = req.body || {}, z = b.zones || {}, a = b.adsense || {}, sl = a.slots || {};
    const slotOf = (v) => (/^\d{0,20}$/.test(String(v || "").trim()) ? String(v || "").trim() : "");
    const client = String(a.client || "").trim().replace(/^pub-/, "ca-pub-");
    if (client && !/^ca-pub-\d{10,20}$/.test(client)) return res.status(400).json({ error: "Identifiant AdSense invalide (forme : ca-pub-1234567890123456)." });
    const c = await config();
    if (["discret", "equilibre", "maximum"].includes(b.level)) c.level = b.level;
    c.zones = { accueil: !!z.accueil, carte: !!z.carte, tutos: !!z.tutos, apropos: !!z.apropos, avis: !!z.avis };
    c.adsense = { enabled: !!a.enabled && !!client, client,
      slots: { accueil: slotOf(sl.accueil), carte: slotOf(sl.carte), tutos: slotOf(sl.tutos), apropos: slotOf(sl.apropos), avis: slotOf(sl.avis), ancre: slotOf(sl.ancre) } };
    await c.save();
    res.json(c);
  } catch (e) { res.status(400).json({ error: "Impossible d'enregistrer les réglages des publicités." }); }
});
router.post("/", requireAdmin, async (req, res) => {
  try { res.status(201).json(await Ad.create(body(req))); }
  catch (e) { res.status(400).json({ error: "Publicité incomplète : annonceur, image et lien (https://…) sont obligatoires." }); }
});
router.put("/:id", requireAdmin, async (req, res) => {
  try {
    if (!ID.test(req.params.id)) return res.status(404).json({ error: "Publicité introuvable." });
    const data = body(req);
    if (req.body && req.body.resetStats) Object.assign(data, { views: 0, clicks: 0, statsSince: new Date() });
    const ad = await Ad.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
    if (!ad) return res.status(404).json({ error: "Publicité introuvable." });
    res.json(ad);
  } catch (e) { res.status(400).json({ error: "Modification impossible : vérifie l'image et le lien." }); }
});
router.delete("/:id", requireAdmin, async (req, res) => {
  try {
    if (!ID.test(req.params.id)) return res.status(404).json({ error: "Publicité introuvable." });
    await Ad.findByIdAndDelete(req.params.id);
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: "Suppression impossible." }); }
});

module.exports = router;
module.exports.config = config;
