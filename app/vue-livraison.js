/* vue-livraison.js — la planche de livraison.
 *
 * Pourquoi elle n'existait pas, et pourquoi il fallait forcer le workflow.
 *
 * Le produit modélise une DESCENDANCE : une idée, des pistes, un KV maître,
 * puis N adaptations qui en découlent. Un seul point d'origine, beaucoup
 * d'enfants. Toutes les vues de planche sont construites là-dessus —
 * `vue-planche.js` groupe par KV maître, et sans maître elle n'a rien à
 * montrer.
 *
 * Or la mise à jour d'un parc a la forme INVERSE : N origines qui existent
 * déjà, et UNE règle qu'on applique à toutes. Cinquante-neuf films
 * d'emballage, dix-sept familles de SKU, un code-barres et un QR à poser
 * partout. Il n'y a pas d'idée à concevoir, donc l'étage Concevoir reste vide
 * à jamais et la chaîne annonce « rien ne part » pour toujours. Il n'y a pas
 * de maître, donc les cinquante-neuf tombent dans un unique bloc « Sans
 * master ». Et ce qui se décide UNE FOIS PAR FAMILLE — où va le code-barres,
 * sur quoi pointe le QR, à quelle taille — n'a nulle part où vivre : il se
 * ressaisit cinquante-neuf fois, ou il ne se saisit pas.
 *
 * Cette planche répond aux trois :
 *
 *   elle groupe par FAMILLE, le niveau qui existe déjà dans les données
 *   (marqueId, volet) et qu'aucun écran n'employait ;
 *   elle ne demande ni idée ni maître — une case est due, elle est pleine ou
 *   elle est vide ;
 *   et elle porte le geste de livraison : on tire le dossier de rendus
 *   dessus, chaque fichier trouve sa case, et ce qui hésite se tranche
 *   à la main plutôt que de se ranger tout seul sous le mauvais SKU.
 *
 * La planche se lit d'une seule façon : tout, les trous compris. Ce qui se
 * montre au client vit dans la rubrique Présentation du dossier ; une bascule
 * « Livraison | Présentation » ici doublait cet onglet sur le même écran.
 */

