// Le panneau et les avis (panneau.js, avis.js), rejoués dans un faux DOM qui
// tient la page, les clics et les touches : vrais modules, rien d'autre.
//
// La question « Nouveau fichier » refermée sans réponse vaut « Annuler »
// (PANNEAU.quandFerme) ; la préparation d'une photo lourde se dit par un
// avis qui reste jusqu'à ce qu'on le retire (AVIS.attente).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const app = fileURLToPath(new URL('../app/', import.meta.url));

/* Un sélecteur simple : « button », « .voile », « aside.dessus », « a[href] »,
 * « [tabindex="0"] », et leurs listes séparées par des virgules. */
function correspond(n, sel) {
  sel = sel.trim();
  if (sel === '[tabindex="0"]') return n.getAttribute('tabindex') === '0';
  const attribut = /^([a-z]+)\[([a-z-]+)\]$/.exec(sel);
  if (attribut) return n.tagName === attribut[1].toUpperCase() && n.getAttribute(attribut[2]) !== null;
  const [balise, ...classes] = sel.split('.');
  if (balise && n.tagName !== balise.toUpperCase()) return false;
  return classes.every(c => n.classList.contains(c));
}

async function dom(o = {}) {
  const ecoute = {}, minuteries = [];
  class Noeud {
    constructor(nom) {
      this.tagName = String(nom).toUpperCase(); this.nodeName = this.tagName;
      this.childNodes = []; this.parentNode = null; this.attributs = {}; this.ecouteurs = {};
      this.className = ''; this.disabled = false;
      this.style = { proprietes: {}, setProperty(k, v) { this.proprietes[k] = v; }, removeProperty(k) { delete this.proprietes[k]; } };
    }
    get classList() {
      const n = this, liste = () => n.className.split(/\s+/).filter(Boolean);
      return {
        contains: c => liste().includes(c),
        add: c => { if (!liste().includes(c)) n.className = liste().concat(c).join(' '); },
        remove: c => { n.className = liste().filter(x => x !== c).join(' '); },
      };
    }
    get children() { return this.childNodes.filter(n => !(n instanceof Texte)); }
    get firstChild() { return this.childNodes[0] || null; }
    get isConnected() { return document.body.contains(this); }
    get textContent() { return this.childNodes.map(n => n.textContent).join(''); }
    appendChild(n) { return this.insertBefore(n, null); }
    insertBefore(n, avant) {
      if (n.parentNode) n.parentNode.removeChild(n);
      const i = avant ? this.childNodes.indexOf(avant) : -1;
      if (i < 0) this.childNodes.push(n); else this.childNodes.splice(i, 0, n);
      n.parentNode = this;
      return n;
    }
    removeChild(n) { this.childNodes = this.childNodes.filter(x => x !== n); n.parentNode = null; return n; }
    contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
    setAttribute(k, v) { this.attributs[k] = String(v); }
    getAttribute(k) { return k in this.attributs ? this.attributs[k] : null; }
    addEventListener(t, f) { (this.ecouteurs[t] ||= []).push(f); }
    removeEventListener(t, f) { this.ecouteurs[t] = (this.ecouteurs[t] || []).filter(x => x !== f); }
    focus() { document.activeElement = this; }
    getClientRects() { return [{}]; }
    getBoundingClientRect() { return { height: 40 }; }
    querySelectorAll(sel) {
      const out = [];
      const marcher = n => { for (const e of n.children) { if (sel.split(',').some(s => correspond(e, s))) out.push(e); marcher(e); } };
      marcher(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  class Texte extends Noeud {
    constructor(t) { super('#text'); this.data = t; }
    get textContent() { return this.data; }
  }
  const document = {
    activeElement: null,
    createElement: t => new Noeud(t), createTextNode: t => new Texte(String(t)),
    addEventListener(t, f) { (ecoute[t] ||= new Set()).add(f); },
    removeEventListener(t, f) { if (ecoute[t]) ecoute[t].delete(f); },
  };
  document.body = new Noeud('body');
  /* `telephone` : la page est vue sous 800 px. */
  const sandbox = { console, document, Node: Noeud, matchMedia: () => ({ matches: !!o.telephone }),
    setTimeout: (f, ms) => { minuteries.push([f, ms]); return minuteries.length; }, clearTimeout() {} };
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const nom of ['outils', 'panneau', 'avis']) vm.runInContext(await readFile(join(app, nom + '.js'), 'utf8'), ctx);
  return {
    P: ctx.PANNEAU, A: ctx.AVIS, document, minuteries, el: (...a) => ctx.O.el(...a),
    panneaux: () => document.body.querySelectorAll('aside.panneau'),
    ecoutes: t => (ecoute[t] ? ecoute[t].size : 0),
    touche: key => { for (const f of [...(ecoute.keydown || [])]) f({ key, preventDefault() {} }); },
    cliquer: n => { for (const f of n.ecouteurs.click || []) f.call(n, { preventDefault() {}, target: n }); },
  };
}

test('PANNEAU.quandFerme : Échap, la croix et le voile ferment le panneau et préviennent une seule fois', async () => {
  const d = await dom();
  const origine = d.document.body.appendChild(d.el('button'));
  for (const geste of ['Échap', 'croix', 'voile']) {
    const appels = [];
    origine.focus();
    d.P.ouvrir('Nouveau fichier', 'Livrable L', d.el('div', {}, d.el('button', {}, 'Déposer comme V2')));
    d.P.quandFerme(() => appels.push(geste));
    assert.equal(d.panneaux().length, 1);
    if (geste === 'Échap') d.touche('Escape');
    else d.cliquer(d.document.body.querySelector(geste === 'croix' ? '.panneau-fermer' : '.voile'));
    assert.deepEqual(appels, [geste], geste + ' : prévenu');
    assert.equal(d.panneaux().length, 0, geste + ' : le panneau a quitté la page');
    assert.equal(d.ecoutes('keydown'), 0, geste + ' : Échap n’est plus écouté');
    assert.equal(d.document.activeElement, origine, geste + ' : le focus revient d’où il venait');
    d.touche('Escape');
    d.P.fermer();
    assert.deepEqual(appels, [geste], geste + ' : une seule fois');
  }
});

test('PANNEAU.quandFerme : un panneau qui en remplace un autre prévient le premier, jamais le suivant', async () => {
  const d = await dom();
  const appels = [];
  d.P.ouvrir('Nouveau fichier', '', d.el('div'));
  d.P.quandFerme(() => appels.push('question'));
  d.P.ouvrir('Livrable L', '', d.el('div'));
  assert.deepEqual(appels, ['question'], 'la question remplacée vaut « Annuler »');
  assert.equal(d.panneaux().length, 1);
  d.P.fermer();
  assert.deepEqual(appels, ['question'], 'la fermeture du panneau suivant ne la rappelle pas');
  /* Demander à être prévenu sans panneau ouvert ne vaut pour aucun autre. */
  d.P.quandFerme(() => appels.push('personne'));
  d.P.ouvrir('Autre', '', d.el('div'));
  d.P.fermer();
  assert.deepEqual(appels, ['question']);
});

test('PANNEAU.sur et fermerSur : la question par-dessus un panneau est seule prévenue, et le panneau reste', async () => {
  const d = await dom();
  const appels = [];
  d.P.ouvrir('Livrable L', '', d.el('div'));
  d.P.quandFerme(() => appels.push('page'));
  d.P.sur('Nouveau fichier', '', d.el('div'));
  d.P.quandFerme(() => appels.push('question'));
  assert.equal(d.panneaux().length, 2);
  d.touche('Escape');
  assert.deepEqual(appels, ['question'], 'Échap ferme d’abord ce qui est dessus');
  assert.equal(d.panneaux().length, 1);
  assert.equal(d.document.body.querySelector('aside.dessus'), null);
  /* La croix et le voile du dessus. */
  for (const geste of ['croix', 'voile']) {
    d.P.sur('Nouveau fichier', '', d.el('div'));
    d.P.quandFerme(() => appels.push(geste));
    const dessus = d.document.body.querySelector('aside.dessus');
    d.cliquer(geste === 'croix' ? dessus.querySelector('.panneau-fermer') : d.document.body.querySelector('.voile-dessus'));
  }
  assert.deepEqual(appels, ['question', 'croix', 'voile']);
  /* Une question remplacée par une autre par-dessus vaut « Annuler » ; la
   * fermeture de la suivante ne la rappelle pas. */
  d.P.sur('Nouveau fichier', '', d.el('div'));
  d.P.quandFerme(() => appels.push('remplacée'));
  d.P.sur('Motif', '', d.el('div'));
  d.P.fermerSur();
  assert.deepEqual(appels, ['question', 'croix', 'voile', 'remplacée']);
  assert.equal(d.panneaux().length, 1, 'le panneau du dessous est toujours là');
  /* Fermer le panneau ferme aussi ce qui est dessus : chacun est prévenu. */
  d.P.sur('Nouveau fichier', '', d.el('div'));
  d.P.quandFerme(() => appels.push('dessus'));
  d.P.fermer();
  assert.deepEqual(appels.slice(-2), ['dessus', 'page']);
  assert.deepEqual([d.panneaux().length, d.ecoutes('keydown')], [0, 0]);
});

test('AVIS.attente : un statut qui reste jusqu’à ce qu’on le retire, et qu’un refus n’efface pas', async () => {
  const d = await dom();
  const n = d.A.attente('Préparation de « kv.png »…');
  assert.equal(n.getAttribute('role'), 'status', 'un lecteur d’écran l’annonce sans interrompre');
  assert.ok(n.classList.contains('attente'));
  assert.ok(n.isConnected);
  assert.equal(n.querySelector('.avis-t').textContent, 'Préparation de « kv.png »…');
  assert.equal(d.minuteries.length, 0, 'durée 0 : il ne s’efface pas tout seul');
  /* Un refus ou un geste réussi passent à côté de lui sans le retirer. */
  d.A.refus('Image illisible.');
  d.A.fait('Fait.');
  assert.ok(n.isConnected, 'un refus n’efface pas l’attente');
  assert.deepEqual(d.minuteries.map(m => m[1]), [5200, 5200], 'les autres avis gardent leur durée');
  for (const [f] of d.minuteries) f();
  assert.ok(n.isConnected, 'ni le temps');
  d.A.retirer(n);
  assert.equal(n.isConnected, false, 'celui qui l’a posé le retire');
  d.A.retirer(n);
  /* La croix le ferme aussi. */
  const m = d.A.attente('Envoi de « spot.mp4 »…');
  d.cliquer(m.querySelector('.avis-x'));
  assert.equal(m.isConnected, false);
});

/* Sur un téléphone, les avis graves se tiennent en haut de l'écran : la
 * comparaison et la question descendent sous eux (revue-remise.css), pour
 * que leur titre et leur croix restent visibles. */
test('AVIS.grave sur un téléphone : la comparaison descend sous lui, et remonte quand il part', async () => {
  const d = await dom({ telephone: true });
  const corps = d.document.body.style;
  const minuteries = d.minuteries.length;
  const g = d.A.grave('Avis grave.');
  assert.equal(d.minuteries.length, minuteries, 'un avis grave reste jusqu’à ce qu’on le ferme');
  /* Le faux DOM donne 40 px à la colonne des avis graves : 14 de plus. */
  assert.equal(corps.paddingTop, '54px');
  assert.equal(corps.proprietes['--avis-graves'], 'calc(54px + env(safe-area-inset-top, 0px))');
  d.A.retirer(g);
  assert.equal(corps.paddingTop, '');
  assert.equal('--avis-graves' in corps.proprietes, false, 'l’avis retiré, la comparaison remonte');
  /* Au-dessus de 800 px, les avis graves restent dans la pile : rien ne bouge. */
  const large = await dom();
  large.A.grave('Grave.');
  assert.equal('--avis-graves' in large.document.body.style.proprietes, false);
});

/* À 390 px, « : la pièce a changé depuis » commençait une ligne de l'avis
 * grave. Le texte des avis suit la typographie française. */
test('AVIS : le texte suit la typographie française, quel que soit l’avis', async () => {
  const d = await dom();
  const texte = n => n.querySelector('.avis-t').textContent;
  assert.equal(texte(d.A.grave('La validation de la V1 n’a pas été enregistrée : la pièce a changé depuis.')),
    'La validation de la V1 n’a pas été enregistrée\u00a0: la pièce a changé depuis.');
  assert.equal(texte(d.A.refus('« photo.heic » : illisible ici ?')), '«\u00a0photo.heic\u00a0»\u00a0: illisible ici\u00a0?');
  assert.equal(texte(d.A.fait('Fait : 12:30, https://exemple.test')), 'Fait\u00a0: 12:30, https://exemple.test',
    'sans espace avant, rien ne change');
  assert.equal(texte(d.A.action('« kv.jpg » est au dossier.', 'Annuler', null, 0)), '«\u00a0kv.jpg\u00a0» est au dossier.');
  assert.equal(texte(d.A.attente('Préparation de « kv.png »…')), 'Préparation de «\u00a0kv.png\u00a0»…');
  /* Un nom de fichier cité se tient d'un bloc (.nom-cite) : il ne se coupe
   * pas sur un trait d'union. Une phrase citée, non ; le texte lu ne change pas. */
  const avis = d.A.fait('« kv-gh-variante-B.jpg » remplace « kv-gh-variante-A.jpg » : demandé « Agrandir le logo ».');
  assert.equal(texte(avis), '«\u00a0kv-gh-variante-B.jpg\u00a0» remplace «\u00a0kv-gh-variante-A.jpg\u00a0»\u00a0: demandé «\u00a0Agrandir le logo\u00a0».');
  const noms = avis.querySelector('.avis-t').childNodes.filter(n => n.classList && n.classList.contains('nom-cite'));
  assert.deepEqual(noms.map(n => n.textContent), ['«\u00a0kv-gh-variante-B.jpg\u00a0»', '«\u00a0kv-gh-variante-A.jpg\u00a0»']);
  /* La virgule qui suit un nom cité tient avec lui : elle ne commence jamais une ligne. */
  const liste = d.A.fait('« kv-gh-a.jpg », « kv-gh-b.jpg » sont joints à la V1.');
  assert.equal(texte(liste), '«\u00a0kv-gh-a.jpg\u00a0», «\u00a0kv-gh-b.jpg\u00a0» sont joints à la V1.');
  assert.deepEqual(liste.querySelector('.avis-t').childNodes.filter(n => n.classList && n.classList.contains('nom-cite')).map(n => n.textContent),
    ['«\u00a0kv-gh-a.jpg\u00a0»,', '«\u00a0kv-gh-b.jpg\u00a0»']);
  /* Le suivi d'un envoi aussi ; son texte se récrit (redire) sans toucher à
   * la barre que l'envoi y a ajoutée. */
  const suivi = d.A.suivi('Envoi de « kv-gh-variante-B.jpg » (3 Mo)…');
  const t = suivi.querySelector('.avis-t');
  t.appendChild(d.document.createElement('progress'));
  assert.equal(d.A.redire(suivi, 'Envoi de « kv-gh-variante-B.jpg » (3 Mo) : 25\u00a0%'), true);
  assert.deepEqual(t.childNodes.map(n => n.tagName), ['SPAN', 'PROGRESS'], 'la barre reste');
  assert.equal(texte(suivi), 'Envoi de «\u00a0kv-gh-variante-B.jpg\u00a0» (3 Mo)\u00a0: 25\u00a0%');
  assert.equal(suivi.querySelector('.nom-cite').textContent, '«\u00a0kv-gh-variante-B.jpg\u00a0»');
});
