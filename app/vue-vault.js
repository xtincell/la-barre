/* vue-vault.js — le vault de marque, hors des campagnes.
 *
 * Une campagne est une sélection : des marques, des SKU, des marchés. Ce qui
 * définit la marque, lui, ne change pas d'une saison à l'autre — et vivait
 * pourtant dans le projet qui l'avait écrit en premier. Il vit ici.
 *
 * L'écran répond à une question : « qu'est-ce qu'on sait de cette marque, et
 * qu'est-ce qu'on ne sait pas encore ? » Ce qui manque au vault se réécrit à
 * chaque campagne — c'est le coût, et il est chiffré en haut.
 */

window.VUE_VAULT = (function () {
  var el = O.el;
  /* Trente-deux packs sans filtre, c'est une liste où l'on se perd. Le tri se
   * fait sur ce qui distingue réellement un pack d'un autre : sa catégorie et
   * sa variante. */
  var filtre = { categorie: null, variante: null, etat: null };
  /* L'onglet ouvert de chaque marque et le filtre du portefeuille survivent
   * aux gestes : écrire un champ redessine la page, il ne doit pas renvoyer
   * ailleurs que là où l'on était. */
  var ONGLET = {};
  var PORTEFEUILLE = { q: "", vue: "toutes" };
  var RANGS = { ombrelle: "Ombrelle", marque: "Marque", gamme: "Gamme" };

  function pluriel(n, un, plusieurs) { return n + " " + (n > 1 ? plusieurs : un); }
  function plat(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  }
  function adresseDe(type, id) { return APP.adresse("referentiel", "marques", type, id); }

  function remplissage(type, id) {
    var e = VAULT.etatNiveau(type, id);
    return { e: e, remplis: e.propres + e.herites, total: e.total };
  }

  /* La plateforme se lit d'un coup d'œil : une barre et un compte. Le détail
   * (écrit ici, hérité, à écrire) reste au survol et sur la page. */
  function jauge(r) {
    var pct = r.total ? Math.round(100 * r.remplis / r.total) : 0;
    return el("span.mqv-jauge" + (!r.remplis ? ".vide" : pct === 100 ? ".pleine" : ""), {
      title: pluriel(r.e.propres, "champ écrit ici", "champs écrits ici")
        + (r.e.herites ? ", " + pluriel(r.e.herites, "hérité", "hérités") : "")
        + ", " + pluriel(r.e.vides.length, "à écrire", "à écrire") },
      el("span.mqv-jauge-barre", { "aria-hidden": "true" }, el("span", { style: { width: pct + "%" } })),
      el("span.mqv-jauge-n", {}, r.remplis + " / " + r.total));
  }

  function signe(type, id, nom) {
    var m = type === "marque" ? DEPOT.trouve("marques", id) : null;
    /* Le logo que le dossier de marque connaît, puis celui du référentiel. */
    var logo = m && window.MARQUE && MARQUE.logo ? MARQUE.logo(m.id) : null;
    if (!(logo && logo.vignette) && m && m.logo) logo = DEPOT.trouve("assets", m.logo);
    if (logo && logo.vignette) return el("span.mqv-signe", {}, el("img", { src: logo.vignette, alt: "" }));
    var couleur = id ? (VAULT.vaultDe(type, id) || {}).couleur : null;
    return el("span.mqv-signe.lettre" + (couleur ? ".teinte" : ""),
      Object.assign({ "aria-hidden": "true" }, couleur ? { style: { background: couleur } } : {}),
      String(nom || "?").trim().charAt(0).toUpperCase());
  }

  /* Une marque vit si un projet ouvert la nomme. */
  function vivante(n) {
    var ids = (n.enfants || []).map(function (k) { return k.id; });
    return DEPOT.liste("projets").some(function (p) {
      if (window.CLOTURE && CLOTURE.est(p)) return false;
      return ((p.sections.identite || {}).marqueIds || []).some(function (id) { return ids.indexOf(id) !== -1; });
    });
  }

  /* ————————————————————— Le portefeuille —————————————————————
   *
   * Une liste, pas un arbre. L'arbre dépliait chaque marque sur place en huit
   * blocs : avec soixante-dix marques, on ne retrouvait plus ni la liste ni la
   * marque. Ici chaque marque tient sur une ligne, regroupée sous son client,
   * avec l'état de sa plateforme ; une ligne ouvre la page de la marque. */
  function rendre(hote) {
    /* Une page de marque se redessine elle-même : un geste (un filtre, un
     * décideur) ne doit pas la remplacer par la liste. */
    if (hote && hote.redessiner) return hote.redessiner();
    var arbre = VAULT.arbre();
    O.vider(hote);

    if (!arbre.length) {
      hote.appendChild(el("p.rien", {}, "Aucune marque pour l’instant. Une marque apparaît ici dès qu’un projet la nomme."));
      return;
    }

    var compte = { toutes: 0, acompleter: 0, actives: 0 };
    var groupes = arbre.map(function (o) {
      var lignes = o.enfants.map(function (k) {
        var r = remplissage("marque", k.id);
        var active = vivante({ enfants: [k] });
        var acompleter = r.remplis < r.total;
        compte.toutes++;
        if (acompleter) compte.acompleter++;
        if (active) compte.actives++;
        return ligneMarque(k, o, r, active, acompleter);
      });
      return el("section.mqv-groupe", {}, enteteGroupe(o), el("div.mqv-lignes", { role: "list" }, lignes));
    });

    var champ = el("input", { type: "search", id: "mqv-recherche", value: PORTEFEUILLE.q,
      placeholder: "Rechercher une marque ou un client", autocomplete: "off" });
    var retour = el("p.mqv-compte", { role: "status" });
    var aucune = el("p.rien.mqv-aucune", { hidden: true }, "Aucune marque ne correspond à cette recherche.");
    var VUES = [
      { cle: "toutes", nom: "Toutes", n: compte.toutes },
      { cle: "acompleter", nom: "Plateforme à compléter", n: compte.acompleter },
      { cle: "actives", nom: "Avec projet ouvert", n: compte.actives },
    ];
    var filtres = el("div.mqv-filtres", { role: "group", "aria-label": "Filtrer les marques" },
      VUES.map(function (v) {
        return el("button.mqv-filtre", { type: "button", "data-vue": v.cle,
          "aria-pressed": PORTEFEUILLE.vue === v.cle ? "true" : "false",
          onclick: function () { PORTEFEUILLE.vue = v.cle; appliquer(); } },
          v.nom, el("span.mqv-n", {}, String(v.n)));
      }));
    var liste = el("div.mqv-liste", {}, groupes);

    function appliquer() {
      var q = plat(champ.value.trim());
      PORTEFEUILLE.q = champ.value;
      Array.from(filtres.children).forEach(function (b) {
        b.setAttribute("aria-pressed", b.dataset.vue === PORTEFEUILLE.vue ? "true" : "false"); });
      var vues = 0;
      Array.from(liste.querySelectorAll(".mqv-ligne")).forEach(function (l) {
        var ok = (!q || l.dataset.nom.indexOf(q) !== -1)
          && (PORTEFEUILLE.vue !== "acompleter" || l.dataset.acompleter === "1")
          && (PORTEFEUILLE.vue !== "actives" || l.dataset.active === "1");
        l.hidden = !ok;
        if (ok) vues++;
      });
      Array.from(liste.querySelectorAll(".mqv-groupe")).forEach(function (g) {
        g.hidden = !g.querySelector(".mqv-ligne:not([hidden])"); });
      aucune.hidden = vues > 0;
      retour.textContent = vues === compte.toutes ? pluriel(vues, "marque", "marques")
        : vues + " sur " + pluriel(compte.toutes, "marque", "marques");
    }
    champ.addEventListener("input", appliquer);

    var orphelins = VAULT.orphelins();
    hote.appendChild(el("div.mqv", {},
      orphelins.length
        ? el("div.mqv-alerte", {},
            el("p", {}, el("strong", {}, pluriel(orphelins.length, "pack sans marque", "packs sans marque")),
              " : ils n’entrent dans aucun catalogue tant qu’ils ne sont pas rattachés."),
            el("button.b", { type: "button", onclick: function () {
              PANNEAU.ouvrir("Packs sans marque", pluriel(orphelins.length, "pack à rattacher", "packs à rattacher"),
                blocOrphelins(VAULT.orphelins(), DEPOT.liste("marques"), hote));
            } }, "Les rattacher"))
        : null,
      window.COUVERTURE ? COUVERTURE.inclassables() : null,
      el("div.mqv-outils", {},
        el("label.lecteur", { for: champ.id }, "Rechercher une marque"),
        champ, filtres, retour),
      el("div.mqv-entetes", { "aria-hidden": "true" },
        el("span", {}, "Marque"), el("span", {}, "Plateforme"), el("span", {}, "Packs"),
        el("span", {}, "Marchés"), el("span", {}, "Projets"), el("span", {})),
      liste, aucune,
      el("p.mqv-note", {}, "La gamme hérite de la marque, la marque de son client. "
        + "Les champs reçus de La Fusée s’y modifient.")));
    appliquer();
  }

  function enteteGroupe(o) {
    if (!o.id) return el("header.mqv-groupe-t", {},
      el("h2", {}, "Sans client"),
      el("p.mqv-groupe-q", {}, "Ces marques n’héritent d’aucune plateforme d’entreprise."));
    return el("header.mqv-groupe-t", {},
      el("h2", {}, o.nom),
      el("a.mqv-ombrelle", { href: adresseDe("ombrelle", o.id) },
        el("span", {}, "Plateforme d’entreprise"), jauge(remplissage("ombrelle", o.id))));
  }

  function ligneMarque(k, o, r, active, acompleter) {
    var st = VAULT.etat(k.id);
    var gammes = (k.enfants || []).length;
    var eds = VAULT.editions ? VAULT.editions("marque", k.id) : [];
    (k.enfants || []).forEach(function (g) { (VAULT.editions ? VAULT.editions("gamme", g.id) : []).forEach(function (a) { if (eds.indexOf(a) === -1) eds.push(a); }); });
    var precis = [gammes ? pluriel(gammes, "gamme", "gammes") : null,
      eds.length ? "éditions " + eds.sort().join(", ") : null,
      k.statut ? k.statut.texte : null].filter(Boolean).join(" · ");
    return el("a.mqv-ligne", { href: adresseDe("marque", k.id), role: "listitem",
      "data-nom": plat(k.nom + " " + (o.nom || "")),
      "data-acompleter": acompleter ? "1" : "", "data-active": active ? "1" : "" },
      el("span.mqv-qui", {}, signe("marque", k.id, k.nom),
        el("span.mqv-nom", {}, el("strong", {}, k.nom),
          window.STRUCTURE ? STRUCTURE.deMarque(k.id).filter(function (s) { return s.id !== STRUCTURE.principale(); })
            .map(function (s) { return el("span.st-badge.st-" + s.id, { title: s.nom }, s.court); }) : null,
          precis ? el("small", {}, precis) : null)),
      el("span.mqv-cel.mqv-plat-cel", {}, el("span.mqv-etiq", {}, "Plateforme"), jauge(r)),
      el("span.mqv-cel", {}, el("span.mqv-etiq", {}, "Packs"), String(st.packs)),
      el("span.mqv-cel", {}, el("span.mqv-etiq", {}, "Marchés"), String(st.marches)),
      el("span.mqv-cel.mqv-actif" + (active ? ".oui" : ""), {}, active ? "Projet ouvert" : "Aucun"),
      el("span.mqv-chevron", { "aria-hidden": "true" }, "›"));
  }

  /* ————————————————————— La page d'une marque —————————————————————
   *
   * Ce que l'on sait de la marque, rangé en rubriques qu'on ouvre une à une :
   * la plateforme d'abord, puis le catalogue, ceux qui décident, où elle est
   * diffusée, et son historique. Une ombrelle ou une gamme n'a que sa
   * plateforme. */
  var ONGLETS = [
    { cle: "plateforme", nom: "Plateforme" },
    { cle: "catalogue", nom: "Catalogue" },
    { cle: "equipe", nom: "Décideurs et promos" },
    { cle: "diffusion", nom: "Marchés et campagnes" },
    { cle: "historique", nom: "Historique" },
  ];

  function existe(type, id) {
    id = VAULT.edition ? VAULT.edition(id).base : id;
    if (type === "marque") return !!DEPOT.trouve("marques", id);
    if (type === "ombrelle") return !!DEPOT.trouve("clients", id);
    if (type === "gamme") return !!DEPOT.trouve("marques", String(id).split("|")[0]);
    return false;
  }

  function page(hote, type, id) {
    hote.redessiner = function () {
      var y = window.scrollY;
      page(hote, type, id);
      window.scrollTo(0, y);
    };
    O.vider(hote);
    if (!existe(type, id)) {
      hote.appendChild(el("p.rien", {}, "Cette marque n’existe pas ou plus. ",
        el("a", { href: APP.adresse("referentiel", "marques") }, "Revenir aux marques")));
      return;
    }
    var ed = VAULT.edition ? VAULT.edition(id) : { base: id, annee: null };
    var n = { type: type, id: id, base: ed.base, annee: ed.annee, nom: VAULT.nomDe(type, id) };
    hote.appendChild(el("div.mqv-page", {}, identite(n, hote), barreEditions(n), dossier(n, hote)));
  }

  /* Les éditions de la plateforme : la permanente, et une par année. Une
   * mission de 2027 écrit l'édition 2027 sans toucher à celle de 2026. */
  function barreEditions(n) {
    if (!VAULT.editions) return null;
    var annees = VAULT.editions(n.type, n.base);
    if (n.annee && annees.indexOf(n.annee) === -1) annees.push(n.annee);
    annees.sort();
    var suivante = String(Math.max(new Date().getFullYear() + 1, annees.length ? Number(annees[annees.length - 1]) + 1 : 0));
    var lien = function (a, nom, actif) {
      return el("a.mqv-ed" + (actif ? ".actif" : ""), { href: adresseDe(n.type, a ? n.base + "@" + a : n.base),
        "aria-current": actif ? "page" : null }, nom);
    };
    return el("nav.mqv-editions", { "aria-label": "Éditions de la plateforme" },
      el("span.mqv-etiq-id", {}, "Édition"),
      lien(null, "Permanente", !n.annee),
      annees.map(function (a) { return lien(a, a, n.annee === a); }),
      annees.indexOf(suivante) === -1 ? el("a.mqv-ed.nouvelle", { href: adresseDe(n.type, n.base + "@" + suivante),
        title: "Une édition vide, qui hérite de la plateforme permanente tant qu’on ne l’écrit pas" }, "+ " + suivante) : null,
      el("small.mqv-ed-note", {}, n.annee
        ? "Les dossiers de " + n.annee + " lisent cette édition ; un champ vide reprend la plateforme permanente, jamais une autre année."
        : "Ce qui vaut toutes les années. Une édition annuelle s’écrit par-dessus, sans la modifier."));
  }

  function enfantsDe(n) {
    if (n.type === "gamme") return [];
    n = { type: n.type, id: n.base || n.id };
    var trouve = null;
    VAULT.arbre().some(function (o) {
      if (n.type === "ombrelle" && o.id === n.id) { trouve = o; return true; }
      return (o.enfants || []).some(function (k) {
        if (n.type === "marque" && k.id === n.id) { trouve = k; return true; }
        return false;
      });
    });
    return trouve ? trouve.enfants || [] : [];
  }

  function identite(n, hote) {
    var r = remplissage(n.type, n.id);
    var b = n.base || n.id;
    var par = VAULT.parent(n.type, b);
    var pf = VAULT.plateforme ? VAULT.plateforme(n.type, b) : null;
    var st = n.type === "marque" ? VAULT.etat(b) : null;
    var enfants = enfantsDe(n);
    var reste = r.e.vides.length;
    return el("section.mqv-id", {},
      signe(n.type, b, n.nom),
      el("div.mqv-id-t", {},
        el("p.mqv-rang", {}, RANGS[n.type],
          par && existe(par.type, par.id) ? [" de ", el("a", { href: adresseDe(par.type, n.annee ? par.id + "@" + n.annee : par.id) }, VAULT.nomDe(par.type, par.id))] : null),
        el("div.mqv-id-jauge", {}, el("span.mqv-etiq-id", {}, "Plateforme"), jauge(r),
          el("span.mqv-reste" + (reste ? "" : ".ok"), {}, reste ? pluriel(reste, "champ à écrire", "champs à écrire") : "Complète")),
        st ? el("p.mqv-id-meta", {}, [pluriel(st.packs, "pack", "packs"), pluriel(st.marches, "marché", "marchés"),
          pluriel(st.campagnes.length, "campagne", "campagnes")].join(" · ")) : null,
        enfants.length
          ? el("p.mqv-enfants", {}, el("span", {}, n.type === "ombrelle" ? "Marques" : "Gammes"),
              enfants.map(function (k) { return el("a.mqv-puce", { href: adresseDe(k.type, n.annee ? k.id + "@" + n.annee : k.id) }, k.nom); }))
          : null),
      el("div.mqv-id-actions", {},
        window.INGESTION_MARQUE ? el("button.b.or", { type: "button",
          onclick: function () { INGESTION_MARQUE.ouvrir(n.type, n.id, function () { rendre(hote); }); } },
          "Importer des informations") : null,
        n.type === "marque" ? el("a.b", { href: APP.adresse("projets", b) }, "Projets de la marque") : null,
        pf && pf.url ? el("a.b.nu", { href: pf.url }, "Ouvrir dans La Fusée") : null));
  }

  function dossier(n, hote) {
    if (n.type !== "marque") return el("div.mqv-dossier", {}, ongletPlateforme(n, hote, null));
    var b = n.base || n.id;
    var m = DEPOT.trouve("marques", b);
    var courant = ONGLETS.some(function (o) { return o.cle === ONGLET[b]; }) ? ONGLET[b] : "plateforme";
    var st = VAULT.etat(b);
    var onglets = UI.modes(ONGLETS, courant, function (cle) { ONGLET[b] = cle; rendre(hote); }, {
      titre: "Rubriques de la marque",
      compte: function (o) { return o.cle === "catalogue" ? st.packs : 0; } });
    var contenu = courant === "catalogue" ? blocCatalogue(m, hote, true)
      : courant === "equipe" ? el("div.mqv-pile", {}, blocDecideurs(m, hote), blocPromos(m, hote))
      : courant === "diffusion" ? el("div.mqv-pile", {}, blocMarches(m), blocCampagnes(m))
      : courant === "historique" ? historique(m)
      : ongletPlateforme(n, hote, m);
    return el("div.mqv-dossier", {}, onglets, el("div.mqv-onglet", {}, contenu));
  }

  function historique(m) {
    if (!window.VIE_MARQUE) return el("p.rien", {}, "Aucun historique disponible.");
    var e = VIE_MARQUE.etat(m.id);
    return el("div.mqv-pile", {},
      el("p.mqv-intro", {}, e.quoi),
      VIE_MARQUE.rendre(m.id, 40));
  }

  /* ————————————————————— La plateforme, pilier par pilier —————————————————————
   *
   * Les quatre piliers se lisent à plat, chacun avec son compte. Le sommaire
   * à côté mène au pilier qu'on travaille. Un champ vide s'écrit d'un clic. */
  function ongletPlateforme(n, hote, m) {
    var piliers = VAULT.PILIERS.map(function (pil) {
      var champs = VAULT.champsDuPilier(pil.cle);
      if (!champs.length) return null;
      var remplis = champs.filter(function (c) {
        return !estVide(VAULT.herite(n.type, n.id, c.cle).valeur); }).length;
      return { pil: pil, champs: champs, remplis: remplis };
    }).filter(Boolean);

    var sommaire = el("nav.mqv-sommaire", { "aria-label": "Piliers de la plateforme" },
      piliers.map(function (p) {
        return el("button", { type: "button", onclick: function () {
          var t = document.getElementById("mqv-pil-" + p.pil.cle);
          if (!t) return;
          t.scrollIntoView({ block: "start" });
          t.focus({ preventScroll: true });
        } },
          el("span", {}, p.pil.nom),
          el("span.mqv-som-n" + (p.remplis === p.champs.length ? ".ok" : !p.remplis ? ".vide" : ""), {},
            p.remplis + " / " + p.champs.length));
      }));

    return el("div.mqv-plat", {},
      sommaire,
      el("div.mqv-piliers", {},
        m ? blocBriefPlateforme(m, hote) : null,
        piliers.map(function (p) {
          return el("section.mqv-pilier", { "aria-labelledby": "mqv-pil-" + p.pil.cle },
            el("header.mqv-pilier-t", {},
              el("h3", { id: "mqv-pil-" + p.pil.cle, tabindex: "-1" }, p.pil.nom,
                p.pil.figure ? el("span.mqv-figure", {}, p.pil.figure) : null),
              el("span.mqv-pilier-n" + (p.remplis === p.champs.length ? ".ok" : ""), {},
                p.remplis + " / " + p.champs.length),
              p.pil.quoi ? el("p", {}, p.pil.quoi) : null),
            el("div.mqv-champs", {}, p.champs.map(function (c) { return carteChamp(n, c, hote); })));
        })));
  }

  function estVide(v) {
    return v === null || v === undefined
      || (Array.isArray(v) ? !v.length : !String(v).trim());
  }

  function carteChamp(n, c, hote) {
    var h = VAULT.herite(n.type, n.id, c.cle);
    var vide = estVide(h.valeur);
    /* Depuis quand la valeur tient, et ce qu'elle a remplacé. Une plateforme
     * se révise : le dire est la moitié de la cohérence de marque. */
    var revs = VAULT.revisions ? VAULT.revisions(n.type, n.id, c.cle) : [];
    var inf = !vide && h.source ? VAULT.inference(h.source.type, h.source.id, c.cle) : null;
    var source = !vide && !inf && h.source ? VAULT.sourceDe(h.source.type, h.source.id, c.cle) : null;
    var notes = [
      !vide && !h.propre && h.source ? "Hérité de " + h.source.nom : null,
      inf ? "Proposé d’après un document, à confirmer" : null,
      source ? "Source : " + source : null,
      revs.length ? pluriel(revs.length, "révision", "révisions") + ", la dernière le " + O.jourCourt(revs[0].quand) : null,
    ].filter(Boolean);

    return el("button.mqv-champ" + (vide ? ".vide" : h.propre ? "" : ".herite") + (inf ? ".infere" : ""), {
      type: "button", "aria-label": (vide ? "Écrire " : "Modifier ") + c.nom,
      onclick: function () { editer(n, c, hote); } },
      el("span.mqv-champ-n", {}, c.nom),
      vide
        ? el("span.mqv-champ-v", {}, el("span.mqv-ecrire", {}, "+ Écrire"), c.aide ? el("span.mqv-aide", {}, c.aide) : null)
        : el("span.mqv-champ-v", {}, Array.isArray(h.valeur) ? h.valeur.join(" · ") : String(h.valeur)),
      notes.length ? el("span.mqv-champ-notes", {}, notes.join(" · ")) : null);
  }

  /* ————————————————————— Le brief qui commande le socle ————————————————————— */

  function blocBriefPlateforme(m, hote) {
    var t = BRIEFS.def("plateforme");
    if (!t) return null;
    var e = BRIEFS.etat(t, m);

    /* Une ligne : l'état du brief et le geste. Ce qu'il fonde et ce qu'il
     * pilote se déplie pour qui le demande. */
    return el("div.mqv-brief" + (e.recevable ? ".ok" : e.existe ? ".partiel" : ".absent"), {},
      el("div.mqv-brief-t", {},
        el("h3", {}, "Brief de plateforme"),
        el("span.mqv-brief-e", {}, e.recevable ? "Complet" : e.existe ? e.ecrits + " sur " + e.champs + " champs" : "Pas encore posé"),
        el("button.b" + (e.existe ? ".nu" : ".or"), { type: "button",
          onclick: function () { editerBriefPlateforme(m, t, hote); } },
          e.recevable ? "Modifier" : e.existe ? "Compléter" : "Poser le brief")),
      el("details.mqv-brief-d", {},
        el("summary", {}, "À quoi sert ce brief"),
        el("div.bfc-r", {},
          el("div.bfcr", {}, el("b", {}, "il fonde"), t.fonde),
          el("div.bfcr", {}, el("b", {}, "il pilote"), t.boussole))));
  }

  function editerBriefPlateforme(m, t, hote) {
    var f = FORM.rendre(BRIEFS.champs(t), BRIEFS.lire(t, m), {});
    PANNEAU.ouvrir(t.nom, m.nom, el("div", {},
      UI.banniere("", t.quoi),
      el("div.bfc-r", {},
        el("div.bfcr", {}, el("b", {}, "il fonde"), t.fonde),
        el("div.bfcr", {}, el("b", {}, "il pilote"), t.boussole)),
      f.noeud,
      el("div.form-actions", {},
        el("button.b.or", { type: "button", onclick: function () {
          BRIEFS.ecrire(t, m, f.valeurs());
          DEPOT.enregistrer(); PANNEAU.fermer(); rendre(hote);
        } }, "Enregistrer à la bibliothèque de marque"),
        el("button.b.nu", { type: "button", onclick: PANNEAU.fermer }, "Annuler"))
    ));
  }

  /* ————————————————————— Qui décide pour cette marque ————————————————————— */

  /* Une validation obtenue de quelqu'un qui n'a pas ce pouvoir ne tient pas, et
   * on ne le découvre qu'au moment où elle est contestée. */
  function blocDecideurs(m, hote) {
    var ds = VAULT.decideurs(m.id);
    var propres = ds.filter(function (x) { return x.propre; });

    return el("div.vtb-d", {},
      el("div.vtbk-t", {}, el("h3", {}, "Qui décide"),
        el("span", {}, propres.length
          ? propres.length + (propres.length > 1 ? " décideurs nommés" : " décideur nommé")
          : "Aucun décideur nommé pour cette marque")),
      ds.length
        ? el("div.vt-dec", {}, ds.map(function (x) {
            return el("button.vtd" + (x.propre ? ".ici" : ""), { type: "button",
              title: x.propre ? "retirer de cette marque" : "nommer pour cette marque",
              onclick: function () {
                VAULT.basculerDecideur(m.id, x.contact.id);
                DEPOT.enregistrer(); rendre(hote);
              } },
              el("span.vtd-n", {}, x.contact.nom),
              el("span.vtd-r", {}, [x.contact.role, x.contact.niveau].filter(Boolean).join(" · ")),
              el("span.vtd-x", {}, x.propre ? [el("span.vtb-signe", { "aria-hidden": "true" }, "✓ "), "Nommé ici"] : "Du client"));
          }))
        : el("p.rien", {}, "Aucun contact chez ce client. Sans décideur nommé, "
            + "aucune validation ne prend effet."),
      !propres.length && ds.length
        ? el("p.vtb-x", {}, "Ceux du client valent par défaut. Nommer ceux qui décident "
            + "vraiment pour cette marque évite de faire valider par la mauvaise personne.")
        : null);
  }

  /* ————————————————————— Ce que la marque sait faire en promo ————————————————————— */

  function blocPromos(m, hote) {
    var ps = VAULT.promos(m.id);
    return el("div.vtb-p", {},
      el("div.vtbk-t", {}, el("h3", {}, "Les mécaniques de promo"),
        el("span", {}, ps.length + (ps.length > 1 ? " connues" : " connue")),
        el("button.b.nu", { type: "button", onclick: function () { ajouterPromo(m, hote); } },
          "+ En déclarer une")),
      ps.length
        ? el("div.vt-pr", {}, ps.map(function (x) {
            return el("div.vtpr" + (x.parLUsage ? ".usage" : ""), {},
              el("span.vtpr-n", {}, x.nom),
              x.detail ? el("span.vtpr-d", {}, x.detail) : null,
              el("span.vtpr-q", {}, x.packs
                ? x.packs + (x.packs > 1 ? " packs la portent" : " pack la porte")
                : "Aucun pack ne la porte")
              , x.parLUsage ? el("span.vtpr-u", {}, el("span.vtb-signe", { "aria-hidden": "true" }, "◐ "),
                "Vue sur les packs, jamais déclarée") : null);
          }))
        : el("p.rien", {}, "Aucune mécanique connue. Une promo qui s'invente au moment "
            + "de la campagne n'a ni coût ni historique."));
  }

  function ajouterPromo(m, hote) {
    var nom = el("input", { type: "text", placeholder: "10% de plus, Achète et gagne…" });
    var det = el("input", { type: "text", placeholder: "Ce qu'elle donne, en une ligne" });
    PANNEAU.ouvrir("Déclarer une mécanique", m.nom, el("div", {},
      UI.banniere("", "Une mécanique déclarée porte un historique : on saura sur quels "
        + "marchés elle a marché, et combien de packs l'ont portée."),
      el("div.form", {},
        el("div.champ", {}, el("label", {}, "Nom"), nom),
        el("div.champ", {}, el("label", {}, "Détail"), det)),
      el("div.form-actions", {},
        el("button.b.or", { type: "button", onclick: function () {
          var t = nom.value.trim();
          if (!t) { AVIS.refus("Une mécanique sans nom ne se retrouve pas."); return; }
          if (!VAULT.ajouterPromo(m.id, t, det.value.trim() || null)) {
            AVIS.refus("Cette mécanique existe déjà."); return;
          }
          DEPOT.enregistrer(); PANNEAU.fermer(); rendre(hote);
        } }, "Déclarer"),
        el("button.b.nu", { type: "button", onclick: PANNEAU.fermer }, "Annuler"))
    ));
    setTimeout(function () { nom.focus(); }, 40);
  }

  /* ————————————————————— Les packs que personne ne revendique ————————————————————— */

  /* Un pack sans marque n'appartient pas à tout le monde — c'est cette
   * tolérance qui faisait apparaître les boîtes Bonnet Rouge dans le dossier
   * Beignet Paradise. Il n'appartient à personne, et il attend un geste. */
  function blocOrphelins(orphelins, marques, hote) {
    return el("div.vt-orph", {},
      el("h3.vto-t", {}, "Packs sans marque",
        el("span", {}, orphelins.length + " · ils n'entrent dans aucun catalogue")),
      el("p.vto-x", {}, "Leur nom de fichier ne dit ni la marque ni la catégorie. "
        + "Tant qu'ils ne sont pas rattachés, aucune campagne ne peut les montrer — "
        + "et c'est voulu : un pack attribué au hasard se retrouve sur le KV d'une "
        + "autre marque."),
      el("div.vt-og", {}, orphelins.slice(0, 24).map(function (s) {
        return el("div.vto", {},
          s.vignette ? el("span.vto-v", {}, el("img", { src: s.vignette, alt: s.nom })) : null,
          el("span.vto-n", {}, s.fichierOrigine || s.nom),
          choixMarque(s, marques, hote));
      })),
      orphelins.length > 24
        ? el("p.vto-x", {}, "et " + (orphelins.length - 24) + " autres.")
        : null);
  }

  function choixMarque(s, marques, hote) {
    var sel = el("select", {});
    sel.appendChild(el("option", { value: "" }, "À qui ?"));
    marques.forEach(function (m) { sel.appendChild(el("option", { value: m.id }, m.nom)); });
    sel.onchange = function () {
      if (!sel.value) return;
      VAULT.rattacher(s.id, sel.value);
      DEPOT.enregistrer();
      var rang = sel.closest(".vto");
      if (rang) rang.remove();
      AVIS.fait("« " + (s.fichierOrigine || s.nom) + " » entre au catalogue "
        + (DEPOT.trouve("marques", sel.value) || {}).nom + ".");
      rendre(hote);
    };
    return sel;
  }

  /* ————————————————————— Une marque ————————————————————— */

  /* ————————————————————— Le catalogue de la marque ————————————————————— */

  function blocCatalogue(m, hote, plein) {
    var cat = VAULT.catalogue(m.id);
    var vus = filtrer(cat);

    return el("div.vtb-k", {},
      el("div.vtbk-t", {}, el("h3", {}, "Le catalogue"),
        el("span", {}, vus.length + " sur " + cat.length
          + (cat.length > 1 ? " packs" : " pack")),
        el("button.b.nu", { type: "button", onclick: function () {
          var neufPack = VAULT.creerSku(m.id);
          DEPOT.enregistrer(); rendre(hote); fiche(neufPack, m, hote);
        } }, "+ Ajouter un pack")),
      /* Cinquante packs étalés faisaient huit mille pixels au téléphone et
       * enterraient le reste du dossier. Au-delà d'une douzaine, le catalogue
       * se parcourt sur demande ; l'état ouvert survit aux filtres. */
      cat.length > 12 && !plein
        ? (function () {
            var aq = cat.filter(function (s) { return VAULT.controles(s.id).length; }).length;
            var d = el("details.vtk-d", CATALOGUE_OUVERT[m.id] ? { open: true } : {},
              el("summary.vtk-dt", {}, "Parcourir le catalogue",
                el("span", {}, cat.length + " packs" + (aq ? " · " + aq + " fiches incomplètes" : ""))),
              listeCatalogue(m, cat, vus, hote));
            d.addEventListener("toggle", function () { CATALOGUE_OUVERT[m.id] = d.open; });
            return d;
          })()
        : listeCatalogue(m, cat, vus, hote));
  }

  function listeCatalogue(m, cat, vus, hote) {
    return el("div.vtk-l", {},
      filtres(m, cat, hote),
      vus.length
        ? el("div.vt-packs", {}, vus.map(function (s) {
            var ctrl = VAULT.controles(s.id).length;
            return el("button.vtp" + (ctrl ? ".aq" : ""), {
              type: "button", title: (s.fichierOrigine || s.nom) + " — ouvrir la fiche",
              onclick: function () { fiche(s, m, hote); } },
              s.vignette ? el("span.vtp-v", {}, el("img", { src: s.vignette, alt: s.nom })) : null,
              el("span.vtp-n", {}, s.nom),
              el("span.vtp-m", {}, [s.categorie, s.format, s.variante,
                s.langue ? O.langue(s.langue) : null, s.promo].filter(Boolean).join(" · ")
                || "À qualifier"),
              ctrl
                ? el("span.vtp-x", {}, el("span.vtb-signe", { "aria-hidden": "true" }, "◐ "),
                    ctrl + (ctrl > 1 ? " manques à la fiche" : " manque à la fiche"))
                : el("span.vtp-ok", {}, el("span.vtb-signe", { "aria-hidden": "true" }, "✓ "), "Fiche complète"));
          }))
        : el("p.rien", {}, cat.length
            ? "Aucun pack ne répond à ce filtre."
            : "Aucun pack. La marque n'a rien à montrer sur ses formats."),

      VAULT.archives(m.id).length
        ? el("div.vtb-a", {},
            el("div.vtbk-t", {}, el("h3", {}, "Archivés"),
              el("span", {}, VAULT.archives(m.id).length
                + " · hors catalogue, toujours à la base")),
            el("div.vt-arch", {}, VAULT.archives(m.id).map(function (s) {
              return el("div.vta", {},
                el("span.vta-n", {}, s.nom),
                el("span.vta-m", {}, "archivé le " + O.joli(s.archive.quand)
                  + (s.archive.motif ? "  ·  " + s.archive.motif : "")),
                el("button.b.nu", { type: "button", onclick: function () {
                  VAULT.restaurer(s.id); DEPOT.enregistrer(); rendre(hote);
                } }, "Remettre au catalogue"));
            })))
        : null);
  }

  /* ————————————————————— Où la marque est distribuée ————————————————————— */

  function blocMarches(m) {
    var mk = VAULT.marches(m.id);
    return el("div.vtb-m", {},
      el("div.vtbk-t", {}, el("h3", {}, "Distribuée sur"),
        el("span", {}, mk.length + (mk.length > 1 ? " marchés" : " marché"))),
      mk.length
        ? el("div.vt-mk", {}, mk.map(function (x) {
            return el("span.vtmk" + (x.origine === "déclaré" ? ".dit" : ""), {},
              el("b", {}, x.marche.code), x.marche.nom,
              el("i", {}, x.origine));
          }))
        : el("p.rien", {}, "Aucun marché. Elle n'a encore rien produit nulle part."));
  }

  /* ————————————————————— Ce que les campagnes en retiennent ————————————————————— */

  /* La vie de la marque : ce qui lui est arrivé, du plus récent au plus ancien.
   *
   * Elle vient en dernier, et c'est voulu. On ouvre un dossier de marque pour
   * savoir où elle en est — l'identité et le rythme répondent à ça. L'histoire
   * répond à une autre question, qu'on se pose moins souvent mais qui coûte
   * plus cher quand personne ne peut y répondre : qu'est-ce qu'on lui a déjà
   * fait, et qu'est-ce qu'on lui a déjà promis ? */
  function blocVie(m) {
    if (!window.VIE_MARQUE) return null;
    var e = VIE_MARQUE.etat(m.id);
    return el("details.vtb-vie" + (e.cle === "muette" ? ".muet" : ""), {},
      el("summary", {},
        el("div.vtbk-t", {}, el("h3", {}, "La vie de la marque"),
          el("span", {}, e.nom)),
        el("p.vtbp-q", {}, e.quoi)),
      VIE_MARQUE.rendre(m.id, 40));
  }

  function blocCampagnes(m) {
    var cs = VAULT.campagnesDe(m.id);
    return el("div.vtb-c", {},
      el("div.vtbk-t", {}, el("h3", {}, "Les campagnes qui s'en servent"),
        el("span", {}, cs.length ? cs.length : "Aucune")),
      cs.length ? el("div.vt-cp", {}, cs.slice(0, 6).map(ligne)) : el("p.rien", {}, "Aucune."),
      /* Les six premières se lisent ; le reste se déplie. Vingt-quatre
       * campagnes à la file repoussaient la vie de la marque hors de vue. */
      cs.length > 6
        ? el("details.vtk-d", {},
            el("summary.vtk-dt", {}, "Les " + (cs.length - 6) + " autres"),
            el("div.vt-cp", {}, cs.slice(6).map(ligne)))
        : null);

    function ligne(p) {
      var sel = VAULT.selection(p, m.id);
      return el("a.vtcp", { href: "#/projets/" + p.id },
        el("span.vtcp-n", {}, p.nom),
        el("span.vtcp-q", {}, sel.pieces + " livrables · "
          + sel.marchesRetenus.length + " marchés sur " + sel.marchesDisponibles
          + " · " + sel.skuRetenus + " packs retenus sur " + sel.skuCatalogue));
    }
  }

  function filtrer(cat) {
    return cat.filter(function (s) {
      if (filtre.categorie && s.categorie !== filtre.categorie) return false;
      if (filtre.variante && s.variante !== filtre.variante) return false;
      if (filtre.etat === "aq" && !VAULT.controles(s.id).length) return false;
      if (filtre.etat === "ok" && VAULT.controles(s.id).length) return false;
      return true;
    });
  }

  /* Les filtres ne listent que ce qui existe : proposer une catégorie vide,
   * c'est promettre un rangement qu'on n'a pas. */
  function filtres(m, cat, hote) {
    function compte(champ, val) {
      return cat.filter(function (s) { return s[champ] === val; }).length;
    }
    var cats = VAULT.CATEGORIES.filter(function (c) { return compte("categorie", c.cle); });
    var vars = VAULT.variantesDe(m.id).filter(function (v) { return compte("variante", v); });
    var aq = cat.filter(function (s) { return VAULT.controles(s.id).length; }).length;

    function bouton(actif, texte, quand) {
      return el("button.vtf" + (actif ? ".ici" : ""), { type: "button",
        onclick: function () { quand(); rendre(hote); } }, texte);
    }

    return el("div.vt-f", {},
      el("div.vtf-g", {},
        bouton(!filtre.categorie, "Toutes", function () { filtre.categorie = null; }),
        cats.map(function (c) {
          return bouton(filtre.categorie === c.cle, c.cle + " · " + compte("categorie", c.cle),
            function () { filtre.categorie = filtre.categorie === c.cle ? null : c.cle; });
        })),
      vars.length > 1
        ? el("div.vtf-g", {}, vars.map(function (v) {
            return bouton(filtre.variante === v, v + " · " + compte("variante", v),
              function () { filtre.variante = filtre.variante === v ? null : v; });
          }))
        : null,
      aq
        ? el("div.vtf-g", {},
            bouton(filtre.etat === "aq", aq + " fiches incomplètes",
              function () { filtre.etat = filtre.etat === "aq" ? null : "aq"; }))
        : null
    );
  }

  /* ————————————————————— La fiche d'un pack ————————————————————— */

  /* Un pack n'est pas une image : c'est un article. Sa fiche porte son code,
   * ses mentions, les marchés qui le vendent — et la liste des livrables qui le
   * montrent, seul endroit d'où l'on voit qu'on l'affiche là où il n'est pas
   * distribué. */
  function fiche(s, m, hote, liste) {
    /* On navigue dans le catalogue sans repasser par la liste : c'est la
     * différence entre consulter trente-deux fiches et en parcourir une. */
    var voisins = liste || filtrer(VAULT.catalogue(s.marque));
    var i = voisins.findIndex ? voisins.findIndex(function (x) { return x.id === s.id; })
      : voisins.map(function (x) { return x.id; }).indexOf(s.id);

    function corps() {
      var ctrl = VAULT.controles(s.id);
      var dist = VAULT.distribution(s.id);
      var usage = VAULT.usage(s.id);

      return el("div.fi", {},
        voisins.length > 1
          ? el("div.fi-nav", {},
              el("button.b.nu", { type: "button", disabled: i <= 0 ? true : null,
                onclick: function () { fiche(voisins[i - 1], m, hote, voisins); } }, "← précédent"),
              el("span.fin-q", {}, (i + 1) + " sur " + voisins.length
                + (filtre.categorie || filtre.variante || filtre.etat ? "  ·  filtré" : "")),
              el("button.b.nu", { type: "button", disabled: i >= voisins.length - 1 ? true : null,
                onclick: function () { fiche(voisins[i + 1], m, hote, voisins); } }, "suivant →"))
          : null,
        s.vignette ? el("div.fi-v", {}, el("img", { src: s.vignette, alt: s.nom })) : null,

        ctrl.length
          ? el("div.fi-ctrl", {},
              el("div.fic-t", {}, ctrl.length
                + (ctrl.length > 1 ? " choses manquent à cette fiche" : " chose manque à cette fiche")),
              ctrl.map(function (c) {
                return el("div.fic", {},
                  el("span.fic-q", {}, c.quoi,
                    c.aQui ? el("span.fic-a", {}, O.poste(c.aQui).nom) : null),
                  el("span.fic-x", {}, c.cout));
              }))
          : el("div.fi-ok", {}, "Fiche complète. Ce pack peut être montré sans risque."),

        !VAULT.categoriesPossibles(s).length
          ? el("div.fi-cat", {},
              el("span.fic-q", {}, (VAULT.clientDe(s.marque) || {}).nom
                + " n'a aucune catégorie de produit déclarée"),
              el("span.fic-x", {}, "Les catégories appartiennent au client : « Boîte » et "
                + "« Sachet » chez un pâtissier n'ont rien à voir avec « EVAP » et « UHT ». "
                + "Tant qu'aucune n'existe, ce champ ne peut rien proposer."),
              el("button.b.nu", { type: "button",
                onclick: function () { nouvelleCategorie(s, m, hote); } },
                "+ déclarer une catégorie"))
          : null,

        el("div.fi-champs", {}, VAULT.FICHE.map(function (c) {
          var v = s[c.cle];
          var vide = Array.isArray(v) ? !v.length : (v === undefined || v === null || String(v).trim() === "");
          var aMoi = !c.poste || c.poste === MAISON.titulaire;
          return el("button.ch-e" + (vide ? ".vide" : "") + (aMoi ? "" : ".autrui"),
            { type: "button", onclick: function () { editerFiche(s, c, m, hote, voisins); } },
            el("span.che-n", {}, c.nom,
              aMoi ? null : el("span.che-p", {}, O.poste(c.poste).nom)),
            el("span.che-v", {}, vide
              ? (aMoi ? (c.aide || "non renseigné") : "à réclamer — " + (c.aide || ""))
              : Array.isArray(v) ? v.join("  ·  ") : String(v)));
        })),

        /* Les marchés qui le vendent. C'est ce champ qui empêche de le montrer
         * là où il n'existe pas. */
        el("div.fi-b", {},
          el("div.fib-t", {}, "Distribué sur",
            el("span", {}, dist.length + (dist.length > 1 ? " marchés" : " marché")
              + "  ·  " + (VAULT.clientDe(s.marque) || {}).nom + " en sert "
              + VAULT.marchesPossibles(s).length)),
          el("div.fi-mk", {}, VAULT.marchesPossibles(s).map(function (mk) {
            var ici = (s.marches || []).indexOf(mk.id) !== -1;
            return el("button.fimk" + (ici ? ".ici" : ""), { type: "button",
              onclick: function () {
                s.marches = s.marches || [];
                var i = s.marches.indexOf(mk.id);
                if (i === -1) s.marches.push(mk.id); else s.marches.splice(i, 1);
                DEPOT.enregistrer(); PANNEAU.fermer(); fiche(s, m, hote);
              } }, mk.code);
          }))),

        /* Où il est montré — la relation que le modèle réclame. */
        el("div.fi-b", {},
          el("div.fib-t", {}, "Montré sur",
            el("span", {}, usage.length
              ? usage.length + (usage.length > 1 ? " livrables" : " livrable")
              : "aucun livrable")),
          usage.length
            ? el("div.fi-u", {}, usage.slice(0, 12).map(function (x) {
                var hors = x.marche && dist.length
                  && !dist.some(function (d) { return d.id === x.marche.id; });
                return el("div.fiu" + (hors ? ".hors" : ""), {},
                  el("span.fiu-n", {}, x.livrable.nom),
                  el("span.fiu-m", {}, x.projet.ref
                    + (x.marche ? "  ·  " + x.marche.code : "")
                    + (hors ? "  ·  non distribué ici" : "")));
              }))
            : el("p.rien", {}, "Aucun livrable ne le déclare. Tant que les livrables ne "
                + "disent pas quels packs elles montrent, on ne peut pas vérifier "
                + "qu'un SKU n'apparaît pas là où il n'est pas vendu.")),

        el("div.fi-g", {},
          IMAGE.bouton(s, function () { DEPOT.enregistrer(); PANNEAU.fermer(); fiche(s, m, hote); }),
          el("button.b", { type: "button", onclick: function () { archiverPack(s, m, hote); } },
            "Archiver ce pack")),

        el("div.fi-f", {},
          el("span.fif-l", {}, "fichier de production"),
          el("span.fif-v", {}, s.production || "aucun"),
          s.espace ? el("span.fif-l", {}, "espace") : null,
          s.espace ? el("span.fif-v" + (s.espace === "CMYK" ? ".alerte" : ""), {}, s.espace) : null)
      );
    }

    PANNEAU.ouvrir(s.nom, (m ? m.nom + "  ·  " : "") + "fiche pack", corps());
  }


  /* On n'efface pas : on archive, avec le motif. C'est la règle du produit —
   * l'information ne se perd pas, elle sort du chemin. */

  /* Déclarer une catégorie pour le client. Elle vaudra pour toutes ses marques
   * et tous ses packs — c'est une donnée de portefeuille, pas de pack. */
  function nouvelleCategorie(s, m, hote) {
    var c = VAULT.clientDe(s.marque);
    if (!c) { AVIS.refus("Ce pack n'est rattaché à aucun client."); return; }
    var cle = el("input", { type: "text", placeholder: "IMP, BOITE, SACHET…" });
    var nom = el("input", { type: "text", placeholder: "Ce que ça veut dire, en clair" });
    PANNEAU.ouvrir("Déclarer une catégorie", c.nom, el("div", {},
      UI.banniere("", "Elle vaudra pour toutes les marques de " + c.nom
        + " et tous leurs packs. C'est une donnée de portefeuille, pas de pack."),
      el("div.form", {},
        el("div.champ", {}, el("label", {}, "Code"), cle),
        el("div.champ", {}, el("label", {}, "Nom lisible"), nom)),
      el("div.form-actions", {},
        el("button.b.or", { type: "button", onclick: function () {
          var k = cle.value.trim().toUpperCase();
          if (!k) { AVIS.refus("Une catégorie sans code ne se retrouve pas."); return; }
          if (!VAULT.ajouterCategorie(c.id, k, nom.value.trim() || null)) {
            AVIS.refus("Cette catégorie existe déjà chez " + c.nom + "."); return;
          }
          DEPOT.enregistrer(); PANNEAU.fermer(); rendre(hote); fiche(s, m, hote);
        } }, "Déclarer"),
        el("button.b.nu", { type: "button",
          onclick: function () { PANNEAU.fermer(); fiche(s, m, hote); } }, "Annuler"))
    ));
    setTimeout(function () { cle.focus(); }, 40);
  }

  function archiverPack(s, m, hote) {
    var champ = el("input", { type: "text",
      placeholder: "Pourquoi il sort du catalogue — format arrêté, promo terminée…" });
    PANNEAU.ouvrir("Archiver « " + s.nom + " »", m ? m.nom : "", el("div", {},
      UI.banniere("", "Le pack sort du catalogue et n'est plus proposé aux campagnes. "
        + "Il reste à la base : les campagnes passées qui le montrent gardent leur trace, "
        + "et il se remet au catalogue d'un geste."),
      VAULT.usage(s.id).length
        ? el("div.prix", {}, el("span.signe", {}, "⚠"),
            VAULT.usage(s.id).length + " livrables le montrent encore. Elles ne changent pas — "
            + "mais plus personne ne pourra en ajouter.")
        : null,
      el("div.form", {}, el("div.champ", {}, el("label", {}, "Motif"), champ)),
      el("div.form-actions", {},
        el("button.b.or", { type: "button", onclick: function () {
          VAULT.archiver(s.id, champ.value.trim() || null);
          DEPOT.enregistrer(); PANNEAU.fermer(); rendre(hote);
          AVIS.fait("« " + s.nom + " » est archivé. Il reste à la base.");
        } }, "Archiver"),
        el("button.b.nu", { type: "button", onclick: function () { PANNEAU.fermer(); fiche(s, m, hote, liste); } },
          "Annuler"))
    ));
    setTimeout(function () { champ.focus(); }, 40);
  }

  function editerFiche(s, c, m, hote, liste) {
    var aMoi = !c.poste || c.poste === MAISON.titulaire;
    var f = FORM.rendre([c], s, {});
    PANNEAU.ouvrir(c.nom, s.nom, el("div", {},
      c.aide ? el("p.ch-aide", {}, c.aide) : null,
      /* Un champ qui appartient au client ne se devine pas : on le réclame. */
      !aMoi
        ? el("div.form-actions", { style: { "margin-bottom": ".8rem" } },
            el("button.b", { type: "button", onclick: function () {
              PANNEAU.fermer();
              RENVOI.ouvrir({ quoi: c.nom + " du pack « " + s.nom + " »" });
            } }, "Le réclamer à " + O.poste(c.poste).nom))
        : null,
      f.noeud,
      el("div.form-actions", {},
        el("button.b.or", { type: "button", onclick: function () {
          VAULT.ecrireSku(s.id, c.cle, f.valeurs()[c.cle]);
          DEPOT.enregistrer(); PANNEAU.fermer(); rendre(hote); fiche(s, m, hote, liste);
        } }, "Enregistrer"),
        el("button.b.nu", { type: "button", onclick: function () { PANNEAU.fermer(); fiche(s, m, hote, liste); } },
          "Annuler"))
    ));
  }

  /* Écrire au niveau où l'on est. Un champ posé sur l'ombrelle vaut pour toutes
   * ses marques ; posé sur la gamme, il ne vaut que là. */
  function editer(n, c, hote) {
    var ref = VAULT.reference(n.type, n.id, c.cle);
    var plateforme = VAULT.plateforme(n.type, n.id);
    if (ref || plateforme) {
      var lien = ref ? ref.marque.url : plateforme.url;
      PANNEAU.ouvrir(c.nom, "Référence de marque", el("div", {},
        el("p", {}, "Cette référence est lue dans la plateforme de marque. La modifier à cet endroit alimente les campagnes qui l'utilisent."),
        lien ? el("a.b.or", { href: lien }, "Ouvrir la plateforme de marque") : el("p", {}, "Le rattachement de cette marque reste à vérifier."),
        el("button.b.nu", { type: "button", onclick: PANNEAU.fermer }, "Fermer")));
      return;
    }
    var v = VAULT.vaultDe(n.type, n.id) || {};
    var h = VAULT.herite(n.type, n.id, c.cle);
    var f = FORM.rendre([c], v, {});
    var par = VAULT.parent(n.type, n.id);

    PANNEAU.ouvrir(c.nom, VAULT.nomDe(n.type, n.id) + "  ·  " + RANGS[n.type].toLowerCase(),
      el("div", {},
        el("p.ch-aide", {}, "Ce champ vaut pour ce niveau et tout ce qui en descend. "
          + "Ce qui n'est vrai que cette saison reste dans la campagne."),
        !h.propre && h.valeur && h.source
          ? el("div.prix", {}, el("span.signe", {}, "◐"),
              "Hérité de " + h.source.nom + " : « "
              + (Array.isArray(h.valeur) ? h.valeur.join(", ") : String(h.valeur)).slice(0, 90)
              + " ». L'écrire ici le spécialise pour " + VAULT.nomDe(n.type, n.id) + ".")
          : null,
        VAULT.inference(n.type, n.id, c.cle)
          ? el("div.prix", {}, el("span.signe", {}, "◐"),
              "Inféré — " + (VAULT.inference(n.type, n.id, c.cle).pourquoi || "motif non écrit")
              + " Enregistrer une autre valeur le fait passer au reçu ; contresigner le garde tel quel.")
          : null,
        f.noeud,
        el("div.form-actions", {},
          VAULT.inference(n.type, n.id, c.cle)
            ? el("button.b", { type: "button", onclick: function () {
                VAULT.contresigner(n.type, n.id, c.cle);
                DEPOT.enregistrer(); PANNEAU.fermer(); rendre(hote);
              } }, "Contresigner")
            : null,
          el("button.b.or", { type: "button", onclick: function () {
            VAULT.ecrireNiveau(n.type, n.id, c.cle, f.valeurs()[c.cle]);
            DEPOT.enregistrer(); PANNEAU.fermer(); rendre(hote);
          } }, "Enregistrer"),
          h.propre && par
            ? el("button.b", { type: "button", onclick: function () {
                /* Renoncer à sa version : le niveau redevient ce que dit le parent. */
                VAULT.ecrireNiveau(n.type, n.id, c.cle, Array.isArray(h.valeur) ? [] : "");
                DEPOT.enregistrer(); PANNEAU.fermer(); rendre(hote);
              } }, "Reprendre celui de " + VAULT.nomDe(par.type, par.id))
            : null,
          el("button.b.nu", { type: "button", onclick: PANNEAU.fermer }, "Annuler"))
      ));
  }

  /* Le dossier d'une seule marque, sans l'arbre autour.
   *
   * Il vivait dans « La maison », derrière un arbre à trois niveaux — c'est-
   * à-dire dans un écran de réglages, pendant que le travail de la même
   * marque vivait dans « Les dossiers ». On réglait la plateforme d'un côté
   * et on jugeait ses pistes de l'autre, sans passage.
   *
   * Il est rendu là où l'on travaille désormais. « La maison » garde ce qui
   * est vraiment du référentiel : quelles marques existent, l'arbre des
   * ombrelles, et ce qui manque à l'échelle du portefeuille. */
  function dossierDeMarque(marqueId, redessiner) {
    var m = DEPOT.trouve("marques", marqueId);
    if (!m) return null;
    return el("div.mqv-dossier-projet", {},
      el("p.mqv-vers", {}, el("a", { href: adresseDe("marque", marqueId) }, "Ouvrir la page de la marque →")),
      dossier({ type: "marque", id: marqueId, nom: m.nom }, { redessiner: redessiner }));
  }

  return { rendre: rendre, page: page, dossierDeMarque: dossierDeMarque };
})();
