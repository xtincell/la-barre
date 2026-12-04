// La page que le client ouvre depuis son lien de revue (app/revue-client.js),
// dans un vrai navigateur, servie par un faux La Fusée local : la coquille,
// la liste exacte des fichiers, donnees.json, les médias et POST reponse.
// Aucune donnée réelle, aucun appel sortant.
//
//   BROWSER_CHANNEL=chrome node tests/revue-client-page.mjs
//   REVUE_CAPTURES=<dossier> … photographie la page à 320, 390 et 1440 px.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { relever, VALEURS_TECHNIQUES } from '../outils/termes-interdits.mjs';

const RACINE = fileURLToPath(new URL('../', import.meta.url));
const JETON = '9f'.repeat(12);
const BASE = '/la-barre/revue/' + JETON + '/';
/* Ce que La Fusée sert de La Barre pour cette page, et rien d'autre. */
const FICHIERS = { 'app/epingle.js': 'text/javascript', 'app/revue-client.js': 'text/javascript', 'styles/revue-client.css': 'text/css',
  'styles/polices/asap-normal-latin.woff2': 'font/woff2', 'styles/polices/asap-normal-latin-ext.woff2': 'font/woff2' };
const COQUILLE = `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Pièce à valider</title>
<link rel="stylesheet" href="styles/revue-client.css"></head>
<body><main id="revue-client"></main><script src="app/epingle.js"></script><script src="app/revue-client.js"></script></body></html>`;
const visuel = (texte, l = 1200, h = 800) => `<svg xmlns="http://www.w3.org/2000/svg" width="${l}" height="${h}" viewBox="0 0 ${l} ${h}">
<rect width="${l}" height="${h}" fill="#d9cdb8"/><text x="60" y="140" font-size="72" font-family="sans-serif">${texte}</text></svg>`;

const IMAGE = { schema: 1, titre: 'Affiche 4x3 — Lancement', projet: 'Projet de recette', agence: 'Agence de recette', version: 2,
  expire_le: '2026-12-31T08:00:00.000Z', media: { type: 'image', src: 'assets/review/livrables/affiche.svg' },
  points: [{ x: 10, y: 10, texte: 'Le fond plus clair', quand: '2026-11-20T08:00:00.000Z' }] };
const PAGES = { ...IMAGE, titre: 'Dépliant', points: [], media: { type: 'pages', pages: ['assets/review/livrables/p1.svg', 'assets/review/livrables/p2.svg'] } };

