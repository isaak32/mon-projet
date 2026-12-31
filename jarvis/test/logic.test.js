const test = require('node:test');
const assert = require('node:assert');
const { chooseDisplay, chooseWindowDisplay } = require('../lib/screen');
const { parseName } = require('../lib/frontmost');
const A = require('../lib/activity');
const config = require('../config.json');
const MIN = 60000;

test("écran : le plus haut, jamais celui du Mac s'il y a le choix", () => {
  const mac = { id: 1, internal: true, bounds: { x: 0, y: -2000 } }, bas = { id: 2, internal: false, bounds: { x: 1500, y: 0 } }, haut = { id: 3, internal: false, bounds: { x: 0, y: -1080 } };
  assert.equal(chooseDisplay([mac, bas, haut]).id, 3);
  assert.equal(chooseDisplay([mac, bas, haut], 2).id, 2);
  assert.equal(chooseDisplay([mac, bas], 3).id, 2);
  assert.equal(chooseDisplay([mac]).id, 1);
  assert.equal(chooseWindowDisplay([mac, bas, haut], haut).id, 2);
  assert.equal(chooseWindowDisplay([mac, haut], haut).id, 1);
  assert.equal(chooseWindowDisplay([haut], haut).id, 3);
});
test('activité : les absences ne comptent pas', () => {
  const s = [];
  for (let t = 0; t <= 60000; t += 5000) A.addSample(s, 'TradingView', t);
  A.addSample(s, 'Discord', 65000);
  A.addSample(s, 'Discord', 70000);
  A.addSample(s, 'Discord', 3600000);
  assert.deepEqual(s.map(x => x.end - x.start), [60000, 10000, 0]);
});
test('sites : seulement le domaine', () => {
  assert.equal(A.siteName('https://fr.tradingview.com/chart/secret', config.sites), 'TradingView');
  assert.equal(A.siteName('https://open.spotify.com/x', config.sites), 'Spotify');
  assert.equal(A.siteName('https://www.exemple.org/prive?a=1', config.sites), 'exemple.org');
  assert.equal(A.siteName('chrome://newtab', config.sites), null);
});
test('bilan', () => {
  const day = { focus: 1, segments: [{ name: 'TradingView', start: 0, end: 90 * MIN }, { name: 'YouTube', start: 90 * MIN, end: 100 * MIN }] };
  const b = A.summarize(day, config, { segments: [{ name: 'TradingView', start: 0, end: 30 * MIN }] });
  assert.equal(b.travail, 90 * MIN);
  assert.equal(b.best, 90 * MIN);
  assert.match(b.texte, /1 heure 40 devant.*1 heure 30 de travail/);
  assert.match(b.texte, /1 session focus terminée.*1 heure de travail de plus/);
  assert.match(A.summarize({ segments: [] }, config).texte, /presque rien/);
});
test('nom de l’application', () => {
  assert.equal(parseName('"LSDisplayName"="Google Chrome"'), 'Google Chrome');
  assert.equal(parseName('"name"="Discord"'), 'Discord');
  assert.equal(parseName(''), null);
});
// Une main factice : on fait avancer le temps à 30 images par seconde.
async function hand() {
  const { Pointer } = await import('../ui/gesture.js');
  const p = new Pointer(), sim = { t: 0, clicks: 0, last: null };
  const base = { x: 0.5, y: 0.5, px: 0.5, py: 0.5, pinch: 1, height: 0.5, upright: true, open: true, fist: false };
  sim.run = (ms, change = {}) => {
    for (const end = sim.t + ms; sim.t < end; sim.t += 33) {
      const v = typeof change === 'function' ? change(1 - (end - sim.t) / ms) : change;
      sim.last = p.update(v && { ...base, ...v }, sim.t);
      if (sim.last.click) sim.clicks++;
    }
    return sim.last;
  };
  return sim;
}
const PINCH = { pinch: 0.2, open: false };
test('veille : des mains sur le clavier ne font rien', async () => {
  const s = await hand();
  assert.equal(s.run(3000, { upright: false }).active, false);
  assert.equal(s.run(3000, { height: 0.8 }).active, false, 'trop bas dans l’image');
  assert.equal(s.run(3000, { open: false }).active, false, 'main pas ouverte');
  s.run(2000, { upright: false, ...PINCH });
  assert.equal(s.clicks, 0);
});
test('main levée : actif après un instant, puis veille en la baissant', async () => {
  const s = await hand();
  assert.equal(s.run(300).active, false);
  assert.equal(s.run(300).active, true);
  assert.equal(s.run(150, () => null).active, true, 'une image perdue est pardonnée');
  assert.equal(s.run(400, { upright: false }).active, false);
});
test('un petit toucher des doigts fait un seul clic', async () => {
  const s = await hand();
  s.run(800); s.run(33, PINCH); s.run(33); assert.equal(s.clicks, 1, 'une seule image suffit');
  s.run(500); s.run(1500, PINCH); assert.equal(s.clicks, 2, 'tenir ne répète pas');
  s.run(500); s.run(500, { pinch: 0.45 }); assert.equal(s.clicks, 2, 'doigts proches sans se toucher');
});
test('refermer la main en la baissant ne clique pas', async () => {
  const s = await hand();
  s.run(800); s.run(400, PINCH); s.run(500);
  assert.equal(s.clicks, 1);
  s.run(400, k => ({ ...PINCH, py: 0.5 + k * 0.45, height: 0.5 + k * 0.45 }));
  s.run(500, () => null);
  assert.equal(s.clicks, 1);
  s.run(800); s.run(400, { ...PINCH, fist: true });
  assert.equal(s.clicks, 1, 'un poing non plus');
});
test('curseur : stable malgré le tremblement, mais rapide', async () => {
  const s = await hand();
  s.run(1000);
  let lo = 1, hi = 0;
  for (let i = 0; i < 90; i++) { const v = s.run(33, { x: 0.5 + (i % 2 ? 0.01 : -0.01) }); lo = Math.min(lo, v.x); hi = Math.max(hi, v.x); }
  assert.ok(hi - lo < 0.006, `tremblement ${hi - lo}`);
  assert.ok(s.run(300, { x: 0.9 }).x > 0.85, 'suit un grand geste');
});
test('case : le curseur qui glisse en pinçant garde la bonne case', async () => {
  const { Picker } = await import('../ui/gesture.js');
  const k = new Picker();
  k.update('spotify', {}, 0); k.update(null, {}, 800);
  k.update(null, { start: true }, 950);
  assert.equal(k.update(null, { click: true }, 1100), 'spotify');
  k.update('tradingview', {}, 5000); k.update(null, {}, 5800);
  k.update(null, { start: true }, 6500);
  assert.equal(k.update(null, { click: true }, 6650), null, 'trop tard');
});
test('case : visée d’abord, jamais deux fois de suite', async () => {
  const { Picker } = await import('../ui/gesture.js');
  const k = new Picker(), go = (aim, t, f = {}) => k.update(aim, f, t);
  go('son', 0); go('son', 50, { start: true });
  assert.equal(go('son', 250, { click: true }), null, 'juste passé dessus');
  go('son', 1000, { start: true }); assert.equal(go('son', 1150, { click: true }), 'son');
  go('son', 2000, { start: true }); assert.equal(go('son', 2150, { click: true }), null);
  go('son', 4000, { start: true }); assert.equal(go('son', 4150, { click: true }), 'son');
});
test('séances : converties à l’heure locale, fermées la fin de semaine', async () => {
  const { localSession } = await import('../ui/cadran.js');
  const ny = { nom: 'New York', fuseau: 'America/New_York', ouvre: 8, ferme: 17 };
  const at = iso => localSession(ny, new Date(iso));
  const mardi = at('2026-12-29T15:00:00Z'); // 10 h à New York
  assert.equal(mardi.open, true);
  assert.equal(mardi.length, 9);
  assert.equal(Math.round(mardi.start), new Date('2026-12-29T13:00:00Z').getHours());
  assert.equal(at('2026-12-29T23:00:00Z').open, false);
  assert.equal(at('2026-12-26T15:00:00Z').open, false);
});
test('cadran : morceaux voisins réunis', () => {
  const t0 = new Date(2026, 0, 5, 9).getTime(), s = (name, a, b) => ({ name, start: t0 + a * MIN, end: t0 + b * MIN });
  const r = A.timeline([s('TradingView', 0, 30), s('Claude', 30, 60), s('YouTube', 60, 90)], config);
  assert.deepEqual(r, [{ type: 'travail', start: 9, end: 10 }, { type: 'autre', start: 10, end: 10.5 }]);
});
test('voix : seulement si « Jarvis » est dit', () => {
  const { afterWake } = require('../lib/commands');
  assert.equal(afterWake("J'arrive dans cinq minutes, attends-moi."), null);
  assert.equal(afterWake('On a mangé chez Gervais hier soir.'), null);
  assert.equal(afterWake('Ouvre Spotify.'), null);
  for (const t of ['Jarvis.', 'Salut Jarvi !', 'Hey, Jarvis', 'Bonjour Jarvisse.']) assert.equal(afterWake(t), '', t);
  assert.equal(afterWake('Hey Jarvi, ouvre Spotify.'), 'ouvre Spotify');
  assert.equal(afterWake('Ouvre Discord, Jarvis.'), 'Ouvre Discord');
  assert.equal(afterWake('Été à Québec, Jarvis, où ça ?'), 'où ça ?');
});
test('voix : phrase coupée par une pause', () => {
  const { unfinished } = require('../lib/commands');
  for (const t of ['ouvre', 'Ouvre…', 'coupe le', "ouvre l'application"]) assert.ok(unfinished(t), t);
  for (const t of ['ouvre Spotify', 'coupe le son', 'annule', 'quelle heure est-il']) assert.ok(!unfinished(t), t);
});
test('voix : commandes', () => {
  const { parse } = require('../lib/commands');
  const is = (t, o) => assert.deepEqual(parse(t, config), o, t);
  is('ouvre Spotify', { type: 'case', id: 'musique' });
  is("ouvre Trading View s'il te plaît", { type: 'case', id: 'tradingview' });
  is('mets de la musique', { type: 'case', id: 'musique' });
  is('peux-tu ouvrir mon calendrier ?', { type: 'case', id: 'calendrier' });
  is('coupe le son', { type: 'case', id: 'son', want: true });
  is('remets le son', { type: 'case', id: 'son', want: false });
  is('lance un focus', { type: 'case', id: 'focus', want: true });
  is('arrête le focus', { type: 'case', id: 'focus', want: false });
  is('donne-moi mon bilan de la journée', { type: 'case', id: 'bilan' });
  for (const t of ['quelle heure est-il ?', 'il est quelle heure', "donne-moi l'heure"]) is(t, { type: 'heure' });
  is("c'est quoi la capitale de l'Australie ?", { type: 'question', text: "c'est quoi la capitale de l'Australie ?" });
  is('quelle heure est-il à Tokyo ?', { type: 'question', text: 'quelle heure est-il à Tokyo ?' });
  is('annule', { type: 'rien' });
});
test('voix : ouvre toutes les applications', () => {
  const { parse } = require('../lib/commands');
  const names = { 'Final Cut Pro': [], 'Google Chrome': [], 'Microsoft Word': [], 'Photo Booth': [], Photos: [], Notes: [], 'System Settings': ['Réglages'], Safari: [], 'Logic Pro': [], CapCut: [], Calculator: ['Calculatrice'] };
  const apps = Object.entries(names).map(([nom, plus]) => ({ nom, path: `/${nom}.app`, noms: [nom, ...plus] }));
  const opens = (t, nom) => { const o = parse(t, config, apps); assert.equal(o.nom, nom, `${t} → ${JSON.stringify(o)}`); return o; };
  opens('Ouvre Final Cut Pro.', 'Final Cut Pro'); opens('ouvre Final Cut', 'Final Cut Pro'); opens('ouvre Chrome', 'Google Chrome'); opens("ouvre l'application Word", 'Microsoft Word');
  opens('ouvre mes photos', 'Photos'); opens("peux-tu m'ouvrir les réglages ?", 'System Settings'); opens('ouvre cap cut', 'CapCut'); opens('Notes', 'Notes'); opens('ouvre la calculatrice', 'Calculator');
  assert.equal(opens('ouvre Google', 'Google').type, 'site');
  assert.equal(opens('ouvre YouTube', 'YouTube').url, 'https://youtube.com');
  assert.deepEqual(parse('ouvre Notes et Discord', config, apps).ordres.map(o => o.type), ['app', 'case']);
  assert.equal(parse('ouvre Spotify', config, apps).id, 'musique');
  assert.deepEqual(parse('ouvre Banque Nationale', config, apps), { type: 'cherche', nom: 'Banque Nationale', web: false });
  assert.deepEqual(parse('ouvre le site de Banque Nationale', config, apps), { type: 'cherche', nom: 'Banque Nationale', web: true });
  opens("s'ouvre Chrome", 'Google Chrome'); opens('sur Notes', 'Notes'); opens('ouvre Kapcute', 'CapCut');
  assert.equal(parse('où est Québec ?', config, apps).type, 'question');
  const { afterWake } = require('../lib/commands');
  assert.equal(afterWake('Hey Jarvisouvre Instagram.'), 'ouvre Instagram');
  assert.equal(afterWake("J'arrive sur Discord."), null);
  assert.equal(parse('mets du jazz', config, apps).type, 'question');
  assert.equal(parse('montre-moi toutes mes applications', config, apps).type, 'applis');
  assert.equal(parse('page suivante', config, apps).pas, 1);
  assert.equal(parse('comment prendre des notes ?', config, apps).type, 'question');
});
test('voix : ouvre, peu importe la tournure', () => {
  const { parse } = require('../lib/commands');
  const apps = ['Notes', 'Google Chrome'].map(nom => ({ nom, path: nom, noms: [nom] }));
  for (const t of ['je voudrais ouvrir Notes', 'es-tu capable d\'ouvrir Notes ?', 'tu peux-tu ouvrir Notes', 'j\'aimerais ça que tu ouvres Notes', 'OK, ouvre Notes', 'là ouvre Notes', 'va ouvrir Notes', 'ouvert Notes', 'ouvre-moi donc Notes s\'il te plaît', 'écoute, ouvre Notes', 'ouvre Notes tout de suite'])
    assert.equal(parse(t, config, apps).nom, 'Notes', t);
  for (const t of ["es-tu capable d'ouvrir les applications ?", 'ouvre tout', 'ouvre une application', 'est-ce que tu peux ouvrir les applications']) assert.equal(parse(t, config, apps).type, 'applis', t);
  for (const t of ['à quelle heure ouvre la bourse ?', 'comment ouvrir un compte ?', 'quand ouvre le marché de Londres ?', 'pourquoi ouvrir une position ?']) assert.equal(parse(t, config, apps).type, 'question', t);
});
test('ordres donnés par Claude', () => {
  const { orders } = require('../lib/claude');
  assert.deepEqual(orders('OUVRIR: Notes\nOUVRIR: Discord'), ['ouvre Notes', 'ouvre Discord']);
  assert.deepEqual(orders('SON: couper'), ['coupe le son']);
  assert.equal(orders('La capitale est Canberra.'), null);
});
