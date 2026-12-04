/* importeur-fil.js — coller une conversation, en sortir des idées.
 *
 * Les idées ne naissent pas dans l'outil : elles naissent dans un fil WhatsApp,
 * un canal Slack, un échange de mails. Les ressaisir une par une, personne ne
 * le fait — donc l'atelier reste vide et l'indicateur « idées retenues émanant
 * de juniors » reste à zéro.
 *
 * Ici on colle le fil brut. L'outil le découpe en messages, reconnaît les
 * auteurs, propose ceux qui ressemblent à des idées — et je tranche. Il ne
 * décide rien : il évite la ressaisie.
 */

window.IMPORT_FIL = (function () {
  var el = O.el;

  /* Les formes qu'un fil prend selon d'où il vient. Aucune n'est devinée : on
   * les essaie dans l'ordre, la première qui rend plus d'un message gagne. */
  var FORMES = [
    { nom: "WhatsApp",
      re: /^\[?(\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4})[,\s]+(\d{1,2}:\d{2})(?::\d{2})?\]?\s*[-–]?\s*([^:]{1,40}):\s*/ ,
      lire: function (m) { return { date: m[1], heure: m[2], qui: m[3].trim() }; } },
    { nom: "Slack",
      re: /^([A-Za-zÀ-ÿ][\w .'’-]{1,38})\s{2,}(\d{1,2}:\d{2})\s*(?:AM|PM)?\s*$/,
      seul: true,
      lire: function (m) { return { heure: m[2], qui: m[1].trim() }; } },
    { nom: "Mail",
      re: /^(?:De|From)\s*:\s*(.+?)(?:\s*<.*>)?\s*$/,
      seul: true,
      lire: function (m) { return { qui: m[1].trim() }; } },
    /* Un en-tête de mail ressemble à « Nom : » — d'où l'exclusion explicite,
     * sinon « Objet : » devient un interlocuteur. */
    { nom: "Simple",
      re: /^(?!(?:De|From|Envoy[ée]|Sent|[ÀA]|To|Objet|Subject|Cc|Cci|Date|Le)\b)([A-Za-zÀ-ÿ][\w .'’-]{1,30})\s*:\s+/,
      lire: function (m) { return { qui: m[1].trim() }; } },
  ];

  /* Les lignes d'en-tête, dans les deux langues. Elles ne sont jamais du message. */
  var ENTETES = /^(?:Envoy[ée]|Sent|[ÀA]|To|Objet|Subject|Cc|Cci|Date|Le)\s*:/i;

  /* Ce qui ressemble à une idée. Ce n'est pas de la compréhension : c'est du
   * repérage de tournures. Ça propose, je décide. */
  var AMORCES = [
    "et si on", "et si l'on", "on pourrait", "on peut", "l'idée c'est", "l'idée serait",
    "je propose", "imagine", "imaginons", "ce serait bien", "pourquoi pas",
    "ce qui serait fort", "je verrais bien", "j'aurais tendance", "on devrait",
    "il faudrait", "et pourquoi pas", "je pense qu'on", "ma proposition",
  ];

  function decouper(brut) {
    var lignes = brut.replace(/\r/g, "").split("\n");

    /* Un fil de mail se reconnaît en premier : dès qu'un « De : » apparaît en
     * tête de ligne, c'est lui qui découpe, quel que soit le nombre de lignes
     * qui ressemblent à autre chose. */
    var mail = FORMES.filter(function (f) { return f.nom === "Mail"; })[0];
    var nMail = lignes.filter(function (l) { return mail.re.test(l.trim()); }).length;

    var meilleur = null;
    if (nMail >= 1) {
      meilleur = { f: mail, n: nMail };
    } else {
      FORMES.forEach(function (f) {
        if (f.nom === "Mail") return;
        var n = lignes.filter(function (l) { return f.re.test(l.trim()); }).length;
        if (n > 1 && (!meilleur || n > meilleur.n)) meilleur = { f: f, n: n };
      });
    }

    if (!meilleur) {
      /* Pas de forme reconnue : chaque paragraphe est un message sans auteur. */
      return brut.split(/\n\s*\n/).map(function (t) { return t.trim(); })
        .filter(function (t) { return t; })
        .map(function (t) { return { qui: null, texte: t }; });
    }

    var f = meilleur.f;
    var msgs = [];
    var courant = null;
    lignes.forEach(function (ligne) {
      var l = ligne.trim();
      var m = f.re.exec(l);
      if (m) {
        if (courant) msgs.push(courant);
        var d = f.lire(m);
        courant = { qui: d.qui, date: d.date || null, heure: d.heure || null,
          texte: f.seul ? "" : l.slice(m[0].length).trim() };
        return;
      }
      if (!courant) { if (l) courant = { qui: null, texte: l }; return; }
      /* Les en-têtes de mail se sautent : ce n'est pas le message. */
      if (ENTETES.test(l)) return;
      if (l) courant.texte += (courant.texte ? "\n" : "") + l;
    });
    if (courant) msgs.push(courant);

    return msgs.filter(function (x) { return x.texte && x.texte.trim(); });
  }

  /* Rapprocher un nom du fil d'une personne du dépôt. Prénom suffit. */
  function reconnaitre(nom) {
    if (!nom) return null;
    var n = O.normalise(nom);
    var gens = DEPOT.liste("personnes");
    var exact = gens.filter(function (p) { return O.normalise(p.nom) === n; })[0];
    if (exact) return exact.id;
    var partiel = gens.filter(function (p) {
      var pn = O.normalise(p.nom);
      return pn.indexOf(n) === 0 || n.indexOf(pn.split(" ")[0]) === 0;
    })[0];
    return partiel ? partiel.id : null;
  }

  function ressembleAUneIdee(t) {
    var n = O.normalise(t);
    if (t.trim().length < 20) return false;
    return AMORCES.some(function (a) { return n.indexOf(O.normalise(a)) !== -1; });
  }

  /* ————————————————————— L'écran ————————————————————— */

  function ouvrir(p, rafraichir) {
    var brut = el("textarea.ing-src", { rows: 14,
      placeholder: "Colle le fil ici — WhatsApp, Slack, un échange de mails, ou juste du texte.\n\nExemple :\n[26/08/2026, 14:32] Serge : et si on filmait la file d'attente ?\n[26/08/2026, 14:35] Nadia : le rayon fait le spectacle, pas les gens" });
    var sujet = el("input", { type: "text", placeholder: "De quoi parle ce fil" });
    var zone = el("div");
    var msgs = [];
    var choix = {};

    function analyser() {
      msgs = decouper(brut.value).map(function (m) {
        return Object.assign({}, m, { id: O.id("M"),
          personne: reconnaitre(m.qui), idee: ressembleAUneIdee(m.texte) });
      });
      msgs.forEach(function (m) { if (m.idee) choix[m.id] = true; });
      dessiner();
    }

    function dessiner() {
      O.vider(zone);
      if (!msgs.length) {
        zone.appendChild(el("p.rien", {}, "Rien d'analysé. Colle le fil, puis relis ce que l'outil en a fait — il se trompe, c'est à toi de corriger."));
        return;
      }

      var inconnus = msgs.filter(function (m) { return m.qui && !m.personne; });
      var noms = {};
      inconnus.forEach(function (m) { noms[m.qui] = true; });
      var retenues = msgs.filter(function (m) { return choix[m.id]; }).length;

      zone.appendChild(el("div.stats", {},
        UI.stat("Messages", String(msgs.length), "découpés du fil", ""),
        UI.stat("Idées repérées", String(retenues), "à poser en atelier", retenues ? "vert" : ""),
        Object.keys(noms).length
          ? UI.stat("Auteurs inconnus", String(Object.keys(noms).length),
              Object.keys(noms).join(", "), "attente")
          : null
      ));

      if (Object.keys(noms).length) {
        zone.appendChild(UI.banniere("", "Ces noms ne correspondent à personne de la base : leurs messages entreront sans auteur, et une idée sans auteur ne s'attribue pas. À rattacher ci-dessous."));
      }

      zone.appendChild(el("div.if-l", {}, msgs.map(function (m) {
        var pe = m.personne ? DEPOT.trouve("personnes", m.personne) : null;
        var sel = el("select", {});
        sel.appendChild(el("option", { value: "" }, "— sans auteur —"));
        DEPOT.liste("personnes").forEach(function (x) {
          var o = el("option", { value: x.id }, x.nom + " · " + O.poste(x.poste).court
            + (x.seniorite === "junior" ? " · junior" : ""));
          if (m.personne === x.id) o.selected = true;
          sel.appendChild(o);
        });
        sel.addEventListener("change", function () { m.personne = sel.value || null; dessiner(); });

        return el("div.if-m" + (choix[m.id] ? ".idee" : ""), {},
          el("div.ifm-h", {},
            pe ? UI.avatar(pe, 22) : UI.avatar(null, 22),
            el("span.ifm-q", {}, m.qui || "sans auteur"),
            m.heure ? el("span.ifm-d", {}, (m.date ? m.date + " " : "") + m.heure) : null,
            sel),
          el("div.ifm-t", {}, m.texte),
          el("button.ifm-b" + (choix[m.id] ? ".actif" : ""), { type: "button",
            onclick: function () { choix[m.id] = !choix[m.id]; dessiner(); } },
            choix[m.id] ? "✓  posée comme idée" : "en faire une idée"));
      })));
    }

    brut.addEventListener("input", function () {
      if (brut.value.trim().length > 30) analyser();
    });

    PANNEAU.ouvrir("Importer un fil", p.ref, el("div.if", {},
      UI.banniere("", "Les idées ne naissent pas dans l'outil : elles naissent dans un fil. Colle-le, l'outil le découpe et propose ce qui ressemble à une idée. Il se trompe — c'est toi qui tranches."),
      el("div.form", {},
        el("div.champ", {}, el("label", {}, "Sujet du fil"), sujet),
        el("div.champ", {}, el("label", {}, "Le fil, tel quel"), brut)),
      zone,
      el("div.form-actions", {},
        el("button.b.or", { type: "button", onclick: function () {
          if (!msgs.length) { AVIS.refus("Rien à importer."); return; }
          if (!p.fils) p.fils = [];
          if (!p.idees) p.idees = [];

          var fil = { id: O.id("FI"), sujet: sujet.value.trim() || "Fil importé",
            clos: false, ouvert_le: new Date().toISOString(), importe: true,
            messages: msgs.map(function (m) {
              return { qui: m.personne, auteurLibre: m.personne ? null : m.qui,
                texte: m.texte, quand: new Date().toISOString() };
            }) };
          p.fils.push(fil);

          var n = 0;
          msgs.forEach(function (m) {
            if (!choix[m.id]) return;
            p.idees.push({ id: O.id("ID"), texte: m.texte, auteur: m.personne || null,
              quand: new Date().toISOString(), statut: "proposee", filId: fil.id });
            n++;
          });

          DEPOT.tracer("fil importé", "atelier", p.id,
            msgs.length + " messages, " + n + " idées posées");
          DEPOT.enregistrer(); PANNEAU.fermer(); rafraichir();
        } }, "Importer"),
        el("button.b", { type: "button", onclick: analyser }, "Réanalyser"),
        el("button.b.nu", { type: "button", onclick: PANNEAU.fermer }, "Annuler"))
    ));
  }

  /* ————————————————————— Coller un message du client ————————————————————— */

  /* Le client répond encore sur WhatsApp ou par courriel. Recopier sa
   * réponse champ par champ, personne ne le fait : on colle le message tel
   * quel, l'outil le découpe (decouper), date chaque message quand le fil
   * porte sa date, reconnaît l'auteur parmi les contacts, et chaque message
   * gardé devient un retour daté sur la pièce. */

  /* « 26/11/2026 », « 26.11.26 » → « 2026-11-26 » ; sinon null. */
  function dateIso(t) {
    var m = /^(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})$/.exec(String(t || "").trim());
    if (!m) return null;
    var j = Number(m[1]), mo = Number(m[2]), a = Number(m[3]);
    if (a < 100) a += 2000;
    var d = new Date(Date.UTC(a, mo - 1, j));
    if (d.getUTCFullYear() !== a || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== j) return null;
    return a + "-" + (mo < 10 ? "0" : "") + mo + "-" + (j < 10 ? "0" : "") + j;
  }

  /* L'auteur d'un message : un contact du client, une personne de l'agence,
   * ou, sans fiche, son nom tel qu'écrit. */
  function auteurDe(qui) {
    if (!qui) return { auteur: null, auteurLibre: null };
    var n = O.normalise(qui);
    var contact = DEPOT.liste("contacts").filter(function (c) { return c.nom && O.normalise(c.nom) === n; })[0];
    if (contact) return { auteur: "CT:" + contact.id, auteurLibre: null };
    var personne = reconnaitre(qui);
    if (personne) return { auteur: "P:" + personne, auteurLibre: null };
    return { auteur: null, auteurLibre: String(qui).trim() };
  }

  /* Les retours d'un message collé, prêts à enregistrer sur la pièce. */
  function retoursDe(brut, p, l, aujourdhui) {
    var version = window.VERSIONS && VERSIONS.numero ? VERSIONS.numero(l) : Number(l.version) || 1;
    return decouper(String(brut || "")).map(function (m) {
      var a = auteurDe(m.qui);
      var f = { projet: p.id, niveau: "declinaison", portee: "declinaison", cibles: [l.id], marches: [], pistes: [],
        issue: "ouvert", texte: m.texte.trim(), auteur: a.auteur, canal: "message",
        quand: dateIso(m.date) || aujourdhui, version: version, colle: true };
      if (a.auteurLibre) f.auteurLibre = a.auteurLibre;
      return f;
    });
  }

  function retours(p, l, apres) {
    var brut = el("textarea.ing-src", { id: "colle-message", rows: 10,
      placeholder: "Collez ici le message du client, tel quel : WhatsApp, courriel ou simple texte.\n\nExemple :\n"
        + "[26/11/2026, 14:32] Client : le logo est trop petit\n[26/11/2026, 14:35] Client : et le prix doit être en gras" });
    var zone = el("div");
    var lus = [];
    var gardes = {};

    function analyser() {
      lus = retoursDe(brut.value, p, l, O.jour());
      gardes = {};
      lus.forEach(function (_, i) { gardes[i] = true; });
      dessiner();
    }

    function dessiner() {
      O.vider(zone);
      if (!lus.length) {
        zone.appendChild(el("p.rien", {}, "Rien à relire pour l'instant. Collez le message : l'outil le découpe, vous relisez avant d'enregistrer."));
        return;
      }
      var n = lus.filter(function (_, i) { return gardes[i]; }).length;
      zone.appendChild(el("div.if-l", {}, lus.map(function (f, i) {
        return el("div.if-m" + (gardes[i] ? ".idee" : ""), {},
          el("div.ifm-h", {},
            el("span.ifm-q", {}, f.auteur ? FEEDBACK.nomAuteur(f.auteur) : f.auteurLibre || "auteur non nommé"),
            el("span.ifm-d", {}, O.joli(f.quand))),
          el("div.ifm-t", {}, f.texte),
          el("button.ifm-b" + (gardes[i] ? ".actif" : ""), { type: "button", "aria-pressed": gardes[i] ? "true" : "false",
            onclick: function () { gardes[i] = !gardes[i]; dessiner(); } },
            gardes[i] ? "✓  gardé comme retour" : "ne pas le garder"));
      })));
      zone.appendChild(el("div.ifm-n", {}, n ? O.pluriel(n, "retour sera enregistré", "retours seront enregistrés")
        : "Aucun message gardé : rien ne sera enregistré."));
    }
    brut.addEventListener("input", function () { if (brut.value.trim().length > 10) analyser(); });
    dessiner();

    var titre = window.KV && KV.titre ? KV.titre(l) : l.nom;
    PANNEAU.ouvrir("Coller un message du client", titre, el("div.if", {},
      el("p.fb-note", {}, "Chaque message gardé devient un retour daté sur « " + titre + " », rattaché à son auteur. "
        + "Relisez ce que l'outil a découpé avant d'enregistrer."),
      el("div.form", {}, el("div.champ", {}, el("label", { for: "colle-message" }, "Le message, tel quel"), brut)),
      zone,
      el("div.form-actions", {},
        el("button.b.or", { type: "button", onclick: function () {
          var choisis = lus.filter(function (_, i) { return gardes[i]; });
          if (!choisis.length) { AVIS.refus("Collez le message du client, puis gardez au moins un retour."); brut.focus(); return; }
          var quand = new Date().toISOString();
          choisis.forEach(function (f) {
            DEPOT.ajoute("feedbacks", Object.assign({ id: O.id("FB") }, f, { enregistre_le: quand, par: MAISON.titulaire }));
          });
          DEPOT.tracer("retours collés", "feedback", p.id, titre + " — " + O.pluriel(choisis.length, "retour"));
          DEPOT.enregistrer(); PANNEAU.fermer(); if (apres) apres();
          AVIS.fait(O.pluriel(choisis.length, "retour enregistré", "retours enregistrés") + " sur « " + titre + " ».");
        } }, "Enregistrer les retours"),
        el("button.b", { type: "button", onclick: analyser }, "Relire le message"),
        el("button.b.nu", { type: "button", onclick: PANNEAU.fermer }, "Annuler"))));
  }

  /* ————————————————————— Extraire d'un fil déjà là ————————————————————— */

  function extraire(p, f, rafraichir) {
    var choix = {};
    (f.messages || []).forEach(function (m, i) {
      if (ressembleAUneIdee(m.texte)) choix[i] = true;
    });
    var zone = el("div");

    function dessiner() {
      O.vider(zone);
      var n = Object.keys(choix).filter(function (k) { return choix[k]; }).length;
      zone.appendChild(el("div.if-l", {}, (f.messages || []).map(function (m, i) {
        var pe = m.qui ? DEPOT.trouve("personnes", m.qui) : null;
        var deja = (p.idees || []).some(function (x) { return x.texte === m.texte; });
        return el("div.if-m" + (choix[i] ? ".idee" : "") + (deja ? ".deja" : ""), {},
          el("div.ifm-h", {},
            pe ? UI.avatar(pe, 22) : UI.avatar(null, 22),
            el("span.ifm-q", {}, pe ? pe.nom : (m.auteurLibre || "sans auteur")),
            el("span.ifm-d", {}, O.joli(m.quand))),
          el("div.ifm-t", {}, m.texte),
          deja
            ? el("div.ifm-e", {}, "déjà posée en atelier")
            : el("button.ifm-b" + (choix[i] ? ".actif" : ""), { type: "button",
                onclick: function () { choix[i] = !choix[i]; dessiner(); } },
                choix[i] ? "✓  posée comme idée" : "en faire une idée"));
      })));
      zone.appendChild(el("div.ifm-n", {}, n + (n > 1 ? " idées seront posées" : " idée sera posée")));
    }
    dessiner();

    PANNEAU.sur("Extraire les idées", f.sujet, el("div.if", {},
      UI.banniere("", "Les tournures repérées sont pré-cochées — « et si on », « on pourrait », « je propose ». L'outil ne comprend pas, il repère. Décoche ce qui n'en est pas."),
      zone,
      el("div.form-actions", {},
        el("button.b.or", { type: "button", onclick: function () {
          if (!p.idees) p.idees = [];
          var n = 0;
          (f.messages || []).forEach(function (m, i) {
            if (!choix[i]) return;
            if ((p.idees || []).some(function (x) { return x.texte === m.texte; })) return;
            p.idees.push({ id: O.id("ID"), texte: m.texte, auteur: m.qui || null,
              quand: new Date().toISOString(), statut: "proposee", filId: f.id });
            n++;
          });
          DEPOT.tracer("idées extraites", "atelier", p.id, n + " depuis « " + f.sujet + " »");
          DEPOT.enregistrer(); PANNEAU.fermerSur(); if (rafraichir) rafraichir();
        } }, "Poser les idées"),
        el("button.b.nu", { type: "button", onclick: PANNEAU.fermerSur }, "Annuler"))
    ));
  }

  return { FORMES: FORMES, decouper: decouper, reconnaitre: reconnaitre,
    ressembleAUneIdee: ressembleAUneIdee, ouvrir: ouvrir, extraire: extraire,
    dateIso: dateIso, retoursDe: retoursDe, retours: retours };
})();
