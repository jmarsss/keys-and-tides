// One kind of fish (src/species.js lists them). The nearest few use the full skeleton (mouth, gills, fins); all the others are drawn together in one go
// and swim in the vertex shader with the same wave, so the change from one to the other does not show.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
const CM = 40.5, L = .33, NEAR = 6, MID = 16, FAR = 60, POOL = 4, MAX = 400, TAU = Math.PI * 2, clamp = THREE.MathUtils.clamp;
const SPINE = ['Spine2', 'Spine3', 'Spine4', 'Spine5', 'Spine6', 'Spine7', 'Tail1'], turnTo = a => Math.atan2(Math.sin(a), Math.cos(a)), rnd = (a, b) => a + Math.random() * (b - a);

export class Fish {
  constructor(gltf, ocean, water, shore, kind) {
    this.kind = kind; this.gltf = gltf;
    this.ocean = ocean; this.water = water; this.shore = shore; this.group = new THREE.Group(); this.list = []; this.schools = []; this.frame = 0; this.o = [0, 0]; this.ready = false; this.trough = 0; this.mark = { value: 0 };                 // mark: 0 = no highlight, .5 = fish pixels get alpha 1.5 and the last colour pass draws a line around them
    this.bedAt = (x, z) => water.bedHeight(x, z, (a, b, c) => shore.sample(a, b, c));
    this.fr = new THREE.Frustum(); this.m4 = new THREE.Matrix4(); this.sp = new THREE.Sphere(new THREE.Vector3(), .35); this.qt = new THREE.Quaternion(); this.eu = new THREE.Euler(0, 0, 0, 'YXZ'); this.sc = new THREE.Vector3();
    const get = n => gltf.scene.getObjectByName(n);
    this.many = ['snapper_medium', 'snapper_far'].map(n => {
      const src = get(n), g = src.geometry.clone(), swim = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aSwim', swim);
      const m = new THREE.InstancedMesh(g, this.wet(src.material.clone(), true), MAX); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.swim = swim; this.group.add(m); src.removeFromParent(); return m;
    });
    const mats = new Map(); gltf.scene.traverse(o => { if (o.isMesh) { if (!mats.has(o.material)) mats.set(o.material, this.wet(o.material, false)); o.frustumCulled = false; } });
    this.near = Array.from({ length: POOL }, () => {
      const root = clone(gltf.scene), mixer = new THREE.AnimationMixer(root), acts = {}; root.visible = false; this.group.add(root); let hook = root.getObjectByName('snapper_hook'); hook.visible = false;
      for (const c of gltf.animations) { const a = acts[c.name] = mixer.clipAction(c); a.play(); a.paused = true; a.setEffectiveWeight(0); a.t0 = Math.min(...c.tracks.map(t => t.times[0])); a.len = c.duration - a.t0; }
      return { root, mixer, acts, hook, spine: SPINE.map(n => root.getObjectByName(n)), fish: null };
    });
    this.setCount(kind.count);
  }
  /** colours fade with depth the way they do for the sea bed; the instanced ones also get their swimming motion here */
  wet(m, swims) {
    const skin = m.name === 'Fish_Skin', eye = skin ? ['2.', '3.'] : swims ? ['.874', '.906'] : ['.749', '.811'];   // the row of the picture the eye sits in. The skin has a picture of its own, without an eye
    m.envMapIntensity = .22; if (swims) m.roughness = .85; const w = this.water.uniforms;
    m.onBeforeCompile = s => {
      for (const k of ['uAbs', 'uAmb', 'uSun', 'uSunC']) s.uniforms[k] = w[k]; s.uniforms.uMark = this.mark; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vDep;' + (swims ? 'attribute vec3 aSwim;' : ''))
        .replace('#include <project_vertex>', `#include <project_vertex>\n vec4 wp = vec4(transformed,1.);\n#ifdef USE_INSTANCING\n wp = instanceMatrix*wp;\n#endif\n vDep = max(0.,-(modelMatrix*wp).y);`);
      if (swims) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          float fq = position.z/${L}+.5, fA = .018-.070*fq+.135*fq*fq, fw = ${(TAU / 1.05).toFixed(4)}, fp = fw*fq-aSwim.x, ft = max(fq-.3,0.);
          float fx = ${L}*(aSwim.y*fA*sin(fp)+aSwim.z*ft*ft), fs = aSwim.y*((.270*fq-.070)*sin(fp)+fA*fw*cos(fp))+2.*aSwim.z*ft; objectNormal.z -= fs*objectNormal.x;`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.x += fx;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDep; uniform vec3 uAbs, uAmb, uSun, uSunC; uniform float uMark;').replace('#include <map_fragment>', `#include <map_fragment>
        // the eye is drawn by its radius instead of from the picture: far away the picture blurs into its neighbours and the eye would turn gray
        if (vMapUv.y > ${eye[0]} && vMapUv.y < ${eye[1]}) { float er = (vMapUv.x-.008)*1.037, ew = max(fwidth(er),.004); diffuseColor.rgb = mix(vec3(.002,.002,.003), mix(vec3(.24,.085,.035), vec3(.03,.012,.008), smoothstep(.62,.95,er)), smoothstep(.54-ew,.54+ew,er)); }`).replace('#include <opaque_fragment>', '// light scattered by the water and thrown back up by the sand reaches a fish from every side\n outgoingLight = (outgoingLight+diffuseColor.rgb*(1.-.7*metalnessFactor)*(uAmb*.62+uSunC*.30*max(uSun.y,0.)))*exp(-uAbs*vDep*1.2);\n#include <opaque_fragment>\n gl_FragColor.a = 1.+uMark;');
      if (!s.vertexShader.includes('vDep = max') || !s.fragmentShader.includes('uAbs*vDep') || swims && !s.vertexShader.includes('+= fx')) throw new Error('three.js changed its standard shader');
    };
    m.customProgramCacheKey = () => 'fish' + swims + skin; return m;
  }
  add(s, level) { const r = Math.sqrt(Math.random()) * 1.8, a = Math.random() * TAU, f = { id: this.next = (this.next || 0) + 1, s, x: 1e6, y: -2, z: 0, yaw: 0, pitch: 0, speed: .4, turn: 0, ph: Math.random() * TAU * 2, size: this.length() / CM, ox: Math.cos(a) * r, oz: Math.sin(a) * r, level: level ?? rnd(.12, .6), bed: -3, clip: null, t: 0, d: 1e9 }; this.list.push(f); return f; }
  /** in cm; big ones are rarer */
  length() { const [a, b] = this.kind.cm; return a + (b - a) * Math.random() ** 1.7; }
  /** weight in pounds */
  pounds(f) { return this.kind.k * (f.size * CM / 100) ** 3 * 2.2046; }
  /** one fish on its own, moved by the fishing instead of by itself */
  solo(size) { const s = this.school(true); s.solo = true; const f = this.add(s, .5); if (size) f.size = size; f.hold = true; return f; }
  remove(f) { this.list = this.list.filter(x => x !== f); if (f.s.solo) this.schools = this.schools.filter(s => s !== f.s); for (const n of this.near) if (n.fish === f) n.fish = null; }
  school(mine) { const s = { x: 1e6, z: 1e6, yaw: Math.random() * TAU, bed: -3, mine }; this.schools.push(s); return s; }
  /** how many wild fish live around the boat; the ones spawned by hand are not touched */
  setCount(n) {
    n = clamp(Math.round(n), 0, MAX); this.schools = this.schools.filter(s => s.mine); this.list = this.list.filter(f => f.s.mine); this.near.forEach(s => { s.fish = null; }); this.ready = false;
    while (n > 0) { const s = this.school(false); for (let i = 0; i < this.kind.school && n > 0; i++, n--) this.add(s); }
  }
  get spawned() { let n = 0; for (const f of this.list) if (f.s.mine && !f.s.solo) n++; return n; }
  /** put a school of n fish at x, z (or the nearest spot that is deep enough). y = how deep, if it matters. Returns how many were added */
  spawn(n, x, z, y) {
    n = Math.min(n, MAX - this.list.length); if (n < 1) return 0; let b = 0, at = null;
    for (let i = 0; i < 120 && !at; i++) { const r = i * .3, a = i * 2.4, u = x + Math.cos(a) * r, v = z + Math.sin(a) * r; b = this.bedAt(u, v); if (b < -this.need()) at = [u, v]; } if (!at) return 0;
    const s = this.school(true), wide = Math.max(1, Math.sqrt(n / 9)); s.x = at[0]; s.z = at[1]; s.bed = b;
    for (let i = 0; i < n; i++) { const f = this.add(s, y === undefined || y > -.3 ? undefined : clamp((y - b) / (-.45 - b) + rnd(-.12, .12), .05, .95)); f.ox *= wide; f.oz *= wide; this.drop(f); } return n;
  }
  clear() { this.schools = this.schools.filter(s => !s.mine || s.solo); this.list = this.list.filter(f => !f.s.mine || f.s.solo); this.near.forEach(s => { if (s.fish?.s.mine && !s.fish.s.solo) s.fish = null; }); }
  drop(f) { const s = f.s, b = s.bed; f.x = s.x + f.ox; f.z = s.z + f.oz; f.bed = b; f.yaw = s.yaw + rnd(-.3, .3); f.y = b + (-b - .5) * f.level; f.d = 1e9; f.scare = 0; }
  need() { return this.kind.deep + this.trough * 1.15; }                            // big waves empty the shallows, so fish stay in deeper water then
  /** play 'Bite' or 'Hooked' once on a fish; it only shows close up */
  play(f, clip) { f.clip = clip; f.t = 0; }
  place(s, boat, first) {                                                // a wild school that is left behind turns up again somewhere else around the boat
    s.x = 1e6; for (let i = 0; i < 30; i++) { const a = Math.random() * TAU, r = first ? rnd(6, 40) : rnd(36, 46), x = boat.pos.x + Math.cos(a) * r, z = boat.pos.z + Math.sin(a) * r, b = this.bedAt(x, z); if (b > -this.need()) continue; s.x = x; s.z = z; s.bed = b; s.yaw = Math.random() * TAU; break; }
    for (const f of this.list) if (f.s === s) { if (s.x < 1e5) this.drop(f); else f.x = 1e6; }                                         // or nowhere, if no water here is deep enough
  }
  update(dt, boat) {
    const B = boat.pos, fast = Math.abs(boat.speed) > 1.5; this.frame++; let deepest = 0; for (let i = 0; i < 6; i++) { const a = this.frame * .7 + i * 1.05; deepest = Math.min(deepest, this.ocean.sample(B.x + Math.cos(a) * i * 7, B.z + Math.sin(a) * i * 7, 0, this.o)[0]); } this.trough = Math.max(this.trough * Math.exp(-dt / 12), -deepest);
    this.schools.forEach((s, k) => {
      if (s.solo) return;
      const d = Math.hypot(s.x - B.x, s.z - B.z); if (!s.mine && (!this.ready || (d > 52 || s.bed > -this.need() * .85) && this.frame % 60 === k % 60)) { this.place(s, boat, !this.ready); return; } if (s.x > 1e5) return;
      s.yaw += Math.sin(this.ocean.time * .23 + k * 2.4) * .22 * dt; if ((this.frame + k) % 6 === 0) { const x = s.x - Math.sin(s.yaw) * 4, z = s.z - Math.cos(s.yaw) * 4; s.bed = this.bedAt(s.x, s.z); s.shy = this.bedAt(x, z) > -this.need(); } if (s.shy) s.yaw += 1.1 * dt;
      s.x -= Math.sin(s.yaw) * .42 * dt; s.z -= Math.cos(s.yaw) * .42 * dt;
    }); this.ready = true;
    for (const f of this.list) {
      if (f.x > 1e5) continue; if (f.hold) { f.ph = (f.ph + TAU * (.7 + 1.5 * f.speed) * dt) % (TAU * 2); f.amp = clamp(.55 + f.speed * .45, .5, 2.2); if (f.clip) f.t += dt; continue; } const s = f.s, w = this.ocean.time * .3 + f.id, dx = s.x + f.ox + Math.sin(w) * .5 - Math.sin(s.yaw) * 1.2 - f.x, dz = s.z + f.oz + Math.cos(w * .83) * .5 - Math.cos(s.yaw) * 1.2 - f.z;
      let want = Math.atan2(-dx, -dz), go = clamp(Math.hypot(dx, dz) * .42, .16, 1.3); const bx = f.x - B.x, bz = f.z - B.z, bd = Math.hypot(bx, bz); f.scare = Math.max(0, (f.scare || 0) - dt * .6); if (fast && bd < 5) f.scare = 1; if (f.scare > .05) { want = Math.atan2(-bx, -bz); go = .6 + 2.6 * f.scare; }
      const err = turnTo(want - f.yaw), rate = clamp(err * 2.2, -1.4 - go, 1.4 + go); f.yaw += rate * dt; f.turn += (clamp(rate * .22, -.55, .55) - f.turn) * (1 - Math.exp(-dt * 6)); f.speed += (go - f.speed) * (1 - Math.exp(-dt * 2.5));
      f.x -= Math.sin(f.yaw) * f.speed * dt; f.z -= Math.cos(f.yaw) * f.speed * dt; if ((this.frame + f.id) % 6 === 0) f.bed = this.bedAt(f.x, f.z);
      const lid = this.ocean.sample(f.x, f.z, 0, this.o)[0] - .35 * f.size - .1, low = f.bed + .22 * f.size, y = Math.max(low, Math.min(lid, low + Math.max(0, -.45 - low) * (f.level + .08 * Math.sin(w * .7)))), py = f.y; f.y += (y - f.y) * (1 - Math.exp(-dt * 1.4)); f.y = Math.max(low, Math.min(lid, f.y));
      f.pitch += (clamp((f.y - py) / Math.max(dt, 1e-3) / Math.max(f.speed, .3), -.5, .5) - f.pitch) * (1 - Math.exp(-dt * 3)); f.ph = (f.ph + TAU * (.7 + 1.5 * f.speed) * dt) % (TAU * 2); f.amp = clamp(.55 + f.speed * .45, .5, 1.6);
      if (f.clip) f.t += dt; else if (f.d < NEAR && Math.random() < dt * .05) this.play(f, 'Bite');
    }
  }
  /** sort the fish into close, medium and far for this camera */
  show(cam) {
    this.fr.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const P = cam.position, n = [0, 0], see = [];
    for (const f of this.list) { f.d = Math.hypot(f.x - P.x, f.y - P.y, f.z - P.z); if (f.d > FAR) continue; this.sp.center.set(f.x, f.y, f.z); this.sp.radius = .35 * f.size; if (this.fr.intersectsSphere(this.sp)) see.push(f); }
    see.sort((a, b) => a.d - b.d); const close = see.filter(f => f.d < NEAR).slice(0, POOL);
    for (const s of this.near) if (!close.includes(s.fish)) s.fish = null; for (const f of close) if (!this.near.some(s => s.fish === f)) this.near.find(s => !s.fish).fish = f;
    for (const s of this.near) { const f = s.fish; s.root.visible = !!f; if (!f) continue; const A = s.acts; let w = 0;
      for (const k in A) A[k].setEffectiveWeight(0); if (f.clip) { const a = A[f.clip]; if (f.t >= a.len) f.clip = null; else { w = clamp(Math.min(f.t, a.len - f.t) / .2, 0, 1); a.time = a.t0 + f.t; a.setEffectiveWeight(w); } }
      A.Swim.time = A.Swim.t0 + f.ph / (TAU * 2) * A.Swim.len; A.Swim.setEffectiveWeight(1 - w); s.hook.visible = f.clip === 'Hooked'; s.mixer.update(0); for (const b of s.spine) b.rotateZ(-f.turn * .22);
      s.root.position.set(f.x, f.y, f.z); s.root.quaternion.setFromEuler(this.eu.set(f.pitch, f.yaw, f.turn * .25)); s.root.scale.setScalar(f.size); }
    for (const f of see) { if (close.includes(f)) continue; const l = f.d < MID ? 0 : 1, m = this.many[l], i = n[l]++; m.setMatrixAt(i, this.m4.compose(this.sp.center.set(f.x, f.y, f.z), this.qt.setFromEuler(this.eu.set(f.pitch, f.yaw, f.turn * .25)), this.sc.setScalar(f.size))); m.swim.setXYZ(i, f.ph, f.amp || 1, -f.turn); }
    this.many.forEach((m, l) => { m.count = n[l]; m.visible = n[l] > 0; for (const a of [m.instanceMatrix, m.swim]) { a.clearUpdateRanges(); a.addUpdateRange(0, n[l] * a.itemSize); a.needsUpdate = true; } }); this.seen = [close.length, ...n];
  }
}
