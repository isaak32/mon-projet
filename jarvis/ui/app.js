import { readHand, Pointer, Picker } from './gesture.js';
import { createSphere } from './sphere.js';
import { createDial, localSession } from './cadran.js';

const $ = id => document.getElementById(id);
const ICONS = {
  chandeliers: 'M6 3v4m0 8v5M4 7h4v8H4zM13 6v3m0 6v3m-2-9h4v6h-4zM20 2v3m0 9v4m-2-13h4v9h-4z',
  bulle: 'M4 5h16v11H11l-5 4v-4H4zM9 10.5h.01M12 10.5h.01M15 10.5h.01',
  etoile: 'M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4',
  note: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  barres: 'M4 20V11m5.3 9V4m5.4 16v-7M20 20V8',
  cible: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 12h.01',
  calendrier: 'M4 6h16v14H4zM4 10.5h16M8 3v4m8-4v4',
  son: 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM16 10l4 4m0-4-4 4'
};

let sphere = { place() {}, point() {}, speak() {}, pulse() {} };
try { sphere = createSphere($('boule')); } catch (e) { console.error(e); }
jarvis.onVoice(on => sphere.speak(on));

/* ---------- Messages et bilan ---------- */
let messageTimer, homeTimer;
function say(text) {
  $('message').textContent = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { $('message').textContent = ''; }, Math.max(12000, text.length * 90));
}
function short(ms) {
  const m = Math.round(ms / 60000);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}
function showBilan(b) {
  $('total').textContent = b.total < 60000 ? 'Rien de mesuré pour le moment' : `${short(b.travail)} de travail sur ${short(b.total)}`;
  const max = Math.max(1, ...b.apps.map(a => a.ms));
  $('barres').replaceChildren(...b.apps.map(a => {
    const row = document.createElement('div'), name = document.createElement('span'), track = document.createElement('div'), bar = document.createElement('i'), time = document.createElement('span');
    row.className = 'ligne ' + a.type;
    name.textContent = a.name;
    bar.style.width = Math.max(1, a.ms / max * 100) + '%';
    time.textContent = short(a.ms);
    track.append(bar);
    row.append(name, track, time);
    return row;
  }));
  $('bons').replaceChildren(...b.bons.map(t => { const li = document.createElement('li'); li.textContent = t[0].toUpperCase() + t.slice(1); return li; }));
  if (b.total < 60000) say(b.texte);
  setHome(false);
  clearTimeout(homeTimer);
  homeTimer = setTimeout(() => setHome(true), 60000);
}
function setHome(on) { $('bilan').hidden = on; closeApps(); layout(); }

/* ---------- Cases ---------- */
let focusEnd = null;
async function activate(button) {
  sphere.pulse();
  if (!['bilan', 'focus', 'son'].includes(button.dataset.id)) say(`J'ouvre ${button.querySelector('span').textContent}…`); // l'app peut prendre un moment
  button.classList.add('ouvre');
  setTimeout(() => button.classList.remove('ouvre'), 500);
  try {
    show(await jarvis.activer(button.dataset.id));
  } catch (e) {
    console.error(e);
    say("Je n'ai pas réussi à ouvrir cette case.");
  }
}
function show(r) {
    if (r.bilan) { $('message').textContent = ''; showBilan(r.bilan); } else setHome(true);
    if ('focusEnd' in r) { focusEnd = r.focusEnd; tick(); }
    if (r.message) say(r.message);
}
const { cases, seances, focusMinutes } = await jarvis.config();
cases.forEach((c, i) => {
  const b = document.createElement('button');
  b.dataset.id = c.id;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  p.setAttribute('d', ICONS[c.icone] || ICONS.cible);
  svg.append(p);
  const badge = document.createElement('i');
  const cadre = svg.cloneNode();
  cadre.setAttribute('class', 'cadre');
  cadre.innerHTML = '<path d="M9.5 2.5 12 0l2.5 2.5M21.5 9.5 24 12l-2.5 2.5M14.5 21.5 12 24l-2.5-2.5M2.5 14.5 0 12l2.5-2.5"></path>';
  badge.append(svg, cadre);
  const label = document.createElement('span');
  label.textContent = c.nom;
  const text = document.createElement('div'), small = document.createElement('small');
  text.append(label, small);
  b.append(badge, text);
  b.onclick = () => activate(b);
  $(i < cases.length / 2 ? 'gauche' : 'droite').append(b);
});
const buttons = [...document.querySelectorAll('.cases button')];

