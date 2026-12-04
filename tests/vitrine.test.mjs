import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import path from 'node:path';
import { readFile, writeFile, mkdir, mkdtemp, readdir, cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { construire, serialiser, SORTIE } from '../outils/vitrine-base.mjs';
import { distribuer, verifier, MARQUEURS } from '../outils/distribuer-vitrine.mjs';
import { verifier as verifierVisuels } from '../outils/visuels-demo.mjs';

/* La vitrine publique (LB6) : une page qui raconte le brief-au-BAT, et une
 * démonstration qui fait tourner l'application elle-même sur une base fictive.
 * La démonstration ne lit ni n'écrit aucune base réelle ; l'outil réel reste
 * derrière la session de La Fusée. */

const RACINE = fileURLToPath(new URL('../', import.meta.url));
const lire = rel => readFile(path.join(RACINE, rel), 'utf8');
const copie = x => JSON.parse(JSON.stringify(x));
const scripts = html => [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]);
const feuilles = html => [...html.matchAll(/<link rel="(?:stylesheet|preload)" href="([^"]+)"/g)].map(m => m[1]);

test('la page de démonstration charge l’application de index.html, dans le même ordre, sans le profil historique', async () => {
  const racine = await lire('index.html'), demo = await lire('vitrine/demo/index.html');
  const attendus = scripts(racine).map(s => s === 'app/maison.js' ? 'maison.js' : s === 'app/amorce.js' ? 'amorce.js' : '../../' + s);
  assert.deepEqual(scripts(demo), ['demonstration.js', ...attendus], 'seule la déclaration de démonstration s’ajoute, en premier');
  assert.deepEqual(feuilles(demo), feuilles(racine).map(f => '../../' + f));
  assert.ok(!scripts(demo).some(s => /app\/(maison|amorce)\.js$/.test(s)), 'ni le profil ni l’exemple de l’installation historique');
  assert.match(demo, /<title>[^<]*démonstration, données fictives<\/title>/);
});

/* ————— Le dépôt en démonstration ————— */

function espion(valeurs = {}) {
  const lus = [], ecrits = [];
  const m = new Map(Object.entries(valeurs));
  return { lus, ecrits, stockage: {
    getItem: k => { lus.push(k); return m.has(k) ? m.get(k) : null; },
    setItem: (k, v) => { ecrits.push(k); m.set(k, String(v)); }, removeItem: k => m.delete(k) } };
}

async function depot({ demo = true } = {}) {
  const local = espion({ 'la-barre': JSON.stringify({ schema: 5, projets: [{ id: 'PRJ-REEL', nom: 'Dossier réel', sections: {} }] }) });
  const appels = [];
  const sb = { console, Date, JSON, Promise,
    localStorage: local.stockage, sessionStorage: espion().stockage,
    location: { protocol: 'https:', hash: '', hostname: 'exemple.invalid', pathname: demo ? '/vitrine/demo/index.html' : '/la-barre/' },
    navigator: { platform: 'test' }, setTimeout: f => { appels.push('minuteur'); return 0; }, clearTimeout() {},
    fetch: (url, o) => { appels.push((o && o.method || 'GET') + ' ' + url); return Promise.reject(new Error('réseau interdit au test')); },
    REPRISES: { garder: async () => { appels.push('reprise'); }, lire: async () => null, retirer: async () => {}, lister: async () => [] },
    AVIS: { refus() {}, fait() {}, grave() {} },
  };
  if (demo) sb.LA_BARRE_DEMO = { base: 'base-fictive.json', acteur: 'PE-clemence', vitrine: '../' };
  sb.window = sb;
  vm.createContext(sb);
  for (const f of ['app/maison-base.js', 'vitrine/demo/maison.js', 'app/outils.js', 'app/reconciliation.js', 'app/depot.js']) {
    vm.runInContext(await lire(f), sb, { filename: f });
  }
  return { sb, D: sb.DEPOT, local, appels };
}

