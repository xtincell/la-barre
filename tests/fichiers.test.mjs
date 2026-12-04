// Les fichiers réels, côté poste (image.js) : la vignette et le rendu haute
// définition, les originaux tels quels (film, GIF, PDF), le plafond, l'envoi
// binaire avec sa progression, plusieurs fichiers d'un coup, et le PowerPoint
// qui prend la haute définition. Vrais modules, dans le bac à sable des
// décisions ; faux sélecteur, faux canevas, faux serveur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { bac, semer, projet, livrable, PERSONNES, bouton, cliquer } from './decisions-scenarios.mjs';

const app = fileURLToPath(new URL('../app/', import.meta.url));
const copie = x => JSON.parse(JSON.stringify(x));
const attendre = () => new Promise(r => setTimeout(r, 5));
const Mo = 1048576;
/* Les avis tiennent leurs guillemets et leurs deux-points (O.typo) : on les lit ici sans les espaces insécables. */
const plat = t => String(t).replace(/\u00a0/g, ' ');

async function installation(livrables = [livrable('L', { nom: 'Affiche lancement', version: 1, versions: [] })]) {
  const s = await bac(app, 43);
  s.ctx.URL = URL;
  for (const nom of ['apparier', 'production', 'image', 'versions-livrable']) await s.charger(nom);
  semer(s.ctx, { personnes: PERSONNES, projets: [projet('P', { livrables })] });
  const p = s.ctx.DEPOT.trouve('projets', 'P');
  return { s, p, l: p.livrables[0], IMAGE: s.ctx.IMAGE };
}

/* Un navigateur juste assez réel : un sélecteur qu'on remplit, une image de
 * `largeur` px, un canevas qui rend « REDUIT-<largeur> » en binaire (ou
 * `octets(largeur)` octets), un faux serveur dont `reponse(chemin)` peut
 * changer la réponse, ou la faire attendre (une promesse). */
function navigateur(s, o = {}) {
  const envois = [], faits = [], entrees = [];
  const creer = s.ctx.document.createElement;
  if (o.blob !== false) s.ctx.Blob = Blob;
  s.ctx.document.createElement = t => {
    if (t === 'canvas') return { width: 0, height: 0, getContext: () => ({ drawImage() {} }),
      ...(o.blob !== false ? { toBlob(rendre, type) {
        rendre(new Blob([o.octets ? new Uint8Array(o.octets(this.width)) : 'REDUIT-' + this.width], { type }));
      } } : {}),
      toDataURL: () => 'data:image/jpeg;base64,UkVEVUlU' };
    const n = creer(t);
    if (t === 'input') { n.click = () => {}; entrees.push(n); }
    return n;
  };
  s.ctx.FileReader = class { readAsDataURL(f) { this.result = 'data:' + (f.type || 'application/octet-stream') + ';base64,AAAA'; this.onload(); } };
  s.ctx.Image = class { set src(v) { this.width = o.largeur || 4000; this.height = 3000; this.onload(); } };
  /* L'adresse d'un envoi binaire porte sa taille (« ?taille=N ») : le
   * chemin du fichier est ce qui la précède. */
  s.ctx.fetch = (adresse, x) => {
    const chemin = String(adresse).split('?')[0];
    envois.push({ chemin, adresse, corps: x.body, entetes: x.headers || {} });
    const r = o.reponse ? o.reponse(chemin) : null;
    return Promise.resolve(r || { ok: true, json: () => Promise.resolve({ ok: true }) });
  };
  /* Ce qui est dit, et sur quel ton : « fait » (vert) ou neutre. */
  const tons = [];
  s.ctx.AVIS.fait = m => { faits.push(m); tons.push('fait'); };
  s.ctx.AVIS.poser = (m, ton) => { faits.push(m); tons.push(ton || 'neutre'); };
  const choisir = (...fs) => { const e = entrees.pop(); e.files = fs; for (const h of e.ecouteurs.change) h.call(e, {}); return e; };
  return { envois, faits, tons, entrees, choisir };
}
const extensionDe = chemin => String(chemin).split('.').pop();
const lire = corps => typeof corps === 'string' ? corps : corps.text();

