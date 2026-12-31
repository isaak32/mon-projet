// Temps passé par application, à partir de relevés réguliers.
const MAX_GAP = 20000; // au-delà, l'ordinateur dormait : on ne compte pas le trou

function dayKey(t) {
  const d = new Date(t);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

function addSample(segments, name, t) {
  const last = segments[segments.length - 1];
  const close = last && t - last.end <= MAX_GAP;
  if (close && last.name === name) last.end = t;
  else segments.push({ name, start: close ? last.end : t, end: t });
}

// "https://www.youtube.com/watch?v=1" -> "YouTube". Seul le domaine sort d'ici.
function siteName(url, sites) {
  let host;
  try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) return null; host = u.hostname.replace(/^www\./, ''); } catch { return null; }
  for (let h = host; h.includes('.'); h = h.slice(h.indexOf('.') + 1)) if (sites[h]) return sites[h];
  return host;
}

function duree(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return "moins d'une minute";
  const h = Math.floor(m / 60), r = m % 60;
  const min = n => `${n} minute${n > 1 ? 's' : ''}`;
  if (!h) return min(r);
  return `${h} heure${h > 1 ? 's' : ''}${r ? ' ' + r : ''}`;
}

function summarize(day, config, yesterday) {
  const segs = day.segments || [];
  const totals = {};
  for (const s of segs) totals[s.name] = (totals[s.name] || 0) + s.end - s.start;
  const apps = Object.entries(totals).map(([name, ms]) => ({
    name, ms, type: config.travail.includes(name) ? 'travail' : config.loisirs.includes(name) ? 'loisir' : 'autre'
  })).filter(a => a.ms > 0).sort((a, b) => b.ms - a.ms);
  const sum = type => apps.filter(a => a.type === type).reduce((n, a) => n + a.ms, 0);
  const total = apps.reduce((n, a) => n + a.ms, 0), travail = sum('travail'), loisir = sum('loisir');

  // Plus long bloc de travail, en tolérant deux minutes d'interruption.
  let best = 0, start = null, end = null;
  for (const s of segs) {
    if (!config.travail.includes(s.name)) continue;
    if (start === null || s.start - end > 120000) start = s.start;
    end = s.end;
    best = Math.max(best, end - start);
  }
  const focus = day.focus || 0;
  const bons = [];
  if (best >= 20 * 60000) bons.push(`un bloc de travail de ${duree(best)} sans décrocher`);
  if (focus) bons.push(`${focus} session${focus > 1 ? 's' : ''} focus terminée${focus > 1 ? 's' : ''}`);
  if (travail > loisir && travail >= 10 * 60000 && loisir) bons.push('plus de travail que de loisirs');
  if (yesterday) {
    const diff = travail - summarize(yesterday, config).travail;
    if (diff >= 10 * 60000) bons.push(`${duree(diff)} de travail de plus qu'hier`);
  }

  let texte;
  if (total < 60000) texte = "Je n'ai presque rien mesuré aujourd'hui. Reviens me voir un peu plus tard.";
  else {
    texte = `Aujourd'hui, tu as passé ${duree(total)} devant l'ordinateur, dont ${travail >= 60000 ? duree(travail) : 'presque rien'} de travail. `;
    texte += 'Dans le détail : ' + apps.filter(a => a.ms >= 60000).slice(0, 4).map(a => `${a.name}, ${duree(a.ms)}`).join(' ; ') + '. ';
    texte += bons.length ? `Ce que tu as fait de bon : ${bons.join(', ')}.` : "Pas encore de bloc de 20 minutes sans interruption. Lance un focus pour en faire un.";
  }
  return { total, travail, loisir, focus, best, apps: apps.slice(0, 6), bons, texte };
}
// La journée pour le cadran : heures locales décimales, morceaux voisins du même type réunis.
function timeline(segments, config) {
  const hour = t => { const d = new Date(t); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };
  const out = [];
  for (const s of segments) {
    const type = config.travail.includes(s.name) ? 'travail' : 'autre', last = out[out.length - 1];
    if (last && last.type === type && s.start - last.to < 60000) last.to = s.end;
    else out.push({ type, from: s.start, to: s.end });
  }
  return out.filter(s => s.to > s.from).map(s => ({ type: s.type, start: hour(s.from), end: hour(s.to) }));
}
module.exports = { timeline, dayKey, addSample, siteName, duree, summarize };
