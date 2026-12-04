/* Un serveur natif jetable et une base fictive pour la réponse du client par
 * son lien de revue. Partagé par tests/revue-client.test.mjs et
 * tests/reconciliation.test.mjs ; aucune donnée réelle, aucun appel sortant. */
import { mkdtemp, mkdir, copyFile, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

export const JETON_MACHINE = 'revue-recette-'.padEnd(64, '5');
export const AUTRE = 'revue-recette-'.padEnd(64, '6');
export const ACTIF = 'a1'.repeat(12), REVOQUE = 'b2'.repeat(12), EXPIRE = 'c3'.repeat(12), DOUBLE = 'd4'.repeat(12), ANCIEN = 'e5'.repeat(12);
// Une pièce jamais soumise, et une pièce dont la version du lien n'est plus écrite.
export const NON_SOUMISE = 'f7'.repeat(12), PERDUE = '08'.repeat(12);
const serveurs = [];

export async function lancer(env = {}) {
  const root = await mkdtemp(join(tmpdir(), 'la-barre-revue-'));
  await mkdir(join(root, 'depots'));
  await copyFile(new URL('../servir.mjs', import.meta.url), join(root, 'servir.mjs'));
  const reservation = createServer();
  reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const propre = { ...process.env };
  delete propre.BARRE_REVUE_TOKEN; delete propre.BARRE_RADAR_TOKEN;
  const child = spawn(process.execPath, [join(root, 'servir.mjs'), String(port)],
    { env: { ...propre, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  await once(child.stdout, 'data');
  const s = { root, child, origin: 'http://127.0.0.1:' + port };
  serveurs.push(s);
  return s;
}

export async function fermer() {
  for (const s of serveurs.splice(0)) {
    if (s.child.exitCode === null) { s.child.kill(); await once(s.child, 'exit'); }
    await rm(s.root, { recursive: true, force: true });
  }
}

const DANS = (jours) => new Date(Date.now() + jours * 86400000).toISOString();
const lien = (jeton, extra = {}) => ({ id: 'LR-' + jeton, jeton, version: 1, cree_le: '2026-11-20T08:00:00.000Z', cree_par: 'Poste',
  expire_le: DANS(20), revoque_le: null, destinataire: { nom: 'Client de recette', canal: 'whatsapp' }, portee: 'revue', ...extra });

export function baseRevue() {
  return {
    schema: 5, maison: 'Recette', enregistre_le: '2026-11-25T09:00:00.000Z',
    personnes: [{ id: 'P-1', nom: 'Personne de recette' }], decisions: [], feedbacks: [],
    attentes: [
      { id: 'AT-1', quoi: 'Réponse du client sur « Affiche », V1', projetId: 'P-1', objet: 'L-1', destinataire: null,
        destinataireLibre: 'Client de recette', lienRevue: ACTIF, envoye_le: '2026-11-20T08:00:00.000Z', resolu_le: null },
      { id: 'AT-2', quoi: 'Autre attente', destinataire: 'P-1', envoye_le: '2026-11-20T08:00:00.000Z', resolu_le: null },
    ],
    journal: [{ quand: '2026-11-20T08:00:00.000Z', qui: 'direction-creation', action: 'lien de revue', type: 'livrables', id: 'PRJ-1', detail: 'Affiche V1' }],
    projets: [{ id: 'PRJ-1', ref: 'REC-0001', nom: 'Projet de recette', cree_le: '2026-11-01T08:00:00.000Z', sections: {}, livrables: [
      { id: 'L-1', nom: 'Affiche', cree_le: '2026-11-02T08:00:00.000Z', version: 1, vignette: 'assets/review/livrables/L-1.jpg',
        versions: [{ n: 1, soumis_le: '2026-11-19T08:00:00.000Z', verdict: null }],
        annotations: [{ id: 'AN-poste', x: 10, y: 10, texte: 'Posé au poste', auteur: 'P-1', instant: null, quand: '2026-11-21T08:00:00.000Z',
          statut: 'aTraiter', version: 1, reprise: false }],
        liensRevue: [lien(ACTIF), lien(REVOQUE, { revoque_le: '2026-11-22T08:00:00.000Z' }), lien(EXPIRE, { expire_le: '2026-11-21T08:00:00.000Z' }),
          lien(DOUBLE)] },
      { id: 'L-2', nom: 'Bannière', cree_le: '2026-11-02T09:00:00.000Z', version: 2, vignette: 'assets/review/livrables/L-2.jpg',
        versions: [{ n: 1, soumis_le: '2026-11-10T08:00:00.000Z', verdict: 'retour', juge_le: '2026-11-11T08:00:00.000Z' },
          { n: 2, soumis_le: '2026-11-19T08:00:00.000Z', verdict: null }],
        liensRevue: [lien(ANCIEN, { version: 1 }), lien(DOUBLE)] },
      { id: 'L-3', nom: 'Dépliant', cree_le: '2026-11-02T10:00:00.000Z', version: 1, vignette: 'assets/review/livrables/L-3.jpg',
        liensRevue: [lien(NON_SOUMISE)] },
      { id: 'L-4', nom: 'Kakémono', cree_le: '2026-11-02T11:00:00.000Z', version: 2, vignette: 'assets/review/livrables/L-4.jpg', versions: [],
        liensRevue: [lien(PERDUE, { version: 1 })] },
    ] }],
  };
}

export async function semer(s, donnees = baseRevue()) {
  await writeFile(join(s.root, 'depots', 'manifeste.json'), JSON.stringify({ reference: 'recette.json' }));
  await writeFile(join(s.root, 'depots', 'recette.json'), JSON.stringify(donnees, null, 1));
  return donnees;
}
export const lireBase = async (s) => JSON.parse(await readFile(join(s.root, 'depots', 'recette.json'), 'utf8'));

let n = 0;
export const reponse = (extra = {}) => ({ jeton: ACTIF, reponseId: '0b7c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c' + String(++n).padStart(2, '0'),
  decision: 'modifs', nom: 'Awa Ndiaye', texte: 'Le logo est trop petit.', version: 1,
  points: [{ x: 42.34, y: 18, texte: 'Agrandir le logo' }, { x: 70, y: 80, page: 2, texte: 'La mention légale manque' }], ...extra });
export const envoyer = (s, corps, jeton = JETON_MACHINE, extra = {}) => fetch(s.origin + '/revue-client/reponse', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(jeton ? { Authorization: 'Bearer ' + jeton } : {}), ...extra },
  body: typeof corps === 'string' ? corps : JSON.stringify(corps),
});