test('le rendu HD passe devant la vignette, seulement s’il est le sien', async () => {
  const { s, IMAGE } = await installation();
  assert.equal(IMAGE.source({ vignette: 'assets/review/livrables/a.jpg', hd: 'assets/review/livrables/a-hd.jpg' }), 'assets/review/livrables/a-hd.jpg');
  assert.equal(IMAGE.source({ vignette: 'assets/review/livrables/b.jpg', hd: 'assets/review/livrables/a-hd.jpg' }), 'assets/review/livrables/b.jpg',
    'une vignette changée sans son rendu HD se montre elle-même');
  assert.equal(IMAGE.source({ vignette: 'assets/review/livrables/a.jpg' }), 'assets/review/livrables/a.jpg', 'une ancienne vignette se lit comme avant');
  assert.equal(IMAGE.source({ vignette: 'data:image/jpeg;base64,AAAA', hd: 'data:image/jpeg;base64,AAAA-hd' }), 'data:image/jpeg;base64,AAAA',
    'une vignette restée en base64 se lit comme avant');
  assert.equal(IMAGE.source({ vignette: 'assets/review/livrables/a.jpg', hd: 'assets/review/livrables/a-hd.jpg', review: 'assets/review/originaux/a.mov' }),
    'assets/review/originaux/a.mov', 'un film passe devant son affiche');
  /* La liste garde la vignette légère ; la revue montre le film tel quel. */
  const liste = IMAGE.vignette({ vignette: 'assets/review/livrables/a.jpg', hd: 'assets/review/livrables/a-hd.jpg' }, 'ligne', null);
  assert.equal(liste.childNodes[0].getAttribute('src'), 'assets/review/livrables/a.jpg');
  const film = IMAGE.media({ review: 'assets/review/originaux/L-f-x.mov', original: 'assets/review/originaux/L-f-x.mov' }, 'toile');
  assert.equal(film.video.tagName, 'VIDEO');
  assert.equal(film.video.getAttribute('src'), 'assets/review/originaux/L-f-x.mov');
  /* Un .mov que ce navigateur ne lit pas (code 4, et le fichier est bien là)
   * le dit, et se télécharge. */
  const plages = [];
  let present = true;
  s.ctx.fetch = (chemin, o) => { plages.push([chemin, o.headers.Range]); return Promise.resolve({ ok: present, status: present ? 206 : 404 }); };
  film.video.error = { code: 4 };
  for (const f of film.video.ecouteurs.error) f();
  await attendre();
  assert.deepEqual(plages, [['assets/review/originaux/L-f-x.mov', 'bytes=0-0']], 'le premier octet départage');
  assert.match(film.textContent, /Ce film ne se lit pas dans ce navigateur\. Télécharger le fichier/);
  /* Un film que le réseau ou un relais a coupé n'est pas « illisible » : il
   * n'a pas pu être chargé, et se recharge. */
  const coupe = IMAGE.media({ review: 'assets/review/originaux/L-f-y.mp4' }, 'toile');
  coupe.video.error = { code: 2 };
  for (const f of coupe.video.ecouteurs.error) f();
  assert.match(coupe.textContent, /^Ce film n'a pas pu être chargé : la connexion a manqué, ou il n'est plus à cette adresse\. Réessayer$/);
  assert.equal(coupe.video.parentNode, null);
  assert.equal(bouton(coupe, 'Réessayer').className, 'b', 'un vrai bouton, bordé, de la hauteur d’un doigt (.b : 44 px)');
  cliquer(bouton(coupe, 'Réessayer'));
  assert.equal(coupe.video.parentNode, coupe, 'le lecteur revient');
  assert.doesNotMatch(coupe.textContent, /pas pu être chargé/);
  /* Chrome dit « format » (4) d'un fichier absent : le premier octet ne vient pas. */
  present = false;
  const absent = IMAGE.media({ review: 'assets/review/originaux/L-f-z.mp4' }, 'toile');
  absent.video.error = { code: 4 };
  for (const f of absent.video.ecouteurs.error) f();
  await attendre();
  assert.match(absent.textContent, /^Ce film n'a pas pu être chargé/);
});

test('un film .mov devient le visuel tel quel ; un PDF s’ouvre depuis la pièce sans en être le visuel', async () => {
  const { s, l, IMAGE } = await installation();
  const nav = navigateur(s);
  l.vignette = 'assets/review/livrables/L-ancien.jpg';
  IMAGE.importer(l, () => {});
  const mov = { name: 'animatique-v1.mov', type: 'video/quicktime', size: 120 * Mo };
  nav.choisir(mov);
  await attendre();
  assert.equal(nav.envois.length, 1);
  assert.match(nav.envois[0].chemin, /^assets\/review\/originaux\/L-f-[a-z0-9]+\.mov$/);
  assert.equal(nav.envois[0].corps, mov, 'un film de 120 Mo part tel quel');
  assert.equal(nav.envois[0].entetes['Content-Type'], 'video/quicktime');
  assert.deepEqual([l.review, l.original, l.vignette], [nav.envois[0].chemin, nav.envois[0].chemin, 'assets/review/livrables/L-ancien.jpg'],
    'le film devient le visuel ; l’image d’avant reste son affiche');
  assert.equal(IMAGE.media(l, 'toile').video.getAttribute('src'), l.review);
  /* Un .mov peut être un ProRes que le navigateur ne lit pas : l'avis ne promet pas qu'il se regarde. */
  assert.match(plat(nav.faits.pop()), /^« animatique-v1\.mov » est au dossier d’Affiche lancement\.\s+Il s'ouvre depuis la carte ; si votre navigateur ne le lit pas, il se télécharge\.$/);
  /* Le PDF posé à l'étage du visuel monte aussi, et se range à côté. */
  const pdf = { name: 'maquette.pdf', type: 'application/pdf', size: 40 * Mo };
  const fiche = await new Promise(r => IMAGE.accueillir(l, pdf, r, false, 'asset'));
  assert.match(fiche.emplacement, /^assets\/review\/originaux\/L-f-[a-z0-9]+\.pdf$/);
  assert.equal(nav.envois.at(-1).corps, pdf);
  assert.equal(l.review, nav.envois[0].chemin, 'le PDF ne remplace pas le visuel');
  assert.match(nav.faits.pop(), /«\smaquette\.pdf\s» est au dossier d’Affiche lancement\.\s+Il se range à côté de la pièce/);
  assert.ok(s.ctx.REMISE.fichierServi(fiche.emplacement), 'il s’ouvre depuis la pièce');
  assert.ok(s.ctx.REMISE.fichierServi('assets/review/originaux/L-f-anim.gif'), 'un GIF déposé s’ouvre aussi');
});

/* Un film devenu visuel prend sa première image pour affiche, dans les
 * listes et le lecteur, au lieu de l'image d'avant ; un film que ce
 * navigateur ne lit pas garde l'affiche d'avant. */
test('un film devenu visuel prend sa première image pour affiche, tirée du fichier local', async () => {
  const avec = async lisible => {
    const { s, l, IMAGE } = await installation();
    const nav = navigateur(s);
    l.vignette = 'assets/review/livrables/L-canette.jpg';
    class Video {
      constructor() { this.ecouteurs = {}; this.videoWidth = 1920; this.videoHeight = 1080; this.duration = 16; }
      addEventListener(t, f) { (this.ecouteurs[t] ||= []).push(f); }
      setAttribute() {} removeAttribute() {} load() {}
      set src(v) { this.adresse = v; queueMicrotask(() => (this.ecouteurs[lisible ? 'loadeddata' : 'error'] || []).forEach(f => f())); }
      set currentTime(t) { this.instant = t; queueMicrotask(() => (this.ecouteurs.seeked || []).forEach(f => f())); }
    }
    const videos = [];
    s.ctx.HTMLVideoElement = Video;
    const creer = s.ctx.document.createElement;
    s.ctx.document.createElement = t => t === 'video' ? (videos.push(new Video()), videos.at(-1)) : creer(t);
    const spot = new File([new Uint8Array(1024)], 'spot-story.mp4', { type: 'video/mp4' });
    await new Promise(r => IMAGE.accueillir(l, spot, r));
    return { l, nav, videos };
  };
  const lu = await avec(true);
  assert.match(lu.l.review, /^assets\/review\/originaux\/L-f-[a-z0-9]+\.mp4$/);
  assert.match(lu.l.vignette, /^assets\/review\/livrables\/L-f-[a-z0-9]+\.jpg$/, 'l’affiche est la sienne, plus la canette');
  const affiche = lu.nav.envois.find(e => e.chemin === lu.l.vignette);
  assert.equal(await lire(affiche.corps), 'REDUIT-900', 'rendue à la largeur d’une vignette');
  assert.equal(lu.videos[0].instant, 0.1, 'un dixième de seconde après le début, que la première image noire ne soit pas l’affiche');
  assert.match(lu.videos[0].adresse, /^blob:/, 'lue sur le fichier local, sans rien télécharger');
  const illisible = await avec(false);
  assert.match(illisible.l.review, /\.mp4$/);
  assert.equal(illisible.l.vignette, 'assets/review/livrables/L-canette.jpg', 'un film illisible ici garde l’affiche d’avant');
  assert.equal(illisible.nav.envois.length, 1, 'seul le film est parti');
});

/* Chrome peut annoncer l'image d'un film (loadeddata, seeked) avant de savoir
 * la dessiner : le canevas reçoit un rectangle noir. L'affiche attend une
 * image qui ne soit pas toute noire ; un film vraiment noir garde la sienne
 * au bout de vingt essais, comme avant. */
test('l’affiche d’un film attend une image que le navigateur sait dessiner', async () => {
  const avec = async (duree, noiresAvant) => {
    const { s, l, IMAGE } = await installation();
    const nav = navigateur(s);
    l.vignette = 'assets/review/livrables/L-canette.jpg';
    class Video {
      constructor() { this.ecouteurs = {}; this.videoWidth = 1280; this.videoHeight = 720; this.duration = duree; }
      addEventListener(t, f) { (this.ecouteurs[t] ||= []).push(f); }
      setAttribute() {} removeAttribute() {} load() {}
      set src(v) { this.adresse = v; queueMicrotask(() => (this.ecouteurs.loadeddata || []).forEach(f => f())); }
      set currentTime(t) { this.instant = t; queueMicrotask(() => (this.ecouteurs.seeked || []).forEach(f => f())); }
    }
    s.ctx.HTMLVideoElement = Video;
    // Les essais repartent un dixième de seconde plus tard : ici, aussitôt.
    // Les minuteries plus longues (l'attente de 8 s, les avis) ne partent pas.
    s.ctx.setTimeout = (f, ms) => { if (ms < 1000) setImmediate(f); return 0; };
    const creer = s.ctx.document.createElement;
    let sondes = 0;
    s.ctx.document.createElement = t => {
      if (t === 'video') return new Video();
      const n = creer(t);
      if (t !== 'canvas') return n;
      const g = n.getContext('2d');
      n.getContext = () => ({ ...g, getImageData: (x, y, w, h) =>
        ({ data: new Uint8ClampedArray(w * h * 4).fill(++sondes > noiresAvant ? 90 : 0) }) });
      return n;
    };
    const spot = new File([new Uint8Array(1024)], 'spot-story.webm', { type: 'video/webm' });
    await new Promise(r => IMAGE.accueillir(l, spot, r));
    return { l, nav, sondes };
  };
  // Un film enregistré dans le navigateur, sans durée connue : trois images
  // noires, puis la vraie.
  const tardive = await avec(Infinity, 3);
  assert.equal(tardive.sondes, 4, 'trois essais noirs, puis l’image du film');
  assert.match(tardive.l.vignette, /^assets\/review\/livrables\/L-f-[a-z0-9]+\.jpg$/, 'l’affiche est tirée du film');
  assert.equal(await lire(tardive.nav.envois.find(e => e.chemin === tardive.l.vignette).corps), 'REDUIT-900');
  // Un film qui commence vraiment par du noir : vingt essais, puis cette image.
  const noir = await avec(16, Infinity);
  assert.equal(noir.sondes, 20, 'au plus vingt essais');
  assert.match(noir.l.vignette, /^assets\/review\/livrables\/L-f-[a-z0-9]+\.jpg$/, 'l’affiche reste celle du film');
});

test('le plafond : 200 Mo par défaut, ou celui de la maison ; au-delà de celui du serveur, son plafond est dit', async () => {
  const { s, l, IMAGE } = await installation();
  const nav = navigateur(s, { reponse: chemin => /originaux/.test(chemin)
    ? { ok: false, status: 413, json: () => Promise.resolve({ ok: false, code: 'TROP_LOURD', plafond_mo: 50 }) } : null });
  assert.equal(IMAGE.plafondMo(), 200);
  IMAGE.importer(l, () => {});
  nav.choisir({ name: 'spot.mov', type: 'video/quicktime', size: 80 * Mo });
  await attendre();
  assert.equal(nav.envois.length, 1, 'le dépôt a été tenté');
  /* Le film n'est pas le visuel : il est noté sans le fichier, comme un .ai,
   * et l'avis dit la taille que le serveur accepte, sur un ton neutre : ce
   * n'est pas une réussite. */
  assert.match(plat(nav.faits.pop()), /^« spot\.mov » est noté au dossier d’Affiche lancement, sans le fichier : il dépasse 50 Mo, la taille que La Barre accepte ici\. Déposez une version plus légère pour la revue ; le master reste sur le Drive\.$/);
  assert.equal(nav.tons.pop(), 'neutre');
  assert.deepEqual([l.review, copie(l.fichiers.map(f => [f.nom, f.type, f.emplacement]))], [undefined, [['spot.mov', 'asset', '']]]);
  assert.deepEqual(s.refus, [], 'aucun refus effacé aussitôt par l’avis final');
  /* La maison suit le serveur : au-delà de son plafond, rien ne part, et le nom entre. */
  s.ctx.MAISON.doctrine.fichiers = { plafondMo: 50 };
  assert.equal(IMAGE.plafondMo(), 50);
  IMAGE.importer(l, () => {});
  nav.choisir({ name: 'master-prores.mov', type: 'video/quicktime', size: 500 * Mo });
  assert.match(plat(nav.faits.pop()), /^« master-prores\.mov » est noté au dossier d’Affiche lancement, sans le fichier : il pèse 500 Mo, au-delà des 50 Mo acceptés ici\. Déposez une version plus légère pour la revue ; le master reste sur le Drive\.$/);
  assert.equal(nav.tons.pop(), 'neutre');
  assert.equal(nav.envois.length, 1, 'rien ne part');
  assert.deepEqual(copie(l.fichiers.at(-1)).emplacement, '');
  /* Un GIF trop lourd aussi ; un PDF trop lourd entre par son nom, comme avant. */
  IMAGE.importer(l, () => {});
  nav.choisir({ name: 'anim-lourd.gif', type: 'image/gif', size: 60 * Mo });
  assert.match(plat(nav.faits.pop()), /« anim-lourd\.gif » est noté au dossier .*, sans le fichier : il pèse 60 Mo, au-delà des 50 Mo acceptés ici\./);
  const fiche = await new Promise(r => IMAGE.accueillir(l, { name: 'bat-lourd.pdf', size: 60 * Mo }, r, false, 'bat'));
  assert.deepEqual([fiche.nom, fiche.emplacement, nav.envois.length], ['bat-lourd.pdf', '', 1]);
});

test('si seul le rendu HD n’arrive pas, la vignette pose le visuel, et l’avis le dit', async () => {
  const { s, l } = await installation();
  const nav = navigateur(s, { reponse: chemin => /-hd\.jpg$/.test(chemin) ? { ok: false, status: 503, json: () => Promise.reject(new Error('html')) } : null });
  s.ctx.IMAGE.importer(l, () => {});
  nav.choisir({ name: 'kv.png', type: 'image/png', size: 8 * Mo });
  await attendre();
  assert.equal(nav.envois.length, 2);
  assert.deepEqual([l.vignette, l.hd], [nav.envois[0].chemin, undefined]);
  assert.match(nav.faits.pop(), /Il se regarde depuis la carte\.\s+Seul l'aperçu a pu partir\u00a0: déposez le fichier de nouveau pour le voir en haute définition\./);
  /* Une photo pas plus large que la vignette n'a pas de rendu HD : rien ne manque. */
  const petite = await installation();
  const nav2 = navigateur(petite.s, { largeur: 800 });
  petite.IMAGE.importer(petite.l, () => {});
  nav2.choisir({ name: 'kv-petit.png', type: 'image/png', size: 100000 });
  await attendre();
  assert.equal(nav2.envois.length, 1);
  assert.equal(await lire(nav2.envois[0].corps), 'REDUIT-800');
  assert.deepEqual([petite.l.vignette, petite.l.hd], [nav2.envois[0].chemin, undefined]);
  assert.doesNotMatch(nav2.faits.pop(), /aperçu/);
});

test('sans envoi binaire (un ancien navigateur), la donnée base64 d’avant part encore', async () => {
  const { s, l } = await installation();
  const nav = navigateur(s, { blob: false });
  s.ctx.IMAGE.importer(l, () => {});
  nav.choisir({ name: 'kv.jpg', type: 'image/jpeg', size: 3 * Mo });
  await attendre();
  assert.deepEqual(nav.envois.map(e => [e.corps, e.entetes['Content-Type']]),
    [['data:image/jpeg;base64,UkVEVUlU', 'text/plain'], ['data:image/jpeg;base64,UkVEVUlU', 'text/plain']]);
  assert.equal(l.hd, nav.envois[1].chemin);
});

test('« Poser un fichier » prend plusieurs fichiers : chacun va à sa pièce, le reste à celle-ci', async () => {
  const { s, p, l, IMAGE } = await installation([
    livrable('L', { nom: 'Affiche lancement', version: 1, versions: [] }),
    livrable('M', { nom: 'Bannière Facebook carrée', version: 1, versions: [] })]);
  const m = p.livrables[1];
  const nav = navigateur(s);
  /* L'écran d'arbitrage, quand il est là, reçoit le lot et la pièce d'où il vient. */
  const arbitrages = [];
  s.ctx.VUE_LIVRAISON = { arbitrer: (...a) => arbitrages.push(a) };
  IMAGE.importer(l, () => {});
  const entree = nav.entrees[nav.entrees.length - 1];
  assert.equal(entree.multiple, true, 'le sélecteur prend plusieurs fichiers');
  const banniere = { name: 'banniere-facebook-carree.png', type: 'image/png', size: 2 * Mo };
  const contrat = { name: 'contrat-signe.pdf', type: 'application/pdf', size: Mo };
  nav.choisir(banniere, contrat);
  assert.equal(arbitrages.length, 1);
  const [pa, ls, fs, , , ici] = arbitrages[0];
  assert.equal(pa, p);
  assert.deepEqual(copie(ls.map(x => x.id)), ['L', 'M']);
  assert.deepEqual([fs[0], fs[1], fs.length, ici], [banniere, contrat, 2, l]);
  assert.equal(nav.envois.length, 0, 'rien ne part avant l’arbitrage');
  /* Sans lui, seuls les appariements sûrs quittent la pièce. */
  delete s.ctx.VUE_LIVRAISON;
  let fini = null;
  IMAGE.importer(l, x => { fini = x; });
  nav.choisir(banniere, contrat);
  for (let i = 0; i < 20 && fini === null; i++) await attendre();
  assert.equal(fini, true);
  assert.match(m.vignette, /^assets\/review\/livrables\/M-f-[a-z0-9]+\.jpg$/, 'la bannière va à sa pièce');
  assert.equal(m.hd, m.vignette.replace(/\.jpg$/, '-hd.jpg'));
  assert.deepEqual(copie(l.fichiers.map(f => [f.nom, f.type])), [['contrat-signe.pdf', 'asset']],
    'le contrat reste sur la pièce d’où il vient, rangé avec elle : son nom ne dit pas BAT');
  assert.match(l.fichiers[0].emplacement, /^assets\/review\/originaux\/L-f-[a-z0-9]+\.pdf$/);
  assert.match(nav.faits.pop(), /^2 fichiers sont au dossier\./);
  /* Un étage précis, ou le visuel, ne prend qu'un fichier. */
  IMAGE.importer(l, () => {}, 'bat');
  assert.equal(nav.entrees[nav.entrees.length - 1].multiple, undefined);
});

test('plusieurs fichiers lâchés sur une carte se rangent comme un lot ; un seul, comme avant', async () => {
  const { s, l, IMAGE } = await installation();
  navigateur(s);
  const lots = [];
  s.ctx.VUE_LIVRAISON = { arbitrer: (...a) => lots.push(a) };
  const carte = IMAGE.accepterDepot(s.ctx.document.createElement('div'), l, () => {});
  const lacher = (...files) => { for (const f of carte.ecouteurs.drop) f({ preventDefault() {}, stopPropagation() {}, dataTransfer: { files } }); };
  lacher({ name: 'a.png', type: 'image/png', size: 10 }, { name: 'b.png', type: 'image/png', size: 10 });
  assert.equal(lots.length, 1);
  assert.equal(lots[0][1].length, 1);
  assert.equal(lots[0][5], l);
  lacher({ name: 'seul.ai', size: 10 });
  assert.equal(lots.length, 1, 'un seul fichier ne passe pas par l’arbitrage');
  assert.deepEqual(copie(l.fichiers.map(f => [f.nom, f.emplacement])), [['seul.ai', '']]);
});

test('un gros envoi montre sa progression, puis la retire', async () => {
  const { s, l } = await installation();
  navigateur(s);
  const avis = [], retires = [], requetes = [];
  const ligne = { firstChild: { textContent: '' }, appendChild(b) { this.barre = b; } };
  s.ctx.AVIS.poser = (texte, ton, duree) => { const n = { texte, ton, duree, querySelector: () => ligne }; avis.push(n); return n; };
  s.ctx.AVIS.retirer = n => retires.push(n);
  s.ctx.XMLHttpRequest = class {
    constructor() { this.upload = {}; this.entetes = {}; }
    open(methode, adresse) { Object.assign(this, { methode, adresse, chemin: adresse.split('?')[0] }); }
    setRequestHeader(k, v) { this.entetes[k] = v; }
    send(corps) {
      requetes.push(this);
      this.upload.onprogress({ lengthComputable: true, loaded: corps.size / 2, total: corps.size });
      this.progres = ligne.firstChild.textContent;
      this.status = 200; this.responseText = '{"ok":true}'; this.onload();
    }
  };
  const film = new File([new Uint8Array(3 * Mo)], 'spot.mov', { type: 'video/quicktime' });
  await new Promise(r => s.ctx.IMAGE.accueillir(l, film, r));
  assert.equal(requetes.length, 1);
  assert.deepEqual([requetes[0].methode, requetes[0].entetes['Content-Type'], requetes[0].entetes['X-La-Barre-Taille']],
    ['PUT', 'video/quicktime', String(3 * Mo)]);
  assert.equal(requetes[0].adresse, requetes[0].chemin + '?taille=' + 3 * Mo,
    'la taille part aussi dans l’adresse, pour un relais qui ne transmet pas l’en-tête');
  assert.equal(avis[0].texte, 'Envoi de «\u00a0spot.mov\u00a0» (3\u00a0Mo)…');
  assert.equal(requetes[0].progres, 'Envoi de «\u00a0spot.mov\u00a0» (3\u00a0Mo)\u00a0: 50\u00a0%');
  assert.equal(ligne.barre.value, 50);
  assert.deepEqual(retires, [avis[0]], 'l’avis se retire une fois l’envoi reçu');
  assert.equal(l.review, requetes[0].chemin);
});

test('un objet qui n’est pas une pièce reçoit sa vignette et son rendu HD ; une image plus petite retire l’ancien HD', async () => {
  const { s, p } = await installation();
  const nav = navigateur(s);
  const piste = { id: 'PI-1', titre: 'Piste' };
  p.sections = { pistes: [piste] };
  cliquer(s.ctx.IMAGE.bouton(piste, () => {}));
  nav.choisir({ name: 'piste.png', type: 'image/png', size: 5 * Mo });
  await attendre();
  assert.match(piste.vignette, /^assets\/review\/vignettes\/vig-[a-z0-9]+\.jpg$/);
  assert.equal(piste.hd, piste.vignette.replace(/\.jpg$/, '-hd.jpg'));
  assert.deepEqual(await Promise.all(nav.envois.map(e => lire(e.corps))), ['REDUIT-900', 'REDUIT-2400']);
  assert.equal(s.ctx.IMAGE.source(piste), piste.hd);
  const nav2 = navigateur(s, { largeur: 600 });
  cliquer(s.ctx.IMAGE.bouton(piste, () => {}));
  nav2.choisir({ name: 'piste-v2.png', type: 'image/png', size: Mo });
  await attendre();
  assert.equal(nav2.envois.length, 1);
  assert.deepEqual([piste.vignette, piste.hd], [nav2.envois[0].chemin, undefined]);
});

test('le PowerPoint prend le rendu HD en ligne, l’original du disque en local', async () => {
  const { s } = await installation();
  /* La Barre servie par La Fusée s'ouvre sur …/la-barre/index.html. */
  s.ctx.location.href = 'https://exemple.test/la-barre/index.html#/projets/P';
  await s.charger('export-pptx', ['originaux', 'adresse', 'bilan']);
  const { originaux, adresse, bilan } = s.interne['export-pptx'];
  const dossier = { livrables: [
    { vignette: 'assets/review/livrables/L-f-a.jpg', hd: 'assets/review/livrables/L-f-a-hd.jpg', master: 'Downloads/MATANGA — EXPORT DU TRAVAIL/kv/a.png' },
    { vignette: 'assets/review/livrables/L-f-b.jpg', hd: 'assets/review/livrables/L-f-z-hd.jpg' },
    { vignette: 'assets/review/livrables/L-f-c.jpg' }] };
  s.ctx.DISQUE = { local: false, src: x => x, url: x => '/disque/' + x,
    depuisOrigine: o => (/EXPORT DU TRAVAIL\/(.+)$/.exec(o) || [])[1] ? 'matanga/' + /EXPORT DU TRAVAIL\/(.+)$/.exec(o)[1] : null };
  const enLigne = originaux(dossier);
  assert.deepEqual(copie(enLigne), { 'assets/review/livrables/L-f-a.jpg': { url: 'assets/review/livrables/L-f-a-hd.jpg', hd: true } },
    'en ligne, le rendu HD de sa vignette ; jamais celui d’une autre');
  assert.equal(adresse('assets/review/livrables/L-f-a.jpg', enLigne), 'assets/review/livrables/L-f-a-hd.jpg');
  assert.equal(adresse('https://exemple.test/la-barre/assets/review/livrables/L-f-a.jpg', enLigne), 'assets/review/livrables/L-f-a-hd.jpg',
    'l’adresse absolue que donne le cadre se retrouve');
  assert.equal(adresse('assets/review/livrables/L-f-c.jpg', enLigne), 'assets/review/livrables/L-f-c.jpg', 'un visuel plus ancien garde son aperçu');
  /* L'avis ne parle que des images que les diapositives ont prises : une
   * entrée HD jamais servie n'annonce pas « haute définition ». */
  const autre = originaux({ livrables: [{ vignette: 'assets/review/livrables/L-f-d.jpg', hd: 'assets/review/livrables/L-f-d-hd.jpg' }] });
  assert.deepEqual([enLigne['assets/review/livrables/L-f-a.jpg'].servi, autre['assets/review/livrables/L-f-d.jpg'].servi], [true, undefined]);
  /* Chaque image prise par les diapositives est comptée, fine ou en aperçu ;
   * un film ne compte pas comme une image. Un seul KV en HD ne fait pas un
   * deck en haute définition. */
  adresse('assets/review/livrables/L-f-c.jpg', enLigne);
  adresse('assets/review/originaux/L-f-film.mp4', enLigne, true);
  assert.equal(copie(enLigne).vus, undefined, 'le compte ne se mêle pas aux entrées du relevé');
  assert.deepEqual({ ...enLigne.vus }, { 'assets/review/livrables/L-f-a.jpg': true, 'assets/review/livrables/L-f-c.jpg': false });
  assert.equal(bilan({ pages: 13, hd: true, fines: 1, apercus: 12 }),
    'PowerPoint exporté (13 diapositives, 1 image en haute définition, les autres en aperçu).');
  assert.equal(bilan({ pages: 13, hd: true, fines: 3, apercus: 1 }),
    'PowerPoint exporté (13 diapositives, 3 images en haute définition, l\'autre en aperçu).');
  assert.equal(bilan({ pages: 4, hd: true, fines: 4, apercus: 0 }), 'PowerPoint exporté (4 diapositives, images en haute définition).');
  assert.equal(bilan({ pages: 4, originaux: true, fines: 2, apercus: 0 }), 'PowerPoint exporté (4 diapositives, images originales).');
  assert.equal(bilan({ pages: 4, local: true, fines: 0, apercus: 3 }), 'PowerPoint exporté (4 diapositives, aperçus : les originaux sont au disque, sur l\'iMac).');
  assert.equal(bilan({ pages: 4, fines: 0, apercus: 3 }), 'PowerPoint exporté (4 diapositives, aperçus : déposez les visuels en haute définition pour un deck net).',
    'en ligne, l’iMac ne dit rien à celui qui exporte');
  s.ctx.DISQUE.local = true;
  assert.deepEqual(copie(originaux(dossier)['assets/review/livrables/L-f-a.jpg']), { url: '/disque/matanga/kv/a.png', original: true },
    'en local, l’original du disque passe devant');
});

/* ————— Tour de correction 1 ————— */

/* Un DOM où les classes se lisent et où un texte se réécrit, pour charger le
 * vrai avis.js. */
function classesLisibles(s) {
  const creer = s.ctx.document.createElement, texte = s.ctx.document.createTextNode;
  s.ctx.document.createTextNode = t => Object.defineProperty(texte(t), 'textContent',
    { get() { return this.data; }, set(v) { this.data = String(v); } });
  const trouver = (n, c) => {
    for (const e of n.childNodes || []) {
      if (String(e.className || '').split(' ').includes(c)) return e;
      const r = trouver(e, c); if (r) return r;
    }
    return null;
  };
  s.ctx.document.createElement = t => {
    const n = creer(t);
    if (n && typeof n === 'object' && n.childNodes) {
      n.classList = { contains: c => String(n.className || '').split(' ').includes(c), add() {}, remove() {}, toggle() {} };
      n.querySelector = sel => trouver(n, sel.replace(/^\./, ''));
      n.getBoundingClientRect = () => ({ top: 0, bottom: 0, height: 0 });
    }
    return n;
  };
}

/* Un envoi de moins de 2 Mo n'a pas de barre de progression : l'avis
 * d'attente dit qu'il part, dès qu'il part, et s'efface à la réception. Au-
 * delà, seule la progression le dit : pas deux avis pour un envoi. */
test('un petit envoi se dit dès qu’il part ; un gros, par sa seule progression', async () => {
  const { s, l, IMAGE } = await installation();
  const nav = navigateur(s);
  const attentes = [], affiches = new Set();
  s.ctx.AVIS.attente = t => { const n = { t }; attentes.push(t); affiches.add(n); return n; };
  s.ctx.AVIS.retirer = n => affiches.delete(n);
  let fini = null;
  IMAGE.accueillir(l, { name: 'spot-court.mov', type: 'video/quicktime', size: Mo }, x => { fini = x; });
  assert.deepEqual([attentes.map(plat), affiches.size], [['Envoi de « spot-court.mov »…'], 1], 'l’avis vient avant la réponse du serveur');
  for (let i = 0; i < 10 && !fini; i++) await attendre();
  assert.ok(fini);
  assert.equal(affiches.size, 0, 'il s’efface à la réception');
  IMAGE.accueillir(l, { name: 'spot-long.mov', type: 'video/quicktime', size: 3 * Mo }, () => {});
  assert.equal(attentes.length, 1, 'au-delà de 2 Mo, la progression suffit');
  for (let i = 0; i < 10 && nav.envois.length < 2; i++) await attendre();
});

test('l’avis d’un gros envoi reste jusqu’à la réception, si longue soit-elle, et les autres avis ne le chassent pas', async () => {
  const { s, l } = await installation();
  navigateur(s);
  classesLisibles(s);
  /* Une horloge qu'on avance à la main. */
  const minuteries = [];
  s.ctx.setTimeout = (f, ms) => { minuteries.push({ f, ms, fait: false }); return minuteries.length; };
  const avancer = ms => minuteries.filter(m => !m.fait && m.ms <= ms).forEach(m => { m.fait = true; m.f(); });
  const ecoutes = [];
  s.ctx.addEventListener = (type, f) => ecoutes.push([type, f]);
  s.ctx.removeEventListener = (type, f) => { const i = ecoutes.findIndex(e => e[0] === type && e[1] === f); if (i >= 0) ecoutes.splice(i, 1); };
  let xhr = null;
  s.ctx.XMLHttpRequest = class {
    constructor() { this.upload = {}; }
    open(m, chemin) { this.chemin = chemin; }
    setRequestHeader() {}
    send() { xhr = this; }
  };
  await s.charger('avis');
  const { AVIS, document } = s.ctx;
  const pile = () => document.body.childNodes[0].childNodes;
  const suivis = () => pile().filter(n => /\bsuivi\b/.test(n.className));
  let fini = null;
  s.ctx.IMAGE.accueillir(l, new File([new Uint8Array(3 * Mo)], 'spot.mov', { type: 'video/quicktime' }), x => { fini = x; });
  const [suivi] = suivis();
  assert.ok(suivi, 'un avis suit l’envoi');
  assert.match(suivi.textContent, /^Envoi de «\u00a0spot\.mov\u00a0» \(3\u00a0Mo\)…/);
  assert.deepEqual(ecoutes.map(e => e[0]), ['beforeunload'], 'fermer l’onglet pendant l’envoi demande confirmation');
  /* Le texte annoncé (role="status") ne change que par quarts ; la barre suit chaque événement. */
  const barre = () => suivi.querySelector('.avis-p');
  xhr.upload.onprogress({ lengthComputable: true, loaded: Mo, total: 3 * Mo });
  assert.match(suivi.textContent, /Envoi de «\u00a0spot\.mov\u00a0» \(3\u00a0Mo\)\u00a0: 25\u00a0%/);
  xhr.upload.onprogress({ lengthComputable: true, loaded: 1.4 * Mo, total: 3 * Mo });
  assert.equal(barre().value, 46);
  assert.match(suivi.textContent, /\(3\u00a0Mo\)\u00a0: 25\u00a0%/, 'entre deux quarts, le texte annoncé ne change pas');
  /* Quatre autres avis passent, et le temps passe : plus de 5,2 s. */
  AVIS.fait('Un'); AVIS.fait('Deux'); AVIS.refus('Trois'); AVIS.poser('Quatre');
  avancer(6000);
  assert.deepEqual(suivis(), [suivi], 'l’avis de suivi est toujours là');
  assert.match(suivi.textContent, /Envoi de «\u00a0spot\.mov\u00a0» \(3\u00a0Mo\)\u00a0: 25\u00a0%/);
  assert.equal(pile().length, 1, 'les autres avis, eux, se sont retirés');
  /* À la réception, il se retire, et l'avis du dépôt le remplace. */
  xhr.status = 200; xhr.responseText = '{"ok":true}'; xhr.onload();
  assert.deepEqual(suivis(), []);
  assert.deepEqual(ecoutes, [], 'la confirmation de fermeture se retire avec lui');
  assert.ok(fini);
  assert.match(pile().at(-1).textContent, /«\sspot\.mov\s» est au dossier/);
});

test('un relais qui ne reçoit pas encore les GIF ni les .mov (403) : le GIF devient une image fixe, le film est noté sans le fichier', async () => {
  const refuse = chemin => /originaux\/.*\.(gif|mov)$/.test(chemin) ? { ok: false, status: 403, json: () => Promise.reject(new Error('texte')) } : null;
  const { s, l, IMAGE } = await installation();
  const nav = navigateur(s, { reponse: refuse });
  IMAGE.importer(l, () => {});
  nav.choisir({ name: 'anim.gif', type: 'image/gif', size: 3 * Mo });
  for (let i = 0; i < 10 && nav.envois.length < 3; i++) await attendre();
  assert.deepEqual(nav.envois.map(e => e.chemin.replace(/-f-[a-z0-9]+/, '-f-x')),
    ['assets/review/originaux/L-f-x.gif', 'assets/review/livrables/L-f-x.jpg', 'assets/review/livrables/L-f-x-hd.jpg'],
    'refusé tel quel, il repart réduit, comme avant');
  assert.deepEqual([l.vignette, l.hd, l.review], [nav.envois[1].chemin, nav.envois[2].chemin, undefined]);
  assert.match(plat(nav.faits.pop()), /« anim\.gif » est au dossier d’Affiche lancement\.\s+Il se regarde depuis la carte\.\s+Les GIF ne se déposent pas encore tels quels ici : seule sa première image est gardée, sans l'animation\.$/);
  const film = await installation();
  const nav2 = navigateur(film.s, { reponse: refuse });
  film.IMAGE.importer(film.l, () => {});
  nav2.choisir({ name: 'spot.mov', type: 'video/quicktime', size: 30 * Mo });
  await attendre();
  assert.deepEqual([nav2.envois.length, film.l.review, copie(film.l.fichiers.map(f => [f.nom, f.emplacement]))], [1, undefined, [['spot.mov', '']]]);
  assert.match(plat(nav2.faits.pop()), /^« spot\.mov » est noté au dossier d’Affiche lancement, sans le fichier : ce format ne se dépose pas encore ici\. Le fichier reste où il est\.$/);
  assert.equal(nav2.tons.pop(), 'neutre', 'noté sans le fichier : l’avis ne se dit pas en vert');
  assert.deepEqual(film.s.refus, []);
});

/* Une fois La Fusée à jour, un 403 du relais ne veut plus dire « format
 * refusé » : il dit un rôle sans droit d'écriture, ou une page ouverte hors
 * de La Barre. Ce refus ne se contourne pas : il se dit tel que le relais le
 * dit, sans repli. Le refus d'un format, lui, garde son repli. */
test('un 403 du relais pour un droit qui manque se dit tel quel ; celui d’un format garde son repli', async () => {
  const refus = texte => chemin => /originaux\//.test(chemin)
    ? { ok: false, status: 403, text: () => Promise.resolve(texte), json: () => Promise.reject(new Error('texte')) } : null;
  const role = 'L’enregistrement dans La Barre est pris en charge par votre équipe.';
  const gif = await installation();
  const nav = navigateur(gif.s, { reponse: refus(role) });
  gif.IMAGE.importer(gif.l, () => {});
  nav.choisir({ name: 'anim.gif', type: 'image/gif', size: 3 * Mo });
  for (let i = 0; i < 10 && !gif.s.refus.length; i++) await attendre();
  assert.equal(nav.envois.length, 1, 'pas de second envoi, réduit, qui serait refusé de même');
  assert.equal(plat(gif.s.refus.pop()), '« anim.gif » n\'a pas été enregistré. ' + role);
  assert.deepEqual([gif.l.vignette, (gif.l.fichiers || []).length, nav.faits.length], [undefined, 0, 0], 'rien n’entre');
  const film = await installation();
  const nav2 = navigateur(film.s, { reponse: refus('Ouvrez La Barre pour enregistrer ce travail.') });
  film.IMAGE.importer(film.l, () => {});
  nav2.choisir({ name: 'spot.mov', type: 'video/quicktime', size: 3 * Mo });
  for (let i = 0; i < 10 && !film.s.refus.length; i++) await attendre();
  assert.equal(plat(film.s.refus.pop()), '« spot.mov » n\'a pas été enregistré. Ouvrez La Barre pour enregistrer ce travail.');
  assert.deepEqual([film.l.review, (film.l.fichiers || []).length], [undefined, 0]);
  /* Le refus d'un format, dit en texte par une Fusée plus ancienne : le GIF revient en image fixe. */
  const ancien = await installation();
  const nav3 = navigateur(ancien.s, { reponse: refus('Écriture non autorisée à cette adresse.') });
  ancien.IMAGE.importer(ancien.l, () => {});
  nav3.choisir({ name: 'anim.gif', type: 'image/gif', size: 3 * Mo });
  for (let i = 0; i < 10 && !nav3.faits.length; i++) await attendre();
  assert.match(ancien.l.vignette, /^assets\/review\/livrables\/L-f-[a-z0-9]+\.jpg$/);
  assert.match(plat(nav3.faits.pop()), /seule sa première image est gardée, sans l'animation\.$/);
  /* Le même refus, dit en JSON comme les autres routes du relais. */
  const json = await installation();
  const nav5 = navigateur(json.s, { reponse: chemin => /originaux\//.test(chemin) ? { ok: false, status: 403,
    json: () => Promise.resolve({ code: 'ROLE_REFUSED', quoi: role }) } : null });
  json.IMAGE.importer(json.l, () => {});
  nav5.choisir({ name: 'anim.gif', type: 'image/gif', size: 3 * Mo });
  for (let i = 0; i < 10 && !json.s.refus.length; i++) await attendre();
  assert.deepEqual([nav5.envois.length, plat(json.s.refus.pop())], [1, '« anim.gif » n\'a pas été enregistré. ' + role]);
  /* Un code de droit sans phrase n'est jamais lu comme un format refusé : pas de repli, et la phrase est la nôtre. */
  const code = await installation();
  const nav6 = navigateur(code.s, { reponse: chemin => /originaux\//.test(chemin) ? { ok: false, status: 403,
    json: () => Promise.resolve({ code: 'ORIGIN_REFUSED' }) } : null });
  code.IMAGE.importer(code.l, () => {});
  nav6.choisir({ name: 'anim.gif', type: 'image/gif', size: 3 * Mo });
  for (let i = 0; i < 10 && !code.s.refus.length; i++) await attendre();
  assert.deepEqual([nav6.envois.length, plat(code.s.refus.pop())], [1, '« anim.gif » n\'a pas été enregistré. Ouvrez La Barre pour enregistrer ce travail.']);
  assert.deepEqual([code.l.vignette, (code.l.fichiers || []).length], [undefined, 0], 'rien n’entre');
  /* Une page HTML n'est pas dite : seul un texte court l'est. */
  const page = await installation();
  const nav4 = navigateur(page.s, { reponse: refus('<!doctype html><title>403</title>') });
  page.IMAGE.importer(page.l, () => {});
  nav4.choisir({ name: 'spot.mov', type: 'video/quicktime', size: 3 * Mo });
  for (let i = 0; i < 10 && !nav4.faits.length; i++) await attendre();
  assert.doesNotMatch(plat(nav4.faits.pop()), /doctype/);
});

test('un GIF refusé par le relais et joint à une version validée dit aussi qu’il perd son animation', async () => {
  const refuse = chemin => /originaux\/.*\.gif$/.test(chemin) ? { ok: false, status: 403, json: () => Promise.reject(new Error('texte')) } : null;
  const { s, l, IMAGE } = await installation([livrable('L', { nom: 'Affiche 4×3 — Côte d’Ivoire', version: 1,
    versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'approuve', juge_le: '2026-11-04T08:00:00.000Z' }],
    vignette: 'assets/review/livrables/L-v1.jpg' })]);
  const nav = navigateur(s, { reponse: refuse });
  IMAGE.importer(l, () => {}, 'asset', undefined, true);
  nav.choisir({ name: 'anim.gif', type: 'image/gif', size: 3 * Mo });
  cliquer(bouton(s.dernier(), 'Joindre à la\u00a0V1 sans changer son visuel'));
  for (let i = 0; i < 10 && !nav.faits.length; i++) await attendre();
  assert.equal(l.vignette, 'assets/review/livrables/L-v1.jpg', 'le visuel validé ne change pas');
  assert.match(plat(nav.faits.pop()), /Il est joint à la V1, sans changer son visuel\.\s+Les GIF ne se déposent pas encore tels quels ici : seule sa première image est gardée, sans l'animation\.$/);
});

test('une réponse à la question de la version, suivie d’un refus du relais, dit qu’elle n’a pas eu d’effet', async () => {
  const refuse = chemin => /originaux\/.*\.mov$/.test(chemin) ? { ok: false, status: 403, json: () => Promise.reject(new Error('texte')) } : null;
  /* Des modifs demandées : « Déposer comme V2 ». */
  const retour = await installation([livrable('L', { nom: 'KV GH', version: 1,
    versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour', juge_le: '2026-11-04T08:00:00.000Z' }],
    vignette: 'assets/review/livrables/L-v1.jpg' })]);
  const nav = navigateur(retour.s, { reponse: refuse });
  retour.IMAGE.importer(retour.l, () => {}, 'asset', undefined, true);
  nav.choisir({ name: 'spot.mov', type: 'video/quicktime', size: 30 * Mo });
  cliquer(bouton(retour.s.dernier(), 'Déposer comme\u00a0V2'));
  for (let i = 0; i < 10 && !nav.faits.length; i++) await attendre();
  assert.deepEqual([retour.l.version, retour.l.versions.length], [1, 1], 'aucune V2 n’est ouverte');
  assert.match(plat(nav.faits.pop()), /ce format ne se dépose pas encore ici\. Le fichier reste où il est\.\s+La V2 n'est pas ouverte ; le visuel de la V1 ne change pas\.$/);
  /* Un visuel en attente de décision : « Remplacer le visuel de la V1 ». */
  const attente = await installation([livrable('L', { nom: 'KV GH', version: 1,
    versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z' }], vignette: 'assets/review/livrables/L-v1.jpg' })]);
  const nav2 = navigateur(attente.s, { reponse: refuse });
  attente.IMAGE.importer(attente.l, () => {}, 'asset', undefined, true);
  nav2.choisir({ name: 'spot.mov', type: 'video/quicktime', size: 30 * Mo });
  cliquer(bouton(attente.s.dernier(), 'Remplacer le visuel de la\u00a0V1'));
  for (let i = 0; i < 10 && !nav2.faits.length; i++) await attendre();
  assert.equal(attente.l.vignette, 'assets/review/livrables/L-v1.jpg');
  assert.match(plat(nav2.faits.pop()), /Le fichier reste où il est\.\s+Le visuel de la V1 ne change pas\.$/);
});

test('un envoi coupé par le relais au bout d’une minute ne propose pas de réessayer ; une coupure du réseau, si', async () => {
  /* Une horloge qu'on avance : le relais répond 503 à la soixantième seconde. */
  const avec = async (nom, apres, statut) => {
    const x = await installation();
    let t = Date.parse('2026-11-10T09:00:00.000Z');
    x.s.ctx.Date = class extends Date { static now() { return t; } };
    /* Statut 0 : la connexion perdue, que fetch dit en rejetant. */
    const nav = navigateur(x.s, { reponse: chemin => !/originaux/.test(chemin) ? null
      : (t += apres, statut ? { ok: false, status: statut, json: () => Promise.reject(new Error('html')) }
        : Promise.reject(new TypeError('Failed to fetch'))) });
    x.IMAGE.importer(x.l, () => {});
    nav.choisir({ name: nom, type: /\.gif$/.test(nom) ? 'image/gif' : 'video/mp4', size: 40 * Mo });
    for (let i = 0; i < 10 && !nav.faits.length && !x.s.refus.length; i++) await attendre();
    return { ...x, nav };
  };
  const coupe = await avec('spot-30s.mp4', 61000, 503);
  assert.deepEqual([coupe.l.review, copie(coupe.l.fichiers.map(f => [f.nom, f.emplacement]))], [undefined, [['spot-30s.mp4', '']]]);
  assert.equal(plat(coupe.nav.faits.pop()), '« spot-30s.mp4 » est noté au dossier d’Affiche lancement, sans le fichier : son envoi a duré plus '
    + 'd\'une minute, le plus long que La Barre en ligne accepte pour l\'instant. Déposez une version plus légère pour la revue ; le master reste sur le Drive.');
  assert.deepEqual(coupe.s.refus, [], 'rien ne propose de réessayer');
  /* La connexion perdue vers la même seconde, et un GIF, qui revient en image fixe. */
  const perdue = await avec('spot-30s.mp4', 58000, 0);
  assert.match(plat(perdue.nav.faits.pop()), /sans le fichier : son envoi a duré plus d'une minute/);
  const gif = await avec('anim.gif', 60500, 503);
  assert.match(gif.l.vignette, /^assets\/review\/livrables\/L-f-[a-z0-9]+\.jpg$/);
  assert.match(gif.nav.faits.pop(), /seule sa première image est gardée, sans l'animation\.$/);
  /* Coupé au bout de cinq secondes, c'est le réseau : on peut réessayer. */
  const reseau = await avec('spot-30s.mp4', 5000, 0);
  assert.deepEqual([reseau.nav.faits.length, (reseau.l.fichiers || []).length], [0, 0], 'rien n’entre');
  assert.match(reseau.s.refus.pop(), /^Ce fichier n'a pas été enregistré\. Réessayez dans un instant/);
});

/* Le relais en ligne coupe le corps d'un envoi trop lourd pour lui : le
 * serveur reçoit moins que la taille annoncée et refuse (400
 * TAILLE_DIFFERENTE). Le reposer le couperait au même endroit : rien ne
 * propose de réessayer, comme pour un envoi coupé au bout d'une minute. */
test('un fichier arrivé en partie (400 TAILLE_DIFFERENTE) est noté sans le fichier, sans proposer de le reposer', async () => {
  const coupe = (motif, annonces) => chemin => motif.test(chemin) ? { ok: false, status: 400,
    json: () => Promise.resolve({ ok: false, code: 'TAILLE_DIFFERENTE', octets_recus: 16 * Mo, octets_annonces: annonces }) } : null;
  /* Un film : noté sans le fichier, sur un ton neutre. */
  const film = await installation();
  const nav = navigateur(film.s, { reponse: coupe(/originaux\//, 40 * Mo) });
  film.IMAGE.importer(film.l, () => {});
  nav.choisir({ name: 'spot-40.mov', type: 'video/quicktime', size: 40 * Mo });
  for (let i = 0; i < 10 && !nav.faits.length; i++) await attendre();
  assert.deepEqual([film.l.review, copie(film.l.fichiers.map(f => [f.nom, f.emplacement]))], [undefined, [['spot-40.mov', '']]]);
  assert.equal(plat(nav.faits.pop()), '« spot-40.mov » est noté au dossier d’Affiche lancement, sans le fichier : il est trop lourd pour '
    + 'La Barre en ligne, qui n\'en a reçu que 16 Mo sur 40 Mo. Déposez une version plus légère pour la revue ; le master reste sur le Drive.');
  assert.equal(nav.tons.pop(), 'neutre');
  assert.deepEqual(film.s.refus, [], 'rien ne propose de réessayer');
  /* Un nouvel essai, coupé de même : la ligne déjà notée se met à jour, sans doublon. */
  const avant = film.l.fichiers[0].quand;
  film.s.ctx.Date = class extends Date { static now() { return Date.parse('2026-11-10T10:00:00.000Z'); }
    constructor(...a) { super(...(a.length ? a : [Date.parse('2026-11-10T10:00:00.000Z')])); } };
  await new Promise(r => film.IMAGE.accueillir(film.l, { name: 'spot-40.mov', type: 'video/quicktime', size: 40 * Mo }, r));
  assert.deepEqual(copie(film.l.fichiers.map(f => [f.nom, f.emplacement])), [['spot-40.mov', '']], 'le même nom n’est noté qu’une fois');
  assert.notEqual(film.l.fichiers[0].quand, avant, 'sa ligne dit le dernier essai');
  /* Un GIF revient en image fixe, qui passe. */
  const gif = await installation();
  const nav2 = navigateur(gif.s, { reponse: coupe(/originaux\//, 40 * Mo) });
  gif.IMAGE.importer(gif.l, () => {});
  nav2.choisir({ name: 'anim.gif', type: 'image/gif', size: 40 * Mo });
  for (let i = 0; i < 10 && !nav2.faits.length; i++) await attendre();
  assert.match(gif.l.vignette, /^assets\/review\/livrables\/L-f-[a-z0-9]+\.jpg$/);
  assert.match(plat(nav2.faits.pop()), /seule sa première image est gardée, sans l'animation\.$/);
  assert.deepEqual(gif.s.refus, []);
  /* Dans un lot, le bilan en garde la raison. */
  const lot = await installation();
  const navLot = navigateur(lot.s, { reponse: coupe(/originaux\//, 40 * Mo) });
  const bilan = await new Promise(r => lot.IMAGE.poserLot([{ f: { name: 'spot-40.mov', type: 'video/quicktime', size: 40 * Mo }, l: lot.l }], r));
  assert.equal(bilan.nonDeposes, 1);
  assert.equal(plat(navLot.faits.pop()), '« spot-40.mov » (trop lourd pour La Barre en ligne) est noté au dossier d’Affiche lancement, sans le fichier.');
  assert.equal(navLot.tons.pop(), 'neutre');
  /* Une preuve arrivée en partie : le refus le dit, sans « réessayez ». */
  const preuve = await installation();
  navigateur(preuve.s, { reponse: coupe(/preuves\//, 20 * Mo) });
  const chemin = await new Promise(r => preuve.IMAGE.deposerPreuve({ name: 'bon-livraison.pdf', type: 'application/pdf', size: 20 * Mo }, r));
  assert.equal(chemin, null);
  assert.equal(plat(preuve.s.refus.pop()), '« bon-livraison.pdf » n\'a pas été enregistré : il est trop lourd pour La Barre en ligne, '
    + 'qui n\'en a reçu que 16 Mo sur 20 Mo. Déposez un rendu de revue plus léger ; le master reste sur le Drive.');
});

/* Un film met des minutes à partir, et la V1 peut être jugée pendant ce
 * temps, depuis cet écran ou un autre poste. À l'arrivée, le fichier suit la
 * décision au lieu de la contredire : joint à la V1 validée, qui garde le
 * visuel qu'on a validé ; la V2 après des modifs. L'écran qui juge la pièce
 * sait qu'un fichier est en route. */
test('une décision prise pendant l’envoi : le fichier la suit à l’arrivée, sans changer le visuel jugé', async () => {
  const avec = async (verdict, reponse) => {
    const x = await installation([livrable('L', { nom: 'Key visual — Ghana · Orvelle', version: 1,
      versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z' }], vignette: 'assets/review/livrables/L-v1.jpg' })]);
    /* Le nom tel que KV.titre le donne : le tiret et le point médian tenus au mot qui les suit. */
    x.s.ctx.KV = { ...x.s.ctx.KV, titre: l => l.nom.replace(/ — /g, ' —\u00a0').replace(/ · /g, ' ·\u00a0') };
    let lacher = null;
    const nav = navigateur(x.s, { reponse: chemin => /originaux\//.test(chemin)
      ? new Promise(r => { lacher = () => r({ ok: true, json: () => Promise.resolve({ ok: true }) }); }) : null });
    const durees = [];
    x.s.ctx.AVIS.poser = (m, ton, duree) => { nav.faits.push(m); nav.tons.push(ton); durees.push(duree); };
    let issue = null;
    x.IMAGE.importer(x.l, (fiche, i) => { issue = i; }, 'asset', undefined, true);
    nav.choisir({ name: 'spot-kv-gh.mp4', type: 'video/mp4', size: 12 * Mo });
    cliquer(bouton(x.s.dernier(), reponse));
    for (let i = 0; i < 10 && !lacher; i++) await attendre();
    assert.ok(lacher, 'le film part');
    assert.deepEqual(copie(x.IMAGE.enRoute({ id: 'L' })), { nom: 'spot-kv-gh.mp4', envoi: true },
      'l’écran qui juge la pièce sait qu’un fichier est en route, même s’il en tient une autre copie');
    if (verdict) Object.assign(x.l.versions[0], { verdict, juge_le: '2026-11-04T08:00:00.000Z' });
    lacher();
    for (let i = 0; i < 10 && !issue; i++) await attendre();
    assert.equal(x.IMAGE.enRoute(x.l), null, 'arrivé, il n’est plus en route');
    return { ...x, nav, issue, durees };
  };
  const film = /^assets\/review\/originaux\/L-f-[a-z0-9]+\.mp4$/;
  /* « Remplacer le visuel de la V1 », puis la V1 validée pendant l'envoi. */
  const validee = await avec('approuve', 'Remplacer le visuel de la\u00a0V1');
  assert.deepEqual([validee.l.vignette, validee.l.review, validee.l.versions.length], ['assets/review/livrables/L-v1.jpg', undefined, 1],
    'le visuel validé ne change pas, et aucune V2 ne s’ouvre');
  assert.equal(validee.s.ctx.VERSIONS.visuelDe(validee.l, 1).vignette, 'assets/review/livrables/L-v1.jpg', 'la V1 montre ce qui a été validé');
  assert.match(validee.l.fichiers.at(-1).emplacement, film);
  assert.equal(validee.issue.geste, 'joindre');
  /* L'avis reste jusqu'à ce qu'on le ferme, et peut se lire ailleurs : il nomme la pièce. */
  assert.equal(plat(validee.nav.faits.pop()), 'La V1 de Key visual — Ghana · Orvelle a été validée pendant l\'envoi : « spot-kv-gh.mp4 » y est joint, sans changer son visuel.');
  assert.deepEqual([validee.nav.tons.pop(), validee.durees.pop()], ['neutre', 0], 'l’avis reste jusqu’à ce qu’on le ferme');
  /* « Déposer comme V2 », puis la V1 validée : la pièce validée ne se rouvre pas d'elle-même. */
  const rouverte = await avec('approuve', 'Déposer comme\u00a0V2');
  assert.deepEqual([rouverte.l.review, rouverte.l.versions.length, rouverte.issue.geste], [undefined, 1, 'joindre']);
  /* Des modifs demandées pendant l'envoi : le film devient la V2, la V1 garde son visuel. */
  const modifs = await avec('retour', 'Remplacer le visuel de la\u00a0V1');
  assert.deepEqual([modifs.l.version, modifs.l.versions.length, modifs.issue.version], [2, 2, 2]);
  assert.match(modifs.l.review, film);
  assert.equal(modifs.s.ctx.VERSIONS.visuelDe(modifs.l, 1).vignette, 'assets/review/livrables/L-v1.jpg');
  assert.equal(plat(modifs.nav.faits.pop()), 'La V1 de Key visual — Ghana · Orvelle a reçu « Modifs demandées » pendant l\'envoi : '
    + '« spot-kv-gh.mp4 » devient la V2. La V1 garde son visuel.');
  /* Rien n'a changé pendant l'envoi : la réponse donnée vaut. */
  const tel = await avec(null, 'Remplacer le visuel de la\u00a0V1');
  assert.match(tel.l.review, film);
  const brut = tel.nav.faits.at(-1);
  assert.ok(brut.includes(' de Key visual\u00a0— Ghana\u00a0· Orvelle,'),
    'le nom de la pièce passe à la ligne après le tiret et le point médian, jamais avant : ' + JSON.stringify(brut));
  assert.match(plat(tel.nav.faits.pop()), /^« spot-kv-gh\.mp4 » remplace le visuel de la V1 de Key visual — Ghana · Orvelle, toujours en attente de décision\.$/);
});

/* La pièce occupée et l'envoi binaire : tant qu'un original part au
 * serveur, ce qui peut durer des minutes pour un film, la pièce n'accepte
 * pas un second fichier, et le refus dit que le premier est en route. Elle se
 * libère quelle que soit la réponse : reçu, arrivé en partie (400
 * TAILLE_DIFFERENTE), droit refusé (403 ROLE_REFUSED), relais coupé au bout
 * d'une minute. */
test('une pièce reste occupée tant que son original part, et se libère quelle que soit la réponse', async () => {
  const cas = {
    recu: () => ({ ok: true, json: () => Promise.resolve({ ok: true }) }),
    tronque: () => ({ ok: false, status: 400,
      json: () => Promise.resolve({ ok: false, code: 'TAILLE_DIFFERENTE', octets_recus: 16 * Mo, octets_annonces: 40 * Mo }) }),
    role: () => ({ ok: false, status: 403,
      json: () => Promise.resolve({ code: 'ROLE_REFUSED', quoi: 'L’enregistrement dans La Barre est pris en charge par votre équipe.' }) }),
    relais: () => ({ ok: false, status: 503, json: () => Promise.reject(new Error('html')) }),
  };
  for (const [nom, reponse] of Object.entries(cas)) {
    const { s, l, IMAGE } = await installation();
    let t = Date.parse('2026-11-10T09:00:00.000Z');
    s.ctx.Date = class extends Date { static now() { return t; } };
    let lacher = null;
    const nav = navigateur(s, { reponse: chemin => /originaux\//.test(chemin)
      ? new Promise(r => { lacher = () => { if (nom === 'relais') t += 60500; r(reponse()); }; }) : null });
    let film = 'jamais';
    IMAGE.accueillir(l, { name: 'spot-40.mov', type: 'video/quicktime', size: 40 * Mo }, x => { film = x; });
    await attendre();
    assert.ok(lacher, nom + ' : le film part');
    let second = 'jamais';
    IMAGE.accueillir(l, { name: 'kv.jpg', type: 'image/jpeg', size: Mo }, x => { second = x; });
    assert.equal(second, false, nom + ' : la pièce est occupée');
    assert.equal(plat(s.refus.pop()), 'Un fichier est encore en route vers Affiche lancement : posez « kv.jpg » quand il sera au dossier.');
    lacher();
    for (let i = 0; i < 10 && film === 'jamais'; i++) await attendre();
    assert.equal(!!film, nom !== 'role', nom + ' : le film a sa réponse');
    s.refus.length = 0;
    let suivant = null;
    IMAGE.accueillir(l, { name: 'kv.jpg', type: 'image/jpeg', size: Mo }, x => { suivant = x; }, true);
    for (let i = 0; i < 10 && suivant === null; i++) await attendre();
    assert.ok(suivant, nom + ' : la pièce reçoit le fichier suivant');
    assert.deepEqual(s.refus, [], nom);
    assert.equal(nav.envois.filter(e => /originaux\//.test(e.chemin)).length, 1, nom + ' : le film est parti une fois');
  }
});

/* Un lot qui vise deux fois la même pièce : le second fichier attend que le
 * premier soit au dossier, sans se refuser lui-même. Un lot qui croise un
 * envoi en cours sur une pièce : ce fichier-là est refusé, et le bilan en
 * garde la raison. */
test('un lot attend son tour sur une pièce, et garde la raison d’un refus croisé avec un envoi en cours', async () => {
  const { s, p, IMAGE } = await installation([livrable('L', { nom: 'KV GH', version: 1, versions: [] }),
    livrable('M', { nom: 'Post social GH', version: 1, versions: [] })]);
  const [l, m] = p.livrables;
  const attente = [];
  const nav = navigateur(s, { reponse: chemin => /originaux\/.*\.mov$/.test(chemin)
    ? new Promise(r => attente.push(() => r({ ok: true, json: () => Promise.resolve({ ok: true }) }))) : null });
  let bilan = null;
  IMAGE.poserLot([{ f: { name: 'spot.mov', type: 'video/quicktime', size: 30 * Mo }, l },
    { f: { name: 'Maquette-print-GH.pdf', type: 'application/pdf', size: Mo }, l }], b => { bilan = b; });
  await attendre();
  assert.equal(attente.length, 1, 'le film part');
  assert.deepEqual(nav.envois.map(e => extensionDe(e.chemin)), ['mov'], 'le PDF de la même pièce attend son tour');
  /* Pendant ce temps, un autre lot vise la pièce occupée, et une autre. */
  let croise = null;
  IMAGE.poserLot([{ f: { name: 'kv-gh-v2.jpg', type: 'image/jpeg', size: Mo }, l },
    { f: { name: 'post-gh.jpg', type: 'image/jpeg', size: Mo }, l: m }], b => { croise = b; });
  for (let i = 0; i < 10 && !croise; i++) await attendre();
  assert.deepEqual([croise.faits, croise.refuses], [1, 1]);
  /* Une phrase par ligne. */
  assert.equal(plat(nav.faits.pop()), '1 fichier est au dossier, 1 a été refusé — il reste à poser.\n'
    + 'Un fichier est encore en route vers KV GH : posez « kv-gh-v2.jpg » quand il sera au dossier.\n'
    + '« post-gh.jpg » devient le visuel de Post social GH.');
  attente.shift()();
  for (let i = 0; i < 10 && !bilan; i++) await attendre();
  assert.deepEqual([bilan.faits, bilan.refuses], [2, 0], 'le PDF passe après le film, sans refus');
  /* Parti de la planche, le lot nomme la pièce de chaque fichier, le PDF compris. */
  assert.equal(plat(nav.faits.pop()), '2 fichiers sont au dossier.\n« spot.mov » devient le visuel de KV GH ; « Maquette-print-GH.pdf » va au dossier de KV GH.');
  assert.deepEqual(copie(l.fichiers.map(f => f.nom)), ['spot.mov', 'Maquette-print-GH.pdf']);
});

/* Une photo dont le rendu HD pèse 2 Mo ou plus : l'avis d'attente laisse la
 * place à la progression de ce rendu, un seul avis à la fois, et la pièce
 * reste occupée jusqu'à sa réception. */
test('le rendu HD lourd d’une photo se suit par sa progression, et la pièce reste occupée jusqu’à sa réception', async () => {
  const { s, l, IMAGE } = await installation();
  let lacher = null;
  const nav = navigateur(s, { octets: largeur => largeur > 900 ? 3 * Mo : 200 * 1024,
    reponse: chemin => /-hd\.jpg$/.test(chemin)
      ? new Promise(r => { lacher = () => r({ ok: true, json: () => Promise.resolve({ ok: true }) }); }) : null });
  const attentes = [], suivis = [], affiches = new Set();
  s.ctx.AVIS.attente = t => { const n = { t }; attentes.push(t); affiches.add(n); return n; };
  s.ctx.AVIS.suivi = t => { const n = { t, querySelector: () => null }; suivis.push(t); affiches.add(n); return n; };
  s.ctx.AVIS.retirer = n => affiches.delete(n);
  let fini = null;
  IMAGE.accueillir(l, { name: 'kv.jpg', type: 'image/jpeg', size: 6 * Mo }, x => { fini = x; });
  for (let i = 0; i < 10 && !lacher; i++) await attendre();
  assert.ok(lacher, 'le rendu HD part');
  assert.deepEqual([attentes.map(plat), suivis.map(plat)],
    [['Préparation de « kv.jpg »…', 'Envoi de « kv.jpg »…'], ['Envoi de « kv.jpg » (3 Mo)…']]);
  assert.deepEqual([...affiches].map(n => plat(n.t)), ['Envoi de « kv.jpg » (3 Mo)…'], 'un seul avis à la fois : la progression');
  IMAGE.accueillir(l, { name: 'kv-bis.jpg', type: 'image/jpeg', size: Mo }, () => {});
  assert.equal(plat(s.refus.pop()), 'Un fichier est encore en route vers Affiche lancement : posez « kv-bis.jpg » quand il sera au dossier.');
  lacher();
  for (let i = 0; i < 10 && !fini; i++) await attendre();
  assert.ok(fini);
  assert.equal(affiches.size, 0, 'tout avis d’envoi est retiré à la réception');
  assert.deepEqual([l.vignette, l.hd], [nav.envois[0].chemin, nav.envois[1].chemin]);
});

/* Un lot dont un fichier n'est noté que par son nom : le bilan ne le compte
 * pas « au dossier », et ne se dit pas en vert, comme pour un dépôt seul. */
test('le bilan d’un lot compte à part ce qui est noté sans le fichier, sur un ton neutre', async () => {
  const { s, p, IMAGE } = await installation([livrable('L', { nom: 'KV GH', version: 1, versions: [] }),
    livrable('M', { nom: 'Post social GH', version: 1, versions: [] })]);
  const nav = navigateur(s);
  const [l, m] = p.livrables;
  const bilan = await new Promise(r => IMAGE.poserLot([
    { f: { name: 'kv-gh.jpg', type: 'image/jpeg', size: 2 * Mo }, l },
    { f: { name: 'post-social-gh-film.mp4', type: 'video/mp4', size: 250 * Mo }, l: m }], r));
  assert.deepEqual([bilan.faits, bilan.nonDeposes], [2, 1]);
  /* Le fichier noté par son nom dit sa pièce, et le plafond qui l'a arrêté. */
  assert.equal(plat(nav.faits.pop()), '1 fichier est au dossier.\n« kv-gh.jpg » devient le visuel de KV GH.\n'
    + '« post-social-gh-film.mp4 » (250 Mo, au-delà des 200 Mo acceptés ici) est noté au dossier de Post social GH, sans le fichier.');
  assert.equal(nav.tons.pop(), 'neutre');
  /* Tout déposé : le bilan reste en vert. */
  await new Promise(r => IMAGE.poserLot([{ f: { name: 'kv-gh-v2.jpg', type: 'image/jpeg', size: 2 * Mo }, l }], r));
  assert.equal(nav.tons.pop(), 'fait');
});

/* Un lot parti d'une pièce : le bilan nomme les pièces où ses fichiers sont
 * allés, et celles dont ils ont changé le visuel ou ouvert la version
 * suivante. Au-delà de trois pièces, il renvoie à la planche. */
test('le bilan d’un lot nomme les pièces où ses fichiers sont allés', async () => {
  const { s, p, IMAGE } = await installation([
    livrable('S', { nom: 'Story 9:16 — Ghana', version: 1, versions: [] }),
    livrable('A', { nom: 'Affiche 4×3 — Côte d’Ivoire', version: 1, versions: [] }),
    livrable('P', { nom: 'Post social 1:1 — Ghana', version: 1, versions: [] }),
    livrable('K', { nom: 'Key visual — Ghana', version: 1, vignette: 'assets/review/livrables/K-v1.jpg',
      versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'retour', juge_le: '2026-11-04T08:00:00.000Z' }] }),
    livrable('B', { nom: 'Bannière — Ghana', version: 1, versions: [] })]);
  const [S, A, P, K, B] = p.livrables;
  const nav = navigateur(s);
  const pdf = { name: 'Maquette-print-CI.pdf', type: 'application/pdf', size: Mo };
  /* Le PDF est parti sur l'affiche : le bilan le dit. */
  await new Promise(r => IMAGE.poserLot([{ f: pdf, l: A }], r, S));
  assert.equal(plat(nav.faits.pop()), '1 fichier est au dossier.\n« Maquette-print-CI.pdf » va au dossier d’Affiche 4×3 — Côte d’Ivoire.');
  /* Un visuel posé sur la pièce d'où part le lot, un autre ailleurs, une version suivante. */
  await new Promise(r => IMAGE.poserLot([
    { f: { name: 'story-gh.mp4', type: 'video/mp4', size: 3 * Mo }, l: S },
    { f: { name: 'post-gh.jpg', type: 'image/jpeg', size: Mo }, l: P },
    { f: { name: 'kv-gh-v2.jpg', type: 'image/jpeg', size: Mo }, l: K }], r, S));
  assert.equal(plat(nav.faits.pop()), '3 fichiers sont au dossier.\n« story-gh.mp4 » devient le visuel de Story 9:16 — Ghana.\n'
    + '« post-gh.jpg » devient le visuel de Post social 1:1 — Ghana.\n« kv-gh-v2.jpg » devient la V2 de Key visual — Ghana.');
  /* Quatre pièces : la planche les montre. */
  await new Promise(r => IMAGE.poserLot([
    { f: { name: 'story-gh-2.jpg', type: 'image/jpeg', size: Mo }, l: S },
    { f: { name: 'post-gh-2.jpg', type: 'image/jpeg', size: Mo }, l: P },
    { f: pdf, l: A },
    { f: { name: 'banniere-gh.jpg', type: 'image/jpeg', size: Mo }, l: B }], r, S));
  assert.match(plat(nav.faits.pop()), /^4 fichiers sont au dossier\.\n4 pièces changent : voyez la planche de livraison\.$/);
});

/* Deux variantes posées dans un même lot sur une pièce dont la V1 attend
 * sa décision avec son visuel : seule la dernière en reste le visuel. Le
 * bilan ne dit pas que la première « remplace » aussi le visuel. */
test('le bilan d’un lot ne dit remplaçant que le dernier de deux visuels posés sur la même pièce', async () => {
  const { s, l, IMAGE } = await installation([livrable('L', { nom: 'KV GH', version: 1,
    versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z' }], vignette: 'assets/review/livrables/L-v1.jpg' })]);
  const nav = navigateur(s);
  const bilan = await new Promise(r => IMAGE.poserLot([
    { f: { name: 'kv-gh-variante-A.jpg', type: 'image/jpeg', size: Mo }, l },
    { f: { name: 'kv-gh-variante-B.jpg', type: 'image/jpeg', size: Mo }, l }], r));
  assert.deepEqual([bilan.faits, bilan.remplaces], [2, 2]);
  assert.equal(plat(nav.faits.pop()), '2 fichiers sont au dossier.\n« kv-gh-variante-B.jpg » remplace le visuel de la V1 de KV GH, '
    + 'toujours en attente de décision ; « kv-gh-variante-A.jpg » reste parmi ses fichiers.');
  assert.equal(l.vignette, nav.envois.filter(e => !/-hd\.jpg$/.test(e.chemin)).at(-1).chemin, 'B est le visuel');
});

test('un PDF n’est rangé au BAT que si son nom le dit ; « Poser le BAT » le range toujours au BAT', async () => {
  const { s, l, IMAGE } = await installation();
  navigateur(s);
  const etage = async (name, type) => (await new Promise(r => IMAGE.accueillir(l, { name, type: 'application/pdf', size: Mo }, r, false, type))).type;
  /* Un fichier à la fois sur la même pièce : le suivant attend que le précédent soit au dossier. */
  const etages = [];
  for (const n of ['Maquette-print-GH.pdf', 'BAT-imprimeur.pdf', 'kv_bat_v2.pdf', 'BATv2.pdf', 'bon-a-tirer-GH.pdf', 'Bateau.pdf', 'combat.pdf']) etages.push(await etage(n));
  assert.deepEqual(etages, ['asset', 'bat', 'bat', 'bat', 'bat', 'asset', 'asset']);
  assert.equal(await etage('Maquette-print-GH.pdf', 'bat'), 'bat');
});

test('là où rien ne part, un lot de fichiers à déposer est refusé d’emblée ; un lot mêlé garde la raison du refus', async () => {
  const { s, l, IMAGE } = await installation();
  const nav = navigateur(s);
  s.ctx.DEPOT.estDemonstration = () => true;
  const arbitrages = [];
  s.ctx.VUE_LIVRAISON = { arbitrer: (...a) => arbitrages.push(a) };
  IMAGE.importer(l, () => {});
  nav.choisir({ name: 'kv.png', type: 'image/png', size: Mo }, { name: 'spot.mov', type: 'video/quicktime', size: Mo });
  assert.equal(arbitrages.length, 0, 'aucun appariement pour rien : le refus vient seul');
  assert.equal(s.refus.pop(), 'La démonstration n\'enregistre aucun fichier : ses visuels sont fictifs et rien ne part au serveur.');
  /* Un PDF y entre par son nom : le lot s'ouvre, et le bilan garde la raison du refus de la photo. */
  delete s.ctx.VUE_LIVRAISON;
  let fini = null;
  IMAGE.importer(l, x => { fini = x; });
  nav.choisir({ name: 'kv.png', type: 'image/png', size: Mo }, { name: 'maquette.pdf', type: 'application/pdf', size: Mo });
  for (let i = 0; i < 20 && fini === null; i++) await attendre();
  /* Le bilan dit d'abord que rien n'est enregistré, sur un ton neutre, puis
   * ce que chaque fichier serait devenu, et pourquoi la photo ne part pas. */
  assert.equal(plat(nav.faits.pop()), 'Démonstration : rien n\'est enregistré. « maquette.pdf » serait noté au dossier ; '
    + '« kv.png » ne se dépose pas ici, les visuels de la démonstration sont fictifs.');
  assert.equal(nav.tons.pop(), 'neutre');
  assert.equal(nav.envois.length, 0);
});

test('le panneau d’un lot posé depuis une pièce : ton neutre, le nom de la carte, deux fichiers pour la même pièce, une trace juste', async () => {
  const { s, p, l, IMAGE } = await installation([
    livrable('L', { nom: 'KV master commun Orvelle', version: 1, versions: [] }),
    livrable('G', { nom: 'KV GH Orvelle', version: 1, versions: [] })]);
  const g = p.livrables[1];
  const nav = navigateur(s);
  s.ctx.KV = { ...s.ctx.KV, titre: x => x.id === 'L' ? 'Key visual master · Orvelle' : x.nom };
  const bannieres = [], traces = [];
  s.ctx.UI = { banniere: (ton, texte) => { bannieres.push({ ton, texte }); return s.ctx.document.createElement('div'); } };
  s.ctx.DEPOT.tracer = (...a) => traces.push(a);
  await s.charger('vue-livraison');
  IMAGE.importer(l, () => {});
  nav.choisir({ name: 'kv-gh-variante-A.jpg', type: 'image/jpeg', size: Mo }, { name: 'kv-gh-variante-B.jpg', type: 'image/jpeg', size: Mo },
    { name: 'note-de-prod.docx', size: 2048 });
  const panneau = s.dernier();
  const tous = (n, f, o = []) => { if (f(n)) o.push(n); for (const e of n.childNodes || []) tous(e, f, o); return o; };
  const lignes = tous(panneau, n => /^arb-l /.test(n.className));
  assert.deepEqual(lignes.map(n => n.className), ['arb-l sur', 'arb-l hesite', 'arb-l reste'], 'ce qui reste sur la pièce n’est pas une erreur');
  assert.deepEqual(lignes.map(n => tous(n, e => e.className === 'arb-e')[0].textContent), [
    'reconnu',
    'même pièce que «\u00a0kv-gh-variante-A.jpg\u00a0»\u00a0: le dernier de la liste en devient le visuel, l\'autre reste dans ses fichiers',
    'ne ressemble à aucune autre pièce\u00a0: reste sur «\u00a0Key visual master\u00a0· Orvelle\u00a0»'],
    'les deux-points tiennent à ce qui les précède ; le nom de la pièce ne passe pas à la ligne avant son point médian (IMAGE.nomDe)');
  assert.deepEqual(tous(lignes[1], e => e.className === 'nom-cite').map(n => n.textContent), ['«\u00a0kv-gh-variante-A.jpg\u00a0»'],
    'le nom du fichier cité se tient d’un bloc, sans se couper sur un trait d’union ; celui d’une pièce, non');
  assert.deepEqual(bannieres.at(-1), { ton: '', texte: '1 fichier trouve sa case, 1 va sur une pièce qu\'un autre fichier du lot vise aussi, '
    + '1 ne ressemble à aucune autre pièce et reste sur «\u00a0Key visual master\u00a0· Orvelle\u00a0».  Rien n\'est posé tant que vous n\'avez pas validé\u00a0: '
    + 'un fichier rangé sur la mauvaise pièce peut partir à l\'impression.' });
  const options = tous(lignes[2], n => n.tagName === 'OPTION').map(n => n.textContent);
  assert.ok(options.includes('Key visual master\u00a0· Orvelle'), 'la liste nomme la pièce comme la carte et la bannière');
  cliquer(bouton(panneau, 'Poser ce qui est apparié'));
  for (let i = 0; i < 20 && !nav.faits.length; i++) await attendre();
  assert.deepEqual(traces.at(-1), ['fichier', 'livraison', 'P', '3 fichiers posés depuis la pièce «\u00a0Key visual master · Orvelle\u00a0»']);
  assert.equal(nav.faits.pop(), '3 fichiers sont au dossier.\n«\u00a0kv-gh-variante-B.jpg\u00a0» devient le visuel de KV GH Orvelle\u00a0; '
    + '«\u00a0kv-gh-variante-A.jpg\u00a0» reste parmi ses fichiers.', 'le point-virgule tient à ce qui le précède');
  assert.deepEqual(copie(g.fichiers.map(f => f.nom)), ['kv-gh-variante-A.jpg', 'kv-gh-variante-B.jpg'], 'rien n’est perdu');
  /* Sur une version validée, aucun des deux ne devient le visuel : le panneau ne l'annonce pas. */
  const validee = await installation([
    livrable('L', { nom: 'KV master commun Orvelle', version: 1, versions: [] }),
    livrable('G', { nom: 'KV GH Orvelle', version: 1, vignette: 'assets/review/livrables/G-v1.jpg',
      versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'approuve', juge_le: '2026-11-04T08:00:00.000Z' }] })]);
  navigateur(validee.s);
  validee.s.ctx.UI = { banniere: () => validee.s.ctx.document.createElement('div') };
  await validee.s.charger('vue-livraison');
  validee.s.ctx.VUE_LIVRAISON.arbitrer(validee.p, validee.p.livrables, [{ name: 'kv-gh-variante-A.jpg', size: 10 }, { name: 'kv-gh-variante-B.jpg', size: 10 }],
    () => {}, null, validee.l);
  const doublon = tous(validee.s.dernier(), n => /^arb-l /.test(n.className))[1];
  assert.equal(tous(doublon, e => e.className === 'arb-e')[0].textContent,
    'même pièce que «\u00a0kv-gh-variante-A.jpg\u00a0»\u00a0; sa\u00a0V1 est validée\u00a0: tous deux y sont joints, sans changer son visuel',
    '« sa V1 » : la version de la pièce, pas celle du fichier');
  /* Un visuel sûr de sa pièce, dont la V1 attend sa décision avec le sien : la ligne dit qu'il le remplacera. */
  const attente = await installation([
    livrable('L', { nom: 'KV master commun Orvelle', version: 1, versions: [] }),
    livrable('G', { nom: 'Key visual — Ghana', version: 1, vignette: 'assets/review/livrables/G-v1.jpg',
      versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z' }] })]);
  navigateur(attente.s);
  attente.s.ctx.UI = { banniere: () => attente.s.ctx.document.createElement('div') };
  await attente.s.charger('vue-livraison');
  const G1 = attente.p.livrables[1];
  attente.s.ctx.IMAGE.apparier = () => [{ f: { name: 'KV-GH-Orvelle-V2.jpg', size: 10 }, l: G1, etat: 'sur', score: 1, autres: [{ l: G1, s: 1 }] }];
  attente.s.ctx.VUE_LIVRAISON.arbitrer(attente.p, attente.p.livrables, [{ name: 'KV-GH-Orvelle-V2.jpg', size: 10 }], () => {}, null, attente.l);
  const sure = tous(attente.s.dernier(), n => /^arb-l /.test(n.className))[0];
  assert.equal(tous(sure, e => e.className === 'arb-e')[0].textContent,
    'reconnu\u00a0: remplacera le visuel de la\u00a0V1, en attente de décision');
  /* Deux visuels du lot vont sur cette même pièce : le premier ne s'annonce
   * pas remplaçant, puisque le dernier de la liste le remplacera ; et dans
   * l'autre ordre, c'est le reconnu, dernier, qui s'annonce. */
  const A = { name: 'KV-GH-Orvelle-V2-A.jpg', size: 10 }, B = { name: 'KV-GH-Orvelle-V2-B.jpg', size: 10 };
  const issues = ordre => {
    attente.s.ctx.IMAGE.apparier = () => ordre.map(f => f === A
      ? { f, l: G1, etat: 'sur', score: 1, autres: [{ l: G1, s: 1 }] }
      : { f, l: G1, etat: 'hesite', score: 0.9, autres: [{ l: G1, s: 0.9 }] });
    attente.s.ctx.VUE_LIVRAISON.arbitrer(attente.p, attente.p.livrables, ordre, () => {}, null, attente.l);
    return tous(attente.s.dernier(), n => /^arb-l /.test(n.className)).map(n => tous(n, e => e.className === 'arb-e')[0].textContent);
  };
  assert.deepEqual(issues([A, B]), ['reconnu', 'même pièce que «\u00a0KV-GH-Orvelle-V2-A.jpg\u00a0»\u00a0: le dernier de la liste remplacera '
    + 'le visuel de sa\u00a0V1, en attente de décision\u00a0; l\'autre reste dans ses fichiers']);
  assert.equal(issues([B, A])[1], 'reconnu\u00a0: remplacera le visuel de la\u00a0V1, en attente de décision');
  /* Un KV et sa maquette en PDF sur la même pièce, c'est le cas normal : le PDF
   * ne peut pas devenir le visuel, et garde sa vraie hésitation. */
  const maquette = await installation([livrable('G', { nom: 'Key visual — Ghana' }), livrable('S', { nom: 'Post social 1:1 — Ghana' })]);
  navigateur(maquette.s);
  const bannieres3 = [];
  maquette.s.ctx.UI = { banniere: (ton, texte) => { bannieres3.push(texte); return maquette.s.ctx.document.createElement('div'); } };
  await maquette.s.charger('vue-livraison');
  const [G, S] = maquette.p.livrables;
  const kv = { name: 'KV-GH-Orvelle-V2.jpg', size: 10 }, pdf = { name: 'Maquette-print-GH.pdf', size: 10 };
  maquette.s.ctx.IMAGE.apparier = () => [{ f: kv, l: G, etat: 'sur', score: 1, autres: [{ l: G, s: 1 }] },
    { f: pdf, l: G, etat: 'hesite', score: 0.53, autres: [{ l: G, s: 0.53 }, { l: S, s: 0.46 }] }];
  maquette.s.ctx.VUE_LIVRAISON.arbitrer(maquette.p, maquette.p.livrables, [kv, pdf], () => {}, null, G);
  const lignesPdf = tous(maquette.s.dernier(), n => /^arb-l /.test(n.className));
  assert.deepEqual(lignesPdf.map(n => [n.className, tous(n, e => e.className === 'arb-e')[0].textContent]),
    [['arb-l sur', 'reconnu'], ['arb-l hesite', 'deux cases se valent — tranchez']]);
  assert.match(bannieres3.at(-1), /^1 fichier trouve sa case, 1 hésite entre deux — le nom ne suffit pas à trancher\./);
  /* Depuis la planche, sans pièce d'origine : ce qui ne correspond à rien reste dehors, en rouge, et les accords suivent. */
  const planche = await installation([livrable('M', { nom: 'Affiche GH' }), livrable('N', { nom: 'Affiche CI' })]);
  const bannieres2 = [], traces2 = [];
  planche.s.ctx.UI = { banniere: (ton, texte) => { bannieres2.push({ ton, texte }); return planche.s.ctx.document.createElement('div'); } };
  planche.s.ctx.DEPOT.tracer = (...a) => traces2.push(a);
  await planche.s.charger('vue-livraison');
  planche.s.ctx.VUE_LIVRAISON.arbitrer(planche.p, planche.p.livrables, [{ name: 'affiche.jpg', size: 10 }, { name: 'zzz.ai', size: 10 }], () => {});
  assert.deepEqual(bannieres2.at(-1).ton, 'rouge');
  assert.match(bannieres2.at(-1).texte, /^0 fichier trouve sa case, 1 hésite entre deux — le nom ne suffit pas à trancher, 1 ne correspond à rien et restera dehors\./);
});

test('hors d’une pièce, un rendu HD qui n’arrive pas est dit', async () => {
  const { s, p } = await installation();
  const nav = navigateur(s, { reponse: chemin => /-hd\.jpg$/.test(chemin) ? { ok: false, status: 503, json: () => Promise.reject(new Error('html')) } : null });
  const piste = { id: 'PI-1', titre: 'Piste' };
  p.sections = { pistes: [piste] };
  cliquer(s.ctx.IMAGE.bouton(piste, () => {}));
  nav.choisir({ name: 'piste.png', type: 'image/png', size: 5 * Mo });
  await attendre();
  assert.deepEqual([piste.vignette, piste.hd], [nav.envois[0].chemin, undefined]);
  assert.equal(plat(nav.faits.pop()), 'Le visuel est posé.  Seul l\'aperçu a pu partir : déposez le fichier de nouveau pour le voir en haute définition.');
});

/* Hors d'une pièce, un GIF devient encore une image fixe (S5b le gardera
 * animé) : l'avis le dit à celui qui le pose, comme sur une pièce. */
test('hors d’une pièce, un GIF posé en image fixe le dit', async () => {
  const { s, p } = await installation();
  const nav = navigateur(s);
  const piste = { id: 'PI-1', titre: 'Piste' };
  p.sections = { pistes: [piste] };
  cliquer(s.ctx.IMAGE.bouton(piste, () => {}));
  nav.choisir({ name: 'piste-anim.gif', type: 'image/gif', size: 3 * Mo });
  await attendre();
  assert.match(piste.vignette, /^assets\/review\/vignettes\/vig-[a-z0-9]+\.jpg$/);
  assert.equal(plat(nav.faits.pop()), '« piste-anim.gif » est posé en image fixe : seule sa première image est gardée, sans l\'animation.');
  assert.equal(nav.tons.pop(), 'neutre');
  /* Une photo ne dit rien de tel. */
  cliquer(s.ctx.IMAGE.bouton(piste, () => {}));
  nav.choisir({ name: 'piste.png', type: 'image/png', size: 3 * Mo });
  await attendre();
  assert.equal(nav.faits.length, 0);
});

/* La présentation partagée : la phrase du PowerPoint ne nomme l'iMac que sur
 * le poste de l'agence, comme l'avis de l'export. */
test('le bloc de partage ne parle de l’iMac, pour le PowerPoint et le PDF, que sur le poste de l’agence', async () => {
  const { s, p } = await installation();
  await s.charger('partage');
  s.ctx.COMPILATEUR = { DOCS: new Proxy({}, { get: (o, k) => ({ nom: String(k) }) }) };
  const phrase = () => {
    const t = s.ctx.PARTAGE.bloc(p, () => {}).textContent;
    return t.slice(t.indexOf('Le PowerPoint'));
  };
  s.ctx.DISQUE = { local: false };
  assert.equal(phrase(), 'Le PowerPoint sort les mêmes diapositives en objets éditables, avec les visuels en haute définition déposés dans La Barre, et l\'aperçu des plus anciens.');
  /* La ligne du PDF, juste à côté, ne nomme pas l'iMac non plus en ligne. */
  const enLigne = s.ctx.PARTAGE.bloc(p, () => {}).textContent;
  assert.ok(enLigne.includes('Le PDF se génère sur le poste de l\'agence.'), enLigne);
  assert.doesNotMatch(enLigne, /iMac|LA BARRE/);
  s.ctx.DISQUE = { local: true };
  assert.equal(phrase(), 'Le PowerPoint sort les mêmes diapositives en objets éditables, avec les images originales du disque de l\'iMac.');
});

/* Une validation retirée pendant l'envoi d'un fichier qu'on avait choisi
 * de joindre à la V1 validée : il reste joint, photo, film ou GIF, et ne
 * devient pas le visuel de la V1 redevenue en attente. Joindre ne change
 * aucun visuel : la réponse donnée ne va contre aucune décision. */
test('une validation retirée pendant l’envoi : le fichier qu’on joignait reste joint, photo, film ou GIF', async () => {
  for (const f of [{ name: 'kv-gh-retouche.jpg', type: 'image/jpeg', size: 3 * Mo },
    { name: 'spot-kv-gh.mp4', type: 'video/mp4', size: 12 * Mo },
    { name: 'kv-gh-anime.gif', type: 'image/gif', size: 3 * Mo }]) {
    const x = await installation([livrable('L', { nom: 'Key visual — Ghana · Orvelle', version: 1, vignette: 'assets/review/livrables/L-v1.jpg',
      versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'approuve', juge_le: '2026-11-04T08:00:00.000Z' }] })]);
    let lacher = null;
    const nav = navigateur(x.s, { reponse: () => lacher ? null
      : new Promise(r => { lacher = () => r({ ok: true, json: () => Promise.resolve({ ok: true }) }); }) });
    const durees = [];
    x.s.ctx.AVIS.poser = (m, ton, duree) => { nav.faits.push(m); nav.tons.push(ton); durees.push(duree); };
    let issue = null;
    x.IMAGE.importer(x.l, (fiche, i) => { issue = i; }, 'asset', undefined, true);
    nav.choisir(f);
    cliquer(bouton(x.s.dernier(), 'Joindre à la V1 sans changer son visuel'));
    for (let i = 0; i < 20 && !lacher; i++) await attendre();
    assert.ok(lacher, f.name + ' part');
    delete x.l.versions[0].verdict;
    delete x.l.versions[0].juge_le;
    lacher();
    for (let i = 0; i < 20 && !issue; i++) await attendre();
    assert.equal(issue.geste, 'joindre', f.name);
    assert.deepEqual([x.l.vignette, x.l.review, x.l.hd], ['assets/review/livrables/L-v1.jpg', undefined, undefined],
      f.name + ' : le visuel de la V1 ne change pas');
    assert.equal(nav.envois.length, 1, f.name + ' : un seul envoi, ni affiche ni image fixe');
    assert.equal(x.l.fichiers.at(-1).emplacement, nav.envois[0].chemin, f.name + ' : il est joint');
    assert.equal(plat(nav.faits.pop()), 'La décision de la V1 de Key visual — Ghana · Orvelle a été retirée pendant l\'envoi : « '
      + f.name + ' » y est joint, sans changer son visuel.', f.name);
    assert.equal(durees.pop(), 0, f.name + ' : l’avis reste jusqu’à ce qu’on le ferme');
  }
});

/* La version validée pendant l'envoi d'un GIF qui devait remplacer son
 * visuel : à l'arrivée, il est joint, et son image fixe ne part pas pour
 * rien (elle restait orpheline sous livrables/). Sans décision prise
 * pendant l'envoi, elle part, et devient la vignette. */
test('une version validée pendant l’envoi d’un GIF : son image fixe ne part pas pour rien', async () => {
  const essai = async verdict => {
    const x = await installation([livrable('L', { nom: 'Post social 1:1 — Côte d’Ivoire', version: 1, vignette: 'assets/review/livrables/L-v1.jpg',
      versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z' }] })]);
    let lacher = null;
    const nav = navigateur(x.s, { reponse: chemin => /originaux\//.test(chemin)
      ? new Promise(r => { lacher = () => r({ ok: true, json: () => Promise.resolve({ ok: true }) }); }) : null });
    let issue = null;
    x.IMAGE.importer(x.l, (fiche, i) => { issue = i; }, 'asset', undefined, true);
    nav.choisir({ name: 'post-social-CI-anime.gif', type: 'image/gif', size: 3 * Mo });
    cliquer(bouton(x.s.dernier(), 'Remplacer le visuel de la V1'));
    for (let i = 0; i < 20 && !lacher; i++) await attendre();
    if (verdict) Object.assign(x.l.versions[0], { verdict, juge_le: '2026-11-04T08:00:00.000Z' });
    lacher();
    for (let i = 0; i < 20 && !issue; i++) await attendre();
    return { ...x, nav, issue };
  };
  const validee = await essai('approuve');
  assert.equal(validee.issue.geste, 'joindre');
  assert.deepEqual(validee.nav.envois.map(e => extensionDe(e.chemin)), ['gif'], 'seul le GIF part');
  assert.deepEqual([validee.l.vignette, validee.l.review], ['assets/review/livrables/L-v1.jpg', undefined]);
  const tel = await essai(null);
  assert.equal(tel.issue.geste, 'remplacer');
  assert.deepEqual(tel.nav.envois.map(e => extensionDe(e.chemin)), ['gif', 'jpg'], 'l’image fixe part après le GIF');
  assert.deepEqual([tel.l.vignette, tel.l.review], [tel.nav.envois[1].chemin, tel.nav.envois[0].chemin]);
});

/* Un lot lâché sur la planche : le bilan nomme la pièce des fichiers joints
 * à une version validée, du BAT déposé (non signé) et de ce qui n'est noté
 * que par son nom, avec le plafond qui l'a arrêté. Il reste jusqu'à ce
 * qu'on le ferme, une phrase par ligne, qu'il soit vert ou neutre. */
test('parti de la planche, le bilan nomme la pièce de chaque fichier, et reste jusqu’à ce qu’on le ferme', async () => {
  const { s, p, IMAGE } = await installation([
    livrable('K', { nom: 'Key visual — Ghana · Orvelle', version: 1, vignette: 'assets/review/livrables/K-v1.jpg',
      versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z', verdict: 'approuve', juge_le: '2026-11-04T08:00:00.000Z' }] }),
    livrable('A', { nom: 'Affiche 4×3 — Côte d’Ivoire', version: 1, versions: [] }),
    livrable('S', { nom: 'Story 9:16 — Ghana', version: 1, versions: [] })]);
  const [K, A, S] = p.livrables;
  const nav = navigateur(s);
  const formes = [];
  s.ctx.AVIS.poser = (m, ton, duree, classe) => { nav.faits.push(m); nav.tons.push(ton); formes.push([duree, classe]); };
  s.ctx.AVIS.fait = (m, duree, classe) => { nav.faits.push(m); nav.tons.push('fait'); formes.push([duree, classe]); };
  const bilan = await new Promise(r => IMAGE.poserLot([
    { f: { name: 'kv-gh-a.jpg', type: 'image/jpeg', size: Mo }, l: K },
    { f: { name: 'kv-gh-b.jpg', type: 'image/jpeg', size: Mo }, l: K },
    { f: { name: 'BAT-affiche-4x3-CI.pdf', type: 'application/pdf', size: Mo }, l: A },
    { f: { name: 'story-9x16-GH.mp4', type: 'video/mp4', size: 250 * Mo }, l: S }], r));
  assert.deepEqual([bilan.faits, bilan.joints, bilan.nonDeposes], [4, 2, 1]);
  assert.equal(plat(nav.faits.pop()), '3 fichiers sont au dossier.\n'
    + '« kv-gh-a.jpg », « kv-gh-b.jpg » sont joints à la V1 validée de Key visual — Ghana · Orvelle, sans en changer le visuel.\n'
    + '« BAT-affiche-4x3-CI.pdf » va au BAT d’Affiche 4×3 — Côte d’Ivoire, non signé.\n'
    + '« story-9x16-GH.mp4 » (250 Mo, au-delà des 200 Mo acceptés ici) est noté au dossier de Story 9:16 — Ghana, sans le fichier.');
  assert.deepEqual([nav.tons.pop(), ...formes.pop()], ['neutre', 0, 'bilan'], 'il reste, une phrase par ligne');
  assert.deepEqual([A.fichiers.at(-1).type, A.fichiers.at(-1).signataire], ['bat', null]);
  /* Tout déposé : en vert, et il reste aussi. */
  await new Promise(r => IMAGE.poserLot([{ f: { name: 'story-gh.jpg', type: 'image/jpeg', size: Mo }, l: S },
    { f: { name: 'kv-gh-c.jpg', type: 'image/jpeg', size: Mo }, l: K }], r));
  assert.deepEqual([nav.tons.pop(), ...formes.pop()], ['fait', 0, 'bilan']);
});

/* Une version jugée pendant l'envoi d'un fichier du lot : le bilan le dit,
 * pièce nommée, avec ce que le fichier en a suivi, comme l'avis d'un dépôt
 * seul ; le fichier ne se redit pas parmi les visuels remplacés. */
test('le bilan d’un lot dit la version jugée pendant l’envoi, et ce que le fichier en a suivi', async () => {
  const { s, l, IMAGE } = await installation([livrable('L', { nom: 'Key visual — Ghana · Orvelle', version: 1,
    versions: [{ n: 1, soumis_le: '2026-11-03T08:00:00.000Z' }], vignette: 'assets/review/livrables/L-v1.jpg' })]);
  let lacher = null;
  const nav = navigateur(s, { reponse: chemin => /originaux\/.*\.mp4$/.test(chemin)
    ? new Promise(r => { lacher = () => r({ ok: true, json: () => Promise.resolve({ ok: true }) }); }) : null });
  let bilan = null;
  IMAGE.poserLot([{ f: { name: 'spot-kv-gh.mp4', type: 'video/mp4', size: 12 * Mo }, l },
    { f: { name: 'Maquette-print-GH.pdf', type: 'application/pdf', size: Mo }, l }], b => { bilan = b; });
  for (let i = 0; i < 20 && !lacher; i++) await attendre();
  assert.ok(lacher, 'le film part');
  Object.assign(l.versions[0], { verdict: 'approuve', juge_le: '2026-11-04T08:00:00.000Z' });
  lacher();
  for (let i = 0; i < 20 && !bilan; i++) await attendre();
  assert.deepEqual([bilan.faits, bilan.remplaces], [2, 0]);
  assert.deepEqual([l.vignette, l.review], ['assets/review/livrables/L-v1.jpg', undefined], 'la V1 validée garde son visuel');
  assert.equal(plat(nav.faits.pop()), '2 fichiers sont au dossier.\n« Maquette-print-GH.pdf » va au dossier de Key visual — Ghana · Orvelle.\n'
    + 'La V1 de Key visual — Ghana · Orvelle a été validée pendant l\'envoi : « spot-kv-gh.mp4 » y est joint, sans changer son visuel.');
});

/* Sur la planche et les listes, l'affiche d'un film et l'image fixe d'un
 * GIF se lisaient comme des photos : une pastille dit ce qu'elles sont, sans
 * retirer la vignette. Pas en miniature. */
test('sur une liste, l’image fixe d’un film ou d’un GIF dit ce qu’elle est', async () => {
  const { IMAGE } = await installation();
  const pastille = (o, taille) => IMAGE.vignette(o, taille, null).childNodes
    .filter(c => c.className === 'v-genre').map(c => c.textContent);
  assert.deepEqual(pastille({ vignette: 'assets/review/livrables/a.jpg', review: 'assets/review/originaux/a.mp4' }, 'planche'), ['Film']);
  assert.deepEqual(pastille({ vignette: 'assets/review/livrables/a.jpg', review: 'assets/review/originaux/a.gif',
    original: 'assets/review/originaux/a.gif' }, 'carte'), ['GIF animé']);
  assert.deepEqual(pastille({ vignette: 'assets/review/originaux/a.gif', original: 'assets/review/originaux/a.gif' }, 'planche'), ['GIF animé']);
  assert.deepEqual(pastille({ vignette: 'assets/review/livrables/a.jpg', hd: 'assets/review/livrables/a-hd.jpg' }, 'planche'), [], 'une photo, rien');
  assert.deepEqual(pastille({ vignette: 'assets/review/livrables/a.jpg', review: 'assets/review/originaux/a.mp4' }, 'mini'), [], 'pas en miniature');
  const film = IMAGE.vignette({ vignette: 'assets/review/livrables/a.jpg', review: 'assets/review/originaux/a.mp4' }, 'planche');
  assert.equal(film.childNodes[0].getAttribute('src'), 'assets/review/livrables/a.jpg', 'la vignette reste');
});
