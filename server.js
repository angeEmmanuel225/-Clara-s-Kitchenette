require("dotenv").config();
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const path = require("path");

const seed = require("./seed/seed");

const app = express();
const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI;

app.use(cors()); // autorise les appels depuis n'importe quelle origine (utile en développement local)
// Les photos envoyées depuis le téléphone/ordinateur sont compressées côté navigateur
// (~550 Ko max) puis encodées en base64 avant d'être stockées comme un texte dans MongoDB.
// La limite ci-dessous laisse une marge confortable tout en protégeant le serveur gratuit.
// Les clips vidéo ont leur propre limite (plus grande) : cette route passe AVANT la limite générale.
app.use("/api/media", express.json({ limit: "9mb" }), require("./routes/media"), (err, req, res, next) => {
  res.status(413).json({ error: "Vidéo trop lourde (6 Mo maximum). Raccourcis-la à quelques secondes." });
});
app.use(express.json({ limit: "3mb" }));

// Page d'accueil : on y ajoute la balise de validation Google AdSense quand l'identifiant est renseigné
// dans l'espace pubs (méthode « balise meta » proposée par AdSense pour relier le site).
const fs = require("fs");
const INDEX_FILE = path.join(__dirname, "public", "index.html");
let indexCache = null;
app.get(["/", "/index.html"], async (req, res, next) => {
  try {
    if (!indexCache) indexCache = fs.readFileSync(INDEX_FILE, "utf8");
    const c = await require("./routes/ads").config();
    const client = c && c.adsense && /^ca-pub-\d{10,20}$/.test(c.adsense.client || "") ? c.adsense.client : "";
    const html = client ? indexCache.replace("<head>", '<head>\n<meta name="google-adsense-account" content="' + client + '">') : indexCache;
    res.set("Cache-Control", "no-cache").type("html").send(html);
  } catch (e) { next(); }
});

// Politique de confidentialité (adresse demandée par Google AdSense pour le message de consentement)
app.get("/confidentialite", (req, res) => res.sendFile(path.join(__dirname, "public", "confidentialite.html")));

// Fichiers du site (HTML / CSS / JS) — servis tels quels
app.use(express.static(path.join(__dirname, "public")));

// Petite route légère, pensée pour UptimeRobot : elle réveille et confirme que le serveur répond.
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", time: new Date().toISOString() });
});

// Routes de l'API
app.use("/api/dishes", require("./routes/dishes"));
app.use("/api/tutorials", require("./routes/tutorials"));
app.use("/api/reviews", require("./routes/reviews"));
app.use("/api/settings", require("./routes/settings"));
app.use("/api/promocodes", require("./routes/promocodes"));
app.use("/api/admin", require("./routes/admin"));
app.use("/api/ads", require("./routes/ads")); // publicités (partenaires + Google AdSense)

// ads.txt : déclare à Google que les annonces du site sont bien celles de Clara (si AdSense est configuré)
app.get("/ads.txt", async (req, res) => {
  try {
    const c = await require("./routes/ads").config();
    res.type("text/plain").set("Cache-Control", "public, max-age=3600");
    if (!c.adsense || !c.adsense.client) return res.status(404).send("# Aucune régie publicitaire configurée\n");
    res.send("google.com, " + c.adsense.client.replace(/^ca-/, "") + ", DIRECT, f08c47fec0942fa0\n");
  } catch (e) { res.status(500).type("text/plain").send(""); }
});

if (!MONGODB_URI) {
  console.error("ERREUR : la variable d'environnement MONGODB_URI n'est pas définie.");
  console.error("Crée un fichier .env (voir .env.example) ou configure-la sur Render.");
  process.exit(1);
}

mongoose
  .connect(MONGODB_URI)
  .then(async () => {
    console.log("Connecté à MongoDB.");
    await seed();
    app.listen(PORT, () => {
      console.log("Clara's Kitchenette en ligne sur le port " + PORT);
    });
  })
  .catch((err) => {
    console.error("Impossible de se connecter à MongoDB :", err.message);
    process.exit(1);
  });
