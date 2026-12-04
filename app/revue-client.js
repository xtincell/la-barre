/* revue-client.js — la page que le client ouvre depuis son lien de revue.
 *
 * Le client n'a pas de compte, et il ouvre le lien sur son téléphone, depuis
 * WhatsApp. Il voit une pièce, dans la version qu'on lui envoie, pose ses
 * remarques sur l'image, dit son nom et répond « Je valide » ou « Je demande
 * une modification ». Sa réponse arrive dans la pièce, datée et signée
 * (lien-revue.js côté agence, servir.mjs POST /revue-client/reponse).
 *
 * Page autonome : ni O, ni DEPOT, ni rien de La Barre, et absente
 * d'index.html. La Fusée la sert sur sa route publique
 * /la-barre/revue/<jeton>/… : une coquille HTML qui porte
 * <main id="revue-client">, puis app/epingle.js, app/revue-client.js et
 * styles/revue-client.css (et ses polices, styles/polices/asap-normal-*.woff2).
 * Tout se lit et s'écrit en adresses relatives à cette route :
 *
 *   GET  donnees.json   ce que La Fusée a publié pour le lien :
 *     { schema: 1, titre, projet?, agence?, version, expire_le,
 *       media: { type: "image", src }
 *            | { type: "video", src, affiche? }
 *            | { type: "pages", pages: [src, …] }
 *            | { type: "pdf", src },
 *       points?: [{ texte, x?, y?, page?, instant?, quand? }] }
 *     chaque `src` est servi sous media/ (« media/assets/review/… »)
 *   POST reponse        { reponseId, decision: "valide" | "modifs", nom,
 *                         texte, version, points: [{ x, y, page, instant,
 *                         texte }] } ; réponse { ok, recu_le, versionDepassee }
 *
 * Un même envoi garde son `reponseId` : réessayé après une coupure, il ne
 * s'écrit pas deux fois. Rien n'est injecté en HTML : chaque texte reçu
 * s'écrit comme du texte.
 *
 * Elle démarre seule quand la page porte #revue-client, et seulement alors.
 */

