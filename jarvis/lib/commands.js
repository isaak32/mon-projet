// Comprend une phrase dite à voix haute : le mot « Jarvis », puis une commande ou une question.
const plain = s => [...s].map(c => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace('’', "'") || ' ').map(c => c[0]).join('');
const squash = s => plain(s).replace(/[^a-z0-9]/g, '');
// Les façons dont « Jarvis » ressort de la transcription, sans prendre « Gervais » ni « j'arrive ».
const WAKE = /(^|[^a-z'])(d?jarv(?:is|i|ys|y|iss|isse|ice|es|ist|us)|charvis|jervis)(?![a-z])/;
const HELLO = /^(?:[\s,.!?;:-]|(?:hey|he|eh|hei|ok|okay|salut|bonjour|bonsoir|allo|yo|dis|dis moi|coucou)(?![a-z]))+/;

function trim(text) {
  const m = HELLO.exec(plain(text));
  return (m ? text.slice(m[0].length) : text).replace(/[\s,.!;:-]+$/, '').trim();
}
// null si « Jarvis » n'est pas dit ; sinon ce qui est demandé ('' si on l'appelle seulement).
function afterWake(text) {
  const m = WAKE.exec(plain(text));
  if (!m) return null;
  return trim(text.slice(m.index + m[0].length)) || trim(text.slice(0, m.index));
}

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
}
function findTile(name, cases) {
  const wanted = squash(name.replace(/^(?:l'|(?:le|la|les|mon|ma|mes|du|de la|un|une)\s+)/i, ''));
  if (!wanted) return null;
  for (const c of cases) for (const n of [c.nom, c.app, ...(c.alias || [])].filter(Boolean).map(squash))
    if (wanted === n || (n.length > 5 && distance(wanted, n) <= 2)) return c;
  return null;
}

function parse(request, config) {
  let text = request.replace(/\s*,?\s*(?:s'il (?:te|vous) pla[iî]t|merci)\s*[.!?]*$/i, '').replace(/^(?:est-ce que )?(?:tu peux|peux-tu|pourrais-tu|tu pourrais|j'aimerais que tu|je veux que tu)\s+/i, '').replace(/[\s.!?]+$/, '').trim();
  const p = plain(text).replace(/-/g, ' ').replace(/[.!?]+$/, '');
  if (!p || /^(?:stop|annule|tais toi|laisse faire|rien|c'est bon|non rien)$/.test(p)) return { type: 'rien' };
  if (/\bbilan\b|resume de (?:ma|la) journee|qu'est ce que j'ai fait aujourd'hui|j'ai travaille combien/.test(p)) return { type: 'case', id: 'bilan' };
  if (/\b(?:coupe|couper|enleve|arrete|ferme|mets? en sourdine)\b.*\bson\b/.test(p)) return { type: 'case', id: 'son', want: true };
  if (/\b(?:remets?|remettre|active|rallume|retablis)\b.*\bson\b/.test(p)) return { type: 'case', id: 'son', want: false };
  if (/\b(?:arrete|stoppe|annule|termine)\b.*\bfocus\b/.test(p)) return { type: 'case', id: 'focus', want: false };
  if (/\b(?:lance|demarre|commence|pars|mets|active|ouvre|fais)\b.*\bfocus\b|^focus$/.test(p)) return { type: 'case', id: 'focus', want: true };
  if (/quelle heure/.test(p) && !/ (?:a|au|en) [a-z]{3,}/.test(p.replace(/.*quelle heure/, ''))) return { type: 'heure' };
  if (/^(?:cache|masque) toi/.test(p)) return { type: 'fenetre', show: false };
  if (/^(?:montre|affiche) toi/.test(p)) return { type: 'fenetre', show: true };
  const m = /^(ouvre|ouvres|ouvrir|lance|demarre|mets|met|va sur|affiche)(?: moi| nous)? (.+)$/.exec(p);
  if (m) {
    const name = m[2].replace(/ (?:sur|dans) (?:safari|mon (?:mac|ordi|ordinateur)|l'ordi(?:nateur)?)$/, '');
    const tile = findTile(name, config.cases);
    if (tile) return { type: 'case', id: tile.id };
    if (/^(?:ouvr|lance|demarre)/.test(m[1])) return { type: 'app', nom: text.slice(text.length - m[2].length).slice(0, name.length).replace(/^(?:l'|(?:le|la|les|mon|ma|mes)\s+)/i, '') };
  }
  return { type: 'question', text: request };
}
module.exports = { afterWake, parse, findTile };
