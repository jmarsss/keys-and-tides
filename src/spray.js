// Water droplets, mist and torn sheets of water. Simple ballistic particles that leave foam where they land.
import * as THREE from 'three';
import { SUN } from './sky.js';
const MAX = 9000;
export class Spray {
  constructor(ocean, wake, sky, water) {
    this.ocean = ocean; this.wake = wake; this.n = 0; this.d = new Float32Array(MAX * 10);   // x y z vx vy vz age life size mist
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aP', this.a); g.setAttribute('aV', this.b); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uSun: { value: SUN }, uSunC: { value: sky.sunC }, uAmb: { value: sky.amb }, tPat: water.uniforms.tPat },
      vertexShader: `attribute vec4 aP, aV; varying vec2 vU; varying float vA, vS, vF, vK; varying vec2 vD; varying vec3 vL; uniform vec3 uSun;
        void main(){ vK = aV.w > 1.5 ? aV.w-2. : -1.; vec4 c = viewMatrix*vec4(aP.xyz,1.); vec2 v = (viewMatrix*vec4(aV.xyz,0.)).xy; float s = length(v); vec2 d = s>.01 ? v/s : vec2(0,1);
          float st = aV.w<0. ? 1. : vK >= 0. ? 1.35 : 1.+min(s*.22,2.2); vec2 q = position.xy*aP.w; c.xy += d*q.y*st + vec2(d.y,-d.x)*q.x; vD = d; vL = normalize((viewMatrix*vec4(uSun,0.)).xyz); vU = position.xy; vA = vK >= 0. ? 1. : abs(aV.w); vS = aP.x*3.1+aP.z*1.7; 
          vF = pow(max(dot(normalize(aP.xyz-cameraPosition),uSun),0.),6.); vA *= smoothstep(.3,1.6,-c.z); if (aV.w<0.) vA = -vA; gl_Position = projectionMatrix*c; }`,
      fragmentShader: `uniform vec3 uSunC, uAmb; uniform sampler2D tPat; varying vec2 vU, vD; varying vec3 vL; varying float vA, vS, vF, vK; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5); }
        void main(){ float r = dot(vU,vU); if (r>1.) discard; float a = 1.-r; a = vA<0. ? a*a*.13 : a*(.55+.45*a);
          if (vK >= 0.) { vec2 k = vU*.045+vec2(fract(vS*.37),fract(vS*.71)); float t = texture2D(tPat,k).r, t2 = texture2D(tPat,k*2.7+.3).r, m = r*.95+(t-.5)*1.5+(t2-.5)*.7+vK*.75;   // ragged: the edge is torn by noise and it breaks up with age
            a = smoothstep(.62,.30,m)*smoothstep(1.,.75,r)*.80; if (a<.01) discard; }
          a *= abs(vA); vec3 c = uAmb*1.5+uSunC*(.13+.45*vF);
          if (vK >= 0.) {                                                   // a lump of white water: rounded, lit from the sun side, blue-green where it is thin
            vec2 uv = vU*.045+vec2(fract(vS*.37),fract(vS*.71)); float e = .012, h0 = texture2D(tPat,uv).r; vec2 gr = vec2(texture2D(tPat,uv+vec2(e,0)).r-h0, texture2D(tPat,uv+vec2(0,e)).r-h0);
            vec2 sc = vU.y*vD+vU.x*vec2(vD.y,-vD.x); vec3 n = normalize(vec3(sc*.9-gr*2.2, sqrt(max(.05,1.-r)))); float l = dot(n,vL);
            c = mix(uAmb,vec3(dot(uAmb,vec3(.3,.6,.1))),.6)*(.95+.30*n.y)*mix(vec3(.62,.95,1.),vec3(1),a) + uSunC*(.36*max((l+.7)/1.7,0.)+.05*max(-l,0.)*vec3(.5,.95,1.)+.30*vF*(1.-a)); } gl_FragColor = vec4(c*a,a); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 10;
  }
  add(x, y, z, vx, vy, vz, kind) { const mist = kind === 1;
    if (this.n >= MAX) return; const o = this.n++ * 10, d = this.d; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 6] = 0;
    d[o + 7] = mist ? .5 + Math.random() * .8 : kind ? .32 + Math.random() * .4 : 3; d[o + 8] = mist ? .06 + Math.random() * .14 : kind ? .035 + Math.random() ** 2 * .085 : .005 + Math.random() ** 4 * .020; d[o + 9] = kind;
  }
  update(dt) {
    const d = this.d, A = this.a.array, B = this.b.array, w = [0, 0], bt = this.boat, g = bt.group.position, L = this.L ||= new THREE.Vector3(), iq = (this.iq ||= new THREE.Quaternion()).copy(bt.q).conjugate();
    for (let i = 0; i < this.n; i++) {
      const o = i * 10, kind = d[o + 9], m = kind === 1, drag = Math.exp(-(m ? 2.6 : kind ? 1.1 : .35) * dt); d[o + 4] -= (m ? 3.2 : 9.81) * dt; d[o + 3] *= drag; d[o + 4] *= drag; d[o + 5] *= drag;
      d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt; d[o + 6] += dt; let dead = d[o + 6] > d[o + 7];
      L.set(d[o] - g.x, d[o + 1] - g.y, d[o + 2] - g.z);
      if (L.x * L.x + L.z * L.z < 12) { L.applyQuaternion(iq); if (L.z < 2.75 && L.z > -3.1 && L.y > .25 && L.y < 1.5 && Math.abs(L.x) < 1.15 * (1 - Math.max(0, ((2.8 - L.z) / 6 - .35) / .65) ** 2.6)) { this.n--; if (i < this.n) d.copyWithin(o, this.n * 10, this.n * 10 + 10); i--; continue; } }   // the hull is in the way
      if (!dead && d[o + 4] < 0 && d[o + 6] > .08 && d[o + 1] < this.ocean.sample(d[o], d[o + 2], 0, w, 1)[0]) { dead = true; if (m) this.wake.splat(d[o], d[o + 2], .20, .03, .03, 0); else if (kind) this.wake.splat(d[o], d[o + 2], .16, .09, .04, 0); else this.wake.splat(d[o], d[o + 2], .06 + d[o + 8] * 4, .12, .05, 0); }
      if (dead) { this.n--; if (i < this.n) d.copyWithin(o, this.n * 10, this.n * 10 + 10); i--; continue; }
      const q = i * 4, age = d[o + 6] / d[o + 7]; A[q] = d[o]; A[q + 1] = d[o + 1]; A[q + 2] = d[o + 2]; A[q + 3] = d[o + 8] * (m ? 1 + age * 2.2 : kind ? 1 + age * 1.6 : 1);
      B[q] = d[o + 3]; B[q + 1] = d[o + 4]; B[q + 2] = d[o + 5]; B[q + 3] = m ? -(1 - age) * Math.min(1, age * 8) : kind ? 2 + age : .85;
    }
    this.mesh.geometry.instanceCount = this.n;
    for (const a of [this.a, this.b]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; }
  }
}
