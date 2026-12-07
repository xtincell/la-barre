/* ingestion-marque.js — remplir la plateforme d'une marque d'un coup.
 *
 * Deux façons : écrire soi-même tous les champs qui manquent, dans un seul
 * formulaire ; ou joindre un document (plateforme, cadrage, étude) que le
 * moteur du poste lit pour proposer des valeurs. Le moteur est Codex, connecté
 * au compte ChatGPT de ce poste ; il ne tourne que sur le poste de l'agence.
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

  function ouvrir(type, id, quand) {
    var nom = VAULT.nomDe(type, id);
    var champs = ecrivables(type, id);
    if (!champs.length) {
      PANNEAU.ouvrir("Importer des informations", nom, el("div", {},
        el("p", {}, "La plateforme de " + nom + " est lue dans La Fusée : elle s’y complète."),
        el("button.b.nu", { type: "button", onclick: PANNEAU.fermer }, "Fermer")));
      return;
    }
    var mode = "document";
    var zone = el("div");
    function dessiner() {
      O.vider(zone);
      zone.appendChild(UI.modes([{ cle: "document", nom: "Depuis un document" }, { cle: "saisie", nom: "Saisir à la main" }],
        mode, function (m) { mode = m; dessiner(); }, { titre: "Façon d’importer" }));
      zone.appendChild(mode === "saisie" ? saisie(type, id, champs, quand) : document_(type, id, champs, quand));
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

  /* ————————————————————— Depuis un document ————————————————————— */

  function document_(type, id, champs, quand) {
    var boite = el("div.ing");
    if (DEPOT.estDemonstration && DEPOT.estDemonstration()) {
      boite.appendChild(el("p.ing-note", {}, "La démonstration ne lit pas de document. Sur le poste de l’agence, un document joint ici devient des propositions de champs."));
      return boite;
    }
    var etat = el("p.ing-etat", { role: "status" }, "Vérification du moteur…");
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

    fetch("/ingestion/etat", { cache: "no-store" }).then(function (r) { return r.json(); })
      .then(function (e) {
        etat.textContent = e.ok ? "Lu par " + e.moteur + ". Une lecture prend une à trois minutes."
          : (e.raison || "Le moteur n’est pas disponible.");
        lire.disabled = !e.ok;
      })
      .catch(function () { etat.textContent = "Le moteur n’est pas joignable. La saisie à la main reste possible."; });

    lire.onclick = function () {
      var f = fichier.files && fichier.files[0];
      if (!f && !colle.value.trim()) { AVIS.refus("Joignez un document ou collez un texte."); return; }
      if (f && f.size > PLAFOND) { AVIS.refus("Le document dépasse 20 Mo."); return; }
      lire.disabled = true;
      lire.textContent = "Lecture en cours…";
      etat.textContent = "Le moteur lit " + (f ? "« " + f.name + " »" : "le texte") + ". Une à trois minutes ; vous pouvez fermer ce panneau, la lecture s’arrêtera.";
      O.vider(resultat);
      enBase64(f).then(function (b64) {
        return fetch("/ingestion/marque", { method: "POST", headers: { "Content-Type": "application/json", "X-La-Barre": "1" },
          body: JSON.stringify({
            cible: { nom: VAULT.nomDe(type, id), rang: { ombrelle: "entreprise", marque: "marque", gamme: "gamme" }[type] },
            champs: champs.map(function (c) { return { cle: c.cle, nom: c.nom, aide: c.aide || "", type: c.type }; }),
            texte: f ? "" : colle.value,
            fichier: f ? { nom: f.name, type: f.type, base64: b64 } : null,
          }) });
      }).then(function (r) { return r.json(); }).then(function (d) {
        lire.disabled = false; lire.textContent = "Lire le document";
        if (!d.ok) { etat.textContent = d.quoi || "La lecture n’a pas abouti."; return; }
        etat.textContent = "";
        resultat.appendChild(propositions(type, id, champs, d, f ? f.name : "texte collé", quand));
        resultat.scrollIntoView({ block: "start" });
      }).catch(function () {
        lire.disabled = false; lire.textContent = "Lire le document";
        etat.textContent = "La lecture n’a pas abouti. Vérifiez le poste et réessayez.";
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
      coche.checked = !ecrit;
      return { c: c, p: p, valeur: valeur, coche: coche, noeud: el("div.ing-prop" + (ecrit ? ".ecrit" : ""), {},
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
          pourquoi: "Lu par le moteur dans « " + origine + " » : " + l.p.pourquoi,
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

  return { ouvrir: ouvrir };
})();
