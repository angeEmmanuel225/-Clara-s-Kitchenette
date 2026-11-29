const mongoose = require("mongoose");

// Un petit clip vidéo envoyé depuis l'espace pro (déjà compressé par le navigateur).
// Il est rangé à part des plats : la liste des plats reste légère, et la vidéo
// n'est téléchargée que lorsqu'elle s'affiche à l'écran.
const mediaSchema = new mongoose.Schema(
  {
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true },
  },
  { timestamps: true }
);

// Supprime le clip correspondant à une adresse "/api/media/<id>" (ne fait rien pour un lien YouTube/TikTok).
mediaSchema.statics.removeByUrl = async function (url) {
  const m = /^\/api\/media\/([a-f0-9]{24})$/.exec(url || "");
  if (!m) return;
  try { await this.findByIdAndDelete(m[1]); } catch (err) { /* déjà supprimé : rien à faire */ }
};

module.exports = mongoose.model("Media", mediaSchema);
