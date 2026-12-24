// Rigid-body boat. The hull is split into small panels; every physics step each panel that is under
// the real wave surface gets water pressure (buoyancy), dynamic pressure (planing lift, slamming, side grip) and friction.
import * as THREE from 'three';
const RHO = 1000, G = 9.81, STEP = 1 / 180;
const COM = new THREE.Vector3(0, .50, 1.0), MASS = 1350, SLAM = .9, INERTIA = new THREE.Vector3(3300, 3700, 820);   // pitch, yaw, roll
const PROP = new THREE.Vector3(0, -.20, 3.52).sub(COM), CP = .82, clamp = THREE.MathUtils.clamp;
const v3 = () => new THREE.Vector3();

export class Boat {
  constructor(gltf, ocean, spray, wake) {
    this.ocean = ocean; this.spray = spray; this.wake = wake; spray.boat = this; this.group = gltf.scene; const get = n => gltf.scene.getObjectByName(n);
    this.motor = get('Outboard'); this.prop = get('Propeller'); this.wheel = get('SteeringWheel'); this.wheelQ = this.wheel.quaternion.clone();
    this.dials = Object.fromEntries(['Knots', 'Rpm', 'Trim', 'Fuel', 'Temp', 'Oil'].map(n => { const o = get('Needle' + n); return [n, { o, q: o.quaternion.clone(), v: 0 }]; })); this.card = get('CompassCard'); this.fuel = .82; this.heat = .18;
    this.mask = get('WaterMask'); this.mask.renderOrder = 1; this.mask.material = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    const col = get('HullCollider'); col.updateWorldMatrix(true, false); this.buildHull(col); col.removeFromParent();
    this.group.traverse(o => { if (o.isMesh && o !== this.mask) { o.castShadow = o.receiveShadow = true; const m = o.material; m.envMapIntensity = 1; m.side = THREE.DoubleSide; if (m.name === 'NonSkid') { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -8; o.receiveShadow = true; m.side = THREE.FrontSide; } if (m.name === 'Windshield') { m.transparent = true; m.depthWrite = false; o.castShadow = false; m.side = THREE.FrontSide; m.side = THREE.DoubleSide; } } });
    const small = /Thread|Rope|Needle|Gauge|Screen|NonSkid|TeakSeam/, inside = /Seat|Deck|Teak|Aluminium|Cable|Nav|Lens/; this.small = []; this.inside = [];
    this.group.traverse(o => { if (!o.isMesh || o === this.mask) return; if (small.test(o.material.name) || o.parent === this.wheel || o === this.wheel) { o.castShadow = o.material.name === 'SatinBlack'; this.small.push(o); } else if (inside.test(o.material.name)) this.inside.push(o); });
    this.pos = v3(); this.vel = v3(); this.q = new THREE.Quaternion(); this.w = v3(); this.throttle = 0; this.steer = 0; this.acc = 0; this.hp = 150; this.tune = { slow: .62, soft: 9, grip: 220, damp: 400 }; this.input = { throttle: 0, steer: 0 };
    this.wakeInfo = { x: 0, z: 0, fx: 0, fz: -1, pressure: 0, aft: -2.7, fore: 2, entry: 1, churn: 0, hullFoam: 0, propFoam: 0, steer: 0, fall: 0 };
    this.reset();
  }
  /** leave out what nobody can see: tiny parts in the mirror image (1), the whole cockpit in the view from below (2). 0 = everything */
  detail(k) { for (const o of this.small) o.visible = !k; for (const o of this.inside) o.visible = k < 2; }
  buildHull(m) {
    const g = m.geometry, p = g.attributes.position, idx = g.index, map = new Map(), V = [], T = []; const a = v3(), b = v3(), c = v3();
    const id = i => { a.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const k = a.toArray().map(x => x.toFixed(3)).join(); if (!map.has(k)) { map.set(k, V.length); V.push(a.clone().sub(COM)); } return map.get(k); };
    for (let i = 0; i < (idx ? idx.count : p.count); i += 3) { const t = [0, 1, 2].map(j => id(idx ? idx.getX(i + j) : i + j)); if (new Set(t).size === 3) T.push(t); }
    this.V = V; this.T = T.map(t => { b.subVectors(V[t[1]], V[t[0]]); c.subVectors(V[t[2]], V[t[0]]); const n = v3().crossVectors(b, c).normalize(); return { t, n, stern: n.z > .95 }; });
    this.P = V.map(v3); this.D = new Float64Array(V.length); this.WV = new Float64Array(V.length);
  }
  reset() {
    if (this.shore) for (let i = 0; i < 400 && this.shore.height(this.pos.x, this.pos.z) > -1.3; i++) { const h = (a, b) => this.shore.height(this.pos.x + a, this.pos.z + b), gx = h(3, 0) - h(-3, 0), gz = h(0, 3) - h(0, -3), l = Math.hypot(gx, gz) || 1; this.pos.x -= gx / l * .5; this.pos.z -= gz / l * .5; }   // back to floating depth
    this.pos.y = .24 + (this.ocean ? this.ocean.sample(this.pos.x, this.pos.z, 0, [0, 0])[0] : 0); this.vel.set(0, 0, 0); this.w.set(0, 0, 0);
    const f = v3().set(0, 0, -1).applyQuaternion(this.q); this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-f.x, -f.z) || 0); this.throttle = 0; this.rpm = 700; this.load = .1; this.propWet = 1;
  }
  update(dt) {
    this.acc += dt; const i = this.input, n = Math.floor(this.acc / STEP);
    this.throttle += clamp(i.throttle - this.throttle, -1.6 * dt, 1.1 * dt);
    const sp = this.vel.length(), lim = THREE.MathUtils.lerp(.52, .21, clamp(sp / 18, 0, 1)) * (1 - .55 * clamp((sp - 18) / 22, 0, 1)); const turn = i.steer * lim - this.steer, K = this.tune, ease = clamp(sp / 16, 0, 1), rate = 1.1 - K.slow * ease;
    this.steer += clamp(turn * (1 - Math.exp(-dt * (12 - K.soft * ease))), -rate * dt, rate * dt);                      // at speed the wheel eases back to centre instead of snapping
    this.stat = { F: 0, Fz: 0, fore: -9, n: 0 }; this.emit = dt / Math.max(1, n); this.dt = dt;
    this.lx = this.pos.x; this.lz = this.pos.z;
    for (let k = 0; k < n; k++) { this.step(STEP, -dt + (k + 1) * dt / n); this.acc -= STEP; }
    if (!isFinite(this.pos.x + this.pos.y + this.q.x)) { this.pos.set(0, 0, 0); this.q.identity(); this.reset(); }
    this.post(dt, n);
  }
  step(h, ahead) {
    const { V, P, D, WV, pos, q, vel, w } = this, o = Boat.o, F = Boat.F.set(0, -MASS * G, 0), Tq = Boat.Tq.set(0, 0, 0), st = this.stat;
    for (let i = 0; i < V.length; i++) { const p = P[i].copy(V[i]).applyQuaternion(q); this.ocean.sample(pos.x + p.x, pos.z + p.z, ahead, o); D[i] = o[0] - (pos.y + p.y); WV[i] = o[1]; }
    const fwd = Boat.f.set(0, 0, -1).applyQuaternion(q), Vf = vel.dot(fwd), vent = 1 - THREE.MathUtils.smoothstep(Vf, 2.5, 6), n = Boat.n, f = Boat.t, rel = Boat.v, c = Boat.c;
    const tri = (a, b, d, da, db, dd, wv, T) => {                       // one fully submerged triangle
      Boat.e1.subVectors(b, a); Boat.e2.subVectors(d, a); const A = Boat.e1.cross(Boat.e2).length() * .5; if (A < 1e-6) return;
      const dep = (da + db + dd) / 3; c.copy(a).add(b).add(d).multiplyScalar(1 / 3);
      rel.crossVectors(w, c).add(vel); rel.y -= wv; const s = rel.length(), vn = rel.dot(n);
      let pr = vn > 0 ? .5 * RHO * CP * (s + 1.6) * vn : Math.max(-3000, .5 * RHO * .35 * (s + 1.6) * vn);
      pr += RHO * G * dep; if (T.stern) pr *= vent;
      f.copy(n).multiplyScalar(-pr * A); f.addScaledVector(rel, -(.5 * RHO * .0042 * s + 5) * A); f.addScaledVector(n, vn * (.5 * RHO * .0042 * s + 5) * A);
      F.add(f); Tq.add(Boat.e1.crossVectors(c, f));
      const lz = c.dot(fwd) - COM.z; st.F += f.y; st.Fz += f.y * lz; if (lz > st.fore && dep > .02) st.fore = lz;
    };
    const m1 = Boat.m1, m2 = Boat.m2;
    for (const T of this.T) {
      const [i, j, k] = T.t, a = D[i] > 0, b = D[j] > 0, d = D[k] > 0, cnt = a + b + d; if (!cnt) continue;
      n.copy(T.n).applyQuaternion(q); const wv = (WV[i] + WV[j] + WV[k]) / 3;
      if (cnt === 3) { tri(P[i], P[j], P[k], D[i], D[j], D[k], wv, T); continue; }
      const odd = cnt === 1 ? (a ? 0 : b ? 1 : 2) : (!a ? 0 : !b ? 1 : 2), A = T.t[odd], B = T.t[(odd + 1) % 3], C = T.t[(odd + 2) % 3];
      m1.lerpVectors(P[A], P[B], D[A] / (D[A] - D[B])); m2.lerpVectors(P[A], P[C], D[A] / (D[A] - D[C]));   // waterline crossing
      if (cnt === 1) tri(P[A], m1, m2, D[A], 0, 0, wv, T); else { tri(m1, P[B], P[C], 0, D[B], D[C], wv, T); tri(m1, P[C], m2, 0, D[C], 0, wv, T); }
      this.throwSpray(T, m1, m2, n, wv, h, ahead > -1e-6);
    }
    // outboard: thrust, plus the lower unit acting as a rudder
    const r = Boat.r.copy(PROP).applyQuaternion(q); this.ocean.sample(pos.x + r.x, pos.z + r.z, ahead, o); const dp = o[0] - (pos.y + r.y); this.propDepth = dp; const wet = clamp((dp + .12) / .28, 0, 1);
    const dir = Boat.d.set(Math.sin(this.steer), .06, -Math.cos(this.steer)).applyQuaternion(q).normalize(), side = Boat.s.set(Math.cos(this.steer), 0, Math.sin(this.steer)).applyQuaternion(q);
    rel.crossVectors(w, r).add(vel); const s = rel.length(), th = this.throttle, along = rel.dot(dir);
    const hp = this.hp / 150, T = th >= 0 ? th * 7600 * hp ** .6 * Math.max(0, 1 - along / (31 * hp ** .5)) : th * 2300; this.thrust = T * wet;
    const vl = rel.dot(side), lift = clamp(-.5 * RHO * .085 * 2.9 * (s + .3) * vl, -.5 * RHO * .085 * 1.1 * s * s - 60, .5 * RHO * .085 * 1.1 * s * s + 60) * wet;
    f.copy(dir).multiplyScalar(T * wet).addScaledVector(side, lift).addScaledVector(rel, -.5 * RHO * .010 * s * wet); F.add(f); Tq.add(Boat.e1.crossVectors(r, f));
    // automatic trim tabs: above planing speed they hold the bow near 3 degrees and calm the roll
    if (Vf > 9 && st.F > 0) {
      const g = Math.min(Vf - 9, 12) / 12, right = Boat.e2.set(1, 0, 0).applyQuaternion(q), wr = w.dot(fwd);
      const up = Boat.e1.set(0, 1, 0).applyQuaternion(q).y; if (up > .3) { Tq.addScaledVector(right, g * clamp(-(Math.asin(clamp(fwd.y, -1, 1)) - .05) * 42 * Vf * Vf - w.dot(right) * 620 * Vf, -14000, 14000)); Tq.addScaledVector(fwd, -g * wr * 110 * Vf); }
    }
    // keel and chines grip the water: a planing hull follows its bow instead of skidding, so nothing is left to whip it straight when the wheel is let go
    if (Vf > 3 && st.F > 0) {
      const K = this.tune, g = clamp((Vf - 3) / 8, 0, 1) * clamp(st.F / (MASS * G), 0, 1.3), right = Boat.e2.set(1, 0, 0).applyQuaternion(q); right.y = 0; right.normalize();
      F.addScaledVector(right, clamp(-vel.dot(right) * K.grip * Vf, -9500, 9500) * g); Tq.y -= w.y * K.damp * Vf * g;
    }
    if (this.shore) this.touchLand(F, Tq, ahead);
    F.addScaledVector(vel, -1.15 * vel.length());                       // air drag
    vel.addScaledVector(F, h / MASS);
    const iq = Boat.iq.copy(q).conjugate(); Tq.applyQuaternion(iq); w.applyQuaternion(iq);
    const I = INERTIA, L = Boat.e1.set(w.x * I.x, w.y * I.y, w.z * I.z); Tq.sub(Boat.e2.crossVectors(w, L));
    w.x += Tq.x / I.x * h; w.y += Tq.y / I.y * h; w.z += Tq.z / I.z * h; w.multiplyScalar(Math.exp(-(st.F > 100 ? .9 : .1) * h)); if (w.length() > 8) w.setLength(8); w.applyQuaternion(q);
    pos.addScaledVector(vel, h); const a = w.length(); if (a > 1e-8) q.premultiply(Boat.iq.setFromAxisAngle(Boat.e1.copy(w).divideScalar(a), a * h)).normalize(); st.n++;
  }
  /** Keel, sides and propeller leg against the sand, and the hull against the dock. */
  touchLand(F, Tq) {
    const { pos, q, vel, w, shore } = this, f = Boat.t, v = Boat.v, p = Boat.m1; this.aground = false;
    if (shore.sample(pos.x, pos.z, 1) <= 0) return;
    const hit = (r, px, k) => { const g = shore.height(pos.x + r.x, pos.z + r.z), pen = Math.min(g - (pos.y + r.y), .6); if (pen <= 0) return; this.aground = true;
      v.crossVectors(w, r).add(vel); const N = Math.max(0, k * pen - k * .09 * v.y), h = Math.hypot(v.x, v.z), mu = (this.throttle < -.1 ? .10 : 1.5) * N / Math.max(h, .25); f.set(-v.x * mu, N, -v.z * mu); F.add(f); Tq.add(Boat.e1.crossVectors(r, f)); };
    for (const r of this.P) hit(r, 0, 26000); hit(p.set(0, -.42, 3.5).sub(COM).applyQuaternion(q), 0, 9000);
    if (this.aground && this.throttle < -.1 && vel.length() < 1.6) { f.set(-this.wakeInfo.fx, 0, -this.wakeInfo.fz).multiplyScalar(-this.throttle * MASS * 2.6); F.add(f); }   // crew pushes off while reversing
    const D = shore.dock; if (Math.hypot(pos.x - D.x + 17, pos.z - D.z) > 28) return;
    const fx = this.wakeInfo.fx, fz = this.wakeInfo.fz, gx = this.group.position.x + (pos.x - this.lx), gz = this.group.position.z + (pos.z - this.lz);
    for (const [x, z] of shore.dockPts) {
      const dx = x - gx, dz = z - gz; if (dx * dx + dz * dz > 14) continue; const lx = -fz * dx + fx * dz, lz = -(fx * dx + fz * dz); if (lz > 2.85 || lz < -3.3) continue;
      const u = clamp(((2.8 - lz) / 6 - .35) / .65, 0, 1), hw = 1.18 * (1 - u ** 2.6), side = hw - Math.abs(lx); if (side <= 0) continue; const sg = Math.sign(lx) || 1, slope = u > 0 ? 1.18 * 2.6 * u ** 1.6 / 3.9 : 0;
      let nx = -sg, nz = slope, pen = side; if (2.85 - lz < side) { nx = 0; nz = -1; pen = 2.85 - lz; } const l = Math.hypot(nx, nz); nx /= l; nz /= l; pen = Math.min(pen / l, .5);   // push away from the post, in boat axes
      const wx = -fz * nx - fx * nz, wz = fx * nx - fz * nz; p.set(x - pos.x, -.1, z - pos.z); v.crossVectors(w, p).add(vel); const vn = v.x * wx + v.z * wz, N = Math.max(0, 60000 * pen - 5200 * vn), tv = v.x * -wz + v.z * wx, fr = -clamp(tv * 900, -.35 * N, .35 * N);
      f.set(wx * N - wz * fr, 0, wz * N + wx * fr); F.add(f); Tq.add(Boat.e1.crossVectors(p, f));
    }
  }
  /** Where a moving panel cuts the surface: air is trapped into foam right on that line, and water is thrown outward. */
  throwSpray(T, m1, m2, n, wv, h, last) {
    if (T.stern) return; const c = Boat.c.addVectors(m1, m2).multiplyScalar(.5), rel = Boat.v.crossVectors(this.w, c).add(this.vel); rel.y -= wv; const vn = rel.dot(n); if (vn < .12) return;
    const len = m1.distanceTo(m2), s = rel.length(), hl = Math.hypot(n.x, n.z) || 1, px = this.pos.x, pz = this.pos.z;
    if (last && vn * s > .5) {
      const E = clamp((vn * s - .5) / 14, 0, 1), rad = .05 + .05 * Math.min(vn, 3), K = this.dt * 60, k = clamp(Math.ceil(len / .09), 1, 16);
      for (let i = 0; i < k; i++) {
        const t = (i + Math.random()) / k, o = rad * (.2 + .8 * Math.random()), j = E * (.1 + .9 * Math.random()) * K, b = this.dt * Math.random();   // spread along this frame's travel so there are no gaps
        this.wake.splat(px + m1.x + (m2.x - m1.x) * t + n.x / hl * o - this.vel.x * b, pz + m1.z + (m2.z - m1.z) * t + n.z / hl * o - this.vel.z * b, rad * (.7 + .6 * Math.random()), .42 * j, .12 * j, .12 * j);
      }
    }
    const drop = -rel.y; if (drop > SLAM && n.y < .3) this.slam(m1, m2, n, len, hl, drop);
    if (vn < .5 || n.y > .3) return;
    let k = Math.min(30, len * vn * s * 120 * this.emit); k = Math.floor(k + Math.random());
    for (let i = 0; i < k; i++) {
      const t = Math.random(), e = Math.random(), pick = Math.random(), kind = pick < .035 ? 1 : pick < .26 ? 2 : 0, o = (.55 + .85 * e) * Math.min(vn * 1.5 + s * .17, 9), up = (.15 + .8 * Math.random() * Math.random()) * Math.min(vn * 1.2 + s * .11, 6.5), of = kind === 1 ? .22 : .04;
      this.spray.add(px + m1.x + (m2.x - m1.x) * t + n.x * of, this.pos.y + m1.y + (m2.y - m1.y) * t + .02, pz + m1.z + (m2.z - m1.z) * t + n.z * of,
        n.x / hl * o + this.vel.x * .32 + (Math.random() - .5) * .8, up, n.z / hl * o + this.vel.z * .32 + (Math.random() - .5) * .8, kind, .75 + clamp(vn * s / 26, 0, .9), .75);
    }
  }
  /** The hull coming down onto the water. drop = how fast this bit of hull and the water meet (m/s, waves included).
   *  The water squeezed out leaves faster than the hull arrives, so a small bump spits and a real slam throws a sheet: height and reach follow drop, amount follows its energy (drop squared). */
  slam(m1, m2, n, len, hl, drop) {
    const x = drop - SLAM, px = this.pos.x, pz = this.pos.z, fx = this.wakeInfo.fx, fz = this.wakeInfo.fz; this.hit = Math.max(this.hit || 0, drop);
    let k = Math.floor(Math.min(46, len * x * x * 190 * this.emit) + Math.random());
    for (let i = 0; i < k; i++) {
      const t = Math.random(), q = Math.random(), e = .35 + .65 * Math.random(), pick = Math.random(), kind = pick < .06 ? 1 : pick < .36 ? 2 : 0, out = Math.min(11, drop * (1.0 + 1.5 * q)) * e, up = Math.min(8.5, drop * (.45 + 1.15 * (1 - q) * Math.random() ** .5)) * e, of = .05 + .1 * Math.random(), ax = m1.x + (m2.x - m1.x) * t, az = m1.z + (m2.z - m1.z) * t;
      const lx = -fz * ax + fx * az, lz = COM.z - fx * ax - fz * az, sd = Math.sign(lx) || 1, edge = 1.18 * (1 - clamp(((2.8 - lz) / 6 - .35) / .65, 0, 1) ** 2.6), go = Math.max(0, edge + .06 - Math.abs(lx)) * sd;   // squeezed out sideways, it leaves at the edge of the hull
      let nx = n.x / hl - fz * sd, nz = n.z / hl + fx * sd; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl; const tx = ax - fz * go, tz = az + fx * go;
      this.spray.add(px + tx + nx * of, this.pos.y + m1.y + (m2.y - m1.y) * t + .03, pz + tz + nz * of, nx * out + this.vel.x * .35 + (Math.random() - .5) * drop * .3, up, nz * out + this.vel.z * .35 + (Math.random() - .5) * drop * .3, kind, .8 + clamp(x * .28, 0, 1.5), 1);
      if (i % 3 === 0) { const o = Math.random() * Math.min(1.6, x * .45); this.wake.splat(px + tx + nx * o, pz + tz + nz * o, .08 + .035 * drop, .15, .09, .16); }
    }
  }
  /** what the engine is doing, for the dials and the sound */
  engine(dt, Vf, pitch) {
    const back = this.throttle < 0, th = Math.abs(this.throttle) * (back ? .55 : 1), top = 14 * (this.hp / 150) ** .53, run = clamp(Math.abs(Vf) / top, 0, 1), wet = this.propWet = clamp(((this.propDepth ?? 0) + .12) / .28, 0, 1);
    const want = Math.min(7000, 700 + th ** .9 * (4100 + (1200 + 750 * clamp((this.hp - 150) / 450, 0, 1)) * run) + (1 - wet) * th * 1500);          // the propeller slips less as the boat gets going, and races when it leaves the water
    this.rpm += (want - this.rpm) * (1 - Math.exp(-dt * (want > this.rpm ? 3.2 + 6 * (1 - wet) : 2.8))); this.load += (clamp(th * (1.05 - .30 * run) * (.25 + .75 * wet) + .06, 0, 1) - this.load) * (1 - Math.exp(-dt * 9));
    this.fuel = Math.max(.02, this.fuel - dt * 1.02e-4 * (this.hp / 150) * (.03 + this.load * this.rpm / 6000)); this.heat += (.44 + .10 * this.load - this.heat) * (1 - Math.exp(-dt / 40));     // about two hours flat out on a tank at 150 hp
    const show = { Knots: Math.abs(Vf) * 1.94384 / 60, Rpm: this.rpm / 7000, Trim: (pitch * 57.3 + 3) / 14, Fuel: this.fuel, Temp: this.heat, Oil: .22 + .50 * Math.sqrt(this.rpm / 6000) };
    for (const n in show) { const d = this.dials[n]; d.v += (clamp(show[n], 0, 1.02) - d.v) * (1 - Math.exp(-dt * (n === 'Trim' ? 3 : 8))); d.o.quaternion.copy(d.q).multiply(Boat.iq.setFromAxisAngle(Boat.e1.set(0, 1, 0), -d.v * 4.712389)); }
  }
  post(dt, n) {
    const g = this.group; g.quaternion.copy(this.q); g.position.copy(this.pos).sub(Boat.r.copy(COM).applyQuaternion(this.q));
    this.motor.rotation.y = -this.steer; this.prop.rotation.z += this.throttle * 42 * dt; this.wheel.quaternion.copy(this.wheelQ).multiply(Boat.iq.setFromAxisAngle(Boat.e1.set(0, 1, 0), this.steer * 6)); 
    const f = Boat.f.set(0, 0, -1).applyQuaternion(this.q), hl = Math.hypot(f.x, f.z) || 1, i = this.wakeInfo, sp = Math.hypot(this.vel.x, this.vel.z), Vf = this.vel.dot(f); this.speed = Vf; this.engine(dt, Vf, Math.asin(clamp(f.y, -1, 1)));
    let turn = -Math.atan2(-f.x, -f.z) - this.card.rotation.y; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); this.card.rotation.y += turn * (1 - Math.exp(-dt * 5));      // the compass card floats, so it lags a touch
    i.x = g.position.x; i.z = g.position.z; i.fx = f.x / hl; i.fz = f.z / hl; i.steer = -Math.tan(this.steer) * .8;
    if (n) {
      const s = this.stat, k = 1 - Math.exp(-dt * 14), Fy = Math.max(0, s.F / s.n), fore = clamp(s.fore, -1.6, 3), wet = Fy > 200 && s.fore > -8;
      i.fore += ((wet ? fore : -1.6) - i.fore) * k; i.entry += ((wet ? fore : -3) - i.entry) * k;
      const area = Math.max(1.6, (i.fore - i.aft) * 1.25); i.pressure += (Math.min(Fy, 6 * MASS * G) / RHO / area - i.pressure) * k;
      const touch = wet ? 1 : 0; i.hullFoam = touch * clamp((sp - 1.6) / 9, 0, 1) ** .8; const tw = Math.abs(this.thrust || 0) / 6600; i.propFoam = clamp(tw * 1.5 + touch * clamp(Vf - 3, 0, 9) / 14, 0, 1.2); { const T = Math.abs(this.thrust || 0), Va = Math.max(0, Vf); i.jet = clamp((Math.sqrt(Va * Va + 2 * T / (RHO * .0855)) - Va - 3) / 7, 0, 1); } i.fall = Math.max(0, Vf) * Math.sqrt(2 * clamp(.30 - Vf * .008, .10, .28) / G); i.churn = tw * .5 + touch * clamp(sp / 40, 0, .3);
    }
    this.sternSplash(dt, sp, Vf);
  }
  /** One splash event: water torn off together flies together, as a cluster of drops around a small lump. Position in boat axes (x starboard, z aft). */
  burst(x, z, out, up, along, drops, spread) {
    const f = this.wakeInfo, g = this.group.position, px = g.x - f.fz * x - f.fx * z, pz = g.z + f.fx * x - f.fz * z, y = this.ocean.sample(px, pz, 0, Boat.o, 1)[0];
    const vx = -f.fz * out + f.fx * along, vz = f.fx * out + f.fz * along, r = () => (Math.random() + Math.random() - 1) * spread;
    for (let i = 0; i < drops; i++) { const e = .45 + .75 * Math.random(), t = Math.random() * .05, a = vx * e + r() * .7, b = up * e + r() * .3, c = vz * e + r() * .7; this.spray.add(px + a * t + r() * .04, y + .01 + Math.max(0, b * t), pz + c * t + r() * .04, a, b, c, 0); }
    for (let i = 0; i < 3; i++) { const e = .4 + .6 * Math.random(), t = Math.random() * .05; this.spray.add(px + vx * t + r() * .08, y + .01 + up * e * t, pz + vz * t + r() * .08, vx * e + r() * .5, up * e, vz * e + r() * .5, 2, .7 + clamp(up * .16, 0, .8), .9); }
    if (Math.random() < .16) this.spray.add(px, y + .06, pz, vx * .6, up * .6, vz * .6, 1, .7 + clamp(up * .14, 0, .7), .6);
  }
  /** Splash behind the boat, from the forces the physics just worked out. */
  sternSplash(dt, sp, Vf) {
    const n = q => Math.floor(q * dt + Math.random()), Va = Math.max(0, Vf), dp = this.propDepth ?? 1, g2 = () => Math.random() + Math.random() - 1;
    // 1. propeller jet (momentum theory): thrust speeds the water up by dv; the jet widens until it breaks the surface, weaker the deeper it started
    const T = Math.abs(this.thrust || 0), back = this.throttle < 0 ? -1 : 1, dv = Math.sqrt(Va * Va + 2 * T / (RHO * .0855)) - Va, xb = Math.max(0, (dp - .10) / .22), u = dv * Math.min(1, 1.6 / (xb + .6)), bare = 1 + 2.5 * (1 - THREE.MathUtils.smoothstep(dp, -.05, .14));
    if (dp > -.2 && u > .8) for (let i = n(95 * Math.min(1, (u / 8) ** 2) * bare); i > 0; i--) {
      const z = xb + Math.random() * 1.5, s = Math.tan(this.steer); this.burst(g2() * (.20 + .14 * z) + s * z * back, 3.52 + z * back, g2() * u * .16 + s * u * .3, u * (.12 + .24 * Math.random()), -back * u * .30 + Va * .10, 9 + Math.random() * 14 | 0, .25 + u * .07);
    }
    // 2. the engine leg cuts the surface like a post: thin water climbs it and peels off to both sides
    if (Vf > 3) for (let i = n(34 * Math.min(1.4, (Vf / 14) ** 1.6)); i > 0; i--) { const sd = Math.random() < .5 ? -1 : 1; this.burst(sd * .09, 3.32 + Math.random() * .3, sd * Vf * (.05 + .09 * Math.random()), Math.min(3.6, Vf * (.06 + .15 * Math.random())), Vf * .40, 8 + Math.random() * 9 | 0, .12 + Vf * .022); }
    // 3. the hollow behind the transom falls shut: its two walls collapse and throw water up at the edges
    const d = clamp(.30 - Va * .008, .10, .28), fall = this.wakeInfo.fall, v = Math.sqrt(2 * G * d);
    if (Vf > 2.5 && this.wakeInfo.hullFoam > 0) for (let i = n(75 * Math.min(1, (Vf - 2.5) / 5)); i > 0; i--) { const sd = Math.random() < .5 ? -1 : 1, q = Math.random(); this.burst(sd * (.62 + .45 * Math.random()), 2.75 + fall * (.55 + .9 * q), sd * v * (.10 + .45 * Math.random()), v * (.35 + .75 * Math.random() ** 1.5), Va * .16, 7 + Math.random() * 11 | 0, .35); }
  }
}
Object.assign(Boat, { o: [0, 0], F: v3(), Tq: v3(), f: v3(), n: v3(), t: v3(), v: v3(), c: v3(), e1: v3(), e2: v3(), m1: v3(), m2: v3(), r: v3(), d: v3(), s: v3(), iq: new THREE.Quaternion() });
