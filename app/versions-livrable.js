/* versions-livrable.js — les versions d'une pièce, empilées.
 *
 * Déposer la V2 ne doit rien effacer de la V1. Jusqu'ici, le fichier déposé
 * remplaçait le visuel de la pièce, et la version qu'on archivait n'en gardait
 * qu'une case cochée (« avaitVisuel ») : le DC ne pouvait plus vérifier que la
 * correction demandée avait été faite. Chaque version garde maintenant son
 * visuel, à côté de sa décision.
 *
 * Rien de nouveau à la racine de la base : la version porte un champ de plus,
 * `visuel` ({vignette, review, hd, original, type, pages}), facultatif. Une
 * version écrite avant ce module se relit telle quelle : son visuel se
 * retrouve, quand il le peut, dans une fermeture qui l'a gardé ou dans le
 * fichier posé pendant qu'elle courait, d'après sa date ; sinon l'écran dit
 * qu'il n'a pas été conservé.
 *
 * Deux façons d'écrire une version coexistent, et toutes deux se lisent ici :
 * la soumission ({n, soumis_le, verdict}), qui attend une décision, et la
 * fermeture que VERSION.ouvrir écrit ({n, close_le, origine, motif, etat}).
 *
 * Aucun effet au chargement : rien ne se lit ni ne s'écrit avant qu'un écran
 * ne l'appelle.
 */

