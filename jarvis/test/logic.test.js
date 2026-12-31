const test = require('node:test');
const assert = require('node:assert');
const { chooseDisplay } = require('../lib/screen');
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
  assert.equal(A.siteName('https://music.youtube.com/x', config.sites), 'Musique');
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
test('pincement', async () => {
  const { Pointer } = await import('../ui/gesture.js');
  const p = new Pointer(), h = (pinch, x = 0.5, raised = true) => ({ x, y: 0.5, pinch, raised });
  let t = 0;
  for (; t < 600; t += 33) assert.equal(p.update(h(0.9), t).click, null);
  const c = p.update(h(0.2, 0.55), t).click;
  assert.ok(Math.abs(c.x - 0.5) < 0.01, 'clique où on visait avant de pincer');
  assert.equal(p.update(h(0.2), t += 33).click, null, 'un seul clic tant que c’est pincé');
  p.update(h(0.9), t += 33);
  assert.equal(p.update(h(0.2), t += 33).click, null, 'pas de double clic');
  assert.equal(p.update(h(0.2, 0.5, false), t += 2000), null, 'main baissée ignorée');
  assert.equal(p.update(h(0.2), t += 33).click, null, 'arrivée déjà pincée');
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
