// On foot: climbing out of the boat, walking and running on the sand, the dock and in the shallows, and getting back in. The body itself is moved by src/angler.js.
import * as THREE from 'three';
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, ss = THREE.MathUtils.smoothstep, turnTo = a => Math.atan2(Math.sin(a), Math.cos(a));
const DECK = 1.15, WADE = .95, TRUNK = { PalmA: .30, PalmB: .28, PalmC: .32, Sabal: .32, Buttonwood: .5, Grape: 1.1, MangroveA: 1.5, MangroveB: 1.3, MangroveC: 1.8, RockA: .8, RockB: .4, Palmetto: .55, Agave: .45, ScrubA: .35, ScrubB: .3 };   // how close you can get to the middle of each plant
// things standing on the dock and round the shop: from x, to x, from z, to z. Dock: metres out from the beach and across. Shop: along the front, and out from the middle
const ON_DOCK = [[32.0, 33.5, -4, -3.2], [29.7, 30.4, 1.4, 3.4], [29.75, 30.75, -3.1, -2.2], [29.9, 30.15, -3.65, -3.35]], AT_SHOP = [[-3.02, 3.02, -2.15, 2.08], [-2.1, .1, 2.45, 2.8], [3.3, 5.1, .1, 1.65], [-3.95, -3.2, .15, 1.45]];

