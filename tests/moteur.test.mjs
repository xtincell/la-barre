/* Le moteur sur le serveur : jeton de La Fusée, connexion par code d'OpenAI,
 * rédaction depuis un cadrage, et jamais un chemin caché servi. Le moteur est
 * un faux Codex écrit ici ; aucun appel sortant. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, chmod, mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { lancer, fermer } from './revue-serveur.mjs';

const JETON = 'moteur-recette-'.padEnd(64, '7');
let s;

// Un faux Codex : `login status` lit un drapeau, `login --device-auth` donne un code
// puis pose le drapeau, `exec` écrit une réponse qui recopie le début de la consigne.
const FAUX = `#!/usr/bin/env node
const fs = require('node:fs'), path = require('node:path');
const a = process.argv.slice(2), home = process.env.CODEX_HOME, drapeau = path.join(home, 'connecte');
if (a[0] === 'login' && a[1] === 'status') { console.log(fs.existsSync(drapeau) ? 'Logged in using ChatGPT' : 'Not logged in'); process.exit(fs.existsSync(drapeau) ? 0 : 1); }
if (a[0] === 'login' && a[1] === '--device-auth') {
  console.log('\\u001b[94mhttps://auth.openai.com/codex/device\\u001b[0m');
  console.log('   \\u001b[94mABCD-EFGH2\\u001b[0m');
  setTimeout(() => { fs.writeFileSync(drapeau, '1'); process.exit(0); }, 600);
  return;
}
if (a[0] === 'exec') {
  let entree = ''; process.stdin.on('data', (b) => entree += b); process.stdin.on('end', () => {
    const o = a[a.indexOf('-o') + 1];
    fs.writeFileSync(o, JSON.stringify({ resume: entree.slice(0, 400), propositions: [
      { champ: 'promesse', valeur: 'Une promesse rédigée', elements: [], pourquoi: 'Depuis le cadrage', extrait: 'brief' },
      { champ: 'inconnu', valeur: 'x', elements: [], pourquoi: '', extrait: '' }] }));
  });
}
`;

function appeler(chemin, { methode = 'GET', jeton, corps, entetes = {} } = {}) {
  const u = new URL(s.origin);
  return new Promise((resoudre, rejeter) => {
    const r = request({ host: u.hostname, port: u.port, path: chemin, method: methode,
      headers: { Host: 'la-barre-source:3000', ...(jeton ? { Authorization: 'Bearer ' + jeton } : {}),
        ...(corps ? { 'Content-Type': 'application/json' } : {}), ...entetes } }, (rep) => {
      let t = ''; rep.on('data', (b) => t += b); rep.on('end', () => {
        let j = null; try { j = JSON.parse(t); } catch { /* texte */ }
        resoudre({ status: rep.statusCode, texte: t, json: j });
      });
    });
    r.on('error', rejeter);
    r.end(corps ? JSON.stringify(corps) : undefined);
  });
}

before(async () => {
  const outil = await mkdtemp(join(tmpdir(), 'la-barre-moteur-'));
  const faux = join(outil, 'codex');
  await writeFile(faux, FAUX); await chmod(faux, 0o755);
  await mkdir(join(outil, 'home'));
  s = await lancer({ BARRE_MOTEUR_TOKEN: JETON, LA_BARRE_CODEX: faux, CODEX_HOME: join(outil, 'home') });
});
after(fermer);

test('sans le jeton, le moteur reste fermé à une autre machine', async () => {
  const e = await appeler('/ingestion/etat');
  assert.equal(e.json.ok, false);
  assert.match(e.json.raison, /poste de l’agence/);
  assert.equal((await appeler('/moteur/connexion', { methode: 'POST', entetes: { 'X-La-Barre': '1' } })).status, 403);
  assert.equal((await appeler('/ingestion/etat', { jeton: 'mauvais' })).json.ok, false);
});

test('avec le jeton, un moteur non connecté se dit connectable, puis se connecte par code', async () => {
  const e = await appeler('/ingestion/etat', { jeton: JETON });
  assert.equal(e.json.ok, false);
  assert.equal(e.json.connectable, true);
  assert.equal((await appeler('/moteur/connexion', { methode: 'POST', jeton: JETON })).status, 403, 'sans en-tête maison');
  const c = await appeler('/moteur/connexion', { methode: 'POST', jeton: JETON, entetes: { 'X-La-Barre': '1' } });
  assert.equal(c.status, 200);
  assert.equal(c.json.code, 'ABCD-EFGH2');
  assert.equal(c.json.url, 'https://auth.openai.com/codex/device');
  let fin;
  for (let i = 0; i < 20 && !fin; i++) {
    await new Promise((r) => setTimeout(r, 200));
    const g = await appeler('/moteur/connexion', { jeton: JETON });
    if (g.json.resultat) fin = g.json.resultat;
  }
  assert.equal(fin, 'connecte');
  const apres = await appeler('/ingestion/etat', { jeton: JETON });
  assert.equal(apres.json.ok, true);
  assert.match(apres.json.moteur, /compte ChatGPT de l’agence/);
});

test('la rédaction depuis un cadrage rend des propositions, filtrées sur les champs demandés', async () => {
  const corps = { mode: 'rediger', cible: { nom: 'Gamme de recette', rang: 'gamme' },
    champs: [{ cle: 'promesse', nom: 'Promesse', type: 'texte' }], texte: 'Mission « Plateforme de recette »\n## brief\n- probleme : des raisons' };
  assert.equal((await appeler('/ingestion/marque', { methode: 'POST', jeton: JETON, corps })).status, 403, 'sans en-tête maison');
  const lance = await appeler('/ingestion/marque', { methode: 'POST', jeton: JETON, corps, entetes: { 'X-La-Barre': '1' } });
  assert.equal(lance.status, 202, lance.texte);
  assert.equal((await appeler('/ingestion/tache/' + lance.json.tache)).json.ok, false, 'une tâche ne se relève pas sans jeton');
  let r;
  for (let i = 0; i < 30; i++) {
    r = await appeler('/ingestion/tache/' + lance.json.tache, { jeton: JETON });
    if (r.json.fin) break;
    await new Promise((x) => setTimeout(x, 100));
  }
  assert.equal(r.json.statut, 200, r.texte);
  assert.equal(r.json.mode, 'rediger');
  assert.deepEqual(r.json.propositions.map((p) => p.champ), ['promesse']);
  assert.match(r.json.resume, /directeur de la stratégie/);
  const vide = await appeler('/ingestion/marque', { methode: 'POST', jeton: JETON, corps: { ...corps, texte: ' ' }, entetes: { 'X-La-Barre': '1' } });
  let v;
  for (let i = 0; i < 30; i++) { v = await appeler('/ingestion/tache/' + vide.json.tache, { jeton: JETON }); if (v.json.fin) break; await new Promise((x) => setTimeout(x, 50)); }
  assert.equal(v.json.statut, 400);
  assert.equal((await appeler('/ingestion/tache/inconnue', { jeton: JETON })).status, 404);
});

test('un chemin caché ne se sert jamais', async () => {
  await mkdir(join(s.root, 'depots', '.moteur-codex'), { recursive: true });
  await writeFile(join(s.root, 'depots', '.moteur-codex', 'auth.json'), '{"secret":1}');
  for (const c of ['/depots/.moteur-codex/auth.json', '/depots/%2Emoteur-codex/auth.json', '/.git/config'])
    assert.equal((await appeler(c)).status, 404, c);
});
