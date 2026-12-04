/* lien-revue.js — envoyer une pièce au client, version par version.
 *
 * Le client regardait les JPEG sur WhatsApp et répondait sur WhatsApp ;
 * l'agence recopiait ses réponses dans La Barre, ou ne les recopiait pas.
 * Ici, la pièce part par un lien : le client la regarde sur son téléphone,
 * pose ses remarques sur l'image et répond « Je valide » ou « Je demande une
 * modification ». Sa réponse revient dans la pièce, datée et signée de son
 * nom, sans ressaisie (servir.mjs, POST /revue-client/reponse).
 *
 * Un lien par pièce et par version : le client répond sur ce qu'il a vu, pas
 * sur ce qui a changé depuis. Il vaut trente jours, se révoque, et la
 * révocation ne supprime rien : le jeton reste écrit, daté, et ne mène plus
 * nulle part. La version envoyée est une version soumise : celle qui ne l'est
 * pas encore l'est en même temps que le lien se crée, en attente de
 * décision, avec le visuel que le client va voir (VERSIONS.soumettre). Rien
 * de nouveau à la racine de la base :
 *
 *   l.liensRevue = [{ id, jeton (24 hex), version, cree_le, cree_par,
 *                     expire_le, revoque_le, destinataire: { nom, canal },
 *                     portee: "revue" }]
 *   attente      = { …, objet: l.id, destinataire: null,
 *                     destinataireLibre, lienRevue: jeton }
 *   version.reponsesClient = [{ id, reponseId, lienRevue, version, decision,
 *                     texte, auteurLibre, recu_le, feedback, annotations,
 *                     versionDepassee }]   écrites par le serveur (servir.mjs)
 *
 * La page du client est publiée par La Fusée (POST revue), qui la sert sur
 * sa route publique et relaie la réponse. Hors de La Fusée, il n'y a pas de
 * page client : l'écran le dit, et ne crée aucun lien.
 *
 * Aucun effet au chargement : rien ne se lit ni ne s'écrit avant qu'un écran
 * ne l'appelle.
 */

