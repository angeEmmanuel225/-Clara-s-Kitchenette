const mongoose = require("mongoose");

// Réglages des publicités (un seul document) : emplacements autorisés et Google AdSense.
const slot = { type: String, default: "", match: /^\d{0,20}$/ };
const adConfigSchema = new mongoose.Schema(
  {
    // Nombre de pubs : discret = 1 par page · equilibre = 2 à 3 par page · maximum = plus + bandeau en bas d'écran
    level: { type: String, enum: ["discret", "equilibre", "maximum"], default: "discret" },
    zones: {
      _id: false,
      accueil: { type: Boolean, default: true }, carte: { type: Boolean, default: true },
      tutos: { type: Boolean, default: true }, apropos: { type: Boolean, default: true }, avis: { type: Boolean, default: false },
    },
    adsense: {
      _id: false,
      enabled: { type: Boolean, default: false },
      client: { type: String, default: "", trim: true, match: /^(ca-pub-\d{10,20})?$/ },
      slots: { _id: false, accueil: slot, carte: slot, tutos: slot, apropos: slot, avis: slot, ancre: slot },
    },
  },
  { timestamps: true }
);
module.exports = mongoose.model("AdConfig", adConfigSchema);
