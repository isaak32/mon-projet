// Transforme les 21 points de la main en curseur et en pincement.
const REGION = { x0: 0.2, x1: 0.8, y0: 0.12, y1: 0.68 }; // zone de la caméra qui couvre tout l'écran
const clamp = v => Math.min(1, Math.max(0, v));

export function readHand(points, aspect) {
  const d = (a, b) => Math.hypot((points[a].x - points[b].x) * aspect, points[a].y - points[b].y);
  const size = d(0, 9) || 1e-6;
  return {
    x: clamp((1 - points[8].x - REGION.x0) / (REGION.x1 - REGION.x0)), // miroir
    y: clamp((points[8].y - REGION.y0) / (REGION.y1 - REGION.y0)),
    pinch: d(4, 8) / size,
    raised: points[0].y - points[9].y > size * 0.4 // doigts vers le haut, pas posés sur le clavier
  };
}

export class Pointer {
  constructor() { this.reset(); }
  reset() { this.x = this.y = null; this.since = null; this.trail = []; this.closed = false; this.last = this.last ?? -Infinity; }

  // Rend { x, y, closed, click } ; click est la position visée juste avant le pincement.
  update(hand, t) {
    if (!hand || !hand.raised) { this.reset(); return null; }
    if (this.x === null) {
      this.x = hand.x; this.y = hand.y; this.since = t;
      this.closed = hand.pinch < 0.4; // main arrivée déjà pincée : il faut d'abord l'ouvrir
    }
    const move = Math.hypot(hand.x - this.x, hand.y - this.y);
    const k = Math.min(0.85, 0.15 + move * 6); // lent = stable, rapide = réactif
    this.x += (hand.x - this.x) * k;
    this.y += (hand.y - this.y) * k;
    this.trail.push({ x: this.x, y: this.y, t });
    while (this.trail.length > 1 && this.trail[1].t <= t - 150) this.trail.shift();
    let click = null;
    if (!this.closed && hand.pinch < 0.28) {
      this.closed = true;
      if (t - this.since > 350 && t - this.last > 900) { click = { x: this.trail[0].x, y: this.trail[0].y }; this.last = t; }
    } else if (this.closed && hand.pinch > 0.45) this.closed = false;
    return { x: this.x, y: this.y, closed: this.closed, click, grip: clamp((0.9 - hand.pinch) / 0.62) }; // grip : 0 ouvert, 1 pincé
  }
}
