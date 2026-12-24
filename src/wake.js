// The boat's own waves. The hull presses on the water with the real force the physics computes;
// the surface then evolves with the exact deep-water dispersion relation (w^2 = g k) in Fourier space,
// which is what makes a true V-shaped Kelvin wake appear by itself.
// Textures are toroidal ("treadmill") and follow the boat, so there is no edge to the world.
import * as THREE from 'three';
import { FFT, pass, simMaterial, target } from './gpu.js';

export const WAKE_L = 80, FAR_L = 400;                                    // metres covered by the detailed waves round the boat, and by the coarser ones that carry the trail far behind it
const common = L => `
  uniform vec2 uC; uniform vec2 uB, uF; uniform float uDt, uTime, uGone; const float L = ${L.toFixed(1)};
  vec2 off(vec2 uv, vec2 c){ return (fract(uv - c/L + .5) - .5)*L; }                  // metres from c, wrapped
  float edge(vec2 d){ vec2 a = abs(d)/L; return 1.-smoothstep(.37,.47,max(a.x,a.y)); }
  uniform float uS; vec2 toBoat(vec2 d){ return vec2(-d.x*uF.y + d.y*uF.x, dot(d,uF))/uS; }                 // x = starboard, y = forward
  float hash(vec3 p){ p = fract(p*.1031); p += dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
  float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); vec2 e = vec2(0,1); return mix(mix(mix(hash(i),hash(i+e.yxx),f.x),mix(hash(i+e.xyx),hash(i+e.yyx),f.x),f.y),mix(mix(hash(i+e.xxy),hash(i+e.yxy),f.x),mix(hash(i+e.xyy),hash(i+e.yyy),f.x),f.y),f.z); }`;
const FOOT = `
  float foot(vec2 p, float aft, float fore){
    float w = .92*(1.-pow(clamp((p.y-.2)/3.0,0.,1.),2.)), e = max(.35,(fore-aft)*.22);
    return smoothstep(1.,.45,abs(p.x)/max(w,.05))*smoothstep(aft-.1,aft+e,p.y)*(1.-smoothstep(fore-e,fore+.1,p.y)); }`;

