// « Coller un message du client » (app/importeur-fil.js) : le message reçu
// sur WhatsApp ou par courriel, collé tel quel, devient des retours datés
// sur la pièce. Rejoué dans le bac à sable des décisions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { bac, semer, projet, livrable, PERSONNES, bouton, cliquer } from './decisions-scenarios.mjs';

const app = fileURLToPath(new URL('../app/', import.meta.url));
const copie = x => JSON.parse(JSON.stringify(x));
function parcourir(n, test, out = []) {
  if (!n || typeof n !== 'object') return out;
  if (test(n)) out.push(n);
  for (const e of n.childNodes || []) parcourir(e, test, out);
  return out;
}

async function installation() {
  const s = await bac(app, 31);
  for (const nom of ['production', 'image', 'versions-livrable', 'feedback', 'importeur-fil']) await s.charger(nom);
  s.ctx.KV.titre = l => l.nom;
  semer(s.ctx, { personnes: PERSONNES, feedbacks: [], contacts: [{ id: 'CT-1', nom: 'Awa Ndiaye', role: 'Cheffe de marque' }],
    projets: [projet('P', { livrables: [livrable('L', { version: 2, versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour' },
      { n: 2, soumis_le: '2026-11-05T08:00:00.000Z', verdict: null }] })] })] });
  const p = s.ctx.DEPOT.trouve('projets', 'P');
  return { s, p, l: p.livrables[0], I: s.ctx.IMPORT_FIL };
}

const WHATSAPP = `[26/11/2026, 14:32] Awa Ndiaye : le logo est trop petit
[26/11/2026, 14:33] Awa Ndiaye : et le prix doit être en gras
sur les deux formats
[27.11.26 09:10] Jean Mbarga : ok pour moi`;

test('une date de fil se lit en jour ; une date impossible ne se devine pas', async () => {
  const { I } = await installation();
  assert.deepEqual(['26/11/2026', '26.11.26', '3/1/2027', '31/02/2026', '26/11', 'demain', null].map(I.dateIso),
    ['2026-11-26', '2026-11-26', '2027-01-03', null, null, null, null]);
});

test('un fil WhatsApp collé : un retour par message, daté, rattaché au contact ou au nom écrit', async () => {
  const { p, l, I } = await installation();
  const r = copie(I.retoursDe(WHATSAPP, p, l, '2026-12-01'));
  assert.deepEqual(r.map(f => [f.texte, f.auteur, f.auteurLibre || null, f.quand]), [
    ['le logo est trop petit', 'CT:CT-1', null, '2026-11-26'],
    ['et le prix doit être en gras\nsur les deux formats', 'CT:CT-1', null, '2026-11-26'],
    ['ok pour moi', null, 'Jean Mbarga', '2026-11-27'],
  ]);
  for (const f of r) {
    assert.deepEqual([f.projet, f.cibles, f.niveau, f.issue, f.canal, f.version, f.colle], ['P', ['L'], 'declinaison', 'ouvert', 'message', 2, true]);
  }
  // Sans forme reconnue, un paragraphe par retour, daté du jour, sans auteur.
  assert.deepEqual(copie(I.retoursDe('Le fond plus clair.\n\nEt la marque plus haute.', p, l, '2026-12-01')
    .map(f => [f.texte, f.auteur, f.quand])), [['Le fond plus clair.', null, '2026-12-01'], ['Et la marque plus haute.', null, '2026-12-01']]);
});

test('« Coller un message du client » : relire, écarter un message, enregistrer les autres', async () => {
  const { s, p, l, I } = await installation();
  let apres = 0;
  I.retours(p, l, () => { apres++; });
  const panneau = s.dernier();
  const champ = parcourir(panneau, n => n.tagName === 'TEXTAREA')[0];
  // Rien de collé : rien ne s'enregistre.
  cliquer(bouton(panneau, 'Enregistrer les retours'));
  assert.match(s.refus.at(-1), /Collez le message du client/);
  champ.value = WHATSAPP;
  for (const f of champ.ecouteurs.input) f.call(champ, { target: champ });
  assert.match(panneau.textContent, /3 retours seront enregistrés/);
  cliquer(parcourir(panneau, n => n.tagName === 'BUTTON' && n.textContent.includes('gardé comme retour'))[2]);
  assert.match(panneau.textContent, /2 retours seront enregistrés/);
  cliquer(bouton(panneau, 'Enregistrer les retours'));
  const fbs = s.ctx.DEPOT.liste('feedbacks');
  assert.deepEqual(copie(fbs.map(f => f.texte)), ['le logo est trop petit', 'et le prix doit être en gras\nsur les deux formats']);
  assert.ok(fbs.every(f => /^FB-/.test(f.id) && f.enregistre_le && f.canal === 'message'));
  assert.equal(apres, 1);
  assert.ok(s.ctx.DEPOT.journal().some(j => j.action === 'retours collés' && /2 retours$/.test(j.detail)));
});
