/* vue-asset.js — l'écran de validation d'un asset.
 *
 * C'est l'écran le plus utilisé de tous, et il n'existait pas comme tel : une
 * livrable se jugeait dans un panneau à onglets où l'image était un détail.
 *
 * Ici il n'y a qu'une question — ce qui doit être posé l'est-il ? — et quatre
 * cases : l'asset, le BAT, la simulation, la mise en situation. Une case vide
 * n'est pas un trou : elle porte le brief de ce qu'on attend. Une case pleine
 * montre la version précédente et ce que le client en a dit.
 */

window.VUE_ASSET = (function () {
  var el = O.el;

  function ouvrir(p, l, rafraichir, mode) {
    onglet = mode || "poser";
    function apres() { PANNEAU.fermer(); ouvrir(p, l, rafraichir, onglet); if (rafraichir) rafraichir(); }
    PANNEAU.ouvrir(KV.titre(l), "V" + (l.version || 1), rendre(p, l, apres));
    DEPOT.lu("livrables", l.id);
  }

  /* Les vues d’un livrable séparent la création, son verdict et sa remise. */
  var ONGLETS = [
    { cle: "poser", nom: "Visuels et fichiers" },
    { cle: "juger", nom: "Critères et décision" },
    { cle: "origine", nom: "Versions et dépendances" },
    { cle: "remise", nom: "BAT et remise" },
  ];
  var onglet = "poser";
  /* La pièce dont le bloc des retours s'ouvre au prochain dessin, une fois. */
  var retoursOuverts = null;
  function retoursAOuvrir(l) {
    if (retoursOuverts !== l.id) return null;
    retoursOuverts = null;
    return true;
  }

  /* La page de pièce à l'écran. Un envoi long (un film de 150 Mo) peut finir
   * après qu'on a changé d'onglet, de « Visuels et fichiers » à « Critères
   * et décision » : la page d'où il est parti n'est plus à l'écran. Elle ne
   * se redessine pas, et ne mène nulle part ; c'est celle qu'on regarde qui
   * se redessine, si elle montre la même pièce, en suivant la version comme
   * elle le fait d'ordinaire. */
  var affichee = null;

  function page(p, l, apres, modeInitial, numero) {
    var mode = ONGLETS.some(function (x) { return x.cle === modeInitial; }) ? modeInitial : "poser";
    var zone = el("div.asset-page");
    function rafraichir() {
      if (zone.isConnected === false) {
        if (affichee && affichee.zone !== zone && affichee.l === l.id && affichee.zone.isConnected) affichee.rafraichir();
        return;
      }
      var reprendreFocus = zone.contains(document.activeElement);
      dessiner();
      if (reprendreFocus) {
        var cible = zone.querySelector(".rvp-action, .remise-suivi > button.b.or")
          || zone.querySelector(".rvp-etat, .remise-tete h3")
          || zone.querySelector(".onglet[aria-current]");
        if (cible) { if (cible.tabIndex < 0) cible.tabIndex = -1; cible.focus(); }
      }
      if (apres) apres();
    }
    affichee = { zone: zone, l: l.id, rafraichir: rafraichir };
    /* Ouverte sur la version en cours, la page la suit : un fichier déposé
     * comme V2 depuis la V1 mène à la V2, pas à l'historique de la V1 ; une
     * V2 ouverte par « Nouvelle version », pas encore soumise, aussi. Un
     * lien vers une version passée, lui, reste sur elle. */
    var suivre = null;
    function lien(cle, version) {
      if (version === undefined) version = numero;
      return "#/projets/" + encodeURIComponent(p.id) + "/livrables/" + encodeURIComponent(l.id)
        + "/" + cle + (version ? "/" + encodeURIComponent(version) : "");
    }
    function dessiner() {
      var projet = DEPOT.trouve("projets", p.id);
      var livrable = projet && (projet.livrables || []).find(function (x) { return x.id === l.id; });
      O.vider(zone);
      if (!livrable) { zone.appendChild(vide("Ce livrable n’est plus au dossier.")); return; }
      var courante = REMISE.versionCourante(livrable);
      var actuelle = VERSIONS.numero(livrable);
      if (suivre === null) suivre = !!numero && String(actuelle) === String(numero);
      if (suivre && String(actuelle) !== String(numero) && APP.remplacerVue) {
        APP.remplacerVue(lien(mode, actuelle));
        return;
      }
      var historique = numero && String(actuelle) !== String(numero)
        && (!courante || String(courante.numero) !== String(numero));
      zone.appendChild(historique ? archive(projet, livrable, numero, lien)
        : mode === "juger" ? revue(projet, livrable, courante, lien, rafraichir)
        : mode === "remise" ? remise(projet, livrable, lien, rafraichir)
        : rendre(projet, livrable, rafraichir, mode, lien));
    }
    dessiner();
    return zone;
  }

  function ongletLien(lien, mode, classe, nom, version) {
    var href = lien(mode, version);
    return el("a." + classe, { href: href, onclick: function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button > 0 || !APP.remplacerVue) return;
      e.preventDefault(); APP.remplacerVue(href);
    } }, nom);
  }

  /* `ailleurs` : un autre onglet a écrit la validation de cette version, que
   * la base de cette page n'a pas encore. L'étiquette dit « Validé », comme
   * la ligne d'à côté, et pas « À examiner ». */
  function etatVerdict(v, enCours, ailleurs) {
    if (enCours) return UI.eti("Validation en cours", "vert");
    if (ailleurs) return UI.eti(MAISON.verdicts.find(function (x) { return x.cle === "approuve"; }).nom, "vert");
    var def = v && MAISON.verdicts.find(function (x) { return x.cle === v.verdict; });
    var ton = v && v.verdict === "approuve" ? "vert" : "attente";
    return def ? UI.eti(def.nom, ton) : v && v.verdict ? UI.eti("Décision enregistrée", "terne") : UI.eti("À examiner", "attente");
  }

  function mediaRevue(objet, nom) {
    var source = IMAGE.source(objet);
    if (!source) return el("p.rvp-visuel-vide", {}, "Aucun aperçu de cette version");
    var medium = IMAGE.media(Object.assign({}, objet, { nom: nom,
      vignette: IMAGE.estVideo(source) ? objet.vignette : source }), "planche");
    var image = medium.querySelector("img");
    if (image) image.addEventListener("error", function () {
      medium.replaceWith(el("p.rvp-visuel-vide", {}, "L’aperçu est indisponible."));
    }, { once: true });
    return medium;
  }

  /* La loupe posée sur l'image en cachait le coin bas à droite : celui où une
   * affiche porte sa signature ou son logo. Rien de l'interface ne se pose
   * plus sur la création : l'image s'agrandit d'un clic, et le bouton
   * « Agrandir le visuel » vit dans la barre des gestes, sous la décision. */
  function zoomable(objet) {
    var source = IMAGE.source(objet);
    return !!source && !IMAGE.estVideo(source);
  }

  function agrandir(objet, nom) {
    return function () { PANNEAU.ouvrir("Aperçu du visuel", nom, el("div.rvp-zoom", {}, mediaRevue(objet, nom))); };
  }

  function toile(objet, nom) {
    if (!zoomable(objet)) return el("figure.rvp-toile", {}, mediaRevue(objet, nom));
    var ouvrir = agrandir(objet, nom);
    return el("figure.rvp-toile.rvp-zoomable", { title: "Agrandir le visuel", onclick: function (e) {
      if (e.currentTarget.querySelector("img")) ouvrir();
    } }, mediaRevue(objet, nom));
  }

  /* Un document de la version : il s'ouvre s'il a une adresse (un lien
   * https, une photo ou un PDF que La Barre sert), et le mot qui l'accompagne
   * se lit à côté ; une déclaration dit ses mots. Les anciens chemins locaux
   * restent lisibles, sans lien.
   *
   * Un BAT porte le nom du fichier envoyé (« IMG-20261126-WA0012.jpg ») :
   * rien ne disait que c'était le BAT. Il se nomme « BAT · », le nom du
   * fichier en second. Posé à son étage puis complété d'une pièce jointe, il
   * a deux adresses : la seconde s'ouvre aussi. Un nom qui commence déjà
   * par BAT (« BAT-imprimeur.pdf », « BAT_imprimeur.pdf », « BATv2.pdf »)
   * ne le redit pas ; « Bateau.jpg », si. */
  function dossier(f) {
    var nom = f.nom || "Document";
    if (f.type === "bat" && !/^BAT(?=$|[^a-zà-ÿ]|v\d)/i.test(nom)) nom = "BAT · " + nom;
    var preuve = REMISE.preuveValide(f.preuve);
    var lien = REMISE.preuveValide({ type: "lien", url: f.emplacement });
    var adresse = lien ? lien.url : REMISE.fichierServi(f.emplacement);
    var jointe = preuve && preuve.type === "lien" ? preuve.url : preuve && preuve.type === "fichier" ? preuve.chemin : null;
    if (!adresse) { adresse = jointe; jointe = null; }
    if (jointe === adresse) jointe = null;
    function ancre(url, texte) {
      return el("a", { href: url, target: "_blank", rel: /^https:/.test(url) ? "noopener noreferrer" : "noopener" }, texte);
    }
    /* Les guillemets citent quelqu'un ; la phrase que l'outil écrit du moyen
     * d'envoi se lit telle quelle (REMISE.ditParLOutil). */
    var outil = preuve && REMISE.ditParLOutil(preuve.texte);
    if (adresse) return [ancre(adresse, nom), jointe ? [" · ", ancre(jointe, "pièce jointe")] : null,
      preuve && preuve.texte && !outil ? " · « " + preuve.texte + " »" : null];
    if (preuve) return el("span", {}, nom + " · " + (!preuve.texte ? "déclaré, sans pièce jointe"
      : outil ? preuve.texte : "déclaré : « " + preuve.texte + " »"));
    return el("span", {}, nom);
  }

  /* Les fichiers posés pendant une version, d'après le numéro reçu au
   * dépôt. Avant que La Barre garde chaque visuel, le fichier corrigé de la
   * V2 se posait pendant la V1 : il porte le numéro 1, mais c'est la V2 qui
   * le montre. La liste le dit, au lieu de contredire le visuel affiché. */
  function fichiersRevue(l, numero) {
    var docs = (l.fichiers || []).filter(function (f) { return Number(f.version || 1) === Number(numero); });
    if (!docs.length) return null;
    var montre = {};
    VERSIONS.numeros(l).forEach(function (n) {
      var v = VERSIONS.visuelDe(l, n);
      if (!v.absent) [v.vignette, v.review].forEach(function (c) {
        if (!c) return;
        if (!Object.prototype.hasOwnProperty.call(montre, c)) montre[c] = [];
        montre[c].push(n);
      });
    });
    return el("ul.rvp-docs", {}, docs.map(function (f) {
      var vs = f.type === "asset" && Object.prototype.hasOwnProperty.call(montre, f.emplacement) ? montre[f.emplacement] : [];
      var ailleurs = vs.length && vs.indexOf(Number(numero)) === -1 ? vs[0] : null;
      return el("li", {}, dossier(f), ailleurs ? " · visuel de la\u00a0V" + ailleurs : null);
    }));
  }

  function titreFichiers(numero) { return "Fichiers déposés pendant la\u00a0V" + numero; }

  /* Le visuel d'une version, ou ce qu'on en sait : une version écrite avant
   * que La Barre garde chaque visuel le dit, avec la date. */
  function visuelVersion(l, numero, titre) {
    var v = VERSIONS.visuelDe(l, numero);
    return v.absent ? el("figure.rvp-toile", {}, el("p.rvp-visuel-vide", {}, VERSIONS.texteAbsent(v))) : toile(v, titre);
  }

  /* Le fichier posé après la décision de la version en cours, dans l'ancien
   * flux : il n'est pas le sien, il attend la suivante. */
  function attenteDe(v) {
    return "Un fichier posé après la décision attend de devenir la\u00a0V" + v.attend + "\u00a0: «\u00a0Soumettre une version\u00a0» le présentera.";
  }

  function archive(p, l, numero, lien) {
    var versions = (l.versions || []).filter(function (v) { return String(v.n || v.numero) === String(numero); });
    versions.reverse();
    var ancienne = versions.find(function (v) { return v.verdict; }) || versions[0];
    var ouverture = ongletLien(lien, "juger", "b.rvp-action", "Voir le livrable actuel", null);
    var suite = VERSIONS.suivante(l, numero);
    var comparer = suite ? COMPARER.bouton(p, l, numero, suite.numero, "Comparer avec la\u00a0V" + suite.numero, "b.rvp-comparer") : null;
    if (!ancienne) return el("section.rvp-archive", {}, el("h2", {}, "Version introuvable"), ouverture);
    var motive = versions.find(function (v) { return v.close_le && v.motif; });
    var laissee = VERSIONS.laissee(l, numero);
    var documents = fichiersRevue(l, numero);
    var preuves = (p.preuvesRemise || []).filter(function (r) {
      return r && r.preuve && (r.pieces || []).some(function (x) { return x.id === l.id && String(x.version) === String(numero); });
    });
    return el("section.rvp-archive", {},
      el("h2", {}, "Version " + numero + " · historique"),
      el("div.rvp-plan", {},
        visuelVersion(l, numero, KV.titre(l) + " — V" + numero),
        el("div.rvp-pupitre", {}, ancienne.verdict ? etatVerdict(ancienne)
          : el("p", {}, laissee ? "Sans décision\u00a0: la\u00a0V" + laissee + " a été déposée avant que la\u00a0V" + numero + " soit jugée."
            : "Aucune décision enregistrée."),
          ancienne.juge_le ? el("p.rvp-meta", {}, O.joli(ancienne.juge_le, true)) : null,
          ancienne.motif ? el("p", {}, O.typo(ancienne.motif)) : null,
          comparer, ouverture)),
      documents ? el("details", { open: true }, el("summary", {}, titreFichiers(numero)), documents) : null,
      preuves.length ? el("details", {}, el("summary", {}, "Justificatifs de remise de la V" + numero),
        el("ul.rvp-docs", {}, preuves.map(function (r) {
          return el("li", {}, dossier({ nom: r.preuve.nom, preuve: r.preuve }), " · ", r.id, " · ", O.joli(r.remis_le));
        }))) : null,
      motive && motive !== ancienne ? el("p.rvp-meta", {}, "Motif du passage à la version suivante « " + O.typo(motive.motif) + " »") : null);
  }

  function revue(p, l, version, lien, apres) {
    var v = version && version.objet;
    var numero = version ? version.numero : l.version || 1;
    var verdict = v && v.verdict;
    var lecture = !v || l.annule || p.fusionne || (window.CLOTURE && CLOTURE.est(p));
    var marche = l.marche && DEPOT.trouve("marches", l.marche);
    var b = p.sections.bigidea || {};
    var critere = (b.criteres || []).find(Boolean) || (REGLES.grille("livrable", l)[0] || {}).texte;
    var enCours = !lecture && !verdict && VUE_LIVRABLE.validationEnCours(l);
    var ailleurs = !lecture && !verdict && !enCours && VUE_LIVRABLE.valideeAilleurs(l, numero);
    var action = !lecture && !verdict ? VUE_LIVRABLE.decider(p, l, apres)
      : !lecture && verdict === "approuve" ? ongletLien(lien, "remise", "b.or.rvp-action", "Suivre le BAT et la remise") : null;
    var historique = VERSIONS.numeros(l).filter(function (n) { return n < Number(numero); }).reverse();
    var avant = VERSIONS.precedente(l, numero);
    var demande = avant && avant.decision && /^(retour|reserve)$/.test(avant.decision.verdict) && avant.decision.motif
      ? el("p.rvp-demande", {}, el("b", {}, nomVerdict(avant.decision.verdict) + " sur la\u00a0V" + avant.numero + "\u00a0: "),
          "«\u00a0" + O.typo(avant.decision.motif) + "\u00a0»")
      : null;
    var comparer = avant ? COMPARER.bouton(p, l, avant.numero, numero, "Comparer avec la\u00a0V" + avant.numero, "b.rvp-comparer") : null;
    /* Soumise sans nouveau fichier, la version montre le visuel de celle
     * d'avant : rien à comparer, et le dire, pour ne pas valider une V2
     * identique à la V1 sans s'en apercevoir. Pas quand le visuel de l'une
     * des deux a été déduit d'une image déposée sans date (avant que La
     * Barre garde chaque visuel) : il peut être déjà celui de la V2. */
    var meme = avant && !comparer && VERSIONS.memeQue(l, numero) ? el("p.rvp-meme", {}, memeVisuel(avant.numero)) : null;
    /* La version en cours, jugée, dont la pièce montre un fichier posé après
     * sa décision (l'ancien flux) : l'écran montre ce qui a été jugé, et dit
     * ce qui attend. */
    var propre = verdict && String(numero) === String(VERSIONS.numero(l)) ? VERSIONS.visuelDe(l, numero) : null;
    var attend = propre && propre.attend ? propre : null;
    var retours = retoursClient(p, l, apres, lecture, numero);
    var ouvrirRetours = retoursAOuvrir(l);
    var envoi = envoyerAuClient(p, l, apres, numero);
    var documents = fichiersRevue(l, numero);
    var annotation = !lecture && IMAGE.source(l) ? el("button.b.nu", { type: "button",
      onclick: function () { ANNOT.ouvrir(p, l, apres, numero); } }, "Annoter le visuel") : null;
    var titre = KV.titre(l) + " — V" + numero;
    var zoom = zoomable(l) ? el("button.b.nu", { type: "button", onclick: agrandir(l, titre) }, "Agrandir le visuel") : null;
    return el("div.rvp", {},
      el("div.rvp-plan", {},
        attend ? visuelVersion(l, numero, titre) : toile(l, titre),
        el("div.rvp-pupitre", {},
          el("div.rvp-portee", {},
            el("p.rvp-meta", {}, (marche ? marche.nom : "Marché non renseigné") + " · V" + numero),
            el("div.rvp-etat", { tabindex: "-1" }, verdict || !lecture ? etatVerdict(v, enCours, ailleurs)
              : UI.eti(v ? "Consultation" : "Version à soumettre", "terne"))),
          /* Ce qui avait été demandé, et de quoi le vérifier, avant de
           * décider : au-dessus des boutons, pas sous le pli. */
          demande || comparer || meme ? el("div.rvp-avant", {}, demande, comparer, meme) : null,
          attend && !attend.absent ? el("p.rvp-meme", {}, attenteDe(attend)) : null,
          !verdict && critere ? el("p.rvp-critere", {}, critere) : null,
          action,
          verdict && v.motif ? el("p.rvp-motif", {}, O.typo(v.motif)) : null,
          !lecture && verdict ? VUE_LIVRABLE.changerDecision(p, l, version, apres) : null)),
      el("div.rvp-annexes", {},
        horsEcart(p, l, apres, lecture),
        !lecture && !verdict ? el("details", {}, el("summary", {}, "Critères et contrôles"), VUE_LIVRABLE.controles(p, l)) : null,
        retours ? el("details", { open: ouvrirRetours }, el("summary", {}, "Retours et annotations"), retours) : null,
        envoi,
        documents ? el("details", {}, el("summary", {}, titreFichiers(numero)), documents) : null,
        historique.length ? el("details", {}, el("summary", {}, "Versions précédentes"),
          el("ul.rvp-docs", {}, historique.map(function (n) {
            var d = VERSIONS.decisionDe(l, n);
            return el("li", {}, ongletLien(lien, "juger", "rvp-lien", "Version " + n, n),
              d ? " · " + nomVerdict(d.verdict) + (d.juge_le ? " · " + O.joli(d.juge_le, true) : "") : null);
          }))) : null,
        el("nav.rvp-liens", { "aria-label": "Autres actions du livrable" }, zoom, annotation,
          ongletLien(lien, "poser", "b.nu", "Visuels et fichiers"),
          ongletLien(lien, "origine", "b.nu", "Versions et dépendances"))));
  }

  function remise(p, l, lien, apres) {
    return el("div.rvp.rvp-remise", {}, REMISE.suiviPiece(p, l, apres),
      el("nav.rvp-liens", { "aria-label": "Autres vues du livrable" },
        ongletLien(lien, "juger", "b.nu", "Revoir la décision"),
        ongletLien(lien, "poser", "b.nu", "Visuels et fichiers")));
  }

  function rendre(p, l, apres, mode, lien) {
    var courant = mode || onglet;
    function choisir(c) { onglet = c; apres(); }
    function naviguer(cle) {
      return function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button > 0 || !APP.remplacerVue) return;
        e.preventDefault();
        APP.remplacerVue(lien(cle));
      };
    }
    /* Après un retour enregistré : l'onglet de la décision, son bloc de
     * retours ouvert. */
    function voirRetours() {
      retoursOuverts = l.id;
      if (lien && APP.remplacerVue) APP.remplacerVue(lien("juger")); else choisir("juger");
    }
    var navigation = lien ? el("nav.onglets", { "aria-label": "Vues du livrable" }, ONGLETS.map(function (o) {
      return el("a.onglet", { href: lien(o.cle), onclick: naviguer(o.cle), "aria-current": o.cle === courant ? "page" : null }, o.nom);
    })) : UI.onglets(ONGLETS, courant, choisir);
    var retours = courant === "juger" ? retoursClient(p, l, apres) : null;
    var ouvrirRetours = courant === "juger" ? retoursAOuvrir(l) : null;
    return el("div.as" + (courant === "juger" ? ".as-revue" : ""), {},
      entete(p, l, !!lien),
      horsEcart(p, l, apres),
      courant === "poser" ? bande(p, l, apres, voirRetours) : null,
      navigation,
      el("div", { style: { "margin-top": "1rem" } },
        courant === "poser" ? el("div", {}, cases(p, l, apres), packsMontres(p, l, apres), MOCKUP.bloc(p, l, apres))
          : courant === "juger" ? el("div", {}, VUE_LIVRABLE.criteres(p, l, apres, true),
              retours ? el("details", { open: ouvrirRetours }, el("summary", {}, "Retours client"), retours) : null,
              envoyerAuClient(p, l, apres),
              REMISE.etatPiece(l).cle !== "validation" ? (lien
                ? el("a.b.or", { href: lien("remise"), onclick: naviguer("remise") }, "Suivre le BAT et la remise")
                : el("button.b.or", { type: "button", onclick: function () { choisir("remise"); } }, "Suivre le BAT et la remise")) : null)
          : courant === "remise" ? REMISE.suiviPiece(p, l, apres)
          : el("div", {}, precedente(p, l, lien) || vide("Une seule version : rien n'a encore été repris."),
              VUE_LIVRABLE.dependances(p, l, apres))),
      courant === "poser" ? gestes(p, l, apres) : null
    );
  }

  function vide(t) { return el("p.rien", {}, t); }

  /* Ce qu'on voit avant de juger : le livrable, son niveau, son marché, son état.
   * Sur la page, le code est déjà en surtitre : la ligne d'infos ne le redit pas. */
  function entete(p, l, surPage) {
    var m = DEPOT.trouve("marches", l.marche);
    var s = DEPOT.trouve("supports", l.support);
    var resp = l.responsable ? DEPOT.trouve("personnes", l.responsable) : null;
    var piste = (p.sections.pistes || []).filter(function (x) { return x.id === l.pisteId; })[0];
    var pr = window.PRIORITE && piste ? PRIORITE.def(PRIORITE.etat(piste)) : null;

    return el("div.as-tete", {},
      el("div.ast-v", {}, IMAGE.vignette(l, "planche")),
      el("div.ast-c", {},
        el("div.ast-n", {}, KV.titre(l)),
        el("div.ast-m", {},
          !surPage && KV.surtitre(l) ? el("span", {}, KV.surtitre(l)) : null,
          UI.eti(KV.NIVEAUX[KV.niveau(l)].nom, "terne"),
          m ? el("span", {}, UI.drapeau(m), " ", m.nom) : null,
          s ? el("span", {}, s.nom) : null,
          el("span", {}, "V" + (l.version || 1)),
          pr ? UI.eti(pr.nom, pr.ton) : null),
        el("div.ast-r", {},
          resp ? UI.avatar(resp, 22) : UI.avatar(null, 22),
          el("span", {}, resp ? resp.nom : "Sans responsable"),
          piste ? el("span", {}, "piste « " + piste.titre + " »") : el("span.alerte", {}, "Hors piste")),
        original(l)
      ));
  }

  /* Le fichier original, dans l'export : il s'ouvre sur cette machine, il ne part
   * jamais en ligne (en ligne, l'image vient du proxy compressé). */
  function original(l) {
    var d = window.DISQUE ? DISQUE.depuisOrigine((l.releve || {}).origine_disque) : null;
    if (!d) return null;
    return el("div.ast-r.ast-o", {}, el("span", {}, "Original"),
      DISQUE.local
        ? [el("button.studio-lien", { type: "button", onclick: function () { DISQUE.ouvrir(d, false); } }, "Ouvrir"),
           el("button.studio-lien", { type: "button", onclick: function () { DISQUE.ouvrir(d, true); } }, "Dans le Finder")]
        : el("span", {}, "au disque de l'agence"));
  }

  /* Une adaptation qui change ce que son marché n'a pas prévu : elle se valide
   * comme les autres — rien ne la bloque —, et la question est posée en clair à
   * côté (ecarts-marche.js) : autoriser pour ce marché, ou faire corriger. */
  function horsEcart(p, l, apres, lecture) {
    var x = window.ECARTS_MARCHE ? ECARTS_MARCHE.etiquette(p, l) : null;
    if (!x) return null;
    if (lecture) return el("p.rvp-meta", {}, x.texte);
    /* Le bandeau est le bouton qui ouvre le choix : il le dit (« Décider › »),
     * sur téléphone aussi, où rien ne se survole. */
    return el("button.plc-hors.as-hors", { type: "button",
      onclick: function () { ECARTS_MARCHE.revoir(p, l, apres); } },
      el("span.plch-q", {}, x.texte),
      el("span.plch-x", {}, x.revue ? "Correction demandée : la décli revient à ce qui était prévu."
        : x.question),
      el("span.plch-a", {}, x.revue ? "Revoir" : "Décider", el("span", { "aria-hidden": "true" }, " ›")));
  }

  /* ————————————————————— La question ————————————————————— */

  function bande(p, l, apres, voirRetours) {
    return UI.recevabilite("Que manque-t-il pour produire\u00a0?",
      PRODUCTION.porte(p, l), null,
      [
        /* Poser, c'est choisir le fichier : le sélecteur s'ouvre tout de
         * suite. Décrire un fichier resté sur le Drive reste possible, en
         * second. */
        { nom: "Poser un fichier", fort: true, quand: function () { IMAGE.importer(l, apres); } },
        { nom: "Décrire un fichier sans le déposer", doux: true, quand: function () { PRODUCTION.ajouter(p, l, apres); } },
        { nom: "Enregistrer un retour", quand: function () { FEEDBACK.ouvrir(p.id, [l.id], apres, voirRetours); } },
        /* La réponse arrivée sur WhatsApp ou par courriel : collée telle quelle. */
        { nom: "Coller un message du client", doux: true, quand: function () { IMPORT_FIL.retours(p, l, apres); } },
        { nom: "Nouvelle version", doux: true, quand: function () {
            VERSION.nouvelle(l, l.nom, apres, { perime: function () { return KV.descendance(p, l.id); } });
          } },
      ]);
  }

  /* ————————————————————— La porte ————————————————————— */

  /* Quatre cases côte à côte disaient quatre choses égales et simultanées. Ce
   * n'en est pas une : c'est un passage, avec un ordre, et surtout une ligne
   * au-delà de laquelle on ne revient pas. Le BAT signé engage l'agence sur
   * l'erreur d'impression — ça ne peut pas avoir la même forme qu'une vignette
   * de présentation. On dessine donc la porte : les étages franchis se réduisent
   * à une ligne, celui où l'on est occupe la place, et ceux d'après sont fermés
   * en disant par quoi. */
  /* « Le BAT » est un acronyme : le passer en minuscules donne « le bat », qui
   * ne veut plus rien dire. On retire l'article, on ne touche pas au reste. */
  function nu(nom) { return String(nom).replace(/^(Le |La |L')/, ""); }
  function minuscule(nom) { return String(nom).charAt(0).toLowerCase() + String(nom).slice(1); }

  function cases(p, l, apres) {
    var piste = (p.sections.pistes || []).filter(function (x) { return x.id === l.pisteId; })[0];
    var retenue = piste && piste.statut === "retenue";

    /* Les étages, dans l'ordre de franchissement. Ce que le support ne demande
     * pas ne fait pas partie du passage — mais un fichier posé quand même y
     * reste : il existe, on ne l'efface pas de l'écran. */
    var tous = PRODUCTION.etages(l).sort(function (x, y) { return x.def.rang - y.def.rang; });
    var et = tous.filter(function (e) { return e.exige || e.n; });
    var horsSujet = tous.filter(function (e) { return !e.exige && !e.n; });

    /* Où je suis : le premier étage exigé qui n'est pas franchi. */
    var ici = -1;
    et.forEach(function (e, i) { if (ici === -1 && e.exige && !e.ok) ici = i; });

    return el("div.pt", {},
      cadre(p, l, piste, retenue, et, ici),
      el("div.pt-p", {}, et.map(function (e, i) {
        return el("div.pt-e", {},
          e.def.signable && !e.ok ? ligne() : null,
          i < ici || (!e.exige && e.n) ? franchi(p, l, e, apres)
            : i === ici ? ouvert(p, l, e, apres, retenue)
            : e.ok ? franchi(p, l, e, apres)
            : ferme(l, e, et[i - 1]));
      })),
      /* Énumérer quatre absences n'apprend rien. Ce qui compte, c'est ce que
       * le support épargne : un seul étage veut dire que rien ne part en
       * fabrication, donc que rien n'est irréversible. */
      horsSujet.length
        ? el("p.pt-hs", {}, et.filter(function (e) { return e.exige; }).length === 1
            ? "Une seule étape sur ce support : rien ne part en fabrication, "
              + "donc rien ne devient irréversible."
            : horsSujet.length === 1
              ? "Ce support ne demande pas de " + nu(horsSujet[0].def.nom) + "."
              : "Ce support n'en demande pas plus : ni "
                + horsSujet.map(function (e) { return nu(e.def.nom); }).join(", ni ") + ".")
        : null
    );
  }

  /* Le chambranle. Un livrable qui ne vient d'aucune piste arbitrée n'a pas de
   * porte à franchir : elle n'a pas de mur autour. */
  function cadre(p, l, piste, retenue, et, ici) {
    var exiges = et.filter(function (e) { return e.exige; });
    var faits = exiges.filter(function (e) { return e.ok; }).length;

    return el("div.pt-c" + (retenue ? "" : ".hors"), {},
      el("div.ptc-t", {}, "Avant le départ"),
      el("div.ptc-n", {}, faits + " sur " + exiges.length,
        el("span", {}, faits === exiges.length
          ? "tout est prêt : le livrable peut partir"
          : O.pluriel(exiges.length - faits, "étape reste à faire", "étapes restent à faire"))),
      retenue
        ? el("div.ptc-r", {}, "Sur la piste « " + piste.titre + " », arbitrée et retenue.")
        : el("div.ptc-r", {}, piste
            ? "La piste « " + piste.titre + " » n'a pas été arbitrée. Produire ici, "
              + "c'est parier — et si elle tombe, tout ce qui est posé tombe avec elle."
            : "Ce livrable n'est rattaché à aucune piste : elle ne vient de nulle part, "
              + "et rien ne dira pourquoi elle a été faite.")
    );
  }

  /* La ligne de non-retour, tracée en travers du passage juste avant l'étage
   * qui engage. C'est le seul endroit du produit où le coût est irréversible. */
  function ligne() {
    return el("div.pt-l", {},
      el("span.ptl-t", {}, "Au-delà de cette ligne, l'erreur est pour l'agence"),
      el("span.ptl-s", {}, "Un BAT signé part en fabrication — aucune correction sans tout refaire."));
  }

  /* Où est un fichier posé, dit sans chemin technique. Déposé sur ce
   * serveur, il s'ouvre (« assets/review/preuves/preuve-8onk82.pdf » ne
   * disait rien à personne) ; parti par un canal déclaré, il le dit ; posé
   * sans pouvoir être déposé (un .ai, un .psd), il n'est noté que par son
   * nom, comme le dit le suivi du BAT ; un BAT accordé de vive voix ou par
   * message n'a pas de fichier ; sinon, son emplacement tel qu'il a été
   * écrit (« Drive/Orvelle/KV.psd »). */
  function accordDeclare(f) {
    var x = REMISE.preuveValide(f.preuve);
    return !String(f.emplacement || "").trim() && !!x && x.type === "declaration";
  }

  function adresseServie(f) {
    var lieu = String(f.emplacement || "").trim();
    return REMISE.fichierServi(lieu)
      || (IMAGE.estVideo(lieu) && /^assets\/review\/[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/.test(lieu) && lieu.indexOf("..") === -1 ? lieu : null);
  }

  function lieuPose(f) {
    var lieu = String(f.emplacement || "").trim();
    if (adresseServie(f)) return "Déposé ici";
    if (lieu) return lieu;
    if (f.canal && REMISE.envoi(f.canal)) return REMISE.envoi(f.canal);
    if (/\.[a-z0-9]{2,5}$/i.test(String(f.nom || "").trim())) return "Noté par son nom, pas déposé ici";
    if (accordDeclare(f)) return "Accord déclaré, sans fichier";
    return "Emplacement non dit";
  }

  /* Un étage franchi n'a plus besoin de place : son fichier, son emplacement,
   * et de quoi le remplacer. */
  function franchi(p, l, e, apres) {
    return el("div.pt-f", {},
      el("div.ptf-h", {},
        el("span.ptf-c", {}, "✓"),
        el("span.ptf-n", {}, e.def.nom),
        el("span.ptf-q", {}, e.n + (e.n > 1 ? " fichiers" : " fichier")),
        !e.exige ? el("span.ptf-x", {}, "posé sans être demandé ici") : null),
      el("div.ptf-fs", {}, e.fichiers.map(function (f) {
        return el("div.ptff", {},
          el("span.ptff-n", {}, f.nom),
          /* Accordé sans pièce, un BAT n'est pas « signé » : le suivi dit
           * « BAT accordé », l'étage aussi. */
          el("span.ptff-m", {}, lieuPose(f),
            f.signataire ? (accordDeclare(f) ? " · accordé par " : " · signé ") + f.signataire
              : e.def.signable ? " · non signé" : null),
          /* Déposé ici, il s'ouvre, à côté de « Retirer » et comme lui. */
          adresseServie(f) ? el("a.b.nu", { href: adresseServie(f), target: "_blank", rel: "noopener" }, "Ouvrir") : null,
          el("button.b.nu", { type: "button", onclick: function () {
            if (!window.confirm("Retirer « " + f.nom + " » ?")) return;
            PRODUCTION.retirer(l, f.id); DEPOT.enregistrer(); apres();
          } }, "Retirer"));
      })),
      e.cle === "situation" && (l.mockups || []).length
        ? el("div.ptf-v", {}, (l.mockups || []).slice(0, 3).map(function (mk) {
            return el("div.ptfv", {}, IMAGE.vignette(mk, "planche"),
              el("span", {}, mk.contexte || "Sans contexte"));
          }))
        : null,
      /* Décrire un fichier qu'on ne dépose pas (un master sur le Drive) reste
       * un geste du bloc « Que manque-t-il pour produire ? », une seule fois
       * à l'écran, pas sous chaque étage. Sur l'étage du visuel d'une version
       * jugée, rien ne se remplace : le fichier propose la version suivante,
       * ou d'être joint (VERSIONS.choix), comme le bouton du visuel. */
      el("button.b.nu", { type: "button",
        onclick: function () { IMAGE.importer(l, apres, e.cle); } }, juge(l, e) ? "+ Nouveau fichier" : "+ Remplacer"));
  }

  function juge(l, e) {
    var c = e.cle === "asset" && window.VERSIONS && VERSIONS.courante ? VERSIONS.courante(l) : null;
    return !!(c && c.objet.verdict);
  }

  /* L'étage où l'on est. C'est le seul qui prend de la place, et il porte tout
   * ce qu'il faut pour le franchir sans aller chercher ailleurs. */
  function ouvert(p, l, e, apres, retenue) {
    var s = DEPOT.trouve("supports", l.support);
    var m = DEPOT.trouve("marches", l.marche);
    var g = s && m ? (s.gabarits || {})[m.id] : null;

    return el("div.pt-o" + (e.def.signable ? ".dur" : ""), {},
      el("div.pto-h", {},
        el("span.pto-i", {}, "Vous êtes ici"),
        el("span.pto-n", {}, e.def.nom),
        el("span.pto-e", {}, e.def.ext)),

      el("div.pto-b", {},
        el("div.ptob", {}, el("b", {}, "Ce qu'on attend"), e.def.quoi),
        el("div.ptob", {}, el("b", {}, "Pour qui"), e.def.pour),
        el("div.ptob", {}, el("b", {}, "Format"), g && g.dimensions
          ? g.dimensions + (g.fond_perdu ? " · fond perdu " + g.fond_perdu : "")
          : el("i", {}, "Gabarit " + (s ? s.nom : "ce support") + (m ? " · " + m.code : "")
              + " non renseigné — le fichier partira sans qu'on ait vérifié sa taille")),
        m ? el("div.ptob", {}, el("b", {}, "Langue"),
              (m.langues || []).map(O.langue).join(", ")) : null),

      el("button.pto-z", { type: "button",
        onclick: function () { IMAGE.importer(l, apres, e.cle); } },
        el("span.ptoz-p", {}, "+"),
        el("span.ptoz-t", {}, "Poser " + minuscule(e.def.nom))),

      el("div.pto-c", {}, el("b", {}, "Sans lui"), PRODUCTION.coutDe(l, e.cle)),
      !retenue && e.def.signable
        ? el("div.pto-a", {}, "Et la piste n'est pas arbitrée : ce serait signer un bon "
            + "à tirer sur une idée que personne n'a retenue.")
        : null);
  }

  /* Un étage fermé dit par quoi il est fermé. « Pas encore » n'apprend rien ;
   * « le BAT n'est pas posé » se corrige. */
  function ferme(l, e, avant) {
    return el("div.pt-x", {},
      el("span.ptx-c", {}, "·"),
      el("span.ptx-n", {}, e.def.nom),
      el("span.ptx-q", {}, avant && !avant.ok
        ? "Fermé — " + minuscule(avant.def.nom) + " n'est pas pos" + (avant.def.f ? "ée" : "é")
        : "À venir"),
      el("span.ptx-o", {}, PRODUCTION.coutDe(l, e.cle)));
  }


  /* ————————————————————— Les packs montrés ————————————————————— */

  /* Un livrable montre des produits. Lesquels, ça ne se devine pas — et c'est le
   * seul endroit d'où l'on peut voir qu'un pack apparaît sur un marché qui ne
   * le vend pas. Le catalogue proposé est celui de la marque du livrable, et
   * d'aucune autre. */
  function packsMontres(p, l, apres) {
    var cat = VAULT.proposables(l);
    var choisis = VAULT.packsDe(l);
    var z = VAULT.packsHorsZone(l);
    var m = l.marche ? DEPOT.trouve("marches", l.marche) : null;
    var mq = l.marqueId ? DEPOT.trouve("marques", l.marqueId) : null;

    if (!l.marqueId) {
      return el("div.pm", {},
        el("div.pm-t", {}, "Les packs montrés"),
        el("p.pm-x", {}, "Ce livrable n'est rattaché à aucune marque : on ne peut "
          + "lui proposer aucun catalogue, et rien ne dira si elle montre un produit "
          + "qui n'est pas vendu ici."));
    }

    return el("div.pm" + (z.hors.length ? ".alerte" : ""), {},
      el("div.pm-t", {}, "Les packs montrés",
        el("span", {}, choisis.length + " sur " + cat.length
          + " · catalogue " + (mq ? mq.nom : ""))),

      /* Le contrôle qui vaut le plus cher. */
      z.hors.length
        ? el("div.pm-h", {},
            el("span.pmh-t", {}, z.hors.length
              + (z.hors.length > 1 ? " packs ne sont pas distribués" : " pack n'est pas distribué")
              + (m ? " sur " + m.nom : " sur ce marché")),
            el("span.pmh-x", {}, z.hors.map(function (s) { return s.nom; }).join(" · ")
              + " — un livrable qui montre un produit qu'on n'y vend pas se rappelle, "
              + "et le rappel est pour l'agence."))
        : null,

      z.muets.length
        ? el("div.pm-m", {}, z.muets.length
            + (z.muets.length > 1 ? " packs ne disent pas où ils sont distribués"
                                  : " pack ne dit pas où il est distribué")
            + " : le contrôle ne peut pas se faire. À renseigner sur leur fiche.")
        : null,

      /* Les packs retenus restent sous les yeux ; le catalogue se replie. Une
       * marque en porte cinquante : les étaler, c'est enterrer la fiche sous
       * un rayon. Le titre du repli nomme le geste. */
      cat.length && choisis.length
        ? el("div.pm-l", {}, choisis.map(function (s) { return pack(s); }))
        : null,
      cat.length
        ? el("details.pm-cat", {},
            el("summary.pmc-t", {}, choisis.length ? "Changer les packs montrés" : "Choisir les packs montrés",
              el("span", {}, cat.length + (cat.length > 1 ? " packs au catalogue" : " pack au catalogue"))),
            el("div.pm-l", {}, cat.map(function (s) { return pack(s); })))
        : el("p.pm-x", {}, "Le catalogue de " + (mq ? mq.nom : "cette marque")
            + " est vide. Un pack se crée à la bibliothèque de marque.")
    );

    function pack(s) {
      var ici = choisis.some(function (x) { return x.id === s.id; });
      var hors = ici && z.hors.some(function (x) { return x.id === s.id; });
      return el("button.pmp" + (ici ? ".ici" : "") + (hors ? ".hors" : ""), {
        type: "button",
        title: (s.marches || []).length
          ? "distribué sur " + (s.marches || []).map(function (id) {
              var x = DEPOT.trouve("marches", id); return x ? x.code : id; }).join(", ")
          : "marchés de distribution non renseignés",
        onclick: function () {
          VAULT.basculerPack(l, s.id); DEPOT.enregistrer(); apres();
        } },
        s.vignette ? el("span.pmp-v", {}, el("img", { src: s.vignette, alt: s.nom })) : null,
        el("span.pmp-n", {}, s.nom),
        el("span.pmp-m", {}, [s.format, s.variante].filter(Boolean).join(" · ")
          || "À qualifier"));
    }
  }

  /* ————————————————————— Ce que le client en a dit ————————————————————— */

  /* « Envoyer au client » : le lien de revue de la version en cours
   * (lien-revue.js). Une pièce close ne s'envoie plus ; une version passée
   * non plus, le client répondrait sur une autre que celle qu'il voit. */
  function envoyerAuClient(p, l, apres, numero) {
    if (!window.LIEN_REVUE || l.annule || p.fusionne || (window.CLOTURE && CLOTURE.est(p))) return null;
    if (numero && Number(numero) !== Number(VERSIONS.numero(l))) return null;
    return el("details", {}, el("summary", {}, "Envoyer au client"), LIEN_REVUE.bloc(p, l, apres));
  }

  /* Ce que le client a répondu par son lien, tel qu'il l'a dit, avec son nom
   * et sa date (servir.mjs l'écrit à la réception, dans l.reponsesClient). */
  function reponsesParLien(l, numero) {
    return (Array.isArray(l.reponsesClient) ? l.reponsesClient : []).filter(function (r) {
      return r && typeof r === "object" && (!numero || Number(r.version || 1) === Number(numero));
    }).sort(function (a, b) { return String(b.recu_le || "").localeCompare(String(a.recu_le || "")); });
  }

  function carteReponse(r, f, apres, lecture) {
    var valide = r.decision === "valide";
    var iss = f && FEEDBACK.ISSUES[f.issue];
    var n = Array.isArray(r.annotations) ? r.annotations.length : 0;
    return el("div.as-lien", {},
      el("div.as-lien-t", {}, UI.eti(valide ? "Le client valide" : "Le client demande une modification", valide ? "vert" : "attente"),
        el("b", {}, " " + (r.auteurLibre || "Le client"))),
      r.texte ? el("p", {}, "« " + r.texte + " »") : null,
      el("div.as-lien-m", {},
        el("span", {}, "Reçue le " + O.joli(r.recu_le, true)),
        el("span", {}, "sur la V" + (r.version || 1)),
        n ? el("span", {}, O.pluriel(n, "point posé", "points posés") + " sur le visuel") : null),
      r.versionDepassee ? el("p", {}, "Le client a répondu sur la V" + (r.version || 1)
        + ", alors qu'une version plus récente était déjà en cours.") : null,
      f && f.issue === "ouvert" && !lecture
        ? el("button.b.nu", { type: "button", onclick: function () { FEEDBACK.trancher(f, apres); } }, "Décider")
        : iss && f.issue !== "accord" && f.issue !== "ouvert" ? UI.eti(iss.nom, iss.ton) : null);
  }

  function retoursClient(p, l, apres, lecture, numero) {
    var touches = FEEDBACK.duProjet(p.id).filter(function (f) {
      return FEEDBACK.impact(f).pieces.some(function (x) { return x.id === l.id; });
    });
    /* Le retour écrit pour une réponse par le lien se lit avec elle. */
    var fbs = touches.filter(function (f) { return f.canal !== "lien"; });
    var parLien = reponsesParLien(l, numero);
    var annots = ANNOT.liste(l, numero);
    if (!fbs.length && !annots.length && !parLien.length) return null;

    return el("div.as-bloc", {},
      el("div.asb-t", {}, "Ce que le client en a dit",
        el("span", {}, O.pluriel(fbs.length + annots.length + parLien.length, "retour"))),

      parLien.length ? el("div.as-liens", { "aria-label": "Réponse du client par le lien" },
        el("div.asb-st", {}, "Réponse du client par le lien"),
        parLien.map(function (r) {
          var f = touches.filter(function (x) { return x.canal === "lien" && (x.reponseId === r.reponseId || x.id === r.feedback); })[0];
          return carteReponse(r, f, apres, lecture);
        })) : null,

      fbs.map(function (f) {
        var i = FEEDBACK.impact(f);
        /* Un retour relevé ailleurs (Matanga People) peut arriver sans issue :
         * il est alors non traité, pas illisible. */
        var iss = FEEDBACK.ISSUES[f.issue] || FEEDBACK.ISSUES.ouvert;
        return el("div.as-fb" + (iss.ton ? "." + iss.ton : ""), {},
          el("div.asfb-t", {}, f.texte),
          el("div.asfb-m", {},
            el("span", {}, FEEDBACK.nomAuteur(f.auteur)),
            el("span", {}, O.joli(f.quand)),
            el("span", {}, (FEEDBACK.CANAUX[f.canal] || { nom: f.canal || "Canal non dit" }).nom),
            el("span", {}, i.assets + (i.assets > 1 ? " livrables touchés" : " livrable touché")),
            UI.eti(iss.nom, iss.ton)),
          f.issue === "ouvert" && !lecture
            ? el("button.b.nu", { type: "button", onclick: function () { FEEDBACK.trancher(f, apres); } }, "Décider")
            : f.motif ? el("div.asfb-mo", {}, f.motif) : null);
      }),

      annots.length && !lecture
        ? el("button.b.nu", { type: "button", onclick: function () { PANNEAU.fermer(); ANNOT.ouvrir(p, l, apres, numero); } },
            O.pluriel(annots.length, "point posé", "points posés") + " sur le visuel →")
        : null
    );
  }

  /* ————————————————————— Les versions empilées ————————————————————— */

  function nomVerdict(cle) {
    var d = MAISON.verdicts.find(function (x) { return x.cle === cle; });
    return d ? d.nom : "Décision enregistrée";
  }

  /* Chaque version, la plus récente en haut, avec le visuel qu'elle avait,
   * sa décision et ce qui l'a fermée. Une fermeture sans origine (une simple
   * soumission) ne dit pas « Fermée par : undefined » : elle se tait. */
  function precedente(p, l, lien) {
    var pile = VERSIONS.pile(l);
    if (pile.length < 2) return null;
    var t = VERSION.tours(l, l.toursVendus);
    return el("div.as-bloc.vsp", {},
      el("div.asb-t", {}, "Les versions",
        el("span", {}, O.pluriel(pile.length, "version") + " · V" + pile[0].numero + " actuelle")),
      t.depasse
        ? UI.banniere("rouge", t.faits + " allers-retours consommés pour " + t.vendus + " vendus : " + t.depasse + " au-delà du périmètre.")
        : t.vendus ? el("p.vsp-tours", {}, t.faits + " / " + t.vendus + " allers-retours consommés") : null,
      COMPARER.bouton(p, l, pile[1].numero, pile[0].numero, "Comparer la\u00a0V" + pile[1].numero + " et la\u00a0V" + pile[0].numero),
      el("ol.vsp-liste", {}, pile.map(function (x) { return carteVersion(l, x, lien); })));
  }

  /* Une version soumise, ou ouverte, sans nouveau fichier montre le visuel
   * de celle d'avant : l'écran de décision et la pile le disent de la même
   * façon, pour qu'on n'attende pas un nouveau visuel qui n'existe pas. */
  function memeVisuel(n) { return "Même visuel que la\u00a0V" + n + "\u00a0: aucun nouveau fichier déposé."; }

  /* Une fermeture d'origine client ou périmètre compte dans les
   * allers-retours vendus : la carte le dit, comme le faisait le fil. Une
   * version soumise puis laissée derrière la suivante (« Déposer comme V2 »
   * avant toute décision) ne sera plus présentée : « Sans décision », pour
   * que personne ne l'attende. */
  function carteVersion(l, x, lien) {
    var d = x.decision, f = x.fermeture, s = x.soumission;
    var o = f && f.origine ? VERSION.ORIGINES[f.origine] || { nom: f.origine } : null;
    var accroche = f && f.etat && f.etat.kv && f.etat.kv.copy;
    var meme = VERSIONS.memeQue(l, x.numero);
    return el("li.vsp-v" + (x.courante ? ".actuelle" : ""), { "data-version": String(x.numero) },
      el("div.vsp-visuel", {}, x.visuel.absent
        ? el("span.vsp-vide", {}, VERSIONS.texteAbsent(x.visuel))
        : IMAGE.media(Object.assign({}, x.visuel, { nom: (window.KV && KV.titre ? KV.titre(l) : l.nom) + " — V" + x.numero }), "carte")),
      el("div.vsp-c", {},
        el("div.vsp-t", {}, el("b", {}, "V" + x.numero),
          x.courante ? UI.eti("actuelle", "terne") : null,
          d ? UI.eti(nomVerdict(d.verdict), d.verdict === "approuve" ? "vert" : "attente")
            : VERSIONS.laissee(l, x.numero) ? UI.eti("Sans décision", "terne") : null,
          o && o.cout ? UI.eti("comptée", "alerte") : null),
        meme ? el("div.vsp-q.vsp-meme", {}, memeVisuel(meme)) : null,
        s && s.soumis_le ? el("div.vsp-q", {}, "Soumise le " + O.joli(s.soumis_le, true)
          + (d && d.juge_le ? " · décision le " + O.joli(d.juge_le, true) : "")) : null,
        d && d.motif ? el("div.vsp-m", {}, O.typo(d.motif)) : null,
        o ? [el("div.aspc-o", {}, "Fermée par\u00a0: " + o.nom),
          f.motif ? el("div.aspc-m", {}, O.typo(f.motif)) : null,
          f.close_le ? el("div.aspc-q", {}, O.joli(f.close_le, true)) : null] : null,
        accroche ? el("div.aspc-d", {}, "Accroche d'alors\u00a0: «\u00a0" + O.typo(accroche) + "\u00a0»") : null,
        x.visuel.attend && !x.visuel.absent ? el("div.vsp-q", {}, attenteDe(x.visuel)) : null,
        !x.courante && lien ? el("a.studio-lien.vsp-lien", { href: lien("juger", x.numero) }, "Voir la\u00a0V" + x.numero) : null));
  }

  function gestes(p, l, apres) {
    return el("div.form-actions", { style: { "margin-top": "1.2rem" } },
      IMAGE.bouton(l, apres),
      el("button.b", { type: "button", onclick: function () { PANNEAU.fermer(); ANNOT.ouvrir(p, l, apres); } }, "Annoter"),
      el("button.b", { type: "button", onclick: function () { MOCKUP.ajouter(p, l, apres); } }, "Mise en situation"),
      el("button.b.nu", { type: "button", onclick: function () { PANNEAU.fermer(); VUE_LIVRABLE.ouvrir(p, l, apres); } },
        "Fiche complète")
    );
  }

  return { ouvrir: ouvrir, rendre: rendre, page: page };
})();
