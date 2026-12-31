const { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, nativeImage, net, powerMonitor, protocol, screen, session, shell, systemPreferences, utilityProcess } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { execFile } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { chooseDisplay, chooseWindowDisplay } = require('./lib/screen');
const { frontmost } = require('./lib/frontmost');
const A = require('./lib/activity');
const { afterWake, parse, unfinished } = require('./lib/commands');
const { listApps } = require('./lib/apps');
const claude = require('./lib/claude');
const config = require('./config.json');

const mac = process.platform === 'darwin';
const ORIGIN = 'jarvis://app';
let win, tray, voice, locked = false;

protocol.registerSchemesAsPrivileged([{ scheme: 'jarvis', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => win?.showInactive());

/* ---------- Fichiers ---------- */
const file = name => path.join(app.getPath('userData'), name);
function readJson(name, fallback) {
  try { return JSON.parse(fs.readFileSync(file(name), 'utf8')); } catch { return fallback; }
}
function writeJson(name, value) {
  fs.mkdirSync(path.dirname(file(name)), { recursive: true });
  fs.writeFileSync(file(name) + '.tmp', JSON.stringify(value));
  fs.renameSync(file(name) + '.tmp', file(name));
}

/* ---------- Activité du jour ---------- */
const loadDay = key => readJson(`activite/${key}.json`, { segments: [], focus: 0 });
let key, day, lastSave = 0, busy = false;
function today() {
  const k = A.dayKey(Date.now());
  if (k !== key) { if (key) saveDay(); key = k; day = loadDay(k); }
  return day;
}
function saveDay() { writeJson(`activite/${key}.json`, day); lastSave = Date.now(); }

async function sample() {
  if (busy || locked || powerMonitor.getSystemIdleTime() > config.inactiviteSecondes) return;
  busy = true;
  try {
    const front = await frontmost();
    if (!front || front.name === app.getName() || front.name === 'loginwindow') return;
    const t = Date.now();
    A.addSample(today().segments, (front.url && A.siteName(front.url, config.sites)) || front.name, t);
    if (t - lastSave > 30000) saveDay();
  } finally { busy = false; }
}

/* ---------- Voix : seulement en réponse à une demande ---------- */
let speech = 0, speechGuard = null; // numéro de la phrase en cours
const speaker = () => config.voixJarvis.find(v => v.id === (state.voix ?? config.voixParDefaut)) || config.voixJarvis[0];
function speak(text) {
  deaf(true); // Jarvis ne s'écoute pas parler
  const id = ++speech;
  clearTimeout(speechGuard);
  speechGuard = setTimeout(() => spoken(id), 120000);
  win?.webContents.send('taire');
  if (canSpeak) return ears.postMessage({ say: text, id, sid: speaker().id });
  if (!mac) return spoken(id);
  voice?.kill(); // voix du Mac, tant que celle de Jarvis n'est pas installée
  const attempt = names => {
    const child = voice = execFile('/usr/bin/say', names.length ? ['-v', names[0], '--', text] : ['--', text], err => {
      if (err && !child.killed && names.length) return attempt(names.slice(1));
      spoken(id);
    });
    win?.webContents.send('voix', true);
  };
  attempt(config.voixMac);
}
function spoken(id) {
  if (id !== speech) return; // une phrase plus récente a pris la place
  clearTimeout(speechGuard);
  win?.webContents.send('voix', false);
  deaf(false);
}
function show(text) { win?.webContents.send('message', text); }

/* ---------- Cases ---------- */
const exec = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, (e, out) => e ? no(e) : ok(out.trim())));
function note(text) { // journal des erreurs, pour comprendre ce qui bloque
  try { fs.appendFileSync(file('erreurs.log'), `${new Date().toISOString()} ${text}\n`); } catch { /* sans importance */ }
}
async function openSite(url) {
  if (!mac) return shell.openExternal(url);
  if (config.navigateur === 'Safari') {
    const all = screen.getAllDisplays(), mine = chooseDisplay(all, state.display), other = chooseWindowDisplay(all, mine);
    const rect = r => [r.x, r.y, r.x + r.width, r.y + r.height].map(n => String(Math.round(n)));
    const args = [path.join(__dirname, 'lib/safari.applescript'), url, new URL(url).hostname.replace(/^www\./, ''), ...rect(mine.bounds), ...rect(other.workArea)];
    try { await exec('/usr/bin/osascript', args); return; } catch (e) { note(`Safari : ${e.message}`); }
  }
  try { await exec('/usr/bin/open', ['-a', config.navigateur, url]); } catch (e) { note(`${config.navigateur} : ${e.message}`); await shell.openExternal(url); }
}
let openedAt = 0;
function makeRoom() { // laisse passer la fenêtre qui s'ouvre ; la main levée ramène Jarvis devant
  openedAt = Date.now();
  win.setAlwaysOnTop(false);
}
async function openTile(tile) {
  makeRoom();
  if (tile.app && mac) {
    try { await exec('/usr/bin/open', ['-a', tile.app]); return; } catch { /* pas installée : site web */ }
  }
  await openSite(tile.url);
}
/* ---------- Toutes les applications du Mac ---------- */
let apps = [], icons = new Map();
async function loadApps() {
  try { apps = await listApps(); } catch (e) { note(`Applications : ${e.message}`); }
  return apps;
}
async function appGrid() { // les plus ouvertes d'abord, puis par ordre alphabétique
  const n = state.ouvertures || {};
  return [...await loadApps()].sort((a, b) => (n[b.path] || 0) - (n[a.path] || 0)).map(a => ({ path: a.path, nom: a.nom }));
}
async function openApp(target) {
  const found = apps.find(a => a.path === target); // seulement une application de la liste
  if (!found) return { message: "Je ne trouve plus cette application." };
  makeRoom();
  try {
    await exec(mac ? '/usr/bin/open' : '/bin/true', [found.path]);
  } catch (e) {
    note(`${found.nom} : ${e.message}`);
    place();
    return { message: `${found.nom} n'a pas voulu s'ouvrir.` };
  }
  state.ouvertures = { ...state.ouvertures, [found.path]: (state.ouvertures?.[found.path] || 0) + 1 };
  writeJson('etat.json', state);
  return { message: `J'ouvre ${found.nom}.` };
}
async function appIcon(target) {
  if (!apps.some(a => a.path === target)) return null;
  if (!icons.has(target)) {
    let image = null;
    try { image = await nativeImage.createThumbnailFromPath(target, { width: 128, height: 128 }); } catch { /* autre méthode ci-dessous */ }
    if (!image || image.isEmpty()) try { image = await app.getFileIcon(target, { size: 'normal' }); } catch { /* l'initiale suffira */ }
    icons.set(target, image && !image.isEmpty() ? image.toDataURL() : null);
  }
  return icons.get(target);
}

