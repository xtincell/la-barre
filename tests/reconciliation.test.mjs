import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { JETON_MACHINE, lancer, fermer, semer, reponse, envoyer } from './revue-serveur.mjs';

const context = vm.createContext({ window: {} });
const source = await readFile(new URL('../app/reconciliation.js', import.meta.url), 'utf8').catch(() => '');
vm.runInContext(source, context);
const merge = (...args) => context.window.RECONCILIATION.reconcilier(...args);
const plain = value => JSON.parse(JSON.stringify(value));

test('deux gestes sur des champs distincts sont conservés sans arbitrage', () => {
  const base = { projets: [{ id: 'P1', nom: 'Noël', brief: { cible: 'Familles', budget: null } }] };
  const local = structuredClone(base), remote = structuredClone(base);
  local.projets[0].brief.cible = 'Jeunes adultes'; remote.projets[0].brief.budget = 100;
  const result = merge(base, local, remote);
  assert.equal(result.conflits.length, 0);
  assert.deepEqual(plain(result.valeur.projets[0].brief), { cible: 'Jeunes adultes', budget: 100 });
});

test('deux corrections du même champ restent proposées jusqu’au choix explicite', () => {
  const base = { projets: [{ id: 'P1', nom: 'Noël' }] };
  const local = { projets: [{ id: 'P1', nom: 'Local' }] };
  const remote = { projets: [{ id: 'P1', nom: 'Ailleurs' }] };
  const result = merge(base, local, remote);
  assert.equal(result.conflits.length, 1);
  assert.deepEqual(plain(result.conflits[0].chemin), ['projets','P1','nom']);
  assert.equal(result.conflits[0].ici, 'Local');
  const choices = { [result.conflits[0].cle]: 'distant' };
  assert.equal(merge(base, local, remote, choices).valeur.projets[0].nom, 'Ailleurs');
});

test('ajouts indépendants, ordre courant et journal sont préservés', () => {
  const base = { projets: [{ id: 'P1' }], journal: [{ quand: 'a', quoi: 'lu' }] };
  const local = structuredClone(base), remote = structuredClone(base);
  local.projets.push({ id: 'P2' }); remote.projets.push({ id: 'P3' });
  local.journal.push({ quand: 'b', quoi: 'ici' }); remote.journal.push({ quand: 'c', quoi: 'ailleurs' });
  const result = merge(base, local, remote);
  assert.equal(result.conflits.length, 0);
  assert.deepEqual(plain(result.valeur.projets.map(x => x.id)), ['P1','P3','P2']);
  assert.equal(result.valeur.journal.length, 3);
});

test('une suppression et une édition concurrentes exigent un choix', () => {
  const result = merge({ projets: [{ id: 'P1', nom: 'Initial' }] }, { projets: [] }, { projets: [{ id: 'P1', nom: 'Corrigé' }] });
  assert.equal(result.conflits.length, 1);
  assert.equal(result.conflits[0].iciPresent, false);
  const choices = { [result.conflits[0].cle]: 'distant' };
  assert.equal(merge({ projets: [{ id: 'P1', nom: 'Initial' }] }, { projets: [] }, { projets: [{ id: 'P1', nom: 'Corrigé' }] }, choices).valeur.projets.length, 1);
});

test('deux traces sur le même projet restent deux événements, leur id désigne le projet', () => {
  const result = merge({ journal: [] },
    { journal: [{ id:'P1', type:'projets', action:'saisie', quand:'a', detail:'Brief-back' }] },
    { journal: [{ id:'P1', type:'projets', action:'saisie', quand:'b', detail:'Brief-back' }] });
  assert.equal(result.conflits.length, 0);
  assert.equal(result.valeur.journal.length, 2);
});

test('réordonner des pages et corriger un texte conserve les deux gestes', () => {
  const base = { pages: [{ id:'a', titre:'A' }, { id:'b', titre:'B' }] };
  const local = { pages: [base.pages[1], base.pages[0]] }, remote = structuredClone(base);
  remote.pages[0].titre = 'A corrigé';
  const result = merge(base, local, remote);
  assert.equal(result.conflits.length, 0);
  assert.deepEqual(plain(result.valeur.pages.map(p => p.id)), ['b','a']);
  assert.equal(result.valeur.pages[1].titre, 'A corrigé');
});

