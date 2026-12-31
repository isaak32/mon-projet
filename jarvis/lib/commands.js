// Comprend une phrase dite à voix haute : le mot « Jarvis », puis une commande ou une question.
const plain = s => [...s].map(c => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace('’', "'") || ' ').map(c => c[0]).join('');
const squash = s => plain(s).replace(/[^a-z0-9]/g, '');
// Les façons dont « Jarvis » ressort de la transcription, sans prendre « Gervais » ni « j'arrive ».
const WAKE = /(^|[^a-z'])((?:a|e|h|he)?d?j'?arv(?:is|i|ys|y|iss|isse|ice|es|ist|us)|charvis|jervis|harvis|javis|(?:a|he)?jaris)(?![a-z])/;
const HELLO = /^(?:[\s,.!?;:-]|(?:hey|he|eh|hei|ok|okay|salut|bonjour|bonsoir|allo|yo|dis|dis moi|coucou)(?![a-z]))+/;

function trim(text) {
  const m = HELLO.exec(plain(text));
  return (m ? text.slice(m[0].length) : text).replace(/[\s,.!;:-]+$/, '').trim();
}
// null si « Jarvis » n'est pas dit ; sinon ce qui est demandé ('' si on l'appelle seulement).
function afterWake(text) {
  text = text.replace(/(jarvis)(ou(?:vre)?)(?![a-zà-ÿ])/i, '$1 $2'); // les deux mots collés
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
// Deux noms qui sonnent pareil : la transcription écrit les noms anglais comme elle les entend.
const sound = s => squash(s).replace(/ph/g, 'f').replace(/eau|au/g, 'o').replace(/[ae]y|ai|ei/g, 'e').replace(/ck|qu|k|q/g, 'c').replace(/y/g, 'i').replace(/z/g, 's').replace(/oo|ou/g, 'u').replace(/(.)\1/g, '$1').replace(/[esth]+$/, '');
const words = s => plain(s).split(/[^a-z0-9]+/).filter(Boolean);
// 0 : le même nom. Plus c'est grand, moins c'est sûr. Infinity : rien à voir.
function gap(said, name) {
  const a = squash(said), b = squash(name);
  if (!a || !b) return Infinity;
  if (a === b) return 0;
  if (a.replace(/s$/, '') === b.replace(/s$/, '')) return 0.5;
  const wa = words(said), wb = words(name);
  if (a.length > 2 && wa.every(w => wb.includes(w))) return 1 + (b.length - a.length) / 100;
  const sa = sound(said), sb = sound(name);
  if (sa.length > 2 && sa === sb) return 1.5;
  if (b.length > 3 && wb.every(w => wa.includes(w))) return 1.6;
  const d = distance(a, b), long = Math.min(a.length, b.length);
  if (d <= (long < 5 ? 0 : long < 8 ? 1 : long < 12 ? 2 : 3)) return 2 + d / long;
  const far = Math.min(d / Math.max(a.length, b.length), distance(sa, sb) / Math.max(sa.length, sb.length, 1));
  return long > 3 && far <= 0.4 ? 3 + far : Infinity; // à peu près : bon seulement si rien d'autre n'est proche
}
const ARTICLE = /^(?:l'|d'|(?:le|la|les|mon|ma|mes|du|de la|des|un|une|au|aux|vos|en)\s+)/i;
const KIND = /^(?:application|app|appli|logiciel|programme|site(?: web| internet)?)\s+(?:de |d')?/i;
// Cherche dans les cases, puis les applications du Mac, puis les sites connus.
function find(said, config, apps, limit = Infinity) {
  let best = null, score = limit, second = Infinity;
  const look = (names, order) => { for (const n of names) { const g = Math.min(gap(said, n), gap(said.replace(ARTICLE, ''), n)); if (g < score) { if (best?.nom !== order.nom) second = score; score = g; best = order; } else if (g < second && best?.nom !== order.nom) second = g; } };
  for (const c of config.cases) if (!c.action) look([c.nom, c.app, ...(c.alias || [])].filter(Boolean), { type: 'case', id: c.id });
  for (const a of apps) look(a.noms, { type: 'app', nom: a.nom, path: a.path });
  for (const [host, nom] of Object.entries(config.sites)) look([nom, host], { type: 'site', nom, url: `https://${host}` });
  return score > 3 && second - score < 0.06 ? null : best; // deux noms aussi loin l'un que l'autre : on ne devine pas
}
// Une ou plusieurs choses à ouvrir : « Discord », « Notes et Safari ».
function findAll(said, config, apps, limit) {
  const exact = find(said, config, apps, 1.2), one = exact || find(said, config, apps, limit);
  if (exact) return exact;
  const parts = said.split(/\s*,\s*(?:et\s+)?|\s+et\s+(?:puis\s+)?/i).filter(Boolean);
  if (parts.length < 2) return one;
  const all = parts.map(p => find(p.replace(/^(?:ouvre|lance)\s+/i, ''), config, apps, limit));
  return all.every(Boolean) ? { type: 'plusieurs', ordres: all } : one;
}

function parse(request, config, apps = []) {
  let text = request.replace(/\s*,?\s*(?:s'il (?:te|vous) pla[iî]t|merci)\s*[.!?]*$/i, '').replace(/^(?:est-ce que )?(?:tu peux|peux-tu|pourrais-tu|tu pourrais|j'aimerais que tu|je veux que tu)\s+/i, '').replace(/[\s.!?]+$/, '').trim();
  const p = plain(text).replace(/-/g, ' ').replace(/[.!?]+$/, '');
  if (!p || /^(?:stop|annule|tais toi|laisse faire|rien|c'est bon|non rien)$/.test(p)) return { type: 'rien' };
  if (/\bbilan\b|resume de (?:ma|la) journee|qu'est ce que j'ai fait aujourd'hui|j'ai travaille combien/.test(p)) return { type: 'case', id: 'bilan' };
  if (/\b(?:coupe|couper|enleve|arrete|ferme|mets? en sourdine)\b.*\bson\b/.test(p)) return { type: 'case', id: 'son', want: true };
  if (/\b(?:remets?|remettre|active|rallume|retablis)\b.*\bson\b/.test(p)) return { type: 'case', id: 'son', want: false };
  if (/\b(?:arrete|stoppe|annule|termine)\b.*\bfocus\b/.test(p)) return { type: 'case', id: 'focus', want: false };
  if (/\b(?:lance|demarre|commence|pars|mets|active|ouvre|fais)\b.*\bfocus\b|^focus$/.test(p)) return { type: 'case', id: 'focus', want: true };
  if (/^(?:il est )?(?:c'est )?quelle heure(?: (?:est il|il est|qu'il est|il est rendu|est il rendu))?(?: la| maintenant)?$|^(?:dis moi|donne moi) l'heure$/.test(p)) return { type: 'heure' };
  if (/^(?:cache|masque) toi/.test(p)) return { type: 'fenetre', show: false };
  if (/^(?:montre|affiche) toi/.test(p)) return { type: 'fenetre', show: true };
  // Peu importe la tournure (« je voudrais ouvrir… », « es-tu capable d'ouvrir… ») : on repart du verbe.
  // Sauf une vraie question : « à quelle heure ouvre la bourse », « comment ouvrir un compte ».
  const verb = /^(.+?[ ,'])(ouvr(?:e|es|ez|ir)|ouvert|ouverture)(?= )/.exec(p);
  if (verb && !/\b(?:quand|quel|quelle|heure|pourquoi|comment|ou|qui|quoi|combien|pas|marche|bourse|si|faut)\b/.test(verb[1])) {
    const order = parse('ouvre' + text.slice(verb[0].length), config, apps);
    if (order.type !== 'question') return order;
  }
  if (/^(?:ouvr(?:e|es|ez|ir)|montre|affiche)(?: moi)? (?:tout|une (?:application|appli|app)|des (?:applications|applis|apps))$/.test(p)) return { type: 'applis', pas: 0 };
  if (/^(?:(?:ouvr(?:e|es|ez|ir)|montre|affiche)(?: moi)? )?(?:toutes )?(?:les |mes )?(?:toutes (?:les |mes )?)?(?:applications|applis|apps)(?: du mac)?$/.test(p)) return { type: 'applis', pas: 0 };
  if (/^(?:page |la page )?(?:suivante?|prochaine)(?: page)?$/.test(p)) return { type: 'applis', pas: 1 };
  if (/^(?:page |la page )?precedente?$/.test(p)) return { type: 'applis', pas: -1 };
  if (/^(?:retour|reviens|accueil|ferme (?:les|mes) (?:applications|applis|apps))$/.test(p)) return { type: 'accueil' };
  const m = /^(?:et |alors |donc )?(?:de |d'|m'|me |moi )?(ouvre|ouvres|ouvrez|ouvrir|ouvert|ouverture|remets|joue|lance|lances|lancer|demarre|demarrer|pars|partir|mets|met|mettre|va sur|aller sur|montre|affiche)(?:(?: moi| nous| toi| donc| ca| de)(?= ))* (.+)$/.exec(p);
  if (m) {
    const name = m[2].replace(/ (?:maintenant|tout de suite|pour moi)$/, '').replace(/ (?:sur|dans) (?:safari|internet|mon (?:mac|ordi|ordinateur)|l'ordi(?:nateur)?)$/, '');
    const said = text.slice(text.length - m[2].length).slice(0, name.length).replace(ARTICLE, '').replace(KIND, '');
    const sure = /^(?:ouv|lance|demarre)/.test(m[1]); // « mets du jazz » peut être une question, « ouvre » non
    const found = findAll(said, config, apps, sure ? Infinity : 2);
    if (found) return found;
    if (sure) return { type: 'cherche', nom: said, web: name !== m[2] || /\b(?:site|page) /.test(m[2]) };
  }
  // « ouvre » mal entendu (« sur Discord », « s'ouvre Slack ») : seulement si le nom, lui, est clair.
  const loose = /^(?:s'?ouvr[a-z]*|souvre|ouvr[a-z]*|sur|sous|ou|of|or|o)[ ,]+(.+)$/.exec(p);
  const heard = loose && findAll(text.slice(text.length - loose[1].length).replace(ARTICLE, ''), config, apps, 2);
  if (heard) return heard;
  const alone = find(text, config, apps, 0.6); // « Jarvis, Discord »
  if (alone) return alone;
  return { type: 'question', text: request };
}
// « ouvre », « coupe le » : la phrase n'est pas finie.
const unfinished = text => /^(?:ouvre|ouvrir|lance|demarre|mets|va sur|coupe|remets|montre|affiche)(?: moi)?(?: (?:le|la|les|l'|mon|ma|mes|l'application|l'app))?$/.test(plain(text).replace(/[^a-z']+/g, ' ').trim());
module.exports = { afterWake, parse, find, unfinished };
