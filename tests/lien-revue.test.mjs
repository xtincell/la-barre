// Le lien de revue d'une pièce (app/lien-revue.js), rejoué dans le bac à
// sable des décisions : vrais modules, horloge et hasard figés, faux DOM.
// La réponse du client, elle, se reçoit sur le serveur natif
// (tests/revue-client.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { bac, semer, projet, livrable, PERSONNES, bouton, cliquer, saisie } from './decisions-scenarios.mjs';

const app = fileURLToPath(new URL('../app/', import.meta.url));
const copie = x => JSON.parse(JSON.stringify(x));
const JOUR = 86400000;

function parcourir(n, test, out = []) {
  if (!n || typeof n !== 'object') return out;
  if (test(n)) out.push(n);
  for (const e of n.childNodes || []) parcourir(e, test, out);
  return out;
}
const boutons = n => parcourir(n, x => x.tagName === 'BUTTON').map(x => x.textContent.trim());

async function installation({ revue = true, extra = {} } = {}) {
  const s = await bac(app, 23);
  s.ctx.URL = URL;
  s.ctx.location.origin = 'https://fusee.recette.invalid';
  let octet = 0;
  s.ctx.crypto = { getRandomValues: a => { for (let i = 0; i < a.length; i++) a[i] = (octet++ * 37 + 11) & 255; return a; } };
  s.ctx.VAULT = { statutContexte: () => ({ revue }) };
  for (const nom of ['production', 'image', 'versions-livrable', 'lien-revue']) await s.charger(nom);
  semer(s.ctx, { personnes: PERSONNES, attentes: [], projets: [projet('P', { livrables: [livrable('L', {
    version: 1, vignette: 'assets/review/livrables/L-v1.jpg', ...extra })] })] });
  const p = s.ctx.DEPOT.trouve('projets', 'P');
  return { s, p, l: p.livrables[0], R: s.ctx.LIEN_REVUE };
}

test('créer : un jeton de 96 bits, la version en cours, trente jours, et l’attente de la réponse', async () => {
  const { s, p, l, R } = await installation();
  const x = R.creer(p, l, { nom: '  Awa Ndiaye ', canal: 'whatsapp' });
  assert.match(x.jeton, /^[a-f0-9]{24}$/);
  assert.equal(x.id, 'LR-' + x.jeton);
  assert.deepEqual([x.version, x.portee, x.revoque_le, copie(x.destinataire)], [1, 'revue', null, { nom: 'Awa Ndiaye', canal: 'whatsapp' }]);
  assert.equal(Date.parse(x.expire_le) - Date.parse(x.cree_le), 30 * JOUR);
  assert.equal(x.cree_par, s.ctx.ACTEUR.nom());
  assert.deepEqual(copie(l.liensRevue), [copie(x)]);
  const attentes = s.ctx.DEPOT.liste('attentes');
  assert.equal(attentes.length, 1);
  assert.deepEqual([attentes[0].lienRevue, attentes[0].destinataire, attentes[0].destinataireLibre, attentes[0].objet,
    attentes[0].projetId, attentes[0].resolu_le], [x.jeton, null, 'Awa Ndiaye', 'L', 'P', null]);
  assert.match(attentes[0].quoi, /^Réponse du client sur « Livrable L », V1$/);
  assert.ok(s.ctx.DEPOT.journal().some(j => j.action === 'lien de revue' && /pour Awa Ndiaye$/.test(j.detail)));
  // Un seul lien actif par pièce et par version : le redemander rend le même.
  assert.equal(R.creer(p, l, { nom: 'Autre personne' }), x);
  assert.equal(l.liensRevue.length, 1);
  assert.equal(s.ctx.DEPOT.liste('attentes').length, 1);
  assert.equal(R.actif(l), x);
  assert.equal(R.actif(l, 2), null);
});

