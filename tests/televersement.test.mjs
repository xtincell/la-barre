// Le transport des fichiers : servir.mjs lancé sur un dossier temporaire,
// comme dans le job « image » de la CI. Un original monte en binaire, en flux,
// jusqu'au plafond (LA_BARRE_PLAFOND_MO) ; au-delà, 413 et rien n'est écrit.
// La donnée base64 d'avant reste reçue.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, copyFile, readFile, readdir, rm, stat, writeFile, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { request } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';

const PLAFOND_MO = 21;
let root, child, origin, port;
/* Les restes d'un serveur arrêté en pleine réception, posés avant le démarrage. */
const RESTES = 'assets/review/livrables';
const VIEUX = '.L-1-f-vieux.mov.reception-0b6c2f1e-3d4a-4f5b-8c6d-7e8f9a0b1c2d';
const RECENT = '.L-1-f-recent.mov.reception-1c7d3f2e-4e5b-4a6c-9d7e-8f9a0b1c2d3e';
const AUTRE = '.cache-de-quelqu-un';

before(async () => {
  root = await mkdtemp(join(tmpdir(), 'la-barre-televersement-'));
  await mkdir(join(root, 'assets', 'review'), { recursive: true });
  await copyFile(new URL('../servir.mjs', import.meta.url), join(root, 'servir.mjs'));
  await mkdir(join(root, RESTES), { recursive: true });
  for (const nom of [VIEUX, RECENT, AUTRE]) await writeFile(join(root, RESTES, nom), 'à moitié reçu');
  const ilYaDeuxHeures = new Date(Date.now() - 2 * 3600 * 1000);
  for (const nom of [VIEUX, AUTRE]) await utimes(join(root, RESTES, nom), ilYaDeuxHeures, ilYaDeuxHeures);
  const reservation = createServer();
  reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
  port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  origin = 'http://127.0.0.1:' + port;
  child = spawn(process.execPath, [join(root, 'servir.mjs'), String(port)],
    { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, LA_BARRE_PLAFOND_MO: String(PLAFOND_MO) } });
  await once(child.stdout, 'data');
});
after(async () => {
  if (child && child.exitCode === null) { child.kill(); await once(child, 'exit'); }
  if (root) await rm(root, { recursive: true, force: true });
});

const Mo = 1024 * 1024;
const octets = (n, graine = 7) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i += 4096) b[i] = (i / 4096 + graine) & 0xff; return b; };
const empreinte = b => createHash('sha256').update(b).digest('hex');
const put = (chemin, corps, entetes = {}) => fetch(origin + chemin, { method: 'PUT', headers: entetes, body: corps });

/* Une requête brute : un chemin que fetch ne normaliserait pas, ou un corps
 * envoyé par morceaux sans en annoncer la taille. */
function brut(chemin, morceaux, { couper } = {}) {
  return new Promise((ok, ko) => {
    const r = request({ host: '127.0.0.1', port, method: 'PUT', path: chemin, headers: { 'Content-Type': 'application/octet-stream' } }, res => {
      const bouts = []; res.on('data', b => bouts.push(b));
      res.on('end', () => ok({ statut: res.statusCode, corps: Buffer.concat(bouts).toString('utf8') }));
    });
    r.on('error', e => (couper ? ok({ statut: 0, erreur: e.code }) : ko(e)));
    (async () => {
      for (const m of morceaux) { if (!r.write(m)) await once(r, 'drain'); }
      if (couper) { setTimeout(() => r.destroy(), 50); return; }
      r.end();
    })();
  });
}

async function provisoires() {
  const dossier = join(root, 'assets', 'review', 'originaux');
  try { return (await readdir(dossier)).filter(n => n.includes('.reception-')); } catch { return []; }
}

