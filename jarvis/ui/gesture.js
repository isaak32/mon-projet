// Transforme les 21 points de la main en curseur et en pincement volontaire.
const REGION = { x0: 0.14, x1: 0.86, y0: 0.2, y1: 0.7 }; // zone de la caméra qui couvre tout l'écran
const clamp = v => Math.min(1, Math.max(0, v));

const ARM_MS = 450;     // main ouverte et levée pendant ce temps avant que Jarvis écoute
const LOST_MS = 250;    // on pardonne une image où la main n'est pas vue
const HOLD_MS = 110;    // un pincement doit tenir, pas juste passer
const REOPEN_MS = 180;  // et la main doit se rouvrir pour de vrai avant le suivant
const STILL = 0.75;     // largeurs de caméra par seconde : au-delà, la main se déplace, elle ne clique pas

export function readHand(points, aspect) {
  const d = (a, b) => Math.hypot((points[a].x - points[b].x) * aspect, points[a].y - points[b].y);
  const size = d(0, 9) || 1e-6;
  // Surtout la jointure de l'index : elle tremble moins que le bout et bouge peu quand on pince.
  const mix = k => points[8][k] * 0.4 + points[5][k] * 0.6;
  return {
    x: clamp((1 - mix('x') - REGION.x0) / (REGION.x1 - REGION.x0)), // miroir
    y: clamp((mix('y') - REGION.y0) / (REGION.y1 - REGION.y0)),
    px: points[5].x, py: points[5].y,
    pinch: d(4, 8) / size,
    height: points[9].y,
    upright: points[0].y - points[9].y > size * 0.65, // paume debout : faux pour des mains sur un clavier
    open: size > 0.09 && [[8, 6], [12, 10], [16, 14], [20, 18]].every(([tip, joint]) => d(tip, 0) > d(joint, 0) * 1.12 && points[tip].y < points[joint].y),
    fist: d(8, 0) < size * 0.9
  };
}

// Filtre « 1 € » : très stable quand la main est lente, sans retard quand elle va vite.
class Smooth {
  constructor() { this.v = null; this.speed = 0; }
  next(x, dt) {
    if (this.v === null) return this.v = x;
    const k = cut => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
    this.speed += ((x - this.v) / dt - this.speed) * k(1);
    return this.v += (x - this.v) * k(0.9 + 2.6 * Math.abs(this.speed));
  }
}

export class Pointer {
  constructor() { this.off(); }
  off() {
    this.active = false; this.armedAt = null; this.seen = null; this.sx = new Smooth(); this.sy = new Smooth();
    this.raw = null; this.speed = 0; this.state = 'open'; this.since = 0; this.pos = null;
  }
  // Rend { active, arming } ; quand actif, aussi { x, y, closed, grip, start, click }.
  update(hand, t) {
    const lowered = hand && (!hand.upright || hand.height > 0.84);
    if (!hand || lowered) {
      if (this.seen === null || t - this.seen > (hand ? 100 : LOST_MS)) this.off();
      if (this.state === 'pressing') this.state = 'spent'; // un pincement en baissant la main ne compte pas
      return this.view(0, false, false);
    }
    const dt = this.seen === null ? 1 / 30 : Math.max(0.004, (t - this.seen) / 1000);
    this.seen = t;
    if (this.raw) this.speed += (Math.hypot(hand.px - this.raw.x, hand.py - this.raw.y) / dt - this.speed) * Math.min(1, dt * 14);
    this.raw = { x: hand.px, y: hand.py };

    if (!this.active) {
      if (!hand.open || hand.height > 0.72) { this.armedAt = null; return this.view(0, false, false); }
      this.armedAt ??= t;
      if (t - this.armedAt < ARM_MS) return this.view(0, false, false, (t - this.armedAt) / ARM_MS);
      this.active = true;
    }
    let start = false, click = false;
    if (this.state === 'open' && hand.pinch < 0.36) {
      if (hand.fist || this.speed > STILL) this.state = 'spent';
      else { this.state = 'pressing'; this.since = t; start = true; }
    } else if (this.state === 'pressing') {
      if (hand.pinch > 0.48 || hand.fist || this.speed > STILL) this.state = 'spent';
      else if (t - this.since >= HOLD_MS) { this.state = 'spent'; click = true; }
    }
    if (this.state === 'spent') {
      if (hand.pinch < 0.5) this.reopened = null;
      else if (t - (this.reopened ??= t) >= REOPEN_MS) { this.state = 'open'; this.reopened = null; }
    }
    // Curseur figé pendant le pincement, pour ne pas glisser à côté de la case.
    if (this.state !== 'pressing' || !this.pos) this.pos = { x: this.sx.next(hand.x, dt), y: this.sy.next(hand.y, dt) };
    return this.view(clamp((0.9 - hand.pinch) / 0.6), start, click);
  }
  view(grip, start, click, arming = 0) {
    return this.active && this.pos ? { active: true, arming: 1, ...this.pos, closed: this.state === 'pressing', grip, start, click } : { active: false, arming };
  }
}

// Décide quelle case est ouverte : il faut l'avoir visée un moment avant de pincer.
export class Picker {
  constructor() { this.aim = null; this.since = 0; this.held = null; this.heldEnd = 0; this.locked = null; this.last = null; this.lastAt = -Infinity; }
  update(aim, p, t) {
    if (aim !== this.aim) {
      if (this.aim && t - this.since >= 200) { this.held = this.aim; this.heldEnd = t; }
      this.aim = aim; this.since = t;
    }
    // En refermant les doigts, le curseur peut glisser : on garde alors la case visée juste avant.
    if (p.start) this.locked = aim && t - this.since >= 120 ? aim : this.held && t - this.heldEnd <= 450 ? this.held : null;
    if (!p.click || !this.locked) return null;
    const chosen = this.locked;
    this.locked = this.held = null;
    if (chosen === this.last && t - this.lastAt < (chosen.dataset && 'vite' in chosen.dataset ? 500 : 2000)) return null; // jamais deux fois de suite par accident
    this.last = chosen; this.lastAt = t;
    return chosen;
  }
}
