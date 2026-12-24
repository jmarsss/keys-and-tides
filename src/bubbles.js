// Air under water from the outboard. Every bubble is moved by the water it sits in: the propeller's jet pushes it back, slows down and
// spreads the way a real jet does, and the bubble floats up at the speed its size allows until it reaches the surface.
import * as THREE from 'three';
const MAX = 7000, S = 14, R = .165;                                     // x y z | vx vy vz | age life | radius rise kind seed | surface height, turbulence
export class Bubbles {
  constructor(ocean, water) {
    this.ocean = ocean; this.n = 0; this.frame = 0; this.d = new Float32Array(MAX * S); this.p = new THREE.Vector3(); this.last = null; this.ax = new THREE.Vector3(); this.e = new THREE.Vector3(); this.u = new THREE.Vector3(); this.o = [0, 0]; this.spin = 0;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', this.a); g.setAttribute('aQ', this.b); g.instanceCount = 0;
    const w = water.uniforms;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uSun: w.uSun, uSunC: w.uSunC, uAmb: w.uAmb, uAbs: w.uAbs, uSca: w.uSca, tPat: w.tPat },
      vertexShader: `attribute vec4 aP, aQ; varying vec2 vU; varying vec3 vW, vUp, vL; varying float vA, vK, vS, vD; uniform vec3 uSun;
        void main(){ vec4 c = viewMatrix*vec4(aP.xyz,1.); float r = aP.w, a = aQ.x; vK = aQ.y; vS = aQ.z; vD = aQ.w; vU = position.xy;
          if (vK > .5) { float t = vS*6.283, s = sin(t), k = cos(t); c.xy += mat2(k,s,-s,k)*(position.xy*r); vU = mat2(k,s,-s,k)*vU; a *= smoothstep(.5,2.2,-c.z); }
          else { float px = r*projectionMatrix[1][1]*900./max(-c.z,.1), big = max(px,1.1); a *= px*px/(big*big); r *= big/max(px,1e-4); c.xy += position.xy*r*vec2(1.12,.90); a *= smoothstep(.12,.35,-c.z); }    // tiny ones never get smaller than a pixel, they get fainter: no flicker
          vA = a; vW = aP.xyz; vUp = (viewMatrix*vec4(0.,1.,0.,0.)).xyz; vL = (viewMatrix*vec4(uSun,0.)).xyz; gl_Position = projectionMatrix*c; if (a < .004) gl_Position = vec4(2.,2.,2.,1.); }`,
      fragmentShader: `uniform vec3 uSun, uSunC, uAmb, uAbs, uSca; uniform sampler2D tPat; varying vec2 vU; varying vec3 vW, vUp, vL; varying float vA, vK, vS, vD;
        void main(){ float r = dot(vU,vU); if (r > 1.) discard; vec3 I = vW-cameraPosition; float dist = length(I); I /= dist; vec3 n = vec3(vU,sqrt(1.-r)), irr = uAmb*.95+uSunC*.40*max(uSun.y,0.), e = uAbs+uSca, lit = irr*exp(-uAbs*vD*1.2), c; float a;
          if (vK > .5) {                                                    // a puff of countless tiny bubbles: milky, torn at the edge, brightest on top
            vec2 q = vU*.11+vec2(fract(vS*7.31),fract(vS*3.17)); float t = texture2D(tPat,q).r, f = texture2D(tPat,q*3.3+.37).r; a = smoothstep(1.,-.25,r+(t-.5)*.9+(f-.5)*.5)*smoothstep(1.,.6,r)*(.45+.95*f)*vA;
            c = lit*vec3(.62,.70,.70)*(.78+.34*dot(n,vUp)+.20*(f-.5)); }
          else {                                                            // one bubble: a silver mirror at the rim, clear in the middle, the sky's window on top
            float rim = smoothstep(.25,.95,r), up = dot(n,vUp); a = vA*(.42+.58*rim)*smoothstep(1.,.86,r); c = lit*mix(vec3(.42,.56,.58),vec3(.95,1.02,1.02),clamp(.5+.6*up,0.,1.))+uSunC*.9*exp(-uAbs*vD)*pow(max(dot(n,normalize(vL+vec3(0.,0.,1.))),0.),40.); }
          vec3 v = uSca/e*irr*.62*(.85+.55*I.y+.5*pow(max(dot(I,uSun),0.),6.))*exp(min(cameraPosition.y,0.)*.05); c = mix(v,c,exp(-e*dist)); a = clamp(a,0.,1.); gl_FragColor = vec4(c*a,a); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 9; this.mesh.visible = false;
  }
  add(p, v, life, radius, rise, kind, turb, surf) {
    if (this.n >= MAX) return; const d = this.d, o = this.n++ * S; d[o] = p.x; d[o + 1] = p.y; d[o + 2] = p.z; d[o + 3] = v.x; d[o + 4] = v.y; d[o + 5] = v.z; d[o + 6] = 0; d[o + 7] = life; d[o + 8] = radius; d[o + 9] = rise; d[o + 10] = kind; d[o + 11] = Math.random(); d[o + 12] = surf; d[o + 13] = turb;
  }
  /** new air at the propeller, spread along the path it took during this frame */
  emit(dt, boat) {
    const prop = boat.prop, p = this.p, dp = boat.propDepth ?? 1, th = boat.throttle; prop.updateWorldMatrix(true, false); p.setFromMatrixPosition(prop.matrixWorld); const from = this.last || (this.last = p.clone()), jump = from.distanceTo(p) > 4; if (jump) from.copy(p);
    const back = th < 0 ? -1 : 1, ax = this.ax.set(0, 0, 1).transformDirection(boat.motor.matrixWorld), T = Math.abs(boat.thrust || 0), Va = Math.max(0, boat.speed), dv = Math.sqrt(Va * Va + 2 * T / (1000 * .0855 * (boat.wakeInfo.s || 1) ** 2)) - Va, spin = th * 42 * dt;
    if (dp > .02) {
      const load = Math.min(1, T / 5200), suck = 1 + 1.4 * (1 - THREE.MathUtils.smoothstep(dp, .08, .45)), gas = .12 + .88 * Math.abs(th), e = this.e, v = this.u, surf = p.y + dp, n = q => Math.floor(q * dt + Math.random()), g = () => Math.random() + Math.random() - 1;
      const side = (this.sd ||= new THREE.Vector3()).set(ax.z, 0, -ax.x).normalize(), up = (this.upv ||= new THREE.Vector3()).crossVectors(ax, side), at = (t, a, r, z) => e.lerpVectors(from, p, t).addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).addScaledVector(ax, z * back);
      const jet = (a, r, k, j) => v.copy(ax).multiplyScalar(back * dv * k).addScaledVector(side, -Math.sin(a) * dv * .22 * back + g() * j).addScaledVector(up, Math.cos(a) * dv * .22 * back + g() * j);
      // 1. low pressure at the three blade tips pulls air out of the water: three fine spirals
      for (let i = n(1700 * load * suck * Math.min(1, dv / 3)); i > 0; i--) { const t = Math.random(), a = prop.rotation.z - spin * (1 - t) + Math.floor(Math.random() * 3) * 2.0944, b = .0008 + Math.random() ** 3 * .0042; at(t, a, R * (.90 + .14 * Math.random()), .05 + dv * (1 - t) * dt); jet(a, R, .75 + .35 * Math.random(), .10 + dv * .03); this.add(e, v, .7 + 2.6 * Math.random() ** 1.6, b, .05 + Math.min(.19, b * 70), 0, .10 + dv * .035, surf); }
      // 2. the engine breathes out through the middle of the propeller: bigger, wobbling bubbles, also when idling
      for (let i = n(130 * gas + 420 * load); i > 0; i--) { const t = Math.random(), a = Math.random() * 6.283, b = .003 + Math.random() ** 2.5 * .013; at(t, a, .055 * Math.sqrt(Math.random()), .12 + dv * (1 - t) * dt); jet(a, R, .55 + .3 * Math.random(), .16); this.add(e, v, 2 + 3 * Math.random(), b, .22 + b * 5, 0, .14 + dv * .03, surf); }
      // 3. everything too small to see on its own: the milky jet
      const many = n((14 * gas + 250 * load * Math.min(1.3, suck)) * (.65 + .75 * Math.min(1, Va / 14))); for (let i = many; i > 0; i--) { const t = (i - Math.random()) / many, a = Math.random() * 6.283; at(t, a, R * .45 * Math.random(), .15 + dv * (1 - t) * dt + Math.random() * .1); jet(a, R, .7 + .25 * Math.random(), .10); this.add(e, v, 1.6 + 4 * Math.random() ** 1.5, .055 + .05 * Math.random(), .05 + .06 * Math.random(), .55 + .45 * (.25 * gas + .75 * load), .10 + dv * .022, surf); }
    }
    from.copy(p);
  }
  update(dt, boat, on = true) {
    if (!on) { this.n = 0; this.last = null; return; }                   // the camera cannot go under water now, so nobody can see them
    this.emit(dt, boat); const d = this.d, A = this.a.array, B = this.b.array, f = this.frame = this.frame + 1 & 3, kick = Math.sqrt(dt * 6);
    for (let i = 0; i < this.n; i++) {
      const o = i * S, puff = d[o + 10] > .5; if ((i & 3) === f && (puff || d[o + 1] > d[o + 12] - .8)) d[o + 12] = this.ocean.sample(d[o], d[o + 2], 0, this.o, 1)[0];
      let vx = d[o + 3], vy = d[o + 4], vz = d[o + 5]; const s = Math.sqrt(vx * vx + vy * vy + vz * vz), slow = 1 / (1 + s * dt / (6.2 * 2 * R)) * Math.exp(-dt * .25), j = d[o + 13] * kick * Math.min(1, .25 + s * .5);     // a round jet loses speed with the distance it has travelled
      vx = vx * slow + (Math.random() - .5) * j; vy = vy * slow + (Math.random() - .5) * j; vz = vz * slow + (Math.random() - .5) * j; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o] += vx * dt; d[o + 1] += (vy + d[o + 9]) * dt; d[o + 2] += vz * dt; const age = d[o + 6] += dt, k = age / d[o + 7], top = d[o + 12];
      const r = puff ? d[o + 8] + (.16 + .22 * d[o + 11]) * (1 - Math.exp(-age * 1.5)) + age * .035 : d[o + 8]; let gone = k >= 1;
      if (puff) { const lid = top - r * .45; if (d[o + 1] > lid) { d[o + 1] = lid; if (vy > 0) d[o + 4] = 0; } } else if (d[o + 1] > top - .01) gone = true;                                                         // puffs spread out under the surface, single bubbles pop
      if (gone) { this.n--; if (i < this.n) d.copyWithin(o, this.n * S, this.n * S + S); i--; continue; }
      const q = i * 4; A[q] = d[o]; A[q + 1] = d[o + 1]; A[q + 2] = d[o + 2]; A[q + 3] = r; B[q] = puff ? (d[o + 10] - .5) * 1.55 * Math.min(1, .35 + age * 25) * (1 - k) ** 1.3 / (1 + age * .5) : Math.min(1, (1 - k) * 4); B[q + 1] = puff ? 1 : 0; B[q + 2] = d[o + 11]; B[q + 3] = Math.max(0, top - d[o + 1]);
    }
  }
  /** only needs sending to the graphics chip while the camera is under water */
  show(on) { this.mesh.visible = on; if (!on) return; this.mesh.geometry.instanceCount = this.n; for (const a of [this.a, this.b]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; } }
}