window.LIEN_REVUE = (function () {
  var DUREE_JOURS = 30;
  var NOM_MAX = 80;
  var CANAUX = { whatsapp: "WhatsApp", courriel: "Courriel", autre: "Autre canal" };

  /* 96 bits tirés par crypto, en 24 caractères hexadécimaux, comme un lien
   * de partage (partage.js). Sans crypto, pas de lien : un jeton devinable
   * ouvrirait la pièce à qui le devine. */
  function jeton() {
    if (!(window.crypto && crypto.getRandomValues)) throw new Error("Ouvrez La Barre dans une connexion sécurisée pour créer le lien.");
    var a = new Uint8Array(12);
    crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
  }

  function objet(x) { return x && typeof x === "object" && !Array.isArray(x); }
  function liens(l) { return l && Array.isArray(l.liensRevue) ? l.liensRevue.filter(objet) : []; }
  function versionDe(l) {
    if (window.VERSIONS && VERSIONS.numero) return VERSIONS.numero(l);
    return Number(l && l.version) || 1;
  }
  function titreDe(l) { return window.KV && KV.titre ? KV.titre(l) : (l.nom || l.id); }
  function quiCree() { return window.ACTEUR && ACTEUR.nom ? ACTEUR.nom() : (window.MAISON && MAISON.titulaire) || null; }

  /* Où en est un lien : « actif », « revoque » ou « expire ». */
  function etat(x, maintenant) {
    if (!x || x.revoque_le) return "revoque";
    var fin = Date.parse(x.expire_le);
    var t = maintenant === undefined ? Date.now() : Date.parse(maintenant);
    return Number.isFinite(fin) && fin <= t ? "expire" : "actif";
  }

  /* Les liens d'une pièce, d'une version si on la donne, du plus récent au plus ancien. */
  function liste(l, version) {
    return liens(l).filter(function (x) { return version === undefined || version === null || Number(x.version) === Number(version); })
      .sort(function (a, b) { return String(b.cree_le || "").localeCompare(String(a.cree_le || "")); });
  }

  /* Les réponses du client par ses liens, rangées sur les versions qu'il a
   * vues (version.reponsesClient) ; d'une version si on la donne. Du plus
   * récent au plus ancien. */
  function reponses(l, version) {
    var out = [];
    (l && Array.isArray(l.versions) ? l.versions : []).forEach(function (v) {
      if (!objet(v)) return;
      var n = Number(v.n || v.numero) || 1;
      if (version !== undefined && version !== null && n !== Number(version)) return;
      (Array.isArray(v.reponsesClient) ? v.reponsesClient : []).forEach(function (r) {
        if (objet(r)) out.push(r.version ? r : Object.assign({ version: n }, r));
      });
    });
    return out.sort(function (a, b) { return String(b.recu_le || "").localeCompare(String(a.recu_le || "")); });
  }

  /* La version en cours a-t-elle été soumise ? */
  function soumise(l, version) {
    return (l && Array.isArray(l.versions) ? l.versions : []).some(function (v) {
      return objet(v) && !v.close_le && Number(v.n || v.numero) === Number(version);
    });
  }

  /* Le lien en cours d'une version : il n'y en a qu'un. */
  function actif(l, version) {
    var v = version === undefined || version === null ? versionDe(l) : version;
    return liste(l, v).filter(function (x) { return etat(x) === "actif"; })[0] || null;
  }

  /* Le lien que le client ouvre, quand La Fusée n'a pas encore rendu le sien. */
  function adresse(x) { return location.origin + "/la-barre/revue/" + x.jeton + "/piece"; }

  /* Ce qui empêche d'envoyer, dit en clair ; null si rien. */
  function empechement(l) {
    if (window.DEPOT && DEPOT.estDemonstration && DEPOT.estDemonstration()) {
      return "La démonstration n'envoie rien au client : ses pièces sont fictives et ne quittent pas cette page.";
    }
    if (!(window.VAULT && VAULT.statutContexte && VAULT.statutContexte().revue)) {
      return "Le lien client se crée dans La Barre ouverte depuis La Fusée : c'est La Fusée qui montre la pièce au client et "
        + "rapporte sa réponse. Ici, aucune page client n'existe, et rien ne serait envoyé.";
    }
    if (!(window.IMAGE && IMAGE.source && IMAGE.source(l))) {
      return "Déposez d'abord le visuel de la pièce : le client verra la version que vous lui envoyez.";
    }
    return null;
  }

  /* ————————————————————— Créer, révoquer ————————————————————— */

  /* Créer le lien de la version en cours pour un destinataire, et l'attente
   * de sa réponse. Une version qui a déjà son lien le garde : on le rend.
   * Une version pas encore soumise l'est d'abord : la réponse du client se
   * range sur elle (servir.mjs). */
  function creer(p, l, destinataire) {
    var version = versionDe(l);
    var deja = actif(l, version);
    if (deja) return deja;
    var nom = String((destinataire && destinataire.nom) || "").trim();
    if (!nom) throw new Error("Écrivez le nom du client : sa réponse sera signée de ce nom.");
    if (nom.length > NOM_MAX) throw new Error("Le nom tient en " + NOM_MAX + " caractères au plus.");
    var canal = destinataire && CANAUX[destinataire.canal] ? destinataire.canal : "autre";
    var j = jeton();
    if (!soumise(l, version) && window.VERSIONS && VERSIONS.soumettre) {
      VERSIONS.soumettre(p, l, { trace: "soumission par le lien client" });
      version = versionDe(l);
    }
    var maintenant = new Date();
    var x = {
      id: "LR-" + j, jeton: j, version: version,
      cree_le: maintenant.toISOString(), cree_par: quiCree(),
      expire_le: new Date(maintenant.getTime() + DUREE_JOURS * 86400000).toISOString(),
      revoque_le: null, destinataire: { nom: nom, canal: canal }, portee: "revue",
    };
    if (!Array.isArray(l.liensRevue)) l.liensRevue = [];
    l.liensRevue.push(x);
    DEPOT.ajoute("attentes", {
      quoi: "Réponse du client sur « " + titreDe(l) + " », V" + version,
      projet: p.id, projetId: p.id, objet: l.id,
      destinataire: null, destinataireLibre: nom, lienRevue: j,
      motif: "revue-client",
      critere: "Le client répond par le lien de revue",
      attendu: "« Je valide » ou une demande de modification",
      echeance: x.expire_le.slice(0, 10),
      envoye_le: x.cree_le, resolu_le: null,
    });
    DEPOT.tracer("lien de revue", "livrables", p.id, titreDe(l) + " V" + version + " — pour " + nom);
    DEPOT.enregistrer();
    return x;
  }

  /* Révoquer : le lien ne mène plus nulle part, et on n'attend plus la réponse. */
  function revoquer(p, l, j) {
    var x = liens(l).filter(function (y) { return y.jeton === j; })[0];
    if (!x || x.revoque_le) return null;
    var maintenant = new Date().toISOString();
    x.revoque_le = maintenant;
    DEPOT.liste("attentes").forEach(function (a) {
      if (a.lienRevue === j && !a.resolu_le) { a.resolu_le = maintenant; a.clos = "lien révoqué"; }
    });
    DEPOT.tracer("lien de revue révoqué", "livrables", p.id, titreDe(l) + " V" + x.version);
    DEPOT.enregistrer();
    return x;
  }

  /* ————————————————————— Publier ————————————————————— */

  function copier(t, quoi) {
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject())
      .then(function () { if (window.AVIS) AVIS.fait(quoi + " est copié : envoyez-le au client."); })
      .catch(function () { prompt("Copier le lien :", t); });
  }

  /* La base d'abord (La Fusée relit le lien dans la base avant de publier),
   * puis la publication de la page par La Fusée, puis le lien copié. */
  function publier(p, l, x, bouton, rafraichir) {
    var refus = empechement(l);
    if (refus) { if (window.AVIS) AVIS.refus(refus); return Promise.resolve(null); }
    if (bouton) { bouton.disabled = true; bouton.textContent = "Publication…"; }
    return new Promise(function (resolve, reject) {
      DEPOT.ecrireSurDisque(function (ok, pourquoi) { ok ? resolve() : reject(new Error(pourquoi || "Le lien n’a pas été sauvegardé.")); });
    }).then(function () {
      return fetch("revue", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: p.id, livrableId: l.id, jeton: x.jeton, version: x.version }) });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok) throw new Error(data.quoi || "La page du client n’a pas été publiée.");
        return data;
      });
    }).then(function (data) {
      var url = data && data.url ? new URL(data.url, location.origin).href : adresse(x);
      copier(url, "Le lien de la V" + x.version);
      return url;
    }).catch(function (e) { if (window.AVIS) AVIS.refus(e.message); return null; })
      .finally(function () { if (bouton) bouton.disabled = false; if (rafraichir) rafraichir(); });
  }

  /* ————————————————————— Dans la pièce : « Envoyer au client » ————————————————————— */

  function date(q) { return O.joli(String(q || "").slice(0, 10)); }

  function ligneHistorique(x) {
    var e = etat(x);
    var d = x.destinataire || {};
    return O.el("li", {}, "V" + x.version + " · " + (d.nom || "client") + " · envoyé le " + date(x.cree_le)
      + (e === "revoque" ? " · révoqué le " + date(x.revoque_le)
        : e === "expire" ? " · expiré le " + date(x.expire_le)
        : " · valable jusqu'au " + date(x.expire_le)));
  }

  function bloc(p, l, rafraichir) {
    var el = O.el;
    var version = versionDe(l);
    var x = actif(l, version);
    var refus = empechement(l);
    var anciens = liste(l).filter(function (y) { return y !== x; });
    var corps;

    if (x) {
      var d = x.destinataire || {};
      corps = el("div.lr-actif", {},
        el("p.lr-l", {}, "Lien de la V" + version + " pour " + (d.nom || "le client")
          + (CANAUX[d.canal] && d.canal !== "autre" ? " (" + CANAUX[d.canal] + ")" : "")
          + ", créé le " + date(x.cree_le) + ", valable jusqu'au " + date(x.expire_le) + "."),
        refus ? el("p.lr-hors", {}, refus) : null,
        el("div.lr-g", {},
          refus ? null : el("button.b.or", { type: "button", onclick: function (e) { publier(p, l, x, e.target, rafraichir); } },
            "Copier le lien"),
          el("button.b.nu", { type: "button", onclick: function () {
            if (!window.confirm("Révoquer ce lien ? Le client ne pourra plus ouvrir la pièce ni répondre.")) return;
            revoquer(p, l, x.jeton); if (rafraichir) rafraichir();
          } }, "Révoquer")));
    } else if (refus) {
      corps = el("p.lr-hors", {}, refus);
    } else {
      var aSoumettre = !soumise(l, version);
      var champNom = el("input", { id: "lr-nom-" + l.id, type: "text", maxlength: String(NOM_MAX), autocomplete: "off" });
      var selCanal = el("select", { id: "lr-canal-" + l.id });
      Object.keys(CANAUX).forEach(function (k) { selCanal.appendChild(el("option", { value: k }, CANAUX[k])); });
      var manque = el("p.remise-erreur", { role: "alert" }, "");
      champNom.setAttribute("aria-describedby", "lr-erreur-" + l.id);
      manque.id = "lr-erreur-" + l.id;
      corps = el("div.lr-form", {},
        el("div.form", {},
          el("div.champ", {}, el("label", { for: "lr-nom-" + l.id }, "Nom du client"), champNom, manque),
          el("div.champ", {}, el("label", { for: "lr-canal-" + l.id }, "Par où vous l'envoyez"), selCanal)),
        aSoumettre ? el("p.lr-q", {}, "La\u00a0V" + version + " n'est pas encore soumise : le lien la soumet, et elle attend ensuite "
          + "la décision, comme toute version soumise.") : null,
        el("div.lr-g", {},
          el("button.b.or", { type: "button", onclick: function (e) {
            manque.textContent = "";
            var neuf;
            try { neuf = creer(p, l, { nom: champNom.value, canal: selCanal.value }); }
            catch (err) { manque.textContent = err.message; champNom.focus(); return; }
            publier(p, l, neuf, e.target, rafraichir);
          } }, "Créer le lien et le copier")));
    }

    return el("section.lr-bloc", { "aria-label": "Envoyer au client" },
      el("p.lr-q", {}, "Le client ouvre la V" + version + " sur son téléphone, pose ses remarques sur l'image et répond "
        + "« Je valide » ou « Je demande une modification ». Sa réponse arrive ici, datée et signée de son nom. "
        + "Le lien vaut " + DUREE_JOURS + " jours, pour cette version seulement."),
      corps,
      anciens.length ? el("details.lr-hist", {}, el("summary", {}, "Liens déjà envoyés"),
        el("ul.rvp-docs", {}, anciens.map(ligneHistorique))) : null);
  }

  return { DUREE_JOURS: DUREE_JOURS, CANAUX: CANAUX, jeton: jeton, etat: etat, liste: liste, actif: actif,
    reponses: reponses, soumise: soumise, creer: creer, revoquer: revoquer, publier: publier, adresse: adresse, empechement: empechement, bloc: bloc };
})();
