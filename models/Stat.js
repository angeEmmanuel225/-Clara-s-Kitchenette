const mongoose = require("mongoose");

// Compteur de visites SANS cookie : un seul document par jour avec le nombre de pages vues.
// Aucune donnée personnelle (ni adresse IP, ni identifiant) n'est enregistrée.
const statSchema = new mongoose.Schema({
  day: { type: String, required: true, unique: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  views: { type: Number, default: 0 },
  pages: { _id: false, accueil: { type: Number, default: 0 }, carte: { type: Number, default: 0 }, tutos: { type: Number, default: 0 },
    apropos: { type: Number, default: 0 }, avis: { type: Number, default: 0 } },
});
module.exports = mongoose.model("Stat", statSchema);
