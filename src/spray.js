// Water in the air. Three kinds that follow each other as in real spray: a torn sheet leaves the hull (2), breaks into drops (0), and the finest of it hangs as mist (1)
// that swells, thins out and drifts with the wind. Everything that lands leaves foam.
import * as THREE from 'three';
import { SUN } from './sky.js';
const MAX = 9000, S = 14, SHEETS = 900, MISTS = 420;                     // x y z | vx vy vz | age life size kind | tile turn surface strength
export class Spray {
  constructor(ocean, wake, sky, water) {
    this.ocean = ocean; this.wake = wake; this.n = 0; this.d = new Float32Array(MAX * S); this.count = [0, 0, 0]; this.order = new Uint16Array(MAX); this.key = new Float32Array(MAX); this.frame = 0;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...Array(8)].flatMap((_, i) => [Math.cos((i + .5) * Math.PI / 4) * 1.0, Math.sin((i + .5) * Math.PI / 4) * 1.0, 0])), 3)); g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]);     // eight corners fit a round puff closer than a square: fewer empty pixels to work through
    [this.a, this.b, this.c] = ['aP', 'aV', 'aS'].map(n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }); g.instanceCount = 0;
    const tex = new THREE.TextureLoader().load('assets/spray.png'); tex.anisotropy = 2;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uSun: { value: SUN }, uSunC: { value: sky.sunC }, uAmb: { value: sky.amb }, tSpray: { value: tex }, uHull: this.hull = { value: new THREE.Matrix4() } },
      vertexShader: `attribute vec4 aP, aV, aS; varying vec2 vU, vT; varying vec3 vL; varying vec3 vB; varying float vA, vF, vK, vG, vY, vR; uniform vec3 uSun; uniform mat4 uHull;
        void main(){ vK = aV.w; vG = aS.w; vec4 c = viewMatrix*vec4(aP.xyz,1.); vec2 v = (viewMatrix*vec4(aV.xyz,0.)).xy; float s = length(v), r = aP.w; vec2 d = s > .01 ? v/s : vec2(0.,1.);
          if (vK > .5 && vK < 1.5) d = vec2(sin(aS.y),cos(aS.y)); float st = vK < .5 ? 1.+min(s*.22,2.2) : vK < 1.5 ? 1. : 1.12+min(s*.07,.75);        // fast water is drawn out along its path
          vec2 e = vec2(d.y,-d.x), o = d*position.y*r*st+e*position.x*r; c.xy += o; vec3 L = normalize((viewMatrix*vec4(uSun,0.)).xyz); float m = fract(aS.y*7.7) < .5 ? -1. : 1.;      // half of them mirrored
          vL = vec3(dot(L.xy,e)*m,dot(L.xy,d),L.z); vU = position.xy; vT = (vec2(mod(aS.x,4.),3.-floor(aS.x/4.))+vec2(position.x*m,position.y)*.5+.5)*.25;
          vB = (uHull*vec4(aP.xyz+transpose(mat3(viewMatrix))*vec3(o,0.),1.)).xyz; vR = r; vec3 up = (viewMatrix*vec4(0.,1.,0.,0.)).xyz; vY = vK < .5 ? 1. : (aP.y+dot(vec3(o,0.),up)-aS.z)/(r*.45)+.12;                                   // height above the water: puffs melt into it, no hard cut
          vF = pow(max(dot(normalize(aP.xyz-cameraPosition),uSun),0.),5.); vA = (vK < .5 ? .85*smoothstep(.3,1.6,-c.z) : smoothstep(1.2+r*1.2,3.2+r*3.6,-c.z)*(vK < 1.5 ? 1.-smoothstep(.10,.26,r/max(-c.z,.1))*.8 : 1.)); gl_Position = projectionMatrix*c; if (vA < .004) gl_Position = vec4(2.,2.,2.,1.); }`,
      fragmentShader: `uniform vec3 uSunC, uAmb; uniform sampler2D tSpray; varying vec2 vU, vT; varying vec3 vL, vB; varying float vA, vF, vK, vG, vY, vR;
        void main(){ vec3 c; float a;
          if (vK < .5) { float r = dot(vU,vU); if (r > 1.) discard; a = 1.-r; a *= .55+.45*a; c = uAmb*1.5+uSunC*(.13+.45*vF); a *= vA; }
          else { vec4 t = texture2D(tSpray,vT); float old = fract(vG), str = floor(vG)/20.;
            a = vK < 1.5 ? smoothstep(old*.30,.55+old*.45,t.a)*min(1.,old*14.+.25)*pow(1.-old,1.4) : smoothstep(old*.42,.36+old*.5,t.a)*(1.-old*old);      // it tears open as it thins
            float wide = 1.18*(1.-pow(clamp(((2.8-vB.z)/6.-.35)/.65,0.,1.),2.6))*mix(.60,1.,smoothstep(0.,.7,vB.y));                 // the same soft landing against the hull
            a *= smoothstep(-.04,min(.30,vR*.8),max(max(abs(vB.x)-wide,vB.z-2.75),vB.y-1.)); a = min(a*str*(vK < 1.5 ? .40 : 1.),.96)*vA*smoothstep(0.,1.,vY); if (a < .004) discard; vec3 w = vL*vL; float av = (t.r+t.g)*.5;
            float lit = w.x*(vL.x > 0. ? t.r : t.g)+w.y*(vL.y > 0. ? t.b : 1.05-.75*t.b)+w.z*(vL.z > 0. ? .82+.18*av : .35+.75*(1.-t.a));       // light through the cloud from the sun's side; against the sun the thin parts glow
            vec3 sky = mix(uAmb,vec3(dot(uAmb,vec3(.3,.6,.1))),.45)*(.34+.52*t.b); lit = lit*lit*1.12; c = sky+uSunC*(.30*lit+.50*vF*(1.-t.a*.6)); }
          gl_FragColor = vec4(c*a,a); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 10;
  }
  /** kind 0 drop, 1 mist, 2 torn sheet. scale = size, strength = how thick it is */
  add(x, y, z, vx, vy, vz, kind, scale = 1, strength = 1) {
    if (this.n >= MAX || kind === 1 && this.count[1] >= MISTS || kind === 2 && this.count[2] >= SHEETS) return; this.count[kind]++; const o = this.n++ * S, d = this.d, r = Math.random; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 6] = 0;
    d[o + 7] = kind === 1 ? .45 + r() * .95 * Math.min(1.7, scale) : kind ? .38 + r() * .42 : 3; d[o + 8] = kind === 1 ? (.15 + r() * .17) * scale : kind ? (.11 + r() ** 2 * .17) * scale : .006 + r() ** 4 * .022; d[o + 9] = kind;
    d[o + 10] = Math.floor(r() * 8) + (kind === 2 ? 8 : 0); d[o + 11] = r() * 6.283; d[o + 12] = y - .1; d[o + 13] = strength;
  }
  update(dt) {
    const d = this.d, w = this.w ||= [0, 0], bt = this.boat, g = bt.group.position, L = this.L ||= new THREE.Vector3(), iq = (this.iq ||= new THREE.Quaternion()).copy(bt.q).conjugate(), wind = this.ocean.wind || [0, 0], f = this.frame = this.frame + 1 & 3;
    for (let i = 0; i < this.n; i++) {
      const o = i * S, kind = d[o + 9], m = kind === 1, k = 1 - Math.exp(-(m ? 2.1 : kind ? .9 : .35) * dt); d[o + 4] -= (m ? 1.7 : 9.81) * dt; d[o + 3] += (wind[0] - d[o + 3]) * k; d[o + 4] -= d[o + 4] * k; d[o + 5] += (wind[1] - d[o + 5]) * k;     // the air slows it down: mist quickly, drops hardly
      d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt; d[o + 6] += dt; let dead = d[o + 6] > d[o + 7];
      L.set(d[o] - g.x, d[o + 1] - g.y, d[o + 2] - g.z);
      if (L.x * L.x + L.z * L.z < 12) { L.applyQuaternion(iq).divideScalar(bt.wakeInfo.s); if (L.z < 2.75 && L.z > -3.1 && L.y > .25 && L.y < 1.5 && Math.abs(L.x) < 1.15 * (1 - Math.max(0, ((2.8 - L.z) / 6 - .35) / .65) ** 2.6) + (m ? .25 : 0)) { if (m) d[o + 6] += dt * 5; else dead = true; } }   // the hull is in the way
      if (!dead && ((i & 3) === f || kind && d[o + 6] === dt)) d[o + 12] = this.ocean.sample(d[o], d[o + 2], 0, w, 1, true)[0];
      if (!dead && d[o + 4] < 0 && d[o + 6] > .08 && d[o + 1] < d[o + 12]) {
        if (m) { d[o + 1] = d[o + 12]; d[o + 4] = 0; if (Math.random() < dt * 3) this.wake.splat(d[o], d[o + 2], .3, .03, .03, 0); }      // mist settles on the water and thins out there
        else { dead = true; if (kind) this.wake.splat(d[o], d[o + 2], .16 + d[o + 8] * .4, .10, .05, 0); else this.wake.splat(d[o], d[o + 2], .06 + d[o + 8] * 4, .12, .05, 0); }
      }
      if (dead) { this.count[kind]--; this.n--; if (i < this.n) d.copyWithin(o, this.n * S, this.n * S + S); i--; }
    }
    this.pack();
  }
  /** hand over to the graphics chip: drops in any order, then the clouds from far to near so they cover each other correctly */
  pack() {
    const d = this.d, A = this.a.array, B = this.b.array, C = this.c.array, c = this.cam?.position || { x: 0, y: 0, z: 0 }, big = this.big ||= []; big.length = 0; let q = 0;
    const put = (o, r, g) => { A[q] = d[o]; A[q + 1] = d[o + 1]; A[q + 2] = d[o + 2]; A[q + 3] = r; B[q] = d[o + 3]; B[q + 1] = d[o + 4]; B[q + 2] = d[o + 5]; B[q + 3] = d[o + 9]; C[q] = d[o + 10]; C[q + 1] = d[o + 11]; C[q + 2] = d[o + 12]; C[q + 3] = g; q += 4; };
    for (let i = 0; i < this.n; i++) { const o = i * S; if (d[o + 9]) { this.key[i] = (d[o] - c.x) ** 2 + (d[o + 1] - c.y) ** 2 + (d[o + 2] - c.z) ** 2; big.push(i); } else put(o, d[o + 8], 0); }
    big.sort((a, b) => this.key[b] - this.key[a]);
    for (const i of big) { const o = i * S, age = Math.min(.998, d[o + 6] / d[o + 7]), t = d[o + 6]; put(o, d[o + 8] * (d[o + 9] === 1 ? 1 + 2.3 * (1 - Math.exp(-t * 2.0)) : 1 + 2.4 * t), Math.min(60, Math.max(1, Math.round(d[o + 13] * 20))) + age); }
    const g = this.boat.group; this.hull.value.compose(g.position, g.quaternion, (this.hs ||= new THREE.Vector3()).setScalar(this.boat.wakeInfo.s)).invert(); this.mesh.geometry.instanceCount = this.n; for (const a of [this.a, this.b, this.c]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; }
  }
}
