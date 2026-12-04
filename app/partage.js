/* partage.js — le lien unique de chaque document compilé, et le PDF de la présentation.
 *
 * Demande du titulaire (13/10/2026) : « les trois documents compilés de chaque
 * section n'ont pas de lien de partage unique — avec un bouton de téléchargement
 * du PDF de présentation ». Un document qu'on ne peut pas envoyer reste au
 * dossier : le client, l'imprimeur, celui qui reprend le dossier dans six mois
 * doivent pouvoir l'ouvrir d'un lien, sans LA BARRE autour.
 *
 *   p.partages = { cadrage | conception | production | presentation: { jeton, cree_le } }
 *   p.partagesRevoques = [{ doc, jeton, cree_le, revoque_le }]
 *   p.partagePdf = { chemin, quand, pages }   — posé par le serveur local
 *
 * Dans la session de La Fusée, le geste publie une pièce, jamais le dépôt.
 * Un ancien lien exposé avec le dépôt doit être renouvelé explicitement.
 */

window.PARTAGE = (function () {
  var el = O.el;
  var EN_LIGNE = "https://labarre.powerupgraders.com/";
  var DOCS = ["cadrage", "conception", "production"];

  function jeton() {
    var a = new Uint8Array(12);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach(function (_, i) { a[i] = Math.random() * 256; });
    return Array.prototype.map.call(a, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
  }

  function de(p, doc) { return ((p.partages || {})[doc]) || null; }

  function creer(p, doc) {
    p.partages = p.partages || {};
    var protege = window.VAULT && VAULT.statutContexte().partage;
    if (!p.partages[doc] || (protege && p.partages[doc].portee !== "document")) {
      if (protege && !(window.crypto && crypto.getRandomValues)) throw new Error("Ouvrez ce dossier dans une connexion sécurisée pour créer le lien.");
      if (p.partages[doc]) revoquer(p, doc);
      p.partages[doc] = { jeton: jeton(), cree_le: new Date().toISOString() };
      if (protege) p.partages[doc].portee = "document";
      DEPOT.tracer("partage", "projets", p.id, "lien de partage créé — " + doc);
      DEPOT.enregistrer();
    }
    return p.partages[doc];
  }

  /* Révoquer ne supprime rien : l'ancien jeton reste écrit, daté, et ne mène plus nulle part. */
  function revoquer(p, doc) {
    var x = de(p, doc);
    if (!x) return;
    p.partagesRevoques = (p.partagesRevoques || []).concat([{ doc: doc, jeton: x.jeton, cree_le: x.cree_le, revoque_le: new Date().toISOString() }]);
    delete p.partages[doc];
    DEPOT.tracer("partage", "projets", p.id, "lien de partage révoqué — " + doc);
    DEPOT.enregistrer();
  }

  function lien(x) { return x.portee === "document" ? location.origin + "/la-barre/partage/" + x.jeton + "/document" : EN_LIGNE + "#/partage/" + x.jeton; }

  /* La démonstration ne publie rien : un lien mènerait à l'instance en ligne,
   * où ce dossier fictif n'existe pas. */
  function enDemonstration() {
    if (!(window.DEPOT && DEPOT.estDemonstration && DEPOT.estDemonstration())) return false;
    if (window.AVIS) AVIS.refus("La démonstration ne publie rien : ses documents sont fictifs et ne quittent pas cette page.");
    return true;
  }

  function partager(p, doc, bouton, rafraichir) {
    if (enDemonstration()) return;
    if (!(window.VAULT && VAULT.statutContexte().partage)) {
      copier(lien(creer(p, doc)), "Le lien du document");
      if (rafraichir) rafraichir(); return;
    }
    try { creer(p, doc); }
    catch (e) { if (window.AVIS) AVIS.refus(e.message); return; }
    if (bouton) { bouton.disabled = true; bouton.textContent = "Publication…"; }
    return new Promise(function (resolve, reject) {
      DEPOT.ecrireSurDisque(function (ok, pourquoi) { ok ? resolve() : reject(new Error(pourquoi || "Le lien n’a pas été sauvegardé.")); });
    }).then(function () {
      return fetch("publication", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: p.id, doc: doc }) });
    }).then(function (r) {
      return r.json().then(function (data) { if (!r.ok) throw new Error(data.quoi || "La publication n’a pas été reçue."); return data; });
    }).then(function (data) {
      copier(new URL(data.url, location.origin).href, "Le lien du document publié");
    }).catch(function (e) { if (window.AVIS) AVIS.refus(e.message); })
      .finally(function () { if (bouton) bouton.disabled = false; if (rafraichir) rafraichir(); });
  }

  function trouver(j) {
    var out = null;
    DEPOT.liste("projets").forEach(function (p) {
      Object.keys(p.partages || {}).forEach(function (doc) {
        if (p.partages[doc] && p.partages[doc].jeton === j) out = { p: p, doc: doc };
      });
    });
    return out;
  }

  function nomDoc(doc) {
    return doc === "presentation" ? "Présentation" : COMPILATEUR.DOCS[doc].nom;
  }

  /* ————————————————————— Dans le dossier : le bloc de partage ————————————————————— */

  function bloc(p, rafraichir) {
    var pdf = p.partagePdf;
    var local = window.DISQUE && DISQUE.local;
    return el("section.pt-bloc", {},
      el("div.section-titre", {}, "Partager", el("span.taille", {}, "· un lien par document, et le PDF de la présentation")),
      el("div.pt-liste", {}, DOCS.concat(["presentation"]).map(function (doc) {
        var x = de(p, doc);
        return el("div.pt-l", {},
          el("div.pt-n", {}, el("b", {}, nomDoc(doc)),
            el("span", {}, x ? "lien créé le " + O.joli(String(x.cree_le).slice(0, 10)) : "pas encore de lien")),
          el("div.pt-g", {}, x ? [
            el("button.b", { type: "button", onclick: function (e) { partager(p, doc, e.target, rafraichir); } },
              window.VAULT && VAULT.statutContexte().partage && x.portee !== "document" ? "Renouveler et copier le lien" : "Copier le lien à jour"),
            el("a.b.nu", { href: x.portee === "document" ? lien(x) : "#/partage/" + x.jeton, target: "_blank", rel: "noopener" }, "Ouvrir"),
            el("button.b.nu", { type: "button", onclick: function () {
              if (confirm("Révoquer ce lien ? Ceux qui l'ont reçu ne pourront plus l'ouvrir.")) { revoquer(p, doc); rafraichir(); } } }, "Révoquer"),
          ] : el("button.b.or", { type: "button", onclick: function (e) { partager(p, doc, e.target, rafraichir); } }, "Créer et copier le lien")));
      })),
      el("div.pt-pdf", {},
        el("div.pt-n", {}, el("b", {}, "PDF de la présentation"),
          el("span", {}, pdf ? "généré le " + O.joli(String(pdf.quand).slice(0, 10)) + " à " + String(pdf.quand).slice(11, 16)
            + (pdf.pages ? " · " + pdf.pages + " pages" : "") : "pas encore généré")),
        el("div.pt-g", {},
          pdf ? el("a.b.nu", { href: pdf.chemin, download: nomPdf(p) }, "Télécharger") : null,
          window.EXPORT_PPTX ? EXPORT_PPTX.bouton(p) : null,
          local ? el("button.b" + (pdf ? "" : ".or"), { type: "button", onclick: function (e) { generer(p, e.target, rafraichir); } },
            pdf ? "Regénérer et publier" : "Générer et publier")
            /* En ligne, l'iMac ne dit rien à qui lit, comme pour le PowerPoint. */
            : el("span.pt-q", {}, "Le PDF se génère sur le poste de l'agence."))),
      el("p.pt-q", {}, (window.VAULT && VAULT.statutContexte().partage
        ? "Un lien publié ouvre seulement son document et les médias qu'il montre. Renouvelez les anciens liens exposés avec le dépôt. Copier le lien à jour publie l'édition courante ; révoquer le lien ferme aussi ses médias. "
        : "Les liens de travail nécessitent une session autorisée. Le partage limité au document se prépare dans La Barre ouverte depuis La Fusée. ")
        + "Le PDF conserve sa date de génération. "
        /* L'iMac ne se nomme que sur le poste de l'agence : en ligne, il ne
         * dit rien à qui lit (comme l'avis de l'export, EXPORT_PPTX.bilan). */
        + "Le PowerPoint sort les mêmes diapositives en objets éditables, "
        + (local ? "avec les images originales du disque de l'iMac."
          : "avec les visuels en haute définition déposés dans La Barre, et l'aperçu des plus anciens.")));
  }

  function nomPdf(p) {
    var i = p.sections.identite || {};
    return [i.client, p.nom, "Présentation"].filter(Boolean).join(" — ").replace(/[\/\\:]/g, "-") + ".pdf";
  }

  function copier(t, quoi) {
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject())
      .then(function () { AVIS.fait(quoi + " est copié."); })
      .catch(function () { prompt("Copier le lien :", t); });
  }

  /* Le PDF se rend par Chrome sur cette machine, puis part en ligne avec les
   * liens : c'est le serveur local qui le fait, la page n'a qu'à demander. */
  function generer(p, bouton, rafraichir) {
    if (enDemonstration()) return;
    if (!de(p, "presentation")) creer(p, "presentation");
    DOCS.forEach(function (d) { if (!de(p, d)) creer(p, d); });
    bouton.disabled = true; bouton.textContent = "Génération en cours…";
    DEPOT.enregistrer();
    setTimeout(function () {
      fetch("/partage-pdf", { method: "POST", headers: { "Content-Type": "application/json", "X-La-Barre": "1" },
        body: JSON.stringify({ projetId: p.id }) })
        .then(function (r) { return r.json(); })
        .then(function (r) {
          if (!r.ok) throw new Error(r.quoi || "échec");
          p.partagePdf = r.pdf;
          DEPOT.enregistrer();
          AVIS.fait("PDF généré (" + r.pdf.pages + " pages)" + (r.enLigne ? " et publié en ligne avec les liens." : ". La publication en ligne a échoué : " + r.erreurEnLigne));
          rafraichir();
        })
        .catch(function (e) { AVIS.refus("Le PDF n'a pas pu être généré : " + e.message); bouton.disabled = false; bouton.textContent = "Réessayer"; });
    }, 1500);
  }

  /* Chrome embarque chaque image du PDF à sa taille d'origine, même affichée en
   * vignette : le PDF de l'EOY 2026 pesait 7 Mo et ne passait plus en ligne.
   * Avant l'impression, chaque image est ramenée au double de sa taille affichée,
   * en JPEG. Le serveur attend `__pdfPret` avant d'imprimer. */
  function reduireImages(racine) {
    window.__pdfPret = false;
    setTimeout(function () {
      var imgs = Array.prototype.slice.call(racine.querySelectorAll("img"));
      var reste = imgs.length;
      function fini() { if (--reste <= 0) window.__pdfPret = true; }
      if (!reste) { window.__pdfPret = true; return; }
      imgs.forEach(function (im) {
        im.loading = "eager";
        function reduire() {
          try {
            var r = im.getBoundingClientRect();
            var cible = Math.max(r.width, r.height) * 2, plus = Math.max(im.naturalWidth, im.naturalHeight);
            if (!plus || !cible || plus <= cible * 1.2 || /\.png$/i.test(im.src) && /logo|montagne|vague/i.test(im.src)) return fini();
            var k = cible / plus, c = document.createElement("canvas");
            c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
            var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
            x.drawImage(im, 0, 0, c.width, c.height);
            im.onload = fini; im.onerror = fini;
            im.src = c.toDataURL("image/jpeg", 0.8);
          } catch (e) { fini(); }
        }
        if (im.complete && im.naturalWidth) reduire(); else { im.onload = reduire; im.onerror = fini; }
      });
    }, 300);
  }

  /* ————————————————————— La page partagée ————————————————————— */

  function page(conteneur, j, sous) {
    document.body.dataset.vue = "partage";
    var t = trouver(j);
    if (!t) {
      conteneur.appendChild(el("div.pt-page", {}, el("div.pt-vide", {},
        el("h1", {}, "Ce lien ne mène à rien"),
        el("p", {}, "Il a peut-être été révoqué, ou la page est encore en train de charger."))));
      return;
    }
    var p = t.p, d = VUE_PRESENTATION.pres(p);
    var pdf = t.doc === "presentation" ? p.partagePdf : null;

    /* La route d'impression : les diapositives seules, pour Chrome. */
    if (sous === "impression") {
      document.body.dataset.impression = "1";
      /* À l'impression, toutes les images se chargent : le chargement différé
       * attendrait un défilement qui n'aura jamais lieu. */
      setTimeout(function () { document.querySelectorAll("img[loading=lazy]").forEach(function (x) { x.loading = "eager"; }); }, 0);
      conteneur.appendChild(el("div.pt-impression", {}, d.pages.map(function (pg) {
        return el("div.pr-diapo", {}, VUE_PRESENTATION.page(p, pg));
      })));
      reduireImages(conteneur);
      return;
    }

    var i = p.sections.identite || {};
    /* Une référence encore provisoire (`refDemandee`) ne part pas chez le
     * client : la page la tait plutôt que de montrer une étiquette d'attente. */
    var ref = p.refDemandee ? null : p.ref;
    var corps = t.doc === "presentation"
      ? el("div.prd-diapos", {}, d.pages.map(function (pg) { return el("div.pr-diapo", {}, VUE_PRESENTATION.page(p, pg)); }))
      : COMPILATEUR.document(COMPILATEUR.compiler(p, t.doc));

    conteneur.appendChild(el("div.pt-page", {},
      el("header.pt-tete", {},
        el("div.pt-tete-g", {},
          el("div.pt-doc", {}, nomDoc(t.doc)),
          el("h1", {}, p.nom),
          el("div.pt-meta", {}, [i.client, ref, "à jour au " + O.joli(new Date().toISOString())].filter(Boolean).join(" · "))),
        el("div.pt-tete-d", {},
          pdf ? el("a.b.or", { href: pdf.chemin, download: nomPdf(p) }, "PDF de la présentation · " + O.joli(String(pdf.quand).slice(0, 10)))
            : t.doc === "presentation" ? el("span.pt-q", {}, "Le PDF de la présentation n'est pas encore publié.") : null,
          el("button.b.nu", { type: "button", onclick: function () { window.print(); } }, "Imprimer ce document"))),
      el("main.pt-corps", {}, corps),
      el("footer.pt-pied", {}, "Document compilé par LA BARRE depuis le dossier " + (ref || "") + ".")));
  }

  return { DOCS: DOCS, creer: creer, revoquer: revoquer, lien: lien, trouver: trouver, bloc: bloc, page: page, de: de };
})();
