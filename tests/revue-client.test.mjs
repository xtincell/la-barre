/* La réponse du client par son lien de revue, reçue par le serveur natif
 * (servir.mjs, POST /revue-client/reponse), et la publication de sa page.
 *
 * Ces tests lancent le vrai servir.mjs, copié dans un dossier jetable, sur une
 * base fictive (tests/revue-serveur.mjs) : aucune donnée réelle, aucun appel
 * sortant. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { JETON_MACHINE, AUTRE, ACTIF, REVOQUE, EXPIRE, DOUBLE, ANCIEN, NON_SOUMISE, PERDUE, lancer, fermer, baseRevue, semer, lireBase,
  reponse, envoyer } from './revue-serveur.mjs';

after(fermer);

let ouvert;
before(async () => { ouvert = await lancer({ BARRE_REVUE_TOKEN: JETON_MACHINE }); });

test('sans jeton configuré, ou avec un jeton trop court, la route reste fermée et n’écrit rien', async () => {
  for (const env of [{}, { BARRE_REVUE_TOKEN: '' }, { BARRE_REVUE_TOKEN: 'court-'.padEnd(31, 'x') }]) {
    const s = await lancer(env); const avant = JSON.stringify(await semer(s), null, 1);
    for (const jeton of [null, JETON_MACHINE, env.BARRE_REVUE_TOKEN || 'x']) {
      const r = await envoyer(s, reponse(), jeton);
      assert.equal(r.status, 503, JSON.stringify(env));
      assert.equal((await r.json()).code, 'ROUTE_FERMEE');
    }
    assert.equal(JSON.stringify(await lireBase(s), null, 1), avant);
  }
});

test('un jeton absent, faux ou présenté autrement reçoit 401 ; une lecture, 405', async () => {
  const avant = JSON.stringify(await semer(ouvert), null, 1);
  for (const headers of [{}, { Authorization: 'Bearer ' + AUTRE }, { Authorization: 'Bearer ' + JETON_MACHINE.slice(0, -1) },
    { Authorization: 'Bearer ' + JETON_MACHINE + 'x' }, { Authorization: 'Basic ' + Buffer.from('revue:' + JETON_MACHINE).toString('base64') },
    { Authorization: JETON_MACHINE }]) {
    const r = await fetch(ouvert.origin + '/revue-client/reponse', { method: 'POST', headers, body: JSON.stringify(reponse()) });
    assert.equal(r.status, 401, JSON.stringify(headers));
    assert.match(r.headers.get('www-authenticate') || '', /^Bearer /);
  }
  const lecture = await fetch(ouvert.origin + '/revue-client/reponse', { headers: { Authorization: 'Bearer ' + JETON_MACHINE } });
  assert.equal(lecture.status, 405);
  assert.equal(lecture.headers.get('allow'), 'POST');
  assert.equal(JSON.stringify(await lireBase(ouvert), null, 1), avant);
  assert.match(await readFile(new URL('../servir.mjs', import.meta.url), 'utf8'), /timingSafeEqual/);
});

test('une réponse illisible est refusée (400), sans rien écrire', async () => {
  const avant = JSON.stringify(await semer(ouvert), null, 1);
  const mauvaises = [
    '{pas du json', [], reponse({ jeton: 'ABC' }), reponse({ reponseId: 'x' }), reponse({ decision: 'approuve' }),
    reponse({ nom: '  ' }), reponse({ nom: 'x'.repeat(81) }), reponse({ texte: 'x'.repeat(2001) }),
    reponse({ points: Array.from({ length: 31 }, () => ({ x: 1, y: 1, texte: 'a' })) }),
    reponse({ points: [{ x: 101, y: 5, texte: 'Hors cadre' }] }), reponse({ points: [{ x: 5, y: -1, texte: 'Hors cadre' }] }),
    reponse({ points: [{ x: 5, y: 5, texte: '  ' }] }), reponse({ points: [{ texte: 'Ni position ni instant' }] }),
    reponse({ points: [{ x: 5, y: 5, page: 0, texte: 'Page zéro' }] }), reponse({ points: [{ instant: -2, texte: 'Avant le début' }] }),
    reponse({ decision: 'modifs', texte: '', points: [] }), reponse({ version: 'deux' }),
  ];
  for (const corps of mauvaises) {
    const r = await envoyer(ouvert, corps);
    assert.equal(r.status, 400, JSON.stringify(corps).slice(0, 80));
    assert.equal((await r.json()).code, 'REPONSE_ILLISIBLE');
  }
  const lourd = await envoyer(ouvert, reponse({ texte: 'x'.repeat(70 * 1024) }));
  assert.equal(lourd.status, 413);
  assert.equal(JSON.stringify(await lireBase(ouvert), null, 1), avant);
});

test('un lien inconnu (404), révoqué ou expiré (410), écrit deux fois ou sans sa version (409) ne reçoit rien', async () => {
  const avant = JSON.stringify(await semer(ouvert), null, 1);
  const attendus = [['f6'.repeat(12), 404, 'LIEN_INCONNU'], [REVOQUE, 410, 'LIEN_REVOQUE'], [EXPIRE, 410, 'LIEN_EXPIRE'], [DOUBLE, 409, 'LIEN_AMBIGU'],
    [PERDUE, 409, 'VERSION_INTROUVABLE']];
  for (const [jeton, statut, code] of attendus) {
    const r = await envoyer(ouvert, reponse({ jeton }));
    assert.equal(r.status, statut, code);
    assert.equal((await r.json()).code, code);
  }
  assert.equal(JSON.stringify(await lireBase(ouvert), null, 1), avant);
});

test('une base illisible ou absente n’est pas remplacée (503)', async () => {
  const s = await lancer({ BARRE_REVUE_TOKEN: JETON_MACHINE });
  assert.equal((await envoyer(s, reponse())).status, 503, 'sans manifeste');
  await writeFile(join(s.root, 'depots', 'manifeste.json'), JSON.stringify({ reference: '../servir.mjs' }));
  assert.equal((await envoyer(s, reponse())).status, 503, 'une référence qui sort du dossier');
  await writeFile(join(s.root, 'depots', 'manifeste.json'), JSON.stringify({ reference: 'recette.json' }));
  await writeFile(join(s.root, 'depots', 'recette.json'), '{ abîmée');
  assert.equal((await envoyer(s, reponse())).status, 503);
  assert.equal(await readFile(join(s.root, 'depots', 'recette.json'), 'utf8'), '{ abîmée');
});

test('une demande de modification : retour, points, réponse, attente close, journal, et une base qui a changé', async () => {
  await semer(ouvert);
  const lue = await fetch(ouvert.origin + '/depots/recette.json');
  const etagAvant = lue.headers.get('etag');
  const corps = reponse();
  const r = await envoyer(ouvert, corps);
  assert.equal(r.status, 200);
  const recu = await r.json();
  assert.deepEqual([recu.ok, recu.versionDepassee, recu.attentesCloses], [true, false, 1]);
  assert.ok(Date.parse(recu.recu_le));
  const b = await lireBase(ouvert);
  const l = b.projets[0].livrables[0];
  // Les points du client, sur la version qu'il a vue, à côté de celui du poste.
  assert.equal(l.annotations.length, 3);
  assert.equal(l.annotations[0].id, 'AN-poste');
  const [a1, a2] = l.annotations.slice(1);
  assert.match(a1.id, /^AN-[0-9a-f]{10}$/);
  assert.deepEqual({ ...a1, id: undefined }, { id: undefined, x: 42.3, y: 18, texte: 'Agrandir le logo', auteur: null, instant: null,
    quand: recu.recu_le, statut: 'aTraiter', version: 1, reprise: false, auteurLibre: 'Awa Ndiaye', source: 'lien', reponseId: corps.reponseId });
  assert.deepEqual([a2.page, a2.x, a2.y], [2, 70, 80]);
  assert.equal('page' in a1, false, 'la première page ne s’écrit pas');
  // Le retour : daté, signé du nom, par le lien, ouvert.
  assert.equal(b.feedbacks.length, 1);
  const f = b.feedbacks[0];
  assert.deepEqual([f.canal, f.issue, f.auteur, f.auteurLibre, f.texte, f.projet, f.cibles, f.niveau, f.version, f.lienRevue, f.decisionClient,
    f.reponseId, f.quand], ['lien', 'ouvert', null, 'Awa Ndiaye', 'Le logo est trop petit.', 'PRJ-1', ['L-1'], 'declinaison', 1, ACTIF, 'modifs',
    corps.reponseId, recu.recu_le.slice(0, 10)]);
  // La réponse elle-même, rangée sur la version que le client a vue.
  assert.equal(l.versions.length, 1, 'aucune version ajoutée');
  const v1 = l.versions[0];
  assert.deepEqual(v1.reponsesClient.map(x => ({ ...x, id: undefined })), [{ id: undefined, reponseId: corps.reponseId, lienRevue: ACTIF, version: 1,
    decision: 'modifs', texte: 'Le logo est trop petit.', auteurLibre: 'Awa Ndiaye', recu_le: recu.recu_le, feedback: f.id,
    annotations: [a1.id, a2.id], versionDepassee: false }]);
  assert.match(v1.reponsesClient[0].id, /^RC-[0-9a-f]{10}$/);
  assert.deepEqual({ ...v1, reponsesClient: undefined }, { ...baseRevue().projets[0].livrables[0].versions[0], reponsesClient: undefined },
    'la version ne change que par sa réponse');
  assert.equal(v1.verdict, null, 'la réponse n’est pas une décision');
  assert.equal('reponsesClient' in l, false, 'rien sur la pièce elle-même');
  assert.deepEqual(b.decisions, [], 'Radar ne lit rien de neuf');
  // L'attente du lien se ferme ; l'autre reste ouverte.
  assert.deepEqual(b.attentes.map(a => [a.id, a.resolu_le, a.resolu_par || null]), [['AT-1', recu.recu_le, 'lien'], ['AT-2', null, null]]);
  assert.equal(b.journal.length, 2);
  assert.deepEqual(b.journal[1], { quand: recu.recu_le, qui: 'client', action: 'réponse du client', type: 'livrables', id: 'PRJ-1',
    detail: 'Affiche V1 — Awa Ndiaye demande une modification' });
  assert.equal(b.enregistre_le, recu.recu_le);
  assert.equal(b.schema, 5, 'aucune nouvelle collection, aucun nouveau schéma');
  assert.deepEqual(Object.keys(b).sort(), Object.keys(baseRevue()).sort());
  // La base a changé : un poste qui écrit avec l'ancienne version reçoit 409.
  const relue = await fetch(ouvert.origin + '/depots/recette.json');
  assert.notEqual(relue.headers.get('etag'), etagAvant);
  assert.equal(relue.headers.get('etag'), recu.revision);
  const ancienne = baseRevue();
  const put = await fetch(ouvert.origin + '/depots/recette.json', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': etagAvant },
    body: JSON.stringify(ancienne) });
  assert.equal(put.status, 409);
  const parBase = await fetch(ouvert.origin + '/depots/recette.json', { method: 'PUT', headers: { 'Content-Type': 'application/json',
    'X-Base': ancienne.enregistre_le }, body: JSON.stringify({ ...ancienne, enregistre_le: new Date().toISOString() }) });
  assert.equal(parBase.status, 409, 'un poste qui envoie sa base lue (X-Base) aussi');
});

test('une même réponse rejouée n’écrit rien de plus', async () => {
  await semer(ouvert);
  const corps = reponse();
  const premiere = await (await envoyer(ouvert, corps)).json();
  const apres = await readFile(join(ouvert.root, 'depots', 'recette.json'), 'utf8');
  for (let i = 0; i < 2; i++) {
    const r = await envoyer(ouvert, corps);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true, dejaRecu: true, recu_le: premiere.recu_le, versionDepassee: false });
  }
  assert.equal(await readFile(join(ouvert.root, 'depots', 'recette.json'), 'utf8'), apres);
  // Deux réponses distinctes, en même temps, s'écrivent toutes les deux.
  const [x, y] = await Promise.all([envoyer(ouvert, reponse({ decision: 'valide', texte: '', points: [] })), envoyer(ouvert, reponse())]);
  assert.deepEqual([x.status, y.status], [200, 200]);
  const b = await lireBase(ouvert);
  assert.equal(b.projets[0].livrables[0].versions[0].reponsesClient.length, 3);
  assert.equal(b.feedbacks.length, 3);
  assert.equal(new Set(b.feedbacks.map(f => f.id)).size, 3);
});

test('« Je valide » : un accord daté, sans décision ; une réponse sur une version dépassée le dit', async () => {
  await semer(ouvert);
  const r = await (await envoyer(ouvert, reponse({ decision: 'valide', texte: '', points: [] }))).json();
  assert.equal(r.versionDepassee, false);
  let b = await lireBase(ouvert);
  const f = b.feedbacks[0];
  assert.deepEqual([f.issue, f.decisionClient, f.texte, f.canal], ['accord', 'valide', 'Le client valide la V1.', 'lien']);
  assert.deepEqual(b.decisions, []);
  assert.equal(b.projets[0].livrables[0].annotations.length, 1, 'aucun point ajouté');
  assert.equal(b.journal.at(-1).detail, 'Affiche V1 — Awa Ndiaye valide la pièce');
  // La bannière est passée en V2 depuis le lien de sa V1 : la réponse porte sur la V1.
  const vieux = await (await envoyer(ouvert, reponse({ jeton: ANCIEN, points: [{ instant: 12.34, texte: 'Le son coupe' }] }))).json();
  assert.equal(vieux.versionDepassee, true);
  b = await lireBase(ouvert);
  const l2 = b.projets[0].livrables[1];
  assert.deepEqual(l2.versions.map(v => (v.reponsesClient || []).length), [1, 0], 'rangée sur la V1, pas sur la V2 en cours');
  const r1 = l2.versions[0].reponsesClient[0];
  assert.deepEqual([r1.version, r1.versionDepassee, l2.annotations[0].version, l2.annotations[0].instant, l2.annotations[0].x], [1, true, 1, 12.3, null]);
  assert.equal(l2.versions[0].verdict, 'retour', 'la décision de la V1 reste telle quelle');
});

test('une version en cours jamais soumise reçoit sa soumission avec la réponse', async () => {
  await semer(ouvert);
  const corps = reponse({ jeton: NON_SOUMISE, decision: 'valide', texte: 'Parfait.', points: [] });
  const r = await (await envoyer(ouvert, corps)).json();
  assert.equal(r.versionDepassee, false);
  const l3 = (await lireBase(ouvert)).projets[0].livrables[2];
  assert.equal(l3.versions.length, 1);
  assert.deepEqual({ ...l3.versions[0], reponsesClient: undefined },
    { n: 1, soumis_le: '2026-11-20T08:00:00.000Z', verdict: null, reponsesClient: undefined }, 'soumise à la création du lien, sans décision');
  assert.deepEqual(l3.versions[0].reponsesClient.map(x => [x.reponseId, x.decision, x.texte]), [[corps.reponseId, 'valide', 'Parfait.']]);
  // Rejouée, elle est retrouvée sur sa version.
  assert.equal((await (await envoyer(ouvert, corps)).json()).dejaRecu, true);
  assert.equal((await lireBase(ouvert)).projets[0].livrables[2].versions.length, 1);
});

test('la page de revue publiée par La Fusée s’écrit sous assets/review/revue/<jeton>.json, et seulement là', async () => {
  await semer(ouvert);
  const paquet = { schema: 1, titre: 'Affiche', version: 1, media: { type: 'image', src: 'assets/review/livrables/L-1.jpg' } };
  const chemin = '/assets/review/revue/' + ACTIF + '.json';
  const creation = await fetch(ouvert.origin + chemin, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-None-Match': '*' },
    body: JSON.stringify(paquet) });
  assert.equal(creation.status, 200);
  const lu = await fetch(ouvert.origin + chemin);
  assert.equal(lu.status, 200);
  assert.ok(lu.headers.get('etag'));
  assert.deepEqual(await lu.json(), paquet);
  for (const autre of ['/assets/review/revue/' + ACTIF.toUpperCase() + '.json', '/assets/review/revue/abc.json',
    '/assets/review/revue/' + ACTIF + '.js', '/assets/review/revue/sous/' + ACTIF + '.json', '/la-barre/assets/review/revue/' + ACTIF + '.json']) {
    const r = await fetch(ouvert.origin + autre, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-None-Match': '*' },
      body: JSON.stringify(paquet) });
    assert.equal(r.status, 403, autre);
  }
});
