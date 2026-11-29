/* =========================================================
   UPLOAD.JS — Choisir une photo depuis le téléphone/ordinateur
   et la compresser avant de l'envoyer au serveur.
   Ne connaît ni l'API, ni l'affichage de l'app : juste la photo.
   ========================================================= */

var Upload = {};

(function () {
  "use strict";

  var MAX_DIMENSION = 1280;   // largeur/hauteur max en pixels après redimensionnement
  var TARGET_MAX_BYTES = 550 * 1024; // 550 Ko visés par photo, pour rester léger en base
  var START_QUALITY = 0.82;
  var MIN_QUALITY = 0.3;
  var QUALITY_STEP = 0.08;

  // Lit un fichier image, le redimensionne et le recompresse en JPEG.
  // Renvoie une promesse résolue avec { dataUri, approxKB, width, height }.
  Upload.compressImageFile = function (file) {
    return new Promise(function (resolve, reject) {
      if (!file || file.type.indexOf("image/") !== 0) {
        reject(new Error("Ce fichier n'est pas une image."));
        return;
      }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error("Impossible de lire ce fichier.")); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error("Image invalide ou abîmée.")); };
        img.onload = function () {
          var scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
          var w = Math.max(1, Math.round(img.width * scale));
          var h = Math.max(1, Math.round(img.height * scale));

          var canvas = document.createElement("canvas");
          canvas.width = w; canvas.height = h;
          var ctx = canvas.getContext("2d");
          ctx.fillStyle = "#FFFFFF"; // évite un fond noir si la photo d'origine a de la transparence (PNG)
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          var quality = START_QUALITY;
          var dataUri = canvas.toDataURL("image/jpeg", quality);

          // Redescend la qualité tant que le fichier est plus lourd que la cible.
          while (approxBytes(dataUri) > TARGET_MAX_BYTES && quality > MIN_QUALITY) {
            quality = Math.max(MIN_QUALITY, quality - QUALITY_STEP);
            dataUri = canvas.toDataURL("image/jpeg", quality);
          }

          resolve({
            dataUri: dataUri,
            approxKB: Math.round(approxBytes(dataUri) / 1024),
            width: w, height: h
          });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  };

  function approxBytes(dataUri) {
    // Une chaîne base64 pèse environ 4/3 du poids réel des données.
    var b64 = dataUri.split(",")[1] || "";
    return Math.round(b64.length * 0.75);
  }

  // Relie un input file + un champ texte (URL) + un aperçu, en un seul appel.
  // - Choisir un fichier -> compression -> remplit le champ URL avec le résultat.
  // - Le champ URL reste modifiable à la main (ex. coller un lien Google Drive).
  // Renvoie { refresh } pour forcer l'aperçu à se mettre à jour (utile en mode édition).
  Upload.wirePicker = function (opts) {
    var fileInput = document.getElementById(opts.fileInputId);
    var urlInput = document.getElementById(opts.urlInputId);
    var preview = document.getElementById(opts.previewId);
    var status = document.getElementById(opts.statusId);
    var clearBtn = document.getElementById(opts.clearBtnId);

    function refresh() {
      var val = (urlInput.value || "").trim();
      if (val) {
        preview.innerHTML = '<img src="' + val.replace(/"/g, "&quot;") + '" alt="" onerror="this.parentElement.classList.add(\'empty\');this.remove()">';
        preview.classList.remove("empty");
        if (clearBtn) clearBtn.hidden = false;
      } else {
        preview.innerHTML = "";
        preview.classList.add("empty");
        if (clearBtn) clearBtn.hidden = true;
      }
    }

    urlInput.addEventListener("input", function () { status.textContent = ""; refresh(); });

    fileInput.addEventListener("change", function () {
      var file = fileInput.files[0];
      fileInput.value = ""; // permet de resélectionner le même fichier plus tard si besoin
      if (!file) return;
      status.textContent = "Compression en cours…";
      Upload.compressImageFile(file).then(function (res) {
        urlInput.value = res.dataUri;
        refresh();
        status.textContent = "Photo prête (" + res.approxKB + " Ko, " + res.width + "×" + res.height + " px).";
      }).catch(function (err) {
        status.textContent = "Erreur : " + err.message;
      });
    });

    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        urlInput.value = ""; status.textContent = ""; refresh();
      });
    }

    refresh();
    return { refresh: refresh };
  };

  /* ---------------------------------------------------------
     VIDÉOS : choisir un clip de quelques secondes et le compresser
     --------------------------------------------------------- */
  var VIDEO_MAX_SECONDS = 15;           // durée maximum acceptée
  var VIDEO_MAX_DIMENSION = 640;        // largeur/hauteur max après redimensionnement
  var VIDEO_BITRATE = 1000000;          // ~1 Mbit/s : environ 1 à 2 Mo pour 10-15 secondes
  var VIDEO_MAX_BYTES = 6 * 1024 * 1024; // même limite que le serveur

  function pickVideoType() {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return "";
    var types = ["video/mp4;codecs=avc1.42E01E", "video/mp4;codecs=avc1", "video/mp4",
                 "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
    for (var i = 0; i < types.length; i++) if (MediaRecorder.isTypeSupported(types[i])) return types[i];
    return "";
  }
  function originalIfUsable(file) {
    var t = (file.type || "").split(";")[0];
    if (["video/mp4", "video/webm", "video/quicktime"].indexOf(t) === -1) return null;
    return file.size <= VIDEO_MAX_BYTES ? file : null;
  }

  // Redimensionne et recompresse le clip (sans le son : les clips du site sont muets, en boucle).
  // onProgress(0..1) est appelé pendant la compression. Renvoie { blob, sizeKB, seconds, width, height }.
  Upload.compressVideoFile = function (file, onProgress) {
    return new Promise(function (resolve, reject) {
      if (!file || (file.type || "").indexOf("video/") !== 0) { reject(new Error("Ce fichier n'est pas une vidéo.")); return; }
      var src = URL.createObjectURL(file);
      var v = document.createElement("video");
      v.muted = true; v.playsInline = true; v.preload = "auto";
      v.setAttribute("muted", ""); v.setAttribute("playsinline", "");
      v.style.cssText = "position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;";
      document.body.appendChild(v);
      function cleanup() { try { v.pause(); v.remove(); URL.revokeObjectURL(src); } catch (e) {} }
      function done(blob, w, h) {
        cleanup();
        resolve({ blob: blob, sizeKB: Math.round(blob.size / 1024), seconds: Math.round(v.duration || 0), width: w, height: h });
      }
      v.onerror = function () { cleanup(); reject(new Error("Ce navigateur ne sait pas lire cette vidéo. Essaie depuis un autre navigateur ou en MP4.")); };
      v.onloadedmetadata = function () {
        if (!isFinite(v.duration) || v.duration > VIDEO_MAX_SECONDS + 0.5) {
          var s = isFinite(v.duration) ? Math.round(v.duration) + " s" : "durée inconnue";
          cleanup(); reject(new Error("Vidéo trop longue (" + s + "). Maximum " + VIDEO_MAX_SECONDS + " secondes : coupe-la sur ton téléphone avant de l'envoyer."));
          return;
        }
        var scale = Math.min(1, VIDEO_MAX_DIMENSION / Math.max(v.videoWidth, v.videoHeight));
        var w = Math.max(2, Math.round(v.videoWidth * scale / 2) * 2);
        var h = Math.max(2, Math.round(v.videoHeight * scale / 2) * 2);
        var type = pickVideoType();
        var canvas = document.createElement("canvas");
        if (!type || !canvas.captureStream) {
          var orig = originalIfUsable(file); // navigateur trop ancien : on garde la vidéo telle quelle si elle n'est pas trop lourde
          if (orig) done(orig, v.videoWidth, v.videoHeight);
          else { cleanup(); reject(new Error("Ce navigateur ne peut pas compresser la vidéo et elle dépasse 6 Mo. Essaie depuis Chrome ou ton téléphone.")); }
          return;
        }
        canvas.width = w; canvas.height = h;
        var ctx = canvas.getContext("2d");
        var rec = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: VIDEO_BITRATE });
        var chunks = [];
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = function () {
          var blob = new Blob(chunks, { type: type.split(";")[0] });
          var orig = originalIfUsable(file);
          if (orig && orig.size < blob.size) blob = orig; // la vidéo d'origine était déjà plus légère : on la garde
          if (!blob.size || blob.size > VIDEO_MAX_BYTES) { cleanup(); reject(new Error("Vidéo encore trop lourde après compression. Raccourcis-la.")); return; }
          done(blob, w, h);
        };
        function draw() {
          ctx.drawImage(v, 0, 0, w, h);
          if (onProgress && v.duration) onProgress(Math.min(1, v.currentTime / v.duration));
          if (!v.ended) requestAnimationFrame(draw);
        }
        v.onended = function () { ctx.drawImage(v, 0, 0, w, h); setTimeout(function () { if (rec.state !== "inactive") rec.stop(); }, 150); };
        ctx.drawImage(v, 0, 0, w, h);
        rec.start(250);
        v.play().then(draw).catch(function () { cleanup(); reject(new Error("Impossible de lire la vidéo pour la compresser.")); });
      };
      v.src = src;
    });
  };

  // Relie le bouton "Choisir une vidéo" + le champ lien + l'aperçu.
  // Le clip compressé est gardé en attente et envoyé seulement au clic sur "Enregistrer"
  // (getPending), pour ne rien stocker si on annule.
  Upload.wireVideoPicker = function (opts) {
    var fileInput = document.getElementById(opts.fileInputId);
    var urlInput = document.getElementById(opts.urlInputId);
    var preview = document.getElementById(opts.previewId);
    var status = document.getElementById(opts.statusId);
    var clearBtn = document.getElementById(opts.clearBtnId);
    var pending = null, previewUrl = null, busy = false;

    function show(src, isLink) {
      if (previewUrl && src !== previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
      if (!src) { preview.innerHTML = ""; preview.classList.add("empty"); if (clearBtn) clearBtn.hidden = true; return; }
      preview.classList.remove("empty");
      preview.innerHTML = isLink
        ? '<span class="preview-link">▶ lien</span>'
        : '<video src="' + src.replace(/"/g, "&quot;") + '" autoplay muted loop playsinline></video>';
      if (clearBtn) clearBtn.hidden = false;
    }
    function render() {
      if (pending) { show(previewUrl, false); return; }
      var val = (urlInput.value || "").trim();
      show(val, val && !/^\/api\/media\//.test(val));
    }
    function refresh() { pending = null; status.textContent = ""; render(); } // appelé après un reset / une modification

    urlInput.addEventListener("input", function () { pending = null; status.textContent = ""; render(); });

    fileInput.addEventListener("change", function () {
      var file = fileInput.files[0];
      fileInput.value = "";
      if (!file) return;
      busy = true;
      status.textContent = "Préparation de la vidéo… 0 %";
      Upload.compressVideoFile(file, function (p) {
        status.textContent = "Préparation de la vidéo… " + Math.round(p * 100) + " %";
      }).then(function (res) {
        busy = false;
        pending = res;
        urlInput.value = "";
        previewUrl = URL.createObjectURL(res.blob);
        render();
        var mo = (res.sizeKB / 1024).toFixed(1).replace(".", ",");
        status.textContent = "Vidéo prête (" + mo + " Mo, " + res.seconds + " s). Elle sera envoyée en cliquant sur « Enregistrer ».";
      }).catch(function (err) {
        busy = false;
        status.textContent = "Erreur : " + err.message;
      });
    });

    if (clearBtn) clearBtn.addEventListener("click", function () { urlInput.value = ""; refresh(); });

    render();
    return {
      refresh: refresh,
      getPending: function () { return pending; },
      isBusy: function () { return busy; }
    };
  };

})();
