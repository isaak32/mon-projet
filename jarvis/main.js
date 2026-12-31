const { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, nativeImage, net, powerMonitor, protocol, screen, session, shell, systemPreferences } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { execFile } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { chooseDisplay, chooseWindowDisplay } = require('./lib/screen');
const { frontmost } = require('./lib/frontmost');
const A = require('./lib/activity');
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

/* ---------- Voix : seulement quand on demande le bilan ---------- */
function speak(text) {
  if (!mac) return;
  voice?.kill();
  const attempt = names => {
    const args = names.length ? ['-v', names[0], '--', text] : ['--', text];
    const child = voice = execFile('/usr/bin/say', args, err => {
      if (voice === child) win?.webContents.send('voix', false);
      if (err && !child.killed && names.length) attempt(names.slice(1));
    });
    win?.webContents.send('voix', true);
  };
  attempt(config.voix);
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
async function openTile(tile) {
  win.setAlwaysOnTop(false); // laisse passer la fenêtre qui s'ouvre ; la main levée ramène Jarvis devant
  if (tile.app && mac) {
    try { await exec('/usr/bin/open', ['-a', tile.app]); return; } catch { /* pas installée : site web */ }
  }
  await openSite(tile.url);
}
let focusTimer = null, focusEnd = null;
async function activate(id) {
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
    const muted = await exec('/usr/bin/osascript', ['-e', 'set m to not (output muted of (get volume settings))', '-e', 'set volume output muted m', '-e', 'return m']);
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
  session.defaultSession.setPermissionRequestHandler((wc, perm, done, d) => done(perm === 'media' && mine(d.requestingUrl) && !(d.mediaTypes || []).includes('audio')));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => perm === 'media' && mine(origin));

  win = new BrowserWindow({
    show: false, frame: false, resizable: false, movable: false, fullscreenable: false, hasShadow: false,
    backgroundColor: '#000000', title: 'Jarvis',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('render-process-gone', (e, d) => { if (d.reason !== 'clean-exit') setTimeout(() => win.reload(), 3000); });
  win.on('closed', () => { win = null; });
  if (mac) win.setVisibleOnAllWorkspaces(true);
  place();
  for (const e of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(e, place);

  ipcMain.handle('config', () => ({ cases: config.cases.map(({ id, nom, icone }) => ({ id, nom, icone })), seances: config.seances, focusMinutes: config.focusMinutes }));
  ipcMain.on('lever', raise);
  ipcMain.handle('jour', dayView);
  ipcMain.handle('activer', (e, id) => activate(id));
  if (mac) await systemPreferences.askForMediaAccess('camera');
  await win.loadURL(`${ORIGIN}/ui/index.html`);
  win.showInactive();

  globalShortcut.register('CommandOrControl+Shift+J', toggle);
  if (mac) {
    tray = new Tray(nativeImage.createEmpty());
    tray.setTitle('Jarvis');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Afficher ou masquer', accelerator: 'Cmd+Shift+J', click: toggle },
      { label: "Changer d'écran", click: nextDisplay },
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
app.on('before-quit', () => { voice?.kill(); if (key) saveDay(); });
