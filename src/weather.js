// Rain and wind. One number, k, goes from 0 (fair) to 1 (rain and strong wind) over a few seconds, and everything follows it:
// clouds close over, the light goes grey and soft, distance disappears in the rain, drops fall and hit the water, and the wind pushes the boat, the spray and the plants.
import * as THREE from 'three';
import { SEA_STATES } from './ocean.js';
import { LAND } from './shore.js';
const DROPS = 15000, HITS = 5000, DIR = -.6, clamp = THREE.MathUtils.clamp;     // DIR: where the wind blows to, the same direction the waves run
const quads = (n, seed) => { const g = new THREE.InstancedBufferGeometry(), r = new Float32Array(n * 4).map(() => Math.random()); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aR', new THREE.InstancedBufferAttribute(r, 4)); g.instanceCount = n; return g; };
export class Weather {
  constructor(scene, sky, water, ocean, boat, shore) {
    Object.assign(this, { sky, ocean, boat }); this.on = false; this.k = 0; this.baked = 0; this.t = 0; this.wind = new THREE.Vector3(); this.uRain = shore.uniforms.uRain; this.last = new THREE.Vector3(); this.move = new THREE.Vector3(); const w = water.uniforms;
    const U = this.U = { uAmb: w.uAmb, uSunC: w.uSunC, uRain: this.uRain, uTime: w.uTime, uFall: { value: new THREE.Vector3() }, uV: { value: new THREE.Vector3() } }, mat = (uniforms, vertexShader, fragmentShader) => new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    // drops: a box of them travels with the camera, but each drop keeps its own place in the world. A camera sees a falling drop as a streak, drawn along its path as seen from the moving camera
    this.drops = new THREE.Mesh(quads(DROPS), mat(U, `attribute vec4 aR; uniform vec3 uFall, uV; uniform float uRain; varying vec2 vU; varying float vA;
      void main(){ const vec3 B = vec3(24.,14.,24.); vec3 p = cameraPosition+(fract(aR.xyz+(uFall*(.86+.28*aR.w)-cameraPosition)/B)-.5)*B; vec4 a = viewMatrix*vec4(p,1.), b = viewMatrix*vec4(p-uV*.021,1.);
        float d = max(-a.z,.05), size = .0010+.0011*aR.w, px = 1./(projectionMatrix[1][1]*700.)*d, wide = max(size,px*.75); vec2 t = b.xy/max(-b.z,.05)-a.xy/d; t = length(t) > 1e-5 ? normalize(t) : vec2(0.,1.); vec4 c = mix(a,b,position.y); c.xy += vec2(t.y,-t.x)*position.x*wide;
        vU = position.xy; vA = min(1.,size/wide*1.5)*smoothstep(.35,1.4,d)*(1.-smoothstep(8.,12.,d))*step(aR.w*.98,uRain); gl_Position = projectionMatrix*c; if (vA < .01) gl_Position = vec4(2.,2.,2.,1.); }`,
      `uniform vec3 uAmb, uSunC; varying vec2 vU; varying float vA; void main(){ float a = max(1.-vU.x*vU.x,0.)*smoothstep(0.,.25,vU.y)*smoothstep(1.,.5,vU.y)*vA*.46; gl_FragColor = vec4(uAmb*1.75+uSunC*.12,a); }`));
    // hits: where a drop strikes, a little crown of water jumps up and falls back
    const S = { ...U, ...shore.uniforms, tDisp: w.tDisp, tWake: w.tWake, uL: w.uL, uWakeC: w.uWakeC, uBoat: w.uBoat, uFwd: w.uFwd, uBS: w.uBS };
    this.hits = new THREE.Mesh(quads(HITS), mat(S, `attribute vec4 aR; uniform float uTime, uL[3]; uniform sampler2D tDisp[2], tWake; uniform vec2 uWakeC, uFwd; uniform vec3 uBoat; uniform float uRain, uBS; varying vec2 vU; varying float vA, vT, vS; ${LAND.replace(/uniform float uRain;/, '')}
      vec2 rnd(vec2 p){ vec3 q = fract(p.xyx*vec3(.1031,.1030,.0973)); q += dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
      void main(){ float c = uTime*4.2+aR.w*37., n = floor(c), t = c-n; const float B = 20.; vec2 p = cameraPosition.xz+(fract(aR.xy+rnd(vec2(n,aR.z*91.))-cameraPosition.xz/B)-.5)*B;
        vec3 d = textureLod(tDisp[0],p/uL[0]+.5/256.,0.).xyz+textureLod(tDisp[1],p/uL[1]+.5/256.,0.).xyz; vec4 lg = land(p); d *= landDamp(lg,p); if (lg.g > .001 && uSurf > 0.) d.y += surf(p,lg,uTime).x;
        vec3 w = vec3(p.x,0.,p.y)+d; vec2 q = abs(w.xz-uWakeC); if (max(q.x,q.y) < 32.) w += textureLod(tWake,w.xz/80.,0.).xyz; if (lg.r > w.y) w.y = lg.r;
        vec2 b = (w.xz-uBoat.xz)/uBS, o = vec2(-b.x*uFwd.y+b.y*uFwd.x,dot(b,uFwd)); float dist = length(cameraPosition-w), k = .55+.9*aR.z, h = .034*k*k*sin(3.1416*min(t*1.15,1.)), r = .013*k*(.6+.9*t);
        vec4 v = viewMatrix*vec4(w+vec3(0.,position.y*h-.002,0.),1.); v.x += (position.x+(aR.x-.5)*1.1*position.y)*r; vU = position.xy; vS = aR.z; vT = t; vA = step(aR.w,uRain)*(1.-t*t)*(1.-smoothstep(5.,10.,dist))*smoothstep(.4,1.2,dist); if (abs(o.x) < 1.25 && o.y > -3.3 && o.y < 3.2) vA = 0.; gl_Position = projectionMatrix*v; if (vA < .01) gl_Position = vec4(2.,2.,2.,1.); }`,
      `uniform vec3 uAmb, uSunC; varying vec2 vU; varying float vA, vT, vS; void main(){ float x = vU.x, y = vU.y, q = x+.35*(vS-.5)*y, low = exp(-q*q*3.2-y*y*9.), jet = exp(-pow((q-.18*(vS-.5))/(.30-.14*y),2.))*smoothstep(1.,.55,y)*step(.25,vT), bead = exp(-(pow((q+.5-vS)*3.6,2.)+pow((y-.72)*4.6,2.)))*.8, a = clamp(max(low,max(jet,bead)),0.,1.)*vA*.62*(1.-smoothstep(.85,1.,abs(x))); if (a < .01) discard; gl_FragColor = vec4(uAmb*1.9+uSunC*.2,a); }`));
    for (const m of [this.drops, this.hits]) { m.frustumCulled = false; m.visible = false; m.renderOrder = 11; scene.add(m); }
    this.skin = []; const done = new Set(); boat.group.traverse(o => { const m = o.material; if (o.isMesh && m?.isMeshStandardMaterial && !done.has(m)) { done.add(m); this.skin.push([m, m.roughness, m.color.clone()]); } });
  }
  /** straight = no easing, for when the game starts */
  set(on, straight) { this.on = on; if (straight) this.k = +on; }
  /** returns true when the sky has changed enough to be drawn again */
  update(dt, cam) {
    this.k = clamp(this.k + (this.on ? dt : -dt) / 6, 0, 1); const k = this.k * this.k * (3 - 2 * this.k); this.t += dt; this.uRain.value = k;
    // wind comes in gusts that swell and drop off, and swings a little from side to side
    const t = this.t, gust = .72 + .20 * Math.sin(t * .47) + .13 * Math.sin(t * 1.13 + 1) + .08 * Math.sin(t * 2.9 + 2), base = SEA_STATES[this.ocean.state].wind * .45, v = Math.max(base, base + (12.5 * gust - base) * k), a = DIR + (.16 * Math.sin(t * .21) + .06 * Math.sin(t * .9)) * k;
    this.ocean.wind = [Math.cos(a) * v, Math.sin(a) * v]; this.wind.set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(12.5 * gust * k); this.boat.wind = this.wind;
    if (Math.abs(k - (this.wetness ?? 0)) > .02 || k !== this.wetness && (k === 0 || k === 1)) { this.wetness = k; for (const [m, r, c] of this.skin) { m.roughness = r * (1 - .55 * k); m.color.copy(c).multiplyScalar(1 - .10 * k); } }      // wet surfaces are darker and shinier
    const V = this.U.uV.value.set(this.wind.x * .8, -8.6, this.wind.z * .8), F = this.U.uFall.value; F.addScaledVector(V, dt); if (dt > 0) { const m = cam.position.clone().sub(this.last).divideScalar(dt); if (m.length() > 60) m.set(0, 0, 0); this.move.lerp(m, .3); this.last.copy(cam.position); } V.sub(this.move);
    if (F.length() > 4000) F.set(0, 0, 0);
    if (Math.abs(k - this.baked) > .08 || k !== this.baked && (k === 0 || k === 1)) { this.baked = k; this.sky.storm = k; return true; } return false;
  }
  show(on) { this.drops.visible = this.hits.visible = on && this.uRain.value > .01; }
}