test('deux ordres incompatibles restent à choisir sans perdre le contenu', () => {
  const base = { pages: ['a','b','c'].map(id => ({ id })) };
  const local = { pages:[base.pages[1],base.pages[0],base.pages[2]] };
  const remote = { pages:[base.pages[0],base.pages[2],base.pages[1]] };
  const result = merge(base,local,remote);
  assert.equal(result.conflits.length, 1);
  const chosen = merge(base,local,remote,{ [result.conflits[0].cle]:'ici' });
  assert.deepEqual(plain(chosen.valeur.pages.map(p => p.id)), ['b','a','c']);
});

test('un refus n’altère jamais les trois originaux', () => {
  const base = { valeur: 1 }, local = { valeur: 2 }, remote = { valeur: 3 };
  const before = JSON.stringify([base,local,remote]); merge(base,local,remote);
  assert.equal(JSON.stringify([base,local,remote]), before);
});

test('les champs spéciaux de JSON restent des données', () => {
  const remote = JSON.parse('{"__proto__":{"polluted":true},"x":1}');
  const result = merge({}, { y: 2 }, remote);
  assert.equal({}.polluted, undefined);
  assert.equal(Object.hasOwn(result.valeur, '__proto__'), true);
});

/* LB3 : une entrée revenue du serveur avec son attestation n'est pas une
 * modification concurrente de l'entrée restée nue ici. */
const ATTESTATION = { par: 'la-fusee', userId: 'user-alice', nom: 'Alice Martin', at: '2026-11-11T10:00:00.000Z', empreinte: 'e'.repeat(64), sceau: 's'.repeat(64) };
test('une attestation posée par le serveur se réunit sans arbitrage, journal compris', () => {
  const base = { decisions: [], journal: [{ quand: 'a', action: 'lu' }], campagnes: [{ id: 'C1', bilanVersions: [] }] };
  const decision = { id: 'DEC-1', type: 'piste', verdict: 'approuve' };
  const ligne = { quand: 'b', action: 'création', type: 'decisions', id: 'DEC-1' };
  const version = { id: 'BIL-C1', version: 1, contenu: 'Bilan', empreinte: 'f'.repeat(64) };
  const local = { decisions: [decision], journal: [...base.journal, ligne], campagnes: [{ id: 'C1', bilanVersions: [version] }] };
  const remote = { decisions: [{ ...decision, attestation: ATTESTATION }], journal: [...base.journal, { ...ligne, attestation: ATTESTATION }],
    campagnes: [{ id: 'C1', bilanVersions: [{ ...version, attestation: ATTESTATION }] }] };
  const result = merge(base, local, remote);
  assert.equal(result.conflits.length, 0);
  assert.deepEqual(plain(result.valeur), plain(remote), 'une seule ligne de journal, attestée ; la version de bilan attestée');
  /* Une ligne ajoutée ici entre-temps reste, nue, après celles du serveur. */
  const plus = { ...local, journal: [...local.journal, { quand: 'c', action: 'ici' }] };
  const r2 = merge(base, plus, remote);
  assert.equal(r2.conflits.length, 0);
  assert.deepEqual(plain(r2.valeur.journal), [...plain(remote.journal), { quand: 'c', action: 'ici' }]);
  /* Une vraie différence de contenu reste à arbitrer. */
  const autre = { ...remote, decisions: [{ ...decision, verdict: 'hors', attestation: ATTESTATION }] };
  const local2 = { ...local, decisions: [{ ...decision, verdict: 'reserve' }] };
  assert.equal(merge(base, local2, autre).conflits.length, 1);
});

/* S2a : la réponse d'un client arrive par son lien de revue et s'écrit sur le
 * serveur (servir.mjs, POST /revue-client/reponse) pendant que le poste
 * travaille. Le poste écrit avec la version qu'il avait lue : 409. Il relit,
 * rapproche et réécrit ; la réponse du client et son propre geste restent
 * tous les deux, sans rien à arbitrer. */
