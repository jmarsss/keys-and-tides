// The player: sits at the wheel or the tiller, turns the key, stands up to fish. The model and its bones come from tools/make_angler.py.
// Hands and feet are told where to be (in the boat's own directions: x starboard, y up, z to the stern) and the arms and legs are worked out from that.
import * as THREE from 'three';
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), q4 = () => new THREE.Quaternion(), UP = v3(0, 1, 0), X = v3(1, 0, 0), clamp = THREE.MathUtils.clamp;
const PARENT = { Hips: null, Spine: 'Hips', Chest: 'Spine', Neck: 'Chest', Head: 'Neck' }; for (const s of 'LR') Object.assign(PARENT, { ['UpperArm' + s]: 'Chest', ['ForeArm' + s]: 'UpperArm' + s, ['Hand' + s]: 'ForeArm' + s, ['Thigh' + s]: 'Hips', ['Shin' + s]: 'Thigh' + s, ['Foot' + s]: 'Shin' + s });
// where the body goes in each boat. hips, feet; the hands on the controls are worked out below
const SEAT = { motorboat: { hips: [.42, .845, .36], yaw: 0, lean: .20, fl: [.29, .53, -.24], fr: [.55, .53, -.24] }, skiff: { hips: [.37, .555, 1.40], yaw: .42, lean: .10, fl: [.02, .245, .80], fr: [.34, .245, .74] } };
const STAND = { motorboat: [0, .385, 1.05], skiff: [0, .165, .72] };       // where the feet are when fishing
const KEYPINCH = v3(0, .02, .055), PULL = v3(-.02, .80, 1.93);