test('une version pas encore soumise l’est avec son lien ; une version soumise ne l’est pas deux fois', async () => {
  const { s, p, l, R } = await installation({ extra: { versions: [] } });
  assert.equal(R.soumise(l, 1), false);
  assert.match(R.bloc(p, l, () => {}).textContent, /La V1 n'est pas encore soumise : le lien la soumet/);
  const x = R.creer(p, l, { nom: 'Awa' });
  assert.equal(x.version, 1);
  assert.deepEqual(copie(l.versions.map(v => [v.n, v.verdict, v.visuel && v.visuel.vignette])), [[1, null, 'assets/review/livrables/L-v1.jpg']],
    'soumise, en attente de décision, avec le visuel que le client verra');
  assert.ok(s.ctx.DEPOT.journal().some(j => j.action === 'soumission par le lien client'));
  R.revoquer(p, l, x.jeton);
  R.creer(p, l, { nom: 'Awa' });
  assert.equal(l.versions.length, 1, 'un nouveau lien sur la même version ne la soumet pas deux fois');
  // Une V2 ouverte par « Nouvelle version » (la V1 fermée), pas encore soumise.
  const v2 = await installation({ extra: { version: 2, versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour',
    juge_le: '2026-11-04T08:00:00.000Z' }, { n: 1, close_le: '2026-11-05T08:00:00.000Z', origine: 'client' }] } });
  assert.equal(v2.R.creer(v2.p, v2.l, { nom: 'Awa' }).version, 2);
  assert.deepEqual(copie(v2.l.versions.map(v => [v.n, !!v.close_le])), [[1, false], [1, true], [2, false]]);
  assert.equal(v2.l.version, 2);
});

