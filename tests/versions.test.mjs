// Les versions empilées d'une pièce et leur comparaison (versions-livrable.js,
// comparer.js), rejouées dans le bac à sable des décisions : vrais modules,
// horloge et hasard figés, faux DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { bac, semer, projet, livrable, PERSONNES, bouton, cliquer } from './decisions-scenarios.mjs';

const app = fileURLToPath(new URL('../app/', import.meta.url));
const copie = x => JSON.parse(JSON.stringify(x));

function parcourir(n, test, out = []) {
  if (!n || typeof n !== 'object') return out;
  if (test(n)) out.push(n);
  for (const e of n.childNodes || []) parcourir(e, test, out);
  return out;
}
const texte = n => (n && n.textContent) || '';
/* Le texte tel qu'on le lit, espaces insécables comprises comme des espaces ;
 * et la règle française appliquée à un texte attendu (O.typo), avec « la V2 »
 * qui ne se coupe pas entre l'article et le numéro. */
const plat = t => String(t).replace(/\u00a0/g, ' ');
const fr = t => t.replace(/ ([:;?!»])/g, '\u00a0$1').replace(/« /g, '«\u00a0').replace(/\b(la|La) V(\d)/g, '$1\u00a0V$2');

async function installation(versions, extra = {}) {
  const s = await bac(app, 41);
  s.ctx.URL = URL;
  for (const nom of ['production', 'image', 'versions-livrable', 'comparer']) await s.charger(nom);
  semer(s.ctx, { personnes: PERSONNES, projets: [projet('P', { livrables: [livrable('L', { versions, ...extra })] })] });
  const p = s.ctx.DEPOT.trouve('projets', 'P');
  return { s, p, l: p.livrables[0], V: s.ctx.VERSIONS };
}

/* L'écran de décision de la version en cours (vue-asset.js, revue), avec de
 * quoi le dessiner hors de l'application ; et ce qui s'y lit au-dessus des
 * boutons de décision. */
async function ecran(x) {
  if (!x.s.interne['vue-asset']) {
    for (const nom of ['kv-modele', 'feedback', 'annotation']) await x.s.charger(nom);
    await x.s.charger('vue-asset', ['revue', 'precedente', 'archive']);
    const el = x.s.ctx.O.el;
    x.s.ctx.UI = new Proxy({ banniere: (ton, t) => el('div', {}, t), eti: t => el('span.eti', {}, t) }, { get: (t, k) => t[k] || (() => el('div')) });
    x.s.ctx.VUE_LIVRABLE = { validationEnCours: () => null, valideeAilleurs: () => false, decider: () => el('div'), controles: () => el('div'),
      changerDecision: () => el('div') };
  }
  return x.s.interne['vue-asset'].revue(x.p, x.l, x.s.ctx.REMISE.versionCourante(x.l), (c, n) => '#' + c + (n || ''), () => {});
}
const avantDe = async x => texte(parcourir(await ecran(x), n => /rvp-avant/.test(n.className || ''))[0]);
const images = n => parcourir(n, x => x.tagName === 'IMG').map(x => x.getAttribute('src') || x.src);

test('soumettre numérote la version en cours, sans compter les fermetures', async () => {
  const { s, p, l, V } = await installation([], { version: 1 });
  let e = V.soumettre(p, l);
  assert.deepEqual([e.n, l.version, e.verdict], [1, 1, null], 'une pièce jamais soumise soumet sa V1');
  /* Le poste ouvert n'est pas une attribution (en mode authentifié, c'est
   * toujours le titulaire) : `par` ne s'écrit que s'il est donné. */
  assert.equal('par' in e, false, 'personne n’est désigné à sa place');
  assert.equal(e.visuel, null, 'sans visuel, la version le dit');
  e.verdict = 'retour';
  e = V.soumettre(p, l);
  assert.deepEqual([e.n, l.version], [2, 2], 'une version déjà soumise passe à la suivante');
  /* « Nouvelle version » (VERSION.ouvrir) ferme la V2 et ouvre la V3 :
   * la soumettre donne la V3, pas une V4 (l'ancien « nombre d'entrées + 1 »). */
  l.versions[1].verdict = 'retour';
  s.ctx.VERSION.ouvrir(l, 'client', 'Le logo plus grand', null);
  assert.equal(l.version, 3);
  e = V.soumettre(p, l);
  assert.deepEqual([e.n, l.version, l.versions.length], [3, 3, 4]);
  assert.ok(s.ctx.DEPOT.journal().some(j => j.action === 'soumission' && /V3$/.test(j.quoi || j.detail || JSON.stringify(j))),
    'la soumission est au journal');
});

test('déposer un visuel ouvre la version suivante ; la précédente garde le sien', async () => {
  const { p, l, V } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour', motif: 'Agrandir le pack',
    juge_le: '2026-11-04T08:00:00.000Z' }], { version: 1, vignette: 'assets/review/livrables/L-v1.jpg' });
  const avant = copie(l.versions[0]);
  assert.equal(avant.visuel, undefined, 'une version écrite avant ce module n’a pas de champ visuel');
  const e = V.deposer(p, l, { vignette: 'assets/review/livrables/L-v2.jpg' });
  assert.equal(e.n, 2);
  assert.equal(l.vignette, 'assets/review/livrables/L-v2.jpg');
  const garde = copie(l.versions[0].visuel);
  assert.match(garde.garde_le, /^2026-11-10T/, 'gardé au dépôt de la V2, et daté');
  delete garde.garde_le;
  /* Son image n'est pas au dossier (l'ancien bouton du visuel ne l'y
   * inscrivait pas) : rien ne date son dépôt. Elle quitte la pièce, et
   * c'est presque toujours celle de la V1 : la V1 la garde, en la disant
   * déduite. */
  assert.deepEqual(garde, { vignette: 'assets/review/livrables/L-v1.jpg', type: 'image', deduit: true }, 'la V1 garde son visuel');
  assert.deepEqual(copie(e.visuel), { vignette: 'assets/review/livrables/L-v2.jpg', type: 'image' });
  assert.equal(l.versions[0].motif, 'Agrandir le pack', 'la décision de la V1 ne bouge pas');
  assert.equal(V.visuelDe(l, 1).vignette, 'assets/review/livrables/L-v1.jpg');
  assert.equal(V.visuelDe(l, 2).vignette, 'assets/review/livrables/L-v2.jpg');
  assert.equal(V.precedente(l).numero, 1);
  assert.equal(V.precedente(l).decision.motif, 'Agrandir le pack');
  assert.equal(V.suivante(l, 1).numero, 2);
  assert.deepEqual(copie(V.comparables(l)), [1, 2]);
  assert.deepEqual(copie(V.pile(l).map(x => [x.numero, x.courante, x.decision && x.decision.verdict])), [[2, true, null], [1, false, 'retour']]);
  /* Un rendu de revue resté d'un ancien dépôt ne passe plus devant la nouvelle image. */
  l.review = 'assets/review/livrables/ancien.mp4';
  V.deposer(p, l, { vignette: 'assets/review/livrables/L-v3.jpg' });
  assert.equal(l.review, undefined);
  assert.equal(V.visuelDe(l, 3).vignette, 'assets/review/livrables/L-v3.jpg');
});

test('une version soumise sur l’image d’avant garde cette image quand la suivante arrive', async () => {
  /* La V3 a apporté l'image (son fichier, posé avant sa décision) ; la V4,
   * soumise sans nouveau fichier, la montrait. La V5 déposée ne la lui
   * retire pas. */
  const { p, l, V } = await installation([
    { n: 3, soumis_le: '2026-10-01T08:00:00.000Z', verdict: 'approuve', juge_le: '2026-10-02T08:00:00.000Z' },
    { n: 4, soumis_le: '2026-10-05T08:00:00.000Z', verdict: 'retour', motif: 'Agrandir le logo', juge_le: '2026-10-06T08:00:00.000Z' },
  ], { version: 4, vignette: 'assets/review/livrables/L-v3.jpg',
    fichiers: [{ id: 'F-3', type: 'asset', nom: 'v3.jpg', emplacement: 'assets/review/livrables/L-v3.jpg', version: 3,
      quand: '2026-09-30T08:00:00.000Z' }] });
  assert.equal(V.proprietaire(l), 3);
  assert.equal(V.visuelDe(l, 4).vignette, 'assets/review/livrables/L-v3.jpg');
  const c = V.choix(l);
  assert.deepEqual([c.action, c.suivant, c.parDefaut], ['demander', 5, 'nouvelle'], 'des modifs demandées sur une image héritée : la V5');
  V.deposer(p, l, { vignette: 'assets/review/livrables/L-v5.jpg' });
  assert.deepEqual(copie(l.versions.map(v => [v.n, v.visuel && v.visuel.vignette])),
    [[3, 'assets/review/livrables/L-v3.jpg'], [4, 'assets/review/livrables/L-v3.jpg'], [5, 'assets/review/livrables/L-v5.jpg']]);
  assert.equal(V.visuelDe(l, 4).vignette, 'assets/review/livrables/L-v3.jpg');
  assert.equal(V.precedente(l).decision.motif, 'Agrandir le logo');
});

test('une version écrite avant ce module retrouve son visuel, ou dit qu’il n’a pas été conservé', async () => {
  const { s, p, l, V } = await installation([
    { n: 1, soumis_le: '2026-10-01T08:00:00.000Z', verdict: 'retour', juge_le: '2026-10-02T08:00:00.000Z' },
    { n: 2, soumis_le: '2026-10-05T08:00:00.000Z', verdict: 'retour', juge_le: '2026-10-06T08:00:00.000Z' },
  ], { version: 2, vignette: 'assets/review/vignettes/v2.jpg',
    fichiers: [{ id: 'F-1', type: 'asset', nom: 'kv-v1.jpg', emplacement: 'assets/review/livrables/L-f-1.jpg', version: 1,
      quand: '2026-09-30T08:00:00.000Z' }] });
  assert.equal(V.visuelDe(l, 1).vignette, 'assets/review/livrables/L-f-1.jpg', 'le fichier posé avant la décision de la V1 la montre encore');
  assert.equal(V.visuelDe(l, 2).vignette, 'assets/review/vignettes/v2.jpg');
  l.fichiers = [];
  const absent = V.visuelDe(l, 1);
  assert.equal(absent.absent, true);
  assert.equal(V.texteAbsent(absent), "Visuel non conservé\u00a0: La Barre ne gardait alors que le dernier visuel d'une pièce.");
  /* La date dite est celle où la base a commencé à garder chaque visuel, avec
   * son année, même quand c'est celle d'aujourd'hui : à côté d'une version
   * de l'an passé, « avant le 27 nov. » se lirait comme une date de l'an passé. */
  V.deposer(p, l, { vignette: 'assets/review/livrables/L-v3.jpg' }, { quand: '2026-11-27T09:00:00.000Z' });
  assert.equal(V.texteAbsent(V.visuelDe(l, 1)), "Visuel non conservé (avant le\u00a027\u00a0nov.\u00a02026)\u00a0: La Barre ne gardait alors que le dernier visuel d'une pièce.");
  assert.equal(V.visuelDe(l, 2).vignette, 'assets/review/vignettes/v2.jpg', 'la V2 a gardé le sien au dépôt de la V3');
  /* Une version qui n'avait pas de visuel le dit, sans parler de conservation. */
  const sans = await installation([], { version: 1 });
  sans.V.soumettre(sans.p, sans.l);
  sans.l.versions[0].verdict = 'retour';
  sans.V.deposer(sans.p, sans.l, { vignette: 'assets/review/livrables/x.jpg' });
  assert.equal(sans.V.texteAbsent(sans.V.visuelDe(sans.l, 1)), 'Aucun visuel déposé sur la\u00a0V1.');
  void s;
});

/* Avant ce module, « Soumettre une version » ne recevait pas de fichier : le
 * fichier de la V2 se posait pendant que la pièce était encore en V1, et
 * portait donc le numéro 1. C'est sa date qui dit à quelle version il
 * appartient : posé après la décision sur la V1, il est celui de la V2. */
