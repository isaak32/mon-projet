// La boule : le signe d'Elave, taillé en relief et courbé quatre fois autour d'une sphère vivante.
import * as THREE from 'three';
import { EffectComposer } from '/three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '/three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '/three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '/three/examples/jsm/postprocessing/OutputPass.js';

// Moitié gauche du signe (centre 0,0 ; pointes à ±1). La droite est son miroir.
const LEFT = [
  { pts: [[0, 1], [-0.46, 0.54], [-0.11, 0.74], [-0.11, -0.88], [0, -1]], left: ['#d2a8ff', '#8f45f5'], right: ['#7a2bf0', '#5a16c9'] },
  { pts: [[-0.22, 0.59], [-0.45, 0.38], [-0.45, -0.55], [-0.22, -0.77]], left: ['#a45cff', '#c493ff'], right: ['#a45cff', '#c493ff'] },
  { pts: [[-0.52, 0.47], [-1, 0], [-0.82, 0.02]], left: ['#6a35e0', '#8a4dff'], right: ['#6a35e0', '#8a4dff'] },
  { pts: [[-1, 0], [-0.55, -0.44], [-0.55, 0.17], [-0.63, -0.1], [-0.82, 0.02]], left: ['#9a4dff', '#d95cf0'], right: ['#9a4dff', '#d95cf0'] }
];
const LON = Math.PI / 4, LAT = 1.02;

