import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

async function ouvrir() {
  const state = { marques: [{ id: 'MQ', nom: 'Marque', clientId: 'C', vault: { promesse: 'Ancienne référence', idee_directrice: 'Lecture locale', inferences: { promesse: { pourquoi: 'Ancienne hypothèse' } } }, gammes: { EVAP: { vault: { promesse: 'La gamme ensemble' } } } }], clients: [{ id: 'C', nom: 'Client', vault: {} }] };
  const c = vm.createContext({ console, Date, crypto: webcrypto, location: { pathname: '/la-barre/index.html', origin: 'https://test.invalid' }, MAISON: {}, O: { el() {} },
    DEPOT: { trouve: (type, id) => (state[type] || []).find(x => x.id === id), liste: type => state[type] || [], tracer() {}, enregistrer() {} },
  });
  c.window = c;
  vm.runInContext(await readFile(new URL('../app/vault.js', import.meta.url), 'utf8'), c);
  const context = { generatedAt: '2026-10-16T00:00:00Z', sharingMode: 'DOCUMENT_V2', brands: { MQ: { name: 'Marque courante', strategyId: 'current', url: '/cockpit/brand/fondation?strategy=current', fields: {
    'd.promesseMaitre': { value: 'Promesse courante', provenance: 'SOURCE', sourceId: 'D', sourceVersion: 29 },
    'a.prophecy': { value: { vision: 'Une ville vivante', horizon: '2029' }, provenance: 'INFERRED', sourceId: 'A', sourceVersion: 11 },
    'a.valeurs': { value: [{ valeur: 'Instinct', justification: 'Reconnue' }, { valeur: 'Communauté' }], provenance: 'UNKNOWN', sourceVersion: 11 },
  } } }, issues: [] };
  return { c, state, context };
}

test('les références courantes sont lues sans réécrire le dépôt ni lever une inférence', async () => {
  const { c, state, context } = await ouvrir(); const before = JSON.stringify(state);
  c.VAULT.connecter(context);
  assert.equal(c.VAULT.valeur('MQ', 'promesse'), 'Promesse courante');
  assert.equal(c.VAULT.inference('marque', 'MQ', 'promesse'), null);
  assert.match(c.VAULT.sourceDe('marque', 'MQ', 'promesse'), /documenté.*29/);
  assert.equal(c.VAULT.valeur('MQ', 'vision'), 'Une ville vivante');
  assert.equal(c.VAULT.inference('marque', 'MQ', 'vision').reference, true);
  assert.deepEqual(Array.from(c.VAULT.valeur('MQ', 'valeurs')), ['Instinct', 'Communauté']);
  assert.match(c.VAULT.sourceDe('marque', 'MQ', 'valeurs'), /origine à qualifier/);
  assert.equal(JSON.stringify(state), before);
});

test('la gamme spécialise sa marque et les références locales manquantes gardent leur origine', async () => {
  const { c, context } = await ouvrir(); c.VAULT.connecter(context);
  const p = { sections: { identite: { gamme: 'EVAP' } } };
  assert.equal(c.VAULT.pourDossier(p, 'MQ', 'promesse').valeur, 'La gamme ensemble');
  assert.equal(c.VAULT.valeur('MQ', 'idee_directrice'), 'Lecture locale');
  assert.match(c.VAULT.sourceDe('marque', 'MQ', 'idee_directrice'), /Référence La Barre.*absent/);
});

test('l’édition canonique reste dans son éditeur ; les autres gestes natifs restent persistants', async () => {
  const { c, state, context } = await ouvrir(); c.VAULT.connecter(context);
  assert.equal(c.VAULT.ecrireNiveau('marque', 'MQ', 'promesse', 'Écrasement'), false);
  assert.equal(c.VAULT.contresigner('marque', 'MQ', 'vision'), false);
  assert.equal(c.VAULT.ecrireNiveau('marque', 'MQ', 'idee_directrice', 'Correction locale'), true);
  assert.equal(state.marques[0].vault.idee_directrice, 'Correction locale');
  assert.equal(c.VAULT.ajouterPromo('MQ', 'Promo', 'Déclarée'), true);
  assert.equal(state.marques[0].vault.promos[0].nom, 'Promo');
  assert.equal(state.marques[0].vault.promesse, 'Ancienne référence');
});

test('un ancien lien exposé est renouvelé seulement sur le geste explicite ; la reprise ne double pas le lien', async () => {
  const { c, context } = await ouvrir(); c.VAULT.connecter(context);
  vm.runInContext(await readFile(new URL('../app/partage.js', import.meta.url), 'utf8'), c);
  const project = { id: 'P', partages: { cadrage: { jeton: 'a'.repeat(24), cree_le: '2026-10-13' } } };
  assert.equal(project.partages.cadrage.portee, undefined);
  const first = c.PARTAGE.creer(project, 'cadrage');
  assert.equal(first.portee, 'document'); assert.match(first.jeton, /^[a-f0-9]{24}$/);
  assert.equal(project.partagesRevoques.length, 1);
  assert.equal(project.partagesRevoques[0].jeton, 'a'.repeat(24));
  assert.equal(c.PARTAGE.creer(project, 'cadrage'), first);
  assert.match(c.PARTAGE.lien(first), /^https:\/\/test.invalid\/la-barre\/partage\/[a-f0-9]{24}\/document$/);
  c.PARTAGE.revoquer(project, 'cadrage');
  assert.equal(project.partages.cadrage, undefined);
});

