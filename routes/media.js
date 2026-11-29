const router = require("express").Router();
const Media = require("../models/Media");
const requireAdmin = require("../middleware/requireAdmin");

const MAX_BYTES = 6 * 1024 * 1024; // 6 Mo max par clip (après compression il fait en général 0,5 à 2 Mo)
const ALLOWED = ["video/mp4", "video/webm", "video/quicktime"];

// POST /api/media — envoyer un clip vidéo (admin uniquement)
// Corps : { contentType: "video/mp4", data: "<base64>" }  -> réponse : { url: "/api/media/<id>" }
router.post("/", requireAdmin, async (req, res) => {
  try {
    const contentType = String(req.body.contentType || "").split(";")[0].trim();
    if (ALLOWED.indexOf(contentType) === -1) {
      return res.status(400).json({ error: "Format vidéo non accepté (MP4, WebM ou MOV uniquement)." });
    }
    const b64 = String(req.body.data || "").replace(/^data:[^,]*,/, "");
    const data = Buffer.from(b64, "base64");
    if (!data.length) return res.status(400).json({ error: "Vidéo vide." });
    if (data.length > MAX_BYTES) {
      return res.status(413).json({ error: "Vidéo trop lourde (6 Mo maximum). Raccourcis-la à quelques secondes." });
    }
    const media = await Media.create({ contentType, size: data.length, data });
    res.status(201).json({ url: "/api/media/" + media._id, size: data.length });
  } catch (err) {
    res.status(400).json({ error: "Impossible d'enregistrer cette vidéo." });
  }
});

// GET /api/media/:id — lire un clip (public)
// Gère les requêtes "Range" : indispensable pour que les vidéos se lisent sur iPhone (Safari).
router.get("/:id", async (req, res) => {
  try {
    const media = await Media.findById(req.params.id);
    if (!media) return res.status(404).end();
    const buf = media.data;
    const total = buf.length;
    res.set({
      "Content-Type": media.contentType,
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=31536000, immutable", // le clip ne change jamais : le navigateur le garde en mémoire
    });

    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      let start, end;
      if (m && m[1] === "" && m[2] !== "") { start = Math.max(0, total - parseInt(m[2], 10)); end = total - 1; }
      else if (m) { start = m[1] === "" ? 0 : parseInt(m[1], 10); end = m[2] === "" ? total - 1 : parseInt(m[2], 10); }
      if (!m || isNaN(start) || start >= total || end < start) {
        res.set("Content-Range", "bytes */" + total);
        return res.status(416).end();
      }
      end = Math.min(end, total - 1);
      res.status(206).set({ "Content-Range": `bytes ${start}-${end}/${total}`, "Content-Length": end - start + 1 });
      return res.end(buf.subarray(start, end + 1));
    }
    res.set("Content-Length", total);
    res.end(buf);
  } catch (err) {
    res.status(404).end(); // identifiant invalide
  }
});

module.exports = router;
