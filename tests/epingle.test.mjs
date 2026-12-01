/* Poser un point sur un visuel, du doigt comme de la souris (app/epingle.js),
 * et ce que l'écran d'annotation en dessine (app/annotation.js).
 *
 * Sans navigateur : un DOM réduit à ce que le module touche. Le parcours
 * (tests/parcours.mjs) et la page du client (tests/revue-client-page.mjs)
 * vérifient la zone tactile de 44 px dans un vrai Chrome. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

class Noeud {
  constructor(nom) {
    this.tagName = String(nom).toUpperCase(); this.childNodes = []; this.parentNode = null;
    this.attributs = {}; this.ecouteurs = {}; this.className = ''; this.style = {}; this.texte = '';
    this.cadre = { left: 0, top: 0, width: 0, height: 0 };
  }
  appendChild(n) { if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; this.childNodes.push(n); return n; }
  removeChild(n) { this.childNodes = this.childNodes.filter(x => x !== n); n.parentNode = null; return n; }
  setAttribute(k, v) { this.attributs[k] = String(v); }
  getAttribute(k) { return k in this.attributs ? this.attributs[k] : null; }
  hasAttribute(k) { return k in this.attributs; }
  addEventListener(t, f) { (this.ecouteurs[t] ||= []).push(f); }
  get textContent() { return this.texte + this.childNodes.map(n => n.textContent).join(''); }
  set textContent(t) { this.childNodes = []; this.texte = String(t); }
  getBoundingClientRect() { return this.cadre; }
  descendants() { return this.childNodes.flatMap(n => [n, ...n.descendants()]); }
  querySelectorAll(sel) {
    assert.equal(sel, '[data-epingle]');
    return this.descendants().filter(n => n.hasAttribute('data-epingle'));
  }
  closest(sel) {
    assert.equal(sel, '[data-epingle]');
    for (let n = this; n; n = n.parentNode) if (n.hasAttribute('data-epingle')) return n;
    return null;
  }
}
function toucher(cible, clientX, clientY) {
  const e = { target: cible, clientX, clientY, arrete: false, stopPropagation() { this.arrete = true; } };
  for (let n = cible; n && !e.arrete; n = n.parentNode) for (const f of n.ecouteurs.click || []) f.call(n, e);
}

async function epingle() {
  const sandbox = { document: { createElement: t => new Noeud(t) } };
  sandbox.window = sandbox;
  vm.runInContext(await readFile(new URL('../app/epingle.js', import.meta.url), 'utf8'), vm.createContext(sandbox));
  return sandbox.EPINGLE;
}

test('la position se dit en pourcentage du cadre, au dixième, bornée entre 0 et 100', async () => {
  const E = await epingle();
  const cadre = { getBoundingClientRect: () => ({ left: 100, top: 50, width: 400, height: 300 }) };
  assert.deepEqual({ ...E.position({ clientX: 300, clientY: 200 }, cadre) }, { x: 50, y: 50 });
  assert.deepEqual({ ...E.position({ clientX: 101, clientY: 51 }, cadre) }, { x: 0.3, y: 0.3 });
  assert.deepEqual({ ...E.position({ clientX: 333, clientY: 177 }, cadre) }, { x: 58.3, y: 42.3 });
  // Un toucher qui déborde du cadre (le doigt est plus large que le bord) reste sur le visuel.
  assert.deepEqual({ ...E.position({ clientX: 20, clientY: 900 }, cadre) }, { x: 0, y: 100 });
  assert.deepEqual({ ...E.position({ clientX: 9000, clientY: -9 }, cadre) }, { x: 100, y: 0 });
  // Un cadre sans taille (pas encore affiché) ne pose rien.
  assert.equal(E.position({ clientX: 1, clientY: 1 }, { getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) }), null);
});

test('la toile dessine les points qui ont une position, et seulement eux', async () => {
  const E = await epingle();
  const image = new Noeud('img');
  const t = E.toile({ classe: 'rc-toile', classePoint: 'rc-point', contenu: image, points: [
    { x: 10, y: 20, titre: 'Agrandir le logo', classes: ['attente'] },
    { x: null, y: null, titre: 'À 0:12' },
    { x: '40', y: 40, titre: 'Une position en texte' },
    { x: 70, y: 80, libelle: 7 },
  ] });
  assert.equal(t.noeud.className, 'rc-toile');
  assert.equal(t.noeud.childNodes[0], image, 'le visuel est dans la toile');
  const reperes = t.noeud.querySelectorAll('[data-epingle]');
  assert.deepEqual(reperes.map(r => [r.className, r.style.left, r.style.top, r.textContent, r.type]),
    [['rc-point attente', '10%', '20%', '1', 'button'], ['rc-point', '70%', '80%', '7', 'button']]);
  assert.equal(reperes[0].getAttribute('aria-label'), 'Point 1 : Agrandir le logo');
  assert.equal(reperes[0].title, 'Agrandir le logo');
  // Redessiner remplace les repères, sans toucher au visuel.
  t.dessiner([{ x: 50, y: 50 }]);
  assert.equal(t.noeud.querySelectorAll('[data-epingle]').length, 1);
  assert.equal(t.noeud.childNodes[0], image);
  t.dessiner([]);
  assert.equal(t.noeud.querySelectorAll('[data-epingle]').length, 0);
});

test('toucher le visuel pose un point ; toucher un repère le choisit sans en poser un autre', async () => {
  const E = await epingle();
  const poses = [], choisis = [];
  const image = new Noeud('img');
  const t = E.toile({ contenu: image, points: [{ id: 'AN-1', x: 25, y: 25 }],
    poser: (x, y) => poses.push([x, y]), choisir: (pt, i) => choisis.push([pt.id, i]) });
  assert.equal(t.noeud.className, 'ep-toile', 'une classe par défaut');
  t.noeud.cadre = { left: 0, top: 0, width: 200, height: 100 };
  toucher(image, 150, 25);
  assert.deepEqual(poses, [[75, 25]]);
  const repere = t.noeud.querySelectorAll('[data-epingle]')[0];
  assert.equal(repere.className, 'ep-point');
  toucher(repere, 50, 25);
  assert.deepEqual(choisis, [['AN-1', 0]]);
  assert.deepEqual(poses, [[75, 25]], 'le repère touché ne pose pas de point dessous');
  // Sans `poser`, la toile se regarde seulement.
  const lecture = E.toile({ contenu: new Noeud('img'), points: [] });
  assert.equal((lecture.noeud.ecouteurs.click || []).length, 0);
});

test('aucun effet au chargement : le module ne lit ni n’écrit rien avant d’être appelé', async () => {
  const source = await readFile(new URL('../app/epingle.js', import.meta.url), 'utf8');
  const appels = [];
  const espion = new Proxy({}, { get: (_, k) => { appels.push(String(k)); return () => {}; } });
  const sandbox = { document: espion, fetch: espion, setTimeout: espion, setInterval: espion, APP: espion, O: espion, DEPOT: espion };
  sandbox.window = sandbox;
  vm.runInContext(source, vm.createContext(sandbox));
  assert.deepEqual(appels, []);
  assert.deepEqual(Object.keys(sandbox.EPINGLE).sort(), ['position', 'toile']);
});

/* ————— Ce que l'écran d'annotation dessine ————— */

