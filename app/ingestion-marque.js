/* ingestion-marque.js — remplir la plateforme d'une marque d'un coup.
 *
 * Trois façons : faire rédiger la plateforme par le moteur à partir du cadrage
 * d'une mission ; joindre un document (plateforme, étude) que le moteur lit
 * pour proposer des valeurs ; ou écrire soi-même les champs qui manquent. Le
 * moteur est Codex, connecté au compte ChatGPT de l'agence : sur le serveur,
 * un administrateur le connecte une fois avec un code d'OpenAI.
 *
 * Ce que le moteur propose n'est jamais écrit sans qu'on le choisisse, et
 * entre comme une proposition à confirmer : chaque champ garde d'où il vient.
 * Un champ déjà écrit n'est remplacé que si on le coche, et sa valeur
 * précédente reste dans ses révisions.
 */

window.INGESTION_MARQUE = (function () {
  var el = O.el;
  var FORMATS = ".pdf,.docx,.pptx,.xlsx,.txt,.md,.csv,.json,.png,.jpg,.jpeg,.webp";
  var PLAFOND = 20 * 1024 * 1024;

  function vide(v) {
    return v === null || v === undefined || (Array.isArray(v) ? !v.length : !String(v).trim());
  }
  function texte(v) { return Array.isArray(v) ? v.join(" · ") : String(v || ""); }
  function pluriel(n, un, plusieurs) { return n + " " + (n > 1 ? plusieurs : un); }

  /* Les champs qu'on peut écrire à ce niveau : ceux qu'une plateforme La Fusée
   * ne tient pas déjà. */
  function ecrivables(type, id) {
    if (VAULT.plateforme(type, id)) return [];
    return VAULT.CHAMPS.filter(function (c) { return !VAULT.reference(type, id, c.cle); });
  }

  /* Les missions qui écrivent cette plateforme : celles de la marque, et pour une
   * gamme, celles qui déclarent cette gamme. Pour une édition annuelle, celles
   * de cette année seulement. */
  function missionsDe(type, id) {
    var ed = VAULT.edition ? VAULT.edition(id) : { base: id, annee: null };
    var marque = String(ed.base).split("|")[0], gamme = type === "gamme" ? String(ed.base).split("|")[1] : null;
    if (type !== "marque" && type !== "gamme") return [];
    return DEPOT.liste("projets").filter(function (p) {
      var i = (p.sections && p.sections.identite) || {};
      if (p.fusionne || (i.marqueIds || []).indexOf(marque) === -1) return false;
      if (ed.annee && VAULT.anneeDuDossier && VAULT.anneeDuDossier(p) !== ed.annee) return false;
      var g = VAULT.gammeDuDossier ? VAULT.gammeDuDossier(p) : i.gamme;
      return gamme ? g === gamme : true;
    }).filter(function (p) { return SECTIONS_CADRAGE.some(function (sec) { return !vide(lignesSection(p, sec).join("")); }); });
  }

  /* Ce que le moteur lit pour rédiger : le cadrage de la mission, et tout ce
   * que l'étape précédente a établi autour — les réserves des insights, les
   * chiffres des dossiers de la même marque, le brief de plateforme de la
   * marque, et la plateforme déjà écrite, pour qu'il ne la recopie pas. */
  var SECTIONS_CADRAGE = ["identite", "brief", "briefback", "socle", "strategie"];
  function enTexte(x) {
    if (Array.isArray(x)) return x.map(enTexte).filter(Boolean).join(" · ");
    if (x && typeof x === "object") return Object.keys(x).filter(function (k) { return !/^_|^id$|Ids?$/.test(k); })
      .map(function (k) { var v = enTexte(x[k]); return v ? k + " : " + v : ""; }).filter(Boolean).join(" ; ");
    return x == null ? "" : String(x);
  }
  function lignesSection(p, sec) {
    var v = (p.sections || {})[sec], out = [];
    if (!v || typeof v !== "object") return out;
    Object.keys(v).forEach(function (k) {
      var x = v[k];
      if (/Id$|Ids$/.test(k) || vide(x) || (typeof x === "object" && !Array.isArray(x))) return;
      var aSigner = p.inferences && p.inferences[sec + "." + k] ? " [proposé, à contresigner]" : "";
      out.push("- " + k + aSigner + " : " + (Array.isArray(x) ? "\n    · " + x.map(enTexte).join("\n    · ") : String(x)));
    });
    return out;
  }
  function texteCadrage(p, type, id) {
    var annee = VAULT.anneeDuDossier ? VAULT.anneeDuDossier(p) : null;
    var lignes = ["Mission « " + (p.nom || p.id) + " »" + (p.ref ? " (" + p.ref + ")" : "") + (annee ? ", plateforme de " + annee : "")];
    SECTIONS_CADRAGE.forEach(function (sec) {
      var bloc = lignesSection(p, sec);
      if (bloc.length) lignes.push("", "## " + sec, bloc.join("\n"));
    });
    (p.insights || []).forEach(function (n, i) {
      var ps = n.passes || {}, t = ps.temps || {};
      if (i === 0) lignes.push("", "## insights");
      lignes.push("- " + (ps.phrase || "") + (ps.longue ? "\n  " + ps.longue : "")
        + (t.situation || t.tension || t.empeche ? "\n  situation : " + (t.situation || "") + " / tension : " + (t.tension || "") + " / ce qui empêche : " + (t.empeche || "") : "")
        + (n.sources || []).map(function (s) { return "\n  source : " + s.quoi; }).join("")
        + (n.infere && n.infere.pourquoi ? "\n  réserves : " + n.infere.pourquoi : ""));
    });
    /* Les chiffres : ceux de la mission, puis ceux des dossiers de la même marque
     * (et de la même gamme), où l'étape précédente les a rangés. */
    var ident = (p.sections && p.sections.identite) || {};
    var mid = (ident.marqueIds || [])[0], g = VAULT.gammeDuDossier ? VAULT.gammeDuDossier(p) : ident.gamme;
    var chiffres = [];
    [p].concat(DEPOT.liste("projets").filter(function (x) {
      var xi = (x.sections && x.sections.identite) || {};
      return x !== p && !x.fusionne && mid && (xi.marqueIds || []).indexOf(mid) !== -1 && (!g || !VAULT.gammeDuDossier || VAULT.gammeDuDossier(x) === g);
    })).forEach(function (x) {
      (x.chiffres || []).forEach(function (c) {
        if (chiffres.length < 60) chiffres.push("- " + (c.quoi || "") + " : " + (c.valeur || "") + (c.source ? " — " + c.source : "")
          + (x !== p ? " (dossier « " + (x.nom || x.id) + " »)" : ""));
      });
    });
    if (chiffres.length) lignes.push("", "## chiffres", chiffres.join("\n"));
    var m = mid ? DEPOT.trouve("marques", mid) : null;
    var t = window.BRIEFS && BRIEFS.def ? BRIEFS.def("plateforme") : null;
    var bp = m && t ? BRIEFS.lire(t, m) : null;
    if (bp) {
      var bl = Object.keys(bp).filter(function (k) { return k !== "inferences" && !vide(bp[k]); })
        .map(function (k) { return "- " + k + " : " + enTexte(bp[k]); });
      if (bl.length) lignes.push("", "## brief de plateforme de la marque (socle commun à ses gammes)", bl.join("\n"));
    }
    if (type && id) {
      var deja = VAULT.CHAMPS.map(function (c) {
        var h = VAULT.herite(type, id, c.cle);
        if (vide(h.valeur)) return null;
        return "- " + c.cle + (h.propre ? " (écrit pour " + VAULT.nomDe(type, id) + ")" : " (hérité de " + h.source.nom + ")") + " : " + texte(h.valeur);
      }).filter(Boolean);
      if (deja.length) lignes.push("", "## plateforme déjà écrite", deja.join("\n"));
    }
    return lignes.join("\n");
  }

  function ouvrir(type, id, quand, options) {
    var nom = VAULT.nomDe(type, id);
    var champs = ecrivables(type, id);
    if (!champs.length) {
      PANNEAU.ouvrir("Importer des informations", nom, el("div", {},
        el("p", {}, "La plateforme de " + nom + " est lue dans La Fusée : elle s’y complète."),
        el("button.b.nu", { type: "button", onclick: PANNEAU.fermer }, "Fermer")));
      return;
    }
    var missions = missionsDe(type, id);
    var mode = missions.length ? "mission" : "document";
    var zone = el("div");
    function dessiner() {
      O.vider(zone);
      zone.appendChild(UI.modes([].concat(missions.length ? [{ cle: "mission", nom: "Rédiger depuis une mission" }] : [],
        [{ cle: "document", nom: "Depuis un document" }, { cle: "saisie", nom: "Saisir à la main" }]),
        mode, function (m) { mode = m; dessiner(); }, { titre: "Façon d’importer" }));
      zone.appendChild(mode === "saisie" ? saisie(type, id, champs, quand)
        : mode === "mission" ? redaction(type, id, champs, quand, missions, options && options.mission)
        : document_(type, id, champs, quand));
    }
    dessiner();
    PANNEAU.ouvrir("Importer des informations", nom, zone);
  }

  /* ————————————————————— Saisir à la main ————————————————————— */

  function saisie(type, id, champs, quand) {
    var manquants = champs.filter(function (c) { return vide(VAULT.herite(type, id, c.cle).valeur); });
    if (!manquants.length) return el("p.ing-note", {}, "Tous les champs de la plateforme sont écrits. Pour en changer un, ouvrez-le sur la page.");
    var f = FORM.rendre(manquants, {}, {});
    return el("div.ing", {},
      el("p.ing-note", {}, pluriel(manquants.length, "champ manque", "champs manquent")
        + ". Écrivez ceux que vous connaissez ; les autres restent vides."),
      f.noeud,
      el("div.form-actions", {},
        el("button.b.or", { type: "button", onclick: function () {
          var v = f.valeurs(), n = 0;
          manquants.forEach(function (c) {
            if (!vide(v[c.cle]) && VAULT.ecrireNiveau(type, id, c.cle, v[c.cle])) n++;
          });
          if (!n) { AVIS.refus("Aucun champ n’est rempli."); return; }
          DEPOT.enregistrer(); PANNEAU.fermer(); quand();
          AVIS.fait(pluriel(n, "champ écrit", "champs écrits") + " dans la plateforme de " + VAULT.nomDe(type, id) + ".");
        } }, "Enregistrer"),
        el("button.b.nu", { type: "button", onclick: PANNEAU.fermer }, "Annuler")));
  }

  /* ————————————————————— Le moteur ————————————————————— */

  /* L'état du moteur dans `etat` ; `pret(ok)` dit si l'on peut lancer. Quand le
   * moteur du serveur n'est pas connecté, un administrateur le connecte ici :
   * OpenAI donne un lien et un code, le panneau attend la fin de la connexion. */
  function verifierMoteur(etat, pret) {
    etat.textContent = "Vérification du moteur…";
    fetch("ingestion/etat", { cache: "no-store" }).then(function (r) { return r.json(); })
      .then(function (e) {
        O.vider(etat);
        etat.appendChild(document.createTextNode(e.ok ? "Moteur : " + e.moteur + ". Comptez deux à cinq minutes."
          : (e.raison || "Le moteur n’est pas disponible.")));
        if (!e.ok && e.connectable) etat.appendChild(el("button.b.nu", { type: "button", onclick: function () { connecter(etat, pret); } }, "Connecter le moteur"));
        pret(!!e.ok);
      })
      .catch(function () { etat.textContent = "Le moteur n’est pas joignable. La saisie à la main reste possible."; pret(false); });
  }

  function connecter(etat, pret) {
    O.vider(etat);
    etat.textContent = "Demande d’un code à OpenAI…";
    fetch("moteur/connexion", { method: "POST", headers: { "X-La-Barre": "1" } })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (x) {
        if (x.d.connecte) { verifierMoteur(etat, pret); return; }
        if (!x.ok || !x.d.code) { etat.textContent = x.d.quoi || "La connexion n’a pas pu commencer."; return; }
        O.vider(etat);
        etat.appendChild(el("span.ing-code", {},
          "Ouvrez ", el("a", { href: x.d.url, target: "_blank", rel: "noopener" }, x.d.url),
          ", connectez-vous au compte ChatGPT de l’agence, puis saisissez le code ",
          el("strong", {}, x.d.code), ". Il expire dans 15 minutes."));
        attendre(etat, pret, Date.now() + 15 * 60 * 1000);
      })
      .catch(function () { etat.textContent = "La connexion n’a pas pu commencer. Réessayez."; });
  }

  function attendre(etat, pret, limite) {
    setTimeout(function () {
      if (!etat.isConnected) return;
      fetch("moteur/connexion", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (c) {
        if (c.resultat === "connecte") { verifierMoteur(etat, pret); AVIS.fait("Le moteur est connecté."); return; }
        if (c.resultat === "echec" || Date.now() > limite) { etat.textContent = "La connexion n’a pas abouti. Recommencez."; return; }
        attendre(etat, pret, limite);
      }).catch(function () { attendre(etat, pret, limite); });
    }, 4000);
  }

  function lancer(corps, origine, bouton, libelle, etat, resultat, type, id, champs, quand) {
    bouton.disabled = true;
    bouton.textContent = "En cours…";
    O.vider(resultat);
    function relever(tache) {
      return new Promise(function (ok) { setTimeout(ok, 4000); }).then(function () {
        if (!etat.isConnected) return { ok: false, quoi: "" };
        return fetch("ingestion/tache/" + encodeURIComponent(tache), { cache: "no-store" })
          .then(function (r) { return r.json(); }, function () { return { fin: false }; })
          .then(function (d) { return d.fin ? d : relever(tache); });
      });
    }
    return fetch("ingestion/marque", { method: "POST", headers: { "Content-Type": "application/json", "X-La-Barre": "1" },
      body: JSON.stringify(corps) })
      .then(function (r) { return r.json(); })
      .then(function (d) { return d.ok && d.tache ? relever(d.tache) : d; })
      .then(function (d) {
        bouton.disabled = false; bouton.textContent = libelle;
        if (!d.ok) { etat.textContent = d.quoi || "Le moteur n’a pas abouti."; return; }
        etat.textContent = "";
        resultat.appendChild(propositions(type, id, champs, d, origine, quand));
        resultat.scrollIntoView({ block: "start" });
      }).catch(function () {
        bouton.disabled = false; bouton.textContent = libelle;
        etat.textContent = "Le moteur n’a pas abouti. Réessayez.";
      });
  }

  function demande(type, id, champs) {
    return {
      cible: { nom: VAULT.nomDe(type, id), rang: { ombrelle: "entreprise", marque: "marque", gamme: "gamme" }[type] },
      champs: champs.map(function (c) { return { cle: c.cle, nom: c.nom, aide: c.aide || "", type: c.type }; }),
    };
  }

  /* ————————————————————— Rédiger depuis une mission ————————————————————— */

  function redaction(type, id, champs, quand, missions, choisie) {
    var boite = el("div.ing");
    if (DEPOT.estDemonstration && DEPOT.estDemonstration()) {
      boite.appendChild(el("p.ing-note", {}, "La démonstration ne rédige pas. Dans l’agence, le moteur écrit ici une première version de la plateforme à partir du cadrage d’une mission."));
      return boite;
    }
    var choix = missions.some(function (p) { return p.id === choisie; }) ? choisie : missions[0].id;
    var liste = el("div.ing-missions", { role: "radiogroup", "aria-label": "Mission" }, missions.map(function (p) {
      var r = el("input", { type: "radio", name: "ing-mission", id: "ing-m-" + p.id, value: p.id });
      r.checked = p.id === choix;
      r.addEventListener("change", function () { choix = p.id; });
      return el("label.ing-mission", { for: "ing-m-" + p.id }, r, el("span", {}, (p.ref ? p.ref + " · " : "") + (p.nom || p.id)));
    }));
    var etat = el("p.ing-etat", { role: "status" });
    var libelle = "Rédiger la plateforme";
    var bouton = el("button.b.or", { type: "button", disabled: true }, libelle);
    var resultat = el("div.ing-resultat");
    boite.appendChild(el("p.ing-note", {}, "Le moteur lit le cadrage de la mission (brief, briefback, stratégie, insights) et propose une première version de chaque champ. Rien n’est écrit sans votre choix ; chaque champ retenu reste à contresigner."));
    boite.appendChild(liste);
    boite.appendChild(el("div.form-actions", {}, bouton));
    boite.appendChild(etat);
    boite.appendChild(resultat);
    verifierMoteur(etat, function (ok) { bouton.disabled = !ok; });
    bouton.onclick = function () {
      var p = missions.filter(function (x) { return x.id === choix; })[0];
      etat.textContent = "Le moteur rédige depuis « " + (p.nom || p.id) + " ». Deux à cinq minutes ; fermer ce panneau abandonne la rédaction.";
      lancer(Object.assign(demande(type, id, champs), { mode: "rediger", texte: texteCadrage(p, type, id) }),
        "la mission " + (p.ref || p.id), bouton, libelle, etat, resultat, type, id, champs, quand);
    };
    return boite;
  }

  /* ————————————————————— Depuis un document ————————————————————— */

  function document_(type, id, champs, quand) {
    var boite = el("div.ing");
    if (DEPOT.estDemonstration && DEPOT.estDemonstration()) {
      boite.appendChild(el("p.ing-note", {}, "La démonstration ne lit pas de document. Sur le poste de l’agence, un document joint ici devient des propositions de champs."));
      return boite;
    }
    var etat = el("p.ing-etat", { role: "status" });
    var fichier = el("input", { type: "file", id: "ing-fichier", accept: FORMATS });
    var colle = el("textarea", { id: "ing-texte", rows: 5, placeholder: "Ou collez ici le texte d’une plateforme, d’un brief, d’un compte rendu…" });
    var lire = el("button.b.or", { type: "button", disabled: true }, "Lire le document");
    var resultat = el("div.ing-resultat");

    boite.appendChild(el("div.ing-depot", {},
      el("label", { for: "ing-fichier" }, "Document"),
      fichier,
      el("small", {}, "PDF, Word, PowerPoint, Excel, image ou texte · 20 Mo au plus"),
      el("label", { for: "ing-texte" }, "Texte"),
      colle,
      el("div.form-actions", {}, lire),
      etat));
    boite.appendChild(resultat);

    verifierMoteur(etat, function (ok) { lire.disabled = !ok; });

    lire.onclick = function () {
      var f = fichier.files && fichier.files[0];
      if (!f && !colle.value.trim()) { AVIS.refus("Joignez un document ou collez un texte."); return; }
      if (f && f.size > PLAFOND) { AVIS.refus("Le document dépasse 20 Mo."); return; }
      etat.textContent = "Le moteur lit " + (f ? "« " + f.name + " »" : "le texte") + ". Une à trois minutes ; fermer ce panneau abandonne la lecture.";
      enBase64(f).then(function (b64) {
        return lancer(Object.assign(demande(type, id, champs), {
          texte: f ? "" : colle.value,
          fichier: f ? { nom: f.name, type: f.type, base64: b64 } : null,
        }), f ? f.name : "texte collé", lire, "Lire le document", etat, resultat, type, id, champs, quand);
      });
    };
    return boite;
  }

  function enBase64(f) {
    if (!f) return Promise.resolve(null);
    return new Promise(function (ok, ko) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result).split(",")[1] || ""); };
      r.onerror = ko;
      r.readAsDataURL(f);
    });
  }

  /* Les propositions, une par champ, cochées quand le champ est vide. */
  function propositions(type, id, champs, d, origine, quand) {
    var parCle = {};
    champs.forEach(function (c) { parCle[c.cle] = c; });
    var lignes = d.propositions.filter(function (p) { return parCle[p.champ]; }).map(function (p) {
      var c = parCle[p.champ];
      var valeur = c.type === "puces" ? (p.elements.length ? p.elements : p.valeur ? [p.valeur] : []) : (p.valeur || p.elements.join(", "));
      var actuel = VAULT.herite(type, id, c.cle);
      var ecrit = !vide(actuel.valeur);
      var coche = el("input", { type: "checkbox", id: "ing-" + c.cle });
      coche.checked = !actuel.propre;
      return { c: c, p: p, valeur: valeur, coche: coche, noeud: el("div.ing-prop" + (actuel.propre ? ".ecrit" : ""), {},
        coche,
        el("label", { for: "ing-" + c.cle },
          el("span.ing-champ", {}, c.nom),
          el("span.ing-valeur", {}, texte(valeur)),
          ecrit ? el("span.ing-actuel", {}, (actuel.propre ? "Déjà écrit : " : "Hérité de " + actuel.source.nom + " : ") + texte(actuel.valeur).slice(0, 160)) : null,
          el("span.ing-pourquoi", {}, p.pourquoi)),
        p.extrait ? el("details.ing-extrait", {}, el("summary", {}, "Extrait"), el("blockquote", {}, p.extrait)) : null) };
    });
    if (!lignes.length) return el("div.ing-fin", {}, el("p", {}, d.resume), el("p.ing-note", {}, "Le document ne renseigne aucun champ de la plateforme."));

    var bouton = el("button.b.or", { type: "button" });
    function compter() {
      var n = lignes.filter(function (l) { return l.coche.checked; }).length;
      bouton.textContent = n ? "Ajouter " + pluriel(n, "proposition", "propositions") : "Rien à ajouter";
      bouton.disabled = !n;
    }
    lignes.forEach(function (l) { l.coche.addEventListener("change", compter); });
    bouton.onclick = function () {
      var n = 0;
      lignes.forEach(function (l) {
        if (!l.coche.checked) return;
        if (VAULT.proposer(type, id, l.c.cle, l.valeur, {
          pourquoi: (d.mode === "rediger" ? "Rédigé par le moteur depuis " : "Lu par le moteur dans « ") + origine
            + (d.mode === "rediger" ? " : " : " » : ") + l.p.pourquoi,
          extrait: l.p.extrait || null, document: origine })) n++;
      });
      DEPOT.enregistrer(); PANNEAU.fermer(); quand();
      AVIS.fait(pluriel(n, "proposition ajoutée", "propositions ajoutées") + " à la plateforme de " + VAULT.nomDe(type, id)
        + ". Chacune reste à confirmer.");
    };
    compter();
    return el("div.ing-fin", {},
      el("h3", {}, pluriel(lignes.length, "champ proposé", "champs proposés")),
      d.resume ? el("p.ing-note", {}, d.resume) : null,
      el("div.ing-props", {}, lignes.map(function (l) { return l.noeud; })),
      el("p.ing-note", {}, "Les champs cochés entrent comme propositions à confirmer. Un champ déjà écrit garde sa valeur dans ses révisions."),
      el("div.form-actions", {}, bouton, el("button.b.nu", { type: "button", onclick: PANNEAU.fermer }, "Annuler")));
  }

  return { ouvrir: ouvrir, missionsDe: missionsDe, texteCadrage: texteCadrage };
})();