test('deux fichiers étiquetés V1 : la date dit lequel est celui de la V2, avant et après le dépôt de la V3', async () => {
  const versions = [
    { n: 1, soumis_le: '2026-10-01T08:00:00.000Z', verdict: 'retour', motif: 'Logo plus grand', juge_le: '2026-10-02T08:00:00.000Z' },
    { n: 2, soumis_le: '2026-10-05T08:00:00.000Z', verdict: 'retour', motif: 'Fond plus clair', juge_le: '2026-10-06T08:00:00.000Z' },
  ];
  const fichiers = [
    { id: 'F1', type: 'asset', nom: 'v1.jpg', emplacement: 'assets/review/livrables/L-f-v1.jpg', version: 1, quand: '2026-09-30T08:00:00.000Z' },
    { id: 'F2', type: 'asset', nom: 'v2.jpg', emplacement: 'assets/review/livrables/L-f-v2.jpg', version: 1, quand: '2026-10-03T08:00:00.000Z' },
  ];
  const { s, p, l, V } = await installation(copie(versions), { version: 2, vignette: 'assets/review/livrables/L-f-v2.jpg', fichiers: copie(fichiers) });
  assert.equal(V.proprietaire(l), 2, 'le fichier posé après la décision sur la V1 est celui de la V2');
  assert.equal(V.visuelDe(l, 1).vignette, 'assets/review/livrables/L-f-v1.jpg', 'la V1 montre son propre fichier, pas l’image corrigée');
  assert.equal(V.visuelDe(l, 2).vignette, 'assets/review/livrables/L-f-v2.jpg');
  assert.ok(s.ctx.COMPARER.bouton(p, l, 1, 2), 'les deux versions se comparent');
  V.deposer(p, l, { vignette: 'assets/review/livrables/L-f-v3.jpg' });
  assert.deepEqual(copie(l.versions.map(v => [v.n, v.visuel && v.visuel.vignette])),
    [[1, null], [2, 'assets/review/livrables/L-f-v2.jpg'], [3, 'assets/review/livrables/L-f-v3.jpg']],
    'la V2 garde son image ; rien n’est écrit sur la V1 par déduction');
  assert.deepEqual([1, 2, 3].map(n => V.visuelDe(l, n).vignette),
    ['assets/review/livrables/L-f-v1.jpg', 'assets/review/livrables/L-f-v2.jpg', 'assets/review/livrables/L-f-v3.jpg']);
  assert.deepEqual(copie(V.comparables(l)), [1, 2, 3]);

  /* Sans date, rien ne s'attribue : la V1 dit que son visuel n'a pas été
   * conservé, plutôt que de montrer l'image de la V2, et le dépôt de la V3
   * ne lui en écrit aucun. */
  const sansDate = fichiers.map(({ quand, ...f }) => f);
  const doute = await installation(copie(versions), { version: 2, vignette: 'assets/review/livrables/L-f-v2.jpg', fichiers: sansDate });
  assert.equal(doute.V.proprietaire(doute.l), null);
  assert.equal(doute.V.visuelDe(doute.l, 1).absent, true);
  assert.equal(doute.V.visuelDe(doute.l, 2).vignette, 'assets/review/livrables/L-f-v2.jpg', 'la version en cours montre le visuel de la pièce');
  assert.equal(doute.s.ctx.COMPARER.bouton(doute.p, doute.l, 1, 2), null);
  doute.V.deposer(doute.p, doute.l, { vignette: 'assets/review/livrables/L-f-v3.jpg' });
  assert.deepEqual(copie(doute.l.versions.map(v => [v.n, v.visuel && v.visuel.vignette])),
    [[1, null], [2, 'assets/review/livrables/L-f-v2.jpg'], [3, 'assets/review/livrables/L-f-v3.jpg']]);
  assert.match(doute.V.texteAbsent(doute.V.visuelDe(doute.l, 1)), /^Visuel non conservé/);

  /* Un fichier dont le numéro contredit la date (étiqueté V3, posé pendant
   * la V1) n'est attribué à aucune version. */
  const contredit = await installation(copie(versions), { version: 2, vignette: 'assets/review/livrables/L-f-v2.jpg',
    fichiers: [{ ...fichiers[0], version: 3 }, fichiers[1]] });
  assert.equal(contredit.V.visuelDe(contredit.l, 1).absent, true);
});

/* L'ancien flux, pris au moment du déploiement : la V1 a reçu « Modifs
 * demandées », le fichier corrigé est déjà posé (étiqueté V1, puisque la
 * pièce est encore en V1), et la V2 n'est pas encore soumise. Le visuel que
 * la pièce montre est donc celui de la V2 : aucun geste ne l'écrit sur la
 * V1, qui garde son propre fichier, ou dit que le sien n'a pas été conservé. */
test('un visuel posé après la décision de la version en cours n’est pas écrit sur elle : soumettre, déposer, « Nouvelle version »', async () => {
  const versions = [{ n: 1, soumis_le: '2026-10-01T08:00:00.000Z', verdict: 'retour', motif: 'Logo plus grand', juge_le: '2026-10-02T08:00:00.000Z' }];
  const F1 = { id: 'F1', type: 'asset', nom: 'v1.jpg', emplacement: 'assets/review/livrables/L-f-v1.jpg', version: 1, quand: '2026-09-30T08:00:00.000Z' };
  const F2 = { id: 'F2', type: 'asset', nom: 'v2.jpg', emplacement: 'assets/review/livrables/L-f-v2.jpg', version: 1, quand: '2026-10-03T08:00:00.000Z' };
  const F3 = 'assets/review/livrables/L-f-v3.jpg';
  const piece = async (fichiers = [F1, F2]) =>
    installation(copie(versions), { version: 1, vignette: F2.emplacement, fichiers: copie(fichiers) });
  const vignettes = (V, l, ns) => ns.map(n => V.visuelDe(l, n).vignette || null);

  /* Soumettre une version, puis déposer la V3 et ouvrir la V4 par
   * « Nouvelle version » : la V1 garde F1 à chaque geste, la V2 garde F2. */
  const a = await piece();
  const v2 = a.V.soumettre(a.p, a.l);
  assert.equal(v2.n, 2);
  assert.equal(a.l.versions[0].visuel.vignette, F1.emplacement, 'la V1 garde son propre fichier, pas l’image corrigée');
  assert.deepEqual(vignettes(a.V, a.l, [1, 2]), [F1.emplacement, F2.emplacement]);
  assert.ok(a.s.ctx.COMPARER.bouton(a.p, a.l, 1, 2), '« Comparer » est offert entre la V1 et la V2');
  for (const nom of ['kv-modele', 'feedback', 'annotation']) await a.s.charger(nom);
  await a.s.charger('vue-asset', ['revue']);
  const el = a.s.ctx.O.el;
  a.s.ctx.UI = new Proxy({ banniere: (ton, t) => el('div', {}, t), eti: t => el('span', {}, t) }, { get: (t, k) => t[k] || (() => el('div')) });
  a.s.ctx.VUE_LIVRABLE = { validationEnCours: () => null, valideeAilleurs: () => false, decider: () => el('div'), controles: () => el('div') };
  const revue = a.s.interne['vue-asset'].revue(a.p, a.l, a.s.ctx.REMISE.versionCourante(a.l), (c, n) => '#' + c + (n || ''), () => {});
  const avant = texte(parcourir(revue, n => /rvp-avant/.test(n.className || ''))[0]);
  assert.doesNotMatch(avant, /Même visuel/, 'un nouveau fichier a bien été déposé pour la V2');
  assert.match(avant, /Comparer avec la V1/);
  a.l.versions[1].verdict = 'retour';
  a.l.versions[1].juge_le = '2026-10-06T08:00:00.000Z';
  a.V.deposer(a.p, a.l, { vignette: F3 });
  a.s.ctx.VERSION.ouvrir(a.l, 'client', 'Le prix change', null);
  assert.equal(a.l.version, 4);
  assert.deepEqual(vignettes(a.V, a.l, [1, 2, 3, 4]), [F1.emplacement, F2.emplacement, F3, F3]);

  /* « Nouvelle version » depuis la V1 : la photo archivée par la fermeture
   * montre F2, mais la V1 reste F1, et la V2 ouverte montre F2. */
  const b = await piece();
  b.s.ctx.VERSION.ouvrir(b.l, 'client', 'Le logo plus grand', null);
  /* La photo de la fermeture laisse de côté l'image posée après la décision :
   * même lue par une version de La Barre qui ne connaît pas les dates (un
   * retour arrière), elle ne la donne pas à la V1. */
  assert.deepEqual([b.l.versions[1].etat.vignette, b.l.versions[1].etat.avaitVisuel], [undefined, true],
    'la fermeture ne photographie pas l’image de la version suivante');
  assert.deepEqual(vignettes(b.V, b.l, [1, 2]), [F1.emplacement, F2.emplacement]);
  assert.ok(b.s.ctx.COMPARER.bouton(b.p, b.l, 1, 2));

  /* « Déposer comme V2 » un troisième fichier : la V1 garde F1, la V2 montre F3. */
  const c = await piece();
  c.V.deposer(c.p, c.l, { vignette: F3 });
  assert.deepEqual(vignettes(c.V, c.l, [1, 2]), [F1.emplacement, F3]);

  /* Sans fichier à elle, la V1 ne reçoit rien : « Visuel non conservé »,
   * plutôt que l'image corrigée ; par chacun des trois gestes. */
  for (const geste of [x => x.V.soumettre(x.p, x.l), x => x.V.deposer(x.p, x.l, { vignette: F3 }),
    x => x.s.ctx.VERSION.ouvrir(x.l, 'client', 'Motif', null)]) {
    const d = await piece([F2]);
    geste(d);
    assert.equal(d.l.versions[0].visuel, undefined, 'rien n’est écrit sur la V1');
    const v1 = d.V.visuelDe(d.l, 1);
    assert.equal(v1.absent, true);
    assert.match(d.V.texteAbsent(v1), /^Visuel non conservé/);
  }
  /* L'avis du dépôt ne dit pas alors que la V1 « garde son visuel ». */
  const e = await piece([F2]);
  const nav = navigateur(e.s);
  e.s.ctx.IMAGE.accueillir(e.l, { name: 'kv-v2.jpg', type: 'image/jpeg', size: 2048 }, () => {});
  cliquer(bouton(e.s.dernier(), 'Déposer comme\u00a0V2'));
  await attendre();
  assert.equal(nav.faits.pop(), fr('« kv-v2.jpg » devient la V2 de Livrable L.'));
});

/* L'ancien bouton du visuel (« Poser un visuel », « Remplacer le visuel »)
 * écrivait l'image dans vignettes/ sans l'inscrire au dossier : rien ne date
 * son dépôt. Sur une V1 déjà jugée, cette image peut être celle que le DC a
 * regardée, ou déjà la correction posée pour la V2, avant « Soumettre une
 * version ». Un fichier daté posé pendant la V1 passe devant elle. Sans lui :
 * soumise sans nouveau fichier, l'image passe à la V2 et la V1 n'en garde
 * rien ; quand elle quitte la pièce (un nouveau fichier, « Nouvelle
 * version »), la V1 la garde, marquée déduite. Jamais l'écran n'affirme
 * « Même visuel » d'après elle. */
test('un visuel sans date sur une version jugée ne s’écrit pas sur elle comme sûr, et ne fait jamais dire « Même visuel »', async () => {
  const V1 = [{ n: 1, soumis_le: '2026-10-01T08:00:00.000Z', verdict: 'retour', motif: 'Logo plus grand', juge_le: '2026-10-02T08:00:00.000Z' }];
  const F1 = { id: 'F1', type: 'asset', nom: 'v1.jpg', emplacement: 'assets/review/livrables/L-f-v1.jpg', version: 1, quand: '2026-09-30T08:00:00.000Z' };
  const X = 'assets/review/vignettes/vig-corrige.jpg';
  const piece = fichiers => installation(copie(V1), { version: 1, vignette: X, fichiers: copie(fichiers) });

  /* « Soumettre une version » : sans F1, la V1 dit que son visuel n'a pas
   * été conservé ; avec F1, elle le montre, et la comparaison s'offre. */
  const a = await piece([]);
  a.V.soumettre(a.p, a.l);
  assert.equal(a.l.versions[0].visuel, undefined, 'rien n’est écrit sur la V1');
  assert.match(a.V.texteAbsent(a.V.visuelDe(a.l, 1)), /^Visuel non conservé/);
  assert.equal(a.V.visuelDe(a.l, 2).vignette, X, 'la V2 montre l’image soumise');
  assert.equal(await avantDe(a), 'Modifs demandées sur la V1 : « Logo plus grand »', 'ni « Même visuel » ni comparaison');
  const b = await piece([F1]);
  b.V.soumettre(b.p, b.l);
  assert.deepEqual(copie(b.l.versions[0].visuel).vignette, F1.emplacement, 'la V1 garde son fichier daté, pas l’image sans date');
  assert.equal(b.l.versions[0].visuel.deduit, undefined);
  assert.equal(await avantDe(b), 'Modifs demandées sur la V1 : « Logo plus grand »Comparer avec la V1');

  /* « Déposer comme V2 » et « Nouvelle version » : l'image quitte la pièce,
   * ou sa version se ferme. Sans F1, la V1 la garde, déduite ; avec F1, F1. */
  const gestes = [x => x.V.deposer(x.p, x.l, { vignette: 'assets/review/livrables/L-f-v2.jpg' }),
    x => x.s.ctx.VERSION.ouvrir(x.l, 'client', 'Le prix change', null)];
  for (const geste of gestes) {
    const c = await piece([]);
    geste(c);
    assert.deepEqual(copie(c.V.visuelDe(c.l, 1)), { vignette: X, type: 'image', deduit: true });
    const d = await piece([F1]);
    geste(d);
    assert.deepEqual(copie(d.V.visuelDe(d.l, 1)), { vignette: F1.emplacement, type: 'image' });
  }
  /* La V2 ouverte par « Nouvelle version », soumise sans nouveau fichier,
   * montre l'image que la V1 garde, déduite : l'écran ne dit pas « Même
   * visuel », et ne propose pas de comparer deux fois la même image. */
  const e = await piece([]);
  e.s.ctx.VERSION.ouvrir(e.l, 'client', 'Le prix change', null);
  e.V.soumettre(e.p, e.l);
  assert.equal(e.V.visuelDe(e.l, 2).vignette, X);
  assert.equal(e.s.ctx.COMPARER.bouton(e.p, e.l, 1, 2), null);
  assert.doesNotMatch(await avantDe(e), /Même visuel/);
  assert.equal(e.V.memeQue(e.l, 2), null, 'ni la pile');
  /* Le même enchaînement sur une image datée d'avant la décision : là, c'est
   * sûr, et l'écran le dit. */
  const f = await installation(copie(V1), { version: 1, vignette: F1.emplacement, fichiers: copie([F1]) });
  f.s.ctx.VERSION.ouvrir(f.l, 'client', 'Le prix change', null);
  f.V.soumettre(f.p, f.l);
  assert.match(await avantDe(f), /Même visuel que la V1 : aucun nouveau fichier déposé\.$/);
  assert.equal(f.V.memeQue(f.l, 2), 1, 'la pile aussi');
});

