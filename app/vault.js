/* vault.js — le vault de marque : ce qui survit aux campagnes.
 *
 * Une campagne est une SÉLECTION : une ou plusieurs marques, un ou plusieurs
 * SKU, un ou plusieurs marchés. Elle ne définit pas la marque — elle y puise.
 *
 * Ce qui appartient à la marque vit ici et vaut plusieurs années : son
 * positionnement, sa promesse, son idée directrice, son ton, ce qu'elle ne dit
 * jamais, ses couleurs, son logo, son catalogue de packs, les marchés où elle
 * est distribuée. Ce qui appartient à une campagne — la mécanique, le message
 * de cette saison, l'ombre portée — reste dans la campagne.
 *
 * Mettre le socle dans le projet obligeait à le réécrire à chaque campagne, et
 * faisait fuir les packs d'une marque dans le dossier d'une autre. C'est ce que
 * ce module répare.
 */

window.VAULT = (function () {
  /* Les champs pluriannuels d'une marque, rangés par pilier.
   *
   * Le socle en portait dix, et les dix étaient du D avec un peu de V et de E.
   * Zéro Authenticité : ni vision, ni mission, ni valeurs, ni mythe d'origine,
   * ni archétype. Or c'est exactement ce qui permet de dire qu'une piste EST
   * la marque — sans eux on juge sur le positionnement et le ton, c'est-à-dire
   * sur la surface du Mythe, et « c'est pas la marque » reste une impression.
   *
   * Les clés `code` sont celles d'ADVE. LA BARRE n'en reprend pas les cent
   * cinquante-cinq variables : elle prend ce qu'une agence d'exécution
   * emploie, et garde les codes pour que le branchement futur sur La Fusée
   * soit une identité plutôt qu'une traduction. Les clés du produit, elles,
   * ne bougent pas : `positionnement` reste `positionnement`, et aucun dépôt
   * n'a à être réécrit.
   * ————— */
  var CHAMPS = [
    /* ————— A · Authenticité — Le Gospel : ce que la marque EST ————— */
    { cle: "vision", pilier: "A", code: "a.prophecy", lecture: "vision", nom: "Vision", type: "long",
      aide: "Le monde que la marque veut créer. Pas ce qu'elle vend — ce qu'elle veut voir advenir." },
    { cle: "mission", pilier: "A", code: "a.missionStatement", nom: "Mission", type: "texte",
      aide: "Comment elle réalise sa vision. Vingt-cinq mots au plus." },
    { cle: "valeurs", pilier: "A", code: "a.valeurs", lecture: "[].valeur", nom: "Valeurs", type: "puces",
      aide: "Trois au maximum. Au-delà, ce ne sont plus des valeurs : c'est une liste." },
    { cle: "origine", pilier: "A", code: "a.originMyth", lecture: "storytelling", nom: "Mythe d'origine", type: "long",
      aide: "L'histoire fondatrice qui justifie qu'elle existe." },
    { cle: "archetype", pilier: "A", code: "a.archetype", nom: "Archétype", type: "texte",
      aide: "Le patron narratif : le Sage, le Héros, le Créateur, le Rebelle…" },
    { cle: "preuves_origine", pilier: "A", code: "a.preuvesAuthenticite",
      nom: "Preuves de légitimité", type: "puces",
      aide: "Ancienneté, certifications, reconnaissance. Ce qui rend l'origine opposable." },

    /* ————— D · Distinction — Le Mythe : ce qui la sépare ————— */
    { cle: "positionnement", pilier: "D", code: "d.positionnement", nom: "Positionnement", type: "long" },
    { cle: "promesse", pilier: "D", code: "d.promesseMaitre", nom: "Promesse", type: "texte" },
    { cle: "idee_directrice", pilier: "D", code: "d.ideeDirectrice", nom: "Idée directrice", type: "texte",
      aide: "Pluriannuelle. Les campagnes en sont des déclinaisons." },
    { cle: "ton", pilier: "D", code: "d.tonDeVoix", lecture: "personnalite", nom: "Personnalité et ton", type: "long" },
    { cle: "symboles", pilier: "D", code: "d.symboles", nom: "Symboles", type: "puces" },
    { cle: "dialecte", pilier: "D", code: "d.assetsLinguistiques", nom: "Vocabulaire propriétaire", type: "puces",
      aide: "Les mots qui n'appartiennent qu'à elle : signature, mantras, lexique." },
    { cle: "concurrents", pilier: "D", code: "d.paysageConcurrentiel", nom: "Contre qui elle se situe", type: "puces" },

    /* ————— V · Valeur — Le Miracle : ce qu'elle délivre ————— */
    { cle: "benefices", pilier: "V", code: "v.valeurClientTangible", nom: "Bénéfices, dans l'ordre", type: "puces" },
    { cle: "preuves", pilier: "V", code: "v.roiProofs", nom: "Preuves tangibles", type: "puces" },
    { cle: "sacrifice", pilier: "V", code: "v.sacrificeRequis", nom: "Ce qu'elle demande au client", type: "long",
      aide: "Prix, temps, effort — et pourquoi ça vaut le coup." },

    /* ————— E · Engagement — L'Église : ce qui attache ————— */
    { cle: "jamais", pilier: "E", code: "e.taboos", nom: "Ce qu'on ne dit jamais", type: "puces",
      aide: "Le contrôle de vocabulaire s'y adosse." },
    { cle: "ne_fera_pas", pilier: "E", code: "e.commandments", nom: "Ce que la marque ne fera pas", type: "puces" },
    { cle: "rituels", pilier: "E", code: "e.rituels", nom: "Rituels", type: "puces",
      aide: "Ce qui revient et crée l'habitude : un rendez-vous, un geste, une formule." },
    { cle: "occasions", pilier: "E", code: "e.sacredCalendar", nom: "Le calendrier de la marque", type: "puces",
      aide: "Ses temps forts à elle. Noël ne veut pas dire la même chose partout." },
    /* Même mécanique que « ce qu'on ne dit jamais », autre usage : une faute
     * déjà partie en production se retrouve sur toute la descendance. On la
     * note une fois, l'outil la traque ensuite. C'est aussi, littéralement,
     * un tabou appris — la marque antifragile est celle qui note ses fautes. */
    { cle: "fautes", pilier: "E", code: "e.taboosAppris", nom: "Fautes déjà commises", type: "puces",
      aide: "Une par ligne, au format « écrit → correct ». Ex. Nourissons → Nourrissons" },
  ];

  /* Lecture depuis la plateforme actuelle, séparée du dépôt et de ses écritures.
   * Les codes ci-dessus restent l'unique correspondance. Une édition publiée
   * garde ses références ; connecter ce lecteur ne réécrit jamais une marque. */
  var contexte = { brands: {} };
  var etatContexte = "independant";
  function connecter(recu) {
    if (!recu || !recu.brands || typeof recu.brands !== "object") throw new Error("Références illisibles");
    contexte = recu; etatContexte = "recu";
  }
  /* An admitted identity pointer never becomes a second brand platform. */
  function plateforme(type, id) {
    if (type !== "marque") return null;
    var local = DEPOT.trouve("marques", id);
    var refs = (local && local.sourceRefs || []).filter(function (r) { return r.system === "LA_FUSEE"; });
    var node = refs.filter(function (r) { return r.kind === "brand"; });
    if (!node.length) return null;
    var strategy = refs.filter(function (r) { return r.kind === "strategy"; });
    var current = contexte.brands[id];
    return { nodeId: node[0].id, name: current ? current.name : local.nom,
      url: current ? current.url : (strategy.length === 1 ? "/cockpit/brand/fondation?strategy=" + encodeURIComponent(strategy[0].id) : null) };
  }
  function marquesDisponibles() {
    var locals = DEPOT.liste("marques").slice();
    var linked = {};
    locals.forEach(function (m) { var nodeId = noeudDeMarque(m.id); if (nodeId) linked[nodeId] = true; });
    return locals.map(function (m) { return { id: m.id, nom: (contexte.brands[m.id] || {}).name || m.nom }; })
      .concat((contexte.choices || []).filter(function (c) { return !linked[c.nodeId] && !locals.some(function (m) { return m.id === c.id; }); })
        .map(function (c) { return { id: c.id, nom: c.name }; }));
  }
  function noeudDeMarque(id) {
    var p = plateforme("marque", id) || contexte.brands[id];
    return p && p.nodeId;
  }
  function admettreMarque(id) {
    var local = DEPOT.trouve("marques", id);
    var choice = (contexte.choices || []).filter(function (c) { return c.id === id; });
    if (local) {
      if (choice.length && (!plateforme("marque", id) || plateforme("marque", id).nodeId !== choice[0].nodeId))
        throw new Error("Cette identité de marque est déjà utilisée. Vérifiez son rattachement.");
      return local.id;
    }
    if (etatContexte !== "recu" || choice.length !== 1 || id !== "MQ-FUSEE-" + choice[0].nodeId)
      throw new Error("La marque n’est plus disponible. Relisez les références avant de la rattacher.");
    var c = choice[0];
    var existantes = DEPOT.liste("marques").filter(function (m) { return noeudDeMarque(m.id) === c.nodeId; });
    if (existantes.length > 1) throw new Error("Cette plateforme correspond à plusieurs marques du dépôt. Choisissez leur identité existante avant de la rattacher.");
    if (existantes.length === 1) return existantes[0].id;
    return DEPOT.ajoute("marques", { id: id, nom: c.name, sourceRefs: [
      { system: "LA_FUSEE", kind: "brand", id: c.nodeId },
      { system: "LA_FUSEE", kind: "strategy", id: c.strategyId }
    ] }).id;
  }
  function reference(type, id, cle) {
    if (type !== "marque") return null;
    var marque = contexte.brands[id];
    var champ = CHAMPS.filter(function (c) { return c.cle === cle; })[0];
    var valeur = marque && champ && marque.fields && marque.fields[champ.code];
    return valeur ? { marque: marque, champ: champ, valeur: valeur } : null;
  }
  function texteStructure(v) {
    if (v === null || v === undefined) return "";
    if (Array.isArray(v)) return v.map(texteStructure).join("\n");
    if (typeof v === "object") return Object.keys(v).filter(function (k) { return k.charAt(0) !== "_"; })
      .map(function (k) { return k.replace(/([a-z])([A-Z])/g, "$1 $2") + " : " + texteStructure(v[k]); }).join("\n");
    return String(v);
  }
  function valeurReference(r) {
    var v = r.valeur.value, chemin = r.champ.lecture;
    if (chemin && v && typeof v === "object") {
      if (chemin.indexOf("[].") === 0 && Array.isArray(v)) {
        var cle = chemin.slice(3);
        if (v.every(function (x) { return x && x[cle] !== undefined; })) v = v.map(function (x) { return x[cle]; });
      } else if (!Array.isArray(v) && v[chemin] !== undefined) v = v[chemin];
    }
    return r.champ.type === "puces" ? (Array.isArray(v) ? v : [v]).map(texteStructure) : texteStructure(v);
  }
  function provenanceReference(r) {
    var noms = { HUMAN: "saisi", SOURCE: "documenté", INFERRED: "déduit — à confirmer", UNKNOWN: "origine à qualifier" };
    return "La Fusée · " + r.marque.name + " · " + (noms[r.valeur.provenance] || noms.UNKNOWN)
      + (r.valeur.sourceVersion === null ? "" : " · version " + r.valeur.sourceVersion);
  }
  /* Ce dont l'écran dépend : il se redessine quand l'une de ces valeurs change,
   * y compris la personne connectée, qui verrouille l'acteur. */
  function empreinteContexte() {
    return JSON.stringify([contexte.brands, contexte.choices, contexte.issues, contexte.sharingMode,
      contexte.actorAttestation, contexte.actor, contexte.clientReview]);
  }
  function initialiser(apres) {
    /* La démonstration ne demande rien à La Fusée : ni marques, ni personne. */
    if (window.DEPOT && DEPOT.estDemonstration && DEPOT.estDemonstration()) return;
    if (location.pathname.indexOf("/la-barre/") !== 0) return;
    var avant = empreinteContexte(), etatAvant = etatContexte;
    /* Une relecture garde le contexte déjà reçu jusqu'à sa réponse : sans
     * cela, l'écran redessiné pendant le réseau perdait la personne connectée
     * (l'acteur repassait « déclaré ») et les capacités de partage et de bilan. */
    if (etatContexte !== "recu") etatContexte = "chargement";
    var ids = DEPOT.liste("marques").map(function (m) { return m.id; });
    return fetch("contexte.json" + (ids.length ? "?" + ids.map(function (id) { return "brand=" + encodeURIComponent(id); }).join("&") : ""), { cache: "no-store", credentials: "same-origin" })
      .then(function (r) { if (!r.ok) throw new Error("Références indisponibles"); return r.json(); })
      .then(connecter).catch(function () { etatContexte = "erreur"; })
      .then(function () {
        if (apres && (etatAvant !== etatContexte || avant !== empreinteContexte())) apres();
      });
  }
  /* `bilan` : l'hôte déclare savoir recevoir un bilan de campagne arrêté
   * (POST bilan). Sans cette déclaration, rien n'est proposé ni envoyé.
   * `acteur` : l'hôte authentifie la personne connectée et atteste ses gestes
   * à l'enregistrement (`actorAttestation: "SESSION_V1"`). Sans cette
   * déclaration, l'acteur reste celui choisi sur le poste.
   * `revue` : l'hôte publie la page de revue d'une pièce pour le client et
   * relaie sa réponse (`clientReview: "CLIENT_REVIEW_V1"`, POST revue). Sans
   * cette déclaration, le lien client ne se crée pas (lien-revue.js). */
  function acteurContexte() {
    var a = contexte.actor;
    if (etatContexte !== "recu" || contexte.actorAttestation !== "SESSION_V1" || !a || typeof a.id !== "string" || !a.id) return null;
    return { id: a.id, nom: typeof a.name === "string" && a.name.trim() ? a.name.trim() : null };
  }
  function statutContexte() { return { etat: etatContexte, quand: contexte.generatedAt || null,
    partage: etatContexte === "recu" && contexte.sharingMode === "DOCUMENT_V2",
    bilan: etatContexte === "recu" && contexte.campaignReviewReception === "CAMPAIGN_REVIEW_V1",
    revue: etatContexte === "recu" && contexte.clientReview === "CLIENT_REVIEW_V1",
    acteur: acteurContexte(),
    issues: contexte.issues || [] }; }

  /* Les quatre piliers viennent de la maison : c'est de la doctrine d'agence,
   * pas une loi du métier. Le repli garde le produit debout si la maison ne
   * les déclare pas. */
  var PILIERS = (window.MAISON && MAISON.piliers) || [
    { cle: "A", nom: "Authenticité" }, { cle: "D", nom: "Distinction" },
    { cle: "V", nom: "Valeur" }, { cle: "E", nom: "Engagement" },
  ];

  function champsDuPilier(cle) {
    return CHAMPS.filter(function (c) { return c.pilier === cle; });
  }

  function marque(id) { return DEPOT.trouve("marques", id); }

  function de(marqueId) {
    return vaultDe("marque", marqueId);
  }

  function valeur(marqueId, cle) {
    var v = de(marqueId);
    return v ? v[cle] : null;
  }

  /* ————————————————————— Le catalogue de packs ————————————————————— */

  /* Strictement les packs de cette marque. Un pack sans marque n'appartient
   * pas à tout le monde : il n'appartient à personne, et il attend d'être
   * qualifié. La règle inverse faisait apparaître les boîtes Bonnet Rouge
   * dans le dossier Beignet Paradise. */
  function catalogue(marqueId) {
    if (!marqueId) return [];
    return DEPOT.liste("sku").filter(function (s) {
      return s.marque === marqueId && !s.archive; });
  }

  /* Les packs que personne ne revendique. Ils ne se rangent nulle part tant
   * qu'on ne leur donne pas de marque — et c'est un geste, pas un défaut. */
  function orphelins() {
    return DEPOT.liste("sku").filter(function (s) { return !s.marque && !s.archive; });
  }

  function rattacher(skuId, marqueId) {
    var s = DEPOT.trouve("sku", skuId);
    if (!s) return false;
    s.marque = marqueId || null;
    s.aQualifier = !marqueId || !s.categorie || !s.format;
    DEPOT.tracer("pack rattaché", "sku", null,
      s.nom + " → " + (marqueId ? (marque(marqueId) || {}).nom || marqueId : "sans marque"));
    return true;
  }




  /* ————————————————————— L'arbre des socles ————————————————————— */

  /* Une marque n'est pas plate. FrieslandCampina porte un socle d'entreprise ;
   * Bonnet Rouge porte le sien — « Réussir dès le matin » ; et Bonnet Rouge IMP
   * en porte encore un autre, construit autour de l'enfance et de la famille.
   * Chaque niveau hérite du précédent et peut le spécialiser : ce qui n'est pas
   * réécrit plus bas vaut tel quel, et l'héritage se voit.
   *
   * Sans cet arbre, on écrit trois fois la même promesse — ou on la contredit
   * sans s'en apercevoir. */
  var NIVEAUX = { ombrelle: "clients", marque: "marques", gamme: null };

  /* ————— Les éditions d'une plateforme, par année —————
   *
   * Une plateforme se réécrit d'une année sur l'autre : « The We » est la
   * plateforme EVAP de 2026 ; la mission de 2027 en écrit une autre. Les deux
   * ne doivent pas se marcher dessus. Chaque niveau garde donc sa plateforme
   * permanente (`vault`) et, à côté, une édition par année
   * (`editions["2027"].vault`). Une édition s'adresse par l'identifiant du
   * niveau suivi de l'année : « MQ-br|EVAP@2027 ».
   *
   * Une édition hérite d'abord de la plateforme permanente de son niveau, puis
   * du niveau au-dessus pour la même année, puis de sa plateforme permanente.
   * Elle n'hérite jamais d'une autre année : 2027 ne reprend pas 2026 en douce. */
  var ANNEE = /@(\d{4})$/;
  function edition(id) {
    var s = String(id == null ? "" : id), m = ANNEE.exec(s);
    return m ? { base: s.slice(0, -m[0].length), annee: m[1] } : { base: id, annee: null };
  }
  function avecAnnee(id, annee) {
    var b = edition(id).base;
    return annee ? b + "@" + annee : b;
  }
  function editions(type, id) {
    var n = noeud(type, edition(id).base);
    return n && n.editions ? Object.keys(n.editions).filter(function (a) { return /^\d{4}$/.test(a); }).sort() : [];
  }

  function noeud(type, id, creer) {
    var ed = edition(id);
    if (ed.annee) {
      var b = noeud(type, ed.base, creer);
      if (!b) return null;
      var e = b.editions && b.editions[ed.annee];
      if (!e && creer) { b.editions = b.editions || {}; e = b.editions[ed.annee] = { vault: {} }; }
      /* Lire une édition qui n'existe pas ne la crée pas dans la base. */
      return e || { vault: {} };
    }
    if (type === "ombrelle") return DEPOT.trouve("clients", id);
    if (type === "marque") return marque(id);
    if (type === "gamme") {
      var parts = String(id).split("|");
      var m = marque(parts[0]);
      if (!m) return null;
      m.gammes = m.gammes || {};
      if (!m.gammes[parts[1]]) m.gammes[parts[1]] = { vault: {} };
      return m.gammes[parts[1]];
    }
    return null;
  }

  function nomDe(type, id) {
    var ed = edition(id);
    if (ed.annee) return nomDe(type, ed.base) + " " + ed.annee;
    if (type === "gamme") {
      var parts = String(id).split("|");
      var m = marque(parts[0]);
      return (m ? m.nom : "?") + " " + parts[1];
    }
    var n = noeud(type, id);
    return n ? n.nom : "?";
  }

  function parent(type, id) {
    var ed = edition(id);
    /* Une édition remonte d'abord à la plateforme permanente de son niveau. */
    if (ed.annee) return { type: type, id: ed.base };
    if (type === "gamme") return { type: "marque", id: String(id).split("|")[0] };
    if (type === "marque") {
      var m = marque(id);
      return m && m.clientId ? { type: "ombrelle", id: m.clientId } : null;
    }
    return null;
  }

  function vaultLocal(type, id, creer) {
    var n = noeud(type, id, creer);
    if (!n) return null;
    if (!n.vault) n.vault = {};
    return n.vault;
  }

  function vaultDe(type, id) {
    var local = vaultLocal(type, id);
    if (!local || type !== "marque" || !contexte.brands[id]) return local;
    var lu = Object.assign({}, local, { sources: Object.assign({}, local.sources), inferences: Object.assign({}, local.inferences) });
    CHAMPS.forEach(function (c) {
      var r = reference(type, id, c.cle);
      if (!r) return;
      lu[c.cle] = valeurReference(r); lu.sources[c.cle] = provenanceReference(r);
      delete lu.inferences[c.cle];
      if (r.valeur.provenance === "INFERRED") lu.inferences[c.cle] = { pourquoi: provenanceReference(r), reference: true };
    });
    return lu;
  }

  /* La valeur d'un champ à ce niveau : la sienne si elle existe, sinon celle
   * héritée — et l'écran dit d'où elle vient. */
  /* L'ordre de lecture d'un niveau : lui-même, puis ses parents ; pour une
   * édition, à chaque niveau l'édition de l'année puis la plateforme permanente. */
  function chaine(type, id) {
    var ed = edition(id), out = [], t = type, b = ed.base;
    while (t) {
      if (ed.annee) out.push({ type: t, id: b + "@" + ed.annee });
      out.push({ type: t, id: b });
      var p = parent(t, b);
      t = p && p.type; b = p && p.id;
    }
    return out;
  }

  function plein(x) { return Array.isArray(x) ? x.length : (x !== undefined && x !== null && String(x).trim() !== ""); }

  function herite(type, id, cle) {
    var c = chaine(type, id);
    for (var i = 0; i < c.length; i++) {
      var x = (vaultDe(c[i].type, c[i].id) || {})[cle];
      if (plein(x)) return { valeur: x, propre: i === 0, source: { type: c[i].type, id: c[i].id, nom: nomDe(c[i].type, c[i].id) } };
    }
    return { valeur: null, propre: false, source: null };
  }

  /* La valeur d'un niveau sans ses parents : l'édition de l'année, sinon la
   * plateforme permanente de ce même niveau. */
  function valeurNoeud(type, id, cle) {
    var ed = edition(id);
    var ids = ed.annee ? [id, ed.base] : [id];
    for (var i = 0; i < ids.length; i++) {
      var x = (vaultDe(type, ids[i]) || {})[cle];
      if (plein(x)) return { valeur: x, id: ids[i] };
    }
    return { valeur: null, id: null };
  }

  /* La plateforme qu'un dossier doit lire pour une marque.
   *
   * Une campagne ne sert pas toujours une marque entière : l'EOY 2026 sert la
   * gamme EVAP de trois marques, et le client y a écrit une plateforme propre
   * — « The We Culture » — qui ne vaut ni pour l'IMP ni pour le yaourt. Lire
   * seulement le niveau marque faisait dire « sans idée directrice » à un
   * dossier qui en avait une. Quand la campagne déclare sa gamme, on lit la
   * gamme ; l'héritage remonte seul à la marque puis à l'ombrelle. */
  function gammeDuDossier(p) {
    var c = window.CAMPAGNE && p && p.campagneId ? CAMPAGNE.de(p.campagneId) : null;
    return (c && c.gamme) || ((p && p.sections && p.sections.identite) || {}).gamme || null;
  }

  /* L'année d'un dossier : celle qu'il déclare, sinon celle de sa campagne,
   * de son échéance ou de sa création. Il lit l'édition de cette année. */
  function anneeDuDossier(p) {
    if (!p) return null;
    var i = (p.sections && p.sections.identite) || {};
    var c = window.CAMPAGNE && p.campagneId ? CAMPAGNE.de(p.campagneId) : null;
    var an = function (d) { var m = /^(\d{4})/.exec(String(d || "")); return m ? m[1] : null; };
    return (i.millesime && an(i.millesime)) || (c && (an(c.annee) || an((c.fenetre || {}).debut)))
      || an(i.echeance) || an(p.cree_le) || null;
  }

  function pourDossier(p, marqueId, cle) {
    var g = gammeDuDossier(p), a = anneeDuDossier(p);
    return g ? herite("gamme", avecAnnee(marqueId + "|" + g, a), cle) : herite("marque", avecAnnee(marqueId, a), cle);
  }

  var META = ["inferences", "inferencesLevees", "sources", "revisions", "propositionsNonRetenues"];
  function vide(v) { return v == null || v === "" || (Array.isArray(v) && !v.length); }

  /* Où en est la marque elle-même : une marque fermée, une proposition jamais
   * produite ou une référence d'emballage ne se lisent pas comme une marque
   * vivante — sans ce mot, leur plateforme vide passe pour un oubli. */
  function statutMarque(m) {
    if (!m) return null;
    var mere = m.mere ? DEPOT.trouve("marques", m.mere) : null;
    var bouts = [];
    if (m.archive) bouts.push("archivée");
    else if (m.cloture) bouts.push("clôturée");
    else if (m.statut) bouts.push(m.statut);
    if (m.nature) bouts.push(m.nature);
    if (mere) bouts.push("sous-marque de " + mere.nom);
    return bouts.length ? { texte: bouts.join(" · "),
      motif: (m.archive || m.cloture || {}).motif || m.note || null,
      eteinte: !!(m.archive || m.cloture) } : null;
  }

  /* L'arbre complet : l'ombrelle, ses marques, et les gammes que le catalogue
   * emploie réellement. On n'invente pas une gamme vide. */
  function arbre() {
    var out = [];
    DEPOT.liste("clients").forEach(function (c) {
      var mqs = DEPOT.liste("marques").filter(function (m) { return m.clientId === c.id; });
      if (!mqs.length) return;
      out.push({ type: "ombrelle", id: c.id, nom: c.nom,
        enfants: mqs.map(function (m) {
          var cats = {};
          DEPOT.liste("sku").forEach(function (s) {
            if (s.marque === m.id && s.categorie && !s.archive) cats[s.categorie] = true; });
          DEPOT.liste("projets").forEach(function (p) {
            (p.livrables || []).forEach(function (l) {
              if (l.marqueId === m.id && l.categorie) cats[l.categorie] = true; });
          });
          /* Une gamme qui porte déjà sa plateforme existe, même sans pièce au
           * catalogue : Bonnet Rouge Gold a sa stratégie avant d'avoir son pack. */
          Object.keys(m.gammes || {}).forEach(function (k) {
            var gk = m.gammes[k] || {};
            var vaults = [gk.vault || {}].concat(Object.keys(gk.editions || {}).map(function (a) { return gk.editions[a].vault || {}; }));
            if (vaults.some(function (gv) { return Object.keys(gv).some(function (c) { return META.indexOf(c) === -1 && !vide(gv[c]); }); })) cats[k] = true;
          });
          return { type: "marque", id: m.id, nom: m.nom, statut: statutMarque(m),
            enfants: Object.keys(cats).sort().map(function (k) {
              return { type: "gamme", id: m.id + "|" + k, nom: m.nom + " " + k, enfants: [] };
            }) };
        }) });
    });
    /* Les marques sans client déclaré ne disparaissent pas. */
    var orph = DEPOT.liste("marques").filter(function (m) {
      return !m.clientId || !DEPOT.trouve("clients", m.clientId); });
    if (orph.length) out.push({ type: "ombrelle", id: null, nom: "Sans marque ombrelle",
      enfants: orph.map(function (m) {
        return { type: "marque", id: m.id, nom: m.nom, enfants: [] }; }) });
    return out;
  }

  /* Empiler la révision AVANT d'écrire.
   *
   * `v[cle] = val` effaçait la valeur précédente. Sur un champ de campagne
   * c'est sans conséquence ; sur une plateforme de marque, qui vaut plusieurs
   * années et se révise, c'est la mémoire de la marque qui disparaît. On ne
   * pouvait pas dire quand le positionnement avait changé, ni pourquoi.
   *
   * La règle de la maison, appliquée là où elle manquait le plus : on archive,
   * on ne supprime pas. Une révision sans changement n'en est pas une — on ne
   * consigne que ce qui bouge. */
  function ecrireNiveau(type, id, cle, val, motif) {
    if (plateforme(type, id) || reference(type, id, cle)) return false;
    var v = vaultLocal(type, id, true);
    if (!v) return false;
    var avant = v[cle];
    if (JSON.stringify(avant === undefined ? null : avant) === JSON.stringify(val === undefined ? null : val)) {
      return true;
    }
    v[cle] = val;
    /* Écrire un champ inféré le fait passer au reçu. Le motif de l'inférence
     * ne disparaît pas : il rejoint la trace de ce que le champ a été. */
    if (v.inferences && v.inferences[cle]) {
      v.inferencesLevees = v.inferencesLevees || [];
      v.inferencesLevees.push({ champ: cle, quand: new Date().toISOString(), qui: MAISON.titulaire,
        comment: "réécrit", inference: v.inferences[cle] });
      delete v.inferences[cle];
    }
    var estVide = avant === undefined || avant === null || avant === ""
      || (Array.isArray(avant) && !avant.length);
    if (!estVide) {
      v.revisions = v.revisions || [];
      v.revisions.push({
        quand: new Date().toISOString(), qui: MAISON.titulaire,
        champ: cle, avant: avant, apres: val,
        motif: (motif || "").trim() || null,
      });
    }
    var base = edition(id).base;
    DEPOT.tracer(estVide ? "socle écrit" : "socle révisé", "marques", base,
      nomDe(type, id) + " · " + cle, type === "marque" ? [base] : type === "gamme" ? [String(base).split("|")[0]] : null);
    return true;
  }

  /* Un champ de plateforme peut être inféré : proposé par la préparation à
   * partir d'un document, avec son motif, utilisable et pas opposable. C'est
   * le même contrat que les champs d'un dossier, porté au niveau de la marque. */
  function inference(type, id, cle) {
    var v = vaultDe(type, id);
    return (v && v.inferences && v.inferences[cle]) || null;
  }

  /* Une valeur lue dans un document par le moteur d'ingestion : elle entre
   * comme une inférence, avec son motif et son document, et attend d'être
   * contresignée. La valeur qu'elle remplace reste dans les révisions. */
  function proposer(type, id, cle, val, motif) {
    motif = motif || {};
    if (!ecrireNiveau(type, id, cle, val, motif.document ? "Lu dans « " + motif.document + " »" : null)) return false;
    var v = vaultLocal(type, id, true);
    v.inferences = v.inferences || {};
    v.inferences[cle] = { nature: "ingestion", pourquoi: motif.pourquoi || "Lu dans un document.",
      extrait: motif.extrait || null, document: motif.document || null,
      quand: new Date().toISOString(), qui: MAISON.titulaire };
    return true;
  }

  function contresigner(type, id, cle) {
    if (plateforme(type, id) || reference(type, id, cle)) return false;
    var v = vaultLocal(type, id, true);
    if (!v || !v.inferences || !v.inferences[cle]) return false;
    v.inferencesLevees = v.inferencesLevees || [];
    v.inferencesLevees.push({ champ: cle, quand: new Date().toISOString(), qui: MAISON.titulaire,
      comment: "contresigné", inference: v.inferences[cle] });
    delete v.inferences[cle];
    DEPOT.tracer("socle contresigné", "marques", edition(id).base, nomDe(type, id) + " · " + cle,
      type === "marque" ? [edition(id).base] : null);
    return true;
  }

  function sourceDe(type, id, cle) {
    var v = vaultDe(type, id);
    if (type === "marque" && contexte.brands[id] && !reference(type, id, cle) && v && !vide(v[cle]))
      return "Référence La Barre — champ absent de la plateforme La Fusée";
    return (v && v.sources && v.sources[cle]) || null;
  }

  function inferencesDe(type, id) {
    var v = vaultDe(type, id);
    return v && v.inferences ? Object.keys(v.inferences) : [];
  }

  /* Ce qu'un champ a été avant, du plus récent au plus ancien. */
  function revisions(type, id, cle) {
    var v = vaultDe(type, id);
    if (!v || !v.revisions) return [];
    return v.revisions.filter(function (r) { return !cle || r.champ === cle; })
      .slice().reverse();
  }

  /* Ce qu'un niveau porte en propre, et ce qu'il tient de plus haut. */
  function etatNiveau(type, id) {
    var propres = 0, herites = 0, vides = [];
    CHAMPS.forEach(function (c) {
      var h = herite(type, id, c.cle);
      if (h.propre) propres++;
      else if (h.valeur !== null && h.valeur !== undefined) herites++;
      else vides.push(c);
    });
    return { propres: propres, herites: herites, vides: vides, total: CHAMPS.length };
  }


  /* ————————————————————— Ce qui définit une marque, au-delà du socle ————————————————————— */

  /* Qui décide pour cette marque. Une validation obtenue de quelqu'un qui n'a
   * pas ce pouvoir ne tient pas — et on ne le découvre qu'au moment où elle est
   * contestée. Les contacts vivent au dépôt ; ici on dit lesquels comptent. */
  function decideurs(marqueId) {
    var m = marque(marqueId);
    if (!m) return [];
    var v = vaultDe("marque", marqueId) || {};
    var ids = v.decideurs || [];
    var directs = ids.map(function (id) { return DEPOT.trouve("contacts", id); }).filter(Boolean);
    /* Et ceux du client, qui valent par défaut tant qu'on n'a pas dit mieux. */
    var duClient = DEPOT.liste("contacts").filter(function (c) {
      return c.clientId === m.clientId && ids.indexOf(c.id) === -1; });
    return directs.map(function (c) { return { contact: c, propre: true }; })
      .concat(duClient.map(function (c) { return { contact: c, propre: false }; }));
  }

  /* Les mécaniques de promo que cette marque sait faire. Elles ne s'inventent
   * pas au moment de la campagne : elles ont un historique, un coût, et des
   * marchés où elles marchent. */
  function promos(marqueId) {
    var v = vaultDe("marque", marqueId) || {};
    var declarees = (v.promos || []).slice();
    /* Ce que les packs portent déjà est une promo qui existe, qu'on l'ait
     * déclarée ou non. */
    var vues = {};
    DEPOT.liste("sku").forEach(function (s) {
      if (s.marque === marqueId && s.promo && !s.archive) vues[s.promo] = (vues[s.promo] || 0) + 1;
    });
    Object.keys(vues).forEach(function (k) {
      if (!declarees.some(function (p) { return p.nom === k; }))
        declarees.push({ nom: k, packs: vues[k], parLUsage: true });
    });
    return declarees.map(function (p) {
      return { nom: p.nom, detail: p.detail || null, marches: p.marches || [],
        packs: vues[p.nom] || 0, parLUsage: !!p.parLUsage };
    });
  }

  function ajouterPromo(marqueId, nom, detail) {
    var v = vaultLocal("marque", marqueId);
    if (!v) return false;
    v.promos = v.promos || [];
    if (v.promos.some(function (p) { return O.normalise(p.nom) === O.normalise(nom); })) return false;
    v.promos.push({ nom: nom, detail: detail || null, marches: [] });
    DEPOT.tracer("promo déclarée", "marques", null, nomDe("marque", marqueId) + " · " + nom);
    return true;
  }

  function basculerDecideur(marqueId, contactId) {
    var v = vaultLocal("marque", marqueId);
    if (!v) return false;
    v.decideurs = v.decideurs || [];
    var i = v.decideurs.indexOf(contactId);
    if (i === -1) v.decideurs.push(contactId); else v.decideurs.splice(i, 1);
    return true;
  }



  /* Les fautes connues d'une marque, lues « écrit → correct ». Elles héritent
   * comme le reste : une faute relevée à l'ombrelle vaut pour ses marques. */
  function fautesDe(marqueId) {
    var h = herite("marque", marqueId, "fautes");
    var brut = Array.isArray(h.valeur) ? h.valeur : (h.valeur ? [h.valeur] : []);
    return brut.map(function (x) {
      var parts = String(x).split(/→|->|=>/);
      return { mauvais: (parts[0] || "").trim(), bon: (parts[1] || "").trim() };
    }).filter(function (f) { return f.mauvais; });
  }

  /* Ce qu'un livrable porte de fautif. On regarde ce qui se lit : l'accroche, le
   * nom, la note — pas les identifiants techniques. */
  function fautesSur(l) {
    if (!l.marqueId) return [];
    var fs = fautesDe(l.marqueId);
    if (!fs.length) return [];
    var texte = [(l.kv || {}).copy, l.nom, l.note].filter(Boolean).join("  ");
    return fs.filter(function (f) {
      return new RegExp("\\b" + f.mauvais.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i")
        .test(texte);
    });
  }

  /* ————————————————————— Les packs montrés par un livrable ————————————————————— */

  /* Un livrable déclare les packs qu'elle montre. Sans ce lien, « 0 sur 32 packs
   * retenus » est vrai mais inutile — et surtout, on ne peut pas voir qu'un
   * pack apparaît sur un marché qui ne le vend pas. C'est l'erreur qui fait
   * rappeler une campagne, et elle ne se voit qu'ici. */
  function packsDe(l) {
    return ((l.kv || {}).sku || []).map(function (id) { return DEPOT.trouve("sku", id); })
      .filter(Boolean);
  }

  function basculerPack(l, skuId) {
    if (!l.kv) l.kv = {};
    if (!Array.isArray(l.kv.sku)) l.kv.sku = [];
    var i = l.kv.sku.indexOf(skuId);
    if (i === -1) l.kv.sku.push(skuId); else l.kv.sku.splice(i, 1);
    return true;
  }

  /* Ce que ce livrable montre et qui n'est pas vendu sur son marché. Un pack
   * dont personne n'a renseigné les marchés ne peut rien affirmer : il est
   * signalé à part, comme un contrôle impossible plutôt qu'un contrôle réussi. */
  function packsHorsZone(l) {
    if (!l.marche) return { hors: [], muets: [] };
    var hors = [], muets = [];
    packsDe(l).forEach(function (s) {
      var d = s.marches || [];
      if (!d.length) { muets.push(s); return; }
      if (d.indexOf(l.marche) === -1) hors.push(s);
    });
    return { hors: hors, muets: muets };
  }

  /* Le catalogue proposable à un livrable : celui de sa marque, jamais l'autre.
   * Le cloisonnement vaut ici comme partout. */
  function proposables(l) {
    if (!l.marqueId) return [];
    return catalogue(l.marqueId).filter(function (s) {
      /* Une langue de pack qui contredit celle du marché n'est pas proposée en
       * premier, mais reste choisissable : un marché bilingue existe. */
      return true;
    });
  }

  /* ————————————————————— Créer, archiver, restaurer ————————————————————— */

  /* Un pack se crée à la main quand il n'a pas de packshot au dossier — un
   * nouveau format, une promo qui arrive. La fiche existe avant l'image. */
  function creerSku(marqueId) {
    var s = DEPOT.ajoute("sku", {
      marque: marqueId || null, nom: "Nouveau pack", code: "",
      categorie: null, format: null, variante: null, langue: null,
      promo: null, mentions: [], marches: [],
      vignette: null, production: null, review: null, espace: null,
      aQualifier: true, creeLe: new Date().toISOString(),
    });
    DEPOT.tracer("pack créé", "sku", null, s.nom);
    return s;
  }

  /* On n'efface pas un pack : on l'archive. Une campagne passée peut le
   * montrer, et un fichier supprimé est une trace qui manque le jour où
   * quelqu'un demande ce qu'on avait imprimé. Il sort des catalogues, il
   * reste au dépôt, et il revient d'un geste. */
  function archiver(skuId, motif) {
    var s = DEPOT.trouve("sku", skuId);
    if (!s) return false;
    s.archive = { quand: new Date().toISOString(), motif: motif || null,
      par: MAISON.titulaire };
    DEPOT.tracer("pack archivé", "sku", null, s.nom + (motif ? " — " + motif : ""));
    return true;
  }

  function restaurer(skuId) {
    var s = DEPOT.trouve("sku", skuId);
    if (!s) return false;
    delete s.archive;
    DEPOT.tracer("pack restauré", "sku", null, s.nom);
    return true;
  }

  function archives(marqueId) {
    return DEPOT.liste("sku").filter(function (s) {
      return s.archive && (!marqueId || s.marque === marqueId); });
  }

  /* ————————————————————— La fiche d'un pack ————————————————————— */

  /* Un SKU n'est pas une vignette : c'est un article, avec un code, des
   * mentions obligatoires qui changent d'un pays à l'autre, et une liste de
   * marchés où il est réellement distribué. Le montrer sur un marché où il ne
   * l'est pas est l'erreur qui fait rappeler une campagne — et elle ne se voit
   * qu'à la fiche. */

  /* ————————————————————— Les relations descendent ————————————————————— */

  /* Une base de données, ce n'est pas des listes globales qu'on filtre à
   * l'œil : c'est des relations. Un pack de Beignet Paradise ne peut pas être
   * distribué au Ghana — Beignet Paradise n'y est pas — et sa catégorie n'est
   * pas « lait évaporé ». Proposer les seize marchés du référentiel et les
   * cinq catégories laitières à toutes les marques, c'est inviter la faute. */

  function clientDe(marqueId) {
    var m = marque(marqueId);
    return m && m.clientId ? DEPOT.trouve("clients", m.clientId) : null;
  }

  /* Les marchés où ce client opère. Déclarés s'il en a, sinon déduits de ce que
   * ses marques ont réellement produit — le référentiel se remplit par l'usage. */
  function marchesDuClient(clientId) {
    var c = clientId ? DEPOT.trouve("clients", clientId) : null;
    var vus = {};
    if (c && (c.marches || []).length) {
      c.marches.forEach(function (id) { vus[id] = true; });
    } else {
      var siennes = DEPOT.liste("marques").filter(function (m) { return m.clientId === clientId; })
        .map(function (m) { return m.id; });
      DEPOT.liste("projets").forEach(function (p) {
        var ident = p.sections.identite || {};
        var concerne = ident.clientId === clientId
          || (ident.marqueIds || []).some(function (x) { return siennes.indexOf(x) !== -1; });
        (p.livrables || []).forEach(function (l) {
          if (l.annule || !l.marche) return;
          if (concerne || siennes.indexOf(l.marqueId) !== -1) vus[l.marche] = true;
        });
      });
      DEPOT.liste("sku").forEach(function (s) {
        if (siennes.indexOf(s.marque) === -1) return;
        (s.marches || []).forEach(function (id) { vus[id] = true; });
      });
    }
    return Object.keys(vus).map(function (id) { return DEPOT.trouve("marches", id); })
      .filter(Boolean);
  }

  /* Les catégories de produit de ce client. Le lait a IMP, EVAP, SCM, UHT et
   * yaourt ; un pâtissier n'en a aucune. Elles se déclarent, ou se déduisent
   * de ce que le catalogue emploie. */
  function categoriesDuClient(clientId) {
    var c = clientId ? DEPOT.trouve("clients", clientId) : null;
    if (c && (c.categories || []).length) {
      var noms = c.categoriesNoms || {};
      return c.categories.map(function (k) {
        if (noms[k]) return { cle: k, nom: noms[k] };
        var t = CATEGORIES.filter(function (x) { return x.cle === k; })[0];
        return t || { cle: k, nom: k };
      });
    }
    var siennes = DEPOT.liste("marques").filter(function (m) { return m.clientId === clientId; })
      .map(function (m) { return m.id; });
    var vus = {};
    DEPOT.liste("sku").forEach(function (s) {
      if (siennes.indexOf(s.marque) !== -1 && s.categorie) vus[s.categorie] = true; });
    DEPOT.liste("projets").forEach(function (p) {
      (p.livrables || []).forEach(function (l) {
        if (siennes.indexOf(l.marqueId) !== -1 && l.categorie) vus[l.categorie] = true; });
    });
    return Object.keys(vus).sort().map(function (k) {
      var t = CATEGORIES.filter(function (x) { return x.cle === k; })[0];
      return t || { cle: k, nom: k };
    });
  }

  /* Ce qu'on propose sur la fiche d'un pack : ce que sa marque permet, et rien
   * d'autre. Les listes viennent de la relation, jamais du référentiel entier. */

  /* Un client qui n'a pas encore de catégories n'en a aucune à proposer — et
   * il faut bien qu'il puisse en créer une. Elles lui appartiennent : « Boîte »
   * et « Sachet » chez un pâtissier n'ont rien à voir avec « EVAP » et « UHT ». */
  function ajouterCategorie(clientId, cle, nom) {
    var c = DEPOT.trouve("clients", clientId);
    if (!c) return false;
    c.categories = c.categories || [];
    var k = String(cle).trim();
    if (!k) return false;
    if (c.categories.indexOf(k) !== -1) return false;
    c.categories.push(k);
    if (nom && nom !== k) {
      c.categoriesNoms = c.categoriesNoms || {};
      c.categoriesNoms[k] = nom;
    }
    DEPOT.tracer("catégorie déclarée", "clients", c.id, c.nom + " · " + k);
    return true;
  }

  function marchesPossibles(sku) {
    var c = clientDe(sku.marque);
    var l = marchesDuClient(c ? c.id : null);
    /* Un marché déjà coché reste proposé même s'il sort du périmètre déduit :
     * on ne fait pas disparaître une donnée existante. */
    (sku.marches || []).forEach(function (id) {
      if (!l.some(function (m) { return m.id === id; })) {
        var m = DEPOT.trouve("marches", id);
        if (m) l.push(m);
      }
    });
    return l;
  }

  function categoriesPossibles(sku) {
    var c = clientDe(sku.marque);
    var l = categoriesDuClient(c ? c.id : null);
    if (sku.categorie && !l.some(function (x) { return x.cle === sku.categorie; })) {
      var t = CATEGORIES.filter(function (x) { return x.cle === sku.categorie; })[0];
      l = l.concat([t || { cle: sku.categorie, nom: sku.categorie }]);
    }
    return l;
  }

  /* Les vocabulaires fermés. Écrits à la main, « IMP » et « lait en poudre »
   * sont deux catégories pour la machine et une seule pour l'œil : plus rien
   * n'est comparable, et le catalogue ne se filtre plus. */
  var CATEGORIES = [
    { cle: "IMP",    nom: "IMP — lait en poudre" },
    { cle: "EVAP",   nom: "EVAP — lait évaporé" },
    { cle: "SCM",    nom: "SCM — lait concentré sucré" },
    { cle: "UHT",    nom: "UHT — lait à boire" },
    { cle: "YAOURT", nom: "Yaourt" },
  ];

  /* Les variantes appartiennent à la marque : Bonnet Rouge en a quatre, Peak
   * deux. Une liste unique mélangerait les gammes. */
  var VARIANTES = {
    "MQ-br":   ["Rouge", "Bleu", "Gold", "Délice"],
    "MQ-peak": ["Regular", "Green", "Full Cream", "Low Fat"],
  };
  function variantesDe(marqueId) {
    if (VARIANTES[marqueId]) return VARIANTES[marqueId];
    /* Pour les autres marques, ce que le catalogue emploie déjà. */
    var vus = {};
    DEPOT.liste("sku").forEach(function (s) {
      if (s.marque === marqueId && s.variante) vus[s.variante] = true; });
    return Object.keys(vus);
  }

  function promosConnues() {
    var vus = {};
    DEPOT.liste("sku").forEach(function (s) { if (s.promo) vus[s.promo] = true; });
    return Object.keys(vus).sort();
  }

  /* La fiche d'un pack. Chaque champ dit à qui il appartient : le code article
   * est celui du client, pas le nôtre — l'absence se réclame, elle ne se
   * remplit pas au jugé. */
  var FICHE = [
    { cle: "nom",        nom: "Nom du pack",     type: "texte" },
    { cle: "categorie",  nom: "Catégorie",       type: "choix",
      options: function (s) { return categoriesPossibles(s); },
      aide: "Les catégories de ce client. Un pâtissier n'a pas de lait évaporé." },
    { cle: "format",     nom: "Format",          type: "texte", aide: "16g, 400g, 1L…" },
    { cle: "variante",   nom: "Variante",        type: "choix",
      options: function (s) { return variantesDe(s.marque); },
      vide: "— aucune variante —" },
    { cle: "langue",     nom: "Langue du pack",  type: "choix",
      options: [{ cle: "fr", nom: "Français" }, { cle: "en", nom: "Anglais" },
                { cle: "fr-en", nom: "Bilingue" }] },
    { cle: "promo",      nom: "Mécanique promo", type: "choix",
      options: promosConnues, vide: "— version normale —" },
    { cle: "code",       nom: "Code article",    type: "texte", poste: "clientele",
      aide: "Celui du client. C'est lui qui fait foi en production — il se réclame, "
          + "il ne s'invente pas." },
    { cle: "mentions",   nom: "Mentions obligatoires", type: "puces", poste: "clientele",
      aide: "Elles changent d'un pays à l'autre et viennent du client. "
          + "Leur absence se découvre à l'impression." },
  ];

  /* Où ce pack est réellement distribué. Un pack montré sur un marché qui ne le
   * vend pas est un rappel de campagne. */
  function distribution(skuId) {
    var s = DEPOT.trouve("sku", skuId);
    if (!s) return [];
    return (s.marches || []).map(function (id) { return DEPOT.trouve("marches", id); })
      .filter(Boolean);
  }

  /* Où ce pack est montré : les livrables qui le déclarent. C'est la relation que
   * le §2 du modèle réclame — « cet asset est utilisé où ? ». */
  function usage(skuId) {
    var s = DEPOT.trouve("sku", skuId);
    if (!s) return [];
    var out = [];
    DEPOT.liste("projets").forEach(function (p) {
      (p.livrables || []).forEach(function (l) {
        if (l.annule) return;
        if (((l.kv || {}).sku || []).indexOf(skuId) === -1) return;
        out.push({ projet: p, livrable: l,
          marche: l.marche ? DEPOT.trouve("marches", l.marche) : null });
      });
    });
    return out;
  }

  /* Ce qui cloche sur ce pack, et ce que ça coûte. */
  function controles(skuId) {
    var s = DEPOT.trouve("sku", skuId);
    if (!s) return [];
    var d = distribution(skuId);
    var u = usage(skuId);
    var out = [];

    if (!s.marque) out.push({ quoi: "Rattaché à une marque", ok: false,
      cout: "sans marque, ce pack n'entre dans aucun catalogue et aucune campagne ne peut le montrer" });
    if (!s.categorie || !s.format) out.push({ quoi: "Catégorie et format lus", ok: false,
      cout: "le nom du fichier ne les dit pas — impossible de savoir de quel article il s'agit" });
    if (!s.code) out.push({ quoi: "Code article", ok: false, aQui: "clientele",
      cout: "il vient du client — sans lui, la production ne sait pas quel article elle imprime" });
    if (!(s.mentions || []).length) out.push({ quoi: "Mentions obligatoires", ok: false, aQui: "clientele",
      cout: "elles viennent du client et changent par pays ; leur absence se découvre à l'impression, et se paie en rappel" });
    if (!d.length) out.push({ quoi: "Marchés de distribution", ok: false,
      cout: "on ne saura pas si ce pack est montré là où il n'est pas vendu" });
    if (s.espace === "CMYK") out.push({ quoi: "Espace colorimétrique", ok: false,
      cout: "fichier CMYK : bon pour l'impression, faux sur tout format digital" });

    /* Le contrôle qui vaut le plus : montré là où il n'est pas vendu. */
    var horsZone = u.filter(function (x) {
      return x.marche && d.length && !d.some(function (m) { return m.id === x.marche.id; });
    });
    if (horsZone.length) out.push({ quoi: "Montré seulement où il est vendu", ok: false,
      cout: horsZone.length + (horsZone.length > 1 ? " livrables le montrent" : " livrable le montre")
        + " sur un marché où il n'est pas distribué : "
        + horsZone.map(function (x) { return x.marche.code; }).join(", ") });

    return out;
  }

  function ecrireSku(skuId, cle, val) {
    var s = DEPOT.trouve("sku", skuId);
    if (!s) return false;
    s[cle] = val;
    s.aQualifier = !s.marque || !s.categorie || !s.format;
    DEPOT.tracer("fiche pack", "sku", null, s.nom + " · " + cle);
    return true;
  }

  /* ————————————————————— Où la marque est distribuée ————————————————————— */

  /* Déduit de l'usage : un marché où la marque a déjà produit un livrable est un
   * marché où elle est distribuée. Le référentiel se remplit en travaillant. */
  function marches(marqueId) {
    var vus = {};
    (de(marqueId) || {}).marches && (de(marqueId).marches || []).forEach(function (id) { vus[id] = "déclaré"; });
    DEPOT.liste("projets").forEach(function (p) {
      (p.livrables || []).forEach(function (l) {
        if (l.annule || !l.marche) return;
        if (l.marqueId === marqueId) vus[l.marche] = vus[l.marche] || "par l'usage";
      });
    });
    return Object.keys(vus).map(function (id) {
      var m = DEPOT.trouve("marches", id);
      return m ? { marche: m, origine: vus[id] } : null;
    }).filter(Boolean);
  }

  /* ————————————————————— Ce qu'une campagne en retient ————————————————————— */

  /* La sélection : c'est ça, une campagne. Le vault dit ce qui existe, la
   * campagne dit ce qu'elle en prend — et l'écart entre les deux est une
   * information, pas un oubli. */
  function selection(p, marqueId) {
    var pieces = (p.livrables || []).filter(function (l) {
      return !l.annule && l.marqueId === marqueId; });
    var mk = {};
    pieces.forEach(function (l) { if (l.marche) mk[l.marche] = true; });

    var retenus = {};
    pieces.forEach(function (l) {
      ((l.kv || {}).sku || []).forEach(function (s) { retenus[s] = true; });
    });

    var cat = catalogue(marqueId);
    var dispo = marches(marqueId);
    return {
      marque: marque(marqueId),
      pieces: pieces.length,
      marchesRetenus: Object.keys(mk).map(function (id) { return DEPOT.trouve("marches", id); }).filter(Boolean),
      marchesDisponibles: dispo.length,
      skuRetenus: Object.keys(retenus).length,
      skuCatalogue: cat.length,
      skuAQualifier: cat.filter(function (s) { return s.aQualifier; }).length,
      catalogue: cat,
    };
  }


  /* Les campagnes qui servent cette marque. Le lien passe par le livrable quand
   * elle porte sa marque — mais un dossier mono-marque n'a jamais eu besoin de
   * le répéter sur chaque livrable : son identité le dit. Ne lire que le premier
   * cassait le lien pour tous les dossiers d'avant les campagnes multi-marques. */
  function campagnesDe(marqueId) {
    var m = marque(marqueId);
    return DEPOT.liste("projets").filter(function (p) {
      if ((p.livrables || []).some(function (l) { return l.marqueId === marqueId; })) return true;
      var ident = p.sections.identite || {};
      if (m && ident.marque && O.normalise(ident.marque) === O.normalise(m.nom)) return true;
      return m && m.socle === p.id;
    });
  }

  /* ————————————————————— L'état d'un vault ————————————————————— */

  function etat(marqueId) {
    var v = de(marqueId) || {};
    var ecrits = CHAMPS.filter(function (c) {
      var x = v[c.cle];
      return Array.isArray(x) ? x.length : (x !== undefined && x !== null && String(x).trim() !== "");
    });
    var cat = catalogue(marqueId);
    return {
      champs: CHAMPS.length, ecrits: ecrits.length,
      manquants: CHAMPS.filter(function (c) { return ecrits.indexOf(c) === -1; }),
      packs: cat.length, aQualifier: cat.filter(function (s) { return s.aQualifier; }).length,
      marches: marches(marqueId).length,
      campagnes: campagnesDe(marqueId),
    };
  }

  /* L'écriture au niveau marque passe par la même porte : une seule façon
   * d'écrire dans un socle, donc une seule façon de le réviser. */
  function ecrire(marqueId, cle, val, motif) {
    return ecrireNiveau("marque", marqueId, cle, val, motif);
  }

  return { CHAMPS: CHAMPS, PILIERS: PILIERS, champsDuPilier: champsDuPilier, FICHE: FICHE, CATEGORIES: CATEGORIES,
    plateforme: plateforme, marquesDisponibles: marquesDisponibles, admettreMarque: admettreMarque,
    connecter: connecter, initialiser: initialiser, reference: reference, statutContexte: statutContexte,
    revisions: revisions, inference: inference, contresigner: contresigner, proposer: proposer, inferencesDe: inferencesDe, sourceDe: sourceDe,
    clientDe: clientDe, marchesDuClient: marchesDuClient, categoriesDuClient: categoriesDuClient,
    marchesPossibles: marchesPossibles, categoriesPossibles: categoriesPossibles,
    ajouterCategorie: ajouterCategorie,
    arbre: arbre, statutMarque: statutMarque, herite: herite, pourDossier: pourDossier,
    edition: edition, avecAnnee: avecAnnee, editions: editions, anneeDuDossier: anneeDuDossier, valeurNoeud: valeurNoeud, chaine: chaine, gammeDuDossier: gammeDuDossier, vaultDe: vaultDe, ecrireNiveau: ecrireNiveau,
    etatNiveau: etatNiveau, nomDe: nomDe, parent: parent, campagnesDe: campagnesDe,
    decideurs: decideurs, promos: promos, ajouterPromo: ajouterPromo,
    fautesDe: fautesDe, fautesSur: fautesSur,
    packsDe: packsDe, basculerPack: basculerPack, packsHorsZone: packsHorsZone,
    proposables: proposables,
    basculerDecideur: basculerDecideur,
    variantesDe: variantesDe, de: de, valeur: valeur, ecrire: ecrire,
    distribution: distribution, usage: usage, controles: controles, ecrireSku: ecrireSku,
    creerSku: creerSku, archiver: archiver, restaurer: restaurer, archives: archives,
    catalogue: catalogue, orphelins: orphelins, rattacher: rattacher,
    marches: marches, selection: selection, etat: etat };
})();
