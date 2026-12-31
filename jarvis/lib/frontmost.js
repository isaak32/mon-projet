// Application au premier plan sur macOS.
const { execFile } = require('node:child_process');
const run = (cmd, args, timeout) => new Promise(ok =>
  execFile(cmd, args, { timeout }, (err, out) => ok(err ? null : out.trim())));

const TAB = { 'Safari': 'current tab' };
for (const b of ['Google Chrome', 'Brave Browser', 'Microsoft Edge', 'Arc']) TAB[b] = 'active tab';

function parseName(out) {
  const m = /"(?:LSDisplayName|name)"\s*=\s*"(.*)"/.exec(out || '');
  return m ? m[1] : null;
}

async function frontmost() {
  if (process.platform !== 'darwin') return null;
  const asn = await run('/usr/bin/lsappinfo', ['front'], 3000);
  if (!asn) return null;
  const name = parseName(await run('/usr/bin/lsappinfo', ['info', '-only', 'name', asn], 3000));
  if (!name) return null;
  // Long délai : la première fois, macOS attend que la personne donne l'accès.
  const url = TAB[name] ? await run('/usr/bin/osascript', ['-e', `tell application "${name}" to get URL of ${TAB[name]} of front window`], 60000) : null;
  return { name, url };
}
module.exports = { frontmost, parseName };