export class Angler {
  constructor(gltf, boat) {
    this.boat = boat; this.root = gltf.scene; this.R = {}; this.W = {}; this.root.updateMatrixWorld(true);
    for (const n in PARENT) { const b = this.root.getObjectByName(n); this.R[n] = { b, p: b.getWorldPosition(v3()), q: b.getWorldQuaternion(q4()) }; }
    { const h = this.R.Head, n = this.R.Neck.p, d = h.p.clone().sub(n).multiplyScalar(-.38); h.p.add(d); h.b.position.multiplyScalar(.62); }      // a shorter neck: the face cover bunches up
    this.base = this.R.Hips.b.parent; this.baseM = this.base.matrixWorld.clone().invert(); this.baseQ = this.base.getWorldQuaternion(q4());
    this.root.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = o.receiveShadow = true; o.material.envMapIntensity = 1; } }); this.head = this.root.getObjectByName('AnglerHead'); boat.group.add(this.root); boat.crew = this.root; this.root.traverse(o => { if (o.isMesh && !/Cloth|Skin|Boot/.test(o.material.name)) { o.castShadow = false; boat.crewSmall.push(o); } });
    this.D = {}; for (const n in PARENT) { this.W[n] = q4(); this.D[n] = q4(); } this.P = {}; this.now = null; this.eye = v3(); this.grip = v3(); this.t = 0; this.stand = false; this.aim = 0; this.reach = 0; this.crankA = 0;
  }
  /** what the body should be doing right now */
  goal(fishing) {
    const b = this.boat, m = b.name, w = this.g ||= { hips: v3(), hl: v3(), hr: v3(), gl: v3(), gr: v3(), fl: v3(), fr: v3() };
    if (this.stand) {
      const [x, y, z] = STAND[m], a = this.aim, s = Math.sin(a), c = Math.cos(a), to = (o, r, u, f) => o.set(x + c * r - s * f, y + u, z - s * r - c * f), F = fishing, up = F.pitch;      // r right, u up, f forward
      to(w.hips, 0, .90 - .05 * F.strain, -.04 - .10 * F.strain); w.yaw = a; w.lean = .08 - .20 * F.strain + F.swing * .15; w.twist = F.side * .35; to(w.fr, .17, .085, -.16); to(w.fl, -.15, .085, .16);
      const h = to(this.grip, .13 + F.side * -.16, 1.06 + up * .16, .30 - Math.max(0, up - .9) * .22), d = F.dir; w.hr.copy(h).addScaledVector(d, .02); w.hl.copy(h).addScaledVector(d, .17); w.gr.copy(d); w.gl.copy(d);
      if (F.reel) { this.crankA += F.reel; const o = this.crankA, side = this.sd ||= v3(); side.crossVectors(d, UP).normalize(); w.hl.copy(h).addScaledVector(d, .06 + .05 * Math.cos(o)).addScaledVector(side, -.10); w.hl.y += -.05 + .05 * Math.sin(o); w.gl.copy(side).negate(); }
      return w;
    }
    if (this.walk) {                                                         // on foot: each foot is planted and slides back under the body, then swings forward
      const S = this.walk, V = S.v, k = Math.min(1, V / .7), run = THREE.MathUtils.smoothstep(V, 2.2, 3.6), len = .62 + .52 * V, down = .62 - .22 * run, two = Math.PI * 2; w.yaw = 0; w.lean = .03 + .03 * V * k; w.twist = Math.sin(S.phase * two) * .10 * k; let low = 0;
      for (const [f, off, x] of [[w.fr, .5, .105], [w.fl, 0, -.105]]) { const p = (S.phase + off) % 1, L = len * down; let z, y = 0, tip = 0; if (p < down) { z = (p / down - .5) * L; tip = -.7 * THREE.MathUtils.smoothstep(p / down, .72, 1); } else { const q = (p - down) / (1 - down), e = q * q * (3 - 2 * q); z = (.5 - e) * L; y = Math.sin(Math.PI * q) * (.075 + .05 * V); tip = -.7 * (1 - q) + .30 * Math.sin(Math.PI * q) * q; }
        z = z * k + (off ? .05 : -.05) * (1 - k); const g = S.air ? 0 : S.foot(x, z); low = Math.min(low, g); f.set(x + (off ? .02 : -.02) * (1 - k), .085 + y * k + g + Math.max(0, -tip) * .07 * k, z); (this.tip ||= {})[off ? 'R' : 'L'] = tip * k; }
      const bob = Math.cos(S.phase * two * 2 + .6) * (.014 + .012 * run) * k; w.hips.set(Math.sin(S.phase * two) * -.014 * k, .905 - .035 * k - .05 * run + bob + low * .75, 0); const a = Math.cos(S.phase * two + .5) * k;
      for (const [h, g, x, s] of [[w.hr, w.gr, .285, 1], [w.hl, w.gl, -.285, -1]]) { const r = s * a * (.17 + .05 * V); h.set(x - s * .06 * run, .80 + Math.abs(r) * .25 + run * (.30 + r * .35), -.03 - r - .10 * run); g.set(-s * .15 - s * .3 * run, .15 + run * .8, -1).normalize(); } return w;
    }
    const s = SEAT[m]; w.hips.fromArray(s.hips); w.yaw = s.yaw; w.lean = s.lean; w.twist = 0; w.fl.fromArray(s.fl); w.fr.fromArray(s.fr);
    if (m === 'motorboat') {
      const a = clamp(b.steer * 6, -1.0, 1.0) + .25, c = b.wheel.position, n = this.n1 ||= v3(); n.set(0, 1, 0).applyQuaternion(b.wheelQ); const r = this.n2 ||= v3(), u = this.n3 ||= v3(); r.set(1, 0, 0); u.crossVectors(n, r).normalize(); if (u.y < 0) u.negate(); const R = .186;
      w.hl.copy(c).addScaledVector(r, -Math.cos(a) * R).addScaledVector(u, Math.sin(a) * R); w.gl.copy(r).multiplyScalar(Math.sin(a)).addScaledVector(u, Math.cos(a));
      const l = b.lever || 0; w.hr.set(.735, .885 + .195 * Math.cos(l) + .01, -.20 - .195 * Math.sin(l)); w.gr.set(-1, .1, 0).normalize();
      if (this.reach > 0) { const k = this.reach, h = this.n4 ||= v3(); h.copy(b.key.position).add(KEYPINCH); w.hl.lerp(h, k); w.gl.lerp(h.set(.25, .9, .35), k).normalize(); w.lean += .30 * k; }      // the key is left of the wheel
    } else {
      const p = b.motor.position, a = -b.steer, x = .063, z = -.52; w.hl.set(p.x + x * Math.cos(a) + z * Math.sin(a), p.y + .222, p.z - x * Math.sin(a) + z * Math.cos(a)); w.gl.set(Math.sin(a), 0, Math.cos(a)); w.hr.set(.50, .70, .98); w.gr.set(-.8, .2, -.5).normalize();
      if (this.reach > 0) { const k = this.reach; w.hr.lerp(PULL, Math.min(1, k * 1.4)); w.yaw = s.yaw - 1.9 * Math.min(1, k * 1.3); if (k > .6) { w.hr.z -= (k - .6) * 1.1; w.hr.y += (k - .6) * .5; } w.gr.set(-1, 0, 0); w.lean += .25 * Math.min(1, k * 1.5); w.hl.lerp(this.n5 ||= v3(.2, .75, 1.7), k); }
    }
    return w;
  }
  update(dt, fishing, look = 0) {
    this.t += dt; const g = this.goal(fishing), k = 1 - Math.exp(-dt * (this.walk ? 45 : this.stand ? 11 : this.reach > 0 ? 14 : 9)); let n = this.now;
    if (!n || this.model !== this.boat.name) { this.model = this.boat.name; n = this.now = { yaw: g.yaw, lean: g.lean, twist: g.twist }; for (const i of ['hips', 'hl', 'hr', 'gl', 'gr', 'fl', 'fr']) n[i] = g[i].clone(); }
    let d = g.yaw - n.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); n.yaw += d * k; n.lean += (g.lean - n.lean) * k; n.twist += (g.twist - n.twist) * k; for (const i of ['hips', 'hl', 'hr', 'gl', 'gr', 'fl', 'fr']) n[i].lerp(g[i], k);
    // the body soaks up the boat's bumps
    const a = this.walk ? null : this.boat.shake, bob = clamp(-(a?.y || 0) * .0035, -.05, .05); this.bob = (this.bob || 0) + (bob - (this.bob || 0)) * (1 - Math.exp(-dt * 9)); this.sideLean = (this.sideLean || 0) + (clamp((a?.x || 0) * .012, -.16, .16) - (this.sideLean || 0)) * (1 - Math.exp(-dt * 5));
    this.solve(n, look);
  }
  /** turn a bone: D is how far it is from its rest position, seen from the boat */
  put(n, D) { this.D[n].copy(D); const W = this.W[n].copy(D).multiply(this.R[n].q), p = PARENT[n]; this.R[n].b.quaternion.copy(p ? this.W[p] : this.baseQ).invert().multiply(W); }
  at(n, from, o) { return o.copy(this.R[n].p).sub(this.R[from].p).applyQuaternion(this.D[from]).add(this.P[from]); }
  solve(n, look) {
    const P = this.P, t = this.tmp ||= { a: v3(), b: v3(), c: v3(), d: v3(), e: v3(), f: v3(), q: q4(), y: q4(), l: q4(), m: new THREE.Matrix4(), m2: new THREE.Matrix4() }, Y = t.y.setFromAxisAngle(UP, n.yaw), breathe = Math.sin(this.t * 1.6) * .006;
    P.Hips = (P.Hips || v3()).copy(n.hips); P.Hips.y += this.bob; this.R.Hips.b.position.copy(t.a.copy(P.Hips).applyMatrix4(this.baseM));
    const bend = (name, lean, side, twist) => this.put(name, t.q.copy(Y).multiply(t.l.setFromAxisAngle(UP, twist)).multiply(this.q2.setFromAxisAngle(X, -lean)).multiply(this.q3.setFromAxisAngle(v3z, side))); this.q2 ||= q4(); this.q3 ||= q4();
    bend('Hips', n.lean * .5, this.sideLean * .2, 0); P.Spine = this.at('Spine', 'Hips', P.Spine || v3()); bend('Spine', n.lean * 1.0 + breathe, this.sideLean * .6, n.twist * .5); P.Chest = this.at('Chest', 'Spine', P.Chest || v3()); bend('Chest', n.lean * 1.25 + breathe, this.sideLean, n.twist);
    P.Neck = this.at('Neck', 'Chest', P.Neck || v3()); bend('Neck', n.lean * .5, this.sideLean * .3, n.twist + look * .4); P.Head = this.at('Head', 'Neck', P.Head || v3()); bend('Head', 0, 0, n.twist + look); this.eye.set(0, .115, -.10).applyQuaternion(this.D.Head).add(P.Head);
    for (const s of ['L', 'R']) {
      const sg = s === 'R' ? 1 : -1;
      // leg: knee forward and a little out
      this.limb('Thigh' + s, 'Shin' + s, 'Foot' + s, 'Hips', n[s === 'R' ? 'fr' : 'fl'], t.f.set(sg * .22, .45, -1).applyQuaternion(Y)); t.q.setFromAxisAngle(UP, n.yaw - sg * .12); if (this.walk) t.q.multiply(t.l.setFromAxisAngle(X, this.tip[s])); this.put('Foot' + s, t.q);
      // hand: closed round something that points along `grip`; the wrist sits behind and beside it
      const grip = t.c.copy(n[s === 'R' ? 'gr' : 'gl']).normalize(), target = n[s === 'R' ? 'hr' : 'hl'], sh = this.at('UpperArm' + s, 'Chest', t.a), f = t.d.copy(target).sub(sh); f.addScaledVector(grip, -f.dot(grip)).normalize(); const palm = t.e.crossVectors(f, grip).multiplyScalar(-sg);
      const wrist = this['w' + s] ||= v3(); wrist.copy(target).addScaledVector(f, -.082).addScaledVector(palm, -.030); this.limb('UpperArm' + s, 'ForeArm' + s, 'Hand' + s, 'Chest', wrist, t.f.set(sg * .55, -1, .35).applyQuaternion(Y));
      const h = this.hand(s); t.m.makeBasis(f, grip, t.b.crossVectors(f, grip)); this.put('Hand' + s, t.q.setFromRotationMatrix(t.m.multiply(h)));
    }
  }
  /** the hand at rest: along the hand, towards the thumb */
  hand(s) { const k = 'h' + s; if (this[k]) return this[k]; const R = this.R, f = R['Hand' + s].p.clone().sub(R['ForeArm' + s].p).normalize(), g = v3(0, 0, -1); g.addScaledVector(f, -g.dot(f)).normalize(); return this[k] = new THREE.Matrix4().makeBasis(f, g, v3().crossVectors(f, g)).transpose(); }
  /** two bones that reach for a point, bending toward `pole` */
  limb(a, b, c, from, target, pole) {
    const R = this.R, t = this.tl ||= { p: v3(), d: v3(), e: v3(), u: v3(), r: v3(), q: q4() }, l1 = R[a].p.distanceTo(R[b].p), l2 = R[b].p.distanceTo(R[c].p), p = this.at(a, from, t.p), d = t.d.copy(target).sub(p), L = clamp(d.length(), .08, (l1 + l2) * .999); d.normalize();
    const u = t.u.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(), x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), y = Math.sqrt(Math.max(0, l1 * l1 - x * x)); const e = t.e.copy(p).addScaledVector(d, x).addScaledVector(u, y), end = this.end ||= v3(); end.copy(p).addScaledVector(d, L);
    const swing = (n, next, dir, base) => { const r = t.r.copy(R[next].p).sub(R[n].p).normalize().applyQuaternion(base); this.put(n, t.q.setFromUnitVectors(r, dir).multiply(base)); };
    swing(a, b, u.copy(e).sub(p).normalize(), this.D[from]); swing(b, c, u.copy(end).sub(e).normalize(), this.D[a]);
  }
}
const v3z = v3(0, 0, 1);
