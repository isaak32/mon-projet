// Toutes les applications installées sur le Mac, avec leur nom français.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');

const ROOTS = process.env.JARVIS_APPS ? [process.env.JARVIS_APPS] : [
  '/Applications', path.join(os.homedir(), 'Applications'), '/System/Applications', '/System/Cryptexes/App/System/Applications'
];
const FINDER = '/System/Library/CoreServices/Finder.app';
// Comment on dit les apps d'Apple, même si le Mac est réglé en anglais.
const FRENCH = {
  'System Settings': ['Réglages', 'Réglages du Mac', 'Réglages système', 'Préférences', 'Paramètres'], 'System Preferences': ['Réglages', 'Préférences système', 'Paramètres'],
  Calculator: ['Calculatrice', 'Calculette'], Calendar: ['Calendrier'], Reminders: ['Rappels'], Mail: ['Courriel', 'Mes courriels'], Maps: ['Plans', 'Cartes'], Clock: ['Horloge'], Weather: ['Météo'],
  Stocks: ['Bourse'], VoiceMemos: ['Dictaphone', 'Mémos vocaux'], 'Voice Memos': ['Dictaphone', 'Mémos vocaux'], Preview: ['Aperçu'], 'Activity Monitor': ["Moniteur d'activité"], 'Disk Utility': ['Utilitaire de disque'],
  Books: ['Livres'], Shortcuts: ['Raccourcis'], FindMy: ['Localiser'], 'Find My': ['Localiser'], Home: ['Maison'], Screenshot: ["Capture d'écran"], Dictionary: ['Dictionnaire'], Chess: ['Échecs'],
  Passwords: ['Mots de passe'], Phone: ['Téléphone'], Music: ['Apple Music'], TV: ['Apple TV'], Games: ['Jeux'], Journal: ['Journal'], Finder: ['Mes fichiers', 'Mes dossiers'],
  'QuickTime Player': ['QuickTime'], 'Visual Studio Code': ['VS Code'], 'Image Capture': ["Transfert d'images"], Stickies: ['Pense-bêtes'], 'Font Book': ['Livre des polices']
};

function scan(dir, depth, found) {
  let entries;
  try { entries = fs.readdirSync(dir); } catch { return; }
  for (const name of entries) {
    if (name.startsWith('.')) continue;
    const full = path.join(dir, name);
    if (name.endsWith('.app')) found.push(full);
    else if (depth && fs.statSync(full, { throwIfNoEntry: false })?.isDirectory()) scan(full, depth - 1, found);
  }
}
const NAMES = 'function run(a){ObjC.import("Foundation");const m=$.NSFileManager.defaultManager;return JSON.stringify(a.map(p=>ObjC.unwrap(m.displayNameAtPath(p))))}';
const displayNames = paths => new Promise(ok => {
  if (process.platform !== 'darwin') return ok([]);
  execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', NAMES, ...paths], { timeout: 15000, maxBuffer: 1 << 22 }, (e, out) => { try { ok(JSON.parse(out)); } catch { ok([]); } });
});
async function listApps() {
  const paths = [];
  for (const root of ROOTS) scan(root, 2, paths);
  if (fs.existsSync(FINDER)) paths.push(FINDER);
  const shown = await displayNames(paths), seen = new Set(), apps = [];
  paths.forEach((p, i) => {
    const base = path.basename(p, '.app'), nom = (shown[i] || base).replace(/\.app$/, '');
    if (seen.has(base) || base === 'Jarvis' || /uninstall|désinstall/i.test(base)) return;
    seen.add(base);
    apps.push({ path: p, nom, noms: [...new Set([nom, base, ...(FRENCH[base] || [])])] });
  });
  return apps.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}
module.exports = { listApps };
