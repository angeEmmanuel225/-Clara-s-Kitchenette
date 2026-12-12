/* =========================================================
   ADS.JS — Publicités discrètes (fichier indépendant : app.js n'est pas modifié)
   Règles pour ne pas gêner les clients :
   - pas de fenêtre qui surgit, pas de son, pas de plein écran ;
   - jamais dans le panier, la fiche d'un plat ni l'espace pro ;
   - pubs placées ENTRE deux contenus, toujours marquées « Publicité » ;
   - chargées seulement quand le visiteur arrive à cet endroit de la page.
   Nombre de pubs réglable dans l'espace pro :
   - Discret : 1 par page · Équilibré : 2 à 3 par page · Maximum : jusqu'à 4 + un bandeau fermable en bas d'écran.
   Contient aussi le compteur de visites sans cookie (pages vues par jour, rien d'autre).
   Priorité : 1) les partenaires de Clara (pubs vendues en direct)  2) Google AdSense  3) rien.
   La 2e partie de ce fichier gère l'ESPACE PUBS caché : on l'ouvre en appuyant sur le « © » en bas de page,
   puis avec le mot de passe ADS_PASSCODE (variable Render, différent du mot de passe de l'espace pro).
   ========================================================= */
(function () {
  "use strict";
  var DATA = { ads: [], zones: {}, adsense: null, level: "discret" };
  var LV = { discret: 0, equilibre: 1, maximum: 2 };
  var seen = {}, queue = [], adsenseLoaded = false, used = {};
  function lv() { return LV[DATA.level] || 0; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function toast(msg) { var t = $("toast"); if (t) { t.textContent = msg; t.classList.add("show"); setTimeout(function () { t.classList.remove("show"); }, 2600); } }

  /* ---------------- 1. AFFICHAGE POUR LES VISITEURS ---------------- */
  function load() {
    return fetch("/api/ads").then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (d) DATA = { ads: d.ads || [], zones: d.zones || {}, adsense: d.adsense || null, level: d.level || "discret" };
      // AdSense activé : le code Google est chargé dès l'arrivée sur le site. Il en a besoin pour
      // afficher le message de consentement (cookies) et les annonces automatiques, même sans bloc d'annonce.
      if (DATA.adsense && DATA.adsense.client) loadAdsense(DATA.adsense.client);
      refresh();
    }).catch(function () {});
  }

  // Rotation équitable, en évitant de montrer deux fois le même partenaire sur la page
  function partnerFor(zone) {
    var list = DATA.ads.filter(function (a) { return (a.zones || []).indexOf(zone) >= 0; });
    var fresh = list.filter(function (a) { return !used[a.id]; });
    if (fresh.length) list = fresh; else if (zone !== "ancre" && Object.keys(used).length) return null;
    var a = list.length ? list[Math.floor(Math.random() * list.length)] : null;
    if (a) used[a.id] = 1;
    return a;
  }
  function partnerHTML(a) {
    return '<p class="ad-label">Publicité · partenaire de Clara\'s Kitchenette</p>' +
      '<a class="ad-card" href="/api/ads/' + esc(a.id) + '/go" target="_blank" rel="sponsored noopener" data-ad-id="' + esc(a.id) + '">' +
        '<span class="ad-img"><img src="' + esc(a.image) + '" alt="' + esc(a.advertiser) + '" loading="lazy"></span>' +
        '<span class="ad-body"><strong>' + esc(a.advertiser) + '</strong>' + (a.text ? '<span>' + esc(a.text) + '</span>' : "") +
        '<em class="ad-cta">' + esc(a.cta || "Découvrir") + ' →</em></span></a>';
  }
  function loadAdsense(client) {
    if (adsenseLoaded) return; adsenseLoaded = true;
    var s = document.createElement("script");
    s.async = true; s.crossOrigin = "anonymous";
    s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(client);
    document.head.appendChild(s);
  }
  function lazy(el, fn) {
    if (!("IntersectionObserver" in window)) return fn();
    var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); fn(); } }, { rootMargin: "300px" });
    io.observe(el);
  }
  function fill(el) {
    var zone = el.getAttribute("data-ad-zone");
    if (el.getAttribute("data-filled")) return;
    var need = el.getAttribute("data-ad-level");
    if (need && lv() < (LV[need] || 0)) { el.hidden = true; return; }
    var on = DATA.zones[zone], p = on && partnerFor(zone), g = on && !p && DATA.adsense, slot = g && g.slots && g.slots[zone];
    if (!p && !slot) { el.hidden = true; return; }
    el.setAttribute("data-filled", "1"); el.hidden = false;
    if (p) { el.innerHTML = partnerHTML(p); watch(el.querySelector("[data-ad-id]")); return; }
    el.innerHTML = '<p class="ad-label">Publicité</p><ins class="adsbygoogle" style="display:block" data-ad-client="' + esc(g.client) +
      '" data-ad-slot="' + esc(slot) + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
    lazy(el, function () { loadAdsense(g.client); try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {} });
  }
  // Un affichage = pub visible à moitié au moins pendant 1 seconde (une fois par visite)
  function watch(link) {
    if (!link || !("IntersectionObserver" in window)) return;
    var id = link.getAttribute("data-ad-id"), t = null;
    var io = new IntersectionObserver(function (es) {
      if (es[0].isIntersecting) t = setTimeout(function () { if (!seen[id]) { seen[id] = 1; queue.push(id); } io.disconnect(); }, 1000);
      else clearTimeout(t);
    }, { threshold: 0.5 });
    io.observe(link);
  }
  function flush() {
    if (!queue.length) return;
    var body = JSON.stringify({ ids: queue.splice(0, 10) });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/ads/views", new Blob([body], { type: "application/json" }));
    else fetch("/api/ads/views", { method: "POST", headers: { "Content-Type": "application/json" }, body: body, keepalive: true });
  }
  setInterval(flush, 5000);
  addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flush(); });

  // Sur la carte : pubs glissées comme des lignes entre les plats (refaites quand on change de filtre)
  //   Discret : 1 après le 6e plat · Équilibré : 1 tous les 6 plats (3 max) · Maximum : 1 tous les 4 plats (5 max)
  var carteBusy = false;
  function carteZone() {
    var list = $("menuList"); if (!list || carteBusy) return;
    carteBusy = true;
    list.querySelectorAll(".ad-zone").forEach(function (o) { o.remove(); });
    var rows = list.querySelectorAll(".menu-row");
    var every = [6, 6, 4][lv()], max = [1, 3, 5][lv()], n = 0;
    for (var i = every - 1; i < rows.length - 1 && n < max; i += every) {
      var el = document.createElement("aside");
      el.className = "ad-zone ad-zone--row"; el.setAttribute("data-ad-zone", "carte"); el.hidden = true;
      rows[i].after(el); fill(el); n++;
    }
    if (rows.length === 6 && n === 0) { // exactement 6 plats : la pub va à la fin, comme avant
      var last = document.createElement("aside");
      last.className = "ad-zone ad-zone--row"; last.setAttribute("data-ad-zone", "carte"); last.hidden = true;
      rows[5].after(last); fill(last);
    }
    setTimeout(function () { carteBusy = false; }, 0);
  }

  // Niveau « Maximum » : petit bandeau en bas d'écran, qui apparaît après un peu de défilement,
  // se ferme d'un clic (pour toute la visite) et se cache quand le panier ou une fiche de plat est ouvert.
  var anchor = null, anchorClosed = false;
  try { anchorClosed = sessionStorage.getItem("ckAdAnchorClosed") === "1"; } catch (e) {}
  function setupAnchor() {
    if (anchor || anchorClosed || lv() < 2) return;
    var p = partnerFor("ancre"), g = !p && DATA.adsense, slot = g && g.slots && g.slots.ancre;
    if (!p && !slot) return;
    anchor = document.createElement("aside");
    anchor.className = "ad-anchor"; anchor.setAttribute("aria-label", "Publicité");
    anchor.innerHTML = '<button type="button" class="ad-anchor-close" aria-label="Fermer la publicité">✕</button><div class="ad-anchor-in"></div>';
    var box = anchor.querySelector(".ad-anchor-in");
    if (p) {
      box.innerHTML = '<a class="ad-anchor-link" href="/api/ads/' + esc(p.id) + '/go" target="_blank" rel="sponsored noopener" data-ad-id="' + esc(p.id) + '">' +
        '<img src="' + esc(p.image) + '" alt="" loading="lazy"><span><small>Publicité</small><strong>' + esc(p.advertiser) + '</strong>' +
        (p.text ? '<em>' + esc(p.text) + '</em>' : "") + '</span><b>' + esc(p.cta || "Découvrir") + ' →</b></a>';
    } else {
      box.innerHTML = '<small class="ad-anchor-tag">Publicité</small><ins class="adsbygoogle" style="display:block;width:100%;height:60px" data-ad-client="' + esc(g.client) +
        '" data-ad-slot="' + esc(slot) + '" data-full-width-responsive="false"></ins>';
    }
    document.body.appendChild(anchor);
    anchor.querySelector(".ad-anchor-close").addEventListener("click", function () {
      anchorClosed = true; anchor.remove(); anchor = null; document.body.classList.remove("has-ad-anchor");
      try { sessionStorage.setItem("ckAdAnchorClosed", "1"); } catch (e) {}
    });
    var started = false;
    function update() {
      if (!anchor) return;
      var hash = (location.hash || "#accueil").slice(1);
      var blocked = hash === "pro" || (($("cartDrawer") || {}).classList || { contains: function () { return false; } }).contains("open") ||
        ($("dishModal") && !$("dishModal").hidden) || scrollY < 400;
      anchor.classList.toggle("show", !blocked);
      document.body.classList.toggle("has-ad-anchor", !blocked);
      if (!blocked && !started) {
        started = true;
        if (p) watch(anchor.querySelector("[data-ad-id]"));
        else { loadAdsense(g.client); try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {} }
      }
    }
    addEventListener("scroll", update, { passive: true });
    addEventListener("hashchange", function () { setTimeout(update, 50); });
    setInterval(update, 800); // suit l'ouverture/fermeture du panier et des fiches
    update();
  }

  function refresh() {
    used = {};
    document.querySelectorAll(".ad-zone[data-ad-zone]").forEach(function (el) {
      if (el.closest("#menuList")) return;
      el.removeAttribute("data-filled"); el.innerHTML = ""; fill(el);
    });
    carteZone(); setupAnchor();
  }
  if ($("menuList") && "MutationObserver" in window) new MutationObserver(function () { if (!carteBusy) carteZone(); }).observe($("menuList"), { childList: true });
  load();

  // Lien « Gérer mes cookies » en bas de page : rouvre le message de consentement de Google
  var fc = $("footConsent");
  if (fc) fc.addEventListener("click", function (e) {
    e.preventDefault();
    if (window.googlefc && window.googlefc.showRevocationMessage) window.googlefc.showRevocationMessage();
    else location.href = "/confidentialite";
  });

  // Compteur de visites sans cookie : 1 page vue envoyée à chaque page ouverte.
  // Un appareil qui a ouvert l'espace pro n'est plus compté (tes propres visites ne gonflent pas les chiffres).
  var lastPv = "";
  function adsOpen() { var sp = $("adsSpace"); return !!(sp && !sp.hidden); }
  function pageView() {
    var page = (location.hash || "#accueil").slice(1).split(/[/?]/)[0] || "accueil";
    try { if (page === "pro" || adsOpen()) localStorage.setItem("ckNoCount", "1"); if (localStorage.getItem("ckNoCount") === "1") return; } catch (e) {}
    if (["accueil", "carte", "tutos", "apropos", "avis"].indexOf(page) < 0 || page === lastPv) return;
    lastPv = page;
    var body = JSON.stringify({ page: page });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/ads/pv", new Blob([body], { type: "application/json" }));
    else fetch("/api/ads/pv", { method: "POST", headers: { "Content-Type": "application/json" }, body: body, keepalive: true }).catch(function () {});
  }
  addEventListener("hashchange", function () { lastPv = ""; pageView(); });
  pageView();

  /* ---------------- 2. ESPACE PUBS CACHÉ ---------------- */
  if (!$("adsSpace")) return;
  var PASS_KEY = "ckAdsPass", pass = "";
  try { pass = sessionStorage.getItem(PASS_KEY) || ""; } catch (e) {}
  // Appel au serveur avec le mot de passe de l'espace pubs (gardé seulement le temps de l'onglet ouvert)
  function req(path, method, body) {
    var h = { "x-ads-passcode": pass };
    if (body !== undefined) h["Content-Type"] = "application/json";
    return fetch(path, { method: method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (r.status === 401) lock();
        return { ok: r.ok, status: r.status, data: data };
      });
    });
  }
  function openSpace() {
    $("adsSpace").hidden = false; document.body.classList.add("ads-space-open");
    try { localStorage.setItem("ckNoCount", "1"); } catch (e) {}
    if (pass) unlock(); else lock();
  }
  function closeSpace() { $("adsSpace").hidden = true; document.body.classList.remove("ads-space-open"); }
  function lock() {
    $("adsPanel").hidden = true; $("adsLogout").hidden = true; $("adsLogin").hidden = false;
    setTimeout(function () { try { $("adsPass").focus(); } catch (e) {} }, 50);
  }
  function unlock() {
    $("adsLogin").hidden = true; $("adsPanel").hidden = false; $("adsLogout").hidden = false;
    resetForm(); loadAdmin();
  }
  $("adsKey").addEventListener("click", openSpace);
  $("adsClose").addEventListener("click", closeSpace);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("adsSpace").hidden) closeSpace(); });
  $("adsLogout").addEventListener("click", function () {
    pass = ""; try { sessionStorage.removeItem(PASS_KEY); } catch (e) {}
    $("adsPass").value = ""; lock();
  });
  $("adsLogin").addEventListener("submit", function (e) {
    e.preventDefault();
    pass = $("adsPass").value; $("adsLoginErr").textContent = "";
    req("/api/ads/admin/login", "POST", {}).then(function (res) {
      if (res.ok) {
        try { sessionStorage.setItem(PASS_KEY, pass); } catch (e) {}
        $("adsPass").value = ""; unlock();
      } else {
        pass = ""; $("adsLoginErr").textContent = (res.data && res.data.error) || "Accès refusé.";
      }
    }).catch(function () { $("adsLoginErr").textContent = "Impossible de contacter le serveur."; });
  });
  var ZONE_NAMES = { accueil: "Accueil", carte: "La carte (entre les plats)", tutos: "Tutos", apropos: "Service & À propos", avis: "Page Avis", ancre: "Bandeau en bas d'écran (niveau Maximum)" };
  var lastConfig = {};
  var adsCache = [], picker = { refresh: function () {} };
  try {
    picker = Upload.wirePicker({ fileInputId: "adPhotoFile", urlInputId: "adPhoto", previewId: "adPhotoPreview", statusId: "adPhotoStatus", clearBtnId: "adPhotoClear" });
  } catch (e) { console.error(e); }

  function zoneChecks(sel) {
    $("adZonesChecks").innerHTML = Object.keys(ZONE_NAMES).map(function (z) {
      return '<label class="ad-check"><input type="checkbox" value="' + z + '"' + (sel.indexOf(z) >= 0 ? " checked" : "") + '> ' + esc(ZONE_NAMES[z]) + '</label>';
    }).join("");
  }
  function day(d) { return d ? new Date(d).toLocaleDateString("fr-FR") : ""; }
  function iso(d) { return d ? new Date(d).toISOString().slice(0, 10) : ""; }
  function rate(a) { return a.views ? (a.clicks / a.views * 100).toFixed(1).replace(".", ",") + " %" : "—"; }
  function fail(res, msg) { toast((res && res.data && res.data.error) || msg); }

  function loadAdmin() {
    req("/api/ads/admin/all", "GET").then(function (res) {
      if (!res.ok) return;
      adsCache = (res.data.ads || []).map(function (a) { a.id = a._id; return a; });
      renderList(); fillConfig(res.data.config || {});
    }).catch(function () {});
    req("/api/ads/admin/stats", "GET").then(function (res) { if (res.ok) renderStats(res.data.days || []); }).catch(function () {});
  }

  // Visites + estimation des gains AdSense (fourchette prudente : 0,50 à 3 € pour 1 000 pages vues avec 1 pub par page)
  function money(n) { return n.toFixed(n < 10 ? 2 : 0).replace(".", ",") + " €"; }
  function renderStats(days) {
    var map = {}; days.forEach(function (d) { map[d.day] = d.views; });
    var list = [], total = 0, today = new Date().toISOString().slice(0, 10);
    for (var i = 29; i >= 0; i--) {
      var k = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10), v = map[k] || 0;
      list.push({ day: k, views: v }); total += v;
    }
    var first = days.length ? days[0].day : today;
    var nbDays = Math.max(1, Math.min(30, Math.round((Date.parse(today) - Date.parse(first)) / 864e5) + 1));
    var perMonth = Math.round(total / nbDays * 30), mult = [1, 1.8, 2.5][LV[lastConfig.level] || 0];
    var lo = perMonth / 1000 * 0.5 * mult, hi = perMonth / 1000 * 3 * mult, top = Math.max.apply(null, list.map(function (d) { return d.views; }).concat([1]));
    $("adStats").innerHTML =
      '<div class="ad-kpis"><div><b>' + (map[today] || 0) + '</b><span>pages vues aujourd\'hui</span></div>' +
      '<div><b>' + total + '</b><span>sur 30 jours</span></div>' +
      '<div><b>≈ ' + perMonth + '</b><span>par mois (rythme actuel)</span></div>' +
      '<div><b>' + money(lo) + ' – ' + money(hi) + '</b><span>AdSense estimé / mois</span></div></div>' +
      '<div class="ad-bars" aria-hidden="true">' + list.map(function (d) {
        return '<i title="' + d.day + ' : ' + d.views + '" style="height:' + Math.max(2, Math.round(d.views / top * 100)) + '%"></i>'; }).join("") + '</div>' +
      '<p class="text-note">Estimation indicative, au niveau de pubs choisi. Les vrais montants s\'affichent dans ton compte AdSense. ' +
      'Les partenaires (commerces) s\'ajoutent en plus : c\'est toi qui fixes leur prix. ' +
      (nbDays < 7 ? "Le compteur vient de démarrer : attends une semaine pour une estimation fiable." : "") + '</p>';
  }
  function renderList() {
    $("adList").innerHTML = adsCache.map(function (a) {
      var period = (a.start ? "du " + day(a.start) + " " : "") + (a.end ? "au " + day(a.end) : a.start ? "" : "sans date de fin");
      return '<div class="admin-list-item' + (a.running ? "" : " ad-off") + '">' +
        '<img class="ad-thumb" src="' + esc(a.image) + '" alt="">' +
        '<div class="ad-item-main"><strong>' + esc(a.advertiser) + '</strong> <span class="pill-tag">' + (a.running ? "En ligne" : "Arrêtée") + '</span>' +
        '<div class="meta">' + esc(period) + ' · ' + (a.zones || []).map(function (z) { return ZONE_NAMES[z] ? z : ""; }).join(", ") + '</div>' +
        '<div class="meta"><b>' + (a.views || 0) + '</b> affichages · <b>' + (a.clicks || 0) + '</b> clics · taux ' + rate(a) + '</div></div>' +
        '<div class="admin-item-actions">' +
          '<button class="btn btn-outline btn-sm" data-ad-report="' + a.id + '">Bilan</button>' +
          '<button class="btn btn-outline btn-sm" data-ad-edit="' + a.id + '">Modifier</button>' +
          '<button class="btn btn-outline btn-sm" data-ad-del="' + a.id + '">Supprimer</button></div></div>';
    }).join("") || '<p style="color:var(--text-soft);">Aucun partenaire pour l\'instant. Une pub vendue en direct à un commerce local rapporte en général plus que Google AdSense sur un petit site.</p>';
  }
  function resetForm() {
    $("adForm").reset(); $("adId").value = ""; $("adActive").checked = true; zoneChecks(["accueil", "carte"]);
    $("adFormTitle").textContent = "Ajouter un partenaire"; $("adCancel").hidden = true; picker.refresh();
  }
  $("adCancel").addEventListener("click", resetForm);
  $("adForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var data = {
      advertiser: $("adAdvertiser").value.trim(), link: $("adLink").value.trim(), text: $("adText").value.trim(),
      cta: $("adCta").value.trim() || "Découvrir", image: $("adPhoto").value.trim(),
      start: $("adStart").value || null, end: $("adEnd").value || null, active: $("adActive").checked,
      zones: Array.prototype.map.call($("adZonesChecks").querySelectorAll("input:checked"), function (i) { return i.value; })
    };
    if (!data.image) { toast("Ajoute l'image de la publicité."); return; }
    if (!data.zones.length) { toast("Choisis au moins un emplacement."); return; }
    var id = $("adId").value;
    req(id ? "/api/ads/" + id : "/api/ads", id ? "PUT" : "POST", data).then(function (res) {
      if (!res.ok) return fail(res, "Erreur lors de l'enregistrement.");
      resetForm(); loadAdmin(); load(); toast("Publicité enregistrée.");
    }).catch(function () { toast("Impossible de contacter le serveur."); });
  });
  $("adList").addEventListener("click", function (e) {
    var b, a;
    if ((b = e.target.closest("[data-ad-edit]"))) {
      a = adsCache.filter(function (x) { return x.id === b.getAttribute("data-ad-edit"); })[0]; if (!a) return;
      $("adId").value = a.id; $("adAdvertiser").value = a.advertiser; $("adLink").value = a.link; $("adText").value = a.text || "";
      $("adCta").value = a.cta || ""; $("adStart").value = iso(a.start); $("adEnd").value = iso(a.end); $("adActive").checked = a.active !== false;
      $("adPhoto").value = a.image; picker.refresh(); zoneChecks(a.zones || []);
      $("adFormTitle").textContent = "Modifier : " + a.advertiser; $("adCancel").hidden = false;
      $("adForm").scrollIntoView({ behavior: "smooth", block: "start" });
    } else if ((b = e.target.closest("[data-ad-del]"))) {
      if (!confirm("Supprimer cette publicité et ses statistiques ?")) return;
      req("/api/ads/" + b.getAttribute("data-ad-del"), "DELETE").then(function (res) {
        if (!res.ok) return fail(res, "Erreur."); loadAdmin(); load(); toast("Publicité supprimée.");
      });
    } else if ((b = e.target.closest("[data-ad-report]"))) {
      a = adsCache.filter(function (x) { return x.id === b.getAttribute("data-ad-report"); })[0]; if (!a) return;
      var txt = "Bonjour " + a.advertiser + ",\nVoici le bilan de votre publicité sur Clara's Kitchenette (" + location.host + ")\n" +
        "du " + day(a.statsSince || a.createdAt) + " au " + new Date().toLocaleDateString("fr-FR") + " :\n" +
        "• " + (a.views || 0) + " affichages\n• " + (a.clicks || 0) + " clics vers votre page\n• taux de clic : " + rate(a) + "\nMerci pour votre confiance !";
      $("adReport").hidden = false; $("adReport").textContent = txt;
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { toast("Bilan copié : colle-le dans WhatsApp."); }, function () {});
    }
  });

  function fillConfig(c) {
    lastConfig = c;
    var z = c.zones || {}, a = c.adsense || {}, sl = a.slots || {};
    $("asClient").value = a.client || ""; $("asEnabled").checked = !!a.enabled;
    var r = document.querySelector('input[name="adLevel"][value="' + (c.level || "discret") + '"]'); if (r) r.checked = true;
    $("asZones").innerHTML = Object.keys(ZONE_NAMES).map(function (k) {
      if (k === "ancre") return '<div class="field"><label>' + esc(ZONE_NAMES[k]) + '</label>' +
        '<input inputmode="numeric" data-zone-slot="ancre" value="' + esc(sl.ancre || "") + '" placeholder="N° du bloc AdSense (facultatif)"></div>';
      return '<div class="field"><label class="ad-check"><input type="checkbox" data-zone-on="' + k + '"' + (z[k] ? " checked" : "") + '> ' + esc(ZONE_NAMES[k]) + '</label>' +
        '<input inputmode="numeric" data-zone-slot="' + k + '" value="' + esc(sl[k] || "") + '" placeholder="N° du bloc AdSense (facultatif)"></div>';
    }).join("");
  }
  // Les deux boutons « Enregistrer » envoient tous les réglages ensemble (rien n'est perdu)
  function saveConfig() {
    var zones = {}, slots = {};
    Object.keys(ZONE_NAMES).forEach(function (k) {
      var on = $("asZones").querySelector('[data-zone-on="' + k + '"]'), sl = $("asZones").querySelector('[data-zone-slot="' + k + '"]');
      if (on) zones[k] = on.checked;
      if (sl) slots[k] = sl.value.trim();
    });
    var lvl = document.querySelector('input[name="adLevel"]:checked');
    req("/api/ads/admin/config", "PUT", { level: lvl ? lvl.value : "discret", zones: zones,
      adsense: { client: $("asClient").value.trim(), enabled: $("asEnabled").checked, slots: slots } }).then(function (res) {
      if (!res.ok) return fail(res, "Erreur lors de l'enregistrement.");
      if (anchor) { anchor.remove(); anchor = null; document.body.classList.remove("has-ad-anchor"); }
      fillConfig(res.data); load(); loadAdmin(); toast("Réglages des publicités enregistrés.");
    }).catch(function () { toast("Impossible de contacter le serveur."); });
  }
  $("adsenseForm").addEventListener("submit", function (e) { e.preventDefault(); saveConfig(); });
  $("asSiteUrl").textContent = location.origin;
  // Contrôle : ads.txt + balise meta + emplacements remplis
  $("asCheck").addEventListener("click", function () {
    var out = $("asCheckOut"); out.hidden = false; out.innerHTML = "Vérification…";
    var c = lastConfig || {}, a = c.adsense || {}, pub = (a.client || "").replace(/^ca-/, "");
    Promise.all([
      fetch("/ads.txt", { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).catch(function () { return ""; }),
      fetch("/", { cache: "no-store" }).then(function (r) { return r.text(); }).catch(function () { return ""; })
    ]).then(function (t) {
      var slots = Object.keys(a.slots || {}).filter(function (k) { return a.slots[k]; });
      var rows = [
        [!!pub, "Identifiant éditeur enregistré" + (pub ? " (" + esc(pub) + ")" : " : colle-le puis Enregistrer")],
        [!!pub && t[0].indexOf(pub) >= 0, '<a href="/ads.txt" target="_blank" rel="noopener">ads.txt</a> en ligne avec ton identifiant'],
        [!!pub && t[1].indexOf('google-adsense-account" content="ca-' + pub) >= 0, "Balise meta présente sur la page d'accueil"],
        [slots.length > 0, slots.length ? slots.length + " emplacement(s) avec un numéro de bloc" : "Aucun numéro de bloc (étape 6, après l'accord de Google)"],
        [!!a.enabled, a.enabled ? "AdSense activé : les pubs Google s'affichent" : "AdSense pas encore activé (étape 7)"]
      ];
      out.innerHTML = rows.map(function (r) { return '<div class="' + (r[0] ? "ok" : "ko") + '">' + (r[0] ? "✓ " : "○ ") + r[1] + "</div>"; }).join("");
    });
  });
  $("adLevelSave").addEventListener("click", saveConfig);
  zoneChecks(["accueil", "carte"]);
})();
