/* comparer.js — deux versions d'une pièce, l'une contre l'autre.
 *
 * Le geste central d'une revue : vérifier que la correction demandée a été
 * faite. Sans lui, le DC gardait les deux JPEG dans WhatsApp pour comparer.
 *
 * Trois façons de regarder, comme dans les outils de revue de l'agence :
 *   côte à côte      les deux images, l'une à côté de l'autre ;
 *   superposition    la seconde par-dessus la première, plus ou moins opaque ;
 *   rideau           un trait qu'on tire : la V1 à gauche, la V2 à droite.
 * Tout se règle au doigt (on tire sur l'image) et au clavier (un curseur, les
 * flèches). Un film ne se superpose pas : il se regarde côte à côte. Côte à
 * côte, une version s'agrandit d'un clic (ou d'Entrée) pour vérifier un
 * détail ; sous 768 px, où les deux sont déjà empilées sur toute la largeur,
 * rien ne s'agrandit : un toucher pendant le défilement ne cache pas l'autre
 * version. Les repères V1 et V2 se lisent au-dessus de l'image, jamais
 * dessus : ils ne cachent ni un titre ni un logo.
 *
 * Aucun effet au chargement.
 */

window.COMPARER = (function () {
  var el = O.el;

  var MODES = [
    { cle: "cote", nom: "Côte à côte" },
    { cle: "superposition", nom: "Superposition" },
    { cle: "rideau", nom: "Rideau" },
  ];
  var MEMOIRE = "la-barre-comparer";

  function film(x) {
    if (!x || !x.src) return false;
    return window.IMAGE && IMAGE.estVideo ? IMAGE.estVideo(x.src) : /\.(mp4|mov|webm|m4v)(\?|$)/i.test(x.src);
  }

  function media(x, classe) {
    if (!x || !x.src) return el("p.cmp-vide", {}, (x && x.vide) || "Aucun visuel");
    if (film(x)) return el("video." + classe, { src: x.src, controls: "controls", preload: "metadata", playsinline: "playsinline",
      "aria-label": x.titre });
    return el("img." + classe, { src: x.src, alt: x.titre + (x.legende ? " · " + x.legende : ""), draggable: "false" });
  }

  function legende(x) {
    return el("figcaption.cmp-legende", {}, el("b", {}, x.titre), x.legende ? el("span", {}, x.legende) : null);
  }

  /* Un curseur de 0 à 100, ce que le clavier règle (flèches, Début, Fin). */
  function curseur(id, libelle, valeur, dire, quand) {
    var entree = el("input.cmp-curseur", { id: id, type: "range", min: "0", max: "100", step: "1", value: String(valeur),
      "aria-valuetext": dire(valeur) });
    entree.addEventListener("input", function () { quand(Number(entree.value)); });
    var bloc = el("div.cmp-reglage", {}, el("label", { for: id }, libelle), entree);
    /* Régler depuis l'image : le curseur suit, et dit où il en est. */
    bloc.regler = function (v) {
      if (String(entree.value) !== String(v)) entree.value = String(v);
      entree.setAttribute("aria-valuetext", dire(v));
    };
    return bloc;
  }

  var compteur = 0;

  /* « la V2 » ne se coupe pas entre l'article et le numéro. */
  function la(titre) { return "la\u00a0" + titre; }

  /* Sous 768 px, les deux versions sont déjà empilées, chacune sur toute la
   * largeur (revue-remise.css) : les agrandir n'apporterait rien. */
  function etroit() {
    try { return !!(window.matchMedia && window.matchMedia("(max-width: 767px)").matches); } catch (e) { return false; }
  }

  /* La vue. `avant` et `apres` : {src, titre, legende, vide}. `mode` : cote,
   * superposition ou rideau. `options.quand(mode)` est prévenu d'un changement. */
  function vue(avant, apres, mode, options) {
    options = options || {};
    var id = "cmp-" + (++compteur);
    var films = film(avant) || film(apres);
    var possible = !!(avant && avant.src && apres && apres.src) && !films;
    var etat = {
      mode: MODES.some(function (m) { return m.cle === mode; }) && (possible || mode === "cote") ? mode : "cote",
      part: 50, rideau: 50, loupe: null,
    };
    var racine = el("div.cmp");
    var scene = el("div.cmp-scene");
    var boutons = MODES.map(function (m) {
      return el("button.b.cmp-mode", { type: "button", "data-mode": m.cle,
        disabled: m.cle !== "cote" && !possible ? "disabled" : null,
        onclick: function () { choisir(m.cle); } }, m.nom);
    });

    function choisir(cle) {
      if (etat.mode === cle) return;
      etat.mode = cle;
      etat.loupe = null;
      dessiner();
      if (options.quand) options.quand(cle);
    }

    /* La scène, et ses repères, prennent les proportions de l'image d'après. */
    function proportions(boite, img) {
      function regler() {
        if (!img.naturalWidth || !img.naturalHeight) return;
        boite.style.setProperty("--cmp-ratio", String(img.naturalWidth / img.naturalHeight));
      }
      if (img.complete) regler(); else img.addEventListener("load", regler, { once: true });
    }

    /* Tirer au doigt, à la souris ou au stylet : la position suit le pointeur
     * le long de la scène. Un glissement vertical reste au défilement. */
    function tirer(boite, regler) {
      var pointeur = null;
      function placer(e) {
        var r = boite.getBoundingClientRect();
        if (!r.width) return;
        regler(Math.max(0, Math.min(100, Math.round(((e.clientX - r.left) / r.width) * 100))));
      }
      boite.addEventListener("pointerdown", function (e) {
        if (e.button > 0) return;
        pointeur = e.pointerId;
        if (boite.setPointerCapture) { try { boite.setPointerCapture(e.pointerId); } catch (x) { /* le pointeur est déjà parti */ } }
        placer(e);
      });
      boite.addEventListener("pointermove", function (e) { if (pointeur === e.pointerId) placer(e); });
      ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (t) {
        boite.addEventListener(t, function (e) { if (pointeur === e.pointerId) pointeur = null; });
      });
    }

    /* Une version agrandie, seule sur la largeur. Le bouton « Revoir les deux
     * versions », au-dessus d'elle, rend le côte à côte ; un clic sur l'image
     * aussi, pour la souris, sans faire de l'image un second bouton du même
     * nom pour le clavier et le lecteur d'écran. */
    function volet(x, cle) {
      var agrandi = etat.loupe === cle;
      var corps = media(x, "cmp-media");
      var zoomable = !!(x && x.src) && !film(x) && (agrandi || !etroit());
      var fig = el("figure.cmp-volet" + (agrandi ? ".cmp-agrandi" : ""), {}, legende(x), corps);
      if (!zoomable) return fig;
      corps.setAttribute("data-volet", cle);
      corps.addEventListener("click", basculer);
      if (agrandi) { corps.setAttribute("title", "Revoir les deux versions"); return fig; }
      var nom = "Agrandir la " + x.titre;
      corps.setAttribute("role", "button");
      corps.setAttribute("tabindex", "0");
      corps.setAttribute("aria-label", nom);
      corps.setAttribute("title", nom);
      function basculer() {
        etat.loupe = etat.loupe === cle ? null : cle;
        dessiner();
        focaliser(etat.loupe ? ".cmp-revoir" : ".cmp-cote [data-volet='" + cle + "']");
      }
      corps.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); basculer(); }
      });
      return fig;
    }

    function cote() {
      var cle = etat.loupe;
      var seul = cle === "avant" ? volet(avant, "avant") : cle === "apres" ? volet(apres, "apres") : null;
      if (!seul) return el("div.cmp-cote", {}, volet(avant, "avant"), volet(apres, "apres"));
      var revoir = el("button.b.cmp-revoir", { type: "button", "data-geste": "revoir-versions",
        onclick: function () { etat.loupe = null; dessiner(); focaliser(".cmp-cote [data-volet='" + cle + "']"); } }, "Revoir les deux versions");
      return el("div.cmp-cote.cmp-loupe", {}, revoir, seul);
    }

    /* Les repères, au-dessus de la scène : à gauche la version d'avant, à
     * droite celle d'après, avec leur décision. */
    function reperes() {
      function repere(x) { return el("span.cmp-repere", {}, el("b", {}, x.titre), x.legende ? el("span", {}, x.legende) : null); }
      return el("div.cmp-reperes", { "aria-hidden": "true" }, repere(avant), repere(apres));
    }

    function superposition() {
      var dessus = media(apres, "cmp-calque.cmp-dessus");
      dessus.style.opacity = String(etat.part / 100);
      var dessous = media(avant, "cmp-calque");
      var boite = el("div.cmp-pile", { "data-geste": "superposition" }, dessous, dessus);
      function regler(v) {
        etat.part = v;
        dessus.style.opacity = String(v / 100);
        reglage.regler(v);
      }
      function dire(v) { return v + " % de la " + apres.titre + " par-dessus la " + avant.titre; }
      var reglage = curseur(id + "-part", "Opacité de " + la(apres.titre), etat.part, dire, regler);
      tirer(boite, regler);
      var bloc = el("div.cmp-bloc", {}, reperes(), boite, reglage,
        el("p.cmp-aide", {}, "Tirez sur l'image ou le curseur\u00a0: à gauche " + la(avant.titre) + ", à droite " + la(apres.titre) + "."));
      proportions(bloc, dessus);
      return bloc;
    }

    function rideau() {
      var dessous = media(avant, "cmp-calque");
      var dessus = media(apres, "cmp-calque");
      var voile = el("div.cmp-voile", {}, dessus);
      var trait = el("div.cmp-trait", { "aria-hidden": "true" }, el("span.cmp-poignee", {}));
      var boite = el("div.cmp-pile.cmp-rideau", { "data-geste": "rideau" }, dessous, voile, trait);
      function poser(v) {
        boite.style.setProperty("--cmp-rideau", v + "%");
      }
      function regler(v) {
        etat.rideau = v;
        poser(v);
        reglage.regler(v);
      }
      function dire(v) { return avant.titre + " sur " + v + " % à gauche, " + apres.titre + " sur " + (100 - v) + " % à droite"; }
      var reglage = curseur(id + "-rideau", "Position du rideau", etat.rideau, dire, regler);
      poser(etat.rideau);
      tirer(boite, regler);
      var bloc = el("div.cmp-bloc", {}, reperes(), boite, reglage,
        el("p.cmp-aide", {}, "Tirez le trait sur l'image, ou réglez le curseur\u00a0: à gauche " + la(avant.titre) + ", à droite " + la(apres.titre) + "."));
      proportions(bloc, dessus);
      return bloc;
    }

    function dessiner() {
      racine.setAttribute("data-mode", etat.mode);
      boutons.forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-mode") === etat.mode)); });
      O.vider(scene);
      scene.appendChild(etat.mode === "superposition" ? superposition() : etat.mode === "rideau" ? rideau() : cote());
    }
    /* Le focus suit la version agrandie sans faire défiler le panneau :
     * sa légende et les façons de comparer restent en vue. Une version qui ne
     * s'agrandit pas (sous 768 px) le rend à la façon de comparer choisie. */
    function focaliser(sel) {
      var n = scene.querySelector(sel) || racine.querySelector(".cmp-mode[aria-pressed='true']");
      if (n) n.focus({ preventScroll: true });
    }

    racine.appendChild(el("div.cmp-modes", { role: "group", "aria-label": "Façon de comparer" }, boutons));
    if (films) racine.appendChild(el("p.cmp-aide", {}, "Un film se compare côte à côte."));
    racine.appendChild(scene);
    dessiner();
    return racine;
  }

  /* ————————————————————— Sur une pièce ————————————————————— */

  function lireMode() {
    try { return window.localStorage ? window.localStorage.getItem(MEMOIRE) : null; } catch (e) { return null; }
  }
  function garderMode(m) {
    try { if (window.localStorage) window.localStorage.setItem(MEMOIRE, m); } catch (e) { /* stockage refusé : le mode reste pour cette fois */ }
  }

  function nomVerdict(cle) {
    var d = ((window.MAISON && MAISON.verdicts) || []).filter(function (v) { return v.cle === cle; })[0];
    return d ? d.nom : null;
  }

  /* La légende d'une version : sa décision, ou ce qui en tient lieu, dit
   * comme la pile des versions (« sans décision » pour une version laissée
   * derrière la suivante avant d'être jugée). */
  function entree(l, n) {
    var v = VERSIONS.visuelDe(l, n);
    var d = VERSIONS.decisionDe(l, n);
    var courante = Number(n) === VERSIONS.numero(l);
    var dit = d ? [nomVerdict(d.verdict), d.juge_le ? O.joli(d.juge_le, true) : null].filter(Boolean).join(" · ")
      : courante ? "version actuelle" : VERSIONS.laissee(l, n) ? "sans décision" : "";
    return { numero: Number(n), titre: "V" + n, legende: dit, src: v.absent ? null : IMAGE.source(v),
      vide: v.absent ? VERSIONS.texteAbsent(v) : null };
  }

  /* Comparer deux versions d'une pièce, dans un panneau. Sans numéros, la
   * version en cours contre celle d'avant. */
  function ouvrir(p, l, avant, apres) {
    var nums = VERSIONS.comparables(l);
    if (nums.length < 2) { AVIS.refus("Il faut deux versions qui ont un visuel pour les comparer."); return null; }
    apres = nums.indexOf(Number(apres)) !== -1 ? Number(apres) : nums[nums.length - 1];
    var plusTot = nums.filter(function (n) { return n < apres; });
    avant = nums.indexOf(Number(avant)) !== -1 && Number(avant) !== apres ? Number(avant)
      : plusTot.length ? plusTot[plusTot.length - 1] : nums.filter(function (n) { return n !== apres; })[0];
    var mode = lireMode() || "cote";
    var zone = el("div.cmp-zone");

    function choix(id, libelle, valeur, autre, quand) {
      var s = el("select", { id: id }, nums.filter(function (n) { return n !== autre; }).map(function (n) {
        return el("option", { value: String(n), selected: n === valeur ? "selected" : null }, "V" + n);
      }));
      s.addEventListener("change", function () { quand(Number(s.value)); });
      return el("div.cmp-version", {}, el("label", { for: id }, libelle), s);
    }

    /* Ce qui avait été demandé sur la version d'avant : c'est ce qu'on
     * vient vérifier, en tête, avant les images. */
    function demande(n) {
      var d = VERSIONS.decisionDe(l, n);
      if (!d || !d.motif || !/^(retour|reserve)$/.test(d.verdict)) return null;
      return el("p.cmp-demande", {}, el("b", {}, (nomVerdict(d.verdict) || "Demandé") + " sur " + la("V" + n) + "\u00a0: "),
        "«\u00a0" + O.typo(d.motif) + "\u00a0»");
    }

    /* Deux versions seulement : il n'y a rien à choisir. */
    function dessiner() {
      O.vider(zone);
      if (nums.length > 2) zone.appendChild(el("div.cmp-versions", {},
        choix("cmp-avant", "Avant", avant, apres, function (n) { avant = n; dessiner(); focaliser("#cmp-avant"); }),
        choix("cmp-apres", "Après", apres, avant, function (n) { apres = n; dessiner(); focaliser("#cmp-apres"); })));
      var dit = demande(avant);
      if (dit) zone.appendChild(dit);
      zone.appendChild(vue(entree(l, avant), entree(l, apres), mode, { quand: function (m) { mode = m; garderMode(m); } }));
    }
    function focaliser(sel) { var n = zone.querySelector(sel); if (n) n.focus(); }

    dessiner();
    var enDessus = !!document.querySelector(".panneau[role='dialog']");
    var titre = window.KV && KV.titre ? KV.titre(l) : l.nom;
    var panneau = (enDessus ? PANNEAU.sur : PANNEAU.ouvrir)("Comparer les versions", titre, zone);
    if (panneau && panneau.classList) panneau.classList.add("cmp-panneau");
    return panneau;
  }

  /* Le bouton qui ouvre la comparaison, quand il y a de quoi comparer : deux
   * versions qui ont chacune un visuel, et pas le même (une version soumise
   * sans nouveau fichier montre celui d'avant : rien à comparer). */
  function bouton(p, l, avant, apres, libelle, classe) {
    var nums = VERSIONS.comparables(l);
    if (nums.indexOf(Number(avant)) === -1 || nums.indexOf(Number(apres)) === -1 || Number(avant) === Number(apres)) return null;
    if (IMAGE.source(VERSIONS.visuelDe(l, avant)) === IMAGE.source(VERSIONS.visuelDe(l, apres))) return null;
    return el("button." + (classe || "b"), { type: "button", "data-geste": "comparer",
      onclick: function () { ouvrir(p, l, avant, apres); } }, libelle || "Comparer " + la("V" + avant) + " et " + la("V" + apres));
  }

  return { MODES: MODES, vue: vue, ouvrir: ouvrir, bouton: bouton };
})();