/* Avant tout geste, une pièce de l'ancien flux : la version en cours a reçu
 * sa décision, et le fichier corrigé a été posé ensuite, pour la suivante.
 * Son écran, sa pile et sa comparaison montrent ce qui a été jugé, et disent
 * ce qui attend. */
test('une version jugée dont la pièce montre un fichier posé après sa décision montre ce qui a été jugé, et dit ce qui attend', async () => {
  const V1 = { n: 1, soumis_le: '2026-10-01T08:00:00.000Z', verdict: 'retour', motif: 'Logo plus grand', juge_le: '2026-10-02T08:00:00.000Z' };
  const F1 = { id: 'F1', type: 'asset', nom: 'v1.jpg', emplacement: 'assets/review/livrables/L-f-v1.jpg', version: 1, quand: '2026-09-30T08:00:00.000Z' };
  const F2 = { id: 'F2', type: 'asset', nom: 'v2.jpg', emplacement: 'assets/review/livrables/L-f-v2.jpg', version: 1, quand: '2026-10-03T08:00:00.000Z' };
  const x = await installation([copie(V1)], { version: 1, vignette: F2.emplacement, fichiers: copie([F1, F2]) });
  const v = x.V.visuelDe(x.l, 1);
  assert.deepEqual([v.vignette, v.attend], [F1.emplacement, 2]);
  const r = await ecran(x);
  assert.deepEqual(images(parcourir(r, n => /rvp-toile/.test(n.className || ''))[0]), [F1.emplacement], 'la V1 jugée montre son image');
  assert.match(texte(r), /Un fichier posé après la décision attend de devenir la V2 : « Soumettre une version » le présentera\./);
  /* Sans fichier daté de la V1 : rien de faux, la raison dite. */
  const sans = await installation([copie(V1)], { version: 1, vignette: F2.emplacement, fichiers: copie([F2]) });
  const vide = sans.V.visuelDe(sans.l, 1);
  assert.equal(vide.absent, true);
  assert.equal(sans.V.texteAbsent(vide), 'Visuel non conservé : le fichier posé après la décision attend de devenir la V2.');
  assert.match(texte(await ecran(sans)), /Visuel non conservé : le fichier posé après la décision attend de devenir la V2\./);
  /* Soumise, la V2 prend le fichier ; la V1 garde le sien, et plus rien n'attend. */
  x.V.soumettre(x.p, x.l);
  assert.deepEqual([1, 2].map(n => x.V.visuelDe(x.l, n).vignette), [F1.emplacement, F2.emplacement]);
  assert.equal(x.V.visuelDe(x.l, 2).attend, undefined);
  /* Plus loin dans la pile : la V2 jugée, un fichier posé ensuite pour la V3.
   * Sa carte montre son fichier et dit ce qui attend. */
  const F3 = { id: 'F3', type: 'asset', nom: 'v3.jpg', emplacement: 'assets/review/livrables/L-f-v3.jpg', version: 2, quand: '2026-10-07T08:00:00.000Z' };
  const pile = await installation([copie(V1), { n: 2, soumis_le: '2026-10-05T08:00:00.000Z', verdict: 'retour', motif: 'Le fond plus clair',
    juge_le: '2026-10-06T08:00:00.000Z' }], { version: 2, vignette: F3.emplacement, fichiers: copie([F1, { ...F2, quand: '2026-10-04T08:00:00.000Z' }, F3]) });
  await ecran(pile);
  const carte = parcourir(pile.s.interne['vue-asset'].precedente(pile.p, pile.l, (c, n) => '#' + c + n),
    n => n.getAttribute && n.getAttribute('data-version') === '2')[0];
  assert.deepEqual(images(carte), [F2.emplacement]);
  assert.match(texte(carte), /Un fichier posé après la décision attend de devenir la V3/);
  /* Une version validée sans visuel reçoit celui qui arrive : il est le sien,
   * même posé après sa décision, et rien n'attend. */
  const validee = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'approuve', juge_le: '2026-11-04T08:00:00.000Z' }],
    { version: 1 });
  validee.V.poserVisuel(validee.l, { vignette: 'assets/review/livrables/final.jpg' });
  validee.l.fichiers = [{ id: 'F', type: 'asset', nom: 'final.jpg', emplacement: 'assets/review/livrables/final.jpg', version: 1,
    quand: '2026-11-10T09:00:00.000Z' }];
  assert.deepEqual(copie(validee.V.visuelDe(validee.l, 1)), { vignette: 'assets/review/livrables/final.jpg', type: 'image' });
});

test('une version validée sans visuel reçoit celui qui arrive, et le garde quand la pièce est rouverte', async () => {
  const { p, l, V } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'approuve', juge_le: '2026-11-04T08:00:00.000Z' }],
    { version: 1 });
  assert.equal(V.choix(l).action, 'poser', 'le fichier arrive');
  V.poserVisuel(l, { vignette: 'assets/review/livrables/final.jpg' });
  l.fichiers = [{ id: 'F', type: 'asset', nom: 'final.jpg', emplacement: 'assets/review/livrables/final.jpg', version: 1, quand: '2026-11-10T09:00:00.000Z' }];
  assert.equal(l.versions[0].visuel.vignette, 'assets/review/livrables/final.jpg', 'posé sur la V1 validée, il est le sien');
  assert.match(l.versions[0].visuel.garde_le, /^2026-11-10T/, 'reçu après coup sur une soumission d’avant ce module : daté');
  V.deposer(p, l, { vignette: 'assets/review/livrables/v2.jpg' });
  assert.deepEqual([1, 2].map(n => V.visuelDe(l, n).vignette), ['assets/review/livrables/final.jpg', 'assets/review/livrables/v2.jpg']);
  /* Une soumission d'avant ce module, en attente, dont on remplace le visuel :
   * elle le suit, et sa date de soumission ne passe pas pour le jour où La
   * Barre a commencé à garder chaque visuel. */
  const attente = await installation([{ n: 1, soumis_le: '2026-10-01T08:00:00.000Z', verdict: null }],
    { version: 1, vignette: 'assets/review/livrables/a.jpg' });
  attente.V.poserVisuel(attente.l, { vignette: 'assets/review/livrables/b.jpg' });
  assert.equal(attente.l.versions[0].visuel.vignette, 'assets/review/livrables/b.jpg');
  assert.match(attente.l.versions[0].visuel.garde_le, /^2026-11-10T/);
});

test('une version dont le visuel était resté en base64 dit qu’il n’a pas été conservé, pas qu’elle n’en avait aucun', async () => {
  const { p, l, V } = await installation([], { version: 1, vignette: 'data:image/jpeg;base64,AAAA' });
  const e = V.soumettre(p, l);
  assert.deepEqual(copie(e.visuel), { nonGarde: true }, 'l’image n’est pas recopiée, la version le note');
  e.verdict = 'retour';
  e.juge_le = '2026-11-04T08:00:00.000Z';
  V.deposer(p, l, { vignette: 'assets/review/livrables/L-v2.jpg' });
  assert.deepEqual(copie(l.versions[0].visuel), { nonGarde: true }, 'la marque reste celle de la soumission, sans date de garde');
  const v1 = V.visuelDe(l, 1);
  assert.equal(v1.absent, true);
  assert.equal(V.texteAbsent(v1), "Visuel non conservé\u00a0: il n'avait pas été gardé à part.");
  assert.equal(V.visuelDe(l, 2).vignette, 'assets/review/livrables/L-v2.jpg');
});

test('une fermeture (« Nouvelle version ») garde les chemins du visuel, plus seulement « avaitVisuel »', async () => {
  const { s, l, V } = await installation([], { version: 1, vignette: 'assets/review/vignettes/kv.jpg',
    review: 'assets/review/livrables/kv.mp4' });
  s.ctx.VERSION.ouvrir(l, 'interne', 'Le cadrage change', null);
  const etat = copie(l.versions[0].etat);
  assert.deepEqual([etat.vignette, etat.review, etat.avaitVisuel], ['assets/review/vignettes/kv.jpg', 'assets/review/livrables/kv.mp4', true]);
  assert.equal(V.visuelDe(l, 1).review, 'assets/review/livrables/kv.mp4');
  /* Une image restée en base64 n'est pas recopiée dans l'archive. */
  const lourd = await installation([], { version: 1, vignette: 'data:image/jpeg;base64,AAAA' });
  lourd.s.ctx.VERSION.ouvrir(lourd.l, 'interne', 'Motif', null);
  assert.equal(lourd.l.versions[0].etat.vignette, undefined);
  assert.equal(lourd.l.versions[0].etat.avaitVisuel, true);
});

test('un dépôt propose la version suivante quand la version est jugée ou a déjà son visuel', async () => {
  const cas = async (versions, extra) => { const x = await installation(versions, extra); return copie(x.V.choix(x.l)); };
  const soumise = (verdict) => [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict }];
  assert.equal((await cas([], { version: 1, vignette: 'assets/review/vignettes/a.jpg' })).action, 'poser', 'jamais soumise : le visuel se pose');
  assert.equal((await cas(soumise(null), { version: 1 })).action, 'poser', 'soumise sans visuel : le visuel se pose');
  const propre = await cas(soumise(null), { version: 1, vignette: 'assets/review/vignettes/a.jpg' });
  assert.deepEqual([propre.action, propre.suivant, propre.remplacer, propre.joindre, propre.parDefaut], ['demander', 2, true, false, 'remplacer']);
  const modifs = await cas([{ ...soumise('retour')[0], motif: 'Agrandir le pack' }], { version: 1 });
  assert.deepEqual([modifs.action, modifs.remplacer, modifs.joindre, modifs.parDefaut, modifs.motif],
    ['demander', false, true, 'nouvelle', 'Agrandir le pack'], 'des modifs demandées : la V2, même sans visuel');
  assert.equal((await cas(soumise('reserve'), { version: 1 })).parDefaut, 'nouvelle');
  const hors = await cas(soumise('hors'), { version: 1, vignette: 'assets/review/vignettes/a.jpg' });
  assert.deepEqual([hors.action, hors.parDefaut, hors.valide], ['demander', 'nouvelle', false], 'un refus « hors brief » : la version suivante');
  assert.equal((await cas(soumise('approuve'), { version: 1 })).action, 'poser', 'validée sans visuel : le fichier arrive');
  const validee = await cas(soumise('approuve'), { version: 1, vignette: 'assets/review/vignettes/a.jpg' });
  assert.deepEqual([validee.action, validee.remplacer, validee.parDefaut, validee.valide], ['demander', false, 'joindre', true],
    'une version validée ne change jamais d’image');
  /* Un visuel hérité de la version d'avant n'est pas celui de la V2 : il se remplace sans question. */
  const herite = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour', juge_le: '2026-11-04T08:00:00.000Z' }],
    { version: 1, vignette: 'assets/review/livrables/v1.jpg',
      fichiers: [{ id: 'F', type: 'asset', nom: 'v1.jpg', emplacement: 'assets/review/livrables/v1.jpg', version: 1,
        quand: '2026-11-02T08:00:00.000Z' }] });
  herite.V.soumettre(herite.p, herite.l);
  assert.equal(herite.V.choix(herite.l).action, 'poser');
  /* Sans date de dépôt, rien ne dit que ce visuel est celui de la V1 : la
   * V2 soumise le montre comme le sien, et la question se pose (remplacer
   * d'abord). */
  const sansDate = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour', juge_le: '2026-11-04T08:00:00.000Z' }],
    { version: 1, vignette: 'assets/review/vignettes/v1.jpg' });
  sansDate.V.soumettre(sansDate.p, sansDate.l);
  assert.deepEqual([sansDate.V.choix(sansDate.l).action, sansDate.V.choix(sansDate.l).parDefaut], ['demander', 'remplacer']);
});

/* Un faux fichier, un faux lecteur et un faux serveur : accueillir() monte un
 * film (rien à réduire), et la base se lit après. */
function televerser(s) {
  const envois = [];
  s.ctx.FileReader = class { readAsDataURL() { this.result = 'data:video/mp4;base64,AAAA'; this.onload(); } };
  s.ctx.fetch = (adresse, o) => { envois.push([String(adresse).split('?')[0], o.method]); return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) }); };
  return envois;
}
const attendre = () => new Promise(r => setTimeout(r, 5));

test('« Déposer comme V2 » : un geste, et la V1 jugée garde son visuel', async () => {
  const { s, l } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour', motif: 'Agrandir le pack',
    juge_le: '2026-11-04T08:00:00.000Z' }], { version: 1, review: 'assets/review/livrables/L-v1.mp4' });
  const envois = televerser(s);
  let fini = null;
  s.ctx.IMAGE.accueillir(l, { name: 'kv-v2.mp4', size: 2048 }, r => { fini = r; });
  assert.equal(envois.length, 0, 'rien ne part avant la réponse');
  const question = s.dernier();
  assert.match(texte(question), /La\u00a0V1 a reçu «\u00a0Modifs demandées\u00a0» le 4\u00a0nov\.\u00a0: son visuel/);
  assert.match(texte(question), /Demandé\u00a0: «\u00a0Agrandir le pack\u00a0»/, 'les guillemets tiennent à ce qu’ils citent');
  assert.equal(parcourir(question, n => n.tagName === 'BUTTON' && /^Remplacer/.test(n.textContent)).length, 0,
    'une version jugée ne se remplace pas');
  cliquer(bouton(question, 'Déposer comme\u00a0V2'));
  await attendre();
  assert.equal(envois.length, 1);
  assert.ok(fini, 'le dépôt est fait');
  assert.deepEqual(copie(l.versions.map(v => [v.n, v.verdict, v.visuel && v.visuel.review])),
    [[1, 'retour', 'assets/review/livrables/L-v1.mp4'], [2, null, envois[0][0]]]);
  assert.equal(l.version, 2);
  assert.equal(l.review, envois[0][0]);
  assert.deepEqual(copie(l.fichiers.map(f => [f.nom, f.version])), [['kv-v2.mp4', 2]], 'le fichier est celui de la V2');
});