after(fermer);
const lirePoste = async s => {
  const r = await fetch(s.origin + '/depots/recette.json', { cache: 'no-store' });
  return { valeur: await r.json(), revision: r.headers.get('etag') };
};
const ecrirePoste = (s, valeur, revision) => fetch(s.origin + '/depots/recette.json', { method: 'PUT',
  headers: { 'Content-Type': 'application/json', 'If-Match': revision }, body: JSON.stringify(valeur, null, 1) });

async function croiser(geste) {
  const s = await lancer({ BARRE_REVUE_TOKEN: JETON_MACHINE });
  await semer(s);
  const lu = await lirePoste(s);
  const ici = structuredClone(lu.valeur);
  geste(ici);
  ici.enregistre_le = new Date().toISOString();
  const corps = reponse();
  assert.equal((await envoyer(s, corps)).status, 200, 'le client répond pendant que le poste travaille');
  const refus = await ecrirePoste(s, ici, lu.revision);
  assert.equal(refus.status, 409, 'le poste écrit avec une version dépassée');
  assert.equal((await refus.json()).code, 'REVISION_DEPASSEE');
  const distant = await lirePoste(s);
  const r = merge(lu.valeur, ici, distant.valeur);
  assert.deepEqual(plain(r.conflits), [], 'rien à arbitrer');
  const ecrit = await ecrirePoste(s, plain(r.valeur), distant.revision);
  assert.equal(ecrit.status, 200);
  const fin = (await lirePoste(s)).valeur;
  const l = fin.projets[0].livrables[0];
  assert.equal(l.reponsesClient.length, 1, 'la réponse du client a survécu');
  assert.equal(l.reponsesClient[0].reponseId, corps.reponseId);
  assert.equal(fin.feedbacks.length, 1);
  assert.equal(fin.attentes.find(a => a.id === 'AT-1').resolu_le, l.reponsesClient[0].recu_le);
  assert.equal(fin.journal.filter(j => j.action === 'réponse du client').length, 1);
  return { fin, l };
}

test('une réponse du client écrite par le serveur et une annotation du poste se rapprochent toutes les deux', async () => {
  const { l } = await croiser(b => {
    b.projets[0].livrables[0].annotations.push({ id: 'AN-ici', x: 50, y: 50, texte: 'Le fond est trop sombre', auteur: 'P-1',
      instant: null, quand: '2026-11-26T08:00:00.000Z', statut: 'aTraiter', version: 1, reprise: false });
  });
  const ids = l.annotations.map(a => a.id);
  assert.equal(ids.length, 4);
  assert.ok(ids.includes('AN-poste') && ids.includes('AN-ici'), 'l’annotation du poste est là');
  assert.equal(l.annotations.filter(a => a.source === 'lien').length, 2, 'les deux points du client sont là');
});

test('une décision prise au poste sur la même version, au même moment, se rapproche aussi', async () => {
  const { fin, l } = await croiser(b => {
    const v = b.projets[0].livrables[0].versions[0];
    v.verdict = 'retour'; v.juge_le = '2026-11-26T08:00:00.000Z'; v.motif = 'Le pack plus grand';
    b.decisions.push({ id: 'DEC-ICI', type: 'livrable', objet: 'L-1', projet: 'PRJ-1', verdict: 'retour', motif: 'Le pack plus grand',
      quand: '2026-11-26T08:00:00.000Z', qui: 'direction-creation', titre: 'Affiche', version: 1 });
  });
  assert.equal(l.versions[0].verdict, 'retour', 'la décision du poste est là');
  assert.equal(fin.decisions.length, 1);
  assert.equal(l.reponsesClient[0].version, 1, 'la réponse du client aussi, sur la version qu’il a vue');
  /* Écrite dans la version elle-même, la même réponse serait tombée en
   * conflit avec cette décision : les entrées de l.versions n'ont pas
   * d'identifiant, le rapprochement ne sait pas les réunir. D'où
   * l.reponsesClient, sur la pièce, chaque réponse portant sa version. */
  const base = { versions: [{ n: 1, verdict: null }] };
  const poste = { versions: [{ n: 1, verdict: 'retour' }] };
  const serveur = { versions: [{ n: 1, verdict: null, reponsesClient: [{ id: 'RC-1' }] }] };
  assert.deepEqual(plain(merge(base, poste, serveur).conflits.map(c => c.chemin)), [['versions']]);
});
