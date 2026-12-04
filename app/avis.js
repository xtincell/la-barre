/* avis.js — dire quelque chose sans arrêter la main.
 *
 * `alert()` bloque la page, se fait bloquer par certains contextes, et casse
 * le geste en cours. Or ce qu'on a à dire est presque toujours un refus poli —
 * « ce champ est vide », « cette image est trop lourde ». Ça se lit, ça ne
 * s'interrompt pas.
 *
 * Un seul cas garde une interruption : la perte de données. Là, on veut être
 * arrêté.
 */

window.AVIS = (function () {
  var el = O.el;
  var pile = null;

  function zone() {
    if (pile && pile.parentNode) return pile;
    pile = el("div.avis-pile");
    document.body.appendChild(pile);
    return pile;
  }

  /* Le texte d'un avis suit la typographie française, comme le reste de
   * l'outil : une espace insécable avant « : ; ? ! » et dans les guillemets.
   * À 390 px, « : la pièce a changé depuis » commençait une ligne de l'avis
   * grave. Un nom de fichier cité ne se coupe pas sur un trait d'union
   * (O.typoNoms). */
  function dit(texte) {
    if (typeof texte !== "string") return texte;
    return O.typoNoms ? O.typoNoms(texte) : O.typo(texte);
  }

  /* Une durée de 0 : l'avis reste jusqu'à ce qu'on le ferme, comme pour
   * action(). Un avis grave (« Ce navigateur est plein : vos gestes ne
   * s'enregistrent plus ») ne s'efface plus au bout de cinq secondes.
   * `classe` : sa forme, posée avant qu'il ne se mesure (« bilan », une
   * phrase par ligne). */
  function poser(texte, ton, duree, classe) {
    var n = el("div.avis." + (ton || "neutre") + (classe ? "." + classe : ""), {},
      el("span.avis-t", {}, dit(texte)),
      el("button.avis-x", { type: "button", "aria-label": "Fermer", onclick: function () { retirer(n); } }, "✕"));
    return empiler(n, duree === 0 ? 0 : duree || 5200);
  }

  /* Les avis graves ont leur propre colonne, en tête de la pile. Sur
   * téléphone, elle se tient en haut de l'écran : deux avis graves s'y
   * empilent au lieu de se recouvrir, et la page descend d'autant pour que le
   * titre et « ← Retour » restent visibles. */
  function graves() {
    var z = zone(), g = z.querySelector(".avis-graves");
    if (!g) { g = el("div.avis-graves"); z.insertBefore(g, z.firstChild); }
    return g;
  }
  var TELEPHONE = "(max-width: 800px)";
  function telephone() { return !!(window.matchMedia && matchMedia(TELEPHONE).matches); }
  function decaler() {
    var g = pile && pile.querySelector(".avis-graves");
    var haut = g && g.children.length && telephone();
    var h = haut ? Math.ceil(g.getBoundingClientRect().height) + 14 : 0;
    document.body.style.paddingTop = haut ? h + "px" : "";
    /* La comparaison et la question « Nouveau fichier », qui passent devant
     * les autres avis, descendent sous ceux-ci : leur titre et leur croix
     * restent visibles (revue-remise.css). */
    if (haut) document.body.style.setProperty("--avis-graves", "calc(" + h + "px + env(safe-area-inset-top, 0px))");
    else document.body.style.removeProperty("--avis-graves");
    /* Sans cela, le navigateur garderait la page où elle était (ancrage du
     * défilement) et l'avis recouvrirait encore le titre. */
    document.body.style.overflowAnchor = haut ? "none" : "";
  }

  /* Sur un téléphone, un avis qui reste (le suivi d'un envoi, une attente,
   * le bilan d'un lot) se tient en bas de l'écran, sur ce qui s'y trouve :
   * les boutons de la revue, « Valider » et « Demander des modifs », pendant
   * tout l'envoi d'un film. La page réserve sa hauteur sous son contenu, pour
   * que le dernier bouton se fasse défiler au-dessus de lui, et ce que le
   * clavier ou un lien amène à l'écran s'arrête au-dessus de lui aussi. La
   * mesure se reprend à chaque avis posé, récrit ou retiré. */
  var rembourrage = null;
  function reserver() {
    var b = document.body, r = document.documentElement;
    if (!b || !b.style || !r || !r.style) return;
    var restent = pile ? [].some.call(pile.children, function (x) { return x.classList && x.classList.contains("reste"); }) : false;
    var h = restent && telephone() && pile.getBoundingClientRect ? Math.ceil(pile.getBoundingClientRect().height) + 8 : 0;
    b.style.paddingBottom = h ? h + "px" : "";
    if (!h) { r.style.scrollPaddingBottom = ""; rembourrage = null; return; }
    if (rembourrage === null) {
      r.style.scrollPaddingBottom = "";
      rembourrage = window.getComputedStyle ? parseFloat(getComputedStyle(r).scrollPaddingBottom) || 0 : 0;
    }
    r.style.scrollPaddingBottom = (rembourrage + h) + "px";
  }

  function empiler(n, duree) {
    var z = zone(), grave = n.classList.contains("grave"), cible = grave ? graves() : z;
    if (duree === 0 && !grave) n.classList.add("reste");
    cible.appendChild(n);
    /* Une pile qui s'allonge indéfiniment devient un mur : trois au plus,
     * de chaque sorte. Le suivi d'un envoi en cours, ou l'attente d'un
     * travail qui n'est pas fini, n'en sort pas. */
    var autres = [].filter.call(cible.children, function (x) {
      return !x.classList.contains("avis-graves") && !x.classList.contains("suivi") && !x.classList.contains("attente");
    });
    while (autres.length > 3) cible.removeChild(autres.shift());
    if (grave) decaler(); else reserver();
    if (duree !== 0) setTimeout(function () { retirer(n); }, duree);
    return n;
  }

  /* Un geste qu'on peut encore reprendre : le texte, et un bouton (« Annuler »)
   * qui appelle `quand`. L'avis reste le temps donné, celui pendant lequel le
   * geste peut se reprendre ; le fermer ne reprend rien. */
  function action(texte, libelle, quand, duree) {
    var n = el("div.avis.action", { role: "status" },
      el("span.avis-t", {}, dit(texte)),
      el("button.avis-a", { type: "button", onclick: function () { retirer(n); if (quand) quand(); } }, libelle || "Annuler"),
      el("button.avis-x", { type: "button", "aria-label": "Fermer", onclick: function () { retirer(n); } }, "✕"));
    return empiler(n, duree === 0 ? 0 : duree || 8000);
  }

  /* Un travail qui prend du temps — une photo lourde qu'on réduit, un film
   * qu'on envoie : il se dit dès qu'il commence, et reste jusqu'à ce que
   * celui qui l'a lancé le retire (retirer). */
  function attente(texte) {
    var n = el("div.avis.attente", { role: "status" },
      el("span.avis-t", {}, dit(texte)),
      el("button.avis-x", { type: "button", "aria-label": "Fermer", onclick: function () { retirer(n); } }, "✕"));
    return empiler(n, 0);
  }

  /* Ce qui suit un geste encore en cours (l'envoi d'un film de 150 Mo, qui
   * met des minutes) : il reste jusqu'à ce que le geste le retire, sans
   * minuterie, et les autres avis ne le poussent pas hors de la pile. Son
   * texte se récrit (redire) sans toucher à ce que le geste y a ajouté, la
   * barre d'un envoi. */
  function suivi(texte) {
    var n = el("div.avis.neutre.suivi", { role: "status" },
      el("span.avis-t", {}, el("span.avis-l", {}, dit(texte))),
      el("button.avis-x", { type: "button", "aria-label": "Fermer", onclick: function () { retirer(n); } }, "✕"));
    return empiler(n, 0);
  }
  function redire(n, texte) {
    var l = n && n.querySelector ? n.querySelector(".avis-l") : null;
    if (!l) return false;
    [].slice.call(l.childNodes).forEach(function (c) { l.removeChild(c); });
    [].slice.call(el("span", {}, dit(texte)).childNodes).forEach(function (c) { l.appendChild(c); });
    reserver();
    return true;
  }

  function retirer(n) {
    if (n && n.parentNode) n.parentNode.removeChild(n);
    if (n && n.classList && n.classList.contains("grave")) decaler();
    else reserver();
  }

  /* Un refus corrigé ne reste pas à l'écran : un nouveau refus, ou ce qui a
   * réussi, remplace les refus précédents au lieu de s'empiler sur eux. */
  function oublierRefus() {
    if (!pile) return;
    [].slice.call(pile.children).forEach(function (n) {
      if (n.classList && n.classList.contains("refus")) retirer(n);
    });
  }

  function refus(texte) { oublierRefus(); return poser(texte, "refus"); }
  /* `duree` 0 : un bilan qui reste jusqu'à ce qu'on le ferme. */
  function fait(texte, duree, classe) { oublierRefus(); return poser(texte, "fait", duree, classe); }
  function grave(texte) { return poser(texte, "grave", 0); }

  /* `reserver` : à rappeler quand un avis change de hauteur sans être
   * récrit (la barre ajoutée sous un suivi). */
  return { poser: poser, action: action, attente: attente, suivi: suivi, redire: redire, refus: refus, fait: fait, grave: grave, retirer: retirer,
    reserver: reserver };
})();