const etat = { donnees: IMAGE, recus: [], repondre: () => ({ statut: 200, corps: { ok: true, recu_le: '2026-12-01T13:32:00.000Z', versionDepassee: false } }) };
const serveur = createServer(async (req, res) => {
  const chemin = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!chemin.startsWith(BASE)) { res.writeHead(404).end(); return; }
  const rel = chemin.slice(BASE.length);
  if (rel === 'piece' && req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(COQUILLE); return; }
  if (rel === 'donnees.json') {
    if (!etat.donnees) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(etat.donnees)); return;
  }
  if (rel.startsWith('media/assets/review/')) {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml' }).end(visuel(rel.split('/').pop().replace('.svg', '').toUpperCase())); return;
  }
  if (rel === 'reponse' && req.method === 'POST') {
    let texte = ''; for await (const b of req) texte += b;
    etat.recus.push({ type: req.headers['content-type'], corps: JSON.parse(texte) });
    const r = etat.repondre();
    res.writeHead(r.statut, { 'Content-Type': 'application/json' }).end(JSON.stringify(r.corps)); return;
  }
  if (FICHIERS[rel] && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': FICHIERS[rel] }).end(await readFile(join(RACINE, rel))); return;
  }
  res.writeHead(404).end();
});
await new Promise(r => serveur.listen(0, '127.0.0.1', r));
const ADRESSE = 'http://127.0.0.1:' + serveur.address().port + BASE + 'piece';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let browser;
const faits = [];
try {
  browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {}) });
  const telephone = async (largeur = 390, hauteur = 844) => {
    const c = await browser.newContext({ viewport: { width: largeur, height: hauteur }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
      reducedMotion: 'reduce', locale: 'fr-FR', timezoneId: 'Africa/Douala' });
    const page = await c.newPage();
    const erreurs = [], introuvables = [];
    page.on('pageerror', e => erreurs.push(e.message));
    page.on('response', r => { if (r.status() === 404 && !r.url().endsWith('donnees.json')) introuvables.push(r.url()); });
    page.setDefaultTimeout(10000);
    return { c, page, erreurs, introuvables };
  };
  const ouvrir = async (t) => { await t.page.goto(ADRESSE); await t.page.locator('.rc-titre, .rc-fin h1').first().waitFor(); };
  const debordement = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  /* 1. Au doigt, à 390×844 : toucher, épingler, écrire, envoyer. */
  {
    const t = await telephone();
    const { page } = t;
    await ouvrir(t);
    assert.equal(await page.locator('.rc-titre').textContent(), 'Affiche 4x3 — Lancement');
    assert.match(await page.locator('.rc-meta').textContent(), /^Version 2 · lien valable jusqu'au 31 décembre 2026$/);
    assert.equal(await page.getByText('Ce que vous avez déjà envoyé (1)').count(), 1, 'les remarques déjà envoyées se relisent');
    assert.equal(await page.locator('.rc-point').count(), 0, 'elles ne se mêlent pas aux nouvelles');
    const image = page.locator('.rc-toile img');
    await image.waitFor();
    await page.waitForFunction(() => document.querySelector('.rc-toile img').naturalWidth > 0);
    const boite = await image.boundingBox();
    assert.ok(boite.width <= 390 - 32 + 0.5, 'l’image tient dans la page, gouttières comprises : ' + boite.width);
    await image.tap({ position: { x: boite.width * 0.3, y: boite.height * 0.4 } });
    await page.locator('.rc-point').first().waitFor();
    const pose = await page.locator('.rc-point').first().evaluate(b => [b.textContent, parseFloat(b.style.left), parseFloat(b.style.top)]);
    assert.equal(pose[0], '1');
    assert.ok(Math.abs(pose[1] - 30) <= 0.6 && Math.abs(pose[2] - 40) <= 0.6, 'le point est là où le doigt a touché : ' + pose);
    assert.ok(await page.locator('#rc-point-1').evaluate(n => n === document.activeElement), 'le champ de la remarque prend le focus');
    // Le repère fait 26 px, mais se touche à 20 px de son centre, dans les quatre directions.
    const cible = await page.evaluate(() => {
      const r = document.querySelector('.rc-point').getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      return [Math.round(r.width), ...[[20, 0], [0, -20], [-20, 0], [0, 20]].map(([dx, dy]) => {
        const e = document.elementFromPoint(cx + dx, cy + dy); return !!e && !!e.closest('.rc-point');
      })];
    });
    assert.deepEqual(cible, [26, true, true, true, true], 'cible tactile d’un repère');
    // Une remarque vide ne part pas ; le manque se dit.
    await page.getByRole('button', { name: 'Je demande une modification' }).click();
    await page.getByText('Écrivez votre nom : l\'agence saura qui répond.').waitFor();
    await page.getByLabel('Votre nom').fill('Awa Ndiaye');
    await page.getByRole('button', { name: 'Je demande une modification' }).click();
    await page.getByText('Écrivez ce qui ne va pas à la remarque 1, ou retirez-la.').waitFor();
    assert.equal(etat.recus.length, 0, 'rien n’est parti');
    await page.locator('#rc-point-1').fill('Agrandir le logo');
    await page.getByLabel('Un mot pour l\'agence (facultatif)').fill('Le reste nous plaît.');
    assert.ok(await debordement(page) <= 0, 'aucun défilement horizontal à 390 px');
    const texteVisible = await page.locator('body').innerText();
    assert.deepEqual(relever(texteVisible), [], 'aucun terme interdit');
    assert.deepEqual(relever(texteVisible, VALEURS_TECHNIQUES), [], 'aucune valeur technique');
    if (process.env.REVUE_CAPTURES) { await mkdir(process.env.REVUE_CAPTURES, { recursive: true });
      await page.screenshot({ path: join(process.env.REVUE_CAPTURES, 'revue-client-390.png'), fullPage: true }); }
    await page.getByRole('button', { name: 'Je demande une modification' }).click();
    await page.getByRole('heading', { name: 'Merci, Awa Ndiaye.' }).waitFor();
    assert.match(await page.locator('.rc-fin').innerText(), /Votre demande de modification est arrivée chez l'agence le 1 décembre 2026 à 14 h 32\./);
    assert.equal(etat.recus.length, 1);
    const { type, corps } = etat.recus[0];
    assert.match(type, /^application\/json/);
    assert.deepEqual(Object.keys(corps), ['reponseId', 'decision', 'nom', 'texte', 'version', 'points']);
    assert.match(corps.reponseId, UUID);
    assert.deepEqual({ ...corps, reponseId: null, points: null }, { reponseId: null, decision: 'modifs', nom: 'Awa Ndiaye',
      texte: 'Le reste nous plaît.', version: 2, points: null });
    assert.equal(corps.points.length, 1);
    const [pt] = corps.points;
    assert.deepEqual(Object.keys(pt), ['x', 'y', 'page', 'instant', 'texte']);
    assert.deepEqual([pt.page, pt.instant, pt.texte], [1, null, 'Agrandir le logo']);
    assert.ok(Math.abs(pt.x - 30) <= 0.6 && Math.abs(pt.y - 40) <= 0.6, JSON.stringify(pt));
    assert.equal(pt.x, Math.round(pt.x * 10) / 10, 'au dixième');
    assert.deepEqual([t.erreurs, t.introuvables], [[], []]);
    await t.c.close();
    faits.push('épinglé et envoyé au doigt à 390×844');
  }

  /* 2. Une coupure pendant l'envoi : rien n'est perdu, le même envoi repart. */
  {
    etat.recus = [];
    etat.repondre = () => ({ statut: 200, corps: { ok: true, recu_le: '2026-12-01T13:40:00.000Z', versionDepassee: true } });
    const t = await telephone();
    const { page } = t;
    await ouvrir(t);
    // Le premier envoi n'arrive jamais : la connexion tombe en route.
    const perdus = [];
    await page.route('**/reponse', route => {
      if (!perdus.length) { perdus.push(route.request().postDataJSON()); return route.abort('connectionreset'); }
      return route.continue();
    });
    await page.getByLabel('Votre nom').fill('Awa Ndiaye');
    await page.getByRole('button', { name: 'Je valide' }).click();
    await page.getByText(/Votre réponse n'est pas partie : la connexion a manqué\./).waitFor();
    assert.equal(await page.getByLabel('Votre nom').inputValue(), 'Awa Ndiaye', 'rien de ce qui est écrit n’est perdu');
    await page.getByRole('button', { name: 'Je valide' }).click();
    await page.getByRole('heading', { name: 'Merci, Awa Ndiaye.' }).waitFor();
    assert.match(await page.locator('.rc-fin').innerText(), /Votre validation est arrivée[\s\S]*Une version plus récente est en préparation/);
    assert.deepEqual([perdus.length, etat.recus.length], [1, 1]);
    assert.equal(etat.recus[0].corps.reponseId, perdus[0].reponseId, 'le même envoi garde son identifiant');
    assert.deepEqual([etat.recus[0].corps.decision, etat.recus[0].corps.points], ['valide', []]);
    await t.c.close();
    faits.push('réessayé après une coupure, même reponseId');
  }

  /* 3. Un lien révoqué ou expiré entre l'ouverture et l'envoi. */
  {
    etat.repondre = () => ({ statut: 410, corps: { ok: false, code: 'LIEN_REVOQUE' } });
    const t = await telephone();
    await ouvrir(t);
    await t.page.getByLabel('Votre nom').fill('Awa Ndiaye');
    await t.page.getByRole('button', { name: 'Je valide' }).click();
    await t.page.getByRole('heading', { name: 'Ce lien n\'est plus valable' }).waitFor();
    await t.c.close();
    etat.donnees = null;
    const u = await telephone();
    await ouvrir(u);
    assert.equal(await u.page.locator('.rc-fin h1').textContent(), 'Cette pièce ne s\'ouvre pas');
    await u.c.close();
    etat.donnees = IMAGE;
    faits.push('lien retiré : dit en clair');
  }

  /* 4. Une pièce en pages : chaque point porte sa page. */
  {
    etat.donnees = PAGES; etat.recus = [];
    etat.repondre = () => ({ statut: 200, corps: { ok: true, recu_le: '2026-12-01T13:45:00.000Z', versionDepassee: false } });
    const t = await telephone();
    const { page } = t;
    await ouvrir(t);
    await page.getByRole('button', { name: 'Page 2' }).click();
    assert.equal(await page.getByRole('button', { name: 'Page 2' }).getAttribute('aria-pressed'), 'true');
    const image = page.locator('.rc-toile img');
    await page.waitForFunction(() => /p2/.test(document.querySelector('.rc-toile img').src) && document.querySelector('.rc-toile img').naturalWidth > 0);
    const b = await image.boundingBox();
    await image.tap({ position: { x: b.width * 0.5, y: b.height * 0.5 } });
    await page.locator('#rc-point-1').fill('La mention légale manque');
    await page.getByRole('button', { name: 'Page 1' }).click();
    assert.equal(await page.locator('.rc-point').count(), 0, 'un point de la page 2 ne se dessine pas sur la page 1');
    await page.getByLabel('Votre nom').fill('Awa Ndiaye');
    await page.getByRole('button', { name: 'Je demande une modification' }).click();
    await page.getByRole('heading', { name: 'Merci, Awa Ndiaye.' }).waitFor();
    assert.equal(etat.recus[0].corps.points[0].page, 2);
    await t.c.close();
    etat.donnees = IMAGE;
    faits.push('pièce en pages');
  }

  /* 5. Aux autres largeurs : 320 au téléphone, 1440 au bureau. */
  for (const largeur of [320, 1440]) {
    const t = largeur < 768 ? await telephone(largeur, 700)
      : await (async () => { const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
        return { c, page: await c.newPage(), erreurs: [], introuvables: [] }; })();
    await ouvrir(t);
    await t.page.waitForFunction(() => document.querySelector('.rc-toile img').naturalWidth > 0);
    assert.ok(await debordement(t.page) <= 0, 'aucun défilement horizontal à ' + largeur + ' px');
    const [g, d] = await Promise.all([t.page.locator('.rc-gauche').boundingBox(), t.page.locator('.rc-droite').boundingBox()]);
    if (largeur === 1440) assert.ok(d.x >= g.x + g.width, 'au bureau, la réponse est à côté de la pièce');
    else assert.ok(d.y >= g.y + g.height - 1, 'au téléphone, la réponse est sous la pièce');
    const petites = await t.page.evaluate(() => [...document.querySelectorAll('button, input, textarea, summary')]
      .filter(n => n.getBoundingClientRect().height < 44 && !n.classList.contains('rc-point')).map(n => n.textContent || n.id));
    assert.deepEqual(petites, [], 'toute cible se touche au doigt');
    if (process.env.REVUE_CAPTURES) await t.page.screenshot({ path: join(process.env.REVUE_CAPTURES, 'revue-client-' + largeur + '.png'), fullPage: true });
    await t.c.close();
  }
  faits.push('320 et 1440 sans débordement');
  console.log('PASS — page de revue du client : ' + faits.join(', ') + '.');
} finally {
  if (browser) await browser.close();
  serveur.close();
}
