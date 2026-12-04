/* image.js — les vignettes.
 *
 * Dans ce métier l'objet est l'image : un livrable sans visuel ne se juge pas.
 * On stocke une vignette compressée, et le lien vers le master à côté — le
 * dépôt local ne doit jamais porter un fichier de production.
 *
 * Et la vignette elle-même ne vit plus dans le dépôt. Elle y a vécu, et le
 * fichier a fini à 5,15 Mo dont 4,78 d'images : 93 % du dépôt pour 0,31 Mo de
 * données métier. Un dépôt de cette taille sature le cache du navigateur, se
 * relit lentement, et se réécrit entièrement à chaque frappe.
 *
 * Une vignette est un fichier. Elle se range comme un fichier, dans
 * assets/review/vignettes/, à côté des packshots — et le dépôt n'en garde que
 * le chemin. C'est la même règle que pour les fichiers de production : le
 * dépôt porte des liens, pas des octets.
 */

window.IMAGE = (function () {
  var LARGEUR = 900;
  var QUALITE = 0.72;
  /* Le rendu de revue haute définition : celui que le DC regarde, agrandit et
   * annote. 900 px en JPEG à 72 % suffisent à une liste, pas à juger une typo,
   * une mention légale ou un BAT sur un écran de studio. */
  var LARGEUR_HD = 2400;
  var QUALITE_HD = 0.85;
  var DOSSIER = "assets/review/vignettes/";
  /* Ce qui monte tel quel, sans canevas : un film, un GIF (le réduire tuerait
   * son animation), le PDF d'un BAT ou d'une maquette. */
  var ORIGINAUX = "assets/review/originaux/";

  /* La démonstration n'envoie aucun fichier : elle n'a pas de disque. */
  var DEMO_REFUS = "la démonstration n'enregistre aucun fichier : ses visuels sont fictifs et rien ne part au serveur";

  /* Quand un fichier ne s'écrit pas, la personne lit ce qu'elle peut faire —
   * réessayer, ou prévenir —, jamais la commande qui démarre le serveur. */
  var HORS_LIGNE = "La Barre est ouverte depuis un fichier, sans son serveur : rien ne peut s'enregistrer. "
    + "Ouvrez-la par son adresse habituelle ; si vous ne la connaissez pas, demandez-la à " + "la personne qui gère La Barre" + ".";
  var REFUSE = "Réessayez dans un instant ; si cela persiste, prévenez " + "la personne qui gère La Barre" + ".";
  function demonstration() { return !!(window.DEPOT && DEPOT.estDemonstration && DEPOT.estDemonstration()); }

  /* « X », avec les espaces insécables de la typographie française : un
   * retour à la ligne ne sépare jamais un guillemet du nom qu'il cite. */
  function cite(x) { return "« " + x + " »"; }

  /* Ouvre le sélecteur, redimensionne, rend une donnée compacte. Cette donnée
   * sert à l'aperçu immédiat ; c'est « ranger » qui la pose sur le disque. */
  function choisir(apres) {
    var entree = document.createElement("input");
    entree.type = "file";
    entree.accept = "image/*";
    entree.addEventListener("change", function () {
      var f = entree.files[0];
      if (!f) return;
      var lecteur = new FileReader();
      lecteur.onload = function () { reduire(String(lecteur.result), apres); };
      lecteur.readAsDataURL(f);
    });
    entree.click();
  }

  function reduire(source, apres, largeur) {
    var img = new Image();
    img.onload = function () {
      if (!img.width || !img.height) { apres(null, 0); return; }
      /* Un canevas que le navigateur refuse (une image trop grande pour sa
       * mémoire) : l'image ne se lit pas, et celui qui attend le sait. */
      var reduite;
      try {
        var ratio = Math.min(1, (largeur || LARGEUR) / img.width);
        var c = document.createElement("canvas");
        c.width = Math.round(img.width * ratio);
        c.height = Math.round(img.height * ratio);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        reduite = c.toDataURL("image/jpeg", QUALITE);
      } catch (e) { apres(null, 0); return; }
      apres(reduite, Math.round(reduite.length / 1024));
    };
    img.onerror = function () { apres(null, 0); };
    img.src = source;
  }

  /* ————————————————————— Le rangement sur disque ————————————————————— */

  /* Une valeur de vignette est soit un chemin de fichier, soit une donnée
   * base64 restée du temps où tout vivait dans le dépôt. Les deux s'affichent ;
   * une seule des deux est légère. */
  function estFichier(v) {
    return !!v && String(v).slice(0, 5) !== "data:";
  }

  /* Écrit la donnée dans assets/review/vignettes/ et rend son chemin.
   *
   * L'échec ne se rattrape pas en remettant l'image dans le dépôt : ce serait
   * refaire silencieusement ce qu'on vient de défaire. Il se dit. */
  function ranger(donnee, apres) {
    if (!donnee) { apres(null, "aucune image"); return; }
    if (estFichier(donnee)) { apres(donnee, null); return; }

    if (demonstration()) { apres(null, DEMO_REFUS); return; }
    if (location.protocol === "file:" || !window.fetch) {
      apres(null, "Ce visuel n'a pas été posé. " + HORS_LIGNE);
      return;
    }

    var chemin = DOSSIER + O.id("vig") + ".jpg";
    envoyer(chemin, versBlob(donnee) || donnee, "", function (e) {
      if (e) { apres(null, refusEnvoi(e, "Ce visuel")); return; }
      apres(chemin, null);
    });
  }

  /* Le geste complet : choisir, réduire, ranger, rendre le chemin — et celui
   * du rendu haute définition, quand l'image est plus large que la vignette.
   * Les refus sont dits ici, une fois, pour que chaque écran n'ait pas à les
   * redire. `apres(chemin, hd)`.
   *
   * Hors d'une pièce (une piste, une marque, le vault), un GIF se réduit
   * encore en image fixe : ces objets n'ont qu'une vignette et un rendu HD,
   * que toutes leurs listes et leurs exports lisent comme des images. Le
   * garder animé attend les aperçus côté serveur (S5b) ; l'avis le dit à
   * celui qui le pose, comme sur une pièce. */
  function poser(apres) {
    var entree = document.createElement("input");
    entree.type = "file";
    entree.accept = "image/*";
    entree.addEventListener("change", function () {
      var f = entree.files[0];
      if (!f) return;
      rendus(f, function (r, illisible) {
        if (!r) { AVIS.refus(illisible ? "Fichier illisible." : "Image illisible."); return; }
        var ko = Math.round(taille(r.vignette) / 1024);
        if (ko > 900) {
          AVIS.refus("Vignette trop lourde (" + ko + " Ko). Réduisez l'image avant de la poser.");
          return;
        }
        if (demonstration()) { AVIS.refus(DEMO_REFUS.charAt(0).toUpperCase() + DEMO_REFUS.slice(1) + "."); return; }
        if (location.protocol === "file:" || !window.fetch) { AVIS.refus("Ce visuel n'a pas été posé. " + HORS_LIGNE); return; }
        var base = DOSSIER + O.id("vig");
        envoyer(base + ".jpg", r.vignette, f.name, function (e) {
          if (e) { AVIS.refus(O.typo(refusEnvoi(e, "Ce visuel", f.name))); return; }
          var gif = extension(f.name) === "gif";
          function fixe() {
            if (gif) AVIS.poser(O.typo(cite(f.name) + " est posé en image fixe : seule sa première image est gardée, sans l'animation."), "neutre", 9000);
          }
          if (!r.hd) { apres(base + ".jpg", null); fixe(); return; }
          envoyer(base + "-hd.jpg", r.hd, f.name, function (e2) {
            apres(base + ".jpg", e2 ? null : base + "-hd.jpg");
            /* La vignette suffit à poser le visuel ; ce qui manque se dit. */
            if (e2) AVIS.fait(O.typo("Le visuel est posé." + HORS_HD));
            fixe();
          });
        });
      });
    });
    entree.click();
  }

  /* ————————————————————— Les rendus d'une photo ————————————————————— */

  /* Une photo du poste, ouverte sans passer par une donnée base64 quand le
   * navigateur le permet (une adresse locale, libérée ensuite). `apres(img,
   * liberer)`, ou `apres(null, null, illisible)` : le fichier ne se lit pas
   * (illisible), ou l'image ne se décode pas. */
  function ouvrirImage(f, apres) {
    var url = null;
    try {
      if (typeof Blob !== "undefined" && f instanceof Blob && window.URL && URL.createObjectURL) url = URL.createObjectURL(f);
    } catch (e) { url = null; }
    function charger(src, liberer) {
      var img = new Image();
      img.onload = function () {
        if (!img.width || !img.height) { liberer(); apres(null); return; }
        apres(img, liberer);
      };
      img.onerror = function () { liberer(); apres(null); };
      img.src = src;
    }
    if (url) { charger(url, function () { try { URL.revokeObjectURL(url); } catch (e) { /* déjà libérée */ } }); return; }
    var lecteur = new FileReader();
    lecteur.onerror = function () { apres(null, null, true); };
    lecteur.onload = function () { charger(String(lecteur.result), function () {}); };
    lecteur.readAsDataURL(f);
  }

  /* Une image rendue à une largeur, en JPEG : un Blob, qui part en binaire ;
   * à défaut (un navigateur sans toBlob), la donnée base64 d'avant. `img` :
   * une image, ou { source, width, height } (l'image d'un film). */
  function rendre(img, largeur, qualite, apres) {
    /* Un canevas que le navigateur refuse (une image trop grande pour sa
     * mémoire) : le rendu manque, et celui qui attend le sait. */
    var c, d = null;
    try {
      var ratio = Math.min(1, largeur / img.width);
      c = document.createElement("canvas");
      c.width = Math.round(img.width * ratio);
      c.height = Math.round(img.height * ratio);
      c.getContext("2d").drawImage(img.source || img, 0, 0, c.width, c.height);
      if (c.toBlob && typeof Blob !== "undefined") { c.toBlob(function (b) { apres(b || null); }, "image/jpeg", qualite); return; }
      d = c.toDataURL("image/jpeg", qualite);
    } catch (e) { apres(null); return; }
    apres(versBlob(d) || d);
  }

  /* La première image d'un film du poste, rendue à la largeur d'une
   * vignette : l'affiche des listes et du lecteur. Lue sur le fichier local,
   * sans rien envoyer. `apres(rendu)`, ou `apres(null)` quand ce navigateur
   * ne lit pas ce film (un ProRes), ou pas assez vite. La toute première
   * image est souvent noire : on la prend un dixième de seconde après.
   *
   * Chrome peut annoncer l'image (loadeddata, seeked) un instant avant de
   * savoir la dessiner : le canevas reçoit alors un rectangle noir, ou rien,
   * et l'affiche sortait noire (vu sous Chrome Linux, en CI). Un aperçu de
   * 8 × 8 px le dit : tant qu'il est tout noir, on redessine un dixième de
   * seconde plus tard, au plus ESSAIS_AFFICHE fois. Un film qui commence
   * vraiment par du noir garde ensuite cette image, comme avant. */
  var ATTENTE_AFFICHE = 8000;
  var ESSAIS_AFFICHE = 20;
  function imageNoire(source) {
    try {
      var c = document.createElement("canvas");
      c.width = 8; c.height = 8;
      var g = c.getContext("2d");
      if (!g || typeof g.getImageData !== "function") return false;
      g.drawImage(source, 0, 0, 8, 8);
      var d = g.getImageData(0, 0, 8, 8).data;
      for (var i = 0; i < d.length; i += 4) if (d[i] || d[i + 1] || d[i + 2]) return false;
      return true;
    } catch (e) { return false; }
  }
  function premiereImage(f, apres) {
    var local = adresse(f);
    var v = local && typeof HTMLVideoElement !== "undefined" ? document.createElement("video") : null;
    if (!v || !(v instanceof HTMLVideoElement)) { if (local) local.liberer(); apres(null); return; }
    var fini = false;
    var minuteur = setTimeout(function () { finir(null); }, ATTENTE_AFFICHE);
    function finir(rendu) {
      if (fini) return;
      fini = true;
      clearTimeout(minuteur);
      try { v.removeAttribute("src"); v.load(); } catch (e) { /* déjà vidé */ }
      local.liberer();
      apres(rendu || null);
    }
    var essais = 0;
    function dessiner() {
      if (fini) return;
      if (!v.videoWidth || !v.videoHeight) { finir(null); return; }
      if (essais < ESSAIS_AFFICHE && imageNoire(v)) { essais += 1; setTimeout(dessiner, 100); return; }
      rendre({ source: v, width: v.videoWidth, height: v.videoHeight }, LARGEUR, QUALITE, finir);
    }
    v.muted = true;
    v.preload = "auto";
    v.setAttribute("playsinline", "");
    v.addEventListener("error", function () { finir(null); });
    v.addEventListener("loadeddata", function () {
      if (isFinite(v.duration) && v.duration > 0.2) { v.addEventListener("seeked", dessiner); v.currentTime = 0.1; }
      else dessiner();
    });
    v.src = local.url;
  }

  /* Les deux rendus d'une photo : la vignette (900 px), pour les listes, et
   * le rendu haute définition (2400 px), seulement quand la photo est plus
   * large que la vignette. `apres({vignette, hd}, illisible)`. */
  function rendus(f, apres) {
    ouvrirImage(f, function (img, liberer, illisible) {
      if (!img) { apres(null, illisible); return; }
      rendre(img, LARGEUR, QUALITE, function (v) {
        if (!v || img.width <= LARGEUR) { liberer(); apres(v ? { vignette: v, hd: null } : null); return; }
        rendre(img, LARGEUR_HD, QUALITE_HD, function (h) { liberer(); apres({ vignette: v, hd: h || null }); });
      });
    });
  }

  /* Une donnée base64 en Blob, quand le navigateur sait le faire. */
  function versBlob(donnee) {
    if (typeof donnee !== "string" || typeof Blob === "undefined" || typeof atob === "undefined" || typeof Uint8Array === "undefined") return null;
    var m = /^data:([^;,]*);base64,(.*)$/.exec(donnee);
    if (!m) return null;
    try {
      var bin = atob(m[2]), o = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i);
      return new Blob([o], { type: m[1] || "application/octet-stream" });
    } catch (e) { return null; }
  }

  function taille(corps) { return corps ? (typeof corps === "string" ? corps.length : corps.size || 0) : 0; }

  /* ————————————————————— L'envoi au serveur ————————————————————— */

  /* Un fichier part tel quel : ses octets, en PUT, pas une donnée base64
   * gonflée d'un tiers. Avec sa progression, au-delà de 2 Mo : un film de
   * 150 Mo sur un réseau lent met des minutes, et rien ne disait que ça
   * avançait. `fin(null)` quand le serveur a reçu ; sinon `fin({statut,
   * code, plafondMo, tronque, recus, annonces, duree})` (413 : le fichier
   * dépasse ce que le serveur accepte ; `tronque` : il n'est arrivé qu'en
   * partie, `recus` octets sur les `annonces`).
   * `type` : le type déclaré, quand celui du fichier ne dit rien (un PDF
   * reçu sur un téléphone arrive parfois sans type). */
  var SUIVI_OCTETS = 2 * 1048576;
  function envoyer(chemin, corps, nom, fin, type) {
    var binaire = typeof Blob !== "undefined" && corps instanceof Blob;
    var entetes = { "Content-Type": typeof corps === "string" ? "text/plain"
      : type || corps.type || "application/octet-stream" };
    /* La taille annoncée part aussi dans l'adresse : un relais qui ne
     * transmet pas l'en-tête la recopie, et le serveur refuse de même un
     * corps coupé en route (servir.mjs, tailleAnnoncee). Le fichier s'écrit
     * sous son chemin, sans elle. */
    var adresseEnvoi = chemin;
    if (binaire) {
      entetes["X-La-Barre-Taille"] = String(corps.size);
      adresseEnvoi = chemin + (String(chemin).indexOf("?") === -1 ? "?" : "&") + "taille=" + corps.size;
    }
    var suivi = binaire && corps.size >= SUIVI_OCTETS ? progression(nom, corps.size) : null;
    /* La durée de l'envoi : un relais qui coupe au bout d'une minute se
     * reconnaît à elle (voir repli, dans accueillir). */
    var debut = Date.now();
    function termine(statut, j, texte) {
      if (suivi) suivi.fin();
      if (statut >= 200 && statut < 300 && j && j.ok) { fin(null); return; }
      j = j || {};
      /* La taille reçue n'est pas celle annoncée (X-La-Barre-Taille) : un
       * intermédiaire a coupé le corps, et le reposer tel quel mènerait au
       * même refus. En ligne, c'est le relais de La Fusée, qui ne laisse pas
       * passer un corps au-delà de sa limite. */
      var tronque = statut === 400 && j.code === "TAILLE_DIFFERENTE";
      /* Un droit refusé que le relais dirait en JSON, comme ses autres
       * routes (ROLE_REFUSED, ORIGIN_REFUSED) : sa phrase est dans `quoi`,
       * ou, s'il n'en donne pas, la nôtre (DROITS). */
      if (statut === 403 && droitCode(j.code)) texte = dire(j.quoi) || DROITS[j.code];
      fin({ statut: statut, code: j.code || null, plafondMo: j.plafond_mo || null, tronque: tronque, texte: dire(texte),
        recus: tronque && j.octets_recus >= 0 ? j.octets_recus : null,
        annonces: tronque && j.octets_annonces > 0 ? j.octets_annonces : null,
        duree: Date.now() - debut });
    }
    if (typeof XMLHttpRequest !== "undefined") {
      var x = new XMLHttpRequest();
      x.open("PUT", adresseEnvoi);
      Object.keys(entetes).forEach(function (k) { x.setRequestHeader(k, entetes[k]); });
      if (suivi && x.upload) x.upload.onprogress = function (e) { if (e.lengthComputable) suivi.avance(e.loaded, e.total); };
      x.onload = function () {
        var j = null;
        try { j = JSON.parse(x.responseText); } catch (e) { j = null; }
        termine(x.status, j, j ? null : x.responseText);
      };
      x.onerror = x.onabort = x.ontimeout = function () { termine(0, null); };
      x.send(corps);
      return;
    }
    fetch(adresseEnvoi, { method: "PUT", headers: entetes, body: corps })
      .then(function (r) {
        var statut = r.status || (r.ok ? 200 : 500);
        /* Une réponse qui n'est pas du JSON : le texte d'un refus du relais. */
        var lu = r.text
          ? Promise.resolve(r.text()).then(function (t) { try { return { j: JSON.parse(t) }; } catch (e) { return { t: t }; } })
          : Promise.resolve(r.json ? r.json() : null).then(function (j) { return { j: j }; });
        return lu.catch(function () { return {}; })
          .then(function (x) { termine(statut, x.j || null, x.t || null); });
      })
      .catch(function () { termine(0, null); });
  }

  /* Le texte d'un refus, quand c'est une phrase courte (« L’enregistrement
   * dans La Barre est pris en charge par votre équipe. ») : pas une page. */
  function dire(texte) {
    var t = String(texte || "").trim();
    return t && t.length <= 200 && !/[<>{}]/.test(t) ? t : null;
  }

  /* Un refus du relais en ligne (403). Avant sa version qui les reçoit, La
   * Fusée refuse d'écrire un GIF ou un .mov à cette adresse (« Écriture non
   * autorisée à cette adresse. ») : ce refus-là se contourne, en revenant à
   * l'ancien dépôt. Un rôle sans droit d'écriture, une page ouverte hors de
   * La Barre, non : ils se disent tels que le relais les dit, et le reposer,
   * sous une autre forme, n'y changerait rien. Sans texte ni code, le refus
   * est lu comme avant, comme un format refusé ; un code de droit
   * (ROLE_REFUSED, ORIGIN_REFUSED) ne l'est jamais. */
  var DROITS = {
    ROLE_REFUSED: "L'enregistrement dans La Barre est pris en charge par votre équipe.",
    ORIGIN_REFUSED: "Ouvrez La Barre pour enregistrer ce travail.",
  };
  function droitCode(code) { return typeof code === "string" && Object.prototype.hasOwnProperty.call(DROITS, code); }
  function formatRefuse(e) {
    return !!e && e.statut === 403 && !droitCode(e.code) && (!e.texte || /non autoris/i.test(e.texte));
  }
  function droitRefuse(e) { return !!e && e.statut === 403 && !formatRefuse(e); }

  /* « 4,2 Mo » : l'unité ne passe pas seule à la ligne. */
  function mo(octets) {
    return (octets < 10485760 ? (Math.round(octets / 104857.6) / 10).toString().replace(".", ",") : Math.round(octets / 1048576)) + "\u00a0Mo";
  }

  /* L'avis qui suit un envoi : le nom, la taille, la part envoyée. Il reste
   * jusqu'à la réception (AVIS.suivi), si longue soit-elle, et fermer
   * l'onglet pendant l'envoi demande confirmation : ce serait le couper.
   *
   * L'avis est une région annoncée (role="status") : son texte ne change que
   * par quarts, pour qu'un lecteur d'écran ne lise pas chaque pour-cent. La
   * barre, elle, avance à chaque événement. */
  function progression(nom, octets) {
    if (!window.AVIS || !AVIS.retirer || !(AVIS.suivi || AVIS.poser)) return null;
    var dire = "Envoi de " + cite(nom) + " (" + mo(octets) + ")";
    var n = AVIS.suivi ? AVIS.suivi(dire + "…") : AVIS.poser(dire + "…", "neutre", 0);
    var t = n && n.querySelector ? n.querySelector(".avis-t") : null;
    var barre = O.el("progress.avis-p", { max: "100", value: "0", "aria-label": dire });
    if (t) t.appendChild(barre);
    /* La barre grandit l'avis : la place réservée sous la page le suit. */
    if (AVIS.reserver) AVIS.reserver();
    var palier = 0;
    function retenir(e) { e.preventDefault(); e.returnValue = ""; return ""; }
    if (window.addEventListener) window.addEventListener("beforeunload", retenir);
    return {
      avance: function (fait, total) {
        var pc = total ? Math.min(100, Math.floor(fait * 100 / total)) : 0;
        barre.value = pc;
        var p = Math.floor(pc / 25) * 25;
        if (p === palier) return;
        palier = p;
        var texte = dire + "\u00a0: " + p + "\u00a0%";
        if (AVIS.redire && AVIS.redire(n, texte)) return;
        if (t && t.firstChild && t.firstChild !== barre) t.firstChild.textContent = texte;
      },
      fin: function () {
        if (window.removeEventListener) window.removeEventListener("beforeunload", retenir);
        AVIS.retirer(n);
      },
    };
  }

  /* Un fichier arrivé incomplet : ce que La Barre en ligne en a reçu. */
  function enPartie(e) {
    return "il est trop lourd pour La Barre en ligne, qui "
      + (e.recus !== null && e.annonces ? "n'en a reçu que " + mo(e.recus) + " sur " + mo(e.annonces) : "ne l'a pas reçu en entier");
  }

  /* Ce qu'on dit d'un envoi refusé. Le plafond du serveur est dit tel qu'il
   * l'a répondu ; un fichier arrivé incomplet, sans proposer de le reposer :
   * il le serait de même ; le reste, sans détail technique. */
  function refusEnvoi(e, quoi, nom) {
    if (e && e.statut === 413) {
      return (nom ? cite(nom) : quoi) + " n'a pas été enregistré : il dépasse "
        + (e.plafondMo ? String(e.plafondMo).replace(".", ",") + " Mo, " : "") + "la taille que La Barre accepte ici. "
        + "Déposez un rendu de revue plus léger ; le master reste sur le Drive.";
    }
    if (e && e.tronque) {
      return (nom ? cite(nom) : quoi) + " n'a pas été enregistré : " + enPartie(e) + ". "
        + "Déposez un rendu de revue plus léger ; le master reste sur le Drive.";
    }
    if (droitRefuse(e)) return (nom ? cite(nom) : quoi) + " n'a pas été enregistré. " + e.texte;
    return quoi + " n'a pas été enregistré. " + REFUSE;
  }

  /* Le plafond d'un original (un film, un GIF, un PDF) : 200 Mo, la décision
   * D5, ou ce que la maison a réglé (doctrine.fichiers.plafondMo) pour suivre
   * LA_BARRE_PLAFOND_MO. Le serveur reste juge : au-delà du sien, il refuse,
   * et son plafond est dit. */
  function plafondMo() {
    var f = ((window.MAISON && MAISON.doctrine) || {}).fichiers || {};
    var n = Number(f.plafondMo);
    return n > 0 ? n : 200;
  }
  /* Une pièce jointe (le PDF d'un bon de livraison, la photo d'un BAT signé)
   * se range avec les preuves, au plafond d'une vignette. */
  var PLAFOND_PREUVE_MO = 24;

  /* ————————————————————— L'affichage ————————————————————— */

  /* ————————————————————— Un livrable qui dure ————————————————————— */

  /* Un film n'est pas une image.
   *
   * Le produit ne connaissait qu'un médium : la vignette, donc une balise
   * img. Une vidéo livrée s'affichait par son arrêt sur image, et rien ne
   * permettait de la regarder — on jugeait un film sur une photo.
   *
   * Deux choses en découlent, et la seconde compte plus que la première :
   * il faut un lecteur, et il faut pouvoir annoter À UN INSTANT. Un point
   * posé à 50 % / 50 % sur un film ne veut rien dire ; « à 0:12, la marque
   * arrive trop tard » veut dire quelque chose. */
  var VIDEOS = ["mp4", "mov", "webm", "m4v"];

  function estVideo(chemin) {
    if (!chemin) return false;
    var x = String(chemin).split("?")[0].split(".").pop().toLowerCase();
    return VIDEOS.indexOf(x) !== -1;
  }

  /* Le fichier qu'on regarde : le rendu de REVUE d'abord.
   *
   * C'est la règle du titulaire : le dépôt local porte les fichiers de
   * production, pour son usage privé ; les rendus compressés sont les
   * fichiers de revue. Servi ailleurs, le master n'est pas là — et c'est
   * voulu. On regarde donc la revue, et la production reste un lien vers le
   * master pour celui qui l'a sous la main. */
  function source(objet) {
    if (!objet) return null;
    if (estVideo(objet.review)) return objet.review;
    if (estVideo(objet.production)) return objet.production;
    return hd(objet) || objet.review || objet.vignette || null;
  }

  /* Le rendu haute définition d'une image, s'il est bien celui de sa
   * vignette : « X-hd.jpg » à côté de « X.jpg ». Un écran qui changerait la
   * vignette sans connaître le rendu HD laisserait sinon l'ancien passer
   * devant la nouvelle image : il est alors ignoré, et la vignette se montre. */
  function cheminHd(vignette) { return String(vignette || "").replace(/\.jpe?g$/i, "-hd.jpg"); }
  function hd(objet) {
    if (!objet || typeof objet.hd !== "string" || !objet.hd || typeof objet.vignette !== "string") return null;
    return objet.hd === cheminHd(objet.vignette) && objet.hd !== objet.vignette ? objet.hd : null;
  }

  /* Le médium d'un livrable, rendu comme il doit l'être. Rend aussi le nœud
   * vidéo, pour que celui qui annote puisse lire son instant. Un film qui ne
   * se montre pas le dit, et dit pourquoi : rien ne reste noir sans
   * explication.
   *
   * Deux causes, deux messages. Un format que ce navigateur ne lit pas (un
   * .mov en ProRes) se télécharge. Un film qui n'a pas pu être chargé (le
   * réseau a manqué, un relais a coupé, le fichier n'est plus là) se
   * recharge. Chrome dit « format non pris en charge » (code 4) aussi d'un
   * fichier absent : le premier octet, demandé à part, départage. */
  function media(objet, taille) {
    var classe = "vignette v-" + (taille || "ligne");
    var src = source(objet);
    if (src && estVideo(src)) {
      var v = O.el("video", { src: src, controls: "controls", preload: "metadata",
        playsinline: "playsinline" });
      if (objet.vignette && !estVideo(objet.vignette)) v.poster = window.DISQUE ? DISQUE.src(objet.vignette) : objet.vignette;
      var boite = O.el("div." + classe.replace(/ /g, ".") + ".v-film", {}, v);
      boite.video = v;
      var dire = function (noeud) {
        if (v.parentNode !== boite) return;
        boite.removeChild(v);
        boite.appendChild(noeud);
      };
      var illisible = function () {
        dire(O.el("p.v-illisible", {}, "Ce film ne se lit pas dans ce navigateur. ",
          O.el("a", { href: src, target: "_blank", rel: "noopener", download: true }, "Télécharger le fichier")));
      };
      /* « Réessayer » est l'action à faire : un vrai bouton, bordé, de la
       * hauteur d'un doigt, pas un texte gris. */
      var injoignable = function () {
        var p = O.el("p.v-illisible", {}, "Ce film n'a pas pu être chargé : la connexion a manqué, "
          + "ou il n'est plus à cette adresse. ",
          O.el("button.b", { type: "button", onclick: function () {
            if (p.parentNode !== boite) return;
            boite.removeChild(p);
            boite.appendChild(v);
            if (v.load) v.load();
          } }, "Réessayer"));
        dire(p);
      };
      v.addEventListener("error", function () {
        if (v.parentNode !== boite) return;
        var code = v.error ? v.error.code : 0;
        if (code === 3) { illisible(); return; }
        if (code !== 4) { injoignable(); return; }
        if (!window.fetch) { illisible(); return; }
        fetch(src, { headers: { Range: "bytes=0-0" }, cache: "no-store" })
          .then(function (r) { if (r && r.ok) illisible(); else injoignable(); }, injoignable);
      });
      return boite;
    }
    return vignette(objet, taille);
  }

  /* Ce que l'image fixe d'une liste ne dit pas : la pièce est un film, ou
   * un GIF animé. Sur la planche, l'affiche d'un film et la première image
   * d'un GIF se lisaient comme des photos. */
  function genre(objet) {
    if (!objet) return null;
    if (estVideo(objet.review) || estVideo(objet.production)) return "Film";
    return /\.gif$/i.test(String(objet.review || objet.original || "").split("?")[0]) ? "GIF animé" : null;
  }

  /* La vignette d'un objet, ou son absence dite franchement.
   * Tailles : mini · case · ligne · carte · grande · toile. Sauf en
   * miniature et sur la toile de revue (où le film se joue), une pastille
   * dit d'un film ou d'un GIF ce qu'il est. */
  function vignette(objet, taille, attente) {
    var classe = "vignette v-" + (taille || "ligne");
    if (objet && objet.vignette) {
      var g = taille !== "mini" && taille !== "toile" ? genre(objet) : null;
      return O.el("div." + classe.replace(/ /g, "."), {},
        O.el("img", { src: objet.vignette, alt: objet.nom || objet.titre || "" }),
        g ? O.el("span.v-genre", {}, g) : null);
    }

    /* Le vide n'est pas rien : c'est une attente, et une attente se nomme.
     * TRACE sait dire sous quel nom le fichier arrivera et ce qui manque pour
     * qu'il arrive ; passer `attente` à null impose le vide muet, pour les
     * écrans où l'image n'est qu'un ornement. */
    var a = attente === undefined
      ? (window.TRACE ? TRACE.attendu(objet) : null)
      : attente;

    if (!a) {
      return O.el("div." + classe.replace(/ /g, ".") + ".vide", {},
        O.el("span.absente", {}, "Aucun visuel"));
    }
    return O.el("div." + classe.replace(/ /g, ".") + ".vide.attente", {},
      O.el("span.va-f" + (a.nomme ? "" : ".sans"), { title: a.fichier || "" },
        a.fichier || "Fichier à nommer"),
      a.quoi ? O.el("span.va-q", { title: a.quoi }, a.quoi) : null);
  }

  /* Le bouton qui pose ou remplace une vignette. Sur une pièce, le visuel
   * entre comme un fichier déposé (accueillir), et toute image que le
   * navigateur sait lire devient une vignette réduite, comme avant : un PNG
   * de quarante mégaoctets, un GIF, un AVIF. Une version jugée ne change pas
   * d'image : le nouveau visuel propose la version suivante, ou de le joindre,
   * et le bouton ne promet plus de « remplacer » ce qui a été regardé. */
  var ACCEPTE_VISUEL = "image/*,video/mp4,video/webm,video/quicktime,video/x-m4v,.mov,.m4v";
  function bouton(objet, apres) {
    var piece = !!(window.VERSIONS && VERSIONS.projetDe(objet));
    var montre = !!(objet && (objet.vignette || (piece && source(objet))));
    var c = piece ? VERSIONS.courante(objet) : null;
    var juge = !!(c && c.objet.verdict);
    return O.el("button.b", {
      type: "button",
      onclick: function () {
        if (piece) {
          importer(objet, function (fait) { if (fait && apres) apres(); }, "asset", ACCEPTE_VISUEL, true);
          return;
        }
        poser(function (chemin, rendu) {
          objet.vignette = chemin;
          if (rendu) objet.hd = rendu; else delete objet.hd;
          DEPOT.enregistrer();
          if (apres) apres();
        });
      },
    }, !montre ? "Poser un visuel" : juge ? "Déposer un nouveau visuel" : "Remplacer le visuel");
  }

  /* ————————————————————— Importer ce qui a été rendu ————————————————————— */

  /* Le geste le plus fréquent du poste, et le plus mal servi.
   *
   * Un fichier arrive — par mail, par WeTransfer, sur le Drive — et il faut
   * qu'il rejoigne son livrable. Jusqu'ici il fallait ouvrir le livrable,
   * ouvrir un panneau, choisir un type, TAPER le nom du fichier et TAPER son
   * chemin. Six champs pour dire « c'est arrivé ». Personne ne le fait, et
   * c'est ainsi qu'on lit « 0 fichier posé sur 225 livrables » — puis qu'on
   * relance quelqu'un qui avait livré.
   *
   * Ici on choisit le fichier, ou on le lâche sur la carte. Le reste se
   * déduit : le type depuis l'extension, le nom depuis le fichier, l'écart
   * depuis le tableau qui l'annonçait.
   *
   * Et la règle du produit tient : ce qui se REGARDE monte sur le serveur et
   * devient le visuel de revue — une photo, réduite en vignette et en rendu
   * haute définition ; un film ou un GIF, tels quels. Un PDF monte aussi, tel
   * quel, et s'ouvre depuis la pièce. Ce qui ne se regarde pas — un .ai, un
   * .indd de quatre cents mégaoctets — reste où il est, et seul son nom entre
   * au dossier. La base porte des liens, jamais les octets d'un master. */

  /* Ce qui monte tel quel sous originaux/, jusqu'au plafond (plafondMo) :
   * un .mov exporté d'After Effects ou de Premiere, un GIF animé, un BAT en
   * PDF. Rien de tout cela ne passe par un canevas. */
  var ORIGINAL = { gif: 1, pdf: 1, mp4: 1, webm: 1, mov: 1, m4v: 1 };
  var FILMS = { mp4: 1, webm: 1, mov: 1, m4v: 1 };

  /* Une image que le navigateur sait peut-être lire : on essaie de la
   * réduire, et on le dit si elle ne se lit pas (un HEIC hors de Safari). */
  var IMAGES = { jpg: 1, jpeg: 1, png: 1, webp: 1, gif: 1, avif: 1, bmp: 1, svg: 1, heic: 1, heif: 1, tif: 1, tiff: 1 };
  function imageLisible(f, ext) { return /^image\//.test(String((f && f.type) || "")) || !!IMAGES[ext]; }

  /* Une photo que tout navigateur lit : posée sur l'étage du visuel par
   * « Poser un fichier », elle se réduit comme par le bouton du visuel, quel
   * que soit son poids. Le même PNG ne peut pas être accepté par un bouton
   * et refusé par l'autre, sur le même écran. */
  var PHOTOS = { jpg: 1, jpeg: 1, png: 1, webp: 1 };

  /* Le nom d'une pièce dans un avis : « Key visual — Ghana · Orvelle ». Une
   * espace insécable avant le tiret et le point médian, une espace simple
   * après : aucune ligne ne commence par eux, et le nom passe à la ligne
   * après eux. KV.titre les tient au mot qui les suit ; ajoutées l'une à
   * l'autre, les deux règles ne laissaient couper le nom qu'à son premier
   * mot (« Key » / « visual — Ghana · Orvelle »). */
  function nomDe(l) {
    return String((window.KV && KV.titre ? KV.titre(l) : l && l.nom) || "").replace(/\s([—·])\s/g, "\u00a0$1 ");
  }

  /* « de Key visual », « d’Affiche 4×3 » : le nom d'une pièce, après « de ». */
  function dePiece(titre) {
    return /^[aeiouyàâäéèêëîïôöùûüœæ]/i.test(String(titre || "")) ? "d’" + titre : "de " + titre;
  }

  /* L'étage où ranger, déduit de l'extension. Ce n'est qu'une proposition :
   * elle est modifiable au dossier, et se tromper ne coûte rien. */
  var ETAGES = {
    psd: "ouvert", ai: "ouvert", indd: "ouvert", aep: "ouvert", prproj: "ouvert",
    idml: "ouvert", sketch: "ouvert", fig: "ouvert",
    pdf: "bat", eps: "bat",
    mp4: "asset", mov: "asset", webm: "asset", m4v: "asset",
  };

  function extension(nom) {
    var bouts = String(nom || "").split(".");
    return bouts.length > 1 ? bouts.pop().toLowerCase() : "";
  }

  /* Un PDF n'est pas toujours un BAT : « Maquette-print-GH.pdf » est la pièce
   * à faire valider, pas le bon à tirer. Posé sans étage, il n'est rangé au
   * BAT que si son nom le dit (« BAT-imprimeur.pdf », « kv_bat_v2.pdf »,
   * « bon-a-tirer.pdf ») ; sinon, il se range avec la pièce. « Poser le BAT »
   * le range toujours au BAT. */
  var NOMME_BAT = /(^|[^a-zà-ÿ])(bat(?=$|[^a-zà-ÿ]|v\d)|bon[ ._-]*(a|à)[ ._-]*tirer)/i;
  function etageDe(ext, nom) {
    if (ext === "pdf") return NOMME_BAT.test(String(nom || "").replace(/\.[a-z0-9]+$/i, "")) ? "bat" : "asset";
    return ETAGES[ext] || "asset";
  }

  /* Deux noms qui désignent la même chose sans s'écrire pareil. Le tableau dit
   * « GOLD Spaghetti 500 gram », le fichier s'appelle
   * « gold-spaghetti-500g_V2.ai ». On ne compare donc pas les chaînes : on
   * compare les mots qui portent du sens, et on tolère qu'il en manque. */
  function proche(a, b) {
    if (!a || !b) return true;
    function mots(x) {
      return String(x).toLowerCase()
        .replace(/\.[a-z0-9]+$/, "")
        .replace(/[^a-z0-9]+/g, " ")
        .split(" ")
        .filter(function (m) { return m.length > 2; });
    }
    var ma = mots(a), mb = mots(b);
    if (!ma.length || !mb.length) return true;
    var communs = ma.filter(function (m) { return mb.indexOf(m) !== -1; }).length;
    return communs * 2 >= Math.min(ma.length, mb.length);
  }

  /* Les pièces dont un fichier est en préparation ou en route : { l, envoi,
   * nom } (envoi : le fichier est parti au serveur, ce qui peut durer des
   * minutes pour un film). Une pièce se reconnaît aussi à son identifiant :
   * l'écran qui la juge peut en tenir une autre copie. */
  var EN_COURS = [];
  function occupant(l) {
    if (!l) return null;
    for (var i = 0; i < EN_COURS.length; i++) {
      if (EN_COURS[i].l === l || (!!l.id && EN_COURS[i].l.id === l.id)) return EN_COURS[i];
    }
    return null;
  }

  /* Ce qui est en route vers une pièce, pour l'écran qui la juge : { nom,
   * envoi }, ou null. Décider pendant l'envoi ne change pas le visuel
   * regardé : à l'arrivée, le fichier suit la décision (accueillir, revoir). */
  function enRoute(l) {
    var o = occupant(l);
    return o ? { nom: o.nom, envoi: !!o.envoi } : null;
  }

  /* Le refus d'un envoi impossible ici : la démonstration, ou une page
   * ouverte sans son serveur. `false` quand rien ne peut partir ;
   * `siRefus(false, { raison })` reçoit ce qui a été dit. */
  function enLigne() { return !demonstration() && location.protocol !== "file:" && !!window.fetch; }
  function peutEnvoyer(siRefus) {
    if (enLigne()) return true;
    var raison = demonstration() ? DEMO_REFUS.charAt(0).toUpperCase() + DEMO_REFUS.slice(1) + "."
      : "Ce fichier n'a pas été déposé. " + HORS_LIGNE;
    AVIS.refus(raison);
    if (siRefus) siRefus(false, { raison: raison });
    return false;
  }

  /* Un fichier qui ne peut entrer qu'en partant au serveur : une photo, à
   * réduire, ou un original (film, GIF). Un PDF entre au moins par son nom ;
   * un .ai, un .psd, toujours par son nom. */
  function aDeposer(f) {
    var ext = extension(f && f.name);
    return !!PHOTOS[ext] || (!!ORIGINAL[ext] && ext !== "pdf");
  }

  /* Un lot dont aucun fichier ne peut entrer là où rien ne part (la
   * démonstration, une page ouverte sans son serveur) est refusé d'emblée :
   * le refus vient seul, sans faire apparier pour rien, comme pour un seul
   * fichier. `true` quand il a été refusé. */
  function refuserLot(fichiers) {
    if (enLigne() || !(fichiers || []).length || !fichiers.every(aDeposer)) return false;
    peutEnvoyer();
    return true;
  }

  /* Ce qui peut devenir le visuel d'une pièce, déposé dans un lot : une
   * photo, un GIF, un film. */
  function peutEtreVisuel(f) {
    var ext = extension(f && f.name);
    return !!PHOTOS[ext] || ext === "gif" || !!FILMS[ext];
  }

  var HORS_HD = "  Seul l'aperçu a pu partir : déposez le fichier de nouveau pour le voir en haute définition.";

  /* Le geste, quel que soit son point d'entrée : le sélecteur, ou un fichier
   * lâché sur une carte. `suite(fichier)` reçoit l'entrée posée au dossier.
   * `type` force l'étage quand l'écran le connaît (« Poser le BAT ») ; sans
   * lui, l'extension le propose. Seul l'asset devient le visuel de la pièce :
   * la photo d'un BAT ou d'une mise en situation se range à côté.
   *
   * Sur une pièce dont la version attend des modifs, ou qui a déjà son
   * visuel, le fichier propose d'abord la version suivante (« Déposer comme
   * V2 ») : jamais le visuel d'une version jugée n'est écrasé. Un lot déposé
   * sans question (`muet`) prend la réponse la plus sûre : la version
   * suivante après des modifs demandées ou un refus, la pièce jointe sur une
   * version validée, le remplacement sur une version pas encore jugée.
   *
   * `image` (le bouton du visuel) : toute image lisible par le navigateur
   * devient le visuel, réduite avant de partir, quel que soit son poids ou
   * son format ; un GIF et un film, tels quels ; ce qui n'est ni une image ni
   * un film est refusé. Sans lui, une photo (JPEG, PNG, WebP) posée sur
   * l'étage du visuel se réduit aussi, quel que soit son poids.
   *
   * Une photo devenue visuel monte en deux rendus : la vignette (900 px), et
   * le rendu haute définition (2400 px) quand elle est plus large ; jointe ou
   * rangée à un autre étage, en un seul, le plus grand. Un original (film,
   * GIF, PDF) monte tel quel, jusqu'au plafond.
   *
   * La question s'ouvre dès le choix du fichier : une photo JPEG, PNG ou
   * WebP, que tout navigateur lit, n'est lue et réduite qu'après la réponse,
   * et rien ne se prépare pour une question qu'on annule. Seule une image que
   * tous les navigateurs ne lisent pas (un HEIC hors de Safari, un TIFF) se
   * vérifie avant, pour ne pas faire répondre pour rien. Une photo lourde
   * prend des secondes à réduire, un film à partir : un avis le dit dès que
   * le travail commence, et la pièce n'accepte pas un second fichier tant
   * que le premier n'est pas posé.
   *
   * `suite(fichier, issue)` : issue.geste dit ce qui a été fait (« nouvelle »,
   * « joindre », « poser »…), issue.version la version ouverte, s'il y en a,
   * issue.visuel si le fichier est devenu le visuel, issue.nonDepose s'il
   * n'est entré que par son nom faute d'avoir pu partir. Refusé :
   * `suite(false, { raison })`. */
  function accueillir(l, f, suite, muet, type, image) {
    var statut = null, occupe = false, rendu = false;
    function apres(fichier, issue) {
      patienter(null);
      if (rendu) return;
      rendu = true;
      if (suite) suite(fichier, issue);
    }
    if (!f) { apres(false); return; }
    /* Une préparation qui casse en route (un canevas refusé, une lecture
     * interrompue) ne laisse pas la pièce occupée : le refus se dit, et la
     * pièce accepte de nouveau un fichier. Ce qui casse après la réponse,
     * chez celui qui l'attendait, n'est pas un échec du dépôt. */
    function echec(e) {
      if (rendu) throw e;
      refuse("« " + f.name + " » n'a pas pu être préparé : réessayez, ou exportez-le en JPEG ou en PNG.");
    }
    function garde(fn) {
      return function () {
        try { return fn.apply(this, arguments); } catch (e) { echec(e); }
      };
    }
    var ext = extension(f.name);
    var etage = type && PRODUCTION.TYPES[type] ? type : etageDe(ext, f.name);
    var original = !!ORIGINAL[ext];
    var aReduire = !original && etage === "asset" && imageLisible(f, ext) && (!!image || !!PHOTOS[ext]);
    /* Une photo se réduit avant de partir, à quelque étage qu'elle aille. */
    var photo = aReduire || (!original && !!PHOTOS[ext]);
    /* Ce qui peut devenir le visuel : une photo, un GIF, un film. Un PDF
     * s'ouvre depuis la pièce, sans en être le visuel. */
    var montrable = aReduire || ext === "gif" || !!FILMS[ext];
    var plafond = plafondMo() * 1048576;

    /* Un refus se dit une fois, ici ; un lot (poserLot) en garde la raison
     * pour son bilan, que l'avis final ne doit pas effacer. */
    function refuse(texte, raison) {
      patienter(null);
      AVIS.refus(O.typo(texte));
      apres(false, { raison: raison || texte });
    }
    if (image && !(etage === "asset" && montrable)) {
      refuse("« " + f.name + " » n'est ni une image ni un film : il ne peut pas devenir le visuel "
        + "de la pièce. Posez-le avec « Poser un fichier », dans « Visuels et fichiers ».");
      return;
    }
    var serveur = enLigne();
    var annonce = (l.releve || {}).fichier || null;
    var ecart = annonce && !proche(f.name, annonce)
      ? "  Le tableau annonçait « " + annonce + " » : les deux noms ne se ressemblent pas — "
        + "vérifiez que c'est bien le même livrable."
      : "";
    var projet = window.VERSIONS ? VERSIONS.projetDe(l) : null;
    var geste = "poser";
    var nomPiece = nomDe(l);
    var titre = dePiece(nomPiece);
    var autre = occupant(l);
    if (autre) {
      refuse("Un fichier est encore " + (autre.envoi ? "en route vers " : "en préparation pour ") + nomPiece
        + " : posez « " + f.name + " » quand il sera au dossier.");
      return;
    }

    /* L'avis d'attente, et la pièce occupée tant qu'il est là. `texte` null :
     * le travail est fini, ou abandonné. `discret` : la pièce est occupée,
     * mais un autre avis dit déjà ce qui se passe (la progression d'un gros
     * envoi). `envoi` : le fichier est parti au serveur (partir). */
    var occupation = null;
    function patienter(texte, discret, envoi) {
      if (statut && AVIS.retirer) AVIS.retirer(statut);
      statut = null;
      if (!texte) {
        if (occupe && EN_COURS.indexOf(occupation) !== -1) EN_COURS.splice(EN_COURS.indexOf(occupation), 1);
        occupe = false;
        occupation = null;
        return;
      }
      if (!occupe) { occupation = { l: l, envoi: false, nom: f.name }; EN_COURS.push(occupation); occupe = true; }
      occupation.envoi = !!envoi;
      if (!discret) statut = AVIS.attente ? AVIS.attente(O.typo(texte)) : null;
    }
    /* Le fichier part : l'avis le dit, sauf quand sa progression le dit déjà. */
    function partir(discret) { patienter("Envoi de « " + f.name + " »…", discret, true); }

    /* Ce qu'on dit d'un fichier noté sans avoir pu partir : pourquoi, et ce
     * qu'on peut faire. Le reposer tel quel ne sert que si c'est le réseau
     * qui a manqué ; un envoi coupé par le relais au bout d'une minute
     * échouerait de même. Une réponse donnée à la question de la version
     * (« Déposer comme V2 », « Remplacer le visuel ») n'a pas eu d'effet :
     * l'avis le dit. */
    var PLUS_LEGER = " Déposez une version plus légère pour la revue ; le master reste sur le Drive.";
    function parNom(d) {
      var e = d.erreur || {};
      var dit;
      if (d.trop || e.statut === 413) {
        dit = (d.trop ? "il pèse " + Math.round(f.size / 1048576) + " Mo, au-delà des " + plafondMo() + " Mo acceptés ici"
          : "il dépasse " + (e.plafondMo ? String(e.plafondMo).replace(".", ",") + " Mo, " : "") + "la taille que La Barre accepte ici")
          + "." + PLUS_LEGER;
      }
      else if (e.relais) dit = "son envoi a duré plus d'une minute, le plus long que La Barre en ligne accepte pour l'instant." + PLUS_LEGER;
      else if (e.tronque) dit = enPartie(e) + "." + PLUS_LEGER;
      else if (e.statut === 403) {
        dit = (formatRefuse(e) && original && ext !== "pdf" ? "ce format ne se dépose pas encore ici" : "La Barre ne l'a pas reçu ici")
          + ". " + (droitRefuse(e) ? e.texte : "Le fichier reste où il est.");
      }
      else dit = "il n'a pas pu partir. Posez-le de nouveau pour qu'il s'ouvre depuis la pièce.";
      var numero = (choix && choix.numero) || l.version || 1;
      if (geste === "nouvelle") {
        dit += "  La\u00a0V" + ((choix && choix.suivant) || numero + 1) + " n'est pas ouverte ; le visuel de la\u00a0V" + numero + " ne change pas.";
      }
      else if (geste === "remplacer") dit += "  Le visuel de la\u00a0V" + numero + " ne change pas.";
      return dit;
    }

    /* `d` : { emplacement, visuel, horsHd, fixe, nonDepose, trop, erreur }.
     * L'emplacement est le fichier servi (la vignette, pour une photo devenue
     * visuel) ; le visuel, ses rendus ({vignette, hd}, {review, original}…). */
    function inscrire(d) {
      /* Un fichier joint se relit comme un visuel : photo, film ou GIF, l'avis
       * dit de même ce qui a changé pendant l'envoi. */
      var revu = d.visuel || geste === "joindre" ? revoir() : null;
      /* Une photo qui devait devenir le visuel et n'est plus que jointe : le
       * fichier joint est son plus grand rendu, comme pour une photo jointe. */
      if (revu && geste === "joindre" && d.visuel && d.visuel.hd && d.emplacement === d.visuel.vignette) d.emplacement = d.visuel.hd;
      var chemin = d.emplacement || "";
      var regardable = !!chemin;
      var visuel = !!d.visuel && etage === "asset" && geste !== "joindre";
      var numero = l.version || 1;
      var nouvelle = null;
      var gardait = false;
      /* Une version soumise qui attend sa décision, en montrant l'image
       * qu'elle a reçue de la précédente (soumise sans nouveau fichier),
       * reçoit le fichier sans question : il devient son visuel, et l'avis le
       * dit comme un remplacement. */
      var enAttente = null;
      if (visuel) {
        var v = d.visuel;
        if (geste === "nouvelle" && projet) {
          /* Ce que la version d'avant garde se lit après le dépôt : une image
           * posée après sa décision n'était pas la sienne. */
          nouvelle = VERSIONS.deposer(projet, l, v);
          gardait = !VERSIONS.visuelDe(l, numero).absent;
        }
        else if (window.VERSIONS) {
          var c = projet && geste === "poser" ? VERSIONS.courante(l) : null;
          if (c && !c.objet.verdict && !VERSIONS.visuelDe(l, c.numero).absent) enAttente = c.numero;
          VERSIONS.poserVisuel(l, v);
        }
        else ["vignette", "review", "hd", "original"].forEach(function (k) {
          if (v[k]) l[k] = v[k]; else if (k !== "vignette") delete l[k];
        });
      }
      /* Un fichier déjà noté par son nom sur cet étage, faute d'avoir pu
       * partir, ne se note pas une seconde fois : un nouvel essai refusé
       * (arrivé en partie, trop lourd) met à jour sa ligne. */
      var fich = d.nonDepose ? (l.fichiers || []).filter(function (x) {
        return !!x && x.nom === f.name && x.type === etage && !x.emplacement && (x.version || 1) === (l.version || 1);
      })[0] || null : null;
      if (fich) fich.quand = new Date().toISOString();
      else fich = PRODUCTION.poser(l, etage, f.name, chemin, "");
      patienter(null);
      /* La version a changé pendant l'envoi : ce qui s'est passé, la pièce
       * nommée (l'avis peut se lire ailleurs, sur la planche), et ce que
       * devient le fichier. Le bilan d'un lot le redit tel quel. Un fichier
       * noté sans le fichier le dit, lui, par son propre avis. */
      var suitDecision = revu && !d.nonDepose ? pendant(revu) + " : " + cite(f.name)
        + (nouvelle ? " devient la\u00a0V" + nouvelle.n + "." + (gardait ? " La\u00a0V" + numero + " garde son visuel." : "")
          : !visuel ? " y est joint, sans changer son visuel."
          : geste === "remplacer" ? " remplace son visuel, toujours en attente de décision."
          : enAttente ? " devient son visuel, toujours en attente de décision."
          : " devient son visuel.") : null;
      if (!muet) {
        DEPOT.enregistrer();
        /* Un .mov peut être un ProRes que ce navigateur ne lit pas : il
         * s'ouvre alors en téléchargement (media). */
        var regarder = ext === "mov" || ext === "m4v"
          ? "  Il s'ouvre depuis la carte ; si votre navigateur ne le lit pas, il se télécharge."
          : "  Il se regarde depuis la carte.";
        /* Un GIF revenu en image fixe le dit, qu'il devienne le visuel, une
         * version, ou qu'il soit joint : l'animation est perdue partout. */
        var fixe = d.fixe ? "  Les GIF ne se déposent pas encore tels quels ici : seule sa première image est gardée, sans l'animation." : "";
        /* Noté sans le fichier : ce n'est pas une réussite, et l'avis ne se
         * dit pas en vert. */
        if (d.nonDepose) AVIS.poser(O.typo(cite(f.name) + " est noté au dossier " + titre + ", sans le fichier : " + parNom(d) + ecart), "neutre", 9000);
        /* La version a changé pendant l'envoi : l'avis dit ce qui s'est passé
         * et ce que devient le fichier, et reste jusqu'à ce qu'on le ferme. */
        else if (revu) AVIS.poser(O.typo(suitDecision + fixe + (d.horsHd ? HORS_HD : "") + ecart), "neutre", 0);
        /* Un visuel remplacé sur une version qui attend sa décision : l'avis
         * le dit, et pas seulement que le fichier est au dossier. Les
         * guillemets et les deux-points tiennent à ce qui les précède. */
        else AVIS.fait(O.typo(nouvelle
          ? cite(f.name) + " devient la\u00a0V" + nouvelle.n + " " + titre + "."
            + (gardait ? " La\u00a0V" + numero + " garde son visuel." : "") + fixe + (d.horsHd ? HORS_HD : "") + ecart
          : visuel && geste === "remplacer"
          ? cite(f.name) + " remplace le visuel de la\u00a0V" + numero + " " + titre + ", toujours en attente de décision."
            + fixe + (d.horsHd ? HORS_HD : "") + ecart
          : enAttente
          ? cite(f.name) + " devient le visuel de la\u00a0V" + enAttente + " " + titre + ", toujours en attente de décision."
            + fixe + (d.horsHd ? HORS_HD : "") + ecart
          : cite(f.name) + " est au dossier " + titre + "."
          + (visuel ? regarder + fixe + (d.horsHd ? HORS_HD : "")
            : geste === "joindre" && regardable ? "  Il est joint à la\u00a0V" + numero + ", sans changer son visuel." + fixe
            : regardable ? "  Il se range à côté de la pièce, sans remplacer son visuel." + fixe
            : "  Le fichier reste où il est : seul son nom entre à la base.")
          + ecart));
      }
      var e = d.erreur || {};
      apres(fich || true, { geste: enAttente ? "remplacer" : visuel ? geste : geste === "joindre" && regardable ? "joindre" : "ranger",
        version: nouvelle ? nouvelle.n : null, visuel: visuel, nonDepose: !!d.nonDepose, revu: !!revu,
        pendant: suitDecision, etage: etage, numero: numero,
        remplace: enAttente || (visuel && geste === "remplacer" ? numero : null),
        /* Trop lourd : de combien, et le plafond d'ici, pour le bilan d'un lot. */
        pourquoi: !d.nonDepose ? null
          : d.trop ? mo(f.size) + ", au-delà des " + plafondMo() + "\u00a0Mo acceptés ici"
          : e.statut === 413 && e.plafondMo ? "au-delà des " + String(e.plafondMo).replace(".", ",") + "\u00a0Mo acceptés ici"
          : e.statut === 413 ? "trop lourd pour être déposé ici"
          : e.relais ? "trop long à envoyer ici"
          : e.tronque ? "trop lourd pour La Barre en ligne"
          : e.statut === 403 ? (formatRefuse(e) && original && ext !== "pdf" ? "format pas encore reçu ici" : "refusé ici")
          : "l'envoi n'a pas abouti" });
    }

    /* Un visuel qui monterait sur une pièce déjà jugée, ou qui a le sien :
     * la question d'abord, avant que le fichier ne parte. Là où rien ne peut
     * partir (la démonstration, une page ouverte sans serveur), le refus
     * vient seul, sans question avant. */
    var visuelPossible = etage === "asset" && montrable && (!original || f.size <= plafond) && serveur;
    var choix = visuelPossible && projet ? VERSIONS.choix(l) : null;
    /* L'état de la version quand le geste se choisit, relu à l'arrivée du
     * fichier (revoir). */
    var depart = choix ? etatVersion() : null;
    if (choix && choix.action === "demander") {
      if (muet) { geste = choix.parDefaut; recevoir(); return; }
      if (aReduire && !PHOTOS[ext]) verifier(demander); else demander(null);
      return;
    }
    recevoir();

    function etatVersion() {
      var c = VERSIONS.courante(l);
      return { numero: c ? c.numero : null, verdict: c ? c.objet.verdict || null : null };
    }

    /* Le fichier arrive, parfois des minutes après la réponse : la version a
     * pu être jugée entre-temps, depuis cet écran ou un autre poste, ou une
     * autre s'ouvrir. La réponse donnée ne vaut plus : le fichier prend celle
     * d'un lot posé sans question (VERSIONS.choix), joint à une version
     * validée, version suivante après des modifs. Jamais le visuel d'une
     * version jugée ne change à l'insu de qui l'a jugée. Rend ce qui a
     * changé, ou null ; relu deux fois, il rend la même chose.
     *
     * Un fichier qu'on a choisi de joindre reste joint, photo, film ou GIF :
     * joindre ne change aucun visuel, et ne va donc contre aucune décision.
     * Une validation retirée pendant l'envoi n'en fait pas le visuel de la
     * version redevenue en attente. */
    function revoir() {
      if (!depart) return null;
      var maintenant = etatVersion();
      if (maintenant.numero === depart.numero && maintenant.verdict === depart.verdict) return null;
      if (depart.geste !== "joindre") {
        choix = VERSIONS.choix(l);
        geste = choix.action === "demander" ? choix.parDefaut : "poser";
      }
      return { avant: depart, apres: maintenant };
    }

    /* « La V1 de Key visual — Ghana · Orvelle a été validée pendant
     * l'envoi » : l'avis reste jusqu'à ce qu'on le ferme, et peut se lire
     * sur la planche, ou dans le panneau d'un autre lot. */
    function pendant(r) {
      var a = r.apres, v = "La\u00a0V" + a.numero + " " + titre;
      var nom = a.verdict ? ((window.MAISON && MAISON.verdicts) || []).filter(function (x) { return x.cle === a.verdict; })[0] : null;
      var recu = a.verdict === "approuve" ? "validée" : "jugée";
      if (a.numero !== r.avant.numero) {
        return v + " a été " + (r.avant.numero ? "ouverte" : "soumise") + (a.verdict ? " et " + recu : "") + " pendant l'envoi";
      }
      if (!a.verdict) return "La décision de la\u00a0V" + a.numero + " " + titre + " a été retirée pendant l'envoi";
      if (a.verdict === "approuve") return v + " a été validée pendant l'envoi";
      return v + " a reçu « " + (nom ? nom.nom : "une décision") + " » pendant l'envoi";
    }

    function demander(pret) {
      var vue = apercu(f, ext);
      VERSIONS.proposer(projet, l, f.name, choix, garde(function (reponse) {
        if (vue) vue.liberer();
        if (!reponse) { apres(false); return; }
        geste = reponse;
        recevoir(pret);
      }), vue ? vue.noeud : null);
    }

    function illisible() {
      if (aReduire && !PHOTOS[ext]) {
        refuse("« " + f.name + " » ne s'ouvre pas dans ce navigateur : exportez-le en JPEG ou en PNG, puis posez-le de nouveau.");
        return;
      }
      refuse("Image illisible.", "« " + f.name + " » : image illisible.");
    }

    /* Une image que tous les navigateurs ne lisent pas : elle s'ouvre, ou
     * elle est refusée, avant la question. Son adresse locale suffit pour le
     * savoir, sans la lire ni la réduire ; sans elle, l'image est lue et
     * réduite, et la réponse envoie ce qui est déjà prêt. */
    function verifier(suite) {
      var local = adresse(f);
      if (!local) { preparer(function (pret) { patienter(null); suite(pret); }); return; }
      patienter("Ouverture de « " + f.name + " »…");
      var img = new Image();
      img.onload = garde(function () {
        local.liberer();
        if (!img.width || !img.height) { illisible(); return; }
        patienter(null);
        suite(null);
      });
      img.onerror = function () { local.liberer(); illisible(); };
      img.src = local.url;
    }

    /* Lire la photo et en tirer ses rendus ; si elle ne se lit pas, le dire
     * ici. Son adresse locale évite de la recopier en base64 : une photo de
     * 28 Mo se réduit plus vite. */
    function preparer(suite) {
      patienter("Préparation de « " + f.name + " »…");
      rendus(f, garde(function (r, nonLu) {
        if (r) { suite(r); return; }
        if (nonLu) { refuse("Fichier illisible.", "« " + f.name + " » : fichier illisible."); return; }
        illisible();
      }));
    }

    function refuser(e) {
      refuse(refusEnvoi(e, "Ce fichier", f.name), e && (e.statut === 413 || e.tronque) ? refusEnvoi(e, "", f.name)
        : droitRefuse(e) ? e.texte : REFUSE);
    }

    /* Le geste choisi au départ, que revoir() relit à l'arrivée. */
    function recevoir(pret) {
      if (depart) depart.geste = geste;
      try { traiter(pret); } catch (e) { echec(e); }
    }

    /* Ce que devient le fichier, une fois la question répondue (envoyer est
     * l'envoi au serveur). */
    function traiter(pret) {
      if (original) { recevoirOriginal(); return; }

      /* Ce qui ne se regarde pas n'a rien à faire sur ce serveur. */
      if (!photo) { inscrire({ emplacement: "" }); return; }
      recevoirPhoto(pret);
    }

    /* Une image de revue n'a pas à peser dix mégaoctets : on la réduit avant
     * de la poser. Devenue visuel, elle monte en vignette puis en rendu
     * haute définition ; si seul ce dernier échoue, la vignette suffit à
     * poser le visuel, et l'avis le dit. `plus` s'ajoute à ce qui est
     * inscrit (un GIF réduit faute de pouvoir partir tel quel). */
    function recevoirPhoto(pret, plus) {
      if (!peutEnvoyer(apres)) return;
      var base = "assets/review/livrables/" + l.id + "-" + O.id("f");
      var visuelVoulu = etage === "asset" && geste !== "joindre";
      function poser(d) {
        Object.keys(plus || {}).forEach(function (k) { d[k] = plus[k]; });
        inscrire(d);
      }
      /* Un rendu de 2 Mo ou plus a son propre avis de progression : l'avis
       * d'attente lui laisse la place, la pièce reste occupée. */
      function lourd(corps) { return !!corps && typeof corps.size === "number" && corps.size >= SUIVI_OCTETS; }
      function suite(r) {
        partir(lourd(visuelVoulu ? r.vignette : r.hd || r.vignette));
        if (!visuelVoulu) {
          envoyer(base + ".jpg", r.hd || r.vignette, f.name, function (e) {
            if (e) { refuser(e); return; }
            poser({ emplacement: base + ".jpg" });
          });
          return;
        }
        envoyer(base + ".jpg", r.vignette, f.name, function (e) {
          if (e) { refuser(e); return; }
          if (!r.hd) { poser({ emplacement: base + ".jpg", visuel: { vignette: base + ".jpg" } }); return; }
          if (lourd(r.hd)) partir(true);
          envoyer(base + "-hd.jpg", r.hd, f.name, function (e2) {
            poser({ emplacement: base + ".jpg", horsHd: !!e2,
              visuel: e2 ? { vignette: base + ".jpg" } : { vignette: base + ".jpg", hd: base + "-hd.jpg" } });
          });
        });
      }
      if (pret) suite(pret); else preparer(suite);
    }

    /* Un original monte tel quel : un film se juge sur ce qui a été monté, un
     * GIF garde son animation, un BAT en PDF est la pièce elle-même. Au-delà
     * du plafond, en démonstration ou hors ligne pour un PDF, il entre par son
     * nom, et l'avis dit pourquoi (parNom). */
    function recevoirOriginal() {
      var pdf = ext === "pdf";
      if (f.size > plafond) { inscrire({ emplacement: "", nonDepose: true, trop: true }); return; }
      if (pdf && !serveur) { inscrire({ emplacement: "" }); return; }
      if (!peutEnvoyer(apres)) return;
      var chemin = ORIGINAUX + l.id + "-" + O.id("f") + "." + ext;
      /* Au-delà de 2 Mo, l'avis de progression de l'envoi dit déjà qu'il part. */
      partir(f.size >= SUIVI_OCTETS);
      envoyer(chemin, f, f.name, function (e) {
        if (e) { repli(e); return; }
        if (pdf) { inscrire({ emplacement: chemin }); return; }
        /* Le fichier arrivé suit la décision prise pendant son envoi avant
         * qu'on en tire une affiche ou une image fixe : joint à une version
         * validée, il n'en a pas besoin, et rien ne part pour rien. */
        revoir();
        if (FILMS[ext]) {
          afficheFilm(function (affiche) {
            inscrire({ emplacement: chemin, visuel: affiche ? { vignette: affiche, review: chemin, original: chemin }
              : { review: chemin, original: chemin } });
          });
          return;
        }
        imageFixe(function (fixe) {
          inscrire({ emplacement: chemin, visuel: fixe ? { vignette: fixe, review: chemin, original: chemin }
            : { vignette: chemin, original: chemin } });
        });
      }, pdf ? "application/pdf" : null);
    }

    /* Un original refusé. Un relais qui ne reçoit pas encore ce format (403 :
     * le GIF, le .mov, tant que La Fusée ne les connaît pas) : on revient à ce
     * qui se faisait avant, le GIF réduit en image fixe comme une photo, le
     * film inscrit par son nom. Trop lourd pour le serveur (413) : son nom
     * entre, avec la taille acceptée. Un PDF refusé entre par son nom, comme
     * avant. Un film que le réseau a coupé ne se juge pas sur son nom : le
     * refus est dit, rien n'entre, et on peut le reposer.
     *
     * Sauf quand c'est le relais qui coupe : La Fusée, tant qu'elle n'accorde
     * pas plus aux originaux, arrête toute requête au bout d'une minute, et
     * répond 503 (ou le navigateur perd la connexion) vers la soixantième
     * seconde ; un proxy d'entrée réglé sur une minute répond 502 ou 504, ou
     * coupe. Réessayer échouerait de même : le film entre par son nom, avec
     * un avis qui ne propose pas de réessayer, et le GIF revient en image
     * fixe, comme pour un format refusé.
     *
     * De même quand le fichier n'arrive qu'en partie (400 TAILLE_DIFFERENTE :
     * le relais en ligne coupe un corps trop lourd pour lui) : le reposer le
     * couperait au même endroit. */
    function repli(e) {
      e.relais = [0, 502, 503, 504].indexOf(e.statut) !== -1 && e.duree >= 55000 && e.duree < 75000;
      /* Un droit qui manque ne se contourne pas : le refus se dit. Un PDF
       * entre par son nom, comme avant. */
      if (droitRefuse(e) && ext !== "pdf") { refuser(e); return; }
      if ((formatRefuse(e) || e.relais || e.tronque) && ext === "gif") { recevoirPhoto(null, { fixe: true }); return; }
      if (ext === "pdf" || formatRefuse(e) || e.statut === 413 || e.relais || e.tronque) {
        inscrire({ emplacement: "", nonDepose: true, erreur: e });
        return;
      }
      refuser(e);
    }

    /* Un film devenu visuel : sa première image devient son affiche, dans les
     * listes, sur la planche et dans le lecteur, au lieu de l'image d'avant.
     * Sans elle (un film que ce navigateur ne lit pas), l'image d'avant reste
     * l'affiche, comme avant ; S5b la tirera côté serveur. */
    function afficheFilm(suite) {
      if (!(etage === "asset" && geste !== "joindre")) { suite(null); return; }
      premiereImage(f, function (b) {
        if (!b) { suite(null); return; }
        var c = "assets/review/livrables/" + l.id + "-" + O.id("f") + ".jpg";
        envoyer(c, b, f.name, function (e) { suite(e ? null : c); });
      });
    }

    /* Un GIF devenu visuel : les listes montrent sa première image, fixe et
     * légère (une vignette de 900 px) ; la revue, le zoom et la comparaison,
     * le GIF lui-même, animé. Sans image fixe (un GIF que le navigateur ne
     * décode pas), le GIF sert aussi de vignette. */
    function imageFixe(suite) {
      if (!(etage === "asset" && geste !== "joindre")) { suite(null); return; }
      ouvrirImage(f, function (img, liberer) {
        if (!img) { suite(null); return; }
        rendre(img, LARGEUR, QUALITE, function (b) {
          liberer();
          if (!b) { suite(null); return; }
          var c = "assets/review/livrables/" + l.id + "-" + O.id("f") + ".jpg";
          envoyer(c, b, f.name, function (e) { suite(e ? null : c); });
        });
      });
    }
  }

  /* L'adresse locale d'un fichier choisi : il se lit sans être recopié.
   * Rien ne part. Null là où le navigateur n'en donne pas. */
  function adresse(f) {
    var url = null;
    try {
      if (typeof Blob !== "undefined" && f instanceof Blob && window.URL && URL.createObjectURL) url = URL.createObjectURL(f);
    } catch (e) { url = null; }
    if (!url) return null;
    return { url: url, liberer: function () { try { URL.revokeObjectURL(url); } catch (e) { /* déjà libérée */ } } };
  }

  /* Le fichier choisi, vu avant de répondre à la question, par son adresse
   * locale, libérée une fois la réponse donnée. */
  function apercu(f, ext) {
    var local = adresse(f);
    if (!local) return null;
    var film = !!FILMS[ext];
    var noeud = film
      ? O.el("video.vsd-media", { src: local.url, muted: "muted", preload: "metadata", playsinline: "playsinline", "aria-hidden": "true" })
      : O.el("img.vsd-media", { src: local.url, alt: "" });
    noeud.addEventListener("error", function () { if (noeud.parentNode) noeud.parentNode.removeChild(noeud); }, { once: true });
    return { noeud: noeud, liberer: local.liberer };
  }

  /* Une preuve qui n'a pas d'adresse : la photo d'un BAT signé, la capture
   * d'un accord reçu par message, le PDF d'un bon de livraison. Elle se range
   * dans assets/review/preuves/, et la base n'en garde que le chemin. Une
   * photo est réduite pour rester lisible sans peser ; un PDF part tel quel.
   * `apres(chemin)` reçoit null quand rien n'a été rangé : le refus est dit. */
  var PREUVES = { jpg: 1, jpeg: 1, png: 1, webp: 1, pdf: 1 };
  function deposerPreuve(f, apres) {
    var ext = extension(f && f.name);
    if (!f || !PREUVES[ext]) {
      AVIS.refus("Joignez une photo, une capture ou un PDF.");
      apres(null); return;
    }
    if (f.size > PLAFOND_PREUVE_MO * 1048576) {
      AVIS.refus(O.typo(cite(f.name) + " pèse " + Math.round(f.size / 1048576) + " Mo. Au-delà de "
        + PLAFOND_PREUVE_MO + " Mo, joignez plutôt son lien."));
      apres(null); return;
    }
    if (!peutEnvoyer(function () { apres(null); })) return;
    var base = "assets/review/preuves/" + O.id("preuve");
    function poser(chemin, corps, type) {
      envoyer(chemin, corps, f.name, function (e) {
        if (e) { AVIS.refus(O.typo(refusEnvoi(e, "Ce fichier", f.name))); apres(null); return; }
        apres(chemin);
      }, type);
    }
    if (ext === "pdf") { poser(base + ".pdf", f, "application/pdf"); return; }
    ouvrirImage(f, function (img, liberer, illisible) {
      if (!img) { AVIS.refus(illisible ? "Fichier illisible." : "Image illisible."); apres(null); return; }
      rendre(img, 1800, QUALITE, function (b) {
        liberer();
        if (!b) { AVIS.refus("Image illisible."); apres(null); return; }
        poser(base + ".jpg", b);
      });
    });
  }

  /* Le sélecteur de fichier, pour un livrable. `type` : l'étage, quand
   * l'écran le connaît ; `accepte`, les fichiers que le sélecteur propose ;
   * `image`, le bouton du visuel (voir accueillir). « Poser un fichier »
   * prend plusieurs fichiers d'un coup : ils se rangent comme un dossier de
   * rendus (lot). Un étage précis, ou le visuel, n'en prend qu'un. */
  function importer(l, apres, type, accepte, image) {
    var entree = document.createElement("input");
    entree.type = "file";
    if (accepte) entree.accept = accepte;
    var plusieurs = !type && !image;
    if (plusieurs) entree.multiple = true;
    entree.addEventListener("change", function () {
      var fs = [].slice.call(entree.files || []);
      if (plusieurs && fs.length > 1) { lot(l, fs, apres); return; }
      accueillir(l, fs[0], apres, false, type, image);
    });
    entree.click();
  }

  /* Plusieurs fichiers d'un coup, choisis ou lâchés sur une pièce : ils se
   * rangent comme un dossier de rendus. Chacun cherche sa pièce dans le
   * projet (apparier) ; ce qui ne ressemble à aucune reste sur celle-ci.
   * L'appariement se montre avant d'être posé (VUE_LIVRAISON.arbitrer) :
   * un artwork rangé sous la mauvaise pièce s'imprime. Sans cet écran, seuls
   * les appariements sûrs quittent la pièce. Là où rien ne peut partir, un
   * lot qui n'a que des fichiers à déposer est refusé d'emblée (refuserLot). */
  function lot(l, fichiers, apres) {
    if (refuserLot(fichiers)) { if (apres) apres(false); return; }
    var p = window.VERSIONS ? VERSIONS.projetDe(l) : null;
    var ls = p ? (p.livrables || []).filter(function (x) { return !x.annule; }) : [];
    if (ls.indexOf(l) === -1) ls.push(l);
    if (p && window.VUE_LIVRAISON && VUE_LIVRAISON.arbitrer) {
      VUE_LIVRAISON.arbitrer(p, ls, fichiers, function () { if (apres) apres(true); }, null, l);
      return;
    }
    poserLot(apparier(ls, fichiers).map(function (r) {
      return { f: r.f, l: r.etat === "sur" && r.l ? r.l : l };
    }), function (bilan) { if (apres) apres(!!(bilan && bilan.faits)); }, l);
  }

  /* Rendre un nœud capable de recevoir un fichier lâché dessus.
   *
   * C'est le raccourci qui rend l'import tenable : on n'ouvre rien, on tire le
   * fichier du Finder sur la carte du livrable. Le nœud le dit en le montrant
   * — sans retour visuel, personne ne devine qu'un dépôt est possible.
   * Plusieurs fichiers lâchés ensemble se rangent comme un lot. */
  function accepterDepot(noeud, l, apres) {
    if (!noeud || !l) return noeud;
    noeud.setAttribute("data-depot", "1");
    noeud.addEventListener("dragover", function (e) {
      e.preventDefault(); e.stopPropagation();
      noeud.classList.add("survol-depot");
    });
    noeud.addEventListener("dragleave", function () { noeud.classList.remove("survol-depot"); });
    noeud.addEventListener("drop", function (e) {
      e.preventDefault(); e.stopPropagation();
      noeud.classList.remove("survol-depot");
      var fs = [].slice.call((e.dataTransfer && e.dataTransfer.files) || []);
      if (fs.length > 1) lot(l, fs, apres);
      else if (fs[0]) accueillir(l, fs[0], apres);
    });
    return noeud;
  }

  /* Le bouton, pour les écrans qui en veulent un. */
  function boutonImport(l, apres, libelle) {
    return O.el("button.b.or", { type: "button",
      onclick: function () { importer(l, apres); } },
      libelle || "Importer un fichier");
  }

  /* ————————————————————— Apparier un lot de fichiers ————————————————————— */

  /* Le geste qui remplace réellement le tableur.
   *
   * Un dossier de rendus arrive : soixante-et-onze fichiers pour cinquante-neuf
   * livrables. Les poser un par un, c'est cinquante-neuf allers-retours, donc
   * c'est ne pas les poser. Mais les poser tout seuls serait pire : deux noms
   * qui se ressemblent ne désignent pas le même produit, et un artwork rangé
   * sous le mauvais SKU s'imprime.
   *
   * On apparie donc, et on MONTRE l'appariement avant de l'exécuter. Trois
   * verdicts, jamais deux : sûr, hésite, aucun. Ce qui hésite se tranche à la
   * main, ce qui ne correspond à rien reste dehors et se voit.
   *
   * Le score n'est pas un pourcentage de lettres communes : « Gold Spaghetti
   * 500 » et « Gold Penne 500 » partagent deux mots sur trois et ne sont pas le
   * même produit. Ce qui distingue, c'est le mot RARE — « penne », « delys »,
   * « 250 ». Chaque mot pèse donc l'inverse de sa fréquence dans le lot : les
   * mots que tout le monde porte ne départagent personne. */

  /* Réglés par la maison, avec leur repli : ce sont des choix de calibration,
   * pas une propriété du métier. */
  var CAL = ((window.MAISON && MAISON.doctrine) || {}).appariement || {};
  var SEUIL = CAL.seuil === undefined ? 0.45 : CAL.seuil;  /* en dessous, on ne propose rien */
  var MARGE = CAL.marge === undefined ? 0.12 : CAL.marge;  /* deux candidats plus proches : on hésite */

  /* Une seule tokenisation dans le produit, celle d'apparier.js. Deux
   * découpages de mots qui divergent d'un caractère font deux scores. */
  function mots(x) { return APPARIER.mots(x); }

  /* Ce sous quoi un livrable se reconnaît : le nom que le tableau annonce
   * d'abord, le nom du livrable ensuite, et son code. Tous comptent — le
   * fichier peut porter l'un ou l'autre. Un KV nommé en clair (« Key visual —
   * Ghana · Orvelle ») se reconnaît encore à « KV_GH_Orvelle_V3.jpg » : sans
   * son code, « GH » ne désignerait plus que l'affiche du même marché, et un
   * artwork rangé sous la mauvaise pièce s'imprime. */
  function formesDe(l) {
    return [mots((l.releve || {}).fichier), mots(l.nom), window.KV && KV.code ? mots(KV.code(l)) : []]
      .filter(function (f) { return f.length; });
  }
  function motsDe(l) {
    var vus = {};
    return [].concat.apply([], formesDe(l)).filter(function (m) {
      if (vus[m]) return false; vus[m] = 1; return true;
    });
  }

  /* Le rapprochement lui-même vit dans apparier.js : c'est du rattachement de
   * noms, pas du traitement d'image, et un second exemplaire divergerait du
   * premier. Ici il reste ce qui est propre aux fichiers — sous quels mots un
   * livrable se reconnaît, et la forme que le reste du module attend. */
  function apparier(livrables, fichiers) {
    var vivants = (livrables || []).filter(function (l) { return !l.annule; });
    /* Chaque nom compte pour lui-même : « KV_GH_Orvelle_V3.jpg » se lit
     * contre « KV · GH · Orvelle » comme avant que le KV s'appelle en clair. */
    var cand = vivants.map(function (l) { return { l: l, mots: motsDe(l), formes: formesDe(l) }; });
    var suj = (fichiers || []).map(function (f) { return { f: f, mots: APPARIER.mots(f.name) }; });

    return APPARIER.rapprocher(cand, suj, { seuil: SEUIL, marge: MARGE })
      .map(function (r) {
        return { f: r.sujet.f, l: r.candidat ? r.candidat.l : null,
          score: r.score, etat: r.etat,
          autres: r.autres.map(function (a) { return { l: a.candidat.l, s: a.s }; }) };
      });
  }

  /* Poser un lot déjà tranché. `couples` = [{f, l}]. Les poses sont
   * séquentielles : le serveur écrit un fichier à la fois, et un compte-rendu
   * faux serait pire que pas de compte-rendu. `ici` : la pièce d'où le lot
   * est parti, quand il vient d'une pièce ; sans elle (la planche), le bilan
   * nomme la pièce de chaque fichier. */
  function poserLot(couples, apres, ici) {
    var faits = 0, refuses = 0, nouvelles = 0, joints = 0, remplaces = [];
    var raisons = [], parNom = [], visuels = {}, pieces = [], entres = [], ecartes = [], poses = [], revus = [];
    function titreDe(l) { return dePiece(nomDe(l)); }
    function liste(noms) { return noms.map(cite).join(", "); }
    var reste = (couples || []).filter(function (c) { return c.f && c.l; });

    /* En démonstration, rien n'est enregistré : le bilan le dit d'abord, sur
     * un ton neutre, puis ce que chaque fichier serait devenu, et pourquoi
     * un visuel ne se dépose pas. */
    function bilanDemo() {
      return "Démonstration : rien n'est enregistré."
        + (entres.length ? " " + liste(entres) + (entres.length > 1 ? " seraient notés" : " serait noté") + " au dossier"
          + (ecartes.length ? " ;" : ".") : "")
        + (ecartes.length ? " " + liste(ecartes) + (ecartes.length > 1 ? " ne se déposent" : " ne se dépose")
          + " pas ici, les visuels de la démonstration sont fictifs." : "");
    }

    /* Le bilan dit aussi ce que le lot a fait des pièces déjà soumises :
     * lesquelles passent à la version suivante, quels fichiers ne sont que
     * joints à une version validée, sans changer son visuel, et quels
     * visuels ont été remplacés sur une version qui attend sa décision.
     * L'avis final remplace les refus dits en chemin : il en garde donc la
     * raison, nomme ce qui n'est noté que par son nom, et, quand deux
     * fichiers sont allés sur la même pièce, celui qui en est devenu le
     * visuel. Une version jugée pendant l'envoi se dit, avec ce que le
     * fichier en a suivi.
     *
     * Ce qui n'est noté que par son nom n'est pas compté « au dossier » : le
     * fichier n'y est pas. Le bilan ne se dit alors pas en vert, comme pour
     * un fichier déposé seul.
     *
     * Il reste à l'écran jusqu'à ce qu'on le ferme, une phrase par ligne :
     * il arrive à la fin d'un envoi qui peut durer des minutes, quand on ne
     * regarde plus l'écran, et c'est lui qui nomme les visuels remplacés. */
    function suivant() {
      if (!reste.length) {
        DEPOT.enregistrer();
        var resultat = { faits: faits, refuses: refuses, nouvelles: nouvelles, joints: joints, remplaces: remplaces.length,
          nonDeposes: parNom.length };
        if (demonstration()) {
          AVIS.poser(O.typo(bilanDemo()), "neutre", 9000);
          if (apres) apres(resultat);
          return;
        }
        var deposes = faits - parNom.length, dit = [];
        if (deposes || refuses || !parNom.length) {
          dit.push(deposes + (deposes > 1 ? " fichiers sont" : " fichier est") + " au dossier"
            + (refuses > 1 ? ", " + refuses + " ont été refusés — ils restent à poser"
              : refuses ? ", 1 a été refusé — il reste à poser" : "") + ".");
        }
        if (raisons.length) dit.push(raisons.join(" "));
        var dernierRemplace = {};
        remplaces.forEach(function (r) { dernierRemplace[r.l.id] = r; });
        var remplacesVus = remplaces.filter(function (r) { return dernierRemplace[r.l.id] === r; });
        var multiples = pieces.filter(function (id) {
          return visuels[id].noms.length > 1 && !(remplacesVus.length <= 2 && dernierRemplace[id]);
        });
        var nommes = {};
        multiples.forEach(function (id) { nommes[id] = 1; });
        if (remplacesVus.length <= 2) remplacesVus.forEach(function (r) { nommes[r.l.id] = 1; });
        /* Où sont allés les fichiers : la pièce dont un fichier devient le
         * visuel ou la version suivante, celle d'un fichier joint à une
         * version validée, d'un BAT déposé (non signé : c'est un autre que
         * celui qui a pu l'être), d'un fichier noté sans le fichier, avec le
         * plafond qui l'a arrêté, et celle où un fichier est allé sans en
         * changer le visuel quand ce n'est pas la pièce d'où part le lot.
         * Ce qui se nomme plus bas (un visuel remplacé sur une version en
         * attente, deux visuels sur une pièce) ne se redit pas ici. Au-delà
         * de trois pièces, la planche de livraison les montre. */
        var lieux = [], parLieu = {};
        function lieu(l) {
          var z = parLieu[l.id];
          if (!z) { z = parLieu[l.id] = { l: l, version: null, visuel: null, joints: [], numero: null, bat: [], noms: [], notes: [] }; lieux.push(z); }
          return z;
        }
        poses.forEach(function (x) {
          var i = x.issue || {}, ailleurs = !ici || x.l.id !== ici.id;
          if (x.note) { lieu(x.l).notes.push(x.note); return; }
          if (i.geste === "remplacer" || (i.visuel && nommes[x.l.id])) return;
          if (i.version) { lieu(x.l).version = { nom: x.nom, n: i.version }; return; }
          if (i.visuel) { lieu(x.l).visuel = x.nom; return; }
          if (i.geste === "joindre") { var z = lieu(x.l); z.joints.push(x.nom); z.numero = i.numero || z.numero; return; }
          if (i.etage === "bat") { lieu(x.l).bat.push(x.nom); return; }
          if (ailleurs) lieu(x.l).noms.push(x.nom);
        });
        var versionsNommees = 0, jointsNommes = 0, notesNommees = lieux.length <= 3;
        if (parNom.length && !notesNommees) dit.push(parNom.join(", ") + (parNom.length > 1 ? " sont notés sans le fichier." : " est noté sans le fichier."));
        if (lieux.length > 3) dit.push(lieux.length + " pièces changent : " + (ici ? "voyez la planche de livraison." : "la planche de livraison les montre."));
        else lieux.forEach(function (z) {
          var t = [], de = titreDe(z.l);
          if (z.version) { versionsNommees++; t.push(cite(z.version.nom) + " devient la\u00a0V" + z.version.n + " " + de); }
          if (z.visuel) t.push(cite(z.visuel) + " devient le visuel " + de);
          if (z.joints.length) {
            jointsNommes += z.joints.length;
            t.push(liste(z.joints) + (z.joints.length > 1 ? " sont joints" : " est joint") + " à la\u00a0V" + (z.numero || 1) + " validée "
              + de + ", sans en changer le visuel");
          }
          if (z.bat.length) t.push(liste(z.bat) + (z.bat.length > 1 ? " vont" : " va") + " au BAT " + de + (z.bat.length > 1 ? ", non signés" : ", non signé"));
          if (z.noms.length) t.push(liste(z.noms) + (z.noms.length > 1 ? " vont" : " va") + " au dossier " + de);
          if (z.notes.length) t.push(z.notes.join(", ") + (z.notes.length > 1 ? " sont notés" : " est noté") + " au dossier " + de + ", sans le fichier");
          dit.push(t.join(" ; ") + ".");
        });
        var autresVersions = nouvelles - versionsNommees;
        if (autresVersions) dit.push((autresVersions > 1 ? autresVersions + (versionsNommees ? " autres pièces passent" : " pièces passent")
          : versionsNommees ? "1 autre pièce passe" : "1 pièce passe") + " à la version suivante.");
        var autresJoints = joints - jointsNommes;
        if (autresJoints) dit.push((autresJoints > 1 ? autresJoints + " fichiers sont joints" : "1 fichier est joint") + " à une version validée, sans en changer le visuel.");
        /* Un visuel remplacé sur une version qui attend sa décision se nomme,
         * comme pour un fichier déposé seul ; au-delà de deux, il se compte.
         * Deux fichiers du lot sur la même pièce : seul le dernier en reste
         * le visuel, et c'est lui qui se nomme ; l'autre reste parmi ses
         * fichiers (plus bas), sans se dire remplaçant. */
        if (remplacesVus.length > 2) dit.push(remplacesVus.length + " visuels sont remplacés sur des versions en attente de décision.");
        else remplacesVus.forEach(function (r) {
          var autres = visuels[r.l.id] ? visuels[r.l.id].noms.filter(function (n) { return n !== r.nom; }).map(cite) : [];
          dit.push(cite(r.nom) + " remplace le visuel de la\u00a0V" + r.numero + " " + titreDe(r.l) + ", toujours en attente de décision"
            + (autres.length ? " ; " + autres.join(", ") + (autres.length > 1 ? " restent" : " reste") + " parmi ses fichiers." : "."));
        });
        multiples.forEach(function (id) {
          var v = visuels[id], noms = v.noms.map(cite), dernier = noms.pop();
          dit.push(dernier + " devient le visuel " + titreDe(v.l) + " ; "
            + noms.join(", ") + (noms.length > 1 ? " restent" : " reste") + " parmi ses fichiers.");
        });
        /* Une version jugée pendant l'envoi : ce qui s'est passé, et ce que
         * le fichier en a suivi, comme l'avis d'un dépôt seul. */
        revus.forEach(function (t) { dit.push(t); });
        var texte = O.typo(dit.join("\n"));
        if (parNom.length) AVIS.poser(texte, "neutre", 0, "bilan"); else AVIS.fait(texte, 0, "bilan");
        if (apres) apres(resultat);
        return;
      }
      var c = reste.shift();
      accueillir(c.l, c.f, function (ok, issue) {
        var i = ok && issue ? issue : {};
        if (ok) faits++; else refuses++;
        (ok ? entres : ecartes).push(c.f.name);
        if (!ok && issue && issue.raison && raisons.indexOf(issue.raison) === -1) raisons.push(issue.raison);
        if (ok && i.nonDepose) {
          var note = cite(c.f.name) + (i.pourquoi ? " (" + i.pourquoi + ")" : "");
          parNom.push(note);
          poses.push({ nom: c.f.name, l: c.l, issue: i, note: note });
        }
        /* Jugée pendant l'envoi : le fichier se dit avec la décision, et ne
         * se compte pas une seconde fois parmi les autres. */
        else if (ok && i.pendant) revus.push(i.pendant);
        else if (ok) {
          poses.push({ nom: c.f.name, l: c.l, issue: i });
          if (i.visuel) {
            if (!visuels[c.l.id]) { visuels[c.l.id] = { l: c.l, noms: [] }; pieces.push(c.l.id); }
            visuels[c.l.id].noms.push(c.f.name);
          }
          if (i.version) nouvelles++;
          else if (i.geste === "joindre") joints++;
          else if (i.geste === "remplacer") remplaces.push({ nom: c.f.name, numero: i.remplace || c.l.version || 1, l: c.l });
        }
        suivant();
      }, true);
    }
    suivant();
  }

  /* ————————————————————— Ce qui pèse encore ————————————————————— */

  /* Ce que les vignettes coûtent au dépôt — c'est-à-dire ce qu'il en reste en
   * base64. Une vignette rangée en fichier ne pèse plus que son chemin, et
   * n'a plus à être comptée. Le nombre qui compte est donc celui du reliquat. */
  function poids() {
    var n = 0;
    var restantes = 0;
    parcourir(DEPOT.tout(), function (v) {
      if (estFichier(v)) return;
      restantes++;
      n += v.length;
    });
    return { ko: Math.round(n / 1024), restantes: restantes };
  }

  /* Toutes les valeurs de vignette du dépôt, où qu'elles soient rangées —
   * livrables, mockups, pistes, packs, éléments de marque, moodboard. Les compter
   * à la main par collection, c'est en oublier une à chaque nouvel objet. */
  function parcourir(racine, quand) {
    var vus = [];
    (function marche(o) {
      if (!o || typeof o !== "object" || vus.indexOf(o) !== -1) return;
      vus.push(o);
      if (Array.isArray(o)) { o.forEach(marche); return; }
      Object.keys(o).forEach(function (k) {
        var v = o[k];
        if (k === "vignette" && typeof v === "string" && v) quand(v, o);
        else marche(v);
      });
    })(racine);
  }

  return { choisir: choisir, ranger: ranger, poser: poser, estFichier: estFichier,
    estVideo: estVideo, source: source, hd: hd, media: media,
    vignette: vignette, bouton: bouton, poids: poids, parcourir: parcourir,
    importer: importer, accueillir: accueillir, accepterDepot: accepterDepot, deposerPreuve: deposerPreuve,
    boutonImport: boutonImport, proche: proche, extension: extension,
    apparier: apparier, poserLot: poserLot, lot: lot, refuserLot: refuserLot, peutEtreVisuel: peutEtreVisuel,
    mots: mots, plafondMo: plafondMo, cite: cite, enRoute: enRoute, nomDe: nomDe };
})();