/* ---------- Toutes les applications : pincer la boule ---------- */
const PER_PAGE = 24;
let list = [], page = 0, appsTimer;
function closeApps() { $('applis').hidden = true; document.body.classList.remove('grille'); clearTimeout(appsTimer); }
function stayOpen() { clearTimeout(appsTimer); appsTimer = setTimeout(closeApps, 60000); }
async function openApps() {
  sphere.pulse();
  setHome(true);
  list = await jarvis.applis();
  if (!list.length) return say("Je n'ai trouvé aucune application.");
  page = 0;
  $('applis').hidden = false;
  document.body.classList.add('grille');
  drawApps();
}
function turn(step) {
  page = Math.min(Math.ceil(list.length / PER_PAGE) - 1, Math.max(0, page + step));
  drawApps();
}
function drawApps() {
  stayOpen();
  const pages = Math.ceil(list.length / PER_PAGE);
  $('avant').disabled = page === 0;
  $('apres').disabled = page >= pages - 1;
  $('grille').replaceChildren(...list.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map(a => {
    const b = document.createElement('button'), icon = document.createElement('i'), name = document.createElement('span');
    name.textContent = a.nom;
    icon.textContent = a.nom[0].toUpperCase();
    b.append(icon, name);
    b.onclick = async () => {
      b.classList.add('ouvre');
      say(`J'ouvre ${a.nom}…`);
      const r = await jarvis.ouvrir(a.path).catch(e => { console.error(e); return { message: `Je n'ai pas réussi à ouvrir ${a.nom}.` }; });
      closeApps();
      say(r.message);
    };
    jarvis.icone(a.path).then(src => { if (src) { const img = new Image(); img.src = src; img.alt = ''; icon.replaceChildren(img); icon.className = 'image'; } }).catch(console.error);
    return b;
  }));
  say(pages > 1 ? `Page ${page + 1} sur ${pages}` : '');
}
$('globe').onclick = openApps;
$('retour').onclick = closeApps;
$('avant').onclick = () => turn(-1);
$('apres').onclick = () => turn(1);
jarvis.onApplis(async step => {
  if (step === null) { setHome(true); return; }
  if ($('applis').hidden) await openApps(); else turn(step);
});

/* ---------- Mise en place : la boule au centre, le cadran autour, un lien vers chaque case ---------- */
const links = buttons.map(() => {
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.innerHTML = '<path></path><path class="flux"></path><circle r="3"></circle>';
  $('liens').append(g);
  return g;
});
function layout() {
  const w = innerWidth, h = innerHeight, tall = h > w, small = !$('bilan').hidden;
  const full = tall ? Math.min(w * 0.44, h * 0.27) : Math.min(h * 0.385, w * 0.22);
  const R = small ? full * 0.52 : full, x = w / 2, y = small ? h * 0.1 + R * 1.07 : tall ? h * 0.36 : h / 2;
  sphere.place(x, y, R * 0.6);
  const g = $('globe'), r = R * 0.62;
  g.style.width = g.style.height = r * 2 + 'px';
  g.style.transform = `translate(${x - r}px, ${y - r}px)`;
  const d = $('cadran');
  d.style.width = d.style.height = full * 2.14 + 'px';
  d.style.transform = `translate(${x - R * 1.07}px, ${y - R * 1.07}px) scale(${R / full})`;
  $('liens').style.opacity = small || tall ? 0 : 1;
  buttons.forEach((b, i) => {
    const box = b.lastChild.getBoundingClientRect(), left = i < buttons.length / 2;
    const sx = (left ? box.right + 14 : box.left - 14), sy = box.top + box.height / 2;
    const a = Math.atan2((sy - y) * 0.8, sx - x), ex = x + Math.cos(a) * R * 1.09, ey = y + Math.sin(a) * R * 1.09;
    const bend = sx + (ex - sx) * 0.45, path = `M${sx} ${sy}H${bend}L${ex} ${ey}`;
    links[i].querySelectorAll('path').forEach(p => p.setAttribute('d', path));
    links[i].lastChild.setAttribute('cx', ex); links[i].lastChild.setAttribute('cy', ey);
  });
}
addEventListener('resize', layout);

