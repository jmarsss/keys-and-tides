// Florida Keys shoreline: one long key with a beach, palms and a dock, plus mangrove islands and little sand cays.
// A single height map describes the land. The water shader (depth, colour, shallows), the beach mesh, the plants and the boat's keel all read it.
import * as THREE from 'three';
import { SUN } from './sky.js'; import { sparse } from './lighter.js';
const MURK = `if (uUnder > .5) { vec3 I = normalize(vW-cameraPosition), e = uAbs+uSca, irr = uAmb*.95+uSunC*.40*max(uSun.y,0.), v = uSca/e*irr*.62*(.85+.55*I.y+.5*pow(max(dot(I,uSun),0.),6.))*exp(min(cameraPosition.y,0.)*.05); return mix(v, c*exp(uAbs*1.2*min(vW.y,0.)), exp(-e*length(vW-cameraPosition))); }`;   // same as VEIL in water.js
const N = 1024, SIZE = 1024, CX = 64, CZ = -110, ss = THREE.MathUtils.smoothstep, clamp = THREE.MathUtils.clamp, mix = THREE.MathUtils.lerp;
export const KEY = [[150, 240, 46], [118, 110, 50], [114, -10, 48], [126, -130, 50], [178, -235, 45], [262, -315, 36]];          // x, z, half width
// x, z, radius, kind (0 mangrove island standing in the water, 1 sand cay, 2 beach on one side and mangrove on the other), stretch, turn
export const ISLETS = [[-150, -190, 21, 1, 1.7, .5], [-235, -50, 25, 0, 1.5, 1.9], [-95, -335, 24, 2, 1.5, .2], [15, -420, 30, 0, 1.9, -.3], [-215, 175, 26, 2, 1.6, .9], [-330, -260, 32, 0, 1.6, .7], [-62, -238, 9, 0, 1.3, 0], [-20, 232, 15, 1, 2.1, -.5], [-300, 70, 13, 0, 1.4, 2.3]].map(a => [...a, Math.cos(a[5]), Math.sin(a[5])]);
const h2 = (x, z) => { let q = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return q - Math.floor(q); };
const ns = (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return mix(mix(h2(i, j), h2(i + 1, j), a), mix(h2(i, j + 1), h2(i + 1, j + 1), a), b) * 2 - 1; };
/** metres to the waterline (negative on land) and how much of that shore is mangrove (0 beach, 1 mangrove) */
function shape(x, z, o) {
  let d = 1e9, e = 1e9, m2 = 1;
  for (let i = 0; i < KEY.length - 1; i++) { const [ax, az, ar] = KEY[i], [bx, bz, br] = KEY[i + 1], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1); d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t) - mix(ar, br, t)); }
  for (const [ax, az, r, kind, st, , c, s] of ISLETS) { const dx = x - ax, dz = z - az, u = (dx * c + dz * s) / st, v = dz * c - dx * s, q = Math.hypot(u, v) - r; if (q < e) { e = q; m2 = kind === 0 ? 1 : kind === 1 ? 0 : ss(v + 5 * ns(x / 19, z / 19), -r * .15, r * .25); } }
  const w = 9 * ns(x / 47, z / 47) + 3.5 * ns(x / 15 + 9, z / 15), beach = ss(z, -165, -140) * (1 - ss(z, 55, 85)) * (1 - ss(x, 118, 128));
  o.sd = Math.min(d, e) + w * mix(1, .55, beach); o.mg = d < e ? 1 - beach : m2; return o;
}
// Water depth over the whole area, in metres, laid out like the real Keys: thin flats and sandbars round the islands, tidal channels winding between them,
// a shallow bay on the west side, and on the ocean side (east) Hawk Channel, then a broken reef line, then the drop-off into blue water.
const DN = 512, DSIZE = 3072, DX = 60, DZ = -60, bump = (v, a, b) => 1 - ss(Math.abs(v - a), 0, b);
function depthAt(x, z) {
  shape(x, z, o); const sd = Math.max(o.sd, 0), sea = ss(x - 150 + z * .12, 0, 260), rim = 1 - ss(Math.max(Math.abs(x - DX), Math.abs(z - DZ)), DSIZE * .36, DSIZE * .48);
  const a = ns(x / 210 + 5, z / 210), b = ns((x * .8 + z * .6) / 88, (z * .8 - x * .6) / 88 + 7), c = ns((x * .5 - z * .87) / 34 + 3, (z * .5 + x * .87) / 34), wx = x + 45 * b, wz = z + 45 * a;
  let d = 1.3 + 3.2 * ss(sd, 18, 130) + (1.1 * a + .5 * b + .15 * c) * ss(sd, 20, 90) * rim;                                   // flats, sloping to open bay
  d += 4.6 * (1 - ss(Math.abs(ns(wx / 250 + 11, wz / 250 + 2)), .03, .20)) * ss(sd, 22, 62) * rim;                              // channels scoured by the tide
  d = mix(d, 1.75 + .35 * c, ss(ns((wx * .9 + wz * .44 + 22 * c) / 118 + 21, (wz * .9 - wx * .44 + 16 * c) / 74 + 4), .30, .62) * ss(sd, 30, 60) * (1 - ss(sd, 170, 300)) * .92);      // sandbars
  d += 3.5 * ss(sd, 280, 900) * (1 - sea);
  let e = d + 5.5 * ss(sd, 60, 240); e = mix(e, 3.4 + 1.6 * b + 1.1 * c, bump(sd, 430, 95) * ss(b + .5 * a + .3 * c, -.45, .15) * rim); e += 34 * ss(sd, 480, 800);   // channel, reef, drop-off
  return Math.max(.8, mix(d, e, sea));
}
// Waves on the beach, from shallow-water theory. A wave travels at sqrt(g * depth), so its crests slow down, bunch up and turn to follow the shore.
// Slowing down makes it taller (Green's law). It breaks when its height reaches about .8 of the depth, rolls in as white water, then runs up the sand and drains back.
export const PER = 4.8;                                                          // seconds between waves
export const SURF_H = [0, .045, .15, .27, .55, 1.45];                              // height offshore, for each water condition
export const LAND = `
  uniform float uRain; uniform float uSurf; uniform vec3 uSea;                               // uSea: how much deeper than the map the open water is, its bumps, and how deep the wave troughs reach
  uniform sampler2D tLand; uniform highp sampler2D tShade; uniform vec3 uLand; uniform mat4 uShadeM;
  vec4 land(vec2 p){ vec2 u = clamp((p-uLand.xy)/uLand.z+.5,.0005,.9995); return textureLod(tLand, vec2(u.x,u.y*2./3.), 0.); }   // height, weight, mangrove, plants
  float deepMap(vec2 p){ vec2 u = clamp((p-vec2(${DX}.,${DZ}.))/${DSIZE}.+.5,.001,.999); return textureLod(tLand, vec2(u.x*.5,(2.+u.y)/3.), 0.).r; }      // the wide depth map, kept in the last third of the same picture
  // waves die out in the shallows, and big seas break down to what the depth can carry, so a trough never reaches the bottom
  float landDamp(vec4 g, vec2 p){ float a = mix(1., clamp(-g.r*.6+.03,0.,1.), g.g); if (uSea.z < .2) return a;
    float D = mix(max(.7,uSea.x*deepMap(p)-uSea.y), max(-g.r,0.), g.g), b = .42*D/uSea.z+.0001; a = max(a,.0001); a *= a; b *= b; return sqrt(a*b/sqrt(a*a+b*b)); }
  // How tall wave number i is: no two alike, and every minute or so a set of bigger ones comes in
  #define WAVE(i) (.62+.26*sin((i)*2.4)+.16*sin((i)*.39))*(.80+.35*sin(p.y*.045+(i)*1.9+p.x*.03))
  float phase(vec2 p, float s, float t){ return (t+9.96*atanh(sqrt(1.-exp(-s/27.)+1e-5)))/${PER.toFixed(1)} + .10*sin(p.y*.071+p.x*.043)+.05*sin(p.y*.19-p.x*.11); }
  float topOf(vec2 p, float k, float i){ return min(uSurf*k*WAVE(i)*1.35,.42)*(.90+.10*sin(p.y*1.1+p.x*.5+i*4.1)+.07*sin(p.y*2.7-p.x*1.3+i*2.2)); }                         // how high up the beach that wave runs
  // Big waves break by throwing their top forward. x: how far the lip has fallen (0 starts, 1 lands), y: height of the wave
  vec2 plunge(vec2 p, vec4 g, float id){ float s = max(-g.a,0.), h = max(-g.r,0.)+.02, a = uSurf*(1.-smoothstep(25.,55.,s))*(1.-g.b)*WAVE(id), hs = a*pow(3./h,.25), big = smoothstep(.28,.55,a); return vec2((hs/h-.76)/.17*step(.05,big), min(hs,mix(.62,.82,big)*h)); }
  // Foam a wave leaves behind, r waves after it passed. It belongs to that wave until it has thinned out, so nothing jumps when the next one comes in
  float lace(vec2 p, float s, float h, float e, float i, float r){
    float a = uSurf*e*WAVE(i), hs = a*pow(3./h,.25), big = smoothstep(.28,.55,a), al = .5+.5*sin(p.y*.31+p.x*.17+i*2.7+1.3*sin(p.y*.093+i));
    return max(smoothstep(mix(.50,.90,big),mix(.80,1.04,big),hs/h),.75*smoothstep(9.,2.,s)*clamp(hs/h/.8,0.,1.))*(.40+.16*al)*exp(-r*${PER.toFixed(1)}/(3.2+1.4*al))*smoothstep(0.,.04,a); }
  // x height, y white water, z how far the crest leans over, w crest shape
  vec4 surf(vec2 p, vec4 g, float t){
    float s = max(-g.a,0.); if (s > 55. || g.b > .98) return vec4(0.); float env = (1.-smoothstep(25.,55.,s))*(1.-g.b), h = max(-g.r,0.)+.02;
    float ph = phase(p,s,t), id = floor(ph), f = ph-id-.5, r = f < 0. ? f+1. : f, i2 = f < 0. ? id-1. : id;
    float a = uSurf*env*WAVE(id), gr = pow(3./h,.25), hs = a*gr, st = clamp(hs/h/.8,0.,1.), big = smoothstep(.28,.55,a), br = smoothstep(mix(.50,.90,big),mix(.80,1.04,big),hs/h), H = min(hs,mix(.62,.82,big)*h), done = smoothstep(mix(.78,.94,big),mix(.95,1.04,big),hs/h);      // done: 1 once the top has come down. The crest stands up again and white water tumbles down its front
    float pr = f < 0. ? exp(-pow(-f/mix(.16,.035,st),2.)) : exp(-pow(max(f,0.)/mix(.20,.13,st),1.5))*(1.-smoothstep(.36,.5,f)), y = H*pr-.22*min(uSurf*env*gr,.62*h);
    // At the water's edge the broken wave turns into a sheet that slides up the sand, slows, thins out and drains back. It follows the slope and ends in a rounded lip.
    float q = pow(r,.75), z = max(g.r,0.), top = topOf(p,1.-g.b,i2), L = top*4.*q*(1.-q), up = 1.-smoothstep(.40,.62,q), D = (.36*top+.012)*mix(.30,1.,1.-smoothstep(.40,.95,q));
    float sheet = z < L ? z+D*sqrt(clamp((L-z)/max(top,.01),0.,1.))-.010*smoothstep(0.,.03,z) : L-.010*smoothstep(0.,.03,z)-.02*smoothstep(0.,.06,z-L), k = 1.-smoothstep(0.,3.2,s);
    float al = .5+.5*sin(p.y*.31+p.x*.17+id*2.7+1.3*sin(p.y*.093+id)), fo = max(br*(.62+.38*al)*smoothstep(mix(-.075,-.13,done),mix(-.01,-.055,done)-.03*al,f)*exp(-max(f,0.)*${PER.toFixed(1)}/(.55+.45*al))*smoothstep(.0,.04,a), max(lace(p,s,h,env,i2,r),lace(p,s,h,env,i2-1.,r+1.)));
    float wob = .75+.35*sin(p.y*2.1+p.x*.9+i2*3.)+.25*sin(p.y*5.3-p.x*2.2+i2), lip = max((L-z)/((.035+.34*top)*max(wob,.3)),0.), fs = step(z,L)*smoothstep(.01,.06,top)*max(mix(.85,1.55,up)*exp(-lip*lip), mix(.42,.80,up)*exp(-r*${PER.toFixed(1)}/2.8));   // thick froth along the lip, uneven in width, breaking up into lace behind it and as it drains
    return vec4(mix(y,sheet,k), mix(fo,max(fo*.6,fs),k), br*mix(.55,1.,big)*(1.-.95*done), pr*(1.-k)); }
  // how far up the beach the water has just been: x the shining film it leaves, y the most it ever reaches, z 1 while running up, 0 while draining, w the top of the latest wave
  float lipAt;                                                          // set by wash(): where the front edge is right now
  vec4 wash(vec2 p, float mg, float t){
    float ph = phase(p,0.,t), id = floor(ph), f = ph-id-.5, i2 = f < 0. ? id-1. : id, q = pow(f < 0. ? f+1. : f,.75), a = topOf(p,1.-mg,i2), b = topOf(p,1.-mg,i2-1.); lipAt = a*4.*q*(1.-q);
    return vec4((q < .5 ? max(a*4.*q*(1.-q), b*.35*(1.-2.*q)) : mix(a,a*.35,smoothstep(.5,1.,q)))-.005, min(uSurf*1.55,.42)*(1.-mg), 1.-smoothstep(.42,.58,q), a); }
  // how wet the sand is at height y: looks back over the last waves for the newest one that got this far, and dries from then on
  float damp(vec2 p, float mg, float y, float t){
    float ph = phase(p,0.,t)-.5, i0 = floor(ph), r = ph-i0, q = pow(r,.75), wet = 1.-smoothstep(-.02,.03,y);
    for (int n=0;n<17;n++) { float top = topOf(p,1.-mg,i0-float(n)); if (n == 0 && q < .5) top *= 4.*q*(1.-q); wet = max(wet, (1.-smoothstep(top-.004,top+.022,y))*(1.-smoothstep(6.,78.,(float(n)+r)*${PER.toFixed(1)}))); if (wet > .9) break; }
    return wet; }
  uniform vec4 uMan; uniform vec3 uManS;                                 // someone on foot: where the feet are (w: 1 when there), and the direction to the sun
  float manShade(vec3 p){ if (uMan.w < .5) return 1.; vec2 h = uMan.xz-p.xz; if (dot(h,h) > 160.) return 1.; float l = max(length(uManS.xz),.02); vec2 s = uManS.xz/l; float t = dot(h,s), y = p.y+t/l*uManS.y-uMan.y, e = .05+.05*max(t,0.); if (t < -.12) return 1.;
    float d = abs(h.x*s.y-h.y*s.x), w = y < .8 ? .15 : y < 1.45 ? .20 : .10; return 1.-(1.-smoothstep(w-e*.6,w+e,d))*(1.-smoothstep(1.70,1.80,y))*smoothstep(-.12,.02,y)*.92; }
  float landShade(vec3 p){ float man = manShade(p); vec4 q = uShadeM*vec4(p,1.); if (q.x<0.||q.x>1.||q.y<0.||q.y>1.) return man; vec2 t = q.xy*vec2(2048.,4096.)-.5, f = fract(t); t = (floor(t)+.5)/vec2(2048.,4096.); const vec2 e = vec2(1./2048.,1./4096.);
    #define SH(a,b) step(q.z,textureLod(tShade,t+e*vec2(a,b),0.).r)
    return man*mix(mix(SH(0,0),SH(1,0),f.x),mix(SH(0,1),SH(1,1),f.x),f.y); }`;