export class Wake {
  /** far: the big coarse version, for the trail behind the boat */
  constructor(renderer, far = false) {
    const N = 512, FN = 1024, WAKE = this.L = far ? FAR_L : WAKE_L, COMMON = common(WAKE); this.wide = far; this.wait = 0;
    this.r = renderer; this.a = target(N); this.b = target(N);
    const fine = far ? { linear: true } : { mips: true, aniso: 4 };                       // the far version is only ever read through `both`, which has its own smaller copies
    this.out = target(N, { count: 2, type: THREE.HalfFloatType, ...fine });
    this.foam = [0, 1].map(() => target(FN, { type: THREE.HalfFloatType, ...fine })); this.fi = 0;
    this.wipe();
    this.fft = new FFT(N);
    const sh = this.sh = { uC: { value: new THREE.Vector2() }, uB: { value: new THREE.Vector2() }, uF: { value: new THREE.Vector2(0, -1) }, uS: { value: 1 }, uDt: { value: 0 }, uTime: { value: 0 }, uGone: { value: 6 } };
    this.src = simMaterial(`${COMMON}${FOOT} uniform sampler2D tS; uniform float uP, uAft, uFore, uWash; out vec4 o;
      void main(){
        vec2 uv = gl_FragCoord.xy/${N}., s = texelFetch(tS, ivec2(gl_FragCoord.xy), 0).xy, d = off(uv,uC), p = toBoat(off(uv,uB));
        s.y -= uP*foot(p,uAft,uFore)*uDt;                                              // hull pressure
        float w = exp(-pow(p.x/.55,2.))*smoothstep(-5.5,-4.,p.y)*(1.-smoothstep(-3.4,-2.9,p.y));   // churn behind the prop
        s.y += uWash*w*(hash(vec3(floor(gl_FragCoord.xy/2.),floor(uTime*60.)))-.5)*sqrt(uDt);
        o = vec4(s*mix(exp(-uGone*uDt),1.,edge(d)), 0., 0.);
      }`, { ...sh, tS: { value: null }, uP: { value: 0 }, uAft: { value: -2.7 }, uFore: { value: 2 }, uWash: { value: 0 } });
    this.evo = simMaterial(`uniform sampler2D tS; uniform float uDt; out vec4 o;
      void main(){
        ivec2 p = ivec2(gl_FragCoord.xy); vec2 k = waveVec(p,${N},${WAKE.toFixed(1)}); float kl = length(k); if (kl < 1e-5) { o = vec4(0); return; }
        vec2 z = texelFetch(tS,p,0).xy, c = texelFetch(tS,(${N}-p)%${N},0).xy*vec2(1,-1), h = .5*(z+c), q = .5*(z-c), f = vec2(q.y,-q.x);
        float w = sqrt(G*kl), C = cos(w*uDt), S = sin(w*uDt), D = exp(-(.05+.0022*kl*kl)*uDt)/float(${N * N});
        vec2 h2 = (h*C + f*(kl/w)*S)*D, f2 = (f*C - h*(G/w)*S)*D, u = k/kl*.8;
        o = vec4(h2 + vec2(-f2.y,f2.x), cmul(vec2(-u.y,u.x), h2));
      }`, { tS: { value: null }, uDt: sh.uDt });
    this.asm = simMaterial(`${COMMON} uniform sampler2D tS; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
      vec4 S(ivec2 p){ return texelFetch(tS,(p+${N})%${N},0); }
      void main(){
        ivec2 p = ivec2(gl_FragCoord.xy); vec4 s = S(p), r = S(p+ivec2(1,0)), l = S(p-ivec2(1,0)), t = S(p+ivec2(0,1)), b = S(p-ivec2(0,1));
        float m = edge(off(gl_FragCoord.xy/${N}.,uC)), i = ${(N / WAKE / 2).toFixed(4)};
        o0 = vec4(s.z, s.x, s.w, s.y)*m; o1 = vec4((r.x-l.x)*i, (t.x-b.x)*i, (r.z-l.z)*i, (t.w-b.w)*i)*m;
      }`, { ...sh, tS: { value: null } });
    // foam: r = fresh white water (gone in about a second), g = thin lace that lingers, b = bubbles under the surface
    this.fm = simMaterial(`${COMMON} uniform sampler2D tF, tD, tJ; uniform vec4 uH; uniform vec2 uWake; out vec4 o;
      void main(){
        vec2 uv = gl_FragCoord.xy/${FN}.; vec2 e = vec2(1./${N}.,0.);
        vec2 vel = vec2(texture(tD,uv+e.xy).a-texture(tD,uv-e.xy).a, texture(tD,uv+e.yx).a-texture(tD,uv-e.yx).a)*${(N / WAKE / 2).toFixed(3)};
        vec2 q = uv - clamp(vel,-3.,3.)*uDt/L; float t = 1.3/${FN}.;
        vec4 f = texture(tF,q), bl = .25*(texture(tF,q+vec2(t,0))+texture(tF,q-vec2(t,0))+texture(tF,q+vec2(0,t))+texture(tF,q-vec2(0,t)));
        f = mix(f, bl, vec4(.10,.05,.16,0)*min(1.,uDt*60.));
        vec2 p = toBoat(off(uv,uB)); float n = hash(vec3(floor(gl_FragCoord.xy),floor(uTime*60.)));
        // (white water along the hull is added separately, exactly where the hull cuts the surface)
        // stern: the propeller drives bubbles down that surface later; the hollow behind the transom falls shut a moment after the boat has passed
        float st = -2.75 - p.y, prop = exp(-pow((p.x-uH.w*max(st,0.))/(.36+.10*max(st,0.)),2.))*smoothstep(.2,.7,st)*(1.-smoothstep(1.6,3.,st));
        // the two walls of the hollow topple into two foam lanes that spread apart; between them the water is only full of bubbles
        float fall = uWake.x, q2 = st-fall*.55, lane = .72+.16*max(q2,0.), tr = exp(-pow((abs(p.x)-lane)/(.20+.05*max(q2,0.)),2.))*smoothstep(-.3,.5,q2)*(1.-smoothstep(3.,8.,q2));
        vec2 wp = uv*L; float lump = smoothstep(.36,.68, vn(vec3(wp*3.1,uTime*2.2))*.62+vn(vec3(wp*8.3,uTime*4.))*.38);   // white water breaks in lumps, not as a sheet
        float add = (prop*uH.z*(.16+.55*uWake.y) + tr*uH.y*.55)*lump*(.7+.6*n);
        ${far ? 'float wd = 1.05+.10*max(st,0.); add = max(uH.y,uH.z)*exp(-pow(p.x/wd,4.))*smoothstep(0.,1.5,st)*(1.-smoothstep(9.,14.,st))*(.10+1.25*lump);' : ''}      // the coarse trail has no spray landing in it, so it lays its foam down in one broad band
        vec4 j = texture(tJ,uv); float J = (1.+j.z)*(1.+j.w); add += clamp((.62-J)*3.,0.,1.)*3.;     // our own waves breaking
        float up = f.b*(1.-exp(-uDt/.55));                                              // bubbles reaching the surface turn white
        f.r = min(f.r*exp(-uDt/.85) + add*uDt*9. + up*.30*(.3+1.4*lump), 1.3);
        f.g = min(f.g*exp(-uDt/${far ? '16.' : '11.'}) + (add*1.2 + f.r*.35)*uDt + up*.16, 1.);
        f.b = min(f.b*exp(-uDt/3.) - up*.3 + (add*.8 + prop*uH.z*2.6)*uDt*2.5, 1.2);
        o = f*edge(off(uv,uC));
      }`, { ...sh, tF: { value: null }, tD: { value: null }, tJ: { value: null }, uH: { value: new THREE.Vector4() }, uWake: { value: new THREE.Vector2() } });
    // droplets that land leave a dab of foam
    this.max = 4096; this.count = 0; const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.max * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(this.max * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `in vec3 position, aC; out vec3 c; void main(){ c = aC; gl_Position = vec4(fract(position.xy/${WAKE.toFixed(1)})*2.-1.,0.,1.); gl_PointSize = clamp(position.z*25.6,2.,24.); }`,
      fragmentShader: `precision highp float; in vec3 c; out vec4 o; void main(){ vec2 d = gl_PointCoord*2.-1.; float a = max(0.,1.-dot(d,d)); o = vec4(c*a*a,0.); }` }));
    this.points.frustumCulled = false; this.ps = new THREE.Scene(); this.ps.add(this.points); this.pc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.uniforms = { tWake: { value: this.out.textures[0] }, tWakeS: { value: this.out.textures[1] }, tFoam: { value: this.foam[0].texture }, uWakeC: sh.uC };
    if (far) {                                                           // slope, foam and height in one picture, because the water shader has room for only one more
      this.both = target(FN, { type: THREE.HalfFloatType, mips: true, aniso: 4 }); this.pk = simMaterial(`uniform sampler2D tS, tD, tF; out vec4 o; void main(){ vec2 u = gl_FragCoord.xy/${FN}., f = texture(tF,u).rg; o = vec4(texture(tS,u).xy, f.r*1.45+f.g, texture(tD,u).y); }`, { tS: { value: this.out.textures[1] }, tD: { value: this.out.textures[0] }, tF: { value: null } });
      this.uniforms = { tFarS: { value: this.both.texture }, uFarC: sh.uC };
    }
  }
  /** flat water, no foam: at the start, and when the boat is put somewhere else, or its old trail would turn up around the new place */
  wipe() { this.half = null; for (const t of [this.a, this.b, this.out, ...this.foam]) { this.r.setRenderTarget(t); this.r.setClearColor(0, 0); this.r.clear(); } this.r.setRenderTarget(null); this.count = 0; this.back = 0; this.dx = this.dz = this.bx = this.bz = undefined; }
  /** add foam at a spot: radius in metres, then fresh white water, lingering lace, bubbles underneath */
  splat(x, z, radius, fresh, lace, bubbles) { if (this.count >= this.max) return; const a = this.points.geometry.attributes; a.position.setXYZ(this.count, x, z, radius); a.aC.setXYZ(this.count++, fresh, lace, bubbles); }
  update(dt, time, b) {                                                // b = boat.wakeInfo
    if (Math.hypot(b.x - (this.lx ?? b.x), b.z - (this.lz ?? b.z)) > 20 + dt * 250) this.wipe(); this.lx = b.x; this.lz = b.z;      // farther than it can drive in one step: it was moved
    if (this.wide) { this.wait += dt; if (this.odd = !this.odd) { this.finish(b); return; } dt = Math.min(this.wait, .1); this.wait = 0; }      // big waves move slowly: every other picture is enough. Half the work is done in each picture, so they all take equally long
    // at speed the square slides back, so more of it lies behind the boat, where the trail is. What leaves it is wiped out fast enough that it cannot come back in on the other side
    const r = this.r, s = this.sh, c = s.uC.value, ox = c.x, oz = c.y, v = Math.hypot(b.x - (this.bx ?? b.x), b.z - (this.bz ?? b.z)) / Math.max(dt, .001); this.bx = b.x; this.bz = b.z; const slow = 1 - Math.exp(-dt * 1.2); this.back = (this.back || 0) + (Math.min(v / 14, 1) * this.L * .22 - (this.back || 0)) * slow; this.dx = (this.dx ?? b.fx) + (b.fx - (this.dx ?? b.fx)) * slow; this.dz = (this.dz ?? b.fz) + (b.fz - (this.dz ?? b.fz)) * slow;
    c.set(b.x - this.dx * this.back, b.z - this.dz * this.back); const go = Math.hypot(c.x - ox, c.y - oz) / Math.max(dt, .001); s.uGone.value = Math.min(6 + go * 200 / this.L, 400); s.uB.value.set(b.x, b.z); s.uF.value.set(b.fx, b.fz); s.uS.value = b.s || 1; s.uDt.value = dt; s.uTime.value = time % 100;
    let u = this.src.uniforms; u.tS.value = this.a.texture; u.uP.value = b.pressure; u.uAft.value = b.aft; u.uFore.value = b.fore; u.uWash.value = this.wide ? 0 : b.churn; pass(r, this.src, this.b);
    let x = this.fft.run(r, this.b, this.a, -1), y = x === this.a ? this.b : this.a;
    this.evo.uniforms.tS.value = x.texture; pass(r, this.evo, y);
    this.half = [x, y]; if (!this.wide) this.finish(b);
  }
  /** second half: back from waves to heights, then the foam */
  finish(b) {
    if (!this.half) return; const r = this.r, [x, y] = this.half; this.half = null; let u; const res = this.fft.run(r, y, x, 1); this.b = res === y ? x : y; this.a = res;
    this.asm.uniforms.tS.value = this.a.texture; pass(r, this.asm, this.out);
    u = this.fm.uniforms; u.tF.value = this.foam[this.fi].texture; u.tD.value = this.out.textures[0]; u.tJ.value = this.out.textures[1];
    u.uH.value.set(b.entry, b.hullFoam, b.propFoam, b.steer); u.uWake.value.set(b.fall, b.jet || 0); this.fi ^= 1; const f = this.foam[this.fi]; pass(r, this.fm, f);
    if (this.count) {
      const g = this.points.geometry; g.setDrawRange(0, this.count); g.attributes.position.needsUpdate = g.attributes.aC.needsUpdate = true;
      const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(f); r.render(this.ps, this.pc); r.autoClear = ac; this.count = 0;
    }
    if (this.wide) { this.pk.uniforms.tF.value = f.texture; pass(r, this.pk, this.both); } else this.uniforms.tFoam.value = f.texture;
  }
}
