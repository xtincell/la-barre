/* Les éditions annuelles d'une plateforme : une édition se lit, s'écrit et
 * s'hérite sans jamais reprendre une autre année. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

async function ouvrir() {
  const state = {
    clients: [{ id: 'C', nom: 'Client', vault: { vision: 'Vision du groupe' }, editions: { 2027: { vault: { mission: 'Mission du groupe 2027' } } } }],
    marques: [{ id: 'MQ', nom: 'Marque', clientId: 'C', vault: { promesse: 'Promesse permanente' },
      gammes: { EVAP: { vault: {}, editions: { 2026: { vault: { idee_directrice: 'The We' } } } } } }],
    projets: [], campagnes: [],
  };
  const c = vm.createContext({ console, Date, crypto: webcrypto, location: { pathname: '/', origin: 'https://test.invalid' }, MAISON: { titulaire: 'test' }, O: { el() {} },
    DEPOT: { trouve: (type, id) => (state[type] || []).find(x => x.id === id), liste: type => state[type] || [], tracer() {}, enregistrer() {} } });
  c.window = c;
  vm.runInContext(await readFile(new URL('../app/vault.js', import.meta.url), 'utf8'), c);
  return { c, state };
}

test('une édition se lit sous son année et n’hérite jamais d’une autre année', async () => {
  const { c } = await ouvrir();
  assert.equal(c.VAULT.herite('gamme', 'MQ|EVAP@2026', 'idee_directrice').valeur, 'The We');
  assert.equal(c.VAULT.herite('gamme', 'MQ|EVAP@2027', 'idee_directrice').valeur, null, '2027 ne reprend pas 2026');
  assert.equal(c.VAULT.herite('gamme', 'MQ|EVAP', 'idee_directrice').valeur, null, 'la permanente reste vide');
  assert.equal(c.VAULT.nomDe('gamme', 'MQ|EVAP@2027'), 'Marque EVAP 2027');
  assert.deepEqual(Array.from(c.VAULT.editions('gamme', 'MQ|EVAP')), ['2026']);
});

test('une édition hérite de la permanente de son niveau, puis du parent de la même année', async () => {
  const { c } = await ouvrir();
  const p = c.VAULT.herite('gamme', 'MQ|EVAP@2027', 'promesse');
  assert.equal(p.valeur, 'Promesse permanente'); assert.equal(p.source.id, 'MQ'); assert.equal(p.propre, false);
  assert.equal(c.VAULT.herite('gamme', 'MQ|EVAP@2027', 'mission').valeur, 'Mission du groupe 2027');
  assert.equal(c.VAULT.herite('gamme', 'MQ|EVAP@2026', 'mission').valeur, null, 'l’édition 2027 du groupe ne vaut pas pour 2026');
  assert.equal(c.VAULT.herite('gamme', 'MQ|EVAP@2026', 'vision').valeur, 'Vision du groupe');
});

test('écrire une édition la crée, sans toucher à la permanente ni aux autres années ; lire ne crée rien', async () => {
  const { c, state } = await ouvrir();
  const avant = JSON.stringify(state);
  c.VAULT.herite('marque', 'MQ@2030', 'promesse'); c.VAULT.etatNiveau('gamme', 'MQ|EVAP@2031');
  assert.equal(JSON.stringify(state), avant, 'une lecture ne crée pas d’édition');
  assert.equal(c.VAULT.ecrireNiveau('gamme', 'MQ|EVAP@2027', 'idee_directrice', 'Au-delà du matin'), true);
  const g = state.marques[0].gammes.EVAP;
  assert.equal(g.editions['2027'].vault.idee_directrice, 'Au-delà du matin');
  assert.equal(g.editions['2026'].vault.idee_directrice, 'The We');
  assert.equal(g.vault.idee_directrice, undefined);
  assert.equal(c.VAULT.proposer('gamme', 'MQ|EVAP@2027', 'promesse', 'Le lait de toute la journée', { pourquoi: 'test' }), true);
  assert.equal(g.editions['2027'].vault.inferences.promesse.pourquoi, 'test');
  assert.equal(state.marques[0].vault.promesse, 'Promesse permanente');
});

test('un dossier lit l’édition de son année : déclarée, sinon campagne, échéance ou création', async () => {
  const { c } = await ouvrir();
  const eoy = { cree_le: '2026-09-28T10:00:00Z', sections: { identite: { gamme: 'EVAP' } } };
  const mission = { cree_le: '2026-12-07T10:00:00Z', sections: { identite: { gamme: 'EVAP', millesime: '2027' } } };
  assert.equal(c.VAULT.anneeDuDossier(eoy), '2026');
  assert.equal(c.VAULT.anneeDuDossier(mission), '2027');
  assert.equal(c.VAULT.pourDossier(eoy, 'MQ', 'idee_directrice').valeur, 'The We');
  assert.equal(c.VAULT.pourDossier(mission, 'MQ', 'idee_directrice').valeur, null);
  assert.equal(c.VAULT.anneeDuDossier({ sections: { identite: { echeance: '2028-03-01' } } }), '2028');
});

test('l’arbre garde une gamme qui n’a qu’une édition', async () => {
  const { c } = await ouvrir();
  const marque = c.VAULT.arbre()[0].enfants[0];
  assert.deepEqual(Array.from(marque.enfants.map((g) => g.id)), ['MQ|EVAP']);
});