let focusTimer = null, focusEnd = null;
async function activate(id, want) { // want : état voulu, pour les demandes vocales ; sinon on bascule
  const tile = config.cases.find(c => c.id === id);
  if (!tile) return {};
  if (tile.action === 'bilan') {
    const y = new Date(); y.setDate(y.getDate() - 1);
    const yKey = A.dayKey(y);
    const bilan = A.summarize(today(), config, fs.existsSync(file(`activite/${yKey}.json`)) ? loadDay(yKey) : null);
    speak(bilan.texte);
    return { bilan };
  }
  if (tile.action === 'focus') {
    if (want === false && !focusTimer) return { focusEnd, message: "Il n'y a pas de focus en cours." };
    if (want === true && focusTimer) return { focusEnd, message: 'Le focus est déjà en cours.' };
    if (focusTimer) {
      clearTimeout(focusTimer); focusTimer = focusEnd = null;
      return { focusEnd, message: 'Focus arrêté.' };
    }
    const ms = config.focusMinutes * 60000;
    focusEnd = Date.now() + ms;
    focusTimer = setTimeout(() => {
      focusTimer = focusEnd = null;
      today().focus++; saveDay();
      win?.webContents.send('focus', null);
      show('Focus terminé. Beau travail.');
      if (mac) execFile('/usr/bin/afplay', ['/System/Library/Sounds/Glass.aiff'], () => {});
    }, ms);
    return { focusEnd, message: 'Focus en cours. Pince encore la case pour arrêter.' };
  }
  if (tile.action === 'son') {
    if (!mac) return { message: 'Disponible sur Mac seulement.' };
    const muted = await exec('/usr/bin/osascript', ['-e', want === undefined ? 'set m to not (output muted of (get volume settings))' : `set m to ${want}`, '-e', 'set volume output muted m', '-e', 'return m']);
    return { message: muted === 'true' ? 'Son coupé.' : 'Son rétabli.' };
  }
  await openTile(tile);
  return { message: `J'ouvre ${tile.nom}.` };
}