async function annot() {
  const sandbox = { O: { el() {}, joli: q => 'le ' + q }, DEPOT: { trouve: () => null } };
  sandbox.window = sandbox;
  vm.runInContext(await readFile(new URL('../app/annotation.js', import.meta.url), 'utf8'), vm.createContext(sandbox));
  return sandbox.ANNOT;
}

test('les repères d’une page : ceux posés à un endroit de cette page, numérotés comme la colonne', async () => {
  const A = await annot();
  const ann = [
    { id: 'AN-1', x: 10, y: 10, texte: 'Logo', statut: 'aTraiter', instant: null },
    { id: 'AN-2', x: null, y: null, texte: 'À 0:12', statut: 'aTraiter', instant: 12 },
    { id: 'AN-3', x: 30, y: 30, texte: 'Mention légale', statut: 'traite', instant: null, page: 2 },
    { id: 'AN-4', x: 40, y: 40, texte: 'Prix', statut: 'ecarte', page: 1 },
  ];
  const page1 = A.pointsDeToile(ann, 1, 'AN-4');
  assert.deepEqual(page1.map(p => [p.id, p.libelle, p.classes.join(' ')]), [['AN-1', '1', 'attente'], ['AN-4', '4', 'terne actif']]);
  assert.deepEqual(A.pointsDeToile(ann, 2, null).map(p => [p.id, p.libelle, p.classes.join(' ')]), [['AN-3', '3', 'vert']]);
  // Une page illisible se lit comme la première.
  assert.deepEqual([A.pageDe({ page: 'deux' }), A.pageDe({ page: 0 }), A.pageDe({ page: 3 }), A.pageDe({})], [1, 1, 3, 1]);
});

test('les pages d’une pièce : seulement s’il y en a plusieurs, en images', async () => {
  const A = await annot();
  assert.deepEqual([...A.pagesDe({})], []);
  assert.deepEqual([...A.pagesDe({ pages: ['assets/review/p1.jpg'] })], [], 'une page n’est pas un document en pages');
  assert.deepEqual([...A.pagesDe({ pages: ['assets/review/p1.jpg', '', 3, 'assets/review/p2.jpg'] })],
    ['assets/review/p1.jpg', 'assets/review/p2.jpg']);
  assert.deepEqual([...A.pagesDe({ pages: 'assets/review/p1.jpg' })], []);
});

test('sous un retour : qui, par le lien client s’il y a lieu, quand, la version, la page', async () => {
  const A = await annot();
  assert.equal(A.ligneMeta({ auteurLibre: 'Awa Ndiaye', source: 'lien', quand: '2026-12-01', version: 2, page: 3 }),
    'Awa Ndiaye · par le lien client · le 2026-12-01 · V2 · page 3');
  assert.equal(A.ligneMeta({ quand: '2026-12-01', version: 1 }), 'client · le 2026-12-01 · V1');
  assert.equal(A.ligneMeta({ auteurLibre: 'Poste', quand: 'x' }), 'Poste · le x · V1');
});