test('au démarrage, le reste d’une réception plus vieux que le délai de réception est retiré, et rien d’autre', async () => {
  const restes = async () => (await readdir(join(root, RESTES))).sort();
  for (let i = 0; i < 40 && (await restes()).includes(VIEUX); i++) await new Promise(r => setTimeout(r, 25));
  assert.deepEqual(await restes(), [AUTRE, RECENT].sort(), 'une réception récente peut encore se compléter ; un autre fichier n’est pas touché');
  for (const nom of [RECENT, AUTRE]) await rm(join(root, RESTES, nom));
});

test('un original de 20 Mo monte en binaire, tel quel, et se relit par plages', async () => {
  const film = octets(20 * Mo);
  const r = await put('/assets/review/originaux/L-1-f-spot.mov', film,
    { 'Content-Type': 'video/quicktime', 'X-La-Barre-Taille': String(film.length) });
  assert.equal(r.status, 200);
  const recu = await r.json();
  assert.equal(recu.ok, true);
  assert.equal(recu.octets, film.length);
  assert.equal(recu.revision, '"' + empreinte(film) + '"');
  assert.equal(r.headers.get('etag'), recu.revision);
  const disque = await readFile(join(root, 'assets', 'review', 'originaux', 'L-1-f-spot.mov'));
  assert.equal(empreinte(disque), empreinte(film), 'les octets sur le disque sont ceux envoyés');
  const plage = await fetch(origin + '/assets/review/originaux/L-1-f-spot.mov', { headers: { Range: 'bytes=0-1023' } });
  assert.equal(plage.status, 206);
  assert.equal(plage.headers.get('content-type'), 'video/quicktime');
  assert.equal(plage.headers.get('content-range'), 'bytes 0-1023/' + film.length);
  assert.deepEqual(Buffer.from(await plage.arrayBuffer()), film.subarray(0, 1024));
  assert.deepEqual(await provisoires(), [], 'aucun fichier provisoire ne reste');
});

test('au-delà du plafond : 413, le plafond est dit, rien n’est écrit', async () => {
  const lourd = octets(PLAFOND_MO * Mo + 1);
  const r = await put('/assets/review/originaux/trop-lourd.mp4', lourd, { 'Content-Type': 'video/mp4' });
  assert.equal(r.status, 413);
  const refus = await r.json();
  assert.deepEqual([refus.ok, refus.code, refus.plafond_mo], [false, 'TROP_LOURD', PLAFOND_MO]);
  await assert.rejects(stat(join(root, 'assets', 'review', 'originaux', 'trop-lourd.mp4')), { code: 'ENOENT' });
  /* Sans taille annoncée (envoi par morceaux), le compte des octets arrête la
   * réception au plafond. */
  const morceaux = Array.from({ length: PLAFOND_MO + 2 }, (_, i) => octets(Mo, i));
  const sansTaille = await brut('/assets/review/originaux/par-morceaux.mov', morceaux);
  assert.equal(sansTaille.statut, 413);
  assert.equal(JSON.parse(sansTaille.corps).code, 'TROP_LOURD');
  await assert.rejects(stat(join(root, 'assets', 'review', 'originaux', 'par-morceaux.mov')), { code: 'ENOENT' });
  assert.deepEqual(await provisoires(), [], 'le provisoire s’efface');
  /* Hors des originaux, le plafond reste celui d'une vignette : 24 Mo. */
  const vignette = await put('/assets/review/livrables/L-1-f-a.jpg', octets(25 * Mo), { 'Content-Type': 'image/jpeg' });
  assert.equal(vignette.status, 413);
  assert.equal((await vignette.json()).plafond_mo, 24);
  /* Le serveur répond encore après ces refus. */
  assert.equal((await put('/assets/review/originaux/apres.gif', Buffer.from('GIF89a-recette'))).status, 200);
});

