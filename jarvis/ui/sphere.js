// La boule : le signe d'Elave, taillé en relief et courbé quatre fois autour d'une sphère.
import * as THREE from '/three/three.module.js';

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
const glow = (radius, power, strength, side) => new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), new THREE.ShaderMaterial({
  uniforms: { force: { value: strength } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side,
  vertexShader: 'varying vec3 n; varying vec3 v; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); n = normalize(normalMatrix*normal); v = normalize(-p.xyz); gl_Position = projectionMatrix*p; }',
  fragmentShader: `varying vec3 n; varying vec3 v; uniform float force; void main(){ float d = abs(dot(normalize(n),normalize(v))); float a = pow(${side === THREE.BackSide ? 'd' : '1.-d'}, ${power.toFixed(1)}); gl_FragColor = vec4(vec3(.52,.24,1.)*a*force, a*force); }`
}));

export function createSphere(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.1, 30);
  camera.position.z = 4.6;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ball = new THREE.Group(), tilt = new THREE.Group();
  const geometry = markGeometry(1, 0.88), metal = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.3, roughness: 0.42, side: THREE.DoubleSide });
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(geometry, metal); m.rotation.y = i * Math.PI / 2; ball.add(m); }
  ball.add(dots(2600, 0.93, 0.012, 0.75));
  const core = glow(0.9, 1.6, 0.9, THREE.FrontSide);
  const heart = new THREE.Mesh(new THREE.SphereGeometry(0.87, 64, 48), new THREE.MeshStandardMaterial({ color: '#12062b', metalness: 0.5, roughness: 0.85 }));
  const rim = glow(1.04, 3.5, 0.75, THREE.FrontSide), halo = glow(1.3, 3.0, 0.5, THREE.BackSide);
  const rings = [[1.22, 0.004, 1.25, 0.25], [1.32, 0.0025, 1.75, -0.35]].map(([r, w, x, y]) => {
    const g = new THREE.Group(), line = new THREE.Mesh(new THREE.TorusGeometry(r, w, 6, 160), new THREE.MeshBasicMaterial({ color: '#8b5cf6' }));
    const arc = new THREE.Mesh(new THREE.TorusGeometry(r, w * 4, 8, 60, 0.9), new THREE.MeshBasicMaterial({ color: '#d2a8ff' }));
    const spin = new THREE.Group(); spin.add(line, arc); g.add(spin); g.rotation.set(x, y, 0); g.userData.spin = spin;
    return g;
  });
  tilt.add(ball, heart, core, rim, halo, ...rings);
  scene.add(tilt, new THREE.AmbientLight('#9b7bff', 0.9));
  const key = new THREE.DirectionalLight('#ffffff', 3.2); key.position.set(-2, 3, 4);
  const pink = new THREE.DirectionalLight('#e05cff', 1.6); pink.position.set(3, -2, 2);
  scene.add(key, pink);

  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = 4.6 / Math.min(1, camera.aspect); // l'anneau tient aussi en largeur
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize); observer.observe(canvas); resize();

  let aim = { x: 0, y: 0 }, energy = 0, speaking = false, kick = 0, turn = 0, turned = 0, last = 0;
  (function frame(t) {
    requestAnimationFrame(frame);
    if (t - last < 30) return; // 30 images par seconde suffisent, l'app reste ouverte toute la journée
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    energy += ((speaking ? 0.55 + 0.45 * Math.sin(t / 90) * Math.sin(t / 37) : 0) - energy) * Math.min(1, dt * 7);
    turned += (turn - turned) * Math.min(1, dt * 3.5);
    ball.rotation.y = turned + (calm ? 0 : Math.sin(t / 2600) * 0.2); // le signe reste face à la personne
    kick *= Math.exp(-dt * 3);
    tilt.rotation.x += (aim.y * 0.22 - tilt.rotation.x) * Math.min(1, dt * 4);
    tilt.rotation.y += (aim.x * 0.3 - tilt.rotation.y) * Math.min(1, dt * 4);
    if (!calm) rings.forEach((r, i) => { r.userData.spin.rotation.z += dt * (i ? -0.5 : 0.35) * (1 + kick * 4); });
    tilt.scale.setScalar(1 + energy * 0.05);
    core.material.uniforms.force.value = 0.9 + energy * 1.2 + kick;
    rim.material.uniforms.force.value = 0.75 + energy * 0.8;
    key.intensity = 3.2 + energy * 2 + kick * 2;
    renderer.render(scene, camera);
  })(0);
  return {
    point(x, y) { aim = { x, y }; }, // -1..1 : la boule suit le doigt
    speak(on) { speaking = on; },
    pulse() { kick = 1; if (!calm) turn += Math.PI / 2; } // quatre signes identiques : un quart de tour
  };
}