test('un lot déposé sans question prend la réponse la plus sûre ; Annuler n’envoie rien', async () => {
  const modifs = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour' }],
    { version: 1, review: 'assets/review/livrables/a.mp4' });
  televerser(modifs.s);
  modifs.s.ctx.IMAGE.accueillir(modifs.l, { name: 'b.mp4', size: 10 }, () => {}, true);
  await attendre();
  assert.deepEqual(copie(modifs.l.versions.map(v => v.n)), [1, 2], 'après des modifs demandées, la version suivante');
  const validee = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'approuve' }],
    { version: 1, review: 'assets/review/livrables/a.mp4' });
  televerser(validee.s);
  validee.s.ctx.IMAGE.accueillir(validee.l, { name: 'final.mp4', size: 10 }, () => {}, true);
  await attendre();
  assert.deepEqual([validee.l.versions.length, validee.l.review, validee.l.fichiers[0].version], [1, 'assets/review/livrables/a.mp4', 1],
    'sur une version validée, le fichier est joint sans changer son visuel');
  const annule = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'approuve' }],
    { version: 1, review: 'assets/review/livrables/a.mp4' });
  const envois = televerser(annule.s);
  let r = 'jamais';
  annule.s.ctx.IMAGE.accueillir(annule.l, { name: 'x.mp4', size: 10 }, x => { r = x; });
  cliquer(bouton(annule.s.dernier(), 'Annuler'));
  await attendre();
  assert.deepEqual([envois.length, r, annule.l.versions.length, (annule.l.fichiers || []).length], [0, false, 1, 0]);
  /* Sans serveur, rien ne peut partir : le refus vient seul, sans question avant. */
  const horsLigne = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour' }],
    { version: 1, review: 'assets/review/livrables/a.mp4' });
  const avantQuestion = horsLigne.s.panneaux.length;
  horsLigne.s.ctx.location.protocol = 'file:';
  televerser(horsLigne.s);
  horsLigne.s.ctx.IMAGE.accueillir(horsLigne.l, { name: 'b.mp4', size: 10 }, () => {});
  assert.equal(horsLigne.s.panneaux.length, avantQuestion, 'aucune question');
  assert.match(horsLigne.s.refus.join(' '), /n'a pas été déposé/);
  assert.equal(horsLigne.l.versions.length, 1);
});

test('les écrans soumettent par VERSIONS : demande rendue et « Soumettre une version »', async () => {
  const { s, p, l } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour', juge_le: '2026-11-04T08:00:00.000Z' }],
    { version: 1, vignette: 'assets/review/livrables/a.jpg',
      fichiers: [{ id: 'F', type: 'asset', nom: 'a.jpg', emplacement: 'assets/review/livrables/a.jpg', version: 1, quand: '2026-11-02T08:00:00.000Z' }] });
  await s.charger('demande-version');
  const dm = { id: 'DV-1', qui: 'P-junior', quoi: 'Le pack plus grand', demande_le: '2026-11-04T08:00:00.000Z', rendu_le: null, version: null };
  l.demandes = [dm];
  s.ctx.DEMANDE_VERSION.rendue(p, l, dm);
  const v = l.versions[1];
  assert.deepEqual([v.n, v.origine, v.motif, v.par, dm.version, v.visuel.vignette], [2, 'interne', 'Le pack plus grand', 'P-junior', 2,
    'assets/review/livrables/a.jpg']);
  assert.equal(l.versions[0].visuel.vignette, 'assets/review/livrables/a.jpg', 'la V1 a gardé le visuel qu’elle montrait');
  s.ctx.BRIEF_PRODUCTION = { bouton: () => null };
  await s.charger('vue-livrable', ['actions']);
  const barre = s.interne['vue-livrable'].actions(p, l, () => {});
  cliquer(bouton(barre, 'Soumettre une version'));
  assert.deepEqual(copie(l.versions.map(x => x.n)), [1, 2, 3]);
  /* Plus aucun écran ne pousse une version à la main. */
  for (const nom of (await readdir(app)).filter(n => n.endsWith('.js') && !['version.js', 'versions-livrable.js'].includes(n))) {
    assert.doesNotMatch(await readFile(join(app, nom), 'utf8'), /versions\.push\(/, nom);
  }
});

test('la comparaison : côte à côte, superposition, rideau, au curseur', async () => {
  const { s } = await installation([]);
  const C = s.ctx.COMPARER;
  const avant = { src: 'assets/review/livrables/v1.jpg', titre: 'V1', legende: 'Modifs demandées' };
  const apres = { src: 'assets/review/livrables/v2.jpg', titre: 'V2', legende: 'version en cours' };
  const modes = [];
  const vue = C.vue(avant, apres, 'cote', { quand: m => modes.push(m) });
  const presse = () => parcourir(vue, n => n.tagName === 'BUTTON' && n.getAttribute('aria-pressed') === 'true').map(n => n.textContent);
  assert.deepEqual(presse(), ['Côte à côte']);
  assert.equal(parcourir(vue, n => n.tagName === 'IMG').length, 2);
  cliquer(bouton(vue, 'Rideau'));
  assert.deepEqual(presse(), ['Rideau']);
  const curseur = parcourir(vue, n => n.tagName === 'INPUT' && n.getAttribute('type') === 'range')[0];
  assert.equal(curseur.getAttribute('aria-valuetext'), 'V1 sur 50 % à gauche, V2 sur 50 % à droite');
  curseur.value = '30';
  for (const f of curseur.ecouteurs.input) f.call(curseur, {});
  assert.equal(curseur.getAttribute('aria-valuetext'), 'V1 sur 30 % à gauche, V2 sur 70 % à droite');
  cliquer(bouton(vue, 'Superposition'));
  const part = parcourir(vue, n => n.tagName === 'INPUT' && n.getAttribute('type') === 'range')[0];
  part.value = '25';
  for (const f of part.ecouteurs.input) f.call(part, {});
  assert.equal(parcourir(vue, n => /cmp-dessus/.test(n.className))[0].style.opacity, '0.25');
  assert.deepEqual(modes, ['rideau', 'superposition']);
  /* Un film ne se superpose pas : seul « Côte à côte » reste possible. */
  const film = C.vue({ ...avant, src: 'a.mp4' }, apres, 'rideau');
  const desactives = parcourir(film, n => n.tagName === 'BUTTON' && n.getAttribute('disabled') !== null).map(n => n.textContent);
  assert.deepEqual(desactives, ['Superposition', 'Rideau']);
  assert.equal(parcourir(film, n => n.tagName === 'VIDEO').length, 1);
});

test('« Comparer » ne s’offre que si les deux versions ont un visuel', async () => {
  const { s, p, l, V } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour' }],
    { version: 1, vignette: 'assets/review/livrables/v1.jpg' });
  assert.equal(s.ctx.COMPARER.bouton(p, l, 1, 2), null);
  V.deposer(p, l, { vignette: 'assets/review/livrables/v2.jpg' });
  const b = s.ctx.COMPARER.bouton(p, l, 1, 2, 'Comparer avec la V1');
  assert.equal(b.textContent, 'Comparer avec la V1');
  cliquer(b);
  const panneau = s.dernier();
  const srcs = parcourir(panneau, n => n.tagName === 'IMG').map(n => n.getAttribute('src'));
  assert.deepEqual(srcs, ['assets/review/livrables/v1.jpg', 'assets/review/livrables/v2.jpg']);
  assert.equal(parcourir(panneau, n => n.tagName === 'SELECT').length, 0, 'deux versions : rien à choisir');
});

/* Plus de deux versions qui ont un visuel : on choisit lesquelles comparer.
 * Une version ne se compare pas à elle-même. La façon de comparer choisie
 * est retenue d'une ouverture à l'autre ; un stockage refusé ne casse rien. */
test('trois versions : choisir l’avant et l’après, et retrouver la façon de comparer à l’ouverture suivante', async () => {
  const { s, p, l, V } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour',
    motif: 'Agrandir le pack', juge_le: '2026-11-04T08:00:00.000Z' }], { version: 1, vignette: 'assets/review/livrables/v1.jpg',
    fichiers: [{ id: 'F', type: 'asset', nom: 'v1.jpg', emplacement: 'assets/review/livrables/v1.jpg', version: 1, quand: '2026-11-02T08:00:00.000Z' }] });
  V.deposer(p, l, { vignette: 'assets/review/livrables/v2.jpg' });
  Object.assign(l.versions[1], { verdict: 'reserve', motif: 'Le prix plus bas', juge_le: '2026-11-12T08:00:00.000Z' });
  V.deposer(p, l, { vignette: 'assets/review/livrables/v3.jpg' });
  assert.deepEqual(copie(V.comparables(l)), [1, 2, 3]);
  const C = s.ctx.COMPARER;
  const nom = cle => s.ctx.MAISON.verdicts.find(v => v.cle === cle).nom;
  const choix = (panneau, id) => parcourir(panneau, n => n.tagName === 'SELECT' && n.getAttribute('id') === id)[0];
  const options = sel => parcourir(sel, n => n.tagName === 'OPTION')
    .map(o => o.textContent + (o.getAttribute('selected') !== null ? ' choisie' : ''));
  const changer = (sel, v) => { sel.value = String(v); for (const f of sel.ecouteurs.change) f.call(sel, {}); };
  const vu = panneau => ({
    avant: options(choix(panneau, 'cmp-avant')), apres: options(choix(panneau, 'cmp-apres')),
    legendes: parcourir(panneau, n => /cmp-legende/.test(n.className || '')).map(texte),
    images: images(panneau), demande: texte(parcourir(panneau, n => /cmp-demande/.test(n.className || ''))[0]),
  });
  const presse = panneau => parcourir(panneau, n => n.tagName === 'BUTTON' && n.getAttribute('aria-pressed') === 'true').map(texte);
  const livrables = 'assets/review/livrables/';

  /* Sans numéros : la version en cours contre celle d'avant. Chaque liste
   * écarte la version choisie dans l'autre. */
  C.ouvrir(p, l);
  const panneau = s.dernier();
  assert.deepEqual(vu(panneau), {
    avant: ['V1', 'V2 choisie'], apres: ['V1', 'V3 choisie'],
    legendes: ['V2' + nom('reserve') + ' · 12 nov.', 'V3version actuelle'],
    images: [livrables + 'v2.jpg', livrables + 'v3.jpg'],
    demande: nom('reserve') + ' sur la V2 : « Le prix plus bas »',
  });
  /* Changer « Avant » change la légende, l'image et ce qui avait été demandé. */
  changer(choix(panneau, 'cmp-avant'), 1);
  assert.deepEqual(vu(panneau), {
    avant: ['V1 choisie', 'V2'], apres: ['V2', 'V3 choisie'],
    legendes: ['V1' + nom('retour') + ' · 4 nov.', 'V3version actuelle'],
    images: [livrables + 'v1.jpg', livrables + 'v3.jpg'],
    demande: nom('retour') + ' sur la V1 : « Agrandir le pack »',
  });
  changer(choix(panneau, 'cmp-apres'), 2);
  assert.deepEqual([vu(panneau).avant, vu(panneau).apres, vu(panneau).images],
    [['V1 choisie', 'V3'], ['V2 choisie', 'V3'], [livrables + 'v1.jpg', livrables + 'v2.jpg']]);
  /* Demandée deux fois, la même version n'est pas comparée à elle-même :
   * l'avant revient à celle qui la précède. */
  C.ouvrir(p, l, 2, 2);
  assert.deepEqual(images(s.dernier()), [livrables + 'v1.jpg', livrables + 'v2.jpg']);

  /* La façon de comparer : « Côte à côte » la première fois ; le rideau
   * choisi reste quand on change de version, et à l'ouverture suivante. */
  assert.deepEqual(presse(panneau), ['Côte à côte']);
  cliquer(bouton(panneau, 'Rideau'));
  assert.equal(s.ctx.localStorage.getItem('la-barre-comparer'), 'rideau');
  changer(choix(panneau, 'cmp-avant'), 3);
  assert.deepEqual(presse(panneau), ['Rideau'], 'changer de version garde le rideau');
  C.ouvrir(p, l);
  assert.deepEqual(presse(s.dernier()), ['Rideau'], 'le rideau est relu à l’ouverture suivante');
  assert.equal(parcourir(s.dernier(), n => n.className === 'cmp')[0].getAttribute('data-mode'), 'rideau');
  /* Une valeur que l'outil ne connaît pas : on revient au côte à côte. */
  s.ctx.localStorage.setItem('la-barre-comparer', 'loupe');
  C.ouvrir(p, l);
  assert.deepEqual(presse(s.dernier()), ['Côte à côte']);
  /* Un stockage refusé (navigation privée, données de site bloquées) : rien
   * ne casse, la façon choisie vaut pour cette fois, et rien n'est retenu. */
  Object.defineProperty(s.ctx, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  C.ouvrir(p, l);
  const refuse = s.dernier();
  assert.deepEqual(presse(refuse), ['Côte à côte']);
  cliquer(bouton(refuse, 'Superposition'));
  assert.deepEqual(presse(refuse), ['Superposition']);
  changer(choix(refuse, 'cmp-avant'), 1);
  assert.deepEqual(presse(refuse), ['Superposition'], 'elle vaut pour cette fois');
  C.ouvrir(p, l);
  assert.deepEqual(presse(s.dernier()), ['Côte à côte'], 'et n’est pas retenue');
});