test('après un 413, le reste d’un envoi sans fin n’est pas lu : la connexion se ferme peu après la réponse', async () => {
  /* Un envoi par morceaux qui dépasse le plafond, puis continue au goutte-à-
   * goutte : la réponse arrive, et la connexion se ferme quelques secondes
   * plus tard, sans attendre la fin d'un corps qui pourrait faire un
   * gigaoctet. */
  const debut = Date.now();
  const issue = await new Promise(ok => {
    let statut = 0, finiLe = 0, envoye = 0;
    const r = request({ host: '127.0.0.1', port, method: 'PUT', path: '/assets/review/originaux/sans-fin.mov',
      headers: { 'Content-Type': 'application/octet-stream' } }, res => { statut = res.statusCode; res.resume(); });
    const clore = () => { if (!finiLe) { finiLe = Date.now(); clearInterval(goutte); ok({ statut, duree: finiLe - debut, envoye }); } };
    r.on('error', clore); r.on('close', clore);
    const goutte = setInterval(() => {
      if (r.destroyed) return clore();
      envoye += 65536; r.write(octets(65536));
      if (Date.now() - debut > 12000) { r.end(); }
    }, 50);
    for (let i = 0; i < PLAFOND_MO + 2; i++) { r.write(octets(Mo, i)); envoye += Mo; }
  });
  assert.equal(issue.statut, 413, 'la réponse arrive avant la fermeture');
  assert.ok(issue.duree < 9000, 'la connexion se ferme sans attendre la fin du corps (' + issue.duree + ' ms)');
  await assert.rejects(stat(join(root, 'assets', 'review', 'originaux', 'sans-fin.mov')), { code: 'ENOENT' });
  for (let i = 0; i < 40 && (await provisoires()).length; i++) await new Promise(r => setTimeout(r, 25));
  assert.deepEqual(await provisoires(), []);
  assert.equal((await fetch(origin + '/assets/review/originaux/L-1-f-spot.mov', { method: 'HEAD' })).status, 200, 'le serveur répond toujours');
});

test('un chemin qui remonte, ou hors des médias, est refusé (403) sans rien écrire', async () => {
  for (const chemin of ['/assets/review/originaux/../../../servir.mjs', '/assets/review/originaux/..%2F..%2Fpiege.gif',
    '/assets/review/%2e%2e/%2e%2e/piege.mov', '/assets/review/originaux/piege.exe', '/assets/production/x.gif', '/piege.gif',
    /* « /assets/review/ » au milieu d'un chemin n'ouvre pas l'écriture ailleurs. */
    '/app/assets/review/originaux/piege.mov', '/la-barre/assets/review/vignettes/piege.jpg']) {
    const r = await brut(chemin, [Buffer.from('GIF89a')]);
    assert.equal(r.statut, 403, chemin);
  }
  await assert.rejects(stat(join(root, 'app')), { code: 'ENOENT' }, 'rien n’est écrit sous app/');
  await assert.rejects(stat(join(root, 'piege.gif')), { code: 'ENOENT' });
  assert.match(await readFile(join(root, 'servir.mjs'), 'utf8'), /servir\.mjs — serveur statique/, 'servir.mjs est intact');
});

test('un GIF animé est servi tel quel : mêmes octets, type image/gif', async () => {
  /* Deux images : le GIF n'est jamais passé par un canevas. */
  const gif = Buffer.concat([Buffer.from('GIF89a'), octets(3 * Mo, 3), Buffer.from([0x3b])]);
  assert.equal((await put('/assets/review/originaux/L-1-f-anim.gif', gif, { 'Content-Type': 'image/gif' })).status, 200);
  const lu = await fetch(origin + '/assets/review/originaux/L-1-f-anim.gif');
  assert.equal(lu.status, 200);
  assert.equal(lu.headers.get('content-type'), 'image/gif');
  assert.equal(empreinte(Buffer.from(await lu.arrayBuffer())), empreinte(gif));
  /* Le PDF d'un BAT, aussi, se lit par plages. */
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), octets(Mo)]);
  assert.equal((await put('/assets/review/originaux/L-1-f-bat.pdf', pdf, { 'Content-Type': 'application/pdf' })).status, 200);
  const page = await fetch(origin + '/assets/review/originaux/L-1-f-bat.pdf', { headers: { Range: 'bytes=0-4' } });
  assert.deepEqual([page.status, page.headers.get('content-type'), await page.text()], [206, 'application/pdf', '%PDF-']);
});