test('une marque sélectionnée admet seulement un pointeur et conserve son autorité même sans champ reçu', async () => {
  const { c, state, context } = await ouvrir();
  c.DEPOT.ajoute = (type, row) => { state[type].push(row); return row; };
  context.choices = [{ id: 'MQ-FUSEE-node-a', nodeId: 'node-a', strategyId: 'strategy-a', name: 'Atelier Boréal', url: '/cockpit/brand/fondation?strategy=strategy-a' }];
  c.VAULT.connecter(context);
  assert.deepEqual(Array.from(c.VAULT.marquesDisponibles(), x => x.nom), ['Marque courante', 'Atelier Boréal']);
  assert.equal(state.marques.length, 1);
  assert.equal(c.VAULT.admettreMarque('MQ-FUSEE-node-a'), 'MQ-FUSEE-node-a');
  const pointer = state.marques[1];
  assert.equal(pointer.vault, undefined);
  assert.equal(JSON.stringify(pointer.sourceRefs), JSON.stringify([{ system: 'LA_FUSEE', kind: 'brand', id: 'node-a' }, { system: 'LA_FUSEE', kind: 'strategy', id: 'strategy-a' }]));
  assert.equal(c.VAULT.ecrireNiveau('marque', pointer.id, 'promesse', 'Fork local'), false);
  assert.equal(c.VAULT.plateforme('marque', pointer.id).url, '/cockpit/brand/fondation?strategy=strategy-a');
  c.VAULT.admettreMarque(pointer.id); assert.equal(state.marques.length, 2);
  c.VAULT.connecter({ brands: {}, choices: [] });
  assert.equal(c.VAULT.ecrireNiveau('marque', pointer.id, 'mission', 'Fork hors ligne'), false);
  assert.equal(c.VAULT.ecrireNiveau('gamme', pointer.id + '|SERVICE', 'promesse', 'Spécialisation locale'), true);
});

test('une identité absente, ambiguë ou occupée ne crée aucune marque', async () => {
  const { c, state, context } = await ouvrir();
  c.DEPOT.ajoute = (type, row) => { state[type].push(row); return row; };
  context.choices = [{ id: 'MQ', nodeId: 'node-a', strategyId: 'strategy-a', name: 'Autre' }];
  c.VAULT.connecter(context); const before = JSON.stringify(state);
  assert.throws(() => c.VAULT.admettreMarque('MQ'), /déjà utilisée/);
  assert.throws(() => c.VAULT.admettreMarque('MQ-FUSEE-inconnu'), /plus disponible/);
  assert.equal(JSON.stringify(state), before);
});

test('le raccord courant conserve la marque historique et ne déduit rien d’un nom identique', async () => {
  const { c, state, context } = await ouvrir();
  c.DEPOT.ajoute = (type, row) => { state[type].push(row); return row; };
  context.brands.MQ.nodeId = 'node-a';
  context.choices = [
    { id: 'MQ-FUSEE-node-a', nodeId: 'node-a', strategyId: 'current', name: 'Autre libellé' },
    { id: 'MQ-FUSEE-node-b', nodeId: 'node-b', strategyId: 'other', name: 'Marque courante' },
  ];
  c.VAULT.connecter(context);
  assert.deepEqual(Array.from(c.VAULT.marquesDisponibles(), x => x.id), ['MQ', 'MQ-FUSEE-node-b']);
  const before = JSON.stringify(state);
  assert.equal(c.VAULT.admettreMarque('MQ-FUSEE-node-a'), 'MQ', 'un choix ancien rejoint le vrai identifiant déjà présent');
  assert.equal(JSON.stringify(state), before);
  assert.equal(c.VAULT.plateforme('marque', 'MQ'), null, 'le contrat de lecture local historique reste distinct du pointeur canonique');
  assert.equal(c.VAULT.ecrireNiveau('marque', 'MQ', 'idee_directrice', 'Encore locale'), true);
});

test('plusieurs marques historiques reliées au même nœud ne sont ni fusionnées ni choisies implicitement', async () => {
  const { c, state, context } = await ouvrir();
  c.DEPOT.ajoute = (type, row) => { state[type].push(row); return row; };
  state.marques.push({ id: 'MQ2', nom: 'Autre entrée historique' });
  context.brands.MQ.nodeId = 'node-a';
  context.brands.MQ2 = { ...context.brands.MQ };
  context.choices = [{ id: 'MQ-FUSEE-node-a', nodeId: 'node-a', strategyId: 'current', name: 'Marque courante' }];
  c.VAULT.connecter(context); const before = JSON.stringify(state);
  assert.throws(() => c.VAULT.admettreMarque('MQ-FUSEE-node-a'), /plusieurs marques/i);
  assert.equal(JSON.stringify(state), before);
});