// Ce que le cadran et les cases affichent en continu.
function dayView() {
  const d = today(), temps = {};
  for (const s of d.segments) temps[s.name] = (temps[s.name] || 0) + s.end - s.start;
  const parCase = {};
  for (const c of config.cases) if (!c.action) parCase[c.id] = (temps[c.nom] || 0) + (c.app && c.app !== c.nom ? temps[c.app] || 0 : 0);
  return { segments: A.timeline(d.segments, config), parCase, travail: A.summarize(d, config).travail, focus: d.focus || 0, focusEnd };
}

/* ---------- Écoute : « Jarvis », puis une commande ou une question ---------- */
let ears = null, earsReady = false, canSpeak = false, isDeaf = false, deafTimer = null, waitingUntil = 0, thinking = false;
const status = (etat, texte) => win?.webContents.send('ecoute', { etat, texte });
const idle = () => status(!ears ? 'absente' : !earsReady ? 'demarre' : state.micro === false ? 'coupee' : 'prete');
function deaf(on) {
  clearTimeout(deafTimer);
  if (on) { isDeaf = true; ears?.postMessage('reset'); return; }
  deafTimer = setTimeout(() => {
    isDeaf = false;
    ears?.postMessage('reset');
    if (waitingUntil) { waitingUntil = Date.now() + 8000; status('attend'); } else if (!thinking) idle();
  }, 350);
}
function startEars() {
  const dir = process.env.JARVIS_MODELES || file('modeles');
  if (!fs.existsSync(path.join(dir, 'parakeet/tokens.txt')) || !fs.existsSync(path.join(dir, 'silero_vad.onnx'))) return idle();
  // Les noms à reconnaître : sans eux, « Slack » devient « ce lac ».
  const names = [...apps.flatMap(a => a.noms), ...config.cases.filter(c => !c.action).map(c => c.nom), ...Object.values(config.sites)].filter(n => /^[\p{Script=Latin}\d .'&+-]+$/u.test(n));
  fs.writeFileSync(file('mots.txt'), ['Jarvis :3', 'Hey Jarvis :3', 'Jarvis, ouvre :3', ...new Set(names.flatMap(n => [n, `ouvre ${n}`]))].join('\n') + '\n');
  ears = utilityProcess.fork(path.join(__dirname, 'lib/voice-worker.js'), [dir, file('mots.txt')], { serviceName: 'Jarvis écoute' });
  idle();
  ears.on('message', m => {
    if (m.ready) { earsReady = true; canSpeak = m.canSpeak; idle(); }
    else if (m.samples || m.done) win?.webContents.send('parole', m);
    else if (m.text) heard(m.text).catch(e => { note(`Voix : ${e.message}`); thinking = false; idle(); });
  });
  ears.on('exit', code => { ears = null; earsReady = canSpeak = false; spoken(speech); idle(); if (code) { note(`Écoute arrêtée : ${code}`); setTimeout(startEars, 10000); } });
}
function say(text) { show(text); speak(text); }
function done(text) { // une action faite : écrite, pas dite, et on réécoute tout de suite
  if (text) show(text);
  setTimeout(() => { if (!thinking && !waitingUntil && !isDeaf) idle(); }, 2000);
}
let begun = ''; // « Jarvis, ouvre… » suivi d'une pause : la suite complète la phrase
async function heard(text) {
  if (isDeaf || thinking || state.micro === false) return;
  const waiting = waitingUntil && Date.now() < waitingUntil + 6000; // la phrase peut finir après le délai
  const called = afterWake(text);
  if (called === null && !waiting) return; // le mot « Jarvis » n'a pas été dit : on oublie la phrase
  if (called === null && /^(?:euh|heu|hum|hmm|mm+)[\s.,!?…]*$/i.test(text)) return; // une hésitation : on attend la suite
  const request = called ?? `${begun} ${text}`.trim();
  begun = '';
  waitingUntil = 0;
  if (!request || unfinished(request)) { // son nom seul : il écoute la suite sans rien dire
    begun = request;
    waitingUntil = Date.now() + 8000;
    return status('attend');
  }
  status('compris', request);
  await obey(parse(request, config, apps), request);
}
function notFound(nom) { // pas sûr du nom : on montre tout et on réécoute, sans deviner
  if (!win.isVisible()) toggle();
  raise();
  win.webContents.send('applis', 0);
  waitingUntil = Date.now() + 8000;
  return say(`Je n'ai pas trouvé ${nom}. Redis-moi le nom, ou choisis avec ton doigt.`);
}
async function obey(order, request, fromClaude) {
  if (order.type === 'cherche') order = parse(request, config, await loadApps()); // peut-être une app tout juste installée
  if (order.type === 'applis') { if (!win.isVisible()) toggle(); raise(); win.webContents.send('applis', order.pas); return idle(); }
  if (order.type === 'accueil') { win.webContents.send('applis', null); return idle(); }
  if (order.type === 'rien') return idle();
  if (order.type === 'heure') return say(`Il est ${new Date().toLocaleTimeString('fr-CA', { hour: 'numeric', minute: '2-digit' })}.`);
  if (order.type === 'fenetre') { if (win.isVisible() !== order.show) toggle(); return idle(); }
  const unsure = order.type === 'cherche' && !order.web && !fromClaude; // nom inconnu : Claude le reconnaît souvent dans la liste
  if (!unsure && ['app', 'site', 'plusieurs', 'cherche'].includes(order.type)) {
    const results = [];
    for (const o of order.ordres || [order]) results.push(await open(o));
    win?.webContents.send('applis', null);
    return results.some(r => /n'a pas voulu|Je ne trouve plus/.test(r)) ? say(results.join(' ')) : done(results.join(' '));
  }
  if (order.type === 'case') {
    const r = await activate(order.id, order.want);
    win?.webContents.send('resultat', { id: order.id, ...r });
    if (order.id === 'bilan') return; // activate le lit déjà
    return done();
  }
  if (fromClaude) return done();
  thinking = true;
  status('reflechit', request);
  try {
    const answer = await claude.ask(request, { cwd: file('claude'), apps: apps.map(a => a.nom) });
    thinking = false;
    const todo = claude.orders(answer);
    if (unsure && !todo) return notFound(order.nom);
    if (todo) { for (const phrase of todo.slice(0, 5)) await obey(parse(phrase, config, apps), phrase, true); return; }
    say(answer.replace(/[*_#`]/g, '').slice(0, 1200));
  } catch (e) {
    thinking = false;
    note(`Claude : ${e.message}`);
    if (unsure) return notFound(order.nom);
    say(e.code === 'absent' ? 'Pour répondre aux questions, il me faut Claude Code sur ton Mac.' : e.code === 'connexion' ? 'Il faut d’abord connecter ton compte Claude dans le Terminal.' : "Je n'ai pas réussi à joindre Claude.");
  }
}

async function open(order) {
  if (order.type === 'case') return (await activate(order.id)).message;
  if (order.type === 'app') return (await openApp(order.path)).message;
  makeRoom();
  if (order.type === 'site') { await openSite(order.url); return `J'ouvre ${order.nom}.`; }
  await openSite(`https://www.google.com/search?q=${encodeURIComponent(order.nom)}`);
  return `Je cherche ${order.nom} sur Internet.`;
}

/* ---------- Fenêtre ---------- */
let state = {};
function place() {
  if (!win) return;
  const d = chooseDisplay(screen.getAllDisplays(), state.display);
  win.setBounds(d.workArea);
  // Seul sur l'écran du Mac, Jarvis ne doit pas bloquer le reste.
  win.setAlwaysOnTop(!d.internal, 'floating');
}
function toggle() {
  if (win.isVisible()) win.hide(); else { win.showInactive(); raise(); }
  win.webContents.send('visible', win.isVisible());
}
function raise() {
  if (!win?.isVisible()) return;
  place();
  win.moveTop();
}
function nextDisplay() {
  const all = screen.getAllDisplays();
  const now = chooseDisplay(all, state.display);
  state.display = all[(all.findIndex(d => d.id === now.id) + 1) % all.length].id;
  writeJson('etat.json', state);
  place();
}

const ROOTS = { ui: 'ui', vendor: 'vendor', three: 'node_modules/three', vision: 'node_modules/@mediapipe/tasks-vision' };
function serve(request) {
  const [, root, ...rest] = decodeURIComponent(new URL(request.url).pathname).split('/');
  const base = ROOTS[root] && path.join(__dirname, ROOTS[root]);
  const target = base && path.join(base, ...rest);
  if (!target || !target.startsWith(base + path.sep)) return new Response('', { status: 404 });
  return net.fetch(pathToFileURL(target).toString());
}

app.whenReady().then(async () => {
  state = readJson('etat.json', {});
  today();
  protocol.handle('jarvis', serve);
  const mine = url => (url || '').startsWith(ORIGIN);
  session.defaultSession.setPermissionRequestHandler((wc, perm, done, d) => done(perm === 'media' && mine(d.requestingUrl)));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => perm === 'media' && mine(origin));

  win = new BrowserWindow({
    show: false, frame: false, resizable: false, movable: false, fullscreenable: false, hasShadow: false,
    backgroundColor: '#000000', title: 'Jarvis',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('render-process-gone', (e, d) => { if (d.reason !== 'clean-exit') setTimeout(() => win.reload(), 3000); });
  win.on('closed', () => { win = null; });
  if (mac) win.setVisibleOnAllWorkspaces(true);
  place();
  for (const e of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(e, place);

  ipcMain.handle('config', () => ({ cases: config.cases.map(({ id, nom, icone }) => ({ id, nom, icone })), seances: config.seances, focusMinutes: config.focusMinutes }));
  // La main encore levée ne doit pas remettre Jarvis par-dessus ce qu'elle vient d'ouvrir.
  ipcMain.on('lever', () => { if (Date.now() - openedAt > 5000) raise(); });
  ipcMain.handle('applis', appGrid);
  ipcMain.handle('ouvrir', (e, target) => openApp(target));
  ipcMain.handle('icone', (e, target) => appIcon(target));
  ipcMain.on('fini', (e, id) => spoken(id));
  ipcMain.on('audio', (e, samples) => { if (earsReady && !isDeaf && state.micro !== false) ears.postMessage(samples); });
  ipcMain.handle('jour', dayView);
  ipcMain.handle('activer', (e, id) => activate(id));
  if (mac) { await systemPreferences.askForMediaAccess('camera'); await systemPreferences.askForMediaAccess('microphone'); }
  await win.loadURL(`${ORIGIN}/ui/index.html`);
  win.showInactive();
  loadApps().then(startEars);
  setInterval(loadApps, 10 * 60000);
  setInterval(() => { if (waitingUntil && !isDeaf && Date.now() > waitingUntil + 6000) { waitingUntil = 0; begun = ''; idle(); } }, 1000);

  globalShortcut.register('CommandOrControl+Shift+J', toggle);
  if (mac) {
    tray = new Tray(nativeImage.createEmpty());
    tray.setTitle('Jarvis');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Afficher ou masquer', accelerator: 'Cmd+Shift+J', click: toggle },
      { label: "Changer d'écran", click: nextDisplay },
      { label: 'Écouter « Jarvis »', type: 'checkbox', checked: state.micro !== false, click: item => { state.micro = item.checked; writeJson('etat.json', state); ears?.postMessage('reset'); idle(); } },
      { label: 'Voix de Jarvis', submenu: config.voixJarvis.map(v => ({ label: v.nom, type: 'radio', checked: v === speaker(), click: () => { state.voix = v.id; writeJson('etat.json', state); speak('Voici ma voix. À ton service.'); } })) },
      { type: 'separator' },
      { label: 'Quitter Jarvis', click: () => app.quit() }
    ]));
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true });
  }
  powerMonitor.on('lock-screen', () => { locked = true; });
  powerMonitor.on('unlock-screen', () => { locked = false; });
  setInterval(sample, 5000);
  const h = new Date().getHours();
  show(`${h >= 5 && h < 18 ? 'Bonjour' : 'Bonsoir'}. Jarvis est en ligne.`);
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { voice?.kill(); ears?.kill(); if (key) saveDay(); });