// Sand. The layered picture is made by tools/make_sand.py: 0 grains, 1 trampled dry beach, 2 ripples, 3 seaweed and shells. Slopes come back as metres per metre.
export const SAND = `
  uniform highp sampler2DArray tSand; const vec3 S_DRY = vec3(.430,.365,.275), S_WET = vec3(.158,.122,.082);
  vec2 slopeOf(vec4 t, float full){ return (t.rg*2.-1.)*full; }`;
const o = { sd: 0, mg: 0 };
export const plunge = { /** the same sums as plunge() in the shader */ js(S, x, z, id) {
  const s = Math.max(-S.sample(x, z, 3), 0), h = Math.max(-S.height(x, z), 0) + .02, a = S.uniforms.uSurf.value * (1 - ss(s, 25, 55)) * (1 - S.sample(x, z, 2)) * (.62 + .26 * Math.sin(id * 2.4) + .16 * Math.sin(id * .39)) * (.80 + .35 * Math.sin(z * .045 + id * 1.9 + x * .03)), hs = a * (3 / h) ** .25, big = ss(a, .28, .55);
  return big < .05 ? [0, 0] : [(hs / h - .76) / .17, Math.min(hs, mix(.62, .82, big) * h)];
} };

/** add ?bare to the address to see the islands with nothing but sand and rocks */
const BARE = new URLSearchParams(location.search).has('bare'), SHOP_TURN = Math.PI / 2;
/** Sizes of the dock in metres, the same as in tools/make_dock.py: walkway up to t0, then the wider end up to len. Things standing on it: from x, to x, from y, to y (out from the beach, and across) */
export const DOCK = { len: 18, t0: 14, half: .95, wide: 3.7, y: 1.15, things: [[16.05, 17.5, -3.7, -3.05], [15.62, 15.94, -3.45, -3.1], [14.36, 14.8, 1.3, 3.3], [14.4, 15.3, -2.8, -1.38], [14.28, 14.42, -3.42, -3.28], [17.57, 17.67, 1.35, 1.45], [17.57, 17.67, 2.75, 2.85]] };
export class Shore {
  /** the map of the islands and the sea floor: height, how near the shore is, mangroves, plants. Slow, so it stops now and then to let the loading bar move */
  static async chart(progress) {
    const D = new Float32Array(N * (N + DN) * 4), px = SIZE / N;
    for (let j = 0, k = 0, t = performance.now(); j < N; j++) { if (performance.now() - t > 70) { await progress(j / N); t = performance.now(); } for (let i = 0; i < N; i++, k += 4) {
      const x = CX - SIZE / 2 + (i + .5) * px, z = CZ - SIZE / 2 + (j + .5) * px; shape(x, z, o); const { sd, mg } = o;
      if (sd > 80) { D[k] = -3; D[k + 3] = -80; continue; }
      let h = sd > 0 ? -3 * (1 - Math.exp(-sd / mix(27, 16, mix(mg, .5, ss(sd, 16, 34))))) : mix(1.3, .26, mg) * (1 - Math.exp(sd / 9)) + .5 * Math.exp(-(((sd + 14) / 4.5) ** 2)) * (1 - mg); if (sd < 0) h += (.35 * ns(x / 11, z / 11) + .12 * ns(x / 3.7, z / 3.7)) * ss(-sd, 6, 18) * mix(1, .5, mg); else h += .16 * ns(x / 8, z / 8) * ss(sd, 3, 12);
      D[k] = h; D[k + 1] = (1 - ss(sd, 28, 78)) * ss(SIZE / 2 - Math.max(Math.abs(x - CX), Math.abs(z - CZ)), 1, 24); D[k + 2] = mg; D[k + 3] = sd > 0 ? -sd : ss(-sd, mix(12, 0, mg), mix(22, 5, mg));   // plants on land, minus the distance to shore in the water
    } }
    for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) D[((N + j) * N + i) * 4] = depthAt(DX + ((i + .5) / DN - .5) * DSIZE, DZ + ((j + .5) / DN - .5) * DSIZE);
    return D;
  }
  constructor(renderer, sky, water, gltf, [leafT, leafN], data, spots, dockG, [woodT, woodN]) {
    leafT.colorSpace = THREE.SRGBColorSpace; for (const t of [leafT, leafN]) { t.flipY = false; t.anisotropy = 4; t.needsUpdate = true; }
    woodT.colorSpace = THREE.SRGBColorSpace; for (const t of [woodT, woodN]) { t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; }
    this.r = renderer; this.group = new THREE.Group(); const D = this.data = data;
    const t = new THREE.DataTexture(D, N, N + DN, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    const rt = this.rt = new THREE.WebGLRenderTarget(2048, 4096, { depthTexture: new THREE.DepthTexture(2048, 4096, THREE.UnsignedIntType) });
    const w = water.uniforms, U = this.uniforms = { uSurf: { value: SURF_H[2] }, uRain: { value: 0 }, uSea: { value: new THREE.Vector3(1, .3, 0) }, tLand: { value: t }, uLand: { value: new THREE.Vector3(CX, CZ, SIZE) }, tShade: { value: rt.depthTexture }, uShadeM: { value: new THREE.Matrix4() }, uMan: { value: new THREE.Vector4() }, uManS: { value: SUN } };
    const lit = { ...U, tBed: w.tBed, tSand: w.tSand, uSun: w.uSun, uSunC: w.uSunC, uAmb: w.uAmb, tSky: w.tSky, uTime: w.uTime, uAbs: w.uAbs, uSca: w.uSca, tLeaf: { value: leafT }, tLeafN: { value: leafN }, tWood: { value: woodT }, tWoodN: { value: woodN }, uUnder: this.under = { value: 0 }, uClip: this.clip = { value: -99 } };
    const HEAD = `uniform vec3 uSun, uSunC, uAmb, uAbs, uSca; uniform float uUnder; uniform samplerCube tSky; uniform sampler2D tBed; uniform float uTime, uClip; varying vec3 vW, vN; ${LAND} ${SAND}
      vec3 haze(vec3 c){ ${MURK} vec3 V = vW-cameraPosition; float d = length(V); return mix(c, textureLod(tSky, normalize(vec3(V.x,.02*d,V.z)), 3.).rgb, 1.-exp(-pow(d/5200.*(1.+9.*uRain),1.2))); }`;
    // ---- beach and ground
    const S = 1, G = SIZE / S - 1, id = new Int32Array((G + 1) * (G + 1)).fill(-1), P = [], tiles = new Map(), TILE = 32, at = (i, j) => { const q = j * (G + 1) + i; if (id[q] < 0) { const x = CX - SIZE / 2 + (i + .5) * S, z = CZ - SIZE / 2 + (j + .5) * S; id[q] = P.length / 3; P.push(x, this.height(x, z), z); } return id[q]; };
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const x = CX - SIZE / 2 + (i + 1) * S, z = CZ - SIZE / 2 + (j + 1) * S; if (this.height(x, z) < -1.3) continue; const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1), k = (j / TILE | 0) * 1000 + (i / TILE | 0); if (!tiles.has(k)) tiles.set(k, []); tiles.get(k).push(a, c, b, b, c, d); }
    const sandMat = new THREE.ShaderMaterial({ uniforms: lit, vertexShader: 'varying vec3 vW, vN; void main(){ vW = position; vN = vec3(0,1,0); gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.); }', fragmentShader: `${HEAD}
      void main(){ if (vW.y < uClip) discard; vec2 p = vW.xz, pr = mat2(.8,.6,-.6,.8)*p; vec4 g = land(p); float e = 1.; vec3 L = normalize(vec3(land(p-vec2(e,0)).r-land(p+vec2(e,0)).r, 2.*e, land(p-vec2(0,e)).r-land(p+vec2(0,e)).r)), V = cameraPosition-vW;
        float d = length(V), px = max(length(dFdx(p)),length(dFdy(p))); V /= d;
        float r1 = texture2D(tBed,p/4.6).r, r2 = texture2D(tBed,p.yx/1.9+.4).g, r3 = texture2D(tBed,p/.8).r, r4 = texture2D(tBed,p/17.).g, r6 = texture2D(tBed,pr/47.).r;
        vec4 gr = texture(tSand,vec3(p/.40,0.)), gr2 = texture(tSand,vec3(pr/.93,0.)), f1 = texture(tSand,vec3(p/4.,1.)), f2 = texture(tSand,vec3(pr/6.3+.37,1.)), rp = texture(tSand,vec3(p.yx/2.6,2.));
        // where the sand is wet: dark after a wave has covered it, drying slowly until the next one gets that far; shining, where one has just drained away
        vec4 wa = wash(p,g.b,uTime); float y = vW.y+(r4-.5)*.022+(r1-.5)*.016, wet = vW.y < .55 ? damp(p,g.b,y,uTime) : 0., film = (1.-smoothstep(wa.x-.03,wa.x+.012,vW.y+(r1-.5)*.02))*(1.-g.b);
        float rough = smoothstep(wa.y+.02,wa.y+.30,vW.y);                                   // the waves keep the lower beach smooth
        vec2 sl = (slopeOf(f1,1.)*.48+slopeOf(f2,1.)*.40)*(.12+.88*rough)+slopeOf(rp,1.)*.15*(1.-rough)*smoothstep(.50,.66,r4)*(1.-film), sg = (slopeOf(gr,1.5)+slopeOf(gr2,1.5)*.5)*mix(.42,.16,wet)*(1.-.8*film);
        vec3 N = normalize(L-vec3(sl.x+sg.x,0.,sl.y+sg.y));
        float hgt = mix(.5,f1.b*.58+f2.b*.42,.2+.8*rough); vec3 c = S_DRY*mix(vec3(.90,.89,.87),vec3(1.09,1.09,1.10),r6*.5+r4*.5)*(.80+.40*hgt)*mix(1.,.95+.10*r3,.8);
        c = mix(c, S_WET*(.88+.24*r4), wet*.94); c *= 1.+((gr.b-.5)*1.9+(gr2.b-.5)*1.2)*mix(1.,.6,wet);
        // what the tide leaves: seaweed in two lines, shells and coral bits thickest beside them
        float l1 = smoothstep(.10,.0,abs(vW.y-max(.40,wa.y+.03)-.11*(r4-.5)-.05*(r2-.5))), l2 = smoothstep(.07,.0,abs(vW.y-.66-.12*(r6-.5)-.05*(r1-.5))), far = smoothstep(.004,.022,px);
        float wd = clamp((l1*.95+l2*.62)*${BARE ? '0.' : '1.'}*smoothstep(.30,.62,r2*.45+r4*.55)+.05*rough,0.,1.)*(1.-g.b), sd = clamp(.10+.42*l1+.30*l2+.12*wet,0.,.8)*(1.-g.b)*(1.-.6*g.a); vec2 dv = p/1.6, dr = pr/1.13+.3, so = uSun.xz/max(uSun.y,.25);
        vec4 a1 = texture(tSand,vec3(dv,3.)), a2 = texture(tSand,vec3(dr,3.)); float th = 1.-wd, w1 = smoothstep(th-.03,th+.06,a1.r)*step(.02,wd), w2 = smoothstep(th-.03,th+.06,a2.r*.93)*step(.02,wd), weed = mix(max(w1,w2),wd*wd*.80,far);
        float ws = smoothstep(th-.03,th+.10,texture(tSand,vec3((p+so*.012)/1.6,3.)).r)*step(.02,wd)*(1.-far);                       // the shade the strands throw on the sand
        float s1 = smoothstep(1.-sd-.02,1.-sd+.05,a1.g), s2 = smoothstep(1.-sd-.02,1.-sd+.05,a2.g), shell = max(s1,s2)*(1.-far), sv = s1 > s2 ? a1.b : a2.b, hu = fract(sv*7.3);
        c *= 1.-.45*ws; c = mix(c, mix(mix(vec3(.62,.56,.47),vec3(.60,.42,.33),step(.62,hu)),vec3(.33,.31,.29),step(.84,hu))*(.45+.8*sv), shell*.92);
        c = mix(c, mix(vec3(.028,.016,.008),vec3(.150,.082,.030),w1 > w2 ? a1.b : a2.b)*(.6+.8*gr.b)*mix(1.,.55,wet), weed); N = normalize(mix(N,L+vec3((a1.b-.5),0.,(a2.b-.5))*.9,max(weed,shell)*.6));
        float rim = (1.-wa.z)*smoothstep(.022,.0,abs(y-wa.w+.012))*smoothstep(.30,.52,texture(tSand,vec3(p/1.55,4.)).r)*smoothstep(.02,.06,wa.w)*(1.-g.b)*smoothstep(wa.w*.30,wa.w*.8,wa.x); c = mix(c, vec3(.55,.56,.55), rim*.75);   // a line of bubbles where the wave turned round
        float fe = (vW.y-lipAt)/(.012+.09*wa.w), fc = mix(.62,1.,wa.z)*(1.-smoothstep(.15,1.,fe))*smoothstep(-1.2,-.4,fe)*smoothstep(.02,.06,wa.w)*(1.-g.b), ft = texture(tSand,vec3(p/1.55,4.)).r*.55+texture(tSand,vec3(pr/.47,4.)).r*.45, froth = smoothstep(1.-fc,1.22-fc,ft+.10)*step(.02,fc);   // froth pushed ahead of the water hides where the water ends
        c = mix(c, vec3(.60,.61,.60)*(.72+.45*ft), froth*.95); film = max(film,froth*.3);
        float pl = ${BARE ? '0.' : '1.'}*smoothstep(.38,.60,g.a*.75+(r4*.6+r2*.4-.5)*.8); vec3 litter = mix(vec3(.115,.092,.052),vec3(.27,.225,.145),r3*.55+gr2.b*.45); litter = mix(litter, vec3(.10,.13,.045), smoothstep(.52,.66,r1*.4+r2*.6)*.7); c = mix(c, litter, pl*.88);
        vec3 mud = mix(vec3(.070,.056,.036),vec3(.165,.140,.098),r3*.5+gr2.b*.3+r2*.2); c = mix(c, mud, smoothstep(.35,.75,g.b+(r4-.5)*.5));                                       // under the mangroves: dark mud and fallen leaves
        vec3 sp = vW+vec3(0,.06,0); vec2 j = (vec2(gr.b,gr2.b)-.5)*.10; float sh = landShade(sp+vec3(j.x,0.,j.y))*.28; if (d < 220.) { const float w = .17; sh += .18*(landShade(sp+vec3(w,0.,.07)+j.x)+landShade(sp+vec3(-.07,0.,w)+j.y)+landShade(sp-vec3(w,0.,.07)-j.x)+landShade(sp+vec3(.07,0.,-w)-j.y)); } else sh /= .28;   // soft shadow edges
        float nl = max(dot(N,uSun),0.); vec3 col = c*(uAmb*.80*(.7+.3*sh)*(.86+.28*hgt) + uSunC*.40*(nl*sh+max(uSun.y,0.)*.06*vec3(1.1,.95,.72)));      // plus light bounced from the bright sand all round
        // wet sand mirrors the sky: a clear reflection in the film of water, a dull sheen where it has soaked in
        float shine = max(film,wet*.45)*(1.-weed)*(1.-shell*.5); if (shine > .01) { vec3 M = normalize(mix(N,L,.55+.42*film)), R = reflect(-V,M); R.y = abs(R.y); float F = .02+.98*pow(1.-max(dot(M,V),0.),5.);
          col = mix(col, textureLod(tSky,R,mix(5.,2.2,film)).rgb, F*shine); vec3 H = normalize(V+uSun); col += uSunC*sh*shine*mix(.05,.9,film)*pow(max(dot(M,H),0.),mix(40.,420.,film)); }
        gl_FragColor = vec4(haze(col),1.); }` });
    // cut into squares, so only the ones in view are drawn, and the mirror in the water can skip those that lie under it
    this.ground = new THREE.Object3D(); this.group.add(this.ground); const shared = new THREE.Float32BufferAttribute(P, 3);
    for (const I of tiles.values()) { const g = new THREE.BufferGeometry(), box = new THREE.Box3(), v = new THREE.Vector3(); g.setAttribute('position', shared); g.setIndex(I); for (const i of I) box.expandByPoint(v.fromBufferAttribute(shared, i)); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); const m = new THREE.Mesh(g, sandMat); m.renderOrder = 1; m.top = box.max.y; this.ground.add(m); }
    // ---- plants and dock, all modelled in Blender (tools/make_shoreline.py)
    const VS = inst => `attribute vec4 aCol; varying vec4 vC; varying vec3 vW, vN; varying vec2 vU; varying float vT; uniform float uTime, uRain;
      void main(){ mat4 m = modelMatrix${inst ? '*instanceMatrix' : ''}; vec4 w = m*vec4(position,1.); vec2 o0 = m[3].xz; float ph = o0.x*.13+o0.y*.11, gust = .6+.4*sin(uTime*.31+o0.x*.02);
        w.xz += vec2(.8,-.6)*aCol.a*gust*(1.+1.7*uRain)*(.10*sin(uTime*1.15+ph)+.035*sin(uTime*3.7+ph*3.+position.y*2.+position.x)+.06); w.y += aCol.a*.03*sin(uTime*2.6+position.x*2.+position.z*2.3+ph);
        vW = w.xyz; vN = normalize(mat3(m)*normal); vC = aCol; vU = uv; vT = fract(sin(dot(floor(o0*4.),vec2(12.99,78.23)))*43758.5); gl_Position = projectionMatrix*viewMatrix*w; }`;
    // which bits of a leaf picture to keep. Far away the picture blurs, so the edge is moved to keep the plant just as full
    const CUT = `uniform sampler2D tLeaf; varying vec2 vU; float keep(float a){ float more = vU.y < .25 && vU.x < .75 ? -.075 : vU.y > .75 || vU.x > .5 && vU.y > .5 ? .015 : .10; vec2 q = vU*2048., dx = dFdx(q), dy = dFdy(q); return a*(1.+more*max(.5*log2(max(dot(dx,dx),dot(dy,dy))+1e-6),0.)); }`;
    const FS = `${HEAD} ${CUT} uniform sampler2D tLeafN; varying vec4 vC; varying float vT; vec3 unit(vec3 v){ float l = dot(v,v); return l > 1e-20 ? v*inversesqrt(l) : vec3(0.); }   // normalize() of a zero vector is NaN on Windows, and bloom spreads one NaN over the whole screen
      void main(){ if (vW.y < uClip) discard; bool leaf = vU.x < 2.; vec4 tx = texture2D(tLeaf,vU); vec3 px = dFdx(vW), py = dFdy(vW); vec2 ux = dFdx(vU), uy = dFdy(vU); if (leaf && keep(tx.a) < .5) discard;
        vec3 V = normalize(cameraPosition-vW), N = unit(vN), c = vC.rgb; float d = length(cameraPosition-vW), gloss = 0.;
        if (leaf) { c *= tx.rgb*mix(vec3(.76,.84,.84),vec3(1.14,1.08,.96),vT); float k = ux.x*uy.y-uy.x*ux.y; if (d < 90. && abs(k) > 1e-12) { vec3 nm = textureGrad(tLeafN,vU,ux,uy).xyz*2.-1., T = unit((px*uy.y-py*ux.y)*sign(k)), B = unit((px*uy.x-py*ux.x)*sign(k)); N = normalize(N+(T*nm.x+B*nm.y)*.85*(1.-smoothstep(40.,90.,d))); } gloss = .022; }
        else { vec2 u = vU; float near = 1.-smoothstep(10.,45.,d);
          if (u.x < 30.) { float g1 = texture2D(tBed,vec2(u.x*2.3,u.y*.10)).g, g2 = textureGrad(tBed,vec2(u.x*6.1,u.y*.33),ux*vec2(6.1,.33),uy*vec2(6.1,.33)).r, cr = smoothstep(.36,.27,g1*.6+g2*.4); c *= mix(1.,(.62+.80*(g1*.5+g2*.5))*(1.-.5*cr),near); }        // wood grain and cracks
          else if (u.x < 50.) { float n1 = texture2D(tBed,vec2(u.x*.9,u.y*.35)).g, n2 = texture2D(tBed,vec2(u.x*3.1,u.y*1.3)).r, f = fract(u.y*8.5+n1*.55), ring = smoothstep(.16,.03,f)+.5*smoothstep(.86,1.,f); c *= mix(1.,(.70+.62*n2)*(1.-.36*ring),near); c = mix(c,vec3(.40,.41,.36),smoothstep(.60,.72,n1)*.22); }   // palm rings and pale lichen
          else { float n1 = texture2D(tBed,vW.xz*.9+vW.y*.5).g, n2 = texture2D(tBed,vW.xz*3.7-vW.y*2.1).r; c *= (.80+.4*n2)*(1.-.40*smoothstep(.42,.30,n1)*near); } }
        float sh = landShade(vW+N*.12+uSun*.18), nl = dot(N,uSun), dif = leaf ? max((nl+.3)/1.3,0.) : max(nl,0.), tr = leaf ? pow(max(dot(-V,uSun),0.),3.)*.6+max(-nl,0.)*.25 : 0.;
        vec3 bounce = (uSunC*.40*max(uSun.y,0.)+uAmb*.5)*vec3(.36,.36,.31)*(.55-.45*N.y); vec3 col = c*(uAmb*.95*(.74+.26*N.y)*(.80+.20*sh) + bounce + uSunC*.40*sh*dif + uSunC*.40*sh*tr*vec3(1.15,1.25,.45));
        col += uSunC*gloss*sh*pow(max(dot(N,normalize(V+uSun)),0.),22.)*min(1.,vC.g*1.6); gl_FragColor = vec4(haze(col),1.); }`;
    const mat = inst => new THREE.ShaderMaterial({ uniforms: lit, vertexShader: VS(inst), fragmentShader: FS, side: THREE.DoubleSide }), plant = mat(true), geo = n => { const q = gltf.scene.getObjectByName(n).geometry; if (q.attributes.color) { q.setAttribute('aCol', q.attributes.color); q.deleteAttribute('color'); if (n === 'Wrack') { const u = q.attributes.uv; for (let i = 0; i < u.array.length; i++) u.array[i] = .752 + (u.array[i] - .752) * .86; } } return q; };   // the seaweed must not reach the plain white corner of the picture
    // ---- planting
    const K = this.kinds = {}; const M = new THREE.Matrix4(), E = new THREE.Euler(), q = new THREE.Quaternion();
    // name, size, distance where each simpler model takes over, distance where it is no longer drawn
    const kind = (n, r, parts, near, end = 1e9, roots) => K[n] = { list: [], r, near, end, parts, roots }, put = (n, x, y, z, yaw, s, tip = 0) => K[n].list.push({ x, y, z, back: n[0] === 'M' ? -o.sd : 0, d: 0, m: M.clone().compose(new THREE.Vector3(x, y, z), q.setFromEuler(E.set(tip, yaw, 0, 'YXZ')), new THREE.Vector3(s, s, s)) });
    for (const n of ['PalmA', 'PalmB', 'PalmC']) kind(n, 9, [n, n + '_Far'], [85]); for (const n of ['MangroveA', 'MangroveB', 'MangroveC']) kind(n, 7, [n, n + '_Far', n + '_Dist', '~' + n + '_Dist'], [19, 80, 170], 1e9, n + '_Roots');
    kind('Grape', 5, ['Grape', 'Grape_Far'], [34], 420); kind('ScrubA', 3, ['ScrubA', 'ScrubA_Far'], [28], 300); kind('ScrubB', 3, ['ScrubB', 'ScrubB_Far'], [28], 260); kind('Oats', 2, ['Oats', 'Oats_Far'], [45], 330); kind('Grass', 2, ['Grass', 'Grass_Far'], [38], 220);
    kind('Agave', 2, ['Agave'], [], 90); kind('Wrack', 2, ['Wrack'], [], 130); kind('RockA', 2, ['RockA'], [], 220); kind('RockB', 1, ['RockB'], [], 120); kind('Driftwood', 3, ['Driftwood'], [], 220); kind('Pencils', 2, ['Pencils'], [], 40);
    kind('Sabal', 7, ['Sabal', 'Sabal_Far'], [38]); kind('Palmetto', 3, ['Palmetto', 'Palmetto_Far'], [24], 300); kind('Buttonwood', 5, ['Buttonwood', 'Buttonwood_Far'], [34]); kind('Vine', 3, ['Vine'], [], 60);
    // dock: first dry sand going east from open water
    const { x: dx, z: dz } = this.dock = spots.dock;
    // Old wood in the sun: silver gray, dark where the waves wet it, green just above the waterline
    const dockMat = new THREE.ShaderMaterial({ uniforms: lit, vertexShader: 'attribute vec4 aCol; varying vec4 vC; varying vec3 vW, vN; varying vec2 vU; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vN = mat3(modelMatrix)*normal; vC = aCol; vU = uv; gl_Position = projectionMatrix*viewMatrix*w; }', fragmentShader: `${HEAD}
      uniform sampler2D tWood, tWoodN; varying vec4 vC; varying vec2 vU; vec3 unit(vec3 v){ float l = dot(v,v); return l > 1e-20 ? v*inversesqrt(l) : vec3(0.); }
      void main(){ if (vW.y < uClip) discard; vec3 V = normalize(cameraPosition-vW), N = unit(vN), G = N, c = vC.rgb, px = dFdx(vW), py = dFdy(vW); vec2 u = vU, ux = dFdx(vU), uy = dFdy(vU); float d = length(cameraPosition-vW), deep = 1., gloss = vC.a, tight = mix(18.,90.,vC.a);
        float n1 = texture2D(tBed,vec2(vW.x+vW.z,vW.y*1.6)*.55).g, n2 = texture2D(tBed,vec2(vW.x-vW.z,vW.y)*2.3).r, h = vW.y+(n1-.5)*.30+(n2-.5)*.10, wet = 1.-smoothstep(.06,.26,h);
        if (u.x > 50.) { u.x -= 100.; c *= textureGrad(tWood,u,ux,uy).rgb*2.6; vec3 nm = textureGrad(tWoodN,u,ux,uy).rgb; deep = nm.b; nm.xy = nm.xy*2.-1.; float k = ux.x*uy.y-uy.x*ux.y;
          if (abs(k) > 1e-14) { vec3 T = unit((px*uy.y-py*ux.y)*sign(k)), B = unit((py*ux.x-px*uy.x)*sign(k)); N = normalize(N+(T*nm.x+B*nm.y)*1.5*(1.-smoothstep(25.,60.,d))); } gloss = .035;
          c *= .82+.36*texture2D(tBed,vW.xz*.21).g; }                                              // sun and feet wear some places paler than others
        c = mix(c, c*vec3(.55,.70,.40)+vec3(.006,.012,.002), smoothstep(.62,.22,h)*.75); c *= mix(1.,.42,wet); c = mix(c, mix(vec3(.030,.034,.016),vec3(.085,.080,.045),n2), smoothstep(.02,-.25,h)*.88);      // green film, wet wood, then weed
        float top = smoothstep(.5,.9,G.y); wet = max(wet, uRain*mix(.45,1.,top)); c *= 1.-.45*uRain*top; gloss = mix(gloss, .30, wet*step(vC.a,.3)); tight = mix(tight, 60., wet);
        float sh = landShade(vW+G*.06+uSun*.10), nl = max(dot(N,uSun),0.); vec3 bounce = (uSunC*.40*max(uSun.y,0.)+uAmb*.5)*vec3(.24,.36,.33)*(.55-.45*N.y);
        vec3 col = c*mix(.35,1.,deep)*(uAmb*.95*(.74+.26*N.y)*(.80+.20*sh)+bounce+uSunC*.40*sh*nl); col += uSunC*gloss*sh*pow(max(dot(N,normalize(V+uSun)),0.),tight)*deep;
        float F = gloss*(.05+.95*pow(1.-max(dot(N,V),0.),5.)); if (gloss > .1) col = mix(col, textureLod(tSky,reflect(-V,N),4.).rgb, min(F*1.6,1.)*(.3+.7*sh)); gl_FragColor = vec4(haze(col),1.); }` });
    const part = n => { const g = dockG.scene.getObjectByName(n).geometry; g.setAttribute('aCol', g.attributes.color); g.deleteAttribute('color'); const m = new THREE.Mesh(g, dockMat); m.position.set(dx, 0, dz); m.rotation.y = Math.PI; m.updateMatrixWorld(); if (!BARE) this.group.add(m); return m; };
    this.dockMesh = part('Dock'); this.dockSmall = part('DockSmall');                                            // nails, bolts and barnacles: only drawn close by
    const pts = this.dockPts = [], line = (ax, az, bx, bz) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / .35); for (let i = 0; i < n; i++) pts.push([dx - mix(ax, bx, i / n), dz + mix(az, bz, i / n)]); }; { const { len, t0, half: a, wide: b } = DOCK, e = len + .35; line(2, a, t0, a); line(2, -a, t0, -a); line(t0, a, t0, b); line(t0, -a, t0, -b); line(t0, b, e, b); line(t0, -b, e, -b); line(e, -b, e, b); }
    const hx = spots.hut.x, hz = spots.hut.z; this.hut = new THREE.Mesh(geo('Shop'), mat(false)); this.hut.position.set(hx, spots.hut.y + .10, hz); this.hut.rotation.y = SHOP_TURN; if (!BARE) this.group.add(this.hut);
    // Everything stands where it stood in version 2.8 (assets/plant-spots.json), so the islands keep their shape: mangroves in the water, sea oats, bushes and palms in bands behind the beach.
    // Some spots get another plant than before. Which one depends only on the place, so it is the same every time.
    const pick = (x, z) => h2(x * .137 + 3.1, z * .219 - 1.7), SWAP = { PalmA: [[.30, 'Sabal']], PalmB: [[.42, 'Sabal']], Grape: [[.20, 'Buttonwood'], [.44, 'Palmetto']], ScrubA: [[.34, 'Palmetto']], ScrubB: [[.16, 'Palmetto']], Grass: [[.13, 'Vine']], Oats: [[.05, 'Vine']], MangroveC: [[.05, 'Buttonwood']] }, SCALE = { Sabal: 1, Palmetto: 1.15, Buttonwood: 1.05, Vine: 1 };
    for (const n in spots.plants) for (const [x, y, z, yaw, s, back] of spots.plants[n]) {
      if (BARE && !n.startsWith('Rock')) continue; const near = n !== 'Vine' && Math.hypot(x - hx, z - hz) < 7.2; if (near && !n.startsWith('Rock')) continue;      // the shop needs a little more room than the hut did
      const r = pick(x, z); let name = n; for (const [p, to] of SWAP[n] || []) if (r < p) { name = to; break; } if (name === 'Buttonwood' && n[0] === 'M' && back < 9) name = n;
      o.sd = -back; put(name, x, y + (name === 'Vine' ? .07 : name === 'Palmetto' || name === 'Buttonwood' ? .20 : 0), z, yaw, name === n ? s : SCALE[name] * (.8 + .4 * r / .45));
    }
    this.roots = []; const mesh = (n, count, order) => { const m = new THREE.InstancedMesh(n[0] === '~' ? sparse(geo(n.slice(1))) : geo(n), plant, count); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.renderOrder = order; this.group.add(m); return m; };
    for (const n in K) { const k = K[n], c = Math.max(1, k.list.length); k.mesh = k.parts.map((p, i) => mesh(p, c, i - 4)); if (k.roots) { k.root = mesh(k.roots, c, -5); this.roots.push(k.root); } }    // nearest first, so hidden leaves behind them cost nothing
    this.depthMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { tLeaf: lit.tLeaf }, vertexShader: `varying vec2 vU; void main(){ vU = uv; vec4 w = vec4(position,1.);
#ifdef USE_INSTANCING
w = instanceMatrix*w;
#endif
gl_Position = projectionMatrix*modelViewMatrix*w; }`, fragmentShader: `${CUT} void main(){ if (vU.x < 2. && keep(texture2D(tLeaf,vU).a) < .5) discard; gl_FragColor = vec4(1.); }` }); this.last = new THREE.Vector3(); this.fr = new THREE.Frustum(); this.pm = new THREE.Matrix4();
    this.cam = new THREE.OrthographicCamera(); this.scene = new THREE.Scene();
  }
  /** ground height at a spot; very deep away from land */
  height(x, z) { return this.sample(x, z, 0); }
  /** depth from the wide map, the same lookup as deepMap() in the shader */
  deep(x, z) {
    const u = clamp((x - DX) / DSIZE + .5, .001, .999) * DN - .5, v = clamp((z - DZ) / DSIZE + .5, .001, .999) * DN - .5, i = clamp(Math.floor(u), 0, DN - 2), j = clamp(Math.floor(v), 0, DN - 2), a = u - i, b = v - j, D = this.data, k = ((N + j) * N + i) * 4;
    return mix(mix(D[k], D[k + 4], a), mix(D[k + N * 4], D[k + N * 4 + 4], a), b);
  }
  sample(x, z, c) {
    if (c === 4) return this.deep(x, z);
    const u = (x - CX + SIZE / 2) * N / SIZE - .5, v = (z - CZ + SIZE / 2) * N / SIZE - .5, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return c ? 0 : -60;
    const D = this.data, a = u - i, b = v - j, k = (j * N + i) * 4 + c; return (D[k] * (1 - a) + D[k + 4] * a) * (1 - b) + (D[k + N * 4] * (1 - a) + D[k + N * 4 + 4] * a) * b;
  }
  /** all four values of the land map at one spot in one go: height, how much land is near, mangroves, distance to the beach. The list is used again next time */
  spot(x, z) {
    const R = this.four ||= new Float64Array(4), u = (x - CX + SIZE / 2) * N / SIZE - .5, v = (z - CZ + SIZE / 2) * N / SIZE - .5, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) { R[0] = -60; R[1] = R[2] = R[3] = 0; return R; }
    const D = this.data, a = u - i, b = v - j, k = (j * N + i) * 4, q = k + N * 4, A = 1 - a, B = 1 - b; for (let c = 0; c < 4; c++) R[c] = (D[k + c] * A + D[k + 4 + c] * a) * B + (D[q + c] * A + D[q + 4 + c] * a) * b; return R;
  }
  /** height of the beach waves, the same sums as surf() in the shader, so the boat rides what you see */
  surf(x, z, t, at = this.spot(x, z)) {
    const s = Math.max(-at[3], 0), mg = at[2], H0 = this.uniforms.uSurf.value; if (!H0 || s > 55 || mg > .98 || at[1] <= 0) return 0;
    const g = at[0], env = (1 - ss(s, 25, 55)) * (1 - mg), h = Math.max(-g, 0) + .02, ph = (t + 9.96 * Math.atanh(Math.sqrt(1 - Math.exp(-s / 27) + 1e-5))) / PER + .10 * Math.sin(z * .071 + x * .043) + .05 * Math.sin(z * .19 - x * .11), id = Math.floor(ph), f = ph - id - .5;
    const wave = i => (.62 + .26 * Math.sin(i * 2.4) + .16 * Math.sin(i * .39)) * (.80 + .35 * Math.sin(z * .045 + i * 1.9 + x * .03)), gr = (3 / h) ** .25, hs = H0 * env * wave(id) * gr, st = clamp(hs / h / .8, 0, 1), H = Math.min(hs, mix(.62, .82, ss(H0 * env * wave(id), .28, .55)) * h), pr = f < 0 ? Math.exp(-((f / mix(.16, .035, st)) ** 2)) : Math.exp(-((f / mix(.20, .13, st)) ** 1.5)) * (1 - ss(f, .36, .5));
    const q = (f < 0 ? f + 1 : f) ** .75, k = 1 - ss(s, 0, 3.2), gz = Math.max(g, 0), i2 = f < 0 ? id - 1 : id, top = Math.min(H0 * (1 - mg) * wave(i2) * 1.35, .42) * (.90 + .10 * Math.sin(z * 1.1 + x * .5 + i2 * 4.1) + .07 * Math.sin(z * 2.7 - x * 1.3 + i2 * 2.2)), L = top * 4 * q * (1 - q), D = (.36 * top + .012) * mix(.30, 1, 1 - ss(q, .40, .95));
    return mix(H * pr - .22 * Math.min(H0 * env * gr, .62 * h), gz < L ? gz + D * Math.sqrt(clamp((L - gz) / Math.max(top, .01), 0, 1)) : L, k);
  }
  /** how much of the open-water waves is left here, the same sums as landDamp() in the shader */
  damp(x, z, at = this.spot(x, z)) {
    const w = at[1], y = at[0], S = this.uniforms.uSea.value; let a = w <= 0 ? 1 : 1 + (clamp(-y * .6 + .03, 0, 1) - 1) * w; if (S.z < .2) return a;
    const D = mix(Math.max(.7, S.x * this.deep(x, z) - S.y), w <= 0 ? 0 : Math.max(-y, 0), w); let b = .42 * D / S.z + .0001; a = Math.max(a, .0001); a *= a; b *= b; return Math.sqrt(a * b / Math.sqrt(a * a + b * b));
  }
  /** eases in how deep the wave troughs reach. bed = the water's own depth settings */
  sea(big, bed, dt) { const S = this.uniforms.uSea.value; S.set(bed.x, bed.y * .3, S.z + (big - S.z) * (1 - Math.exp(-dt / (big > S.z ? .6 : 1.5)))); }
  /** choose which plants to draw and how detailed. all = every plant (for the shadow map) */
  cull(cam, all, low) {
    this.dockSmall.visible = this.closeUp = !all && !low && Math.hypot(cam.position.x - this.dock.x + 10, cam.position.z - this.dock.z) < 38;
    if (!all) { this.nearby(cam.position); this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); }
    const F = this.fr.planes, seen = (x, z, r) => { for (let i = 0; i < 6; i++) { const n = F[i].normal; if (n.x * x + n.y * 3 + n.z * z + F[i].constant < -r) return false; } return true; };
    const set = (m, i, e) => { const A = m.instanceMatrix.array; for (let k = 0, o = i * 16; k < 16; k++) A[o + k] = e[k]; }, send = (m, n) => { m.count = n; const a = m.instanceMatrix; if (n) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 16); a.needsUpdate = true; } };   // only the plants really drawn are sent to the graphics chip
    for (const n in this.kinds) { const k = this.kinds[n], m = k.mesh, c = [0, 0, 0, 0], last = m.length - 1, end = k.end * (low ? .5 : 1), f = low ? .4 : 1; let roots = 0;
      for (const p of all ? k.list : k.close) { const d = p.d; let L = all ? Math.min(1, last) : 0; if (!all) { if (d > end) break; if (d > 14 && !seen(p.x, p.z, k.r + 3)) continue; while (L < last && d > k.near[L] * f) L++; }
        const e = p.m.elements; set(m[L], c[L]++, e); if (k.root && (all || d < (p.back > 5 ? 22 : 60))) set(k.root, roots++, e); }
      m.forEach((x, i) => send(x, c[i])); if (k.root) send(k.root, roots); }
  }
  /** Which plants are close enough to matter, nearest first: leaves hidden behind nearer ones are skipped. There are thousands, so this is only worked out again once the camera has moved a little */
  nearby(P) {
    if (this.from && this.from.distanceToSquared(P) < this.stay * this.stay) return; (this.from ||= new THREE.Vector3()).copy(P); let least = 99;
    for (const n in this.kinds) { const k = this.kinds[n], c = k.close = []; for (const p of k.list) p.d = Math.hypot(p.x - P.x, p.z - P.z); k.list.sort((a, b) => a.d - b.d); if (k.list.length) least = Math.min(least, k.list[0].d);      // hardly any work, the list is almost in order already
      for (const p of k.list) { if (p.d > k.end) break; if (!(P.y < 9 && (p.back > 13 && p.d > 70 || p.back > 19 && p.d > 16))) c.push(p); } }      // the rest are too small to see, or hidden behind the front row
    this.stay = clamp(least * .1, .05, 1.5);
  }
  /** shadows of trees and dock; only redrawn when the sun has moved */
  shadows() {
    if (this.last.distanceToSquared(SUN) < 1e-7 || SUN.y < .01) return; this.last.copy(SUN); const c = this.cam, r = this.r, mid = new THREE.Vector3(135, 4, -40); this.cull(c, true);
    c.position.copy(mid).addScaledVector(SUN, 600); c.up.set(0, 0, -1); if (Math.abs(SUN.z) > .9) c.up.set(0, 1, 0); c.lookAt(mid); c.updateMatrixWorld(); let a = 0, b = 0, v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) { v.set(i & 1 ? 235 : 25, i & 2 ? 15 : -3, i & 4 ? 160 : -260).applyMatrix4(c.matrixWorldInverse); a = Math.max(a, Math.abs(v.x)); b = Math.max(b, Math.abs(v.y)); }
    Object.assign(c, { left: -a, right: a, top: b, bottom: -b, near: 100, far: 1200 }); c.updateProjectionMatrix(); const p = this.group.parent, vis = this.ground.visible, prev = r.getRenderTarget(); this.ground.visible = false;
    this.scene.add(this.group); this.scene.overrideMaterial = this.depthMat; r.setRenderTarget(this.rt); r.clear(); const au = r.shadowMap.autoUpdate; r.render(this.scene, c); r.setRenderTarget(prev); r.shadowMap.autoUpdate = au; this.ground.visible = vis; p.add(this.group);
    this.uniforms.uShadeM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5 - .0002, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  }
  /** mirror in the water: leave out ground that lies below height y */
  above(y) { for (const m of this.ground.children) m.visible = m.top > y; }
  /** underwater view: only what stands in the water */
  submerged(on) { this.group.children.forEach(m => m.visible = m === this.dockSmall ? this.closeUp : !on || m === this.dockMesh || this.roots.includes(m)); }
}
