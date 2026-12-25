// Fishing: cast, wait, set the hook, fight the fish, lift it out. Also draws the rod, the line, the float, the blood and the fish you hold up.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, mix = THREE.MathUtils.lerp, rnd = (a, b) => a + Math.random() * (b - a), UP = v3(0, 1, 0), G = 9.81;
const turnTo = a => Math.atan2(Math.sin(a), Math.cos(a)), RINGS = 26, SIDES = 7, BUTT = .30, LINE = 28;
const LOOK = [[.23, .11, .05], [.035, .05, .06], [.02, .02, .024], [.012, .05, .09]];                // rod colours, from the rusty one up

/** the rod: a thin tube bent by whatever pulls on the tip. Lives in the boat's own directions */
export class Rod {
  constructor(parent) {
    this.group = new THREE.Group(); parent.add(this.group); const n = (RINGS + 1) * SIDES, idx = []; this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    for (let i = 0; i < RINGS; i++) for (let k = 0; k < SIDES; k++) { const a = i * SIDES + k, b = i * SIDES + (k + 1) % SIDES; idx.push(a, a + SIDES, b, b, a + SIDES, b + SIDES); }
    const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3)); g.setIndex(idx);
    const m = this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, side: THREE.DoubleSide })); m.frustumCulled = false; m.castShadow = true; this.group.add(m);
    const steel = new THREE.MeshStandardMaterial({ color: 0xb9bec2, metalness: 1, roughness: .28 }), dark = new THREE.MeshStandardMaterial({ color: 0x15171a, metalness: .4, roughness: .4 });
    this.guides = new THREE.InstancedMesh(new THREE.TorusGeometry(1, .13, 5, 14), steel, 7); this.guides.frustumCulled = false; this.group.add(this.guides);
    // spinning reel, hanging under the handle: foot, body, spool, rotor and a handle that turns
    const reel = this.reel = new THREE.Group(), add = (geo, mat, x, y, z, rx = 0, rz = 0, to = reel) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = true; to.add(o); return o; };
    add(new THREE.BoxGeometry(.012, .05, .02), dark, 0, -.038, .01); add(new THREE.SphereGeometry(.026, 14, 10), dark, 0, -.075, .018); add(new THREE.CylinderGeometry(.027, .030, .022, 20), dark, 0, -.075, -.018, Math.PI / 2); add(new THREE.CylinderGeometry(.022, .022, .026, 20), steel, 0, -.075, -.042, Math.PI / 2); add(new THREE.CylinderGeometry(.026, .026, .004, 20), steel, 0, -.075, -.056, Math.PI / 2);
    const bail = add(new THREE.TorusGeometry(.034, .0016, 6, 18, Math.PI), steel, 0, -.075, -.045); bail.rotation.set(.3, 0, 0);
    this.arm = new THREE.Group(); this.arm.position.set(-.030, -.075, .018); reel.add(this.arm); add(new THREE.CylinderGeometry(.004, .004, .03, 8), steel, -.012, 0, 0, 0, Math.PI / 2, this.arm); add(new THREE.BoxGeometry(.004, .058, .008), steel, -.028, -.026, 0, 0, 0, this.arm); add(new THREE.SphereGeometry(.011, 10, 8), dark, -.040, -.052, 0, 0, 0, this.arm); this.group.add(reel);
    this.tip = v3(); this.base = v3(); this.dir = v3(0, .7, -.7); this.len = 2; this.tier = -1; this.M = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.sc = v3();
  }
  set(tier, len) { if (tier === this.tier) return; this.tier = tier; this.len = len; const c = LOOK[tier]; for (let i = 0; i <= RINGS; i++) { const s = this.s(i), k = s < -.02 || s > .06 && s < .30 ? [.42, .27, .14] : s < .30 ? [.02, .02, .02] : (Math.round(s * 9) % 5 ? c : c.map(x => x * .4 + .08)); for (let j = 0; j < SIDES; j++) this.col.set(k, (i * SIDES + j) * 3); } this.geo.attributes.color.needsUpdate = true; }
  s(i) { return i < 9 ? -BUTT + i / 8 * (.32 + BUTT) : .32 + (i - 8) / (RINGS - 8) * (this.len - .32); }
  /** base: where the hand is. dir: where the rod points. pull: direction the line pulls, how: how hard (0 to 1) */
  draw(base, dir, pull, how, arm) {
    const p = this.p ||= v3(), d = this.d ||= v3(), a = this.a ||= v3(), b = this.b ||= v3(), k = this.k ||= v3(); this.base.copy(base); this.dir.copy(dir); k.copy(pull).addScaledVector(dir, -pull.dot(dir)); let last = -BUTT, gi = 0; p.copy(base).addScaledVector(dir, -BUTT);
    for (let i = 0; i <= RINGS; i++) {
      const s = this.s(i), t = clamp((s - .25) / (this.len - .25), 0, 1); d.copy(dir).addScaledVector(k, how * 1.9 * t ** 1.7).normalize(); p.addScaledVector(d, s - last); last = s;
      a.crossVectors(d, UP); if (a.lengthSq() < 1e-4) a.set(1, 0, 0); a.normalize(); b.crossVectors(a, d); const r = s < .30 ? (s < -.02 || s > .06 ? .0125 : .0095) : mix(.0062, .0013, t);
      for (let j = 0; j < SIDES; j++) { const w = j / SIDES * 6.2832, x = Math.cos(w), y = Math.sin(w), o = (i * SIDES + j) * 3; for (const [q, c] of [[0, 'x'], [1, 'y'], [2, 'z']]) { const n = a[c] * x + b[c] * y; this.nor[o + q] = n; this.pos[o + q] = p[c] + n * r; } }
      if (i > 9 && (i - 9) % 3 === 0 && gi < 7) { const R = mix(.013, .004, t); this.M.compose(this.v ||= v3(), this.q.setFromUnitVectors(v3z, d), this.sc.setScalar(R)); this.M.setPosition(p.x - b.x * R, p.y - b.y * R, p.z - b.z * R); this.guides.setMatrixAt(gi++, this.M); }
    }
    this.tip.copy(p); this.guides.count = gi; this.guides.instanceMatrix.needsUpdate = true; this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = true;
    this.reel.position.copy(base).addScaledVector(dir, .02); this.M.lookAt(v3o, dir, UP); this.reel.quaternion.setFromRotationMatrix(this.M); this.arm.rotation.x = arm;
  }
}
const v3z = v3(0, 0, 1), v3o = v3();