/* Le bouton du visuel, rejoué jusqu'au serveur : un faux sélecteur de
 * fichier, un faux lecteur, une fausse image que le navigateur décode, un
 * faux canevas qui la réduit, un faux serveur. `casse` : l'image ne se lit
 * pas (un HEIC hors de Safari). */
function navigateur(s, o = {}) {
  const envois = [], faits = [], entrees = [];
  const creer = s.ctx.document.createElement;
  /* Le canevas rend un JPEG en binaire (toBlob) : « REDUIT-900 », « REDUIT-2400 ». */
  s.ctx.Blob = Blob;
  s.ctx.document.createElement = t => {
    if (t === 'canvas') return { width: 0, height: 0, getContext: () => ({ drawImage() {} }),
      toBlob(rendre, type) { rendre(new Blob(['REDUIT-' + this.width], { type })); },
      toDataURL: () => 'data:image/jpeg;base64,UkVEVUlU' };
    const n = creer(t);
    n.focus = () => { s.focus = n; };
    if (t === 'input') { n.click = () => {}; entrees.push(n); }
    return n;
  };
  s.ctx.FileReader = class { readAsDataURL(f) { this.result = 'data:' + (f.type || 'application/octet-stream') + ';base64,AAAA'; this.onload(); } };
  s.ctx.Image = class {
    set src(v) { if (o.casse) { this.onerror(); return; } this.width = o.largeur || 4000; this.height = 3000; this.onload(); }
  };
  s.ctx.fetch = (adresse, x) => {
    const chemin = String(adresse).split('?')[0];
    envois.push([chemin, x.method, x.body, x.headers || {}]);
    const r = o.reponse ? o.reponse(chemin) : null;
    return Promise.resolve(r || { ok: true, json: () => Promise.resolve({ ok: true }) });
  };
  s.ctx.AVIS.fait = m => faits.push(m);
  s.ctx.AVIS.poser = m => faits.push(m);
  /* Choisir un ou plusieurs fichiers dans le sélecteur que le bouton vient d'ouvrir. */
  const choisir = (...fs) => { const e = entrees.pop(); e.files = fs; for (const h of e.ecouteurs.change) h.call(e, {}); return e; };
  return { envois, faits, entrees, choisir };
}
const lire = corps => typeof corps === 'string' ? corps : corps.text();
const V2visuel = l => l.versions.find(v => v.n === 2).visuel;

test('« Poser un visuel » sur une pièce : un PNG lourd part en vignette et en HD, un GIF tel quel', async () => {
  const { s, p, l } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: null }], { version: 1 });
  const nav = navigateur(s);
  let rafraichi = 0;
  const b = s.ctx.IMAGE.bouton(l, () => { rafraichi++; });
  assert.equal(b.textContent, 'Poser un visuel');
  cliquer(b);
  const entree = nav.entrees[nav.entrees.length - 1];
  assert.equal(entree.accept, 'image/*,video/mp4,video/webm,video/quicktime,video/x-m4v,.mov,.m4v', 'le sélecteur propose ce qui est accepté');
  assert.equal(entree.multiple, undefined, 'le visuel est un seul fichier');
  nav.choisir({ name: 'kv-print.png', type: 'image/png', size: 30 * 1048576 });
  await attendre();
  assert.equal(s.refus.length, 0, 'un PNG de 30 Mo n’est pas refusé : il est réduit avant de partir');
  assert.equal(nav.envois.length, 2, 'la vignette, puis le rendu haute définition');
  assert.match(nav.envois[0][0], /^assets\/review\/livrables\/L-f-[a-z0-9]+\.jpg$/);
  assert.equal(nav.envois[1][0], nav.envois[0][0].replace(/\.jpg$/, '-hd.jpg'));
  assert.deepEqual(await Promise.all(nav.envois.map(e => lire(e[2]))), ['REDUIT-900', 'REDUIT-2400'],
    'ce qui part est réduit à 900 px et à 2 400 px, en binaire, pas le PNG');
  assert.deepEqual(nav.envois.map(e => [e[3]['Content-Type'], e[3]['X-La-Barre-Taille']]), [['image/jpeg', '10'], ['image/jpeg', '11']]);
  assert.deepEqual([l.vignette, l.hd], [nav.envois[0][0], nav.envois[1][0]]);
  assert.equal(s.ctx.IMAGE.source(l), l.hd, 'la revue, le zoom et l’annotation montrent le rendu HD');
  assert.deepEqual(copie(l.fichiers.map(f => [f.nom, f.type, f.emplacement, f.version])), [['kv-print.png', 'asset', l.vignette, 1]]);
  assert.equal(rafraichi, 1);
  assert.match(plat(nav.faits.pop()), /« kv-print\.png » est au dossier de Livrable L\.\s+Il se regarde depuis la carte\.$/);
  /* Un GIF, sur une version qui attend des modifs : la question, puis la V2. */
  l.versions[0].verdict = 'retour';
  l.versions[0].motif = 'Le logo plus grand';
  const juge = s.ctx.IMAGE.bouton(l, () => { rafraichi++; });
  assert.equal(juge.textContent, 'Déposer un nouveau visuel', 'une version jugée ne promet plus de « remplacer » son visuel');
  cliquer(juge);
  const gif = { name: 'anim.gif', type: 'image/gif', size: 2 * 1048576 };
  nav.choisir(gif);
  const question = s.dernier();
  assert.match(texte(question), /Demandé\u00a0: «\u00a0Le logo plus grand\u00a0»/);
  assert.equal(s.focus && s.focus.textContent, 'Déposer comme\u00a0V2', 'le focus est sur le geste attendu, pas sur la croix');
  assert.equal(nav.envois.length, 2, 'rien ne part avant la réponse');
  cliquer(bouton(question, 'Déposer comme\u00a0V2'));
  await attendre();
  assert.equal(nav.envois.length, 4);
  assert.match(nav.envois[2][0], /^assets\/review\/originaux\/L-f-[a-z0-9]+\.gif$/);
  assert.equal(nav.envois[2][2], gif, 'le GIF part tel quel, sans canevas : il garde son animation');
  assert.match(nav.envois[3][0], /^assets\/review\/livrables\/L-f-[a-z0-9]+\.jpg$/);
  assert.equal(await lire(nav.envois[3][2]), 'REDUIT-900', 'les listes montrent sa première image, fixe et légère');
  assert.deepEqual(copie(l.versions.map(v => [v.n, v.verdict, v.visuel && v.visuel.vignette, v.visuel && (v.visuel.hd || v.visuel.review)])),
    [[1, 'retour', nav.envois[0][0], nav.envois[1][0]], [2, null, nav.envois[3][0], nav.envois[2][0]]],
    'le GIF devient le visuel de la V2 ; la V1 garde le sien, en HD');
  assert.deepEqual([l.vignette, l.review, l.original, l.hd], [nav.envois[3][0], nav.envois[2][0], nav.envois[2][0], undefined]);
  assert.equal(s.ctx.IMAGE.source(l), l.review, 'la revue montre le GIF animé');
  assert.equal(s.ctx.IMAGE.source(V2visuel(l)), l.review);
  assert.equal(nav.faits.pop(), fr('« anim.gif » devient la V2 de Livrable L. La V1 garde son visuel.'));
  assert.equal(rafraichi, 2);
  void p;
  /* Une version qui n'avait pas de visuel ne « garde » rien : l'avis se tait. */
  const sans = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour' }], { version: 1 });
  const nav2 = navigateur(sans.s);
  cliquer(sans.s.ctx.IMAGE.bouton(sans.l, () => {}));
  nav2.choisir({ name: 'kv-v2.png', type: 'image/png', size: 2048 });
  cliquer(bouton(sans.s.dernier(), 'Déposer comme\u00a0V2'));
  await attendre();
  assert.equal(nav2.faits.pop(), fr('« kv-v2.png » devient la V2 de Livrable L.'));
});

test('« Déposer un nouveau visuel » sur une version validée : joindre d’abord, rouvrir la pièce en second', async () => {
  const { s, l } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'approuve', juge_le: '2026-11-04T08:00:00.000Z' }],
    { version: 1, vignette: 'assets/review/livrables/L-v1.jpg' });
  const nav = navigateur(s);
  const b = s.ctx.IMAGE.bouton(l, () => {});
  assert.equal(b.textContent, 'Déposer un nouveau visuel');
  cliquer(b);
  nav.choisir({ name: 'mise-en-situation.png', type: 'image/png', size: 1048576 });
  const question = s.dernier();
  const actions = parcourir(question, n => n.tagName === 'BUTTON').map(n => [n.textContent, /\bor\b/.test(n.className)]);
  assert.deepEqual(actions, [['Joindre à la\u00a0V1 sans changer son visuel', true], ['Rouvrir la pièce en\u00a0V2', false], ['Annuler', false]],
    'le bouton principal joint le fichier ; rouvrir la pièce vient en second');
  assert.equal(s.focus && s.focus.textContent, 'Joindre à la\u00a0V1 sans changer son visuel', 'Entrée ne rouvre pas la pièce');
  assert.match(plat(texte(question)), /la V1 validée reste visible ; la V2 devra être validée, le BAT et la remise attendront/);
  assert.match(plat(texte(question)), /La V1 a reçu « Validé » le 4 nov\./);
  cliquer(bouton(question, 'Joindre à la\u00a0V1 sans changer son visuel'));
  await attendre();
  assert.deepEqual([l.versions.length, l.version, l.vignette], [1, 1, 'assets/review/livrables/L-v1.jpg'], 'la pièce reste validée, avec son visuel');
  assert.deepEqual(copie(l.fichiers.map(f => [f.nom, f.version, f.emplacement])), [['mise-en-situation.png', 1, nav.envois[0][0]]]);
  assert.match(plat(nav.faits.pop()), /Il est joint à la V1, sans changer son visuel\./);
});

test('ce que le bouton du visuel ne peut pas poser est dit, sans rien envoyer : une image illisible, un PDF', async () => {
  const { s, l } = await installation([], { version: 1 });
  const nav = navigateur(s, { casse: true });
  cliquer(s.ctx.IMAGE.bouton(l, () => {}));
  nav.choisir({ name: 'photo.heic', type: 'image/heic', size: 4 * 1048576 });
  await attendre();
  assert.equal(nav.envois.length, 0);
  assert.match(s.refus.pop(), /«\u00a0photo\.heic\u00a0» ne s'ouvre pas dans ce navigateur\u00a0: exportez-le en JPEG ou en PNG/);
  /* Ce qui n'est ni une image ni un film ne devient pas le visuel. */
  cliquer(s.ctx.IMAGE.bouton(l, () => {}));
  nav.choisir({ name: 'brief.pdf', type: 'application/pdf', size: 2048 });
  assert.match(s.refus.pop(), /«\u00a0brief\.pdf\u00a0» n'est ni une image ni un film\u00a0: il ne peut pas devenir le visuel/);
  assert.deepEqual([nav.envois.length, (l.fichiers || []).length], [0, 0]);
});

test('une image que le navigateur ne sait pas ouvrir est refusée avant la question : on ne répond pas pour rien', async () => {
  const { s, l } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour', motif: 'Le logo plus grand',
    juge_le: '2026-11-04T08:00:00.000Z' }], { version: 1, vignette: 'assets/review/livrables/L-v1.jpg' });
  const nav = navigateur(s, { casse: true });
  const avant = s.panneaux.length;
  cliquer(s.ctx.IMAGE.bouton(l, () => {}));
  nav.choisir({ name: 'photo.heic', type: 'image/heic', size: 4 * 1048576 });
  await attendre();
  assert.equal(s.panneaux.length, avant, 'aucune question');
  assert.match(s.refus.pop(), /«\u00a0photo\.heic\u00a0» ne s'ouvre pas dans ce navigateur\u00a0: exportez-le en JPEG ou en PNG/);
  assert.deepEqual([nav.envois.length, l.versions.length, (l.fichiers || []).length], [0, 1, 0]);
});

/* Une photo de 28 Mo prend des secondes à lire et à réduire. La question
 * s'ouvre dès le choix, sans l'attendre ; rien ne se lit pour une question
 * qu'on annule ; après la réponse, un avis dit la préparation tant qu'elle
 * dure, et la pièce n'accepte pas un second fichier en même temps. */