function onSphere([x, y], r) {
  const lon = x * LON, lat = y * LAT;
  return new THREE.Vector3(Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat)).multiplyScalar(r);
}
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
function split([a, b, c], n) { // petits triangles, pour suivre la courbe
  if (!n) return [[a, b, c]];
  const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
  return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]].flatMap(t => split(t, n - 1));
}
function markGeometry(outer, inner) {
  const pos = [], normal = [], col = [];
  const tri = (vs, colors, flat) => {
    const n = flat && new THREE.Vector3().subVectors(vs[1], vs[0]).cross(new THREE.Vector3().subVectors(vs[2], vs[0])).normalize();
    vs.forEach((v, i) => { pos.push(...v); normal.push(...(n || v.clone().normalize())); col.push(colors[i].r, colors[i].g, colors[i].b); });
  };
  for (const { pts, left, right } of LEFT) for (const side of [1, -1]) {
    let poly = pts.map(([x, y]) => [x * side, y]);
    if (THREE.ShapeUtils.area(poly.map(p => new THREE.Vector2(...p))) < 0) poly = poly.reverse();
    const [top, bottom] = (side === 1 ? left : right).map(c => new THREE.Color(c));
    const ys = poly.map(p => p[1]), hi = Math.max(...ys), lo = Math.min(...ys);
    const color = p => top.clone().lerp(bottom, (hi - p[1]) / (hi - lo));
    for (const f of THREE.ShapeUtils.triangulateShape(poly.map(p => new THREE.Vector2(...p)), []))
      for (const t of split(f.map(i => poly[i]), 4)) tri(t.map(p => onSphere(p, outer)), t.map(color));
    poly.forEach((a, i) => { // tranche
      const b = poly[(i + 1) % poly.length], N = 16;
      for (let k = 0; k < N; k++) {
        const at = q => [a[0] + (b[0] - a[0]) * q / N, a[1] + (b[1] - a[1]) * q / N];
        const p = at(k), q = at(k + 1), dark = c => color(c).multiplyScalar(0.45), cp = dark(p), cq = dark(q);
        const po = onSphere(p, outer), qo = onSphere(q, outer), pi = onSphere(p, inner), qi = onSphere(q, inner);
        tri([pi, qi, qo], [cp, cq, cq], true); tri([pi, qo, po], [cp, cq, cp], true);
      }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
function dots(count, radius, size, opacity) {
  const p = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const y = 1 - 2 * (i + 0.5) / count, r = Math.sqrt(1 - y * y), a = i * 2.399963;
    p.set([Math.cos(a) * r * radius, y * radius, Math.sin(a) * r * radius], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ color: '#b794ff', size, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
}
// Contours lumineux : le bord de chaque pièce, et une gravure à l'intérieur.
function outlineGeometry(r) {
  const pos = [];
  for (const { pts } of LEFT) for (const side of [1, -1]) {
    const cx = pts.reduce((n, p) => n + p[0], 0) / pts.length, cy = pts.reduce((n, p) => n + p[1], 0) / pts.length;
    for (const k of pts.length === 4 ? [1, 0.8, 0.62] : [1]) pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length], N = 14, q = t => onSphere([(cx + (a[0] + (b[0] - a[0]) * t - cx) * k) * side, cy + (a[1] + (b[1] - a[1]) * t - cy) * k], r);
      for (let j = 0; j < N; j++) pos.push(...q(j / N), ...q((j + 1) / N));
    });
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
}
const time = { value: 0 }, energyU = { value: 0 }, wave = { value: 9 };

// Pièces en métal violet : fines rainures et reflet qui balaie la boule.
function plateMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.55, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { time, energyU, wave });
    sh.vertexShader = 'varying vec3 vP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vP = position;');
    sh.fragmentShader = 'varying vec3 vP; uniform float time, energyU, wave;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float lat = asin(clamp(normalize(vP).y, -1., 1.)), lon = atan(vP.x, vP.z), up = step(.985, length(vP));
        float groove = smoothstep(.42, .5, abs(fract(lat * 14.) - .5)) * up;
        float cell = step(.72, fract(sin(dot(floor(vec2(lon * 16., lat * 28.)), vec2(12.9, 78.2))) * 43758.5)) * up;
        diffuseColor.rgb *= 1. - .5 * groove - .22 * cell;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float sweep = exp(-pow((lat - (fract(time * .11) * 4.4 - 2.2)) * 7., 2.));
        float shock = exp(-pow((length(vec2(lon, lat)) - wave * 2.6) * 5., 2.)) * step(wave, 1.);
        totalEmissiveRadiance += diffuseColor.rgb * (sweep * (.5 + groove) + shock * 1.6 + energyU * .35);
        totalEmissiveRadiance += vec3(.75, .5, 1.) * groove * cell * (.35 + .35 * sin(time * 2. + lat * 40.));`);
  };
  return m;
}
// Cœur : grille d'alvéoles qui s'allument, comme un processeur sous la coque.
const heartMaterial = () => new THREE.ShaderMaterial({
  uniforms: { time, energyU, wave },
  vertexShader: 'varying vec3 p, n, v; void main(){ p = normalize(position); vec4 m = modelViewMatrix * vec4(position,1.); n = normalize(normalMatrix*normal); v = normalize(-m.xyz); gl_Position = projectionMatrix*m; }',
  fragmentShader: `varying vec3 p, n, v; uniform float time, energyU, wave;
    float hash(vec2 q){ return fract(sin(dot(q, vec2(127.1,311.7))) * 43758.5453); }
    vec3 hex(vec2 u){ vec2 r = vec2(1.,1.732), h = r*.5; vec2 a = mod(u,r)-h, b = mod(u-h,r)-h; vec2 g = dot(a,a)<dot(b,b)?a:b; vec2 q = abs(g); return vec3(.5 - max(dot(q, normalize(r)), q.x), u - g); }
    void main(){
      vec2 u = vec2(atan(p.x,p.z) * 11.459, asin(clamp(p.y,-1.,1.)) * 11.4); // 72 alvéoles par tour
      vec3 h = hex(u); float d = hash(h.yz), fade = smoothstep(1.35, .9, abs(asin(p.y)));
      float edge = smoothstep(.07, .0, h.x) * fade;
      float lit = smoothstep(.75, 1., sin(time * (.4 + d) + d * 40.)) * step(.72, d) * fade;
      float ripple = exp(-pow((acos(clamp(p.z,-1.,1.)) - wave * 3.2) * 4., 2.)) * step(wave, 1.);
      float rim = pow(1. - max(dot(normalize(n), normalize(v)), 0.), 2.2);
      vec3 col = vec3(.022,.008,.06) + vec3(.30,.12,.72) * edge * (.45 + energyU) + vec3(.62,.25,1.) * lit * (.55 + energyU) + vec3(.8,.4,1.) * ripple * (.3 + edge) + vec3(.42,.16,1.) * rim * (.8 + energyU);
      gl_FragColor = vec4(col, 1.);
    }`
});
// Arcs de données : un trait de lumière qui voyage d'un point à l'autre de la coque.
function dataArcs(count) {
  const group = new THREE.Group();
  const rnd = i => { const x = Math.sin(i * 91.7) * 43758.5; return x - Math.floor(x); };
  const point = i => { const y = rnd(i) * 1.5 - 0.75, a = rnd(i + 0.5) * 6.283, r = Math.sqrt(1 - y * y); return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r); };
  for (let i = 0; i < count; i++) {
    const a = point(i + 1), b = point(i + 60);
    if (a.angleTo(b) > 1.2) b.lerp(a, 0.6).normalize();
    const curve = new THREE.QuadraticBezierCurve3(a.clone().multiplyScalar(1.01), a.clone().add(b).normalize().multiplyScalar(1.04 + a.angleTo(b) * a.angleTo(b) * 0.3), b.clone().multiplyScalar(1.01));
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.0018, 5), new THREE.ShaderMaterial({
      uniforms: { time, k: { value: rnd(i + 0.2) }, energyU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying float x; void main(){ x = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'varying float x; uniform float time, k, energyU; void main(){ float h = fract(time * (.14 + k * .16) + k) * 1.6 - .1; float t = smoothstep(h - .38, h, x) * step(x, h); gl_FragColor = vec4(mix(vec3(.5,.25,1.), vec3(1.,.8,1.), t), t * 1.1 + .07 + energyU * .1); }'
    })));
  }
  return group;
}
// Anneaux de gyroscope : segments, crans et tête lumineuse.
function gyro(r, segments, x, y, speed) {
  const holder = new THREE.Group(), spin = new THREE.Group();
  const dim = new THREE.MeshBasicMaterial({ color: '#5b2fc4' }), hot = new THREE.MeshBasicMaterial({ color: '#dcb8ff' });
  for (let i = 0; i < segments; i++) {
    const g = new THREE.TorusGeometry(r, i % 3 ? 0.0025 : 0.0045, 6, 50, 6.283 / segments * (i % 3 ? 0.9 : 0.55));
    const m = new THREE.Mesh(g, i % 3 ? dim : hot); m.rotation.z = i / segments * 6.283; spin.add(m);
  }
  const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.022, 0.003, 0.003), dim, 120), o = new THREE.Object3D();
  for (let i = 0; i < 120; i++) { const a = i / 120 * 6.283; o.position.set(Math.cos(a) * (r + 0.025), Math.sin(a) * (r + 0.025), 0); o.rotation.z = a; o.updateMatrix(); ticks.setMatrixAt(i, o.matrix); }
  spin.add(ticks); holder.add(spin); holder.rotation.set(x, y, 0);
  return { holder, spin, speed };
}
const haloMaterial = () => new THREE.ShaderMaterial({
  uniforms: { energyU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: 'varying vec2 q; void main(){ q = uv - .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: 'varying vec2 q; uniform float energyU; void main(){ float d = length(q) * 2.; gl_FragColor = vec4(vec3(.36,.12,.95) * pow(max(0., 1. - d), 2.2) * (.55 + energyU * .7), 1.); }'
});

export function createSphere(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
  camera.position.z = 5;
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.5, 0.62));
  composer.addPass(new OutputPass());
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const tilt = new THREE.Group(), ball = new THREE.Group();
  const geometry = markGeometry(1, 0.9), metal = plateMaterial();
  const lines = outlineGeometry(1.004), lineMaterial = new THREE.LineBasicMaterial({ color: '#d9b8ff', transparent: true, opacity: 0.7 });
  const plates = [0, 1, 2, 3].map(i => {
    const g = new THREE.Group(); g.add(new THREE.Mesh(geometry, metal), new THREE.LineSegments(lines, lineMaterial));
    g.rotation.y = i * Math.PI / 2; ball.add(g); return g;
  });
  ball.add(new THREE.Mesh(new THREE.SphereGeometry(0.86, 96, 64), heartMaterial()), dataArcs(18));
  const shell = dots(3200, 1.07, 0.009, 0.5);

  // Ceinture de poussière.
  const N = 3600, belt = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { const a = Math.random() * 6.283, r = 1.27 + Math.pow(Math.random(), 2) * 0.2; belt.set([Math.cos(a) * r, (Math.random() - 0.5) * 0.03, Math.sin(a) * r], i * 3); }
  const dust = dots(1, 1, 0.011, 0.75);
  dust.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(belt, 3));
  const orbit = new THREE.Group(); orbit.add(dust); orbit.rotation.set(0.32, 0, -0.3);

  const gyros = [gyro(1.13, 9, 1.2, 0.3, 0.3), gyro(1.2, 12, 1.75, -0.45, -0.22)];

  // Couronne de barres qui bougent quand Jarvis parle.
  const BARS = 150, bars = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.011), new THREE.MeshBasicMaterial({ color: '#a45cff' }), BARS), dummy = new THREE.Object3D();
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), haloMaterial()); halo.position.z = -1.2;
  tilt.add(ball, shell, orbit, ...gyros.map(g => g.holder));
  scene.add(tilt, bars, halo, new THREE.AmbientLight('#9b7bff', 1.1));
  const key = new THREE.DirectionalLight('#ffffff', 2.1); key.position.set(-2.5, 3, 3.5);
  const pink = new THREE.DirectionalLight('#e05cff', 2); pink.position.set(3, -2, 1.5);
  const back = new THREE.DirectionalLight('#5a7bff', 2); back.position.set(2, 2, -2);
  scene.add(key, pink, back);

  // Étoiles lointaines, en léger parallaxe avec le doigt.
  const far = new Float32Array(900 * 3);
  for (let i = 0; i < 900; i++) far.set([(Math.random() - 0.5) * 26, (Math.random() - 0.5) * 16, -6 - Math.random() * 6], i * 3);
  const stars = dots(1, 1, 0.022, 0.4);
  stars.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(far, 3));
  scene.add(stars);

  let w = 0, h = 0, goal = null, view = null, quality = 1, slow = 0;
  const resize = () => {
    w = innerWidth; h = innerHeight;
    const ratio = quality * Math.min(devicePixelRatio, Math.sqrt(2.6e6 / (w * h))); // borne le travail sur les grands écrans
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    composer.setPixelRatio(ratio); composer.setSize(w, h);
    camera.aspect = w / h;
  };
  addEventListener('resize', resize); resize();
  function frameCamera() {
    camera.zoom = view.r / (0.3558 * h); // rayon voulu de la boule, en pixels
    camera.setViewOffset(w, h, w / 2 - view.x, h / 2 - view.y, w, h);
  }

  let aim = { x: 0, y: 0 }, energy = 0, speaking = false, kick = 0, turn = 0, turned = 0, last = 0, born = null;
  const ease = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  function frame(t) {
    requestAnimationFrame(frame);
    if (t - last < 30 || !goal) return; // 30 images par seconde : l'app reste ouverte toute la journée
    // Si la machine peine, on réduit la finesse de la boule pour garder le curseur fluide.
    slow = t - last > 48 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 40 && quality > 0.5) { quality *= 0.8; slow = 0; resize(); }
    const dt = Math.min(0.1, (t - last) / 1000), near = k => Math.min(1, dt * k); last = t;
    born ??= t;
    const age = calm ? 99 : (t - born) / 1000;
    view ??= { ...goal };
    for (const k of ['x', 'y', 'r']) view[k] += (goal[k] - view[k]) * near(5);
    frameCamera();
    if (!calm) time.value += dt;
    energy += ((typeof speaking === 'function' ? speaking() : speaking ? 0.55 + 0.45 * Math.sin(t / 90) * Math.sin(t / 37) : 0) - energy) * near(14);
    energyU.value = energy;
    wave.value += dt * 0.9;
    kick *= Math.exp(-dt * 3);
    turned += (turn - turned) * near(3.5);
    ball.rotation.y = turned + (calm ? 0 : Math.sin(t / 2600) * 0.2) - (1 - ease(age / 2.4)) * 3; // le signe reste face à la personne
    plates.forEach((p, i) => p.scale.setScalar(1 + (1 - ease((age - 0.3 - i * 0.15) / 1.6)) * 1.4 + kick * 0.05)); // les pièces s'assemblent au démarrage
    tilt.rotation.x += (aim.y * 0.22 - tilt.rotation.x) * near(4);
    tilt.rotation.y += (aim.x * 0.3 - tilt.rotation.y) * near(4);
    stars.position.x += (-aim.x * 0.4 - stars.position.x) * near(2);
    stars.position.y += (aim.y * 0.3 - stars.position.y) * near(2);
    if (!calm) {
      gyros.forEach(g => { g.spin.rotation.z += dt * g.speed * (1 + kick * 6); });
      dust.rotation.y += dt * 0.09 * (1 + kick * 8);
      shell.rotation.y -= dt * 0.05;
    }
    tilt.scale.setScalar(1 + energy * 0.03);
    for (let i = 0; i < BARS; i++) {
      const a = i / BARS * 6.283, n = Math.abs(Math.sin(i * 0.7 + t / 160) * Math.sin(i * 0.23 - t / 240) * Math.sin(i * 1.9 + t / 90));
      const len = 0.018 + energy * 0.13 * n + (calm ? 0 : 0.012 * Math.sin(a * 6 + t / 900));
      dummy.position.set(Math.cos(a) * (1.075 + len / 2), Math.sin(a) * (1.075 + len / 2), 0); dummy.rotation.z = a; dummy.scale.set(Math.max(0.004, len), 1, 1); dummy.updateMatrix(); bars.setMatrixAt(i, dummy.matrix);
    }
    bars.instanceMatrix.needsUpdate = true;
    composer.render(dt);
  }
  requestAnimationFrame(frame);
  return {
    place(x, y, r) { goal = { x, y, r }; },
    point(x, y) { aim = { x, y }; }, // -1..1 : la boule suit le doigt
    speak(on) { speaking = on; },
    pulse() { kick = 1; wave.value = 0; if (!calm) turn += Math.PI / 2; } // quatre signes identiques : un quart de tour
  };
}
