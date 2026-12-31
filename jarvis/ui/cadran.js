// Le cadran autour de la boule : 24 heures, séances de marché, ta journée, le focus.
const TAU = Math.PI * 2;

// Heure locale d'ouverture et de fermeture d'une séance, et si elle est ouverte.
export function localSession(s, now) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: s.fuseau, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(now).map(x => [x.type, x.value]));
  const there = +p.hour + p.minute / 60, here = now.getHours() + now.getMinutes() / 60;
  const local = h => (((h - there + here) % 24) + 24) % 24;
  return { nom: s.nom, start: local(s.ouvre), length: s.ferme - s.ouvre, open: !['Sat', 'Sun'].includes(p.weekday) && there >= s.ouvre && there < s.ferme };
}

export function createDial(canvas) {
  const c = canvas.getContext('2d');
  const at = h => h / 24 * TAU - Math.PI / 2; // minuit en haut
  let R = 1;
  const arc = (r, a, b, width, color, cap = 'butt') => {
    c.beginPath(); c.arc(0, 0, r * R, a, b); c.lineWidth = width * R; c.strokeStyle = color; c.lineCap = cap; c.stroke();
  };
  const ray = (a, r1, r2, width, color) => {
    c.beginPath(); c.moveTo(Math.cos(a) * r1 * R, Math.sin(a) * r1 * R); c.lineTo(Math.cos(a) * r2 * R, Math.sin(a) * r2 * R);
    c.lineWidth = width * R; c.strokeStyle = color; c.stroke();
  };
  // Texte courbé, retourné dans la moitié du bas pour rester lisible. Rend l'angle occupé.
  function curved(text, r, start, color) {
    c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle';
    const widths = [...text].map(ch => (c.measureText(ch).width + R * 0.002) / (r * R)), span = widths.reduce((a, b) => a + b, 0);
    const flip = Math.sin(start + span / 2) > 0;
    let a = flip ? start + span : start;
    [...text].forEach((ch, i) => {
      const m = a + (flip ? -1 : 1) * widths[i] / 2;
      c.save(); c.rotate(m); c.translate(r * R, 0); c.rotate(flip ? -Math.PI / 2 : Math.PI / 2); c.fillText(ch, 0, 0); c.restore();
      a += (flip ? -1 : 1) * widths[i];
    });
    return span;
  }
  function draw({ now, sessions, segments, focus }) {
    const size = canvas.clientWidth, ratio = Math.min(devicePixelRatio, 2);
    if (!size) return;
    if (canvas.width !== Math.round(size * ratio)) canvas.width = canvas.height = Math.round(size * ratio);
    c.setTransform(1, 0, 0, 1, canvas.width / 2, canvas.height / 2);
    c.clearRect(-canvas.width, -canvas.height, canvas.width * 2, canvas.height * 2);
    R = canvas.width / 2 / 1.07;
    const hour = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
    c.font = `600 ${Math.max(13 * ratio, R * 0.034)}px ${getComputedStyle(document.body).fontFamily}`;

    // Graduations : un trait par 10 minutes, la partie écoulée de la journée allumée.
    for (let i = 0; i < 144; i++) {
      const h = i / 6, whole = i % 6 === 0, past = h <= hour;
      ray(at(h), whole ? 0.945 : 0.96, 0.98, whole ? 0.005 : 0.003, past ? (whole ? '#d2a8ff' : '#8b5cf6') : '#3a2866');
    }
    for (let h = 0; h < 24; h += 3) {
      c.fillStyle = h <= hour ? '#ffffff' : '#a99fc0'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(h + ' h', Math.cos(at(h)) * R * 1.028, Math.sin(at(h)) * R * 1.028);
    }
    // Séances de marché, à l'heure locale.
    sessions.forEach((s, i) => {
      const r = 0.905 - i * 0.046, start = at(s.start), end = start + s.length / 24 * TAU, live = s.open;
      const span = curved(s.nom, r, start, live ? '#ffffff' : '#a99fc0') + 0.03;
      arc(r, start + span, end, live ? 0.014 : 0.004, live ? '#a45cff' : '#5b3aa3');
      if (live) { // progression de la séance ouverte
        const n = at(s.start + ((hour - s.start + 24) % 24));
        if (n > start + span) arc(r, start + span, n, 0.014, '#e3c8ff');
      }
      ray(end, r - 0.014, r + 0.014, 0.005, live ? '#e3c8ff' : '#5b3aa3');
    });
    // Ta journée : ce que tu as vraiment fait, à l'heure où tu l'as fait.
    arc(0.765, 0, TAU, 0.003, '#2b1a52');
    for (const s of segments) arc(0.765, at(s.start), Math.max(at(s.start) + 0.006, at(s.end)), s.type === 'travail' ? 0.022 : 0.012, s.type === 'travail' ? '#d95cf0' : '#6f6488');
    // Focus en cours.
    if (focus !== null) { arc(0.735, 0, TAU, 0.008, '#2b1a52'); arc(0.735, -Math.PI / 2, -Math.PI / 2 + focus * TAU, 0.008, '#ffffff', 'round'); }
    // Aiguille de maintenant.
    const a = at(hour);
    ray(a, 0.735, 0.985, 0.004, '#ffffff');
    c.save(); c.rotate(a); c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(R * 0.99, 0); c.lineTo(R * 0.965, R * 0.014); c.lineTo(R * 0.94, 0); c.lineTo(R * 0.965, -R * 0.014); c.fill(); c.restore();
  }
  return { draw };
}