export class Fishing {
  /** gear(): what the player fishes with now. on: { caught(fish), say(text), room() } */
  constructor({ scene, boat, angler, shoals, ocean, water, shore, spray, wake, gear, on }) {
    Object.assign(this, { scene, boat, angler, shoals, ocean, water, shore, spray, wake, gear, on }); this.active = false; this.state = 'off'; this.pose = { pitch: .8, strain: 0, swing: 0, side: 0, reel: 0, dir: v3(0, .7, -.7) };
    this.rod = new Rod(boat.group); this.rod.group.visible = false; this.held = false; this.hook = v3(); this.vel = v3(); this.tipW = v3(); this.t = 0; this.power = 0; this.tension = 0; this.side = 0; this.yaw = 0; this.dirS = v3(0, .7, -.7); this.bend = 0; this.o = [0, 0];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LINE * 3), 3)); this.line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xe8f2f4, transparent: true, opacity: .62, depthWrite: false })); this.line.frustumCulled = false; this.line.visible = false; scene.add(this.line);
    // float: red above, white below, with a thin stem
    const paint = (geo, f) => { const p = geo.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) c.set(f(p.getY(i)), i * 3); geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo; }, fm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .3 });
    this.float = new THREE.Group(); this.float.add(new THREE.Mesh(paint(new THREE.SphereGeometry(.036, 20, 14), y => y > 0 ? [.75, .03, .015] : [.85, .85, .82]), fm), new THREE.Mesh(paint(new THREE.CylinderGeometry(.004, .004, .15, 8), y => y > 0 ? [.8, .25, .02] : [.9, .9, .9]), fm)); this.float.visible = false; scene.add(this.float);
    // blood: a few soft clouds that spread and thin out
    const N = this.bn = 28, bg = new THREE.BufferGeometry(); this.bp = new Float32Array(N * 3); this.bs = new Float32Array(N * 2); this.bv = Array.from({ length: N }, () => ({ v: v3(), t: 9, r: .1 })); this.bi = 0; bg.setAttribute('position', new THREE.BufferAttribute(this.bp, 3)); bg.setAttribute('aS', new THREE.BufferAttribute(this.bs, 2));
    this.blood = new THREE.Points(bg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uAmb: water.uniforms.uAmb, uH: { value: 700 } }, vertexShader: 'attribute vec2 aS; varying float vA; uniform float uH; void main(){ vec4 p = modelViewMatrix*vec4(position,1.); vA = aS.y; gl_Position = projectionMatrix*p; gl_PointSize = aS.y > .002 ? min(aS.x*uH/max(-p.z,.2),240.) : 0.; }',
      fragmentShader: 'varying float vA; uniform vec3 uAmb; void main(){ vec2 d = gl_PointCoord*2.-1.; float r = dot(d,d); if (r > 1.) discard; float a = exp(-r*3.)*(1.-r)*vA; gl_FragColor = vec4(vec3(.42,.022,.012)*(uAmb*.9+.05),a); }' })); this.blood.frustumCulled = false; scene.add(this.blood);
    this.shown = {}; this.ui();
  }
  ui() {
    const el = this.box = document.createElement('div'); el.id = 'fishing'; el.hidden = true; el.innerHTML = '<div id="fPrompt" role="status"></div><div id="fBar" hidden><i></i><span></span></div>'; document.body.append(el); this.prompt = el.querySelector('#fPrompt'); this.bar = el.querySelector('#fBar');
    const c = this.card = document.createElement('div'); c.id = 'catch'; c.hidden = true; c.setAttribute('role', 'status'); document.body.append(c);
  }
  tell(t) { if (this.told !== t) { this.told = t; this.prompt.textContent = t; } }
  gauge(v, label, col) { this.bar.hidden = v === null; if (v === null) return; this.bar.firstChild.style.cssText = `transform:scaleX(${clamp(v, 0, 1)});background:${col}`; if (this.lab !== label) this.bar.lastChild.textContent = this.lab = label; }
  /** stand up and pick up the rod, or put it away */
  toggle(v = !this.active) {
    if (v && Math.abs(this.boat.speed) > 2.2) { this.on.say('Slow down before you fish'); return; } if (this.active === v) return; this.active = this.angler.stand = v; this.box.hidden = !v; this.stop(); this.state = v ? 'ready' : 'off'; this.rod.group.visible = v; this.card.hidden = true; if (v) { const g = this.gear(); this.rod.tier = -1; this.rod.set(g.rodLook, g.len); }
  }
  /** everything in the water comes back in */
  stop() { if (this.fish) { this.kind.remove(this.fish); this.fish = null; } if (this.trophy) { this.trophy.root.visible = false; this.trophy = null; } this.float.visible = this.line.visible = false; this.held = false; this.tension = 0; this.pose.strain = this.pose.reel = this.pose.side = 0; }
  surface(x, z) { return this.ocean.sample(x, z, 0, this.o)[0]; }
  bed(x, z) { return this.water.bedHeight(x, z, (a, b, c) => this.shore.sample(a, b, c)); }
  key(down) {
    this.held = down; if (!down) { if (this.state === 'wind') this.cast(); return; }
    if (this.state === 'ready') { this.state = 'wind'; this.t = 0; } else if (this.state === 'bite') this.strike(); else if (this.state === 'wait') this.early = .001; else if (this.state === 'land') this.keep(true);
  }
  release() { if (this.state === 'land') this.keep(false); }
  /** where the line leaves for: straight ahead of the camera */
  fwd(o) { return o.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  cast() {
    this.on.sound?.('cast', .35 + .5 * this.power, .9 + .25 * this.power); const g = this.gear(), R = g.cast * (.25 + .75 * this.power), v = Math.sqrt(R * G / Math.sin(1.4)) * .97, d = this.fwd(this.f1 ||= v3()); this.hook.copy(this.tipW); this.vel.copy(d).multiplyScalar(v * Math.cos(.70)); this.vel.y = v * Math.sin(.70); this.vel.add(this.boat.vel); this.state = 'fly'; this.t = 0; this.float.visible = this.line.visible = true;
  }
  landHook() {
    const p = this.hook, s = this.surface(p.x, p.z), d = s - this.bed(p.x, p.z); if (this.shore.height(p.x, p.z) > s - .05) { this.on.say('That landed on dry ground'); this.back(); return; }
    p.y = s; this.splash(p, 1.4, 10, 'plop'); this.state = 'wait'; this.t = 0; this.depth = d; this.need = this.waitTime(); this.fish = null; if (d < 1.1) this.on.say('Shallow here. Fish like it deeper');
  }
  back() { this.stop(); this.state = 'ready'; this.t = 0; }
  /** seconds until something takes the bait: quicker close to a school, with better bait, and at dawn and dusk */
  waitTime() {
    const g = this.gear(), n = this.shoals.nearest(this.hook.x, this.hook.z), near = n ? clamp(1 - (n.d - 3) / 14, 0, 1) : 0, h = this.on.hours(), dusk = Math.max(Math.exp(-((h - 6.8) ** 2) / 1.2), Math.exp(-((h - 18.6) ** 2) / 1.2)); this.closeBy = near > .1 ? n : null;
    return this.depth < .9 ? 1e9 : rnd(8, 22) / (g.bait * (.55 + 1.7 * near) * (1 + .8 * dusk));
  }
  /** which fish comes: mostly what swims nearby, otherwise by how common it is and how deep the water is */
  pick() {
    const g = this.gear(); if (this.closeBy && Math.random() < .7) return this.closeBy.k; const w = this.shoals.kinds.map(k => k.kind.bite * (this.depth > k.kind.deep * .85 ? 1 : .05) * (k.kind.bite < .5 ? 1 + g.big * 4 : 1)); let r = Math.random() * w.reduce((a, b) => a + b); return this.shoals.kinds[w.findIndex(x => (r -= x) <= 0)] || this.shoals.kinds[0];
  }
  come() {
    const k = this.kind = this.pick(), f = this.fish = k.solo(), a = Math.random() * 6.283, p = this.bait(); f.size *= 1 + .12 * this.gear().big; f.x = p.x + Math.sin(a) * 3.2; f.z = p.z + Math.cos(a) * 3.2; f.y = Math.max(p.y - .3, this.bed(f.x, f.z) + .25 * f.size); f.yaw = a; f.pitch = 0; f.speed = .8; f.turn = 0; this.state = 'come'; this.t = 0; this.nib = 1 + Math.floor(Math.random() * 3);
  }
  bait() { return (this.b1 ||= v3()).set(this.hook.x, this.surface(this.hook.x, this.hook.z) - Math.min(1.5, this.depth * .55), this.hook.z); }
  strike() {
    const f = this.fish, w = this.w = this.kind.pounds(f); f.hooked = true; this.kind.play(f, 'Hooked'); this.bleed(this.mouth(f), 9, .05); this.bleeding = 5; this.state = 'fight'; this.t = 0; this.stam = 1; this.L = Math.max(3, Math.hypot(this.hook.x - this.tipW.x, this.hook.z - this.tipW.z)); this.ang = Math.atan2(-(this.hook.x - this.tipW.x), -(this.hook.z - this.tipW.z)); this.run = .6; this.runT = 1.4; this.dirn = Math.random() < .5 ? -1 : 1; this.over = this.slack = 0; this.tension = .4; this.deep = Math.max(.5, -f.y); this.pose.swing = 1;
  }
  mouth(f) { const L = .155 * f.size, m = this.m1 ||= v3(); return m.set(f.x - Math.sin(f.yaw) * Math.cos(f.pitch) * L, f.y + Math.sin(f.pitch) * L, f.z - Math.cos(f.yaw) * Math.cos(f.pitch) * L); }
  bleed(p, n, r) { for (let i = 0; i < n; i++) { const j = this.bi++ % this.bn, b = this.bv[j]; b.t = -Math.random() * .4; b.r = r * rnd(.6, 1.3); b.v.set(rnd(-1, 1), rnd(-.3, .7), rnd(-1, 1)).multiplyScalar(.09); this.bp.set([p.x + rnd(-1, 1) * .02, p.y, p.z + rnd(-1, 1) * .02], j * 3); } }
  splash(p, up, n, what = 'splash') { this.on.sound?.(what, what === 'plop' ? .8 : Math.min(1, .12 + n * .03), what === 'plop' ? 1 : 1.35 - .15 * up, p); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = up * rnd(.15, .5); this.spray.add(p.x, p.y + .02, p.z, Math.cos(a) * s, up * rnd(.4, 1), Math.sin(a) * s, i % 5 ? 0 : 2, .5, .8); } this.wake.splat(p.x, p.z, .16, .25, .15, .1); }
  lose(text) { const f = this.fish; if (f) { f.hold = false; f.hooked = false; f.clip = null; f.scare = 1; f.s.x = f.x; f.s.z = f.z; f.s.bed = f.bed = this.bed(f.x, f.z); f.s.solo = false; f.s.mine = false; f.level = .3; this.fish = null; } this.on.say(text); this.back(); }
  /** a copy of the fish that hangs from the line, out of the water */
  lift() {
    const f = this.fish, k = this.kind; let s = this.shown[k.kind.id]; if (!s) { const root = clone(k.gltf.scene), mixer = new THREE.AnimationMixer(root), swim = mixer.clipAction(k.gltf.animations.find(a => a.name === 'Swim')); swim.play(); root.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; } }); root.getObjectByName('snapper_hook').visible = false; this.scene.add(root); s = this.shown[k.kind.id] = { root, mixer }; }
    s.root.scale.setScalar(f.size); s.root.visible = true; this.trophy = s; this.flap = 1; this.spin = this.yaw + 1.4; this.up = 0; const cm = f.size * 40.5, lb = this.w; this.catch = { id: k.kind.id, name: k.kind.name, inches: +(cm / 2.54).toFixed(1), lb: +lb.toFixed(lb < 10 ? 2 : 1), value: Math.max(1, Math.round(lb * k.kind.price)) }; this.from = v3(f.x, f.y, f.z); k.remove(f); this.fish = null; this.state = 'land'; this.t = 0; this.tension = 0;
    const c = this.catch, info = this.on.landed(c); this.card.innerHTML = ''; const add = (tag, t) => { const e = document.createElement(tag); e.textContent = t; this.card.append(e); }; add('h2', c.name); add('p', `${c.inches} in, ${c.lb} lb` + (info.worth ? `, worth $${c.value}` : '')); if (info.record) add('p', 'Your biggest one so far'); add('p', info.full ? 'The cooler is full. X lets it go' : 'Space keeps it, X lets it go'); this.card.hidden = false;
  }
  keep(yes) {
    if (this.t < .7) return; if (yes && !this.on.keep(this.catch)) return; this.card.hidden = true; if (!yes) { const k = this.shoals.kinds.find(k => k.kind.id === this.catch.id), f = k.solo(this.trophy.root.scale.x), p = this.trophy.root.position; Object.assign(f, { x: p.x, z: p.z, y: -.5, yaw: this.yaw, pitch: -.4, speed: 1, turn: 0 }); this.splash(v3(p.x, this.surface(p.x, p.z), p.z), 2, 18); this.fish = f; const s = this.on.say; this.on.say = () => {}; this.lose(''); this.on.say = s; s('Let go'); } this.back();
  }
  update(dt, yaw, side, menu) {
    const P = this.pose, b = this.boat; this.t += dt; this.age(dt); if (!this.active) { this.stow(dt); return; } if (menu || Math.abs(b.speed) > 4) { this.toggle(false); return; } const g = this.gear();
    this.side += (side - this.side) * (1 - Math.exp(-dt * 6)); P.reel = 0; P.swing *= Math.exp(-dt * 5); let pitch = .80, strain = 0; const fw = Math.atan2(-b.wakeInfo.fx, -b.wakeInfo.fz); let aimYaw = this.state === 'fight' ? this.ang : yaw; if (this.state !== 'land') this.yaw = aimYaw;
    this.angler.aim = turnTo(this.yaw - fw); this.gauge(null);
    if (this.state === 'ready') this.tell('Hold Space to cast');
    else if (this.state === 'wind') { const c = this.t / 1.15 % 2; this.power = c < 1 ? c : 2 - c; pitch = mix(1.1, 2.25, Math.min(1, this.t * 3.5)); this.tell('Let go to cast'); this.gauge(this.power, 'Power', '#fff'); }
    else if (this.state === 'fly') { pitch = .35; P.swing = Math.max(P.swing, 1 - this.t * 2); this.vel.y -= G * dt; this.vel.multiplyScalar(1 - .05 * dt); this.hook.addScaledVector(this.vel, dt); this.tell(''); if (this.hook.y <= Math.max(this.surface(this.hook.x, this.hook.z), this.shore.height(this.hook.x, this.hook.z)) || this.t > 8) this.landHook(); }
    else if (this.state === 'wait' || this.state === 'come' || this.state === 'bite') this.soak(dt, g);
    else if (this.state === 'fight') { this.fight(dt, g); pitch = 1.0 + .15 * this.tension; strain = clamp(this.tension, 0, 1.1); }
    else if (this.state === 'land') { this.show(dt); pitch = 1.25; strain = .15; this.tell(''); }
    if (this.state === 'wait') pitch = .62; P.side = this.state === 'fight' ? this.side : 0; P.strain += (strain - P.strain) * (1 - Math.exp(-dt * 7));
    const a = this.angler.aim - P.side * .7, d = P.dir, cp = Math.cos(pitch), go = this.dg ||= v3(); go.set(-Math.sin(a) * cp, Math.sin(pitch), -Math.cos(a) * cp); d.lerp(go, 1 - Math.exp(-dt * (this.state === 'fly' ? 22 : 9))).normalize(); P.pitch = pitch;
  }
  /** hook in the water, waiting for a fish */
  soak(dt, g) {
    const h = this.hook; if (this.held && this.state === 'wait' && this.early) { this.early += dt; if (this.early > .25) { const dx = this.tipW.x - h.x, dz = this.tipW.z - h.z, l = Math.hypot(dx, dz), v = g.speed * 1.6 * dt; this.pose.reel = dt * 13; if (l < 2.4) { this.back(); this.held = false; return; } h.x += dx / l * v; h.z += dz / l * v; this.depth = this.surface(h.x, h.z) - this.bed(h.x, h.z); this.need += dt * .6; } } else this.early = 0;
    const s = this.surface(h.x, h.z); let dip = 0; if (this.state === 'wait') { this.tell('Wait for a bite. Hold Space to reel in'); if (this.t > this.need) this.come(); }
    else { const f = this.fish, p = this.bait(), dx = p.x - f.x, dy = p.y - f.y, dz = p.z - f.z, l = Math.hypot(dx, dz);
      if (this.state === 'come') { this.tell('Something is there'); f.yaw += clamp(turnTo(Math.atan2(-dx, -dz) - f.yaw) * 4, -3, 3) * dt; const go = clamp(l - .15 * f.size, 0, 1.2); f.speed = go; f.x -= Math.sin(f.yaw) * go * dt; f.z -= Math.cos(f.yaw) * go * dt; f.y += dy * dt * 1.5; f.pitch = clamp(dy * .5, -.4, .4); if (l < .16 * f.size + .08) { if (this.nib > 0) { if (!this.nt) { this.nt = rnd(.5, 1.2); this.kind.play(f, 'Bite'); } this.nt -= dt; dip = this.nt < .22 ? .05 : 0; if (this.nt <= 0) { this.nt = 0; this.nib--; } } else { this.state = 'bite'; this.t = 0; this.kind.play(f, 'Bite'); this.splash(v3(h.x, s, h.z), 1, 6); } } else if (this.t > 14) { this.kind.remove(f); this.fish = null; this.state = 'wait'; this.t = 0; this.need = this.waitTime(); } }
      if (this.state === 'bite') { dip = .22; this.tell('Fish on! Press Space'); f.y -= dt * .3; this.bend = .3; if (this.t > g.window) this.lose('Too late. It took the bait'); } }
    if (!this.fish && this.state !== 'wait') return; const y = s + .012 - dip; h.y += (y - h.y) * (1 - Math.exp(-dt * (dip ? 14 : 8)));
  }
  /** the fight. tension 1 = the line is at its limit; no tension at all lets the hook fall out */
  fight(dt, g) {
    const f = this.fish, k = this.kind.kind, tip = this.tipW; if (!f.clip) { this.kind.play(f, 'Hooked'); f.t = 2.4; } this.runT -= dt; if (this.runT <= 0) { this.run = this.run > .5 ? rnd(.1, .35) : rnd(.7, 1) * (.35 + .65 * this.stam); this.runT = this.run > .5 ? rnd(1.2, 2.8) : rnd(1.2, 2.6) * (1.6 - this.stam); if (Math.random() < .5) this.dirn *= -1; }
    const pull = Math.min(this.w, 6 + this.w * .45) * k.fight * (.35 + 1.5 * this.run) * (.25 + .75 * this.stam), force = pull / g.lb, reel = this.held ? 1 : 0, against = clamp(this.side * this.dirn, -1, 1);
    // tension: the fish's pull, plus winding against it. A good reel lets line slip out before it breaks
    let want = force * (.75 + .30 * reel) + reel * (.16 + .30 * this.run * (1 - g.drag)) - against * .10 * this.run; const slip = clamp((want - (.62 + .22 * g.drag)) / .4, 0, 1) * g.drag; want -= slip * .35; if (!reel) want = Math.min(want, .30 + force * .35) * (.25 + .75 * this.run); this.tension += (want - this.tension) * (1 - Math.exp(-dt * 3.2));
    const out = (reel ? clamp(force - .55, 0, 1.2) * (.4 + slip) : .35 + force * .9) * this.run * 1.5; this.takes = out; this.L += (out - reel * g.speed * clamp(1.15 - this.tension * .75, .15, 1)) * dt; this.pose.reel = reel * dt * 14;
    this.stam = Math.max(0, this.stam - dt * (.012 + .10 * this.tension * (1 + .8 * Math.max(0, against)) / (1 + this.w * .10)));
    this.ang += this.dirn * this.run * .9 * dt / Math.max(1, this.L * .22); const near = clamp(1 - (this.L - 2) / 6, 0, 1), x = tip.x - Math.sin(this.ang) * this.L, z = tip.z - Math.cos(this.ang) * this.L, s = this.surface(x, z), bed = this.bed(x, z);
    if (bed > s - .5) { this.dirn *= -1; this.ang += this.dirn * dt * 2; this.L = Math.max(1.5, this.L - dt * 2); }
    const y = Math.max(bed + .2 * f.size, s - mix(Math.min(this.deep, s - bed - .3), .22, near) - (this.run > .6 ? .25 * (1 - near) : 0)), vx = (x - f.x) / dt, vz = (z - f.z) / dt; f.x = x; f.z = z; f.y += (y - f.y) * (1 - Math.exp(-dt * 3)); f.speed = .5 + 2.2 * this.run;
    const away = this.ang + this.dirn * (.5 + .7 * this.run), face = this.run > .45 ? away : this.ang + Math.PI; const turn = clamp(turnTo(face - f.yaw) * 5, -6, 6); f.yaw += turn * dt; f.turn += (clamp(turn * .2, -.6, .6) - f.turn) * (1 - Math.exp(-dt * 8)); f.pitch = clamp((f.y - (f.py ?? f.y)) / dt * .3, -.4, .4); f.py = f.y;
    if (s - f.y < .45 && this.run > .5 && Math.random() < dt * 5) this.splash(v3(f.x, s, f.z), 1.2 + f.size, 12); if (this.bleeding > 0 && Math.random() < dt * 3.5) { this.bleeding -= .5; this.bleed(this.mouth(f), 1, .035); }
    this.hook.copy(this.mouth(f)); this.over = this.tension > 1 ? this.over + dt : Math.max(0, this.over - dt * 1.5); this.slack = this.tension < .09 && this.t > 2 ? this.slack + dt : Math.max(0, this.slack - dt * 2);
    this.gauge(this.tension, this.tension > .85 ? 'Let line out!' : this.slack > .4 ? 'Keep it tight!' : 'Line', this.tension > .85 ? '#ff5a4f' : this.tension > .65 ? '#ffc24d' : '#5fe0dc'); this.tell(this.run > .55 && this.tension > .6 ? 'It is running! Ease off Space' : `Hold Space to reel. Pull ${this.dirn > 0 ? 'right (D)' : 'left (A)'}   ${Math.round(this.L * 3.281)} ft`);
    if (this.over > g.snap) { this.lose('The line snapped'); return; } if (this.slack > 2.6) { this.lose('The hook came out'); return; } if (this.L > g.spool) { this.lose('It took all of your line'); return; } if (this.L < 1.9 && this.t > 2) { this.splash(v3(f.x, s, f.z), 2, 24); this.lift(); }
  }
  /** the fish hangs from the rod tip and flaps now and then */
  show(dt) {
    const T = this.trophy, r = T.root, len = .155 * r.scale.x, tip = this.tipW; this.up = Math.min(1, this.up + dt * 1.6); const k = this.up * this.up * (3 - 2 * this.up), hang = this.h1 ||= v3(), d = this.angler.now, sc = (this.c1 ||= v3()).copy(this.angler.eye); sc.y -= .30; const f = this.angler.aim; sc.x += -Math.sin(f) * .55 - Math.cos(f) * .30; sc.z += -Math.cos(f) * .55 + Math.sin(f) * .30; this.boat.group.localToWorld(sc);
    hang.copy(sc); this.hook.copy(this.from).lerp(hang, k); this.spin += dt * .35 * Math.sin(this.t * .7); if (Math.random() < dt * .35) this.flap = 1; this.flap *= Math.exp(-dt * .9); T.mixer.update(dt * (.4 + 5 * this.flap)); const sw = Math.sin(this.t * 2.1) * .05 + Math.sin(this.t * 17) * .16 * this.flap;
    r.quaternion.setFromEuler((this.e1 ||= new THREE.Euler()).set(Math.PI / 2 * k + sw * .4, this.spin, 0, 'YXZ')); r.rotateY(sw); const m = (this.m2 ||= v3()).set(0, 0, -len).applyQuaternion(r.quaternion); r.position.copy(this.hook).sub(m); if (this.t < 2.5 && Math.random() < dt * 14) this.spray.add(r.position.x, r.position.y - len, r.position.z, rnd(-.2, .2), 0, rnd(-.2, .2), 0, .4, .8);
  }
  age(dt) {
    let any = false; for (let i = 0; i < this.bn; i++) { const b = this.bv[i]; if (b.t > 4) { this.bs[i * 2 + 1] = 0; continue; } any = true; b.t += dt; const t = Math.max(0, b.t); b.v.multiplyScalar(1 - dt * .8); this.bp[i * 3] += b.v.x * dt; this.bp[i * 3 + 1] += b.v.y * dt; this.bp[i * 3 + 2] += b.v.z * dt; this.bs[i * 2] = b.r * (1 + 3.4 * Math.sqrt(t)); this.bs[i * 2 + 1] = b.t < 0 ? 0 : .72 * Math.min(1, t * 6) * (1 - t / 4) ** 1.6 / (1 + t * .5); }
    this.blood.visible = any; if (any) { this.blood.geometry.attributes.position.needsUpdate = this.blood.geometry.attributes.aS.needsUpdate = true; this.blood.material.uniforms.uH.value = innerHeight * devicePixelRatio * .5; }
  }
  /** in the skiff the rod lies across the benches; the motorboat has holders with rods of its own */
  stow() { const s = this.boat.name === 'skiff'; this.rod.group.visible = s; if (!s) return; const g = this.gear(); this.rod.set(g.rodLook, g.len); this.rod.draw((this.s1 ||= v3(-.20, .485, 1.30)), (this.s2 ||= v3(.02, .075, -1).normalize()), UP, -.02, 0); }
  /** rod, line and float, after the body has moved */
  draw(dt) {
    if (!this.active) return; const A = this.angler, G_ = this.boat.group, base = (this.d1 ||= v3()).copy(A.now.hr).addScaledVector(this.pose.dir, -.02), pull = this.d2 ||= v3(), lined = this.line.visible; G_.updateMatrixWorld();
    if (lined) { pull.copy(this.hook); G_.worldToLocal(pull).sub(base).normalize(); } else pull.set(0, -1, 0); const load = this.state === 'fight' ? .12 + .62 * clamp(this.tension, 0, 1.15) + .03 * Math.sin(this.t * 31) * this.run : this.state === 'land' ? .10 + .012 * this.trophy.root.scale.x * 4 : this.state === 'bite' ? .22 : this.state === 'fly' ? .10 * Math.sin(this.t * 24) * Math.exp(-this.t * 5) : this.state === 'come' && this.nt && this.nt < .22 ? .10 : .015; this.bend += (load - this.bend) * (1 - Math.exp(-dt * 14));
    this.rod.draw(base, this.pose.dir, pull, this.bend, A.crankA); G_.localToWorld(this.tipW.copy(this.rod.tip)); const fl = this.float; fl.visible = lined && this.state !== 'fight' && this.state !== 'land'; if (fl.visible) { fl.position.copy(this.hook); fl.rotation.set(Math.sin(this.t * 1.9) * .16, 0, Math.cos(this.t * 1.6) * .16); }
    if (lined) { const p = this.line.geometry.attributes.position, a = this.tipW, h = this.hook, D = a.distanceTo(h), tight = this.state === 'fight' ? clamp(this.tension * 3, 0, 1) : this.state === 'land' ? 1 : this.state === 'fly' ? .7 : .15, sag = D * .16 * (1 - tight), wet = this.state !== 'fight' && this.state !== 'land'; for (let i = 0; i < LINE; i++) { const t = i / (LINE - 1), x = mix(a.x, h.x, t), z = mix(a.z, h.z, t); let y = mix(a.y, h.y, t) - sag * 4 * t * (1 - t); if (wet && i % 3 === 0) this.ly = this.surface(x, z); if (wet) y = Math.max(y, this.ly + .004); p.setXYZ(i, x, y, z); } p.needsUpdate = true; }
  }
}