window.VUE_LIVRAISON = (function () {
  var el = O.el;

  /* Imprimer la planche, c'est l'imprimer entière : une grande famille
   * repliée n'aurait donné que son en-tête. Elles s'ouvrent le temps de
   * l'impression, puis reprennent l'état où on les avait laissées. Les deux
   * écouteurs se posent au premier affichage, jamais au chargement. */
  var impression = false;
  function preparerImpression() {
    if (impression || !window.addEventListener) return;
    impression = true;
    window.addEventListener("beforeprint", function () {
      document.querySelectorAll("details.plv-f:not([open])").forEach(function (d) {
        d.setAttribute("data-plv-imprime", ""); d.open = true;
      });
    });
    window.addEventListener("afterprint", function () {
      document.querySelectorAll("details.plv-f[data-plv-imprime]").forEach(function (d) {
        d.removeAttribute("data-plv-imprime"); d.open = false;
      });
    });
  }

  function rendre(p, rafraichir) {
    preparerImpression();
    var ls = (p.livrables || []).filter(function (l) { return !l.annule; });
    var familles = grouper(p, ls);
    var pleins = ls.filter(function (l) { return !!l.vignette; });

    var noeud = el("div.plv", {},
      el("header.pj-travail-entete", {}, el("h2", {}, "Planche de livraison"),
        el("button.b.or", { type: "button", onclick: function () { choisirLot(p, ls, rafraichir); } },
          "Déposer un dossier de rendus")),
      tete(p, ls, pleins, rafraichir),
      !familles.length
        ? el("p.rien", {}, "Aucun livrable à ce dossier. La planche se remplit "
            + "quand les livrables existent — elle ne les invente pas.")
        : el("div.plv-familles", {}, familles.map(function (f, i) {
            return famille(p, f, rafraichir, i);
          })),
      el("details.pj-procedure.pj-detail", { "data-pj-detail": "livraison-controles" },
        el("summary", {}, "Contrôles et suivi de la remise"),
        el("div.pj-procedure-corps", {}, bande(ls, pleins, familles),
          window.REMISE && ls.length ? REMISE.suiviLot(p, ls, rafraichir) : null))
    );

    /* Le dossier entier se lâche sur la planche. C'est le geste qui remplace
     * le tableur : soixante-et-onze fichiers d'un coup, et chacun trouve sa
     * case — ou se déclare perdu, ce qui vaut mieux que de se ranger au
     * hasard. */
    return zoneDepot(noeud, p, ls, rafraichir);
  }

  /* ————————————————————— La recevabilité ————————————————————— */

  function bande(ls, pleins, familles) {
    var manquants = ls.length - pleins.length;
    var sansQui = ls.filter(function (l) { return !l.responsable; }).length;
    var ment = ls.filter(function (l) {
      return (l.releve || {}).ecart === "annonce-sans-fichier"; }).length;

    var controles = [
      { quoi: "Chaque case porte son visuel", ok: manquants === 0, poids: 5,
        cout: manquants + (manquants > 1 ? " cases sont vides" : " case est vide")
          + " : il n'y a pas de planche à montrer, seulement une liste de promesses" },
      { quoi: "Le tableau dit vrai", ok: ment === 0, poids: 5,
        cout: ment + (ment > 1 ? " livraisons sont annoncées faites" : " livraison est annoncée faite")
          + " et rien n'est au dossier — l'écart se découvre à l'impression" },
      { quoi: "Chaque livrable a un responsable", ok: sansQui === 0, poids: 3,
        cout: sansQui + " sans porteur : personne n'est en défaut le jour où ça n'avance pas" },
      { quoi: "Les familles sont identifiées", ok: familles.length > 0, poids: 2,
        cout: "sans famille, la planche est une liste de cinquante-neuf lignes à plat" },
    ];

    return UI.recevabilite("Préparation de la planche", controles);
  }

  function tete(p, ls, pleins, rafraichir) {
    return el("div.plv-tete", {},
      el("div.plv-t", {},
        el("span.plv-n", {}, pleins.length + " / " + ls.length),
        el("span.plv-q", {}, pleins.length === ls.length
          ? "La planche est complète — elle se montre telle quelle."
          : O.pluriel(ls.length - pleins.length, "visuel manquant", "visuels manquants") + ". "
            + "Glissez le dossier des rendus n'importe où sur la planche.")));
  }

  /* ————————————————————— Les familles ————————————————————— */

  /* Le niveau que le produit avait dans ses données et nulle part à l'écran.
   * Une famille de SKU est ce sur quoi une décision technique se prend une
   * fois : la place du code-barres, la cible du QR, le gabarit d'exé. */
  function grouper(p, ls) {
    var par = {};
    var ordre = [];
    ls.forEach(function (l) {
      var cle = l.marqueId || l.voletId || "sans";
      if (!par[cle]) {
        var mq = l.marqueId ? DEPOT.trouve("marques", l.marqueId) : null;
        var vo = (p.volets || []).filter(function (v) { return v.id === l.voletId; })[0];
        par[cle] = { cle: cle, nom: mq ? mq.nom : vo ? vo.nom : "Sans famille",
          volet: vo ? vo.nom : null, ls: [] };
        ordre.push(par[cle]);
      }
      par[cle].ls.push(l);
    });
    ordre.sort(function (a, b) { return b.ls.length - a.ls.length; });
    return ordre;
  }

  function famille(p, f, rafraichir, i) {
    var pleins = f.ls.filter(function (l) { return !!l.vignette; });

    /* Une famille se replie : cent quatre-vingt-neuf cases à plat faisaient
     * onze mille pixels. On ouvre la première, et toute famille assez courte
     * pour se lire d'un coup. */
    var noeud = el("details.plv-f", { open: (i === 0 || f.ls.length <= 24) ? "" : null },
      el("summary.plvf-tete", {},
        el("h3", {}, f.nom),
        f.volet ? el("span.plvf-v", {}, f.volet) : null,
        el("span.plvf-n", {}, pleins.length + " / " + f.ls.length)),
      el("div.plvf-mur", {}, f.ls.map(function (l) {
        return case_(p, l, rafraichir);
      })));

    /* Une famille aussi accepte un lot : c'est le dossier d'une marque qu'on
     * reçoit, rarement les cinquante-neuf d'un coup. */
    return zoneDepot(noeud, p, f.ls, rafraichir, f.nom);
  }

  /* ————————————————————— Une case ————————————————————— */

  function case_(p, l, rafraichir) {
    var t = TRACE.de(l);
    var recu = window.REMISE && REMISE.preuveCourante(p, l);
    var suivi = window.REMISE && REMISE.etatPiece(l);
    var noeud = el("button.plvc" + (l.vignette ? ".pleine" : ".vide")
      + (t.cle === "trace" ? ".tracee" : ""), {
      type: "button", title: l.nom,
      onclick: function () { VUE_LIVRABLE.ouvrir(p, l, rafraichir); } },
      IMAGE.vignette(l, "planche"),
      el("span.plvc-bas", {},
        el("span.plvc-n", {}, window.KV && KV.titre ? KV.titre(l) : l.nom),
        el("span.plvc-m", {}, [
          "V" + (l.version || 1),
          (l.fichiers || []).length ? O.pluriel(l.fichiers.length, "fichier") : null,
          recu ? "Remise justifiée" : suivi && suivi.cle !== "validation" ? suivi.nom : null,
          l.responsable ? null : "sans responsable",
        ].filter(Boolean).join(" · "))));

    return IMAGE.accepterDepot(noeud, l, rafraichir);
  }

  /* ————————————————————— Le dépôt d'un lot ————————————————————— */

  function zoneDepot(noeud, p, ls, rafraichir, ou) {
    noeud.addEventListener("dragover", function (e) {
      e.preventDefault(); noeud.classList.add("survol-lot");
    });
    noeud.addEventListener("dragleave", function (e) {
      if (e.target === noeud) noeud.classList.remove("survol-lot");
    });
    noeud.addEventListener("drop", function (e) {
      noeud.classList.remove("survol-lot");
      var fs = e.dataTransfer && e.dataTransfer.files;
      if (!fs || !fs.length) return;
      /* Un seul fichier lâché sur une case précise : c'est la case qui gagne,
       * elle a déjà traité l'évènement. */
      if (e.defaultPrevented) return;
      e.preventDefault(); e.stopPropagation();
      arbitrer(p, ls, [].slice.call(fs), rafraichir, ou);
    });
    return noeud;
  }

  function choisirLot(p, ls, rafraichir) {
    var entree = document.createElement("input");
    entree.type = "file"; entree.multiple = true;
    entree.addEventListener("change", function () {
      if (entree.files.length) arbitrer(p, ls, [].slice.call(entree.files), rafraichir);
    });
    entree.click();
  }

  /* ————————————————————— L'arbitrage, avant la pose ————————————————————— */

  /* Rien ne se pose sans être montré d'abord.
   *
   * Un appariement automatique qui se trompe range un fichier sur la mauvaise
   * pièce, et cette erreur-là part à l'impression. La bannière le dit avec les
   * mots d'une campagne (une pièce, un fichier), et chaque ligne dit d'un
   * fichier qu'il est « reconnu », pas son « appariement sûr ». On affiche donc ce qui va se passer,
   * ligne par ligne, on laisse trancher ce qui hésite, et on ne pose que ce
   * qui est décidé. Ce qui ne correspond à rien reste dehors, visible.
   *
   * `ici` : la pièce où les fichiers ont été choisis ou lâchés (IMAGE.lot).
   * Ce qui ne ressemble à aucune pièce y reste, au lieu de rester dehors :
   * c'est là qu'on l'a déposé, ce n'est pas une erreur, et rien ne se dit en
   * rouge. Une pièce porte partout le nom que montre sa carte. */
  function arbitrer(p, ls, fichiers, rafraichir, ou, ici) {
    /* Là où rien ne peut partir, le refus vient seul, sans apparier. */
    if (IMAGE.refuserLot && IMAGE.refuserLot(fichiers)) return;
    var r = IMAGE.apparier(ls, fichiers);
    var choix = {};
    r.forEach(function (x, i) { choix[i] = x.l ? x.l.id : ici ? ici.id : ""; });
    /* Le nom d'une pièce suit la règle des avis et du bilan (IMAGE.nomDe) :
     * il ne passe jamais à la ligne avant son tiret ni son point médian. */
    function nomDe(l) { return IMAGE.nomDe ? IMAGE.nomDe(l) : window.KV && KV.titre ? KV.titre(l) : l.nom; }
    var cite = IMAGE.cite || function (x) { return "«\u00a0" + x + "\u00a0»"; };
    var nomIci = ici ? nomDe(ici) : "";
    var visuel = IMAGE.peutEtreVisuel || function () { return false; };

    /* Deux fichiers qui vont à la même pièce n'hésitent pas entre deux cases :
     * ils se disputent son visuel. Le mieux placé la garde (apparier), l'autre
     * le dit ; posés dans l'ordre de la liste, le dernier en devient le visuel.
     * Ce n'est un doublon que si les deux peuvent devenir le visuel : un KV et
     * sa maquette en PDF sur la même pièce, c'est le cas normal, et le PDF
     * garde sa vraie hésitation, s'il en a une. */
    function premierSur(x, i) {
      if (!x.l || x.etat !== "hesite" || !visuel(x.f)) return null;
      return r.filter(function (y, j) { return j !== i && y.l === x.l && visuel(y.f); })[0] || null;
    }
    var meme = r.map(premierSur);

    /* Ce que deviennent deux visuels posés sur la même pièce. Sur une version
     * validée, aucun ne devient le visuel : les deux y sont joints
     * (VERSIONS.choix, la réponse d'un lot posé sans question). */
    function choixDe(l) { return window.VERSIONS && VERSIONS.choix ? VERSIONS.choix(l) : null; }
    function issueDouble(l) {
      var c = choixDe(l);
      return c && c.action === "demander" && c.parDefaut === "joindre"
        ? " ; sa\u00a0V" + c.numero + " est validée : tous deux y sont joints, sans changer son visuel"
        : c && c.action === "demander" && c.parDefaut === "remplacer"
        ? " : le dernier de la liste remplacera le visuel de sa\u00a0V" + c.numero + ", en attente de décision ; l'autre reste dans ses fichiers"
        : " : le dernier de la liste en devient le visuel, l'autre reste dans ses fichiers";
    }

    /* Un visuel reconnu de sa pièce, dont la version attend sa décision avec
     * le sien : posé sans question, il le remplace (VERSIONS.choix), et la
     * ligne le dit avant qu'on valide, comme le bilan après. Pas quand un
     * autre visuel du lot, plus bas dans la liste, vise la même pièce : c'est
     * lui qui en restera le visuel, et sa ligne le dit. */
    function issueSure(x, i) {
      var c = visuel(x.f) ? choixDe(x.l) : null;
      if (!c || c.action !== "demander" || c.parDefaut !== "remplacer") return "";
      if (r.some(function (y, j) { return j > i && y.l === x.l && visuel(y.f); })) return "";
      return " : remplacera le visuel de la\u00a0V" + c.numero + ", en attente de décision";
    }

    var surs = r.filter(function (x) { return x.etat === "sur"; }).length;
    var doubles = meme.filter(Boolean).length;
    var hesite = r.filter(function (x) { return x.etat === "hesite"; }).length - doubles;
    var aucun = r.filter(function (x) { return x.etat === "aucun"; }).length;

    function options(x) {
      var sel = el("select", {});
      sel.appendChild(el("option", { value: "" }, "— ne pas poser ce fichier —"));
      /* Les candidats plausibles d'abord, puis tout le reste : on ne cache
       * jamais une case, on la range plus bas. */
      var vus = {};
      x.autres.forEach(function (a) {
        vus[a.l.id] = 1;
        sel.appendChild(el("option", { value: a.l.id },
          nomDe(a.l) + "  ·  " + Math.round(a.s * 100) + " %"));
      });
      ls.forEach(function (l) {
        if (vus[l.id]) return;
        sel.appendChild(el("option", { value: l.id }, nomDe(l)));
      });
      return sel;
    }

    var lignes = r.map(function (x, i) {
      var sel = options(x);
      sel.value = choix[i];
      sel.addEventListener("change", function () { choix[i] = sel.value; });
      var autre = meme[i];
      var reste = x.etat === "aucun" && ici;
      return el("div.arb-l." + (reste ? "reste" : x.etat), {},
        el("div.arb-f", {},
          el("span.arb-fn", {}, x.f.name),
          el("span.arb-e", {}, (O.typoNoms || O.typo)(x.etat === "sur" ? "reconnu" + issueSure(x, i)
            : autre ? "même pièce que " + cite(autre.f.name) + issueDouble(x.l)
            : x.etat === "hesite" ? "deux cases se valent — tranchez"
            : reste ? "ne ressemble à aucune autre pièce : reste sur " + cite(nomIci)
            : "ne correspond à aucune case"))),
        el("div.arb-c", {}, sel));
    });

    PANNEAU.sur("Déposer " + fichiers.length + (fichiers.length > 1 ? " fichiers" : " fichier"),
      (ou ? ou + " · " : "") + p.nom, el("div", {},
      UI.banniere(aucun && !ici ? "rouge" : "", O.typo(
        surs + (surs > 1 ? " fichiers trouvent leur case" : " fichier trouve sa case")
        + (hesite ? ", " + hesite + (hesite > 1 ? " hésitent" : " hésite") + " entre deux — le nom ne suffit pas à trancher" : "")
        + (doubles ? ", " + doubles + (doubles > 1 ? " vont" : " va") + " sur une pièce qu'un autre fichier du lot vise aussi" : "")
        + (aucun ? (ici ? ", " + aucun + (aucun > 1 ? " ne ressemblent" : " ne ressemble") + " à aucune autre pièce et "
            + (aucun > 1 ? "restent" : "reste") + " sur " + cite(nomIci)
            : ", " + aucun + (aucun > 1 ? " ne correspondent à rien et resteront dehors" : " ne correspond à rien et restera dehors")) : "")
        + ".  Rien n'est posé tant que vous n'avez pas validé : un fichier rangé sur la "
        + "mauvaise pièce peut partir à l'impression.")),

      el("div.arb", {}, lignes),

      el("div.form-actions", {},
        el("button.b.or", { type: "button", onclick: function () {
          var couples = [];
          r.forEach(function (x, i) {
            var id = choix[i];
            if (!id) return;
            var l = ls.filter(function (y) { return y.id === id; })[0];
            if (l) couples.push({ f: x.f, l: l });
          });
          if (!couples.length) {
            AVIS.refus("Aucun fichier n'est apparié : il n'y a rien à poser.");
            return;
          }
          PANNEAU.fermerSur();
          /* Le journal garde le nom tel qu'il est écrit, sans les espaces
           * insécables de l'écran. */
          DEPOT.tracer("fichier", "livraison", p.id,
            O.pluriel(couples.length, "fichier") + (couples.length > 1 ? " posés" : " posé")
            + (ici ? " depuis la pièce " + cite(window.KV && KV.titre ? KV.titre(ici) : ici.nom) : " depuis la planche"));
          IMAGE.poserLot(couples, function () { rafraichir(); }, ici);
        } }, "Poser ce qui est apparié"),
        el("button.b.nu", { type: "button", onclick: PANNEAU.fermerSur }, "Annuler"))
    ));
  }

  return { rendre: rendre, arbitrer: arbitrer };
})();