test('la voie d’avant reste ouverte : une donnée base64 s’écrit en binaire', async () => {
  const r = await put('/assets/review/vignettes/ancienne.png', 'data:image/png;base64,cHJvYmU=', { 'Content-Type': 'text/plain' });
  assert.equal(r.status, 200);
  assert.equal(await (await fetch(origin + '/assets/review/vignettes/ancienne.png')).text(), 'probe');
  const gif = await put('/assets/review/vignettes/ancienne.gif', 'data:image/gif;base64,R0lGODlh', { 'Content-Type': 'text/plain' });
  assert.equal(gif.status, 200);
  assert.equal(await (await fetch(origin + '/assets/review/vignettes/ancienne.gif')).text(), 'GIF89a');
  /* Une donnée qui n'est pas un média est refusée, comme avant. */
  assert.equal((await put('/assets/review/vignettes/texte.png', 'data:text/html;base64,PGI+', { 'Content-Type': 'text/plain' })).status, 400);
});

test('un corps vide, abîmé en route ou interrompu ne laisse aucun fichier', async () => {
  const vide = await put('/assets/review/originaux/vide.mov', Buffer.alloc(0), { 'Content-Type': 'video/quicktime' });
  assert.equal(vide.status, 400);
  /* Un relais qui aurait lu les octets comme du texte en change la taille. */
  const abime = await put('/assets/review/originaux/abime.mov', octets(4096), { 'Content-Type': 'video/quicktime', 'X-La-Barre-Taille': '5000' });
  assert.equal(abime.status, 400);
  const dit = await abime.json();
  assert.deepEqual([dit.code, dit.octets_recus, dit.octets_annonces], ['TAILLE_DIFFERENTE', 4096, 5000],
    'le poste lit ce qui est arrivé, pour le dire sans proposer de reposer le fichier');
  /* Un relais qui ne transmet pas l'en-tête (La Fusée avant sa version qui le
   * connaît, ou revenue à elle) recopie l'adresse : la taille qu'elle annonce
   * départage aussi un corps coupé à 16 Mio. */
  const tronque = await put('/assets/review/originaux/tronque.mp4?taille=5000', octets(4096), { 'Content-Type': 'video/mp4' });
  assert.equal(tronque.status, 400);
  const ditTronque = await tronque.json();
  assert.deepEqual([ditTronque.code, ditTronque.octets_recus, ditTronque.octets_annonces], ['TAILLE_DIFFERENTE', 4096, 5000]);
  const entier = octets(4096, 3);
  assert.equal((await put('/assets/review/originaux/entier.mp4?taille=4096', entier, { 'Content-Type': 'video/mp4' })).status, 200);
  assert.ok((await readFile(join(root, 'assets', 'review', 'originaux', 'entier.mp4'))).equals(entier),
    'reçu en entier, il s’écrit sous son chemin, sans l’adresse');
  /* L'en-tête, quand il est là, passe devant l'adresse. */
  assert.equal((await put('/assets/review/originaux/entete.mp4?taille=1', entier,
    { 'Content-Type': 'video/mp4', 'X-La-Barre-Taille': '4096' })).status, 200);
  /* La connexion coupée en plein envoi. */
  await brut('/assets/review/originaux/coupe.mov', [octets(2 * Mo)], { couper: true });
  for (let i = 0; i < 40 && (await provisoires()).length; i++) await new Promise(r => setTimeout(r, 25));
  for (const nom of ['vide.mov', 'abime.mov', 'tronque.mp4', 'coupe.mov'])
    await assert.rejects(stat(join(root, 'assets', 'review', 'originaux', nom)), { code: 'ENOENT' }, nom);
  assert.deepEqual(await provisoires(), []);
  /* Et le serveur répond toujours. */
  assert.equal((await fetch(origin + '/assets/review/originaux/L-1-f-anim.gif')).status, 200);
});