test('la personne connectée n’est déclarée que si La Fusée atteste ses gestes (LB3)', async () => {
  const { c, context } = await ouvrir();
  c.VAULT.connecter(context);
  assert.equal(c.VAULT.statutContexte().acteur, null);
  c.VAULT.connecter({ ...context, actor: { id: 'user-alice', name: 'Alice Martin' } });
  assert.equal(c.VAULT.statutContexte().acteur, null, 'sans la capacité, aucune personne imposée');
  c.VAULT.connecter({ ...context, actorAttestation: 'SESSION_V1', actor: { id: 'user-alice', name: ' Alice Martin ' } });
  assert.deepEqual(JSON.parse(JSON.stringify(c.VAULT.statutContexte().acteur)), { id: 'user-alice', nom: 'Alice Martin' });
  c.VAULT.connecter({ ...context, actorAttestation: 'SESSION_V1', actor: { id: '', name: 'Personne' } });
  assert.equal(c.VAULT.statutContexte().acteur, null);
  c.VAULT.connecter({ ...context, actorAttestation: 'SESSION_V1', actor: { id: 'user-b', name: null } });
  assert.equal(c.VAULT.statutContexte().acteur.nom, null);
});

test('le lien de revue client n’est proposé que si La Fusée déclare publier sa page', async () => {
  const { c, context } = await ouvrir();
  c.VAULT.connecter(context);
  assert.equal(c.VAULT.statutContexte().revue, false);
  c.VAULT.connecter({ ...context, clientReview: 'CLIENT_REVIEW_V2' });
  assert.equal(c.VAULT.statutContexte().revue, false, 'une autre version du contrat ne vaut pas celle-ci');
  c.VAULT.connecter({ ...context, clientReview: 'CLIENT_REVIEW_V1' });
  assert.equal(c.VAULT.statutContexte().revue, true);
});

test('une relecture du contexte garde la personne connectée jusqu’à sa réponse', async () => {
  const { c, context } = await ouvrir();
  let repondre; c.fetch = () => new Promise(r => { repondre = r; });
  c.VAULT.connecter({ ...context, actorAttestation: 'SESSION_V1', actor: { id: 'user-alice', name: 'Alice Martin' } });
  let redessins = 0;
  const lecture = c.VAULT.initialiser(() => { redessins++; });
  assert.equal(c.VAULT.statutContexte().etat, 'recu');
  assert.equal(c.VAULT.statutContexte().acteur.id, 'user-alice', 'l’écran redessiné pendant le réseau garde la personne');
  repondre({ ok: true, json: async () => ({ ...context, actorAttestation: 'SESSION_V1', actor: { id: 'user-alice', name: 'Alice Martin' } }) });
  await lecture;
  assert.equal(redessins, 0, 'rien n’a changé : pas de redessin');
  const echec = c.VAULT.initialiser(() => { redessins++; });
  repondre({ ok: false });
  await echec;
  assert.equal(c.VAULT.statutContexte().etat, 'erreur'); assert.equal(c.VAULT.statutContexte().acteur, null);
  assert.equal(redessins, 1);
});

test('une proposition lue dans un document entre à confirmer, garde son motif, et la valeur remplacée reste en révision', async () => {
  const { c, state } = await ouvrir();
  c.MAISON.titulaire = 'dc';
  assert.equal(c.VAULT.proposer('marque', 'MQ', 'mission', 'Imprimer les fêtes', { pourquoi: 'Section 2', extrait: 'Mission : imprimer', document: 'cadrage.md' }), true);
  const v = state.marques[0].vault;
  assert.equal(v.mission, 'Imprimer les fêtes');
  assert.equal(v.inferences.mission.nature, 'ingestion');
  assert.equal(v.inferences.mission.document, 'cadrage.md');
  assert.equal(c.VAULT.inference('marque', 'MQ', 'mission').pourquoi, 'Section 2');
  // Remplacer une valeur écrite : l'ancienne passe en révision, avec le document en motif.
  assert.equal(c.VAULT.proposer('marque', 'MQ', 'idee_directrice', 'Nouvelle idée', { pourquoi: 'p. 4', document: 'plateforme.pdf' }), true);
  const r = v.revisions.find(x => x.champ === 'idee_directrice');
  assert.equal(r.avant, 'Lecture locale');
  assert.match(r.motif, /plateforme\.pdf/);
  // Contresigner lève l'inférence et garde la valeur.
  assert.equal(c.VAULT.contresigner('marque', 'MQ', 'mission'), true);
  assert.equal(c.VAULT.inference('marque', 'MQ', 'mission'), null);
  assert.equal(v.mission, 'Imprimer les fêtes');
});

test('une plateforme lue dans La Fusée ne reçoit pas de proposition', async () => {
  const { c, state, context } = await ouvrir(); c.VAULT.connecter(context);
  assert.equal(c.VAULT.proposer('marque', 'MQ', 'promesse', 'Écrasement', { pourquoi: 'x' }), false);
  assert.equal(state.marques[0].vault.promesse, 'Ancienne référence');
});
