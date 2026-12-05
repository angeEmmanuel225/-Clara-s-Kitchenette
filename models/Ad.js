const mongoose = require("mongoose");

// Une publicité « partenaire » vendue directement par Clara (épicerie, coiffeuse, traiteur, événement…).
// Aucun cookie, aucun pistage : on compte seulement les affichages et les clics, pour le bilan à l'annonceur.
const ZONES = ["accueil", "carte", "tutos", "apropos", "avis", "ancre"]; // ancre = bandeau en bas d'écran (niveau « Maximum »)
const SAFE_IMG = /^(\/(?!\/)[\w\-./%]*|https?:\/\/[^\s"'<>\\]+|data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+)$/;

const adSchema = new mongoose.Schema(
  {
    advertiser: { type: String, required: true, trim: true, maxlength: 60 },
    text: { type: String, default: "", trim: true, maxlength: 140 },
    image: { type: String, required: true, match: SAFE_IMG },
    link: { type: String, required: true, trim: true, maxlength: 500, match: /^https?:\/\/[^\s"'<>]+$/ },
    cta: { type: String, default: "Découvrir", trim: true, maxlength: 30 },
    zones: { type: [{ type: String, enum: ZONES }], default: ["accueil"] },
    start: { type: Date, default: null },
    end: { type: Date, default: null },
    active: { type: Boolean, default: true },
    views: { type: Number, default: 0 },
    clicks: { type: Number, default: 0 },
    statsSince: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
adSchema.statics.ZONES = ZONES;
module.exports = mongoose.model("Ad", adSchema);