test('en démonstration, le dépôt ne lit ni n’écrit le cache de l’outil, ne cherche aucun manifeste et ne lit aucun dépôt servi', async () => {
  const { D, local, appels } = await depot();
  assert.equal(D.estDemonstration(), true);
  assert.equal(D.charger(), false, 'le cache de ce navigateur n’est pas lu');
  assert.deepEqual(local.lus, []);
  let reference = 'pas encore';
  D.referenceDisponible(m => { reference = m; });
  assert.equal(reference, null);
  let relu = null;
  D.relire('entreprise.json', ok => { relu = ok; });
  await new Promise(r => setImmediate(r));
  assert.equal(relu, false);
  assert.match(D.peutEcrire(), /démonstration/);
  const base = JSON.parse(await readFile(SORTIE, 'utf8'));
  D.poserDemonstration(base);
  assert.ok(D.trouve('projets', 'PRJ-zeste'));
  assert.equal(D.trouve('projets', 'PRJ-REEL'), null, 'aucun dossier réel ne s’y mêle');
  D.ajoute('captures', { texte: 'Une note dans la démonstration' });
  D.enregistrer();
  D.ecrireSurDisque(null);
  assert.deepEqual(local.ecrits, [], 'rien n’est écrit dans le cache');
  assert.ok(!appels.some(a => /^(GET|PUT|POST) /.test(a)), 'aucune requête : ' + appels.join(', '));
  assert.ok(!appels.includes('reprise'), 'aucun brouillon de reprise');
  assert.equal(D.stockage().cle, 'demonstration');
  assert.equal(D.provenance().cle, 'demonstration');
});

test('hors de la démonstration, rien ne change : le cache se lit, et la base fictive ne se pose pas', async () => {
  const { D, local } = await depot({ demo: false });
  assert.equal(D.estDemonstration(), false);
  assert.equal(D.charger(), true);
  assert.deepEqual(local.lus.slice(0, 1), ['la-barre']);
  assert.ok(D.trouve('projets', 'PRJ-REEL'));
  assert.throws(() => D.poserDemonstration({ schema: 5 }), /Hors de la démonstration/);
  assert.equal(D.demonstration(), null);
});