window.VERSIONS = (function () {

  /* ————————————————————— Lire ————————————————————— */

  function nombre(v) {
    var n = Number(v && (v.n || v.numero));
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }

  function entrees(l) {
    return (l && Array.isArray(l.versions) ? l.versions : []).filter(function (v) { return v && typeof v === "object"; });
  }

  function fermee(v) { return !!(v && v.close_le); }

  /* La version en cours : celle que la pièce porte. Une fermeture dit que sa
   * version est finie : celle d'après est donc au moins en cours. */
  function numero(l) {
    var n = Number(l && l.version) || 1;
    entrees(l).forEach(function (v) {
      var k = nombre(v);
      if (k && fermee(v) && k + 1 > n) n = k + 1;
    });
    return n;
  }

  /* La version soumise et en attente ou jugée, comme REMISE.versionCourante :
   * la dernière inscrite, pas une fermeture, et celle que la pièce porte. */
  function courante(l) {
    var vs = entrees(l), v = vs[vs.length - 1], n = nombre(v);
    return n && !fermee(v) && Number((l && l.version) || n) === n ? { numero: n, objet: v } : null;
  }

  function de(l, n) {
    return entrees(l).filter(function (v) { return nombre(v) === Number(n); });
  }

  /* Les numéros connus, du plus ancien au plus récent. */
  function numeros(l) {
    var vus = {};
    entrees(l).forEach(function (v) { var n = nombre(v); if (n) vus[n] = true; });
    vus[numero(l)] = true;
    return Object.keys(vus).map(Number).sort(function (a, b) { return a - b; });
  }

  /* La décision d'une version : la dernière écrite sur elle. */
  function decisionDe(l, n) {
    var vs = de(l, n).filter(function (v) { return v.verdict; });
    return vs[vs.length - 1] || null;
  }

  /* ————————————————————— Le visuel d'une version ————————————————————— */

  var CHAMPS = ["vignette", "review", "hd", "original", "type", "pages"];

  function estVideo(chemin) {
    if (window.IMAGE && IMAGE.estVideo) return IMAGE.estVideo(chemin);
    return /\.(mp4|mov|webm|m4v)(\?|$)/i.test(String(chemin || ""));
  }

  function source(o) {
    if (!o) return null;
    if (window.IMAGE && IMAGE.source) return IMAGE.source(o);
    return o.review || o.vignette || null;
  }

  /* Un visuel : ses chemins. `aGarder` écarte une image restée en base64 dans
   * la base : on la montre, on ne la recopie pas dans chaque version. */
  function normaliser(o, aGarder) {
    if (!o || typeof o !== "object") return null;
    var v = {};
    CHAMPS.forEach(function (k) {
      if (o[k] === undefined || o[k] === null || o[k] === "") return;
      if (aGarder && typeof o[k] === "string" && o[k].slice(0, 5) === "data:") return;
      v[k] = o[k];
    });
    var s = source(v);
    if (!s) return null;
    if (!v.type) v.type = estVideo(s) ? "video" : "image";
    return v;
  }
  /* Le visuel que la pièce montre maintenant. Le type se déduit du fichier,
   * jamais d'un champ de la pièce qui porterait ce nom. */
  function dePiece(l, aGarder) {
    if (!l) return null;
    return normaliser({ vignette: l.vignette, review: l.review, hd: l.hd, original: l.original, pages: l.pages }, aGarder);
  }
  function vivant(l) { return dePiece(l, false); }
  function garder(l) { return dePiece(l, true); }

  /* Ce qu'une version garde du visuel de la pièce. Une image restée en
   * base64 ne se recopie pas : la version le note, pour dire plus tard que
   * son visuel n'a pas été conservé, et pas qu'elle n'en avait aucun. */
  function aGarder(l) {
    var g = garder(l);
    if (g) return g;
    return vivant(l) ? { nonGarde: true } : null;
  }

  /* Une version écrite par ce module a dit ce qu'elle montrait. */
  function aDit(e) { return Object.prototype.hasOwnProperty.call(e, "visuel"); }
  function nonGarde(e) { return !!(e.visuel && e.visuel.nonGarde); }

  function cle(v) { return v ? source(v) : null; }

  /* Le visuel qu'une entrée a gardé : celui que ce module y a écrit, qui fait
   * foi ; sinon celui de l'état archivé par une fermeture (VERSION.ouvrir
   * garde maintenant ses chemins, et l'archive complète les a toujours eus).
   * Cet état n'est qu'une photo de la pièce au moment de la fermeture : il
   * ne compte pas quand les dates le contredisent (posteApres). Un visuel
   * gardé sans preuve de date le dit (`deduit`) : il se montre, mais rien ne
   * s'affirme d'après lui (« Même visuel que la V1 »). */
  function visuelEntree(e, l) {
    if (!e) return null;
    if (aDit(e)) {
      var dit = normaliser(e.visuel);
      if (dit && e.visuel.deduit) dit.deduit = true;
      return dit;
    }
    var v = normaliser(e.etat);
    return v && l && posteApres(l, nombre(e), v) ? null : v;
  }

  /* ————————————————————— Quand une version a couru ————————————————————— */

  /* Un fichier posé avant ce module porte le numéro que la pièce avait au
   * moment du dépôt, pas celui de la version qu'il a fait voir : le fichier
   * de la V2 se posait quand la pièce était encore en V1, avant « Soumettre
   * une version ». Son numéro ne suffit donc pas ; sa date, si.
   *
   * Une version court de la fin de la précédente (sa décision, ou sa
   * fermeture quand elle vient après) jusqu'à sa propre décision, ou sa
   * fermeture ; la version en cours, sans décision, court encore. Sans date
   * sûre, on ne sait pas, et on ne devine pas : mieux vaut « visuel non
   * conservé » que l'image d'une autre version. */
  function temps(x) {
    var t = x ? Date.parse(x) : NaN;
    return isFinite(t) ? t : null;
  }

  function fin(l, k) {
    var d = decisionDe(l, k);
    if (d) return temps(d.juge_le);
    var f = de(l, k).filter(fermee).pop();
    if (f) return temps(f.close_le);
    return k === numero(l) ? Infinity : null;
  }

  function depart(l, k) {
    var avant = numeros(l).filter(function (x) { return x < k; });
    if (!avant.length) return -Infinity;
    var j = avant[avant.length - 1], d = decisionDe(l, j), bornes = [];
    if (d) bornes.push(temps(d.juge_le));
    de(l, j).filter(fermee).forEach(function (f) { bornes.push(temps(f.close_le)); });
    if (!bornes.length || bornes.indexOf(null) !== -1) return null;
    return Math.max.apply(null, bornes);
  }

  /* La version qu'un fichier a fait voir : celle qui courait quand il a été
   * posé, si son numéro ne la contredit pas (le sien, ou celui de la version
   * d'avant, pour un fichier posé avant la soumission). Sinon null. */
  function versionDuFichier(l, f) {
    var t = temps(f && f.quand);
    if (t === null) return null;
    var nums = numeros(l), etiquette = Number((f && f.version) || 1);
    for (var i = 0; i < nums.length; i++) {
      var k = nums[i], a = depart(l, k), b = fin(l, k);
      if (a === null || b === null || !(t > a && t <= b)) continue;
      return etiquette <= k && etiquette >= (i ? nums[i - 1] : k) ? k : null;
    }
    return null;
  }

  /* Le fichier posé pendant que la version courait, que La Barre sert et qui
   * se regarde : c'est là que se retrouve le visuel d'une version écrite
   * avant ce module. Chaque dépôt avait son propre chemin, et le fichier est
   * resté. Le dernier posé est celui qui a été regardé. */
  var SERVI = /^assets\/review\/[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\/[A-Za-z0-9_.-]+\.(jpe?g|png|webp|gif|mp4|webm|mov|m4v)$/i;
  function fichierDe(l, n) {
    var f = ((l && l.fichiers) || []).filter(function (x) {
      return x && x.type === "asset" && SERVI.test(String(x.emplacement || "")) && String(x.emplacement).indexOf("..") === -1
        && versionDuFichier(l, x) === Number(n);
    }).sort(function (a, b) { return temps(a.quand) - temps(b.quand); }).pop();
    if (!f) return null;
    return normaliser(estVideo(f.emplacement) ? { review: f.emplacement } : { vignette: f.emplacement });
  }

  /* Le fichier déposé qui porte ce visuel, s'il est au dossier. */
  function fichierDu(l, v) {
    if (!v) return null;
    return ((l && l.fichiers) || []).filter(function (x) {
      return x && x.emplacement && (x.emplacement === v.vignette || x.emplacement === v.review);
    }).pop() || null;
  }

  /* Un visuel posé après la décision de la version n n'est pas le sien :
   * dans l'ancien flux, le fichier corrigé de la V2 se posait pendant que la
   * pièce était encore en V1, après « Modifs demandées » et avant
   * « Soumettre une version ». Il ne s'écrit donc pas sur la V1, et l'état
   * qu'une fermeture a photographié ensuite ne le lui donne pas. Sans date
   * sûre (aucun fichier au dossier, aucune date de décision), rien ne le
   * contredit. */
  function posteApres(l, n, v) {
    var d = decisionDe(l, n), b = d ? temps(d.juge_le) : null;
    var f = b === null ? null : fichierDu(l, v), t = f ? temps(f.quand) : null;
    return t !== null && t > b;
  }

  /* La version n a reçu ce visuel : une de ses entrées l'a écrit comme le
   * sien. C'est le cas d'une version validée sans visuel qui reçoit le
   * fichier qui arrive, même posé après sa décision (suivre). */
  function recu(l, n, v) {
    var c = cle(normaliser(v));
    return !!c && de(l, n).some(function (e) { var x = aDit(e) && normaliser(e.visuel); return !!x && cle(x) === c; });
  }

  /* Un visuel dont le dossier dit la date : posé par un dépôt, pas par
   * l'ancien bouton du visuel, qui l'écrivait dans vignettes/ sans
   * l'inscrire au dossier. */
  function date(l, v) {
    var f = fichierDu(l, v);
    return f ? temps(f.quand) : null;
  }

  /* Ce que la version en cours garde au moment où elle se fige. Pas encore
   * jugée, le visuel affiché est le sien. Jugée, il ne l'est que s'il a été
   * posé avant sa décision : un fichier daté d'après est celui de la
   * suivante, et elle garde alors le fichier posé pendant qu'elle courait,
   * ou rien. Un visuel sans date ne prouve rien : le fichier daté posé
   * pendant qu'elle courait passe devant lui. Sans ce fichier, la version le
   * garde en le disant déduit (`deduit`) quand il va quitter la pièce (un
   * nouveau visuel arrive, ou elle se ferme : c'est presque toujours le
   * sien), et ne garde rien quand il reste à la pièce pour la version
   * suivante (`passe` : soumise sans nouveau fichier, la suivante le
   * montrera ; c'est l'ancien flux, où le fichier corrigé se posait avant
   * « Soumettre une version »). */
  function propreA(l, n, g, passe) {
    if (g.nonGarde || !decisionDe(l, n)) return g;
    if (posteApres(l, n, g)) return fichierDe(l, n);
    if (date(l, g) !== null) return g;
    var f = fichierDe(l, n);
    if (f) return f;
    return passe ? null : Object.assign({}, g, { deduit: true });
  }

  /* La version qui a apporté le visuel que la pièce montre, quand on la
   * sait : celle que la date de son fichier désigne, ou la plus ancienne qui
   * l'a gardé. Sinon null : un numéro seul ne désigne rien. */
  function proprietaire(l) {
    var v = vivant(l);
    if (!v) return null;
    var c = cle(v);
    var f = fichierDu(l, v);
    var k = f ? versionDuFichier(l, f) : null;
    if (k !== null) return k;
    var n = null;
    entrees(l).forEach(function (e) {
      var m = nombre(e), g = visuelEntree(e, l);
      if (m && g && cle(g) === c && (n === null || m < n)) n = m;
    });
    return n;
  }

  /* Le jour où cette base a commencé à garder le visuel de chaque version :
   * la première soumission qui en porte un. Avant, seul le dernier l'était. */
  function debut() {
    if (!window.DEPOT || !DEPOT.liste) return null;
    var premier = null;
    DEPOT.liste("projets").forEach(function (p) {
      (p.livrables || []).forEach(function (l) {
        entrees(l).forEach(function (e) {
          if (!Object.prototype.hasOwnProperty.call(e, "visuel") || (e.visuel && e.visuel.garde_le)) return;
          var t = Date.parse(e.soumis_le || e.close_le);
          if (isFinite(t) && (premier === null || t < premier)) premier = t;
        });
      });
    });
    return premier === null ? null : new Date(premier).toISOString();
  }

  /* Le visuel de la version n, ou ce qu'on peut en dire.
   *
   * La version en cours montre le visuel de la pièce, sauf quand elle a déjà
   * sa décision et que ce visuel a été posé après elle, sans qu'elle l'ait
   * reçu (une version validée sans visuel reçoit celui qui arrive) : c'est
   * l'ancien flux, où le fichier corrigé de la V2 se posait pendant la V1,
   * avant « Soumettre une version ». Elle montre alors le fichier posé
   * pendant qu'elle courait, ou dit que le sien n'a pas été conservé ; et
   * `attend` donne le numéro que le fichier posé après prendra. */
  function visuelDe(l, n) {
    var cur = numero(l);
    n = n === undefined || n === null || n === "" ? cur : Number(n);
    var es = de(l, n);
    var recente = es.some(aDit), perdu = es.some(nonGarde);
    if (n === cur) {
      var v = vivant(l);
      if (v && (recu(l, n, v) || !posteApres(l, n, v))) return v;
      if (v) return Object.assign(fichierDe(l, n) || { absent: true, numero: n, conserve: false, nonGarde: false, avant: null },
        { attend: prochain(l) });
    } else {
      /* Ce que ce module a écrit passe avant la photo d'une fermeture ; de
       * chaque sorte, la plus récente d'abord. */
      var gardes = es.filter(aDit).reverse().concat(es.filter(function (e) { return !aDit(e); }).reverse());
      for (var i = 0; i < gardes.length; i++) {
        var g = visuelEntree(gardes[i], l);
        if (g) return g;
      }
      /* Une version écrite par ce module a dit ce qu'elle montrait : rien ne
       * se cherche ailleurs. Une plus ancienne se retrouve par les dates : le
       * fichier posé pendant qu'elle courait ; ou le visuel actuel, quand son
       * fichier date d'elle ou d'avant elle (il n'a pas changé depuis). */
      if (!recente) {
        var f = fichierDe(l, n);
        if (f) return f;
        var o = proprietaire(l);
        if (o !== null && o <= n) return vivant(l);
      }
    }
    /* Rien à montrer. Une version écrite depuis ce module dit qu'elle n'avait
     * pas de visuel, ou que le sien n'était pas un fichier ; une plus
     * ancienne, qu'il n'a pas été conservé. */
    return { absent: true, numero: n, conserve: (recente && !perdu) || n === cur, nonGarde: perdu && n !== cur,
      avant: recente || n === cur ? null : debut() };
  }

  /* L'année se dit toujours : « avant le 24 oct. » à côté d'une version de
   * l'an passé se lirait comme une date de cette année-là. */
  function texteAbsent(x) {
    if (!x || !x.absent) return "";
    if (x.attend) return "Visuel non conservé\u00a0: le fichier posé après la décision attend de devenir la\u00a0V" + x.attend + ".";
    if (x.nonGarde) return "Visuel non conservé\u00a0: il n'avait pas été gardé à part.";
    if (x.conserve) return "Aucun visuel déposé sur la\u00a0V" + x.numero + ".";
    return "Visuel non conservé" + (x.avant ? " (avant le\u00a0" + O.joli(x.avant, "toujours") + ")" : "")
      + "\u00a0: La Barre ne gardait alors que le dernier visuel d'une pièce.";
  }

  function precedente(l, n) {
    n = n === undefined || n === null || n === "" ? numero(l) : Number(n);
    var avant = numeros(l).filter(function (k) { return k < n; });
    if (!avant.length) return null;
    var k = avant[avant.length - 1];
    return { numero: k, visuel: visuelDe(l, k), decision: decisionDe(l, k), entrees: de(l, k) };
  }

  function suivante(l, n) {
    var apres = numeros(l).filter(function (k) { return k > Number(n); });
    if (!apres.length) return null;
    var k = apres[0];
    return { numero: k, visuel: visuelDe(l, k), decision: decisionDe(l, k), entrees: de(l, k) };
  }

  /* Une version soumise puis laissée derrière la suivante avant toute
   * décision (« Déposer comme V2 » sur une V1 en attente) : elle ne sera plus
   * présentée. Rend le numéro de la version qui l'a suivie, sinon null. La
   * pile, l'historique et la comparaison le disent de la même façon. */
  function laissee(l, n) {
    n = Number(n);
    if (n === numero(l) || decisionDe(l, n)) return null;
    var es = de(l, n);
    if (!es.some(function (e) { return !fermee(e); }) || es.some(fermee)) return null;
    var s = suivante(l, n);
    return s ? s.numero : null;
  }

  /* La version n montre le même visuel que celle d'avant : soumise, ou
   * ouverte par « Nouvelle version », sans nouveau fichier. Rend le numéro
   * de celle d'avant, sinon null. Rien ne s'affirme d'après un visuel déduit
   * d'une image posée sans date : il peut être déjà celui de la version n. */
  function memeQue(l, n) {
    var avant = precedente(l, n);
    if (!avant) return null;
    var ici = visuelDe(l, n), la = avant.visuel;
    if (ici.absent || la.absent || ici.deduit || la.deduit) return null;
    var s = source(ici);
    return s && s === source(la) ? avant.numero : null;
  }

  /* Les versions qui ont un visuel à comparer. */
  function comparables(l) {
    return numeros(l).filter(function (n) { return !visuelDe(l, n).absent; });
  }

  /* La pile, de la plus récente à la plus ancienne. */
  function pile(l) {
    var cur = numero(l);
    return numeros(l).slice().reverse().map(function (n) {
      var es = de(l, n);
      var soumissions = es.filter(function (e) { return !fermee(e); });
      var fermetures = es.filter(fermee);
      return { numero: n, courante: n === cur, visuel: visuelDe(l, n), decision: decisionDe(l, n),
        soumission: soumissions[soumissions.length - 1] || null, fermeture: fermetures[fermetures.length - 1] || null };
    });
  }

  /* ————————————————————— Écrire ————————————————————— */

  /* Le numéro qu'une soumission prend : la version en cours si elle n'a pas
   * encore été soumise (une fermeture vient de l'ouvrir), la suivante sinon.
   * « Le nombre d'entrées plus un » comptait les fermetures : une V2 ouverte
   * par « Nouvelle version » se soumettait en V3. */
  function prochain(l) {
    var cur = numero(l);
    var soumise = entrees(l).some(function (v) { return !fermee(v) && nombre(v) === cur; });
    if (!soumise) return cur;
    return Math.max.apply(null, numeros(l)) + 1;
  }

  /* Avant que le visuel de la pièce change, ou que sa version se ferme, la
   * version en cours le garde, si rien ne l'avait encore gardé, et s'il est
   * bien le sien (propreA) : un visuel posé après sa décision est celui de
   * la suivante ; un visuel sans date, déposé avant ce module, se garde
   * marqué déduit, ou pas du tout quand il reste à la pièce (`passe`). Les
   * versions d'avant ne gardent quelque chose que si les dates le prouvent :
   * à partir de celle qui a apporté le visuel (la date de son fichier, ou ce
   * qu'une version a gardé), chacune garde le fichier posé pendant qu'elle
   * courait, ou, sans fichier à elle, celui qu'elle a reçu (une V4 soumise
   * sur l'image de la V3 montrait l'image de la V3). Rien ne s'écrit d'après
   * un numéro seul : dans le doute, la version dira que son visuel n'a pas
   * été conservé. Gardé après coup, le visuel porte sa date, qui ne compte
   * pas comme le jour où La Barre a commencé à garder chaque visuel
   * (debut). */
  function figer(l, passe) {
    var g = aGarder(l);
    if (!g) return [];
    var cur = numero(l), o = proprietaire(l), quand = null, faits = [];
    numeros(l).forEach(function (n) {
      if (n > cur) return;
      var es = de(l, n);
      if (!es.length || es.some(function (e) { return visuelEntree(e, l); }) || es.some(nonGarde)) return;
      var v = n === cur ? propreA(l, n, g, !!passe)
        : es.some(aDit) || o === null || o > n ? null
        : fichierDe(l, n) || g;
      if (!v) return;
      var soumises = es.filter(function (e) { return !fermee(e); });
      var e = soumises[soumises.length - 1] || es[es.length - 1];
      quand = quand || new Date().toISOString();
      e.visuel = Object.assign({}, v, { garde_le: quand });
      faits.push(e);
    });
    return faits;
  }

  /* Le visuel de la pièce devient celui-ci, entièrement : un rendu de revue
   * resté d'un ancien dépôt ne passe plus devant la nouvelle image. Un film
   * prend pour affiche l'image qui vient avec lui (IMAGE la tire de sa
   * première image) ; sans elle, il garde l'image d'avant. Un GIF garde son
   * image fixe pour les listes, et lui-même comme rendu de revue, animé. */
  function appliquer(l, v) {
    if (!v) return;
    if (v.type === "video" || estVideo(v.review)) {
      l.review = v.review || v.vignette;
      if (v.vignette && !estVideo(v.vignette)) l.vignette = v.vignette;
    } else {
      l.vignette = v.vignette || v.review;
      if (v.review && v.review !== l.vignette) l.review = v.review; else delete l.review;
    }
    ["hd", "original", "pages"].forEach(function (k) {
      if (v[k] !== undefined) l[k] = v[k]; else delete l[k];
    });
  }

  /* La version en cours, tant qu'elle n'est pas jugée, suit son visuel.
   * Jugée, elle ne change plus d'image ; une version validée qui n'en avait
   * aucune reçoit pourtant celui qui arrive (VERSIONS.choix répond alors
   * « poser ») : il est le sien, même posé après sa décision. Une soumission
   * écrite avant ce module, qui reçoit ainsi un visuel, le date (garde_le) :
   * ce n'est pas le jour où La Barre a commencé à garder chaque visuel. */
  function suivre(l) {
    var c = courante(l), e = c && c.objet;
    if (!e || (e.verdict && (visuelEntree(e, l) || nonGarde(e)))) return;
    var v = aGarder(l);
    var date = (e.visuel && e.visuel.garde_le) || (aDit(e) ? null : new Date().toISOString());
    e.visuel = v && date ? Object.assign({}, v, { garde_le: date }) : v;
  }

  /* Soumettre une version. `o` : {visuel, par, origine, motif, quand, trace}.
   * Un visuel donné devient celui de la pièce ; sans lui, la version garde
   * celui que la pièce montre. Le motif d'une soumission reste facultatif :
   * il dit ce qui a été demandé (une demande de version), pas une décision.
   * `par` ne s'écrit que s'il est donné (le designer d'une demande rendue) :
   * le poste ouvert n'est pas une attribution, et en mode authentifié tout le
   * monde reçoit celui du titulaire tant que « Mon travail » n'est pas là. */
  function soumettre(p, l, o) {
    o = o || {};
    /* Sans nouveau visuel, celui de la pièce passe à la version soumise. */
    var nouveau = normaliser(o.visuel);
    figer(l, !nouveau);
    var n = prochain(l);
    var e = { n: n, soumis_le: o.quand || new Date().toISOString(), verdict: null };
    if (o.par) e.par = o.par;
    if (o.origine) e.origine = o.origine;
    if (o.motif) e.motif = o.motif;
    if (nouveau) appliquer(l, nouveau);
    e.visuel = aGarder(l);
    if (!Array.isArray(l.versions)) l.versions = [];
    l.versions.push(e);
    l.version = n;
    if (window.DEPOT && DEPOT.tracer) DEPOT.tracer(o.trace || "soumission", "livrables", p ? p.id : null, (l.nom || l.id) + " V" + n);
    return e;
  }

  /* Un fichier déposé devient la version suivante, d'un geste. */
  function deposer(p, l, visuel, o) {
    return soumettre(p, l, Object.assign({}, o || {}, { visuel: visuel, trace: "version déposée" }));
  }

  /* Un visuel posé sur la version en cours, sans en ouvrir une autre. */
  function poserVisuel(l, visuel) {
    var v = normaliser(visuel);
    if (!v) return;
    figer(l);
    appliquer(l, v);
    suivre(l);
  }

  /* ————————————————————— Déposer sur une pièce jugée ————————————————————— */

  /* Ce qu'un nouveau visuel propose. Sans version soumise, il se pose : un
   * brouillon que personne n'a encore regardé se remplace, c'est un choix.
   * Une version qui attend des modifs, ou refusée, se voit proposer la
   * suivante : jamais une version jugée ne change d'image après coup. Sur une
   * version validée, le geste sûr vient d'abord : joindre le fichier sans
   * rouvrir la pièce ; la rouvrir reste possible, en second. Une version
   * soumise qui attend sa décision, et qui a déjà son visuel (ou dont on ne
   * sait pas d'où il vient), se voit d'abord proposer de le remplacer : une
   * coquille se corrige avant que la décision tombe, sans laisser derrière
   * une version que personne ne jugera ; la version suivante reste possible,
   * en second. Une version soumise sans nouveau fichier, qui montre l'image
   * datée de la précédente, reçoit le fichier sans question : c'est l'ancien
   * flux (« Soumettre une version », puis le fichier corrigé), et l'avis dit
   * qu'il devient son visuel, toujours en attente de décision (IMAGE). Sans
   * date, on ne sait pas d'où vient l'image : la question se pose.
   * `parDefaut` est la réponse d'un lot déposé sans question : la même que le
   * premier bouton de la question. */
  function choix(l) {
    var c = courante(l);
    if (!c) return { action: "poser" };
    var verdict = c.objet.verdict || null;
    var montre = !!vivant(l);
    var o = montre ? proprietaire(l) : null;
    var propre = montre && (o === null || o === c.numero);
    var aRevoir = verdict === "retour" || verdict === "reserve" || verdict === "hors";
    if (!aRevoir && !propre && !(verdict && montre)) return { action: "poser", numero: c.numero };
    var parDefaut = aRevoir ? "nouvelle" : verdict ? "joindre" : "remplacer";
    return {
      action: "demander", numero: c.numero, suivant: prochain(l), verdict: verdict,
      motif: c.objet.motif || "", juge_le: c.objet.juge_le || null,
      remplacer: !verdict, joindre: !!verdict, valide: !!verdict && !aRevoir,
      avaitVisuel: montre, parDefaut: parDefaut,
    };
  }

  function projetDe(l) {
    if (!l || !window.DEPOT || !DEPOT.liste) return null;
    return DEPOT.liste("projets").filter(function (p) {
      return (p.livrables || []).some(function (x) { return x === l || (!!l.id && x.id === l.id); });
    })[0] || null;
  }

  function nomVerdict(cle) {
    var d = ((window.MAISON && MAISON.verdicts) || []).filter(function (v) { return v.cle === cle; })[0];
    return d ? d.nom : null;
  }

  /* La question, posée une fois, avant que le fichier ne parte. `suite`
   * reçoit « nouvelle », « remplacer », « joindre », ou null. `apercu` : une
   * adresse locale du fichier choisi, pour le voir avant de répondre.
   *
   * Le premier bouton est le geste attendu, et il reçoit le focus : la
   * version suivante après des modifs demandées ou un refus ; la pièce jointe
   * sur une version validée, qu'un clic par réflexe ne doit pas rouvrir ; le
   * remplacement sur une version qui attend sa décision, qu'Entrée ne doit
   * pas laisser sans décision derrière une V2. */
  function proposer(p, l, nom, c, suite, apercu) {
    var el = O.el;
    var titre = window.KV && KV.titre ? KV.titre(l) : l.nom;
    var enDessus = !!document.querySelector(".panneau[role='dialog']");
    var fermer = enDessus ? PANNEAU.fermerSur : PANNEAU.fermer;
    var fini = false;
    function repondre(geste) {
      return function () {
        if (fini) return;
        fini = true; fermer(); suite(geste);
      };
    }
    var n = c.numero, k = c.suivant, attente = !c.verdict;
    var verdict = c.verdict ? nomVerdict(c.verdict) : null;
    var situation = c.verdict
      ? "La\u00a0V" + n + " a reçu « " + (verdict || "une décision") + " »"
        + (c.juge_le ? " le " + O.joli(c.juge_le, true) : "") + " : son visuel reste celui qui a été regardé."
      : "La\u00a0V" + n + " a déjà un visuel, en attente de décision.";
    /* Les guillemets tiennent à ce qu'ils citent : jamais « seul en fin de
     * ligne. */
    var motif = !c.motif ? null
      : c.verdict === "retour" || c.verdict === "reserve" ? "Demandé\u00a0: «\u00a0" + O.typo(c.motif) + "\u00a0»"
      : c.verdict === "hors" ? "Motif du refus\u00a0: «\u00a0" + O.typo(c.motif) + "\u00a0»" : null;
    var deposer = el("button.b" + (c.valide || attente ? "" : ".or"), { type: "button", "data-geste": "deposer-version",
      onclick: repondre("nouvelle") }, (c.valide ? "Rouvrir la pièce en\u00a0V" : "Déposer comme\u00a0V") + k);
    var joindre = c.joindre ? el("button.b" + (c.valide ? ".or" : ".nu"), { type: "button", "data-geste": "joindre-version",
      onclick: repondre("joindre") }, "Joindre à la\u00a0V" + n + " sans changer son visuel") : null;
    var remplacer = c.remplacer ? el("button.b" + (attente ? ".or" : ""), { type: "button", "data-geste": "remplacer-visuel",
      onclick: repondre("remplacer") }, "Remplacer le visuel de la\u00a0V" + n) : null;
    var garde = "La\u00a0V" + n + " restera visible" + (c.verdict ? ", avec sa décision." : ".");
    var corps = el("div.vsd", {},
      apercu ? el("figure.vsd-apercu", {}, apercu, el("figcaption", {}, nom)) : null,
      el("p", {}, O.typo(situation)),
      motif ? el("p.vsd-demande", {}, motif) : null,
      c.valide
        ? el("p", {}, O.typo("« " + nom + " » peut être joint à la\u00a0V" + n + " : la pièce reste validée."))
        : attente
          ? el("p", {}, O.typo("« " + nom + " » peut remplacer le visuel de la\u00a0V" + n + " avant sa décision, ou devenir la\u00a0V" + k + "."))
          : el("p", {}, O.typo("« " + nom + " » peut devenir la\u00a0V" + k + ". " + garde)),
      el("div.form-actions", {}, c.valide ? [joindre, deposer] : attente ? [remplacer, deposer] : [deposer, remplacer, joindre],
        el("button.b.nu", { type: "button", onclick: repondre(null) }, "Annuler")),
      c.valide ? el("p.vsd-suite", {}, O.typo("Rouvrir la pièce en\u00a0V" + k + " : la\u00a0V" + n + " validée reste visible ; la\u00a0V" + k
        + " devra être validée, le BAT et la remise attendront."))
        : attente ? el("p.vsd-suite", {}, O.typo("Déposer comme\u00a0V" + k + " : la\u00a0V" + n + " reste visible dans l'historique, sans décision."))
        : null);
    (enDessus ? PANNEAU.sur : PANNEAU.ouvrir)("Nouveau fichier", titre, corps);
    /* Fermée sans réponse (✕, Échap, le voile), la question vaut
     * « Annuler » : celui qui l'a posée libère ce qu'il retenait, l'aperçu
     * du fichier comme la pièce. */
    if (PANNEAU.quandFerme) PANNEAU.quandFerme(function () { if (!fini) { fini = true; suite(null); } });
    (c.valide ? joindre : attente ? remplacer : deposer).focus();
  }

  return {
    numero: numero, courante: courante, numeros: numeros, de: de, decisionDe: decisionDe,
    visuelDe: visuelDe, texteAbsent: texteAbsent, precedente: precedente, suivante: suivante,
    comparables: comparables, pile: pile, laissee: laissee, memeQue: memeQue, proprietaire: proprietaire, prochain: prochain,
    normaliser: normaliser, soumettre: soumettre, deposer: deposer, poserVisuel: poserVisuel,
    figer: figer, choix: choix, projetDe: projetDe, proposer: proposer,
    posteApres: posteApres, recu: recu,
  };
})();
