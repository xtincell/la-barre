/* feedback.js — le retour client, daté, signé, et compté.
 *
 * Un retour qui n'a ni auteur ni date ne se conteste pas. Trois mois plus tard,
 * « on a dû refaire trois fois » n'a plus de responsable et la clause de reprise
 * ne vaut rien.
 *
 * Ici un feedback est un objet du dépôt, pas du projet : il traverse les
 * dossiers. C'est ce qui permet de répondre à la seule question qui compte en
 * fin de trimestre — qui a bousculé le pipeline, et de combien.
 */

window.FEEDBACK = (function () {
  var el = O.el;

  var CANAUX = {
    seance: { nom: "En séance", trace: true },
    ecrit: { nom: "Par écrit", trace: true },
    /* WhatsApp est le canal principal des clients : un retour reçu par
     * messagerie s'enregistre comme les autres, sans avertissement. */
    message: { nom: "Par messagerie", trace: false },
    oral: { nom: "À l'oral", trace: false },
    /* Les retours relevés dans les commentaires de tâche de Matanga People. Ce
     * canal n'était dans aucune table : la fiche du livrable plantait dessus.
     * Il se relève, il ne se saisit pas — le formulaire ne le propose pas. */
    people: { nom: "Relevé de " + ((MAISON.registres || {}).people || "registre des projets"), trace: true, releve: true },
    /* La réponse du client par son lien de revue (lien-revue.js) : écrite par
     * le serveur à sa réception, jamais saisie ici. */
    lien: { nom: "Par le lien client", trace: true, releve: true },
  };

  /* Le niveau auquel un retour s'applique. C'est lui qui dit l'onde de choc et
   * l'ordre de traitement — traiter une déclinaison avant le KV dont elle vient,
   * c'est la refaire deux fois.
   *
   * Les niveaux suivent le modèle : idée → KV master → adaptation → déclinaison.
   * Et un cinquième, transversal : la MANIÈRE — la règle de déclinaison, qui ne
   * vise aucun livrable en particulier mais toutes celles à venir. */
  var NIVEAUX = {
    idee: { rang: 0, nom: "L'idée", ton: "alerte",
      quoi: "le concept lui-même est remis en cause",
      onde: "tout ce qui en découle est suspendu — pistes, KV, adaptations, formats",
      avant: "Rien d'autre ne se traite tant que celui-ci n'est pas tranché." },
    maitre: { rang: 1, nom: "Le KV master", ton: "alerte",
      quoi: "le visuel de référence d'une piste",
      onde: "effet domino : toutes les adaptations et tous les formats en découlent",
      avant: "À traiter avant toute adaptation : une adaptation refaite sur l'ancien maître est à refaire." },
    adaptation: { rang: 2, nom: "Une adaptation marché", ton: "attente",
      quoi: "la version d'un marché — langue, casting, SKU, mentions",
      onde: "les formats de ce marché suivent ; les autres marchés ne bougent pas",
      avant: "À traiter avant les formats de ce marché." },
    maniere: { rang: 3, nom: "La manière de décliner", ton: "or",
      quoi: "la règle, pas un livrable — cadrage, place du logo, traitement du fond",
      onde: "elle s'applique à tous les formats, y compris ceux qui n'existent pas encore",
      avant: "À trancher avant de produire d'autres formats, sinon on décline deux fois." },
    declinaison: { rang: 4, nom: "Un format", ton: "terne",
      quoi: "un livrable, et lui seul",
      onde: "rien d'autre ne bouge",
      avant: "Se traite en dernier : c'est le seul niveau qui n'entraîne rien." },
  };

  /* Compatibilité : les anciennes portées se relisent en niveaux. */
  var PORTEES = NIVEAUX;

  function niveau(f) {
    if (f.niveau) return f.niveau;
    if (f.portee === "piste" || f.portee === "projet" || f.portee === "marque") return "idee";
    if (f.portee === "marche") return "adaptation";
    return "declinaison";
  }

  function defNiveau(f) { return NIVEAUX[niveau(f)] || NIVEAUX.declinaison; }

  var ISSUES = {
    ouvert: { nom: "Non traité", ton: "attente" },
    absorbe: { nom: "Absorbé", ton: "alerte", motifRequis: true,
      quoi: "l'agence paie. Le compteur annuel monte." },
    facture: { nom: "Facturé", ton: "vert",
      quoi: "un devis complémentaire se pré-remplit du montant calculé." },
    refuse: { nom: "Refusé", ton: "", motifRequis: true,
      quoi: "sur quel motif écrit — c'est ça qui tient ou non." },
    /* « Je valide », par le lien de revue : un accord daté, pas une demande.
     * Rien à décider, rien à compter ; ce n'est pas une décision que Radar lit. */
    accord: { nom: "Accord du client", ton: "vert",
      quoi: "le client a validé la version qu'il a vue." },
  };

  function tous() { return DEPOT.liste("feedbacks"); }

  function duProjet(projetId) {
    return tous().filter(function (f) { return f.projet === projetId; });
  }

  function ouverts(projetId) {
    return (projetId ? duProjet(projetId) : tous()).filter(function (f) { return f.issue === "ouvert"; });
  }

  /* ————————————————————— Ce qu'un feedback touche ————————————————————— */

  /* La portée dit combien de livrables bougent. C'est le seul chiffre qui rend un
   * retour discutable au moment où il arrive, pas au moment de la facture. */
  function impact(f) {
    var p = DEPOT.trouve("projets", f.projet);
    if (!p) return { pieces: [], assets: 0, marches: [], jours: 0, tours: 0, enProduction: 0 };

    var vivants = (p.livrables || []).filter(function (l) { return !l.annule; });
    var n = niveau(f);
    var touches = [];

    function avecDescendance(ls) {
      var out = ls.slice();
      ls.forEach(function (l) {
        KV.descendance(p, l.id).forEach(function (d) {
          if (out.indexOf(d) === -1) out.push(d);
        });
      });
      return out;
    }

    if (n === "idee") {
      /* L'idée remet tout en cause — ou seulement les pistes visées. */
      touches = (f.pistes || []).length
        ? vivants.filter(function (l) { return (f.pistes || []).indexOf(l.pisteId) !== -1; })
        : vivants;

    } else if (n === "maitre") {
      /* Le master, et tout ce qui en descend : c'est l'effet domino. */
      var maitres = (f.cibles || []).length
        ? vivants.filter(function (l) { return (f.cibles || []).indexOf(l.id) !== -1; })
        : vivants.filter(function (l) {
            return KV.estMaitre(l) && (!(f.pistes || []).length || (f.pistes || []).indexOf(l.pisteId) !== -1); });
      touches = avecDescendance(maitres);

    } else if (n === "adaptation") {
      var adas = (f.cibles || []).length
        ? vivants.filter(function (l) { return (f.cibles || []).indexOf(l.id) !== -1; })
        : vivants.filter(function (l) {
            return KV.estAdaptation(l) && (f.marches || []).indexOf(l.marche) !== -1; });
      touches = avecDescendance(adas);

    } else if (n === "maniere") {
      /* La manière touche les formats — pas les masters, pas les adaptations. */
      touches = vivants.filter(function (l) {
        if (KV.estKV(l)) return false;
        if ((f.marches || []).length && (f.marches || []).indexOf(l.marche) === -1) return false;
        if ((f.pistes || []).length && (f.pistes || []).indexOf(l.pisteId) === -1) return false;
        return true;
      });

    } else {
      touches = vivants.filter(function (l) { return (f.cibles || []).indexOf(l.id) !== -1; });
    }

    var marches = {};
    var jours = 0;
    touches.forEach(function (l) {
      if (l.marche) marches[l.marche] = true;
      jours += (l.estime || 1) * 0.5;
    });

    return {
      pieces: touches, assets: touches.length,
      marches: Object.keys(marches),
      jours: Math.round(jours * 10) / 10,
      /* Ce qui n'existe pas encore et suivra quand même la règle. */
      aVenir: n === "maniere",
      enProduction: touches.filter(function (l) {
        return window.PRODUCTION && PRODUCTION.ouverte(p, l);
      }).length,
    };
  }

  /* ————————————————————— L'ordre de traitement ————————————————————— */

  /* Canaliser la vague : on trie par niveau, et on dit lesquels attendent
   * qu'un niveau supérieur soit tranché. Traiter un format avant le KV dont il
   * vient, c'est le refaire deux fois. */
  function ordre(projetId) {
    var fbs = (projetId ? duProjet(projetId) : tous())
      .filter(function (f) { return f.issue === "ouvert"; });

    var tries = fbs.slice().sort(function (a, b) {
      var d = defNiveau(a).rang - defNiveau(b).rang;
      return d !== 0 ? d : String(a.quand).localeCompare(String(b.quand));
    });

    /* Un retour attend s'il vise un livrable qu'un retour de niveau supérieur
     * touche déjà. */
    return tries.map(function (f, i) {
      var mien = impact(f);
      var ids = {};
      mien.pieces.forEach(function (l) { ids[l.id] = true; });
      /* Les retours d'un niveau supérieur qui touchent déjà ces livrables : eux
       * d'abord, sinon on refait le travail. */
      var bloquants = tries.slice(0, i).filter(function (g) {
        if (defNiveau(g).rang >= defNiveau(f).rang) return false;
        return impact(g).pieces.some(function (l) { return ids[l.id]; });
      });
      return { f: f, impact: mien, niveau: defNiveau(f), attend: bloquants,
        rang: i, pret: bloquants.length === 0 };
    });
  }

  /* ————————————————————— Quand je peux bloquer ————————————————————— */

  /* L'outil n'interdit rien. Mais refuser demande un motif opposable, et il y
   * en a exactement cinq. Celui qui n'en a aucun refuse par goût. */
  function motifsDeRefus(f) {
    var p = DEPOT.trouve("projets", f.projet);
    var i = impact(f);
    var out = [];
    if (!p) return out;

    /* 1 · Au-delà des allers-retours vendus */
    var depassements = i.pieces.filter(function (l) {
      var t = VERSION.tours(l, l.toursVendus);
      return t.vendus && t.faits >= t.vendus;
    });
    if (depassements.length) {
      out.push({ cle: "tours", quoi: "Les allers-retours vendus sont consommés",
        detail: depassements.length + (depassements.length > 1 ? " livrables sont" : " livrable est")
          + " au bout de leur périmètre de révision",
        force: 5 });
    }

    /* 2 · Après une validation signée */
    var apresValidation = i.pieces.filter(function (l) {
      return (l.versions || []).some(function (v) { return v.verdict === "approuve"; })
        || (l.validation && l.validation.verdict === "approuve");
    });
    if (apresValidation.length) {
      out.push({ cle: "valide", quoi: "Il arrive après une validation",
        detail: (apresValidation.length > 1 ? apresValidation.length + " livrables avaient été validés" : "1 livrable avait été validé")
          + " : ce n'est pas une correction, c'est une reprise",
        force: 5 });
    }

    /* 3 · Après le BAT */
    var apresBAT = i.pieces.filter(function (l) {
      return window.PRODUCTION && PRODUCTION.de(l, "bat").length > 0;
    });
    if (apresBAT.length) {
      out.push({ cle: "bat", quoi: "Le BAT est signé",
        detail: apresBAT.length + (apresBAT.length > 1 ? " livrables sont partis" : " livrable est parti")
          + " en production avec un accord écrit",
        force: 5 });
    }

    /* 4 · Hors du périmètre vendu */
    var spontanes = i.pieces.filter(function (l) { return l.origine !== "prevu"; });
    if (spontanes.length) {
      out.push({ cle: "perimetre", quoi: "C'est hors du périmètre vendu",
        detail: spontanes.length + (spontanes.length > 1 ? " livrables n'étaient" : " livrable n'était")
          + " pas dans la proposition validée",
        force: 4 });
    }

    /* 5 · Il contredit un critère écrit */
    var crit = ((p.sections.bigidea || {}).criteres || []).length;
    if (crit) {
      out.push({ cle: "critere", quoi: "Il peut contredire un critère écrit",
        detail: (crit > 1 ? crit + " critères d'acceptation ont été posés" : "1 critère d'acceptation a été posé")
          + " avant : à confronter au retour",
        force: 3 });
    }

    return out.sort(function (a, b) { return b.force - a.force; });
  }

  /* ————————————————————— Enregistrer un retour ————————————————————— */

  /* `voir`, facultatif : ce qui mène au bloc des retours de la pièce. L'avis
   * qui suit l'enregistrement le propose. */
  function ouvrir(projetId, cibles, apres, voir) {
    var p = DEPOT.trouve("projets", projetId);
    if (!p) return;

    var champ = el("textarea", { id: "fb-texte", rows: 3, placeholder: "Ce que le client a demandé, dans ses mots" });
    var selCanal = el("select", { id: "fb-canal" });
    Object.keys(CANAUX).filter(function (k) { return !CANAUX[k].releve; })
      .forEach(function (k) { selCanal.appendChild(el("option", { value: k }, CANAUX[k].nom)); });
    var selAuteur = el("select", { id: "fb-auteur" });
    selAuteur.appendChild(el("option", { value: "" }, "— qui l'a formulé —"));
    DEPOT.liste("contacts").filter(function (c) {
      return !c.clientId || c.clientId === clientDe(p);
    }).forEach(function (c) {
      selAuteur.appendChild(el("option", { value: "CT:" + c.id }, c.nom + " · " + c.role));
    });
    DEPOT.liste("personnes").forEach(function (x) {
      selAuteur.appendChild(el("option", { value: "P:" + x.id }, x.nom + " · " + O.poste(x.poste).court));
    });
    var champDate = el("input", { type: "date", id: "fb-quand" });
    champDate.value = O.jour();

    var selPortee = el("select", { id: "fb-niveau" });
    Object.keys(NIVEAUX).forEach(function (k) {
      selPortee.appendChild(el("option", { value: k }, NIVEAUX[k].nom + " — " + NIVEAUX[k].quoi));
    });
    if (cibles && cibles.length) selPortee.value = "declinaison";
    function phraseDe(t) { return t.charAt(0).toUpperCase() + t.slice(1) + "."; }
    var aideN = el("div.indice", {}, phraseDe(NIVEAUX[selPortee.value].onde));
    selPortee.addEventListener("change", function () { aideN.textContent = phraseDe(NIVEAUX[selPortee.value].onde); });

    /* Les pièces par leur titre ; le code reste en info-bulle, pour départager
     * deux pièces de même support et de même marché. */
    var choixCibles = coches((p.livrables || []).filter(function (l) { return !l.annule; })
      .map(function (l) { var t = KV.titre(l); return { id: l.id, nom: t, titre: t !== l.nom ? l.nom : null }; }), cibles || []);
    var choixMarches = coches(DEPOT.liste("marches").map(function (m) { return { id: m.id, nom: m.nom }; }), []);
    var choixRoutes = coches((p.sections.pistes || []).map(function (x) { return { id: x.id, nom: x.titre }; }), []);

    var zoneCibles = el("div");
    var apercu = el("div");

    function brouillon() {
      return { projet: projetId, niveau: selPortee.value, portee: selPortee.value,
        cibles: choixCibles.valeurs(), marches: choixMarches.valeurs(),
        pistes: choixRoutes.valeurs(), issue: "ouvert" };
    }

    function dessiner() {
      O.vider(zoneCibles);
      var n = selPortee.value;
      if (n === "declinaison" || n === "maitre") zoneCibles.appendChild(bloc("Quels livrables", choixCibles.noeud));
      if (n === "adaptation" || n === "maniere") zoneCibles.appendChild(bloc("Quels marchés", choixMarches.noeud));
      if (n === "idee" || n === "maniere") zoneCibles.appendChild(bloc("Quelles pistes", choixRoutes.noeud));

      var i = impact(brouillon());
      O.vider(apercu);
      var dn = NIVEAUX[selPortee.value];
      apercu.appendChild(el("div.stats", {},
        UI.stat("Livrables touchés", String(i.assets), O.pluriel(i.marches.length, "marché"), i.assets > 5 ? "alerte" : ""),
        UI.stat("COÛT ESTIMÉ", i.jours + " j", "à mi-estimation par livrable", i.jours > 5 ? "alerte" : ""),
        i.enProduction ? UI.stat("Déjà en production", String(i.enProduction),
          "BAT signé — les rappeler coûte", "alerte") : null
      ));
      /* Seuls l'idée et le KV master alertent : le reste se dit sur un ton
       * neutre, sans triangle. */
      var onde = dn.onde.charAt(0).toUpperCase() + dn.onde.slice(1) + ". " + dn.avant;
      apercu.appendChild(dn.ton === "alerte" ? UI.banniere("rouge", onde) : el("p.fb-note", {}, onde));
      if (i.aVenir) apercu.appendChild(UI.banniere("",
        "Une règle de déclinaison s'applique aussi à ce qui n'existe pas encore : les formats à venir la porteront sans qu'on ait à y penser."));
    }
    selPortee.addEventListener("change", dessiner);
    selCanal.addEventListener("change", dessiner);
    choixCibles.surChangement(dessiner);
    choixMarches.surChangement(dessiner);
    choixRoutes.surChangement(dessiner);
    dessiner();

    /* Le manque se dit sous le champ qui manque, et le suivant remplace le
     * précédent : sur téléphone, il est là où le focus arrive. */
    var manqueTexte = el("p.remise-erreur", { id: "fb-texte-erreur", role: "alert" }, "");
    var manqueAuteur = el("p.remise-erreur", { id: "fb-auteur-erreur", role: "alert" }, "");
    champ.setAttribute("aria-describedby", "fb-texte-erreur");
    selAuteur.setAttribute("aria-describedby", "fb-auteur-erreur");
    PANNEAU.ouvrir("Enregistrer un retour", p.ref, el("div", {},
      el("p.fb-note", {}, "Notez le retour tel qu'il a été dit ou écrit, même sur WhatsApp : il sera daté et rattaché aux pièces qu'il touche."),
      el("div.form", {},
        el("div.champ", {}, el("label", { for: "fb-texte" }, "Ce qui est demandé"), champ, manqueTexte),
        el("div.champ", {}, el("label", { for: "fb-auteur" }, "Par qui"), selAuteur, manqueAuteur),
        el("div.champ", {}, el("label", { for: "fb-quand" }, "Quand"), champDate),
        el("div.champ", {}, el("label", { for: "fb-canal" }, "Par quel canal"), selCanal),
        el("div.champ", {}, el("label", { for: "fb-niveau" }, "À quel niveau il s'applique"), selPortee, aideN)),
      zoneCibles,
      el("div.sousbloc", {}, el("h3", {}, "Ce que ça touche"), apercu),
      el("div.form-actions", {},
        el("button.b.or", { type: "button", onclick: function () {
          manqueTexte.textContent = ""; manqueAuteur.textContent = "";
          if (!champ.value.trim()) { manqueTexte.textContent = "Écrivez ce qui est demandé avant d'enregistrer."; champ.focus(); return; }
          if (!selAuteur.value) { manqueAuteur.textContent = "Dites qui a formulé ce retour : il sera rattaché à cette personne."; selAuteur.focus(); return; }
          var f = Object.assign(brouillon(), {
            id: O.id("FB"), texte: champ.value.trim(), auteur: selAuteur.value,
            canal: selCanal.value, quand: champDate.value,
            enregistre_le: new Date().toISOString(), par: MAISON.titulaire,
          });
          DEPOT.ajoute("feedbacks", f);
          DEPOT.tracer("retour client", "feedback", projetId, champ.value.trim().slice(0, 50));
          DEPOT.enregistrer(); PANNEAU.fermer(); if (apres) apres();
          /* Le panneau se fermait sans rien dire, et le retour n'était pas sur
           * l'écran courant : l'avis dit où il est, et y mène. */
          var touchees = impact(f).pieces;
          var dit = touchees.length === 1 ? "Retour enregistré sur « " + KV.titre(touchees[0]) + " »."
            : touchees.length ? "Retour enregistré sur " + O.pluriel(touchees.length, "pièce") + "." : "Retour enregistré.";
          if (voir && AVIS.action) AVIS.action(dit, "Voir les retours", voir, 6000); else AVIS.fait(dit);
        } }, "Enregistrer"),
        el("button.b.nu", { type: "button", onclick: PANNEAU.fermer }, "Annuler"))
    ));
  }

  function bloc(t, n) { return el("div.sousbloc", {}, el("h3", {}, t.charAt(0).toUpperCase() + t.slice(1)), n); }

  function clientDe(p) {
    var nom = (p.sections.identite || {}).client;
    var c = DEPOT.liste("clients").filter(function (x) { return x.nom === nom; })[0];
    return c ? c.id : null;
  }

  function coches(liste, depart) {
    var sel = (depart || []).slice();
    var ecouteurs = [];
    var boite = el("div.chips");
    liste.forEach(function (x) {
      var b = el("button.chip", { type: "button", title: x.titre || null,
        "aria-pressed": sel.indexOf(x.id) !== -1 ? "true" : null,
        onclick: function () {
          var i = sel.indexOf(x.id);
          if (i === -1) sel.push(x.id); else sel.splice(i, 1);
          b.setAttribute("aria-pressed", sel.indexOf(x.id) !== -1 ? "true" : "false");
          ecouteurs.forEach(function (f) { f(); });
        } }, x.nom);
      boite.appendChild(b);
    });
    return { noeud: boite, valeurs: function () { return sel; },
      surChangement: function (f) { ecouteurs.push(f); } };
  }

  /* ————————————————————— Décider d'un retour ————————————————————— */

  function trancher(f, apres) {
    var p = DEPOT.trouve("projets", f.projet);
    var i = impact(f);
    var motifs = motifsDeRefus(f);
    var selI = el("select", { id: "fb-issue" });
    ["facture", "absorbe", "refuse"].forEach(function (k) {
      selI.appendChild(el("option", { value: k }, ISSUES[k].nom));
    });
    var aide = el("div.indice", {}, ISSUES.facture.quoi);
    selI.addEventListener("change", function () { aide.textContent = ISSUES[selI.value].quoi; });
    var champ = el("textarea", { id: "fb-motif", rows: 2, placeholder: "Le motif, en une phrase" });
    var erreur = el("p.remise-erreur", { role: "alert" }, "");

    var choisi = null;
    var listeM = el("div.motifs");
    motifs.forEach(function (m) {
      var b = el("button.motif", { type: "button", onclick: function () {
        choisi = m.quoi + " — " + m.detail;
        [].forEach.call(listeM.children, function (x) { x.className = "motif"; });
        b.className = "motif actif";
        champ.value = choisi;
      } }, el("b", {}, m.quoi), el("span", {}, m.detail));
      listeM.appendChild(b);
    });

    PANNEAU.ouvrir("Décider de ce retour", (p ? p.ref + " · " : "") + O.joli(f.quand), el("div", {},
      el("div.fb-texte", {}, f.texte),
      el("div.stats", {},
        UI.stat("Livrables", String(i.assets), O.pluriel(i.marches.length, "marché"), ""),
        UI.stat("Coût", i.jours + " j", "de reprise estimée", i.jours > 5 ? "alerte" : ""),
        UI.stat("Versions", String(i.assets), "s'ouvriront si on l'applique", "")
      ),

      motifs.length
        ? el("div.sousbloc", {},
            el("h3", {}, "Ce qui permet de discuter ce retour",
              el("span.droite", {}, O.pluriel(motifs.length, "motif"))),
            listeM)
        : UI.banniere("", "Rien à discuter : ce retour arrive avant validation, dans les allers-retours prévus au devis et sur le périmètre prévu. Il se traite."),

      el("div.form", {},
        el("div.champ", {}, el("label", { for: "fb-issue" }, "L'issue"), selI, aide),
        el("div.champ", {}, el("label", { for: "fb-motif" }, "Le motif"), champ)),
      erreur,

      el("div.form-actions", {},
        el("button.b.or", { type: "button", onclick: function () {
          if (ISSUES[selI.value].motifRequis && !champ.value.trim()) {
            erreur.textContent = "Écrivez le motif : cette issue le demande."; champ.focus(); return;
          }
          f.issue = selI.value; f.motif = champ.value.trim();
          f.tranche_le = new Date().toISOString(); f.tranche_par = MAISON.titulaire;
          if (selI.value !== "refuse") appliquer(f, i);
          DEPOT.tracer("retour tranché", "feedback", f.projet, ISSUES[selI.value].nom);
          DEPOT.enregistrer(); PANNEAU.fermer(); if (apres) apres();
        } }, "Décider"),
        el("button.b.nu", { type: "button", onclick: PANNEAU.fermer }, "Annuler"))
    ));
  }

  /* Appliquer : chaque livrable touché passe une version, avec ce retour en cause. */
  function appliquer(f, i) {
    var ouvertes = [];
    i.pieces.forEach(function (l) {
      VERSION.ouvrir(l, "client", f.texte.slice(0, 120), MAISON.titulaire);
      ouvertes.push(l.id);
    });
    f.versionsOuvertes = ouvertes;
  }

  /* ————————————————————— Qui a bousculé quoi ————————————————————— */

  /* Le tableau de fin de trimestre : par auteur, ce que ses retours ont coûté.
   * Ce n'est pas un procès, c'est un chiffre — et sans lui la négociation se
   * fait de mémoire. */
  /* Qui a formulé un retour : une personne ou un contact (« P: », « CT: »),
   * ou, sans fiche, le nom écrit (le client d'un lien de revue, l'auteur
   * d'un message collé). */
  function cleAuteur(f) {
    if (f && f.auteur) return f.auteur;
    var libre = f && typeof f.auteurLibre === "string" ? f.auteurLibre.trim() : "";
    return libre ? "libre:" + libre : "inconnu";
  }

  function parAuteur(depuis) {
    var m = {};
    tous().forEach(function (f) {
      if (depuis && f.quand < depuis) return;
      /* Un accord ne bouscule rien : il ne se compte pas ici. */
      if (f.issue === "accord") return;
      var i = impact(f);
      var cle = cleAuteur(f);
      if (!m[cle]) m[cle] = { cle: cle, nom: nomAuteur(cle), n: 0, assets: 0, jours: 0,
        absorbes: 0, factures: 0, ouverts: 0, projets: {} };
      var a = m[cle];
      a.n++; a.assets += i.assets; a.jours += i.jours;
      a.projets[f.projet] = true;
      if (f.issue === "absorbe") a.absorbes += i.jours;
      if (f.issue === "facture") a.factures += i.jours;
      if (f.issue === "ouvert") a.ouverts++;
    });
    return Object.keys(m).map(function (k) {
      var a = m[k];
      a.jours = Math.round(a.jours * 10) / 10;
      a.absorbes = Math.round(a.absorbes * 10) / 10;
      a.factures = Math.round(a.factures * 10) / 10;
      a.projets = Object.keys(a.projets).length;
      return a;
    }).sort(function (x, y) { return y.jours - x.jours; });
  }

  function nomAuteur(cle) {
    if (!cle || cle === "inconnu") return "auteur non nommé";
    if (String(cle).indexOf("libre:") === 0) return String(cle).slice(6);
    var m = String(cle).split(":");
    var o = m[0] === "CT" ? DEPOT.trouve("contacts", m[1]) : DEPOT.trouve("personnes", m[1]);
    return o ? o.nom : cle;
  }

  function estClient(cle) { return String(cle || "").indexOf("CT:") === 0; }

  return { CANAUX: CANAUX, NIVEAUX: NIVEAUX, PORTEES: PORTEES, ISSUES: ISSUES,
    niveau: niveau, defNiveau: defNiveau, ordre: ordre,
    tous: tous, duProjet: duProjet, ouverts: ouverts, impact: impact,
    motifsDeRefus: motifsDeRefus, ouvrir: ouvrir, trancher: trancher,
    parAuteur: parAuteur, nomAuteur: nomAuteur, cleAuteur: cleAuteur, estClient: estClient };
})();