window.REVUE_CLIENT = (function () {
  var NOM_MAX = 80, TEXTE_MAX = 2000, POINTS_MAX = 30;

  function el(nom, attrs) {
    var n = document.createElement(nom);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === "classe") n.className = v;
      else if (k === "texte") n.textContent = v;
      else if (k.indexOf("on") === 0) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : String(v));
    });
    for (var i = 2; i < arguments.length; i++) ajouter(n, arguments[i]);
    return n;
  }
  function ajouter(n, x) {
    if (x === null || x === undefined || x === false) return;
    if (Array.isArray(x)) { x.forEach(function (y) { ajouter(n, y); }); return; }
    n.appendChild(typeof x === "object" ? x : document.createTextNode(String(x)));
  }
  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  /* Un média publié se lit sous media/ ; une adresse déjà rendue par La
   * Fusée se garde telle quelle. */
  function adresse(chemin) {
    var s = String(chemin || "");
    if (/^(media\/|https?:\/\/|\/)/.test(s)) return s;
    return "media/" + s.replace(/^\.?\//, "");
  }

  function jour(q) {
    var d = new Date(q);
    return isNaN(d) ? "" : d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  }
  function heure(q) {
    var d = new Date(q);
    return isNaN(d) ? "" : d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ");
  }
  function tc(s) {
    var n = Math.max(0, Math.round(Number(s) || 0));
    return Math.floor(n / 60) + ":" + (n % 60 < 10 ? "0" : "") + (n % 60);
  }

  function identifiant() {
    var c = window.crypto;
    if (c && c.randomUUID) return c.randomUUID();
    var a = new Uint8Array(16);
    if (c && c.getRandomValues) c.getRandomValues(a);
    else for (var i = 0; i < 16; i++) a[i] = Math.floor(Math.random() * 256);
    a[6] = (a[6] & 15) | 64; a[8] = (a[8] & 63) | 128;
    var h = Array.prototype.map.call(a, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  }

  /* ————————————————————— La page ————————————————————— */

  function demarrer(racine) {
    racine.setAttribute("data-demarre", "");
    vider(racine);
    racine.appendChild(el("p", { classe: "rc-attente", role: "status", texte: "Ouverture de la pièce…" }));
    return fetch("donnees.json", { cache: "no-store", credentials: "same-origin" })
      .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(function (d) {
        if (!d || typeof d !== "object" || !d.media) throw new Error("illisible");
        rendre(racine, d);
      })
      .catch(function () {
        vider(racine);
        racine.appendChild(el("section", { classe: "rc-fin" },
          el("h1", { texte: "Cette pièce ne s'ouvre pas" }),
          el("p", { texte: "Le lien a peut-être été retiré, ou il a expiré. Demandez un nouveau lien à l'agence." })));
      });
  }

  function rendre(racine, d) {
    var reponseId = identifiant();
    var points = [];       // { x, y, page, instant, texte }
    var page = 1;
    var envoi = false;
    var media = d.media || {};
    var pages = media.type === "pages" && Array.isArray(media.pages) ? media.pages.filter(function (x) { return typeof x === "string" && x; }) : [];
    var version = Number(d.version) > 0 ? Number(d.version) : null;
    var film = null, toile = null;

    vider(racine);
    var zoneVisuel = el("div", { classe: "rc-visuel" });
    var zonePoints = el("ol", { classe: "rc-points", "aria-label": "Vos remarques" });
    var champNom = el("input", { id: "rc-nom", type: "text", autocomplete: "name", maxlength: NOM_MAX, required: true,
      "aria-describedby": "rc-erreur" });
    var champTexte = el("textarea", { id: "rc-texte", rows: 3, maxlength: TEXTE_MAX });
    var erreur = el("p", { id: "rc-erreur", classe: "rc-erreur", role: "alert" });
    var boutonValider = el("button", { type: "button", classe: "rc-b rc-valider", texte: "Je valide" });
    var boutonModifs = el("button", { type: "button", classe: "rc-b rc-modifs", texte: "Je demande une modification" });

    function dessinerVisuel() {
      vider(zoneVisuel);
      if (pages.length > 1) {
        zoneVisuel.appendChild(el("div", { classe: "rc-pages", role: "group", "aria-label": "Pages" },
          pages.map(function (_, i) {
            var n = i + 1, combien = points.filter(function (p) { return p.page === n && p.instant === null; }).length;
            return el("button", { type: "button", classe: "rc-b rc-page", "aria-pressed": n === page ? "true" : "false",
              onclick: function () { page = n; dessinerVisuel(); } }, "Page " + n + (combien ? " · " + combien : ""));
          })));
      }
      if (media.type === "video") {
        film = el("video", { src: adresse(media.src), controls: true, preload: "metadata", playsinline: true,
          poster: media.affiche ? adresse(media.affiche) : null });
        zoneVisuel.appendChild(el("div", { classe: "rc-toile rc-film" }, film));
        zoneVisuel.appendChild(el("button", { type: "button", classe: "rc-b rc-instant", onclick: function () {
          film.pause(); ajouterPoint({ x: null, y: null, page: 1, instant: Math.round(film.currentTime * 10) / 10 });
        } }, "Noter cet instant"));
        zoneVisuel.appendChild(el("p", { classe: "rc-aide", texte: "Arrêtez le film là où quelque chose ne va pas, puis « Noter cet instant » : "
          + "votre remarque portera le temps où il s'est arrêté." }));
        return;
      }
      if (media.type === "pdf") {
        zoneVisuel.appendChild(el("p", { classe: "rc-aide" }, "Ce document s'ouvre à part. Lisez-le, puis écrivez vos remarques ci-dessous. ",
          el("a", { href: adresse(media.src), target: "_blank", rel: "noopener", texte: "Ouvrir le document" })));
        return;
      }
      var src = pages.length ? pages[page - 1] : media.src;
      var image = el("img", { src: adresse(src), alt: (d.titre || "La pièce") + (pages.length > 1 ? ", page " + page : ""), draggable: "false" });
      toile = EPINGLE.toile({ classe: "rc-toile", classePoint: "rc-point", contenu: image,
        poser: function (x, y) { ajouterPoint({ x: x, y: y, page: pages.length ? page : 1, instant: null }); },
        choisir: function (pt) { var c = document.getElementById("rc-point-" + pt.numero); if (c) c.focus(); },
        points: reperes() });
      zoneVisuel.appendChild(toile.noeud);
      zoneVisuel.appendChild(el("p", { classe: "rc-aide", texte: "Touchez l'image à l'endroit à reprendre : un point s'y pose, "
        + "et vous écrivez ce qui ne va pas." }));
    }

    function reperes() {
      return points.map(function (p, i) {
        if (p.instant !== null || p.page !== (pages.length ? page : 1)) return null;
        return { x: p.x, y: p.y, numero: i + 1, libelle: String(i + 1), titre: p.texte || "Remarque " + (i + 1) };
      }).filter(Boolean);
    }

    function ajouterPoint(p) {
      if (points.length >= POINTS_MAX) { dire("Vous avez posé " + POINTS_MAX + " remarques : écrivez la suite dans votre message."); return; }
      p.texte = "";
      points.push(p);
      dessinerPoints();
      redessiner();
      var champ = document.getElementById("rc-point-" + points.length);
      if (champ) champ.focus();
    }

    /* Les repères suivent la liste ; un film ne se redessine pas (il
     * perdrait l'instant où il est arrêté), des pages si (leurs compteurs). */
    function redessiner() {
      if (pages.length > 1) dessinerVisuel();
      else if (toile) toile.dessiner(reperes());
    }

    function dessinerPoints() {
      vider(zonePoints);
      zonePoints.hidden = !points.length;
      points.forEach(function (p, i) {
        var n = i + 1;
        var ou = p.instant !== null ? "à " + tc(p.instant) : pages.length > 1 ? "page " + p.page : "sur l'image";
        var champ = el("textarea", { id: "rc-point-" + n, rows: 2, maxlength: TEXTE_MAX, "aria-label": "Remarque " + n + ", " + ou });
        champ.value = p.texte;
        champ.addEventListener("input", function () { p.texte = champ.value; if (toile) toile.dessiner(reperes()); });
        zonePoints.appendChild(el("li", { classe: "rc-point-l" },
          el("div", { classe: "rc-point-t" }, el("span", { classe: "rc-num", texte: String(n) }), el("span", { texte: ou })),
          champ,
          el("button", { type: "button", classe: "rc-b rc-retirer", onclick: function () {
            points.splice(i, 1); dessinerPoints(); redessiner();
          } }, "Retirer")));
      });
    }

    function dire(t) { erreur.textContent = t || ""; }

    function envoyer(decision) {
      if (envoi) return;
      dire("");
      var nom = champNom.value.trim();
      if (!nom) { dire("Écrivez votre nom : l'agence saura qui répond."); champNom.focus(); return; }
      var vide = points.map(function (p, i) { return p.texte.trim() ? null : i + 1; }).filter(Boolean)[0];
      if (vide) { dire("Écrivez ce qui ne va pas à la remarque " + vide + ", ou retirez-la."); document.getElementById("rc-point-" + vide).focus(); return; }
      var texte = champTexte.value.trim();
      if (decision === "modifs" && !texte && !points.length) {
        dire("Dites ce qu'il faut modifier : touchez l'image à l'endroit concerné, ou écrivez votre message.");
        champTexte.focus(); return;
      }
      var corps = { reponseId: reponseId, decision: decision, nom: nom, texte: texte, version: version,
        points: points.map(function (p) { return { x: p.x, y: p.y, page: p.page, instant: p.instant, texte: p.texte.trim() }; }) };
      envoi = true;
      boutonValider.disabled = boutonModifs.disabled = true;
      var bouton = decision === "valide" ? boutonValider : boutonModifs, avant = bouton.textContent;
      bouton.textContent = "Envoi…";
      fetch("reponse", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (j) { return { statut: r.status, j: j }; });
        })
        .then(function (x) {
          if (x.statut >= 200 && x.statut < 300 && x.j && x.j.ok) { merci(nom, decision, x.j); return; }
          if (x.statut === 404 || x.statut === 410) { perime(); return; }
          dire(x.statut === 429 ? "Trop d'envois d'un coup. Attendez une minute, puis réessayez."
            : "Votre réponse n'a pas été acceptée. Vérifiez votre nom et vos remarques, puis réessayez.");
        }, function () {
          dire("Votre réponse n'est pas partie : la connexion a manqué. Réessayez : rien de ce que vous avez écrit n'est perdu.");
        })
        .then(function () { envoi = false; boutonValider.disabled = boutonModifs.disabled = false; bouton.textContent = avant; });
    }

    function merci(nom, decision, j) {
      vider(racine);
      racine.appendChild(el("section", { classe: "rc-fin", role: "status" },
        el("h1", { texte: "Merci, " + nom + "." }),
        el("p", { texte: (decision === "valide" ? "Votre validation" : "Votre demande de modification")
          + " est arrivée chez l'agence" + (j.recu_le ? " le " + jour(j.recu_le) + " à " + heure(j.recu_le) : "") + "." }),
        j.versionDepassee ? el("p", { texte: "Une version plus récente est en préparation : l'agence vous l'enverra." }) : null,
        el("p", { classe: "rc-aide", texte: "Vous pouvez fermer cette page." })));
    }

    function perime() {
      vider(racine);
      racine.appendChild(el("section", { classe: "rc-fin" },
        el("h1", { texte: "Ce lien n'est plus valable" }),
        el("p", { texte: "L'agence l'a retiré, ou il a expiré : votre réponse n'a pas été enregistrée. Demandez un nouveau lien à l'agence." })));
    }

    boutonValider.addEventListener("click", function () { envoyer("valide"); });
    boutonModifs.addEventListener("click", function () { envoyer("modifs"); });

    var deja = Array.isArray(d.points) ? d.points.filter(function (p) { return p && typeof p.texte === "string" && p.texte; }) : [];
    var meta = [version ? "Version " + version : null, d.expire_le ? "lien valable jusqu'au " + jour(d.expire_le) : null].filter(Boolean).join(" · ");

    racine.appendChild(el("header", { classe: "rc-tete" },
      el("p", { classe: "rc-sur", texte: "Pièce à valider" + (d.agence ? " · " + d.agence : "") }),
      el("h1", { classe: "rc-titre", texte: d.titre || "La pièce" }),
      d.projet ? el("p", { classe: "rc-projet", texte: d.projet }) : null,
      meta ? el("p", { classe: "rc-meta", texte: meta }) : null));
    racine.appendChild(el("div", { classe: "rc-corps" },
      el("section", { classe: "rc-gauche", "aria-label": "La pièce" }, zoneVisuel),
      el("section", { classe: "rc-droite", "aria-label": "Votre réponse" },
        zonePoints,
        deja.length ? el("details", { classe: "rc-deja" }, el("summary", { texte: "Ce que vous avez déjà envoyé (" + deja.length + ")" }),
          el("ul", {}, deja.map(function (p) {
            return el("li", { texte: (p.instant !== null && p.instant !== undefined ? "à " + tc(p.instant) + " : "
              : Number(p.page) > 1 ? "page " + p.page + " : " : "") + p.texte });
          }))) : null,
        el("div", { classe: "rc-champ" }, el("label", { for: "rc-nom", texte: "Votre nom" }), champNom),
        el("div", { classe: "rc-champ" }, el("label", { for: "rc-texte", texte: "Un mot pour l'agence (facultatif)" }), champTexte),
        erreur,
        el("div", { classe: "rc-gestes" }, boutonValider, boutonModifs),
        el("p", { classe: "rc-aide", texte: "Votre réponse part à l'agence avec votre nom et la date"
          + (version ? ", et porte sur la version " + version : "") + "." }))));
    dessinerVisuel();
    dessinerPoints();
  }

  function auto() {
    var r = document.getElementById("revue-client");
    if (r && !r.hasAttribute("data-demarre")) demarrer(r);
  }
  if (typeof document !== "undefined" && document.getElementById) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", auto);
    else auto();
  }

  return { demarrer: demarrer, adresse: adresse, identifiant: identifiant };
})();