test('une photo lourde : la question s’ouvre tout de suite, la préparation se dit, et rien ne se lit pour rien', async () => {
  const { s, l } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour', motif: 'Le logo plus grand',
    juge_le: '2026-11-04T08:00:00.000Z' }], { version: 1, vignette: 'assets/review/livrables/L-v1.jpg' });
  const nav = navigateur(s);
  /* Un lecteur qui ne rend la main que quand on le lui dit, comme une vraie
   * lecture de 28 Mo ; un avis d'attente qu'on voit passer. */
  const lectures = [];
  s.ctx.FileReader = class { readAsDataURL(f) { this.result = 'data:' + f.type + ';base64,AAAA'; lectures.push(this); } };
  const statuts = [], affiches = new Set();
  s.ctx.AVIS.attente = t => { const n = { t }; statuts.push(t); affiches.add(n); return n; };
  s.ctx.AVIS.retirer = n => affiches.delete(n);
  const lourd = { name: 'kv-lourd.png', type: 'image/png', size: 28 * 1048576 };
  const avant = s.panneaux.length;
  s.ctx.IMAGE.accueillir(l, lourd, () => {});
  assert.equal(s.panneaux.length, avant + 1, 'la question s’ouvre au choix du fichier');
  assert.deepEqual([lectures.length, statuts.length], [0, 0], 'rien n’est lu avant la réponse');
  cliquer(bouton(s.dernier(), 'Annuler'));
  await attendre();
  assert.deepEqual([lectures.length, nav.envois.length, affiches.size], [0, 0, 0], 'Annuler : rien n’a été lu ni envoyé');

  let fini = null;
  s.ctx.IMAGE.accueillir(l, lourd, r => { fini = r; });
  cliquer(bouton(s.dernier(), 'Déposer comme\u00a0V2'));
  assert.deepEqual(statuts, [fr('Préparation de « kv-lourd.png »…')], 'l’avis vient dès la réponse');
  assert.equal(affiches.size, 1);
  assert.equal(lectures.length, 1);
  /* Un second fichier pour la même pièce attend son tour : il ne fait pas
   * une V3 par réflexe. */
  const questions = s.panneaux.length;
  s.ctx.IMAGE.accueillir(l, { name: 'kv-bis.jpg', type: 'image/jpeg', size: 2048 }, () => {});
  assert.equal(s.panneaux.length, questions, 'aucune seconde question');
  assert.equal(s.refus.pop(), fr('Un fichier est encore en préparation pour Livrable L : posez « kv-bis.jpg » quand il sera au dossier.'));
  lectures[0].onload();
  await attendre();
  assert.ok(fini, 'la V2 est déposée');
  assert.equal(affiches.size, 0, 'l’avis d’attente s’efface quand le fichier est posé');
  assert.deepEqual([nav.envois.length, l.version], [2, 2]);
  assert.deepEqual(await Promise.all(nav.envois.map(e => lire(e[2]))), ['REDUIT-900', 'REDUIT-2400'], 'la vignette et le rendu HD');
  assert.equal(nav.faits.pop(), fr('« kv-lourd.png » devient la V2 de Livrable L. La V1 garde son visuel.'));

  /* Sans question (une pièce jamais soumise), l'avis vient aussitôt le
   * fichier choisi ; la pièce se libère après un refus. */
  const neuve = await installation([], { version: 1 });
  const nav2 = navigateur(neuve.s);
  const lectures2 = [], statuts2 = [];
  neuve.s.ctx.FileReader = class { readAsDataURL(f) { this.result = 'data:' + f.type + ';base64,AAAA'; lectures2.push(this); } };
  neuve.s.ctx.AVIS.attente = t => { statuts2.push(t); return {}; };
  neuve.s.ctx.AVIS.retirer = () => {};
  neuve.s.ctx.IMAGE.accueillir(neuve.l, lourd, () => {});
  assert.deepEqual(statuts2, [fr('Préparation de « kv-lourd.png »…')]);
  lectures2[0].onerror();
  assert.equal(neuve.s.refus.pop(), 'Fichier illisible.');
  neuve.s.ctx.IMAGE.accueillir(neuve.l, { name: 'kv.jpg', type: 'image/jpeg', size: 2048 }, () => {});
  lectures2[1].onload();
  await attendre();
  assert.deepEqual([nav2.envois.length, neuve.s.refus.length], [2, 0], 'après un refus, la pièce reçoit le fichier suivant');
});

/* La question refermée sans réponse, par la croix, Échap ou le voile
 * (PANNEAU.quandFerme), vaut « Annuler » : l'aperçu du fichier se libère,
 * rien ne part, et la pièce accepte le fichier suivant. */
test('la question refermée sans réponse vaut « Annuler » : l’aperçu se libère, rien ne part', async () => {
  const { s, l } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour', juge_le: '2026-11-04T08:00:00.000Z' }],
    { version: 1, vignette: 'assets/review/livrables/L-v1.jpg' });
  const nav = navigateur(s);
  const fermetures = [], liberees = [];
  s.ctx.PANNEAU.quandFerme = f => fermetures.push(f);
  s.ctx.Blob = class Blob {};
  s.ctx.URL = { createObjectURL: () => 'blob:apercu', revokeObjectURL: u => liberees.push(u) };
  const fichier = () => Object.assign(new s.ctx.Blob(), { name: 'kv-v2.jpg', type: 'image/jpeg', size: 2048 });
  let r = 'jamais';
  s.ctx.IMAGE.accueillir(l, fichier(), x => { r = x; });
  assert.equal(fermetures.length, 1, 'la question demande à savoir quand elle se ferme');
  fermetures.pop()();
  assert.deepEqual([r, liberees, nav.envois.length, l.versions.length], [false, ['blob:apercu'], 0, 1]);
  /* La pièce n'est pas restée occupée : la question se repose. Une réponse
   * donnée, la fermeture qui suit ne rappelle personne une seconde fois. */
  const questions = s.panneaux.length;
  const reponses = [];
  s.ctx.IMAGE.accueillir(l, fichier(), x => reponses.push(x));
  assert.equal(s.panneaux.length, questions + 1);
  cliquer(bouton(s.dernier(), 'Déposer comme\u00a0V2'));
  fermetures.pop()();
  await attendre();
  assert.equal(reponses.length, 1);
  assert.ok(reponses[0], 'la V2 est déposée');
  assert.equal(l.version, 2);
});

/* Une préparation qui casse en route (un canevas que le navigateur refuse,
 * une image qui ne se construit pas) ne laisse pas la pièce occupée jusqu'au
 * rechargement : le refus se dit, et le fichier suivant passe. */
test('une préparation qui casse en route libère la pièce : le refus se dit, et le fichier suivant passe', async () => {
  const { s, l } = await installation([], { version: 1 });
  const nav = navigateur(s);
  const creer = s.ctx.document.createElement;
  let casse = 'canevas';
  s.ctx.document.createElement = t => t === 'canvas' && casse === 'canevas' ? { getContext: () => { throw new Error('mémoire'); } } : creer(t);
  const Image = s.ctx.Image;
  const resultats = [];
  const kv = { name: 'kv.png', type: 'image/png', size: 2048 };
  s.ctx.IMAGE.accueillir(l, kv, x => resultats.push(x));
  await attendre();
  assert.deepEqual(resultats, [false]);
  assert.equal(s.refus.pop(), 'Image illisible.');
  casse = 'image';
  s.ctx.Image = class { constructor() { throw new Error('décodeur'); } };
  s.ctx.IMAGE.accueillir(l, kv, x => resultats.push(x));
  await attendre();
  assert.deepEqual(resultats, [false, false]);
  assert.equal(s.refus.pop(), fr('« kv.png » n\'a pas pu être préparé : réessayez, ou exportez-le en JPEG ou en PNG.'));
  casse = null;
  s.ctx.Image = Image;
  s.ctx.IMAGE.accueillir(l, kv, x => resultats.push(x));
  await attendre();
  assert.equal(s.refus.length, 0, 'aucun « fichier encore en préparation »');
  assert.ok(resultats[2], 'le fichier suivant est posé');
  assert.equal(nav.envois.length, 2, 'sa vignette et son rendu HD');
});

test('« Poser un fichier » réduit une photo lourde comme le bouton du visuel, et l’avis nomme la pièce', async () => {
  const { s, l } = await installation([], { version: 1, nom: 'Affiche 4×3' });
  const nav = navigateur(s);
  s.ctx.IMAGE.importer(l, () => {});
  nav.choisir({ name: 'affiche-print.png', type: 'image/png', size: 27 * 1048576 });
  await attendre();
  assert.equal(s.refus.length, 0, 'un PNG de 27 Mo n’est pas refusé par « Poser un fichier » quand le bouton du visuel l’accepte');
  assert.equal(nav.envois.length, 2);
  assert.deepEqual(await Promise.all(nav.envois.map(e => lire(e[2]))), ['REDUIT-900', 'REDUIT-2400'], 'ce qui part est l’image réduite');
  assert.deepEqual([l.vignette, l.hd], [nav.envois[0][0], nav.envois[1][0]]);
  assert.match(plat(nav.faits.pop()), /^« affiche-print\.png » est au dossier d’Affiche 4×3\./, '« d’ » devant une voyelle');
  /* Un film de 27 Mo part tel quel ; au-delà de 200 Mo, rien ne part : il ne se réduit pas, et seul son nom entre. */
  s.ctx.IMAGE.importer(l, () => {});
  const spot = { name: 'spot.mp4', type: 'video/mp4', size: 27 * 1048576 };
  nav.choisir(spot);
  await attendre();
  assert.deepEqual([nav.envois.length, nav.envois[2][2]], [3, spot]);
  assert.match(nav.envois[2][0], /^assets\/review\/originaux\/L-f-[a-z0-9]+\.mp4$/);
  assert.deepEqual([l.review, l.original], [nav.envois[2][0], nav.envois[2][0]]);
  s.ctx.IMAGE.importer(l, () => {});
  nav.choisir({ name: 'spot-master.mov', type: 'video/quicktime', size: 250 * 1048576 });
  assert.match(plat(nav.faits.pop()), /« spot-master\.mov » est noté au dossier d’Affiche 4×3, sans le fichier : il pèse 250 Mo, au-delà des 200 Mo acceptés ici\. Déposez une version plus légère pour la revue ; le master reste sur le Drive\.$/);
  assert.equal(nav.envois.length, 3, 'rien ne part');
  assert.deepEqual([l.review, l.fichiers.at(-1).nom, l.fichiers.at(-1).emplacement], [nav.envois[2][0], 'spot-master.mov', ''], 'le visuel reste le film déposé');
  /* La version suivante nomme la pièce de la même façon. L'affiche posée
   * plus haut l'a été avant la soumission de la V1 : c'est son visuel. */
  l.fichiers[0].quand = '2026-11-02T08:00:00.000Z';
  l.versions = [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour', juge_le: '2026-11-04T08:00:00.000Z' }];
  s.ctx.IMAGE.importer(l, () => {});
  nav.choisir({ name: 'affiche-v2.jpg', type: 'image/jpeg', size: 2048 });
  cliquer(bouton(s.dernier(), 'Déposer comme\u00a0V2'));
  await attendre();
  assert.equal(nav.faits.pop(), fr('« affiche-v2.jpg » devient la V2 d’Affiche 4×3. La V1 garde son visuel.'));
});

test('la question dit la vérité : une version en attente n’a pas encore de décision, et se corrige d’abord', async () => {
  const { s, p, l, V } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: null }],
    { version: 1, vignette: 'assets/review/vignettes/a.jpg' });
  const focus = [];
  const creer = s.ctx.document.createElement;
  s.ctx.document.createElement = t => { const n = creer(t); n.focus = () => focus.push(n.textContent); return n; };
  const c = V.choix(l);
  const reponses = [];
  V.proposer(p, l, 'kv-v2.png', c, r => reponses.push(r));
  const question = s.dernier();
  const t = plat(texte(question));
  assert.match(t, /La V1 a déjà un visuel, en attente de décision\./);
  assert.match(t, /« kv-v2\.png » peut remplacer le visuel de la V1 avant sa décision, ou devenir la V2\./);
  assert.match(t, /Déposer comme V2 : la V1 reste visible dans l'historique, sans décision\./);
  assert.doesNotMatch(t, /avec sa décision/);
  /* Une coquille se corrige avant que le DC regarde : Entrée remplace, elle
   * ne crée pas une V2 qui laisserait la V1 sans décision. C'est aussi ce que
   * fait un lot déposé sans question. */
  const actions = parcourir(question, n => n.tagName === 'BUTTON').map(n => [n.textContent, /\bor\b/.test(n.className)]);
  assert.deepEqual(actions, [['Remplacer le visuel de la\u00a0V1', true], ['Déposer comme\u00a0V2', false], ['Annuler', false]]);
  assert.deepEqual(focus, ['Remplacer le visuel de la\u00a0V1']);
  assert.equal(c.parDefaut, 'remplacer');
  cliquer(bouton(question, 'Remplacer le visuel de la\u00a0V1'));
  assert.deepEqual(reponses, ['remplacer']);
});

