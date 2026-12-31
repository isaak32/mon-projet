// Pose une question à Claude avec le compte déjà connecté dans Claude Code. Aucun accès aux fichiers.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PLACES = [process.env.JARVIS_CLAUDE, path.join(os.homedir(), '.local/bin/claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude'];
const findClaude = () => PLACES.find(p => p && fs.existsSync(p)) || null;
const SYSTEM = `Tu es Jarvis, un assistant vocal personnel. Ta réponse sera lue à voix haute.
Réponds en français québécois naturel, en tutoyant, en une à trois phrases courtes.
Pas de listes, pas de Markdown, pas d'adresses web, pas d'emoji. Écris les symboles en mots.
La question vient d'une reconnaissance vocale : devine les mots mal transcrits. Si elle n'a pas de sens, demande de répéter.
Cherche sur le web pour ce qui change (prix, nouvelles, météo, résultats). N'invente jamais un chiffre ou un cours de marché.
Tu ne peux rien faire sur l'ordinateur toi-même : si on te demande une action, dis que tu ne sais pas encore la faire.`;

let history = [];
function ask(question, { cwd, bin = findClaude(), now = Date.now() }) {
  if (!bin) return Promise.reject(Object.assign(new Error('Claude Code absent'), { code: 'absent' }));
  history = history.filter(h => now - h.t < 10 * 60000).slice(-6);
  const past = history.map(h => `Question : ${h.q}\nTa réponse : ${h.a}`).join('\n\n');
  const prompt = `Nous sommes le ${new Date(now).toLocaleString('fr-CA', { dateStyle: 'full', timeStyle: 'short' })}.\n\n${past ? `Échanges précédents :\n${past}\n\n` : ''}Question : ${question}`;
  fs.mkdirSync(cwd, { recursive: true });
  return new Promise((ok, no) => {
    const child = spawn(bin, ['-p', '--system-prompt', SYSTEM, '--tools', 'WebSearch', '--allowedTools', 'WebSearch', '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence', '--effort', 'low'], {
      cwd, timeout: 90000, env: { ...process.env, PATH: `${path.dirname(bin)}:/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin:/opt/homebrew/bin` }
    });
    let out = '', err = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('error', no);
    child.on('close', code => {
      const text = out.trim();
      if (code !== 0 || !text) return no(Object.assign(new Error((err || out || `code ${code}`).trim().slice(0, 500)), { code: /log ?in|authenticat|api key|oauth/i.test(err + out) ? 'connexion' : 'erreur' }));
      history.push({ q: question, a: text, t: now });
      ok(text);
    });
    child.stdin.end(prompt);
  });
}
module.exports = { ask, findClaude };
