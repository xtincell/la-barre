/* outils.js — construction d'éléments, dates, formatage.
 * Aucun cadriciel. Le texte passe toujours par textContent.
 */

window.O = (function () {
  function el(selecteur, attributs) {
    var parties = String(selecteur).split(".");
    var balise = parties.shift() || "div";
    var noeud = document.createElement(balise);
    if (parties.length) noeud.className = parties.join(" ");

    var debut = 1;
    if (attributs && typeof attributs === "object" && !(attributs instanceof Node) && !Array.isArray(attributs)) {
      debut = 2;
      Object.keys(attributs).forEach(function (cle) {
        var v = attributs[cle];
        if (v === null || v === undefined || v === false) return;
        if (cle === "style" && typeof v === "object") {
          Object.keys(v).forEach(function (p) { noeud.style.setProperty(p, v[p]); });
        } else if (cle.slice(0, 2) === "on" && typeof v === "function") {
          noeud.addEventListener(cle.slice(2), v);
        } else {
          /* Une image en ligne vient du proxy compressé ; en local, de l'original. */
          if ((cle === "src" || cle === "poster") && window.DISQUE) v = DISQUE.src(v);
          noeud.setAttribute(cle, v === true ? "" : v);
        }
      });
    }
    for (var i = debut; i < arguments.length; i++) ajouter(noeud, arguments[i]);
    return noeud;
  }

  function ajouter(parent, enfant) {
    if (enfant === null || enfant === undefined || enfant === false) return;
    if (Array.isArray(enfant)) { enfant.forEach(function (e) { ajouter(parent, e); }); return; }
    if (enfant instanceof Node) { parent.appendChild(enfant); return; }
    parent.appendChild(document.createTextNode(String(enfant)));
  }

  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }

  /* ————————————————————— Le mouvement, et rien de plus —————————————————————
   *
   * Trois moments seulement, tous liés à une décision : le verdict rendu, le
   * blocage résolu, le renvoi parti. Rien au survol, rien à l'arrivée d'un
   * écran. Le mouvement dit « c'est enregistré » — il ne décore pas.
   *
   * Le plafond du produit est de vingt secondes par geste. Une animation s'y
   * prend : aucune ne dépasse 220 ms, et le bloc prefers-reduced-motion de
   * base.css les ramène toutes à 1 ms si le système le demande. */

  var BOUGE = !window.matchMedia
    || !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Faire sortir un nœud, puis rendre la suite. Si l'animation n'a pas lieu —
   * réglage système, nœud détaché, navigateur sans animationend — on appelle
   * quand même : un geste ne doit jamais dépendre d'une décoration. */
  function sortir(noeud, apres) {
    if (!noeud || !BOUGE || !noeud.parentNode) { if (apres) apres(); return; }
    var fait = false;
    function fini() { if (fait) return; fait = true; if (apres) apres(); }
    /* La classe d'arrivée peut encore être là — animationend ne se déclenche
     * pas si le nœud a été remplacé entre-temps. Les deux animations
     * cohabitaient alors, et c'est l'arrivée qui gagnait : la carte ne
     * sortait jamais. */
    noeud.classList.remove("s-arrive");
    noeud.addEventListener("animationend", fini, { once: true });
    setTimeout(fini, 260);
    noeud.classList.add("s-sort");
  }

  /* Poser la classe d'arrivée sur le remplaçant. Elle se retire seule : sans
   * ça, un nœud réanimerait à chaque re-rendu. */
  function arrive(noeud, retard) {
    if (!noeud || !BOUGE) return noeud;
    if (retard) noeud.style.animationDelay = retard + "ms";
    noeud.classList.add("s-arrive");
    function net() { noeud.classList.remove("s-arrive"); noeud.style.animationDelay = ""; }
    noeud.addEventListener("animationend", net, { once: true });
    /* Filet : un nœud jamais peint — onglet en arrière-plan, rendu annulé —
     * ne recevra pas animationend et garderait sa classe pour toujours. */
    setTimeout(net, 400);
    return noeud;
  }

  /* Un blocage vit à quatre endroits à la fois — le rail, la carte du dossier,
   * la charge, la file. Quand il tombe, il tombe partout en même temps :
   * c'est ce qui rend la résolution croyable. */
  function resoudrePartout(cle, apres) {
    var noeuds = document.querySelectorAll('[data-blocage="' + cle + '"]');
    if (!noeuds.length || !BOUGE) { if (apres) apres(); return; }
    for (var i = 0; i < noeuds.length; i++) noeuds[i].classList.add("s-resolu");
    setTimeout(function () { if (apres) apres(); }, 220);
  }

  /* ————— Dates ————— */

  function auj() { return new Date(); }

  /* Sans argument, c'est aujourd'hui — appelé à vide, `new Date(undefined)`
   * rendait une date invalide qui se propageait en NaN. */
  function jour(d) {
    var x = d === undefined || d === null ? auj() : (d instanceof Date ? d : new Date(d));
    return x.getFullYear() + "-" + p2(x.getMonth() + 1) + "-" + p2(x.getDate());
  }

  function p2(n) { return n < 10 ? "0" + n : String(n); }

  var MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

  /* « 1er déc. », « 24 oct. ». `annee` : l'année s'ajoute quand elle n'est
   * pas celle d'aujourd'hui (« 24 oct. 2025 ») — pour l'historique d'une
   * pièce, qui peut remonter loin ; « toujours », même quand elle l'est.
   * Le jour, le mois et l'année ne se séparent pas en fin de ligne. */
  function joli(d, annee) {
    if (!d) return "—";
    var x = d instanceof Date ? d : new Date(d);
    if (isNaN(x)) return String(d);
    var j = x.getDate();
    return (j === 1 ? "1er" : j) + "\u00a0" + MOIS[x.getMonth()]
      + (annee === "toujours" || (annee && x.getFullYear() !== auj().getFullYear()) ? "\u00a0" + x.getFullYear() : "");
  }

  /* La typographie française d'un texte, saisi ou écrit par l'outil : une
   * espace insécable avant « : ; ? ! » et à l'intérieur des guillemets, pour
   * qu'aucune ligne ne commence par « : » ni par « ? ». Là où il n'y a pas
   * d'espace (« 12:30 », une adresse), rien ne change. */
  function typo(t) {
    if (t === null || t === undefined) return t;
    return String(t).replace(/[ \t]+([:;?!»])/g, "\u00a0$1").replace(/«[ \t]+/g, "«\u00a0");
  }

  /* La typographie d'un texte montré (typo), avec ses noms de fichiers cités
   * tenus d'un bloc : « kv-gh-variante-B.jpg » passe entier à la ligne
   * suivante au lieu de se couper sur un trait d'union, et ne se coupe que
   * s'il est plus long qu'elle (.nom-cite). La virgule ou le point qui le
   * suit tient avec lui : « a.jpg », « b.jpg » ne laissait pas sa virgule
   * seule en tête de ligne. Le texte copié garde ses traits d'union. Rend le
   * texte, ou une liste de textes et de nœuds pour el. */
  var NOM_CITE = /(«\u00a0[^\s«»]+\.[A-Za-z0-9]{2,5}\u00a0»[,.]?)/;
  function typoNoms(t) {
    var s = typo(t);
    if (typeof s !== "string") return s;
    var parts = s.split(NOM_CITE);
    if (parts.length === 1) return s;
    return parts.map(function (x, i) { return i % 2 ? el("span.nom-cite", {}, x) : x; })
      .filter(function (x) { return x !== ""; });
  }

  function jolieHeure(d) {
    if (!d) return "";
    var x = d instanceof Date ? d : new Date(d);
    return p2(x.getHours()) + ":" + p2(x.getMinutes());
  }

  /* Nombre de jours entiers depuis une date. */
  function depuis(d) {
    if (!d) return 0;
    var x = d instanceof Date ? d : new Date(d);
    return Math.max(0, Math.floor((auj() - x) / 86400000));
  }

  function ancien(d) {
    var n = depuis(d);
    if (n === 0) return "aujourd'hui";
    if (n === 1) return "1 jour";
    return n + " jours";
  }

  /* Numéro de semaine ISO, pour la frise. */
  /* Une date de calendrier se lit d'un coup d'œil : le jour et le mois, sans
   * l'année qu'on connaît déjà. « jeu 10 sept » se repère dans une colonne ;
   * « 10 septembre 2026 » se lit. */
  var JOURS = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];
  var MOIS_COURT = ["janv", "févr", "mars", "avr", "mai", "juin",
    "juil", "août", "sept", "oct", "nov", "déc"];

  function jourCourt(d) {
    if (!d) return "";
    var x = new Date(d);
    if (isNaN(x)) return String(d);
    return JOURS[x.getDay()] + " " + x.getDate() + " " + MOIS_COURT[x.getMonth()];
  }

  function semaine(d) {
    var x = new Date(d instanceof Date ? d.getTime() : new Date(d).getTime());
    x.setHours(0, 0, 0, 0);
    x.setDate(x.getDate() + 3 - ((x.getDay() + 6) % 7));
    var premier = new Date(x.getFullYear(), 0, 4);
    return 1 + Math.round(((x - premier) / 86400000 - 3 + ((premier.getDay() + 6) % 7)) / 7);
  }

  /* ————— Divers ————— */

  function id(prefixe) {
    return prefixe + "-" + Math.random().toString(36).slice(2, 8);
  }

  /* Des caractères tirés au hasard, en base 36 — pour un identifiant qui doit
   * rester unique entre postes (identifiantUnique). Le hasard vient de crypto,
   * que tout navigateur fournit, même hors connexion sécurisée ; Math.random
   * n'est pris qu'à défaut. Un octet au-delà de 251 est rejeté : 252 = 7 × 36,
   * et chaque caractère garde la même chance. On ne tire que ce qui manque :
   * aucun octet accepté n'est jeté. */
  function aleatoire(n) {
    var c = window.crypto, sur = !!c && typeof c.getRandomValues === "function", s = "";
    while (s.length < n) {
      var octets = new Uint8Array(n - s.length);
      if (sur) c.getRandomValues(octets);
      else for (var i = 0; i < octets.length; i++) octets[i] = Math.floor(Math.random() * 256);
      for (var j = 0; j < octets.length; j++) if (octets[j] < 252) s += (octets[j] % 36).toString(36);
    }
    return s;
  }

  /* ————— Un identifiant unique entre postes —————
   *
   * Plusieurs postes écrivent dans la même base de référence, chacun sans voir
   * ce que les autres tirent. Un objet dont l'identifiant doit tenir entre
   * postes — une décision, un projet, un livrable — porte donc le code du poste
   * qui l'a tiré et douze caractères au hasard : PRO-k3f9-0a1b2c3d4e5f. Deux
   * postes ne se rencontrent que si leurs codes et leurs douze caractères
   * (36¹², environ 4,7 × 10¹⁸) tombent ensemble.
   *
   * Le code du poste est tiré une fois et gardé dans ce navigateur, sous
   * `la-barre-poste`. Deux onglets du même navigateur le partagent ; leurs douze
   * caractères les séparent. La démonstration n'écrit rien dans le navigateur :
   * son code vit le temps de la page. */
  var CLE_POSTE = "la-barre-poste", CODE_POSTE = 4, ALEA = 12, codeDuPoste = null;

  /* Au-delà de ce nombre de tirages pris, quelque chose d'autre est cassé — le
   * hasard ou la base — et on rend la main plutôt que d'écraser. */
  var TIRAGES = 64;

  function codePoste() {
    if (codeDuPoste) return codeDuPoste;
    var demo = !!(window.DEPOT && typeof DEPOT.estDemonstration === "function" && DEPOT.estDemonstration()), lu = null;
    if (!demo) { try { lu = window.localStorage.getItem(CLE_POSTE); } catch (e) { lu = null; } }
    if (typeof lu === "string" && /^[0-9a-z]{4}$/.test(lu)) return (codeDuPoste = lu);
    codeDuPoste = aleatoire(CODE_POSTE);
    if (!demo) { try { window.localStorage.setItem(CLE_POSTE, codeDuPoste); } catch (e) { /* gardé en mémoire */ } }
    return codeDuPoste;
  }

  /* Le préfixe de l'objet, le code de ce poste, douze caractères ; `pris` dit
   * si un identifiant est déjà porté. Rend null après TIRAGES tirages pris :
   * à l'appelant de refuser dans ses mots. */
  function identifiantUnique(prefixe, pris) {
    for (var i = 0; i < TIRAGES; i++) {
      var id = prefixe + "-" + codePoste() + "-" + aleatoire(ALEA);
      if (!pris || !pris(id)) return id;
    }
    return null;
  }

  /* ————— La référence humaine d'un dossier —————
   *
   * MT-0043 après MT-0042 : la référence suivante d'un préfixe, libre parmi
   * `prises` (un ensemble de références). Seules comptent celles de la forme
   * exacte PRÉFIXE-nombre ; une autre forme (XC-012, ORV-2026-01) ne décale
   * rien. Le numéro garde quatre chiffres au moins. C'est servir.mjs qui
   * l'attribue, au premier enregistrement, dans la base de référence ; le poste
   * ne s'en sert que sans base de référence (navigateur seul, démonstration),
   * où sa base est la référence. Les deux textes disent la même règle, et
   * tests/references.test.mjs vérifie qu'ils rendent le même numéro. */
  var PREFIXE_REFERENCE = /^[A-Za-z][A-Za-z0-9]{0,11}$/;
  function referenceSuivante(prefixe, prises) {
    if (!PREFIXE_REFERENCE.test(prefixe)) throw new Error("Préfixe de référence illisible : « " + prefixe + " ».");
    var motif = new RegExp("^" + prefixe + "-(\\d+)$"), max = 0;
    prises.forEach(function (r) { var m = motif.exec(r); if (m && Number(m[1]) > max) max = Number(m[1]); });
    for (var n = max + 1; ; n++) {
      var ref = prefixe + "-" + String(n).padStart(4, "0");
      if (!prises.has(ref)) return ref;
    }
  }

  function poste(cle) {
    var t = null;
    MAISON.postes.forEach(function (p) { if (p.cle === cle) t = p; });
    return t || { cle: cle, nom: cle, court: cle, couleur: "var(--clair-terne)" };
  }

  function jeton(cleP, texte) {
    var p = poste(cleP);
    /* La couleur du poste identifie : elle tient la pastille, jamais le fond
     * sous le texte (du sombre sur ces couleurs tombait à 2,12:1). */
    return el("span.jeton", { style: { "--poste": p.couleur } }, texte || p.court);
  }

  /* Recherche insensible aux accents et à la casse. */
  function normalise(s) {
    return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  /* Un montant se lit par tranches. « 4350000 » ne se lit pas, « 4 350 000 » si. */
  function milliers(n) {
    return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
  }

  /* Un jour et demi s'écrit « 1,5 » en français, et « 2 » quand c'est deux. */
  function decimal(n) {
    var v = Math.round((Number(n) || 0) * 10) / 10;
    return (v % 1 ? v.toFixed(1).replace(".", ",") : String(v));
  }

  /* « 1 visuel manquant », « 3 visuels manquants », « 0 visuel ». Le pluriel
   * se donne quand il n'ajoute pas seulement un s (« cheval », « chevaux »). */
  function pluriel(n, singulier, plurielForme) {
    var nombre = Number(n) || 0;
    return nombre + " " + (Math.abs(nombre) >= 2 ? (plurielForme || singulier + "s") : singulier);
  }

  /* Clore une phrase sans doubler le point d'une abréviation : « le 3 oct. »,
   * pas « le 3 oct.. » ; « le 3 mai. ». */
  function finir(t) { t = String(t); return /[.!?…]$/.test(t) ? t : t + "."; }

  function contient(paille, aiguille) {
    return normalise(paille).indexOf(normalise(aiguille)) !== -1;
  }

  /* Une langue se stocke en code et se lit en toutes lettres. */
  function langue(code) {
    if (!code) return "";
    return (MAISON.langues || {})[code] || code;
  }

  return {
    el: el, vider: vider, sortir: sortir, arrive: arrive,
    resoudrePartout: resoudrePartout, jour: jour, joli: joli, typo: typo, typoNoms: typoNoms, jolieHeure: jolieHeure,
    depuis: depuis, ancien: ancien, semaine: semaine, auj: auj, jourCourt: jourCourt,
    id: id, aleatoire: aleatoire, codePoste: codePoste, identifiantUnique: identifiantUnique, TIRAGES: TIRAGES,
    referenceSuivante: referenceSuivante, PREFIXE_REFERENCE: PREFIXE_REFERENCE,
    poste: poste, jeton: jeton, normalise: normalise, contient: contient,
    milliers: milliers, decimal: decimal, pluriel: pluriel, finir: finir,
    langue: langue,
  };
})();