test('un lot : un refus « hors brief » passe à la version suivante, et le bilan dit ce que devient chaque pièce', async () => {
  const { s, p, l } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'hors', motif: 'Hors brief' }],
    { version: 1, review: 'assets/review/livrables/a.mp4' });
  p.livrables.push(livrable('M', { versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'approuve' }], version: 1,
    review: 'assets/review/livrables/m.mp4' }));
  const m = p.livrables[1];
  televerser(s);
  const faits = [];
  s.ctx.AVIS.fait = x => faits.push(x);
  let bilan = null;
  s.ctx.IMAGE.poserLot([{ f: { name: 'l-v2.mp4', size: 10 }, l }, { f: { name: 'm-final.mp4', size: 10 }, l: m }], r => { bilan = r; });
  for (let i = 0; i < 20 && !bilan; i++) await attendre();
  assert.deepEqual(copie(l.versions.map(v => v.n)), [1, 2], 'le refus ouvre la V2');
  assert.deepEqual([m.versions.length, m.review], [1, 'assets/review/livrables/m.mp4'], 'la version validée garde son visuel');
  assert.deepEqual(copie(bilan), { faits: 2, refuses: 0, nouvelles: 1, joints: 1, remplaces: 0, nonDeposes: 0 });
  assert.equal(faits.pop(), '2 fichiers sont au dossier.\n«\u00a0l-v2.mp4\u00a0» devient la\u00a0V2 de Livrable L.\n'
    + '«\u00a0m-final.mp4\u00a0» est joint à la\u00a0V1 validée de Livrable M, sans en changer le visuel.',
    'la pièce qui passe à la version suivante se nomme, et celle du fichier joint aussi');
  /* Deux pièces dont la V1 attend sa décision : le lot remplace leurs
   * visuels, et le bilan le dit au lieu de le taire. */
  p.livrables.push(livrable('N', { versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: null }], version: 1,
    review: 'assets/review/livrables/n.mp4' }));
  p.livrables.push(livrable('Q', { versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: null }], version: 1,
    review: 'assets/review/livrables/q.mp4' }));
  const [n, q] = p.livrables.slice(2);
  bilan = null;
  s.ctx.IMAGE.poserLot([{ f: { name: 'n-v1b.mp4', size: 10 }, l: n }, { f: { name: 'q-v1b.mp4', size: 10 }, l: q }], r => { bilan = r; });
  for (let i = 0; i < 20 && !bilan; i++) await attendre();
  assert.deepEqual(copie(bilan), { faits: 2, refuses: 0, nouvelles: 0, joints: 0, remplaces: 2, nonDeposes: 0 });
  assert.deepEqual([n.versions.length, q.versions.length], [1, 1]);
  /* Chacun se nomme, comme un fichier déposé seul. */
  assert.equal(faits.pop(), fr('2 fichiers sont au dossier.\n« n-v1b.mp4 » remplace le visuel de la V1 de Livrable N, toujours en attente de décision.\n'
    + '« q-v1b.mp4 » remplace le visuel de la V1 de Livrable Q, toujours en attente de décision.'));
  /* Un seul, par la question : l'avis dit le remplacement. */
  s.ctx.IMAGE.accueillir(n, { name: 'n-v1c.mp4', size: 10 }, () => {});
  cliquer(bouton(s.dernier(), 'Remplacer le visuel de la\u00a0V1'));
  await attendre();
  assert.equal(faits.pop(), fr('« n-v1c.mp4 » remplace le visuel de la V1 de Livrable N, toujours en attente de décision.'));
});

/* L'ancien flux : la V2 soumise sans nouveau fichier montre l'image datée de
 * la V1, et le fichier corrigé arrive ensuite. Il devient le visuel de la V2
 * sans question, et l'avis le dit, comme un remplacement ; sans date, on ne
 * sait pas d'où vient l'image de la V2, et la question se pose. */
test('une V2 soumise sur l’image de la V1 reçoit le fichier qui arrive, et l’avis dit qu’il devient son visuel', async () => {
  const F1 = { id: 'F1', type: 'asset', nom: 'v1.jpg', emplacement: 'assets/review/livrables/L-f-v1.jpg', version: 1, quand: '2026-10-01T07:00:00.000Z' };
  const { s, p, l, V } = await installation([{ n: 1, soumis_le: '2026-10-01T08:00:00.000Z', verdict: 'retour', motif: 'Logo',
    juge_le: '2026-10-02T08:00:00.000Z' }], { version: 1, vignette: F1.emplacement, fichiers: [F1] });
  V.soumettre(p, l);
  assert.equal(V.choix(l).action, 'poser', 'l’image de la V2 est celle, datée, de la V1 : rien à demander');
  const nav = navigateur(s);
  const questions = s.panneaux.length;
  let issue = null;
  s.ctx.IMAGE.accueillir(l, { name: 'kv-v2.jpg', type: 'image/jpeg', size: 2048 }, (f, x) => { issue = x; });
  await attendre();
  assert.equal(s.panneaux.length, questions, 'aucune question');
  assert.equal(nav.faits.pop(), fr('« kv-v2.jpg » devient le visuel de la V2 de Livrable L, toujours en attente de décision.'));
  assert.equal(issue.geste, 'remplacer', 'un lot le compte parmi les visuels remplacés');
  assert.deepEqual([l.versions.length, V.visuelDe(l, 1).vignette, V.visuelDe(l, 2).vignette], [2, F1.emplacement, nav.envois[0][0]],
    'la V1 garde son image, la V2 en attente montre la nouvelle');
  /* Une version en attente sans aucun visuel le reçoit : rien n'est remplacé. */
  const vide = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: null }], { version: 1 });
  const nav2 = navigateur(vide.s);
  vide.s.ctx.IMAGE.accueillir(vide.l, { name: 'kv.jpg', type: 'image/jpeg', size: 2048 }, () => {});
  await attendre();
  assert.match(plat(nav2.faits.pop()), /^« kv\.jpg » est au dossier de Livrable L\.\s+Il se regarde depuis la carte\.$/);
  /* Sans date, l'image de la V2 peut être la sienne : la question se pose. */
  const sans = await installation([{ n: 1, soumis_le: '2026-10-01T08:00:00.000Z', verdict: 'retour', juge_le: '2026-10-02T08:00:00.000Z' }],
    { version: 1, vignette: 'assets/review/vignettes/vig-v1.jpg' });
  sans.V.soumettre(sans.p, sans.l);
  navigateur(sans.s);
  const avant = sans.s.panneaux.length;
  sans.s.ctx.IMAGE.accueillir(sans.l, { name: 'kv-v2.jpg', type: 'image/jpeg', size: 2048 }, () => {});
  assert.equal(sans.s.panneaux.length, avant + 1);
  assert.ok(bouton(sans.s.dernier(), 'Remplacer le visuel de la V2'));
});

/* Une version validée sans visuel reçoit le fichier qui arrive après sa
 * décision : il est le sien. Sa fermeture le garde donc dans la photo
 * (`etat`), la seule que lit main après un retour arrière. */
test('une version validée sans visuel reçoit le fichier qui arrive, et sa fermeture le garde dans l’archive', async () => {
  const { s, l, V } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'approuve', juge_le: '2026-11-04T08:00:00.000Z' }],
    { version: 1 });
  assert.equal(V.choix(l).action, 'poser');
  const nav = navigateur(s);
  s.ctx.IMAGE.accueillir(l, { name: 'kv.jpg', type: 'image/jpeg', size: 2048 }, () => {});
  await attendre();
  const chemin = nav.envois[0][0];
  const visuel = { vignette: chemin, hd: nav.envois[1][0] };
  assert.equal(V.posteApres(l, 1, visuel), true, 'le fichier est posé après la décision');
  assert.equal(V.recu(l, 1, visuel), true, 'la V1 l’a reçu');
  assert.equal(V.visuelDe(l, 1).vignette, chemin);
  s.ctx.VERSION.ouvrir(l, 'client', 'Une déclinaison de plus', null);
  const fermeture = l.versions.filter(v => v.close_le).pop();
  assert.equal(fermeture.etat.vignette, chemin, 'la photo de la fermeture garde l’image de la V1');
  assert.equal(l.versions.map(v => v.etat).find(e => e && s.ctx.IMAGE.source(e)).vignette, chemin,
    'l’archive de main, qui lit la première photo avec une image, la retrouve');
  assert.equal(V.visuelDe(l, 1).vignette, chemin);
});

/* L'étage du visuel, une fois franchi, garde un bouton pour un autre
 * fichier : sur une version jugée, il ne promet plus de remplacer ce qui a
 * été regardé, comme le bouton du visuel. */
test('l’étage du visuel d’une version jugée propose « + Nouveau fichier », pas « + Remplacer »', async () => {
  const { s, l } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: null }],
    { version: 1, vignette: 'assets/review/livrables/v1.jpg' });
  for (const nom of ['kv-modele', 'feedback', 'annotation']) await s.charger(nom);
  await s.charger('vue-asset', ['franchi']);
  const etage = cle => ({ cle, def: { nom: cle }, n: 1, exige: true, fichiers: [] });
  const libelle = cle => parcourir(s.interne['vue-asset'].franchi(null, l, etage(cle), () => {}), n => n.tagName === 'BUTTON').pop().textContent;
  assert.equal(libelle('asset'), '+ Remplacer', 'en attente de décision, le visuel se remplace encore');
  l.versions[0].verdict = 'retour';
  assert.equal(libelle('asset'), '+ Nouveau fichier');
  assert.equal(libelle('bat'), '+ Remplacer', 'les autres étages ne changent pas');
  l.versions[0].verdict = 'approuve';
  assert.equal(libelle('asset'), '+ Nouveau fichier');
});

test('« Comparer » ne s’offre pas entre deux versions qui montrent le même visuel', async () => {
  const { s, p, l, V } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour', juge_le: '2026-11-04T08:00:00.000Z' }],
    { version: 1, vignette: 'assets/review/livrables/v1.jpg',
      fichiers: [{ id: 'F', type: 'asset', nom: 'v1.jpg', emplacement: 'assets/review/livrables/v1.jpg', version: 1, quand: '2026-11-02T08:00:00.000Z' }] });
  V.soumettre(p, l);
  assert.deepEqual(copie(V.comparables(l)), [1, 2]);
  assert.equal(s.ctx.COMPARER.bouton(p, l, 1, 2), null, 'la V2 soumise sans nouveau fichier montre l’image de la V1');
  l.versions[1].verdict = 'retour';
  l.versions[1].motif = 'Le logo plus grand';
  l.versions[1].juge_le = '2026-11-05T08:00:00.000Z';
  V.deposer(p, l, { vignette: 'assets/review/livrables/v3.jpg' });
  assert.ok(s.ctx.COMPARER.bouton(p, l, 2, 3));
});

/* Une V2 soumise sans nouveau fichier après « Modifs demandées » : rien à
 * comparer, et l'écran de décision le dit, au-dessus de « Valider la V2 ». */
test('une version soumise sans nouveau fichier le dit avant la décision : « Même visuel que la V1 »', async () => {
  const { s, p, l, V } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour',
    motif: 'Remonter le prix de deux lignes', juge_le: '2026-11-04T08:00:00.000Z' }], { version: 1, vignette: 'assets/review/livrables/v1.jpg',
    fichiers: [{ id: 'F', type: 'asset', nom: 'v1.jpg', emplacement: 'assets/review/livrables/v1.jpg', version: 1, quand: '2026-11-02T08:00:00.000Z' }] });
  for (const nom of ['kv-modele', 'feedback', 'annotation']) await s.charger(nom);
  await s.charger('vue-asset', ['revue']);
  const el = s.ctx.O.el;
  s.ctx.UI = new Proxy({ banniere: (ton, t) => el('div', {}, t), eti: t => el('span', {}, t) }, { get: (t, k) => t[k] || (() => el('div')) });
  s.ctx.VUE_LIVRABLE = { validationEnCours: () => null, valideeAilleurs: () => false, decider: () => el('div'), controles: () => el('div') };
  const revue = () => s.interne['vue-asset'].revue(p, l, s.ctx.REMISE.versionCourante(l), (c, n) => '#' + c + (n || ''), () => {});
  const avant = () => texte(parcourir(revue(), n => /rvp-avant/.test(n.className || ''))[0]);
  V.soumettre(p, l);
  assert.equal(avant(), 'Modifs demandées sur la\u00a0V1\u00a0: «\u00a0Remonter le prix de deux lignes\u00a0»'
    + 'Même visuel que la\u00a0V1\u00a0: aucun nouveau fichier déposé.');
  /* Un nouveau fichier posé sur la V2 : la comparaison remplace la phrase. */
  V.poserVisuel(l, { vignette: 'assets/review/livrables/v2.jpg' });
  assert.equal(avant(), 'Modifs demandées sur la\u00a0V1\u00a0: «\u00a0Remonter le prix de deux lignes\u00a0»Comparer avec la\u00a0V1');
});

/* « Nouvelle version » sans fichier : la V3 montre le visuel de la V2. Sa
 * carte, dans la pile, le dit comme l'écran de décision, pour qu'on
 * n'attende pas un nouveau visuel qui n'existe pas. */
test('la pile dit « Même visuel que la V2 » sur une version ouverte ou soumise sans nouveau fichier', async () => {
  const { s, p, l, V } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour',
    motif: 'Agrandir le pack', juge_le: '2026-11-04T08:00:00.000Z' }], { version: 1, vignette: 'assets/review/livrables/v1.jpg',
    fichiers: [{ id: 'F', type: 'asset', nom: 'v1.jpg', emplacement: 'assets/review/livrables/v1.jpg', version: 1, quand: '2026-11-02T08:00:00.000Z' }] });
  for (const nom of ['kv-modele', 'feedback', 'annotation']) await s.charger(nom);
  await s.charger('vue-asset', ['precedente']);
  const el = s.ctx.O.el;
  s.ctx.UI = new Proxy({ banniere: (ton, t) => el('div', {}, t), eti: t => el('span', {}, t) }, { get: (t, k) => t[k] || (() => el('div')) });
  const memes = () => Object.fromEntries(parcourir(s.interne['vue-asset'].precedente(p, l, (c, n) => '#' + c + n),
    n => n.getAttribute && n.getAttribute('data-version')).map(c => [c.getAttribute('data-version'),
    parcourir(c, n => /vsp-meme/.test(n.className || '')).map(texte)]));
  const meme = 'Même visuel que la V2 : aucun nouveau fichier déposé.';
  V.deposer(p, l, { vignette: 'assets/review/livrables/v2.jpg' });
  assert.deepEqual(memes(), { 2: [], 1: [] }, 'un nouveau fichier : rien à dire');
  Object.assign(l.versions[1], { verdict: 'retour', motif: 'Le prix plus bas', juge_le: '2026-11-12T08:00:00.000Z' });
  s.ctx.VERSION.ouvrir(l, 'client', 'Le prix change', null);
  assert.equal(V.numero(l), 3);
  assert.deepEqual(memes(), { 3: [meme], 2: [], 1: [] }, 'la V3 ouverte sans fichier montre le visuel de la V2, et le dit');
  V.soumettre(p, l);
  assert.deepEqual(memes(), { 3: [meme], 2: [], 1: [] }, 'soumise sans nouveau fichier, de même');
  V.poserVisuel(l, { vignette: 'assets/review/livrables/v3.jpg' });
  assert.deepEqual(memes(), { 3: [], 2: [], 1: [] }, 'un fichier posé sur la V3 : la mention s’en va');
});