test('les réponses du client se lisent sur les versions qu’il a vues', async () => {
  const { l, R } = await installation({ extra: { version: 2, versions: [
    { n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour', reponsesClient: [{ id: 'RC-1', recu_le: '2026-11-04T08:00:00.000Z' }] },
    { n: 1, close_le: '2026-11-05T08:00:00.000Z' },
    { n: 2, soumis_le: '2026-11-06T08:00:00.000Z', verdict: null, reponsesClient: [{ id: 'RC-2', version: 2, recu_le: '2026-11-07T08:00:00.000Z' },
      'illisible', { id: 'RC-3', version: 2, recu_le: '2026-11-08T08:00:00.000Z' }] }] } });
  assert.deepEqual(copie(R.reponses(l).map(r => [r.id, r.version])), [['RC-3', 2], ['RC-2', 2], ['RC-1', 1]], 'du plus récent au plus ancien');
  assert.deepEqual(copie(R.reponses(l, 1).map(r => r.id)), ['RC-1']);
  assert.deepEqual(copie(R.reponses(l, 3)), []);
  assert.deepEqual(copie(R.reponses({})), []);
});

test('un nom est exigé, court ; un canal inconnu devient « autre »', async () => {
  const { p, l, R } = await installation();
  assert.throws(() => R.creer(p, l, { nom: '   ' }), /Écrivez le nom du client/);
  assert.throws(() => R.creer(p, l, { nom: 'x'.repeat(81) }), /80 caractères/);
  assert.equal(l.liensRevue, undefined, 'rien n’est écrit');
  assert.equal(R.creer(p, l, { nom: 'Awa', canal: 'pigeon' }).destinataire.canal, 'autre');
});

test('une nouvelle version a son propre lien ; l’ancien vaut pour l’ancienne', async () => {
  const { s, p, l, R } = await installation({ extra: { versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z' }] } });
  const v1 = R.creer(p, l, { nom: 'Awa' });
  s.ctx.VERSIONS.deposer(p, l, { vignette: 'assets/review/livrables/L-v2.jpg' });
  assert.equal(l.version, 2);
  const v2 = R.creer(p, l, { nom: 'Awa' });
  assert.notEqual(v2.jeton, v1.jeton);
  assert.deepEqual([v1.version, v2.version], [1, 2]);
  assert.equal(R.actif(l, 1), v1);
  assert.equal(R.actif(l), v2);
  assert.deepEqual(copie(R.liste(l).map(x => x.version)), [2, 1], 'du plus récent au plus ancien');
  assert.deepEqual(copie(R.liste(l, 1).map(x => x.jeton)), [v1.jeton]);
});

test('révoquer : le lien ne mène plus nulle part, l’attente se ferme, rien n’est supprimé', async () => {
  const { s, p, l, R } = await installation();
  const x = R.creer(p, l, { nom: 'Awa' });
  assert.equal(R.revoquer(p, l, x.jeton), x);
  assert.ok(x.revoque_le);
  assert.equal(R.etat(x), 'revoque');
  assert.equal(R.actif(l), null);
  assert.equal(l.liensRevue.length, 1, 'le jeton reste écrit');
  const a = s.ctx.DEPOT.liste('attentes')[0];
  assert.deepEqual([a.resolu_le, a.clos], [x.revoque_le, 'lien révoqué']);
  assert.equal(R.revoquer(p, l, x.jeton), null, 'révoquer deux fois ne change rien');
  assert.equal(R.revoquer(p, l, 'inconnu'), null);
  // Révoqué, on peut en créer un autre pour la même version.
  assert.notEqual(R.creer(p, l, { nom: 'Awa' }).jeton, x.jeton);
});

test('un lien expire au bout de trente jours', async () => {
  const { p, l, R } = await installation();
  const x = R.creer(p, l, { nom: 'Awa' });
  assert.equal(R.etat(x, x.cree_le), 'actif');
  assert.equal(R.etat(x, new Date(Date.parse(x.expire_le) - 1000).toISOString()), 'actif');
  assert.equal(R.etat(x, x.expire_le), 'expire');
  assert.equal(R.etat(null), 'revoque');
});

test('hors de La Fusée, en démonstration ou sans visuel, l’écran le dit et ne crée rien', async () => {
  const hors = await installation({ revue: false });
  const texte = hors.R.bloc(hors.p, hors.l, () => {}).textContent;
  assert.match(texte, /depuis La Fusée/);
  assert.match(texte, /aucune page client n'existe, et rien ne serait envoyé/);
  assert.deepEqual(boutons(hors.R.bloc(hors.p, hors.l, () => {})), []);
  assert.equal(hors.l.liensRevue, undefined);

  const sans = await installation({ extra: { vignette: undefined } });
  assert.match(sans.R.empechement(sans.l), /Déposez d'abord le visuel/);

  const demo = await installation();
  demo.s.ctx.DEPOT.estDemonstration = () => true;
  assert.match(demo.R.empechement(demo.l), /La démonstration n'envoie rien/);
  assert.equal(await demo.R.publier(demo.p, demo.l, { jeton: 'a'.repeat(24), version: 1 }), null);
  assert.match(demo.s.refus.at(-1), /La démonstration n'envoie rien/);
});

test('« Créer le lien et le copier » : la base d’abord, puis la page publiée par La Fusée, puis le lien copié', async () => {
  const { s, p, l, R } = await installation();
  const ordre = [], copies = [];
  s.ctx.DEPOT.ecrireSurDisque = quand => { ordre.push('base'); quand(true); };
  s.ctx.navigator.clipboard = { writeText: async t => { copies.push(t); } };
  s.ctx.fetch = async (url, init) => {
    ordre.push(url);
    const corps = JSON.parse(init.body);
    assert.deepEqual([init.method, init.credentials], ['POST', 'same-origin']);
    return { ok: true, json: async () => ({ url: '/la-barre/revue/' + corps.jeton + '/piece', recu: corps }) };
  };
  let redessins = 0;
  const vue = R.bloc(p, l, () => { redessins++; });
  assert.deepEqual(boutons(vue), ['Créer le lien et le copier']);
  // Sans nom, rien ne part, et le manque se dit sous le champ.
  cliquer(parcourir(vue, n => n.tagName === 'BUTTON')[0]);
  assert.match(vue.textContent, /Écrivez le nom du client/);
  assert.deepEqual(ordre, []);
  saisie(vue).value = 'Awa Ndiaye';
  cliquer(bouton(vue, 'Créer le lien et le copier'));
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  const x = l.liensRevue[0];
  assert.deepEqual(ordre, ['base', 'revue']);
  assert.deepEqual(copies, ['https://fusee.recette.invalid/la-barre/revue/' + x.jeton + '/piece']);
  assert.equal(redessins, 1);
  // Le lien existe : le bloc propose de le copier ou de le révoquer.
  const apres = R.bloc(p, l, () => {});
  assert.deepEqual(boutons(apres), ['Copier le lien', 'Révoquer']);
  assert.match(apres.textContent, /Lien de la V1 pour Awa Ndiaye, créé le/);
});

test('une publication refusée par La Fusée le dit, et garde le lien pour réessayer', async () => {
  const { s, p, l, R } = await installation();
  s.ctx.DEPOT.ecrireSurDisque = quand => quand(true);
  s.ctx.fetch = async () => ({ ok: false, json: async () => ({ quoi: 'La pièce n’est pas dans la base relue.' }) });
  const x = R.creer(p, l, { nom: 'Awa' });
  assert.equal(await R.publier(p, l, x), null);
  assert.equal(s.refus.at(-1), 'La pièce n’est pas dans la base relue.');
  assert.equal(R.actif(l), x);
});

test('aucun effet au chargement', async () => {
  const appels = [];
  const espion = new Proxy({}, { get: (_, k) => { appels.push(String(k)); return () => {}; } });
  const sandbox = { document: espion, fetch: espion, setTimeout: espion, setInterval: espion, APP: espion, O: espion,
    DEPOT: espion, VAULT: espion, IMAGE: espion, VERSIONS: espion, crypto: espion };
  sandbox.window = sandbox;
  vm.runInContext(await readFile(new URL('../app/lien-revue.js', import.meta.url), 'utf8'), vm.createContext(sandbox));
  assert.deepEqual(appels, []);
  assert.equal(sandbox.LIEN_REVUE.DUREE_JOURS, 30);
});

test('le retour reçu par le lien : son canal, l’accord du client, et son auteur sans fiche', async () => {
  const { s } = await installation();
  await s.charger('feedback');
  const F = s.ctx.FEEDBACK;
  assert.deepEqual([F.CANAUX.lien.nom, F.CANAUX.lien.releve], ['Par le lien client', true], 'il se relève, il ne se saisit pas');
  assert.equal(F.ISSUES.accord.nom, 'Accord du client');
  const commun = { projet: 'P', niveau: 'declinaison', portee: 'declinaison', cibles: ['L'], marches: [], pistes: [], canal: 'lien', quand: '2026-11-26' };
  s.ctx.DEPOT.tout().feedbacks = [
    { ...commun, id: 'FB-1', issue: 'accord', auteur: null, auteurLibre: 'Awa Ndiaye', texte: 'Le client valide la V1.' },
    { ...commun, id: 'FB-2', issue: 'ouvert', auteur: null, auteurLibre: ' Awa Ndiaye ', texte: 'Le logo plus grand' },
    { ...commun, id: 'FB-3', issue: 'ouvert', auteur: null, texte: 'Sans nom' },
  ];
  assert.deepEqual(['FB-1', 'FB-2', 'FB-3'].map(id => F.cleAuteur(s.ctx.DEPOT.trouve('feedbacks', id))),
    ['libre:Awa Ndiaye', 'libre:Awa Ndiaye', 'inconnu']);
  assert.equal(F.nomAuteur('libre:Awa Ndiaye'), 'Awa Ndiaye');
  const auteurs = copie(F.parAuteur().map(a => [a.nom, a.n, a.ouverts]));
  assert.deepEqual(auteurs.sort(), [['Awa Ndiaye', 1, 1], ['auteur non nommé', 1, 1]], 'un accord ne se compte pas parmi les retours qui bousculent');
  assert.deepEqual(copie(F.ouverts('P').map(f => f.id)), ['FB-2', 'FB-3']);
});