test('en démonstration, ni envoi de média ni contexte de La Fusée', async () => {
  const { sb, appels } = await depot();
  sb.O.vider = n => n;
  for (const f of ['app/image.js', 'app/vault.js']) vm.runInContext(await lire(f), sb, { filename: f });
  let refus = null;
  sb.IMAGE.ranger('data:image/png;base64,cHJvYmU=', (chemin, pourquoi) => { refus = [chemin, pourquoi]; });
  assert.equal(refus[0], null);
  assert.match(refus[1], /démonstration n'enregistre aucun fichier/);
  sb.location.pathname = '/la-barre/vitrine/demo/index.html';
  assert.equal(sb.VAULT.initialiser(() => {}), undefined);
  assert.ok(!appels.some(a => /^(GET|PUT|POST) /.test(a)), appels.join(', '));
});

/* ————— La base fictive ————— */

test('la base fictive est exactement celle que rejouent les modules de l’application', async () => {
  const { base } = await construire();
  assert.equal(serialiser(base), await readFile(SORTIE, 'utf8'),
    'vitrine/demo/base-fictive.json est périmée : node outils/vitrine-base.mjs');
});

test('la base fictive ne nomme aucune personne, marque ni campagne de l’installation historique', async () => {
  const texte = await readFile(SORTIE, 'utf8');
  assert.doesNotMatch(texte, MARQUEURS);
  const amorce = await lire('app/amorce.js');
  const reels = [...amorce.matchAll(/\{ id: "P-[a-z]+", nom: "([^"]+)"/g)].map(m => m[1]);
  assert.ok(reels.length >= 3, 'les personnes de l’exemple historique sont relevées');
  for (const nom of reels) assert.ok(!texte.includes(nom), nom);
  const base = JSON.parse(texte);
  assert.ok(base.marques.every(m => /fictive/.test(m.note)), 'la marque se dit fictive');
});

test('chaque décision de la base passe la fabrique, et le parcours va du brief au BAT', async () => {
  const base = JSON.parse(await readFile(SORTIE, 'utf8'));
  const sb = { console, Date, O: { id: p => p + '-x' }, DEPOT: { liste: k => base[k] || [], trouve: (k, id) => (base[k] || []).find(x => x && x.id === id) || null } };
  sb.window = sb; vm.createContext(sb);
  vm.runInContext(await lire('app/decision.js'), sb);
  for (const d of base.decisions) sb.DECISION.verifier(copie(d));
  assert.equal(new Set(base.decisions.map(d => d.id)).size, base.decisions.length);
  const types = base.decisions.map(d => d.type);
  for (const t of ['recevabilite', 'brief', 'socle', 'idee', 'bigidea', 'piste', 'livrable', 'bilan-campagne']) assert.ok(types.includes(t), t);
  const p = base.projets.find(x => x.id === 'PRJ-zeste');
  const master = p.livrables.find(l => l.niveau === 'maitre');
  assert.deepEqual(master.versions.map(v => v.verdict), ['retour', 'approuve'], 'le master est validé en deux tours');
  const bats = p.livrables.flatMap(l => (l.fichiers || []).filter(f => f.type === 'bat'));
  assert.deepEqual(bats.map(f => !!f.signataire), [true, false], 'un BAT signé, un BAT posé sans signataire');
  const cs = base.campagnes.find(c => c.id === 'CMP-orvelle-source');
  assert.equal(cs.bilanVersions.length, 1);
  assert.match(cs.bilanVersions[0].empreinte, /^[a-f0-9]{64}$/);
});

test('la démonstration porte un seul signal « hors écart déclaré » : la langue du Ghana, que la revue doit trancher', async () => {
  const { ctx } = await construire();
  const p = ctx.DEPOT.trouve('projets', 'PRJ-zeste');
  const evals = copie(p.livrables.filter(l => l.niveau === 'adaptation').map(l => ctx.ECARTS_MARCHE.evaluer(p, l)));
  const parMarche = Object.fromEntries(evals.map(x => [x.marche, [x.etat, x.hors, x.declaration && x.declaration.types]]));
  assert.deepEqual(parMarche, {
    'M-ci': ['dans-l-ecart', [], []],
    'M-sn': ['dans-l-ecart', [], ['reglementaire']],
    'M-gh': ['hors-ecart', ['langue'], ['produit']],
  });
  ctx.CLOTURE.est = q => !!(q && q.cloture && q.cloture.le);
  const file = copie(ctx.ECARTS_MARCHE.aTrancher());
  assert.deepEqual(file.map(x => [x.marche, x.etat, x.hors]), [['GH', 'a-trancher', ['langue']]]);
});

/* ————— Ce que voit le visiteur ————— */

test('chaque surface publique dit « Démonstration — données fictives »', async () => {
  const vitrine = await lire('vitrine/index.html');
  assert.ok((vitrine.match(/Démonstration — données fictives/g) || []).length >= 2, 'le ruban et le pied de la vitrine');
  assert.match(await lire('vitrine/demo/index.html'), /données fictives/);
  assert.doesNotMatch(vitrine, MARQUEURS);
  assert.doesNotMatch(vitrine, /gain de temps de|\d+ ?% (de temps|plus rapide)/, 'aucune mesure revendiquée');
});

/* Dans la démonstration, la mention vit à un seul endroit : le bandeau
 * repliable de la coque, sur chaque écran. Les visuels ne la portent pas, ce
 * sont des créations qu'on juge ; leur manifeste les déclare fictifs. */
test('la coque porte le bandeau de démonstration sur chaque écran, et seulement en démonstration', async () => {
  const application = await lire('app/application.js');
  assert.match(application, /"Démonstration — données fictives\."/);
  assert.match(application, /"Démonstration — données fictives"/);
  const appels = [...application.matchAll(/if \(DEPOT\.estDemonstration\(\)\) corps\.appendChild\(bandeauDemonstration\(\)\)/g)];
  assert.ok(appels.length >= 2, 'le bandeau se pose au rendu de chaque écran et pendant le chargement');
  assert.match(application, /function bandeauDemonstration\(\) \{[\s\S]*?el\("details\.demo-bandeau/, 'un bandeau repliable');
});

test('chaque visuel de la démonstration est déclaré fictif à son manifeste, sans mention gravée dans l’image', async () => {
  const { fautes, manifeste } = await verifierVisuels();
  assert.deepEqual(fautes, []);
  assert.match(manifeste.mention, /^Démonstration — données fictives$/);
  const visuels = (await readdir(path.join(RACINE, 'vitrine/demo/visuels'))).filter(n => n !== 'LISEZMOI.json');
  assert.ok(visuels.length >= 5, 'au moins cinq visuels');
  assert.ok(visuels.every(v => manifeste.visuels[v] && manifeste.visuels[v].fictif === true));
  assert.deepEqual(visuels.filter(v => v.endsWith('.svg')), ['logo-orvelle.svg'], 'plus aucun gabarit dessiné, sauf le logo');
  for (const v of visuels.filter(n => n.endsWith('.svg'))) {
    assert.doesNotMatch(await lire('vitrine/demo/visuels/' + v), /DÉMONSTRATION — DONNÉES FICTIVES/, v);
  }
  /* Ce que la base désigne existe, et rien d'autre n'est désigné. */
  const base = await readFile(SORTIE, 'utf8');
  const designes = [...new Set([...base.matchAll(/"visuels\/([^"]+)"/g)].map(m => m[1]))];
  for (const v of designes) assert.ok(visuels.includes(v), 'la base désigne un visuel absent : ' + v);
  const vitrine = await lire('vitrine/index.html');
  for (const m of vitrine.matchAll(/src="demo\/visuels\/([^"]+)"/g)) assert.ok(visuels.includes(m[1]), m[1]);
  /* Les déclinaisons diffèrent vraiment : formats, langues, et la V1 au
   * défaut voulu que la V2 corrige. */
  const formats = new Set(Object.values(manifeste.visuels).map(v => v.format).filter(Boolean));
  for (const f of ['3:2', '4:3', '1:1', '9:16']) assert.ok(formats.has(f), f);
  assert.equal(manifeste.visuels['kv-gh.jpg'].langue, 'en');
  assert.equal(manifeste.visuels['kv-ci.jpg'].langue, 'fr');
  /* Orvelle se décline aux trois formats de la demande : 4×3 et 1:1 en
   * français pour la Côte d'Ivoire et le Sénégal, 1:1 et 9:16 en anglais
   * pour le Ghana. */
  const orvelle = (format, langue) => Object.values(manifeste.visuels)
    .filter(v => v.source === 'orvelle.jpg' && v.format === format && v.langue === langue).map(v => v.marche);
  assert.deepEqual(orvelle('4:3', 'fr'), ['CI', 'SN']);
  assert.deepEqual(orvelle('1:1', 'fr'), ['CI']);
  assert.deepEqual(orvelle('1:1', 'en'), ['GH']);
  assert.deepEqual(orvelle('9:16', 'en'), ['GH']);
  const zeste = JSON.parse(base).projets.find(p => p.id === 'PRJ-zeste');
  assert.deepEqual(zeste.livrables.filter(l => l.support === 'S-story').map(l => [l.marche, l.vignette]), [['M-gh', 'visuels/story-gh.jpg']]);
  const master = zeste.livrables.find(l => l.niveau === 'maitre');
  assert.equal(master.vignette, 'visuels/kv-master.jpg');
  assert.equal(master.versions[0].visuel.vignette, 'visuels/kv-master-v1.jpg', 'la V1 garde son visuel, celui que le retour vise');
  assert.deepEqual(master.versions.map(v => [v.n, v.verdict, v.visuel.vignette]),
    [[1, 'retour', 'visuels/kv-master-v1.jpg'], [2, 'approuve', 'visuels/kv-master.jpg']], 'la V2 déposée garde le sien : les deux se comparent');
  /* La seconde photographie sert une demande simple : sa story attend sa décision. */
  const noro = JSON.parse(base).projets.find(p => p.id === 'PRJ-noro');
  assert.equal(noro.nature, 'demande');
  assert.deepEqual(noro.livrables.map(l => [l.vignette, l.versions.map(v => v.verdict)]), [['visuels/noro-story.jpg', [null]]]);
  assert.equal(manifeste.visuels['noro-story.jpg'].format, '9:16');
});

test('les liens de la vitrine ouvrent des écrans et des dossiers qui existent dans la démonstration', async () => {
  const vitrine = await lire('vitrine/index.html');
  const base = JSON.parse(await readFile(SORTIE, 'utf8'));
  const liens = [...vitrine.matchAll(/href="demo\/index\.html(#[^"]*)?"/g)].map(m => m[1] || '');
  assert.ok(liens.length >= 10);
  const sb = { console }; sb.window = sb; vm.createContext(sb);
  vm.runInContext(await lire('app/maison-base.js'), sb); vm.runInContext(await lire('vitrine/demo/maison.js'), sb);
  const sections = sb.MAISON.natures.find(n => n.cle === 'campagne').sections;
  for (const lien of liens.filter(Boolean)) {
    const [vue, arg, sous] = lien.replace(/^#\//, '').split('/');
    assert.ok(['bureau', 'valider', 'planning', 'reporting', 'projets', 'galerie', 'referentiel'].includes(vue), lien);
    if (vue === 'projets' && arg) {
      assert.ok(base.projets.some(p => p.id === arg) || base.campagnes.some(c => c.id === arg), lien);
      if (sous) assert.ok(sections.includes(sous), lien);
    }
    if (vue === 'reporting') assert.match(await lire('app/vue-constater.js'), new RegExp('cle: "' + arg + '"'), lien);
  }
});

test('aucun exemple de saisie de l’application ne nomme une marque de l’installation historique', async () => {
  const fautes = [];
  for (const f of (await readdir(path.join(RACINE, 'app'))).filter(n => n.endsWith('.js') && !['maison.js', 'amorce.js'].includes(n))) {
    for (const m of (await lire('app/' + f)).matchAll(/placeholder: "([^"]*)"/g)) if (MARQUEURS.test(m[1])) fautes.push(f + ' : ' + m[1]);
  }
  assert.deepEqual(fautes, []);
});

/* ————— La distribution statique ————— */

async function depotGit(fichiers) {
  const source = await mkdtemp(path.join(tmpdir(), 'barre-vitrine-test-'));
  for (const [name, value] of Object.entries(fichiers)) {
    await mkdir(path.dirname(path.join(source, name)), { recursive: true });
    await writeFile(path.join(source, name), value);
  }
  return source;
}
function commit(source) {
  const git = args => execFileSync('git', ['-C', source, ...args], { stdio: 'pipe' }).toString().trim();
  git(['init', '-q']); git(['add', '.']);
  git(['-c', 'user.name=Receipt', '-c', 'user.email=receipt@shinkiro-fixture.invalid', 'commit', '-qm', 'Vitrine']);
  return git(['rev-parse', 'HEAD']);
}

test('la distribution de la vitrine ne porte ni serveur, ni base, ni profil historique', async () => {
  const sonde = 'PRIVATE-COMPANY-DATA-PROBE';
  const source = await depotGit({
    'vitrine/index.html': '<link rel="stylesheet" href="vitrine.css" /><a href="demo/index.html#/bureau">démo</a>',
    'vitrine/vitrine.css': 'body{}', 'vitrine/demo/index.html': '<script src="../../app/commun.js"></script>',
    'vitrine/demo/base-fictive.json': '{"schema":5}', 'app/commun.js': '// cœur commun', 'styles/base.css': 'body{}',
    'LICENSE': 'Licence', 'app/maison.js': sonde, 'app/amorce.js': sonde, 'servir.mjs': sonde, 'index.html': sonde,
    'depots/client.json': sonde, 'assets/review/x.png': sonde, 'sources/brief.md': sonde, 'documents/x.md': sonde,
    'extraits/x.md': sonde, 'kit-ordi-dedie/x.txt': sonde, 'outils/x.mjs': sonde, 'profils/entreprise/maison.js': sonde,
    'vitrine/demo/sources/photo.jpg': sonde,
  });
  const destination = path.join(source, 'distribution');
  const manifest = await distribuer({ source, commit: commit(source), destination });
  for (const name of Object.keys(manifest.files)) {
    assert.ok(!(await readFile(path.join(destination, name), 'utf8')).includes(sonde), name);
  }
  assert.deepEqual(Object.keys(manifest.files).sort(), ['LICENSE', 'app/commun.js', 'index.html', 'styles/base.css',
    'vitrine/demo/base-fictive.json', 'vitrine/demo/index.html', 'vitrine/index.html', 'vitrine/vitrine.css']);
  assert.match(await readFile(path.join(destination, 'index.html'), 'utf8'), /url=vitrine\/index\.html/);
  await assert.rejects(distribuer({ source, commit: manifest.commit, destination }), /EEXIST/);
  await writeFile(path.join(destination, 'depots-oublie.json'), sonde);
  await assert.rejects(verifier(destination), /Fichier non distribué/);
});

test('la distribution refuse une vitrine qui appelle un fichier absent ou nomme l’installation historique', async () => {
  const absent = await depotGit({ 'vitrine/index.html': '<script src="demo/manquant.js"></script>',
    'vitrine/demo/index.html': '', 'vitrine/demo/base-fictive.json': '{}', 'LICENSE': 'x' });
  await assert.rejects(distribuer({ source: absent, commit: commit(absent), destination: path.join(absent, 'd') }), /absent de la distribution/);
  const nomme = await depotGit({ 'vitrine/index.html': 'Dossier MT-0020', 'vitrine/demo/index.html': '',
    'vitrine/demo/base-fictive.json': '{}', 'LICENSE': 'x' });
  await assert.rejects(distribuer({ source: nomme, commit: commit(nomme), destination: path.join(nomme, 'd') }), /installation historique/);
});

test('la vitrine du dépôt se distribue telle quelle : chaque fichier appelé est présent', async () => {
  const source = await mkdtemp(path.join(tmpdir(), 'barre-vitrine-reelle-'));
  for (const rel of ['vitrine', 'app', 'styles', 'LICENSE']) await cp(path.join(RACINE, rel), path.join(source, rel), { recursive: true });
  const destination = path.join(source, 'distribution');
  const manifest = await distribuer({ source, commit: commit(source), destination });
  assert.ok(!Object.hasOwn(manifest.files, 'app/maison.js') && !Object.hasOwn(manifest.files, 'app/amorce.js'));
  assert.ok(Object.hasOwn(manifest.files, 'vitrine/demo/maison.js'));
  assert.ok(!Object.keys(manifest.files).some(n => n.startsWith('vitrine/demo/sources/')), 'les photographies sources ne partent pas');
  for (const v of Object.keys(JSON.parse(await readFile(path.join(RACINE, 'vitrine/demo/visuels/LISEZMOI.json'), 'utf8')).visuels))
    assert.ok(Object.hasOwn(manifest.files, 'vitrine/demo/visuels/' + v), 'visuel distribué : ' + v);
  assert.ok(Object.keys(manifest.files).every(n => n === 'index.html' || /^(vitrine|app|styles)\/|^LICENSE$/.test(n)));
});

/* ————— Sous la charte UPgraders ————— */

/* Reprend, pour le CSS de la vitrine, les clauses couleur et police de la règle
 * d'adhérence de la charte (ADVE-project, docs/design-system/upgraders/_adherence.oxlintrc.json).
 * charte-upgraders.css est la copie des jetons : elle seule porte des valeurs. */
const POLICE = /^(?:var\(--font-(?:display|sans|mono)\)|inherit)$/;
function ecartsCharte(css) {
  const ecarts = [];
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|:\s*(?:white|black)\b/gi)) ecarts.push('couleur ' + m[0]);
  for (const m of css.matchAll(/font-family\s*:\s*([^;}]+)/gi)) if (!POLICE.test(m[1].trim())) ecarts.push('police ' + m[1].trim());
  for (const m of css.matchAll(/(?<![-\w])font\s*:\s*([^;}]+)/gi)) if (!POLICE.test(m[1].trim().split(/\s+/).pop())) ecarts.push('police ' + m[1].trim());
  return ecarts;
}

test('la vitrine lit les jetons de la charte UPgraders : aucune couleur en dur ni police hors charte', async () => {
  const vitrine = await lire('vitrine/index.html');
  const enLigne = [...vitrine.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>|\sstyle="([^"]*)"/gi)].map(m => m[1] || m[2]).join('\n');
  for (const [nom, css] of [['vitrine.css', await lire('vitrine/vitrine.css')], ['cadre-upgraders.css', await lire('vitrine/cadre-upgraders.css')], ['index.html', enLigne]]) {
    assert.deepEqual(ecartsCharte(css), [], nom);
  }
  assert.deepEqual(feuilles(vitrine).filter(f => !/^https:/.test(f)), ['charte-upgraders.css', 'cadre-upgraders.css', 'vitrine.css']);
  const charte = await lire('vitrine/charte-upgraders.css');
  for (const jeton of [/--up-red:\s*#e56458;/, /--accent:\s*var\(--up-red\);/, /--up-ink-2:\s*#151515;/, /--surface-card:\s*var\(--up-ink-2\);/,
    /--text-primary:\s*var\(--up-bone\);/, /--font-display:\s*"Clash Display"/, /--font-sans:\s*"Satoshi"/]) assert.match(charte, jeton);
});

test('le bandeau et le pied UPgraders ramènent à powerupgraders.com et aux autres outils', async () => {
  const vitrine = await lire('vitrine/index.html');
  for (const cadre of [/<nav class="upg-barre"[\s\S]*?<\/nav>/, /<div class="upg-pied">[\s\S]*?<\/nav>/]) {
    const bloc = vitrine.match(cadre);
    assert.ok(bloc, 'cadre absent : ' + cadre);
    for (const url of ['https://powerupgraders.com/', 'https://xtincell.github.io/indice-maturite/', 'https://galahad.powerupgraders.com/']) {
      assert.ok(bloc[0].includes(`href="${url}"`), url);
    }
    assert.match(bloc[0], /href="https:\/\/la-barre-vitrine\.powerupgraders\.com\/" aria-current="page"/);
  }
});