/* La pile des versions et le fil : ce qui reste à décider, ce qui compte
 * dans les allers-retours vendus, et ce qui a été soumis, sans « undefined ». */
test('la pile dit « Sans décision » et « comptée » ; le fil dit « Soumise » et sa date', async () => {
  const { s, p, l, V } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: null }],
    { version: 1, vignette: 'assets/review/livrables/v1.jpg' });
  for (const nom of ['kv-modele', 'feedback', 'annotation']) await s.charger(nom);
  await s.charger('vue-asset', ['precedente', 'archive']);
  const el = s.ctx.O.el;
  s.ctx.UI = new Proxy({ banniere: (ton, t) => el('div', {}, t), eti: t => el('span.eti', {}, t) }, { get: (t, k) => t[k] || (() => el('div')) });
  const etiquettes = () => Object.fromEntries(parcourir(s.interne['vue-asset'].precedente(p, l, (c, n) => '#' + c + n),
    n => n.getAttribute && n.getAttribute('data-version')).map(c => [c.getAttribute('data-version'),
    parcourir(c, n => /\beti\b/.test(n.className || '')).map(texte)]));
  /* « Déposer comme V2 » avant toute décision : la V1 ne sera plus présentée.
   * La pile, son historique et la comparaison le disent de la même façon. */
  V.deposer(p, l, { vignette: 'assets/review/livrables/v2.jpg' });
  assert.deepEqual(etiquettes(), { 2: ['actuelle'], 1: ['Sans décision'] });
  s.ctx.REMISE.preuveValide = () => null;
  s.ctx.REMISE.fichierServi = c => c;
  assert.match(texte(s.interne['vue-asset'].archive(p, l, 1, (c, n) => '#' + c + (n || ''))),
    /Sans décision\u00a0: la\u00a0V2 a été déposée avant que la\u00a0V1 soit jugée\./);
  s.ctx.COMPARER.ouvrir(p, l, 1, 2);
  assert.deepEqual(parcourir(s.dernier(), n => /cmp-legende/.test(n.className || '')).map(texte), ['V1sans décision', 'V2version actuelle']);
  /* Un retour client ferme la V2 : il compte, et la carte le dit, avec
   * l'accroche d'alors, ses deux-points et ses guillemets tenus. */
  l.versions[1].verdict = 'retour';
  l.versions[1].juge_le = '2026-11-11T08:00:00.000Z';
  l.kv = { copy: 'Le goût, vrai' };
  s.ctx.VERSION.ouvrir(l, 'client', 'Le client veut un autre fond', null);
  assert.deepEqual(etiquettes(), { 3: ['actuelle'], 2: ['Modifs demandées', 'comptée'], 1: ['Sans décision'] });
  const carte2 = texte(parcourir(s.interne['vue-asset'].precedente(p, l, (c, n) => '#' + c + n),
    n => n.getAttribute && n.getAttribute('data-version') === '2')[0]);
  assert.match(carte2, /Fermée par\u00a0: Retour client/);
  assert.match(carte2, /Accroche d'alors\u00a0: «\u00a0Le goût, vrai\u00a0»/);
  /* Le fil des versions : une soumission sans origine dit « Soumise » et sa
   * date ; une fermeture dit son origine. */
  const fil = texte(s.ctx.VERSION.fil(l));
  assert.doesNotMatch(fil, /undefined|NaN/);
  assert.match(fil, /V1Soumise3\u00a0nov\./);
  assert.match(fil, /V2Retour clientcomptéeLe client veut un autre fond10\u00a0nov\./);
});

/* Les fichiers d'une version se listent d'après le numéro reçu au dépôt :
 * celui qui est le visuel d'une autre version le dit, au lieu de contredire
 * l'image affichée au-dessus. */
test('l’historique d’une version titre ses fichiers et dit lequel est le visuel d’une autre version', async () => {
  const { s, p, l } = await installation([
    { n: 1, soumis_le: '2026-10-01T08:00:00.000Z', verdict: 'retour', motif: 'Logo plus grand', juge_le: '2026-10-02T08:00:00.000Z' },
    { n: 2, soumis_le: '2026-10-05T08:00:00.000Z', verdict: null },
  ], { version: 2, vignette: 'assets/review/livrables/L-f-v2.jpg', fichiers: [
    { id: 'F1', type: 'asset', nom: 'social-gh-v1.jpg', emplacement: 'assets/review/livrables/L-f-v1.jpg', version: 1, quand: '2026-09-30T08:00:00.000Z' },
    { id: 'F2', type: 'asset', nom: 'social-gh-v2.jpg', emplacement: 'assets/review/livrables/L-f-v2.jpg', version: 1, quand: '2026-10-03T08:00:00.000Z' },
  ] });
  for (const nom of ['kv-modele', 'feedback', 'annotation']) await s.charger(nom);
  await s.charger('vue-asset', ['archive']);
  const el = s.ctx.O.el;
  s.ctx.UI = new Proxy({ banniere: (ton, t) => el('div', {}, t), eti: t => el('span', {}, t) }, { get: (t, k) => t[k] || (() => el('div')) });
  s.ctx.REMISE.preuveValide = () => null;
  s.ctx.REMISE.fichierServi = c => c;
  const archive = s.interne['vue-asset'].archive(p, l, 1, (c, n) => '#' + c + (n || ''));
  const bloc = parcourir(archive, n => n.tagName === 'DETAILS')[0];
  assert.equal(bloc.getAttribute('open'), '', 'la liste reste ouverte');
  assert.equal(texte(parcourir(bloc, n => n.tagName === 'SUMMARY')[0]), 'Fichiers déposés pendant la\u00a0V1');
  assert.deepEqual(parcourir(bloc, n => n.tagName === 'LI').map(texte), ['social-gh-v1.jpg', 'social-gh-v2.jpg · visuel de la\u00a0V2']);
});

/* À 320 px, un motif saisi « … à trois mètres : un critère … » laissait
 * les deux-points en début de ligne, et « (avant le / 24 oct. 2026) »
 * séparait la date de « le ». La même règle vaut pour ce qui est saisi et
 * pour ce que l'outil écrit. */
test('la typographie française tient les deux-points, les guillemets et les dates à ce qui les précède', async () => {
  const { s, p, l, V } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour',
    motif: 'La canette ne se lit pas à trois mètres : un critère écrit de la big idea ; à revoir ?', juge_le: '2026-11-04T08:00:00.000Z' }],
    { version: 1, vignette: 'assets/review/livrables/v1.jpg' });
  const O = s.ctx.O;
  assert.equal(O.typo('Que manque-t-il ? « Le logo » : plus grand ; vite !'),
    'Que manque-t-il\u00a0? «\u00a0Le logo\u00a0»\u00a0: plus grand\u00a0; vite\u00a0!');
  assert.equal(O.typo('12:30, https://exemple.test'), '12:30, https://exemple.test', 'sans espace, rien ne change');
  assert.equal(O.typo(null), null);
  V.deposer(p, l, { vignette: 'assets/review/livrables/v2.jpg' });
  for (const nom of ['kv-modele', 'feedback', 'annotation']) await s.charger(nom);
  await s.charger('vue-asset', ['precedente']);
  const el = O.el;
  s.ctx.UI = new Proxy({ banniere: (ton, t) => el('div', {}, t), eti: t => el('span', {}, t) }, { get: (t, k) => t[k] || (() => el('div')) });
  const pile = s.interne['vue-asset'].precedente(p, l, (c, n) => '#' + c + n);
  assert.equal(texte(parcourir(pile, n => /vsp-m/.test(n.className || ''))[0]),
    'La canette ne se lit pas à trois mètres\u00a0: un critère écrit de la big idea\u00a0; à revoir\u00a0?');
  cliquer(s.ctx.COMPARER.bouton(p, l, 1, 2, 'Comparer avec la V1'));
  assert.match(texte(parcourir(s.dernier(), n => /cmp-demande/.test(n.className || ''))[0]), /trois mètres\u00a0: un critère/);
  for (const t of [O.typo('« kv.jpg » est au dossier.'), V.texteAbsent({ absent: true, numero: 1, avant: '2025-10-24T10:00:00.000Z' })]) {
    assert.doesNotMatch(t, / [:;?!»]|« /, t);
  }
  assert.match(V.texteAbsent({ absent: true, numero: 1, avant: '2025-10-24T10:00:00.000Z' }), /\(avant le\u00a024\u00a0oct\.\u00a02025\)\u00a0:/);
  /* Le nom composé d'une pièce ne se coupe pas devant « — » ni devant « · ». */
  const kv = await installation([], { version: 1, nom: 'Key visual — Ghana · Orvelle' });
  const nav = navigateur(kv.s);
  kv.s.ctx.IMAGE.accueillir(kv.l, { name: 'kv.jpg', type: 'image/jpeg', size: 2048 }, () => {});
  await attendre();
  assert.equal(nav.faits.pop(), '«\u00a0kv.jpg\u00a0» est au dossier de Key visual\u00a0— Ghana\u00a0· Orvelle.  Il se regarde depuis la carte.');
});

test('le panneau de comparaison dit d’abord ce qui avait été demandé sur la version d’avant', async () => {
  const { s, p, l, V } = await installation([{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour',
    motif: 'Le logo plus grand', juge_le: '2026-11-05T08:00:00.000Z' }], { version: 1, vignette: 'assets/review/livrables/v1.jpg' });
  V.deposer(p, l, { vignette: 'assets/review/livrables/v2.jpg' });
  cliquer(s.ctx.COMPARER.bouton(p, l, 1, 2, 'Comparer avec la V1'));
  const panneau = s.dernier();
  /* Les espaces insécables gardent « la V1 », les guillemets et la date
   * d'un seul tenant, à 320 px comme ailleurs. */
  assert.equal(texte(parcourir(panneau, n => /cmp-demande/.test(n.className))[0]),
    'Modifs demandées sur la\u00a0V1\u00a0: «\u00a0Le logo plus grand\u00a0»');
  assert.deepEqual(parcourir(panneau, n => /cmp-legende/.test(n.className)).map(texte), ['V1Modifs demandées · 5\u00a0nov.', 'V2version actuelle']);
  /* Côte à côte, une version s'agrandit d'un clic, et revient. */
  const v2 = parcourir(panneau, n => n.getAttribute && n.getAttribute('data-volet') === 'apres')[0];
  assert.equal(v2.getAttribute('aria-label'), 'Agrandir la V2');
  for (const f of v2.ecouteurs.click) f.call(v2, {});
  const seule = parcourir(panneau, n => n.tagName === 'IMG').map(n => n.getAttribute('src'));
  assert.deepEqual(seule, ['assets/review/livrables/v2.jpg'], 'la V2 seule, sur toute la largeur');
  /* Le retour se voit : un vrai bouton au-dessus de la version agrandie.
   * L'image agrandie revient aussi d'un clic, sans être un second bouton du
   * même nom pour le clavier. */
  assert.equal(parcourir(panneau, n => n.tagName === 'BUTTON' && n.textContent === 'Revoir les deux versions').length, 1);
  const retour = parcourir(panneau, n => n.getAttribute && n.getAttribute('data-volet') === 'apres')[0];
  assert.deepEqual([retour.getAttribute('role'), retour.getAttribute('aria-label'), retour.getAttribute('title')],
    [null, null, 'Revoir les deux versions']);
  for (const f of retour.ecouteurs.click) f.call(retour, {});
  assert.equal(parcourir(panneau, n => n.tagName === 'IMG').length, 2);
  const v1 = parcourir(panneau, n => n.getAttribute && n.getAttribute('data-volet') === 'avant')[0];
  for (const f of v1.ecouteurs.click) f.call(v1, {});
  cliquer(bouton(panneau, 'Revoir les deux versions'));
  assert.equal(parcourir(panneau, n => n.tagName === 'IMG').length, 2);
  assert.equal(parcourir(panneau, n => n.tagName === 'BUTTON' && n.textContent === 'Revoir les deux versions').length, 0);
});

test('sous 768 px, toucher une version ne la fait pas agrandir : l’autre reste en vue', async () => {
  const { s } = await installation([]);
  s.ctx.matchMedia = q => ({ matches: q === '(max-width: 767px)' });
  const vue = s.ctx.COMPARER.vue({ src: 'v1.jpg', titre: 'V1' }, { src: 'v2.jpg', titre: 'V2' }, 'cote');
  assert.equal(parcourir(vue, n => n.getAttribute && n.getAttribute('data-volet')).length, 0, 'aucune image ne réagit au toucher');
  assert.equal(parcourir(vue, n => n.tagName === 'IMG').length, 2);
  /* L'aide du rideau ne coupe pas « la V2 », ni ne commence une ligne par
   * les deux-points ; celle de la superposition non plus. */
  cliquer(bouton(vue, 'Rideau'));
  assert.equal(texte(parcourir(vue, n => /cmp-aide/.test(n.className))[0]),
    'Tirez le trait sur l\'image, ou réglez le curseur\u00a0: à gauche la\u00a0V1, à droite la\u00a0V2.');
  cliquer(bouton(vue, 'Superposition'));
  assert.equal(texte(parcourir(vue, n => /cmp-aide/.test(n.className))[0]),
    'Tirez sur l\'image ou le curseur\u00a0: à gauche la\u00a0V1, à droite la\u00a0V2.');
});