/* ---------- Données en direct ---------- */
const dial = createDial($('heures'));
let today = { segments: [], parCase: {}, travail: 0, focus: 0 };
async function refresh() {
  today = await jarvis.jour();
  focusEnd = today.focusEnd;
  for (const b of buttons) {
    const id = b.dataset.id, ms = id === 'bilan' ? today.travail : today.parCase[id];
    b.querySelector('small').textContent = id === 'focus' ? (today.focus ? `${today.focus} terminé${today.focus > 1 ? 's' : ''} aujourd’hui` : '')
      : ms >= 60000 ? short(ms) + (id === 'bilan' ? ' de travail' : ' aujourd’hui') : '';
  }
  layout();
}

function tick() {
  const now = new Date();
  $('heure').textContent = now.toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit', hour12: false }).replace(/\s*h\s*/, ':');
  $('date').textContent = now.toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' });
  const label = document.querySelector('[data-id=focus] span');
  if (!label) return;
  const s = focusEnd ? Math.max(0, Math.ceil((focusEnd - now) / 1000)) : 0;
  label.textContent = focusEnd ? `Focus ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : cases.find(c => c.id === 'focus').nom;
}
function clock() {
  tick();
  const now = new Date();
  dial.draw({ now, sessions: seances.map(s => localSession(s, now)), segments: today.segments, focus: focusEnd ? 1 - Math.max(0, focusEnd - now) / (focusMinutes * 60000) : null });
}
layout();
clock();
setInterval(clock, 1000);
refresh().then(clock).catch(console.error);
setInterval(() => refresh().catch(console.error), 20000);
jarvis.onMessage(say);
jarvis.onFocus(end => { focusEnd = end; tick(); });

/* ---------- Voix ---------- */
const VOICE = {
  absente: 'Voix pas installée', demarre: 'La voix se prépare…', coupee: 'Micro coupé', prete: 'Dis « Jarvis »', attend: 'Je t’écoute…',
  compris: t => `« ${t} »`, reflechit: t => `Je réfléchis : « ${t} »`
};
jarvis.onEcoute(({ etat, texte }) => {
  const v = VOICE[etat];
  $('micro').textContent = typeof v === 'function' ? v(texte) : v;
  $('micro').classList.toggle('vif', ['attend', 'compris', 'reflechit'].includes(etat));
  if (['compris', 'attend'].includes(etat)) sphere.pulse();
});
jarvis.onResultat(show);
// La voix de Jarvis : jouée ici pour que la boule bouge au vrai son.
const out = new AudioContext(), entry = out.createGain(), meter = out.createAnalyser();
{
  const low = out.createBiquadFilter(), clear = out.createBiquadFilter(), room = out.createConvolver(), wet = out.createGain();
  low.type = 'highpass'; low.frequency.value = 70;
  clear.type = 'peaking'; clear.frequency.value = 3200; clear.gain.value = 2.5;
  const n = out.sampleRate * 0.35, tail = out.createBuffer(2, n, out.sampleRate); // très légère résonance de salle
  for (let c = 0; c < 2; c++) { const d = tail.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 4); }
  room.buffer = tail; wet.gain.value = 0.12;
  entry.connect(low).connect(clear);
  clear.connect(out.destination); clear.connect(meter); clear.connect(room).connect(wet).connect(out.destination);
  meter.fftSize = 512;
}
let playing = [], playAt = 0;
function hush() { for (const s of playing) { s.onended = null; s.stop(); } playing = []; playAt = 0; sphere.speak(false); }
jarvis.onTaire(hush);
jarvis.onParole(({ id, samples, sampleRate, done }) => {
  if (done) { const wait = Math.max(0, playAt - out.currentTime) * 1000; setTimeout(() => jarvis.fini(id), wait + 100); return; }
  const buffer = out.createBuffer(1, samples.length, sampleRate), source = out.createBufferSource();
  buffer.copyToChannel(samples, 0);
  source.buffer = buffer;
  source.connect(entry);
  playAt = Math.max(playAt, out.currentTime + 0.05);
  source.start(playAt);
  playAt += buffer.duration + 0.12;
  playing.push(source);
  source.onended = () => { playing = playing.filter(s => s !== source); if (!playing.length) sphere.speak(false); };
  sphere.speak(() => { meter.getFloatTimeDomainData(wave); let e = 0; for (const v of wave) e += v * v; return Math.min(1, Math.sqrt(e / wave.length) * 6); });
});
const wave = new Float32Array(meter.fftSize);
async function startMicro() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const audio = new AudioContext({ sampleRate: 16000 });
  await audio.audioWorklet.addModule('micro.js');
  const node = new AudioWorkletNode(audio, 'micro', { numberOfOutputs: 0 });
  node.port.onmessage = e => jarvis.audio(e.data);
  audio.createMediaStreamSource(stream).connect(node);
  stream.getAudioTracks()[0].onended = () => { audio.close(); retryMicro(); };
}
function retryMicro() {
  setTimeout(() => startMicro().catch(retryMicro), 5000);
}
startMicro().catch(e => { console.error(e); $('micro').textContent = e.name === 'NotAllowedError' ? 'Micro refusé dans les réglages du Mac' : 'Aucun micro'; retryMicro(); });

/* ---------- Main ---------- */
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];
const canvas = $('main'), ctx = canvas.getContext('2d'), color = getComputedStyle(document.documentElement).getPropertyValue('--marque').trim();
function drawHand(points) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!points) return;
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  for (const [a, b] of BONES) {
    ctx.moveTo((1 - points[a].x) * canvas.width, points[a].y * canvas.height);
    ctx.lineTo((1 - points[b].x) * canvas.width, points[b].y * canvas.height);
  }
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  for (const i of [4, 8]) { ctx.beginPath(); ctx.arc((1 - points[i].x) * canvas.width, points[i].y * canvas.height, 5, 0, 7); ctx.fill(); }
}
// La case sous le doigt, ou la plus proche si on tombe juste à côté.
function target(x, y) {
  let best = null, dist = innerHeight * 0.05;
  for (const b of $('applis').hidden ? [...buttons, $('globe')] : $('applis').querySelectorAll('button:not(:disabled)')) {
    const r = b.getBoundingClientRect();
    const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    if (d < dist) { best = b; dist = d; }
  }
  return best;
}
const pointer = new Pointer(), picker = new Picker();
let lastActive = -Infinity, status = '', goal = null, shown = null, aimed = null;
function setStatus(t) { if (t !== status) $('camera').textContent = status = t; }
function setAim(b) {
  if (b === aimed) return;
  aimed?.classList.remove('vise');
  aimed = b;
  b?.classList.add('vise');
  buttons.forEach((x, i) => { links[i].classList.toggle('vise', x === b); });
}
function onHand(points, aspect, t) {
  const p = pointer.update(points ? readHand(points, aspect) : null, t);
  drawHand(p.active || p.arming ? points : null);
  setStatus(p.active ? 'Vise une case ou la boule, puis touche tes doigts.' : p.arming ? 'Garde la main levée…' : 'En veille. Lève la main ouverte pour commander.');
  $('main').style.opacity = p.active ? 1 : 0.5;
  // Une main perdue un instant n'est pas une main levée : sinon Jarvis recouvrirait ce qu'elle vient d'ouvrir.
  if (p.active) { if (t - lastActive > 1500) jarvis.lever(); lastActive = t; }
  goal = p.active ? p : null;
  if (!p.active) { setAim(null); picker.update(null, p, t); return p; }
  // Pendant le pincement, la case visée ne change plus.
  if (!p.closed) setAim(target(p.x * innerWidth, p.y * innerHeight));
  $('curseur').classList.toggle('pince', p.closed);
  $('prise').style.strokeDasharray = `${p.closed ? 100 : p.grip * 100} 100`;
  const chosen = picker.update(aimed, p, t);
  if (chosen) chosen.click();
  if (!$('applis').hidden) stayOpen();
  return p;
}
// Le curseur glisse à la cadence de l'écran, pas à celle de la caméra.
let lastDraw = 0;
(function glide(t) {
  requestAnimationFrame(glide);
  const dt = Math.min(0.1, (t - lastDraw) / 1000); lastDraw = t;
  $('curseur').toggleAttribute('hidden', !goal);
  if (!goal) { if (shown) sphere.point(0, 0); shown = null; return; }
  shown ??= { x: goal.x, y: goal.y };
  const k = 1 - Math.exp(-dt * 24);
  shown.x += (goal.x - shown.x) * k; shown.y += (goal.y - shown.y) * k;
  $('curseur').style.transform = `translate(${shown.x * innerWidth}px, ${shown.y * innerHeight}px)`;
  sphere.point(shown.x * 2 - 1, shown.y * 2 - 1);
})(0);

async function startCamera() {
  const { FilesetResolver, HandLandmarker } = await import('/vision/vision_bundle.mjs');
  const files = await FilesetResolver.forVisionTasks('/vision/wasm');
  const make = delegate => HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: '/vendor/hand_landmarker.task', delegate }, runningMode: 'VIDEO', numHands: 1,
    minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.25, minTrackingConfidence: 0.25 // une main qui pince est moins reconnaissable : on la garde
  });
  let delegate = 'GPU', detector = await make(delegate).catch(() => make(delegate = 'CPU'));
  const video = document.createElement('video');
  video.muted = true;
  const open = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, frameRate: { ideal: 60 } } });
    stream.getVideoTracks()[0].onended = () => { setStatus('Caméra débranchée. Je réessaie…'); onLost(); };
    video.srcObject = stream;
    await video.play();
  };
  const onLost = () => setTimeout(() => open().catch(onLost), 5000);
  await open().catch(e => {
    console.error(e);
    setStatus(e.name === 'NotAllowedError' ? 'Caméra refusée. Autorise Jarvis dans Réglages, Confidentialité, Caméra. La souris marche quand même.' : 'Aucune caméra disponible. Je réessaie… La souris marche quand même.');
    onLost();
  });
  let visible = true;
  jarvis.onVisible(on => { visible = on; if (!on) onHand(null, 1, performance.now() + 1000); });
  let lastTime = -1, paused = false, resting = false, lastRun = 0;
  const failed = async e => {
    console.error(e);
    paused = true;
    if (delegate === 'CPU') return setStatus('Le suivi des doigts s’est arrêté. La souris marche quand même.');
    detector = await make(delegate = 'CPU');
    paused = false;
  };
  (function loop() {
    requestAnimationFrame(loop);
    if (!visible || paused || video.readyState < 2 || video.currentTime === lastTime) return;
    const t = performance.now();
    if (resting && t - lastRun < 90) return; // en veille, on regarde moins souvent
    lastTime = video.currentTime; lastRun = t;
    let points;
    try { points = detector.detectForVideo(video, t).landmarks[0]; } catch (e) { failed(e).catch(console.error); return; }
    const p = onHand(points, video.videoWidth / video.videoHeight, t);
    resting = !p.active && !p.arming;
  })();
}
startCamera().catch(e => { console.error(e); setStatus('Le suivi des doigts n’a pas démarré. La souris marche quand même.'); });