export class Walker {
  constructor({ scene, boat, angler, shore, ocean, spray, wake, say }) { Object.assign(this, { scene, boat, angler, shore, ocean, spray, wake, say }); this.on = false; this.pos = v3(); this.yaw = 0; this.v = 0; this.group = new THREE.Group(); this.hop = null; this.step = { v: 0, phase: 0, foot: (x, z) => this.foot(x, z) }; this.o = [0, 0]; this.moor = v3(); }
  dock(x, z) { const D = this.shore.dock; return [D.x - x, z - D.z]; }
  shop(x, z) { const h = this.shore.hut.position; return [h.z - z, h.x - x]; }
  onDeck(x, z) { const [a, b] = this.dock(x, z); return a > -1.5 && a < 34 && (Math.abs(b) < .95 || a > 29.5 && Math.abs(b) < 4); }
  /** what you stand on at a spot, coming from height y */
  ground(x, z, y) {
    let h = this.shore.height(x, z); if (this.onDeck(x, z) && y > DECK - .62) h = Math.max(h, DECK); const [a, b] = this.shop(x, z); if (Math.abs(a) < 3.1 && b > -2.15 && b < 2.55) h = Math.max(h, this.shore.hut.position.y + .14); return h;
  }
  surface(x, z) { return this.ocean.sample(x, z, 0, this.o)[0]; }
  /** under each foot, seen from the body */
  foot(x, z) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), h = this.ground(this.pos.x + c * x + s * z, this.pos.z - s * x + c * z, this.pos.y + .1); return clamp(h - this.pos.y, -.30, .30); }
  blocked(x, z) {
    const g = this.ground(x, z, this.pos.y), h = this.ground(this.pos.x, this.pos.z, this.pos.y); if (g - h > .6) return true; if (g < -WADE && g < h + .001) return true; if (h - g > .8) return true;       // no jumping off the dock into deep water
    const [a, b] = this.dock(x, z); if (g === DECK) { for (const q of ON_DOCK) if (a > q[0] - .2 && a < q[1] + .2 && b > q[2] - .2 && b < q[3] + .2) return true; if (a > 33.8 || a > 29.5 && Math.abs(b) > 3.8 || h === DECK && a < 29.4 && Math.abs(b) > .75 && DECK - this.shore.height(x, z + Math.sign(b) * .4) > .55) return true; return false; }
    const [c, d] = this.shop(x, z); if (Math.abs(c) < 6 && Math.abs(d) < 5) for (const q of AT_SHOP) if (c > q[0] - .2 && c < q[1] + .2 && d > q[2] - .2 && d < q[3] + .2) return true;
    for (const n in TRUNK) { const k = this.shore.kinds[n]; if (!k) continue; for (const p of k.list) { if (p.d > 14) break; const r = TRUNK[n]; if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r && (p.x - x) ** 2 + (p.z - z) ** 2 < (p.x - this.pos.x) ** 2 + (p.z - this.pos.z) ** 2) return true; } }
    return false;
  }
  /** the closest place to stand next to the boat: the dock first, otherwise the beach or shallow water */
  landing() {
    const p = this.boat.pos, D = this.shore.dock, half = this.boat.name === 'skiff' ? 2.1 : 3.4; let best = null; const old = this.pos.y; this.pos.y = DECK;
    for (let a = 0; a <= 33.6; a += .4) for (const b of a > 29.7 ? [-3.7, -3, -2, -1, 0, 1, 2, 3, 3.7] : [-.6, 0, .6]) { const x = D.x - a, z = D.z + b, d = Math.hypot(x - p.x, z - p.z); if (d < half + 2.2 && (!best || d < best.d) && !ON_DOCK.some(q => a > q[0] - .25 && a < q[1] + .25 && b > q[2] - .25 && b < q[3] + .25)) best = { x, z, y: DECK, d }; }
    if (!best) for (let r = 1.3; r < half + 1.6 && !best; r += .4) for (let i = 0; i < 24; i++) { const t = i / 24 * 6.283, x = p.x + Math.sin(t) * r, z = p.z + Math.cos(t) * r, h = this.shore.height(x, z); if (h > -.8 && (!best || h > best.y) && this.shore.sample(x, z, 2) < .5) best = { x, z, y: h, d: r }; }
    this.pos.y = old; return best;
  }
  near() { return Math.hypot(this.boat.pos.x - this.pos.x, this.boat.pos.z - this.pos.z) < (this.boat.name === 'skiff' ? 4.4 : 5.7); }
  /** climb out. Returns false when there is nowhere to go */
  out() {
    if (this.on) return false; if (Math.abs(this.boat.speed) > 1.6) { this.say('Stop the boat first'); return false; } const to = this.landing(); if (!to) { this.say('Too far from land. Get next to the dock or the beach'); return false; }
    const A = this.angler, B = this.boat, from = v3(A.eye.x, 0, A.eye.z).applyQuaternion(B.q).add(B.group.position); from.y += B.name === 'skiff' ? .16 : .38; this.on = B.ashore = true; B.on = B.crank = false; B.keyIn = B.keyTurn = 0; this.moor.copy(B.pos); this.yaw = Math.atan2(-(to.x - from.x), -(to.z - from.z)); this.pos.copy(from); this.hop = { t: 0, a: from, b: v3(to.x, to.y, to.z) }; this.v = 0;
    this.scene.add(this.group); this.group.add(A.root); A.walk = this.step; A.now = null; A.stand = false; A.reach = 0; this.place(); return true;
  }
  /** back into the boat; quick = at once */
  into(quick) {
    if (!this.on) return; if (!quick && !this.near()) { this.say('Walk back to the boat to get in'); return; } if (quick) { this.seat(); return; }
    const B = this.boat, b = v3(.1, B.name === 'skiff' ? .16 : .38, .9).applyQuaternion(B.q).add(B.group.position); this.yaw = Math.atan2(-(b.x - this.pos.x), -(b.z - this.pos.z)); this.hop = { t: 0, a: this.pos.clone(), b, in: true };
  }
  seat() { this.on = this.boat.ashore = false; this.hop = null; const A = this.angler; A.walk = null; A.now = null; this.boat.group.add(A.root); this.group.removeFromParent(); }
  place() { this.group.position.copy(this.pos); this.group.rotation.y = this.yaw; this.group.updateMatrixWorld(); }
  /** ax, az: where to go, in world directions, length 0 to 1. run: hurry */
  update(dt, ax, az, run) {
    const B = this.boat; if (!this.on) return; { const k = 1 - Math.exp(-dt * 3); B.vel.x += ((this.moor.x - B.pos.x) * .8 - B.vel.x) * k; B.vel.z += ((this.moor.z - B.pos.z) * .8 - B.vel.z) * k; B.w.y *= Math.exp(-dt * 2); }      // the boat stays tied up
    const S = this.step, H = this.hop; if (H) {
      H.t += dt / .85; const t = Math.min(1, H.t), k = t * t * (3 - 2 * t); this.pos.lerpVectors(H.a, H.b, k); this.pos.y = THREE.MathUtils.lerp(H.a.y, H.b.y, ss(t, 0, .65)) + .22 * Math.sin(Math.PI * t); S.v = 1.3; S.phase = (S.phase + dt * .95) % 1; S.air = true; this.place(); if (t >= 1) { this.hop = null; S.air = false; if (H.in) this.seat(); } return;
    }
    const l = Math.hypot(ax, az), g0 = this.ground(this.pos.x, this.pos.z, this.pos.y), deep = clamp(this.surface(this.pos.x, this.pos.z) - g0, 0, 1.2), top = (run ? 4.3 : 1.75) * (1 - .55 * deep); this.v += ((l > .05 ? top * Math.min(1, l) : 0) - this.v) * (1 - Math.exp(-dt * (l > .05 ? 6 : 10)));
    if (l > .05) { const d = turnTo(Math.atan2(-ax, -az) - this.yaw); this.yaw += clamp(d * 9, -9, 9) * dt; } if (this.v < .02) this.v = 0;
    const mx = -Math.sin(this.yaw) * this.v * dt, mz = -Math.cos(this.yaw) * this.v * dt, x = this.pos.x, z = this.pos.z; let moved = 0; if (mx && !this.blocked(x + mx, z)) { this.pos.x += mx; moved += mx * mx; } if (mz && !this.blocked(this.pos.x, z + mz)) { this.pos.z += mz; moved += mz * mz; } const real = Math.sqrt(moved) / dt; if (real < this.v * .5) this.v += (real - this.v) * (1 - Math.exp(-dt * 12));
    const h = this.ground(this.pos.x, this.pos.z, this.pos.y); this.pos.y += (h - this.pos.y) * (1 - Math.exp(-dt * (h > this.pos.y ? 14 : 11))); S.v = this.v; const was = S.phase; S.phase = (S.phase + this.v * dt / (.62 + .52 * this.v)) % 1; const foot = Math.floor(was * 2) !== Math.floor(S.phase * 2);
    if (foot && this.v > .3) { this.onStep?.(deep > .04 ? 'water' : h === DECK || h === this.shore.hut.position.y + .14 ? 'wood' : 'sand', this.v); if (deep > .05) { const y = this.surface(this.pos.x, this.pos.z); for (let i = 0; i < 5 + this.v * 3; i++) { const a = Math.random() * 6.283, s = .25 + Math.random() * .35 * this.v; this.spray.add(this.pos.x + Math.cos(a) * .15, y + .02, this.pos.z + Math.sin(a) * .15, Math.cos(a) * s, .5 + Math.random() * .5 * this.v, Math.sin(a) * s, 0, .4, .7); } this.wake.splat(this.pos.x, this.pos.z, .14, .2, .12, .08); } }
    this.place();
  }
  /** is the camera inside something standing on the dock? */
  solid(x, z) { const [a, b] = this.dock(x, z); return ON_DOCK.some(q => a > q[0] - .45 && a < q[1] + .45 && b > q[2] - .45 && b < q[3] + .45); }
  /** in front of the open side of the shop */
  atShop() { if (!this.on || this.hop) return false; const [a, b] = this.shop(this.pos.x, this.pos.z); return Math.abs(a) < 4.6 && b > 1.6 && b < 5.2; }
}
