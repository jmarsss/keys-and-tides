// Florida Keys shoreline: one long key with a beach, palms and a dock, plus mangrove islands and little sand cays.
// A single height map describes the land. The water shader (depth, colour, shallows), the beach mesh, the plants and the boat's keel all read it.
import * as THREE from 'three';
import { SUN } from './sky.js';
const MURK = `if (uUnder > .5) { vec3 I = normalize(vW-cameraPosition), e = uAbs+uSca, irr = uAmb*.95+uSunC*.40*max(uSun.y,0.), v = uSca/e*irr*.62*(.85+.55*I.y+.5*pow(max(dot(I,uSun),0.),6.))*exp(min(cameraPosition.y,0.)*.05); return mix(v, c*exp(uAbs*1.2*min(vW.y,0.)), exp(-e*length(vW-cameraPosition))); }`;   // same as VEIL in water.js
const N = 1024, SIZE = 1024, CX = 64, CZ = -110, ss = THREE.MathUtils.smoothstep, clamp = THREE.MathUtils.clamp, mix = THREE.MathUtils.lerp;
const KEY = [[150, 240, 46], [118, 110, 50], [114, -10, 48], [126, -130, 50], [178, -235, 45], [262, -315, 36]];          // x, z, half width
// x, z, radius, kind (0 mangrove island standing in the water, 1 sand cay, 2 beach on one side and mangrove on the other), stretch, turn
const ISLETS = [[-150, -190, 21, 1, 1.7, .5], [-235, -50, 25, 0, 1.5, 1.9], [-95, -335, 24, 2, 1.5, .2], [15, -420, 30, 0, 1.9, -.3], [-215, 175, 26, 2, 1.6, .9], [-330, -260, 32, 0, 1.6, .7], [-62, -238, 9, 0, 1.3, 0], [-20, 232, 15, 1, 2.1, -.5], [-300, 70, 13, 0, 1.4, 2.3]].map(a => [...a, Math.cos(a[5]), Math.sin(a[5])]);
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
const PER = 4.8;                                                          // seconds between waves
export const SURF_H = [.045, .15, .27, .40];                              // height offshore, for each water condition
export const LAND = `
  uniform float uSurf;
  uniform sampler2D tLand; uniform highp sampler2D tShade; uniform vec3 uLand; uniform mat4 uShadeM;
  vec4 land(vec2 p){ vec2 u = clamp((p-uLand.xy)/uLand.z+.5,.0005,.9995); return textureLod(tLand, vec2(u.x,u.y*2./3.), 0.); }   // height, weight, mangrove, plants
  float deepMap(vec2 p){ vec2 u = clamp((p-vec2(${DX}.,${DZ}.))/${DSIZE}.+.5,.001,.999); return textureLod(tLand, vec2(u.x*.5,(2.+u.y)/3.), 0.).r; }      // the wide depth map, kept in the last third of the same picture
  float landDamp(vec4 g){ return mix(1., clamp(-g.r*.6+.20,.20,1.), g.g); }                             // waves die out in the shallows
  // x height, y white water, z how close to breaking, w crest shape
  vec4 surf(vec2 p, vec4 g, float t){
    float s = max(-g.a,0.); if (s > 55. || g.b > .98) return vec4(0.); float env = (1.-smoothstep(25.,55.,s))*(1.-g.b), h = max(-g.r,0.)+.02;
    float ph = (t+9.96*atanh(sqrt(1.-exp(-s/27.)+1e-5)))/${PER.toFixed(1)} + .10*sin(p.y*.071+p.x*.043)+.05*sin(p.y*.19-p.x*.11), id = floor(ph), f = ph-id-.5;
    float a = uSurf*env*(.70+.30*sin(id*2.4))*(.80+.35*sin(p.y*.045+id*1.9+p.x*.03)), gr = pow(3./h,.25), hs = a*gr, st = clamp(hs/h/.8,0.,1.), br = smoothstep(.50,.80,hs/h), H = min(hs,.62*h);
    float pr = f < 0. ? exp(-pow(f/mix(.16,.035,st),2.)) : exp(-pow(f/mix(.20,.13,st),1.5)), r = f < 0. ? f+1. : f, q = pow(r,.75);
    float y = H*pr-.22*min(uSurf*env*gr,.62*h), i2 = f < 0. ? id-1. : id, run = min(uSurf*env*(.70+.30*sin(i2*2.4))*(.80+.35*sin(p.y*.045+i2*1.9+p.x*.03))*1.35,.42)*4.*q*(1.-q)-.02, shoreK = 1.-smoothstep(0.,1.3,s);
    float fo = br*max(smoothstep(-.075,-.01,f)*exp(-max(f,0.)*${PER.toFixed(1)}/.55), .46*exp(-r*${PER.toFixed(1)}/1.7));
    return vec4(mix(y,run,shoreK), fo*smoothstep(.0,.04,a), br, pr*(1.-shoreK)); }
  float landShade(vec3 p){ vec4 q = uShadeM*vec4(p,1.); if (q.x<0.||q.x>1.||q.y<0.||q.y>1.) return 1.; vec2 t = q.xy*vec2(2048.,4096.)-.5, f = fract(t); t = (floor(t)+.5)/vec2(2048.,4096.); const vec2 e = vec2(1./2048.,1./4096.);
    #define SH(a,b) step(q.z,textureLod(tShade,t+e*vec2(a,b),0.).r)
    return mix(mix(SH(0,0),SH(1,0),f.x),mix(SH(0,1),SH(1,1),f.x),f.y); }`;
const o = { sd: 0, mg: 0 };

export class Shore {
  constructor(renderer, sky, water, gltf, [leafT, leafN]) {
    leafT.colorSpace = THREE.SRGBColorSpace; for (const t of [leafT, leafN]) { t.flipY = false; t.anisotropy = 4; t.needsUpdate = true; }
    this.r = renderer; this.group = new THREE.Group(); const D = this.data = new Float32Array(N * (N + DN) * 4), px = SIZE / N;
    for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k += 4) {
      const x = CX - SIZE / 2 + (i + .5) * px, z = CZ - SIZE / 2 + (j + .5) * px; shape(x, z, o); const { sd, mg } = o;
      if (sd > 80) { D[k] = -3; D[k + 3] = -80; continue; }
      let h = sd > 0 ? -3 * (1 - Math.exp(-sd / mix(27, 16, mix(mg, .5, ss(sd, 16, 34))))) : mix(1.3, .26, mg) * (1 - Math.exp(sd / 9)) + .5 * Math.exp(-(((sd + 14) / 4.5) ** 2)) * (1 - mg); if (sd < 0) h += (.35 * ns(x / 11, z / 11) + .12 * ns(x / 3.7, z / 3.7)) * ss(-sd, 6, 18) * mix(1, .5, mg); else h += .16 * ns(x / 8, z / 8) * ss(sd, 3, 12);
      D[k] = h; D[k + 1] = (1 - ss(sd, 28, 78)) * ss(SIZE / 2 - Math.max(Math.abs(x - CX), Math.abs(z - CZ)), 1, 24); D[k + 2] = mg; D[k + 3] = sd > 0 ? -sd : ss(-sd, mix(12, 0, mg), mix(22, 5, mg));   // plants on land, minus the distance to shore in the water
    }
    for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) D[((N + j) * N + i) * 4] = depthAt(DX + ((i + .5) / DN - .5) * DSIZE, DZ + ((j + .5) / DN - .5) * DSIZE);
    const t = new THREE.DataTexture(D, N, N + DN, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    const rt = this.rt = new THREE.WebGLRenderTarget(2048, 4096, { depthTexture: new THREE.DepthTexture(2048, 4096, THREE.UnsignedIntType) });
    const w = water.uniforms, U = this.uniforms = { uSurf: { value: SURF_H[1] }, tLand: { value: t }, uLand: { value: new THREE.Vector3(CX, CZ, SIZE) }, tShade: { value: rt.depthTexture }, uShadeM: { value: new THREE.Matrix4() } };
    const lit = { ...U, tBed: w.tBed, uSun: w.uSun, uSunC: w.uSunC, uAmb: w.uAmb, tSky: w.tSky, uTime: w.uTime, uAbs: w.uAbs, uSca: w.uSca, tLeaf: { value: leafT }, tLeafN: { value: leafN }, uUnder: this.under = { value: 0 }, uClip: this.clip = { value: -99 } };
    const HEAD = `uniform vec3 uSun, uSunC, uAmb, uAbs, uSca; uniform float uUnder; uniform samplerCube tSky; uniform sampler2D tBed; uniform float uTime, uClip; varying vec3 vW, vN; ${LAND}
      vec3 haze(vec3 c){ ${MURK} vec3 V = vW-cameraPosition; float d = length(V); return mix(c, textureLod(tSky, normalize(vec3(V.x,.02*d,V.z)), 3.).rgb, 1.-exp(-pow(d/5200.,1.2))); }`;
    // ---- beach and ground
    const S = 2, G = SIZE / S, id = new Int32Array((G + 1) * (G + 1)).fill(-1), P = [], I = [], at = (i, j) => { const q = j * (G + 1) + i; if (id[q] < 0) { const x = CX - SIZE / 2 + i * S, z = CZ - SIZE / 2 + j * S; id[q] = P.length / 3; P.push(x, this.height(x, z), z); } return id[q]; };
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const x = CX - SIZE / 2 + (i + .5) * S, z = CZ - SIZE / 2 + (j + .5) * S; if (this.height(x, z) < -1.3) continue; const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1); I.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    this.ground = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: lit, vertexShader: 'varying vec3 vW, vN; void main(){ vW = position; vN = vec3(0,1,0); gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.); }', fragmentShader: `${HEAD}
      void main(){ if (vW.y < uClip) discard; vec2 p = vW.xz; vec4 g = land(p); float e = 1.; vec3 N = normalize(vec3(land(p-vec2(e,0)).r-land(p+vec2(e,0)).r, 2.*e, land(p-vec2(0,e)).r-land(p+vec2(0,e)).r));
        float r1 = texture2D(tBed,p/4.6).b, r2 = texture2D(tBed,p.yx/1.9+.4).g, r3 = texture2D(tBed,p/.8).r, r4 = texture2D(tBed,p/17.).g; N = normalize(N+vec3(r2-.5,0.,r3-.5)*.35);
        float d = length(vW-cameraPosition), r5 = textureGrad(tBed,p/.23,dFdx(p)/.23,dFdy(p)/.23).r, close = 1.-smoothstep(12.,45.,d);
        vec3 c = mix(vec3(.50,.455,.375),vec3(.69,.645,.555),r1*.6+r2*.4); c *= mix(.86,1.07,r3)*mix(1.,.82+.36*r5,close);
        vec2 q = p*9., id = floor(q); float h = fract(sin(dot(id,vec2(127.1,311.7)))*43758.5453), h2 = fract(h*57.31), line = smoothstep(.30,.0,abs(vW.y-.42-.16*r4));                                      // broken shells and coral bits, thickest near the tide line
        vec2 f = fract(q)-.5-vec2(h2-.5,fract(h*91.7)-.5)*.6; float a = h*40., sl = length(vec2(f.x*cos(a)+f.y*sin(a),(f.y*cos(a)-f.x*sin(a))*1.7)); float shell = step(.80-.42*line,h)*smoothstep(.20+.12*h2,.12,sl)*(1.-smoothstep(9.,26.,d));
        c = mix(c, mix(vec3(.80,.74,.66),mix(vec3(.55,.34,.26),vec3(.36,.33,.30),step(.7,h2)),step(.55,h2)), shell*.85);
        float wr = smoothstep(.09,.0,abs(vW.y-.34-.10*r4+.05*r2))+.8*smoothstep(.05,.0,abs(vW.y-.62-.10*r4+.05*r1)); c = mix(c, vec3(.10,.068,.036)*(.6+.8*r5), clamp(wr*smoothstep(.40,.58,r2*.6+r3*.4),0.,1.)*.85*(1.-g.b));   // seaweed left at the high-tide lines
        float pl = smoothstep(.38,.60,g.a*.75+(r4*.6+r2*.4-.5)*.8); vec3 litter = mix(vec3(.115,.092,.052),vec3(.27,.225,.145),r3*.55+r5*.45); litter = mix(litter, vec3(.10,.13,.045), smoothstep(.52,.66,r1*.4+r2*.6)*.7); c = mix(c, litter, pl*.88);
        vec3 mud = mix(vec3(.070,.056,.036),vec3(.165,.140,.098),r3*.5+r5*.3+r2*.2); c = mix(c, mud, smoothstep(.35,.75,g.b+(r4-.5)*.5));                                       // under the mangroves: dark mud and fallen leaves
        float sh = landShade(vW+vec3(0,.06,0)); vec3 col = c*(uAmb*.80*(.7+.3*sh) + uSunC*.40*max(dot(N,uSun),0.)*sh); gl_FragColor = vec4(haze(col),1.); }` }));
    this.group.add(this.ground); this.ground.renderOrder = 1;
    // ---- plants and dock, all modelled in Blender (tools/make_shoreline.py)
    const VS = inst => `attribute vec4 aCol; varying vec4 vC; varying vec3 vW, vN; varying vec2 vU; varying float vT; uniform float uTime;
      void main(){ mat4 m = modelMatrix${inst ? '*instanceMatrix' : ''}; vec4 w = m*vec4(position,1.); vec2 o0 = m[3].xz; float ph = o0.x*.13+o0.y*.11, gust = .6+.4*sin(uTime*.31+o0.x*.02);
        w.xz += vec2(.8,-.6)*aCol.a*gust*(.10*sin(uTime*1.15+ph)+.035*sin(uTime*3.7+ph*3.+position.y*2.+position.x)+.06); w.y += aCol.a*.03*sin(uTime*2.6+position.x*2.+position.z*2.3+ph);
        vW = w.xyz; vN = normalize(mat3(m)*normal); vC = aCol; vU = uv; vT = fract(sin(dot(floor(o0*4.),vec2(12.99,78.23)))*43758.5); gl_Position = projectionMatrix*viewMatrix*w; }`;
    // which bits of a leaf picture to keep. Far away the picture blurs, so the edge is moved to keep the plant just as full
    const CUT = `uniform sampler2D tLeaf; varying vec2 vU; float keep(float a){ float more = vU.y < .25 && vU.x < .75 ? -.075 : vU.y > .75 || vU.x > .5 && vU.y > .5 ? .015 : .10; vec2 q = vU*2048., dx = dFdx(q), dy = dFdy(q); return a*(1.+more*max(.5*log2(max(dot(dx,dx),dot(dy,dy))+1e-6),0.)); }`;
    const FS = `${HEAD} ${CUT} uniform sampler2D tLeafN; varying vec4 vC; varying float vT;
      void main(){ if (vW.y < uClip) discard; bool leaf = vU.x < 2.; vec4 tx = texture2D(tLeaf,vU); vec3 px = dFdx(vW), py = dFdy(vW); vec2 ux = dFdx(vU), uy = dFdy(vU); if (leaf && keep(tx.a) < .5) discard;
        vec3 V = normalize(cameraPosition-vW), N = normalize(vN), c = vC.rgb; float d = length(cameraPosition-vW), gloss = 0.;
        if (leaf) { c *= tx.rgb*mix(vec3(.76,.84,.84),vec3(1.14,1.08,.96),vT); float k = ux.x*uy.y-uy.x*ux.y; if (d < 90. && abs(k) > 1e-12) { vec3 nm = textureGrad(tLeafN,vU,ux,uy).xyz*2.-1., T = normalize((px*uy.y-py*ux.y)*sign(k)), B = normalize((px*uy.x-py*ux.x)*sign(k)); N = normalize(N+(T*nm.x+B*nm.y)*.85*(1.-smoothstep(40.,90.,d))); } gloss = .022; }
        else { vec2 u = vU; float near = 1.-smoothstep(10.,45.,d);
          if (u.x < 30.) { float g1 = texture2D(tBed,vec2(u.x*2.3,u.y*.10)).g, g2 = textureGrad(tBed,vec2(u.x*6.1,u.y*.33),ux*vec2(6.1,.33),uy*vec2(6.1,.33)).r, cr = smoothstep(.36,.27,g1*.6+g2*.4); c *= mix(1.,(.62+.80*(g1*.5+g2*.5))*(1.-.5*cr),near); }        // wood grain and cracks
          else if (u.x < 50.) { float n1 = texture2D(tBed,vec2(u.x*.9,u.y*.35)).g, n2 = texture2D(tBed,vec2(u.x*3.1,u.y*1.3)).r, f = fract(u.y*8.5+n1*.55), ring = smoothstep(.16,.03,f)+.5*smoothstep(.86,1.,f); c *= mix(1.,(.70+.62*n2)*(1.-.36*ring),near); c = mix(c,vec3(.40,.41,.36),smoothstep(.60,.72,n1)*.22); }   // palm rings and pale lichen
          else { float n1 = texture2D(tBed,vW.xz*.9+vW.y*.5).g, n2 = texture2D(tBed,vW.xz*3.7-vW.y*2.1).r; c *= (.80+.4*n2)*(1.-.40*smoothstep(.42,.30,n1)*near); } }
        float sh = landShade(vW+N*.12+uSun*.18), nl = dot(N,uSun), dif = leaf ? max((nl+.3)/1.3,0.) : max(nl,0.), tr = leaf ? pow(max(dot(-V,uSun),0.),3.)*.6+max(-nl,0.)*.25 : 0.;
        vec3 bounce = (uSunC*.40*max(uSun.y,0.)+uAmb*.5)*vec3(.36,.36,.31)*(.55-.45*N.y); vec3 col = c*(uAmb*.95*(.74+.26*N.y)*(.80+.20*sh) + bounce + uSunC*.40*sh*dif + uSunC*.40*sh*tr*vec3(1.15,1.25,.45));
        col += uSunC*gloss*sh*pow(max(dot(N,normalize(V+uSun)),0.),22.)*min(1.,vC.g*1.6); gl_FragColor = vec4(haze(col),1.); }`;
    const mat = inst => new THREE.ShaderMaterial({ uniforms: lit, vertexShader: VS(inst), fragmentShader: FS, side: THREE.DoubleSide }), plant = mat(true), geo = n => { const q = gltf.scene.getObjectByName(n).geometry; if (q.attributes.color) { q.setAttribute('aCol', q.attributes.color); q.deleteAttribute('color'); } return q; };
    // ---- planting
    let seed = 77; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, K = this.kinds = {}; const M = new THREE.Matrix4(), E = new THREE.Euler(), q = new THREE.Quaternion();
    // name, size, distance where each simpler model takes over, distance where it is no longer drawn
    const kind = (n, r, parts, near, end = 1e9, roots) => K[n] = { list: [], r, near, end, parts, roots }, put = (n, x, y, z, yaw, s, tip = 0) => K[n].list.push({ x, y, z, back: n[0] === 'M' ? -o.sd : 0, d: 0, m: M.clone().compose(new THREE.Vector3(x, y, z), q.setFromEuler(E.set(tip, yaw, 0, 'YXZ')), new THREE.Vector3(s, s, s)) });
    for (const n of ['PalmA', 'PalmB', 'PalmC']) kind(n, 9, [n, n + '_Far'], [85]); for (const n of ['MangroveA', 'MangroveB', 'MangroveC']) kind(n, 7, [n, n + '_Far', n + '_Dist'], [19, 80], 1e9, n + '_Roots');
    kind('Grape', 5, ['Grape', 'Grape_Far'], [34], 420); kind('ScrubA', 3, ['ScrubA', 'ScrubA_Far'], [28], 300); kind('ScrubB', 3, ['ScrubB', 'ScrubB_Far'], [28], 260); kind('Oats', 2, ['Oats', 'Oats_Far'], [45], 330); kind('Grass', 2, ['Grass', 'Grass_Far'], [38], 220);
    kind('Agave', 2, ['Agave'], [], 90); kind('Wrack', 2, ['Wrack'], [], 130); kind('RockA', 2, ['RockA'], [], 220); kind('RockB', 1, ['RockB'], [], 120); kind('Driftwood', 3, ['Driftwood'], [], 220); kind('Pencils', 2, ['Pencils'], [], 40);
    // dock: first dry sand going east from open water
    const dz = -58; let dx = 0; while (this.height(dx, dz) < .55 && dx < 120) dx += .25; this.dock = { x: dx, z: dz };
    const dock = new THREE.Mesh(geo('Dock'), mat(false)); dock.position.set(dx, 0, dz); dock.rotation.y = Math.PI; dock.updateMatrixWorld(); this.dockMesh = dock; this.group.add(dock);
    const pts = this.dockPts = [], line = (ax, az, bx, bz) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / .35); for (let i = 0; i < n; i++) pts.push([dx - mix(ax, bx, i / n), dz + mix(az, bz, i / n)]); }; line(4, .95, 29.5, .95); line(4, -.95, 29.5, -.95); line(29.5, .95, 29.5, 4); line(29.5, -.95, 29.5, -4); line(29.5, 4, 34.1, 4); line(29.5, -4, 34.1, -4); line(34.1, -4, 34.1, 4);
    const hx = dx + 15, hz = dz + 11; shape(hx, hz, o); this.hut = new THREE.Mesh(geo('Chickee'), dock.material); this.hut.position.set(hx, this.height(hx, hz) - .04, hz); this.hut.rotation.y = Math.PI / 2 - .12; this.group.add(this.hut);
    const free = (x, z) => !(Math.abs(z - dz) < 2.6 && x < dx + 20) && Math.hypot(x - hx, z - hz) > 5.6, GAP = 4.6;
    // Planted in bands like a real Keys beach: seaweed and driftwood, sea oats, low bushes, sea grape, palms in clumps. Mangrove shores have no beach at all
    for (let z = CZ - SIZE / 2 + 4; z < CZ + SIZE / 2 - 4; z += GAP) for (let x = CX - SIZE / 2 + 4; x < CX + SIZE / 2 - 4; x += GAP) {
      if (shape(x, z, o).sd > 14) continue; const X = x + (rnd() - .5) * 4, Z = z + (rnd() - .5) * 4; shape(X, Z, o); const { sd, mg } = o, y = this.height(X, Z), yaw = rnd() * 6.283;
      if (mg > .5) {
        const inn = ss(-sd, 1, 16); if (sd < 3.1 && (sd > -12 || rnd() < .42)) put(inn < .25 ? (rnd() < .6 ? 'MangroveB' : 'MangroveA') : rnd() < .25 + .5 * inn ? 'MangroveC' : 'MangroveA', X, clamp(y, -.6, 9) + (sd > -5 ? .15 : -.35), Z, yaw, .74 + .22 * inn + .40 * rnd());
        else if (sd > 4 && sd < 10 && y > -1.15 && rnd() < .045) put('MangroveB', X, y + .75, Z, yaw, .36 + .3 * rnd());      // young trees standing alone in the shallows
        if (sd > -3 && sd < 3 && rnd() < .30) put('Pencils', X, y, Z, yaw, .8 + .5 * rnd()); if (sd > -2 && sd < 3.5 && rnd() < .05) put(rnd() < .4 ? 'RockA' : 'RockB', X, y, Z, yaw, .5 + .7 * rnd()); continue; }
      const seaside = Math.atan2(-(this.sample(X, Z + 2, 3) - this.sample(X, Z - 2, 3)), this.sample(X + 2, Z, 3) - this.sample(X - 2, Z, 3)) + Math.PI / 2, clump = ns(X / 21 + 3, Z / 21), gap = free(X, Z);
      if (sd < -1.2 && sd > -5.5 && rnd() < .62) put('Wrack', X, y - .01, Z, seaside + (rnd() - .5) * .7, .7 + .7 * rnd()); if (sd < -2 && sd > -8 && gap && rnd() < .022) put('Driftwood', X, y - .03, Z, seaside + (rnd() - .5) * 1.6, .7 + .6 * rnd());
      if (sd < 2 && sd > -5 && ns(X / 30 + 40, Z / 30) > .52 && rnd() < .5) for (let k = 0; k < 3; k++) { const a = X + (rnd() - .5) * 4, b = Z + (rnd() - .5) * 4; put(rnd() < .4 ? 'RockA' : 'RockB', a, this.height(a, b) - .05, b, rnd() * 6.28, .5 + 1.1 * rnd()); }
      if (gap && sd < -9 && sd > -34 && clump > -.12 && rnd() < .40) put(['PalmA', 'PalmB', 'PalmC'][Math.floor(rnd() * 2.7)], X, y - .12, Z, Math.PI + (rnd() - .5) * 3.4, .84 + .34 * rnd());
      if (gap && sd < -17 && rnd() < ss(-sd, 16, 26) * .62) put('Grape', X, y - .28, Z, yaw, .65 + .55 * rnd()); else if (sd < -30 && rnd() < .5) put(rnd() < .5 ? 'MangroveC' : 'MangroveA', X, y - .6, Z, yaw, .8 + .4 * rnd());
      if (sd < -5) for (let k = 0; k < 9; k++) { const a = X + (rnd() - .5) * 5, b = Z + (rnd() - .5) * 5; shape(a, b, o); if (o.mg > .5 || !free(a, b)) continue; const s = -o.sd, h = this.height(a, b) - .10, n = ns(a / 6, b / 6), w = rnd() * 6.283;
        if (s > 7.5 && s < 19 && n > -.12 && rnd() < .85) put(rnd() < .68 ? 'Oats' : 'Grass', a, h, b, w, .72 + .5 * rnd()); else if (s > 13 && s < 34 && rnd() < .26) put(rnd() < .58 ? 'ScrubA' : 'ScrubB', a, h - .12, b, w, .55 + .75 * rnd()); else if (s > 11 && s < 30 && rnd() < .035) put('Agave', a, h + .08, b, w, .8 + .7 * rnd()); else if (s > 14 && rnd() < .22) put('Grass', a, h, b, w, .8 + .5 * rnd()); }
    }
    this.roots = []; const mesh = (n, count, order) => { const m = new THREE.InstancedMesh(geo(n), plant, count); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.renderOrder = order; this.group.add(m); return m; };
    for (const n in K) { const k = K[n], c = Math.max(1, k.list.length); k.mesh = k.parts.map((p, i) => mesh(p, c, i - 4)); if (k.roots) { k.root = mesh(k.roots, c, -5); this.roots.push(k.root); } }    // nearest first, so hidden leaves behind them cost nothing
    this.depthMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { tLeaf: lit.tLeaf }, vertexShader: `varying vec2 vU; void main(){ vU = uv; vec4 w = vec4(position,1.);
#ifdef USE_INSTANCING
w = instanceMatrix*w;
#endif
gl_Position = projectionMatrix*modelViewMatrix*w; }`, fragmentShader: `${CUT} void main(){ if (vU.x < 2. && keep(texture2D(tLeaf,vU).a) < .5) discard; gl_FragColor = vec4(1.); }` }); this.last = new THREE.Vector3(); this.fr = new THREE.Frustum(); this.sp = new THREE.Sphere();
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
  /** height of the beach waves, the same sums as surf() in the shader, so the boat rides what you see */
  surf(x, z, t) {
    const s = Math.max(-this.sample(x, z, 3), 0), mg = this.sample(x, z, 2), H0 = this.uniforms.uSurf.value; if (s > 55 || mg > .98 || this.sample(x, z, 1) <= 0) return 0;
    const env = (1 - ss(s, 25, 55)) * (1 - mg), h = Math.max(-this.height(x, z), 0) + .02, ph = (t + 9.96 * Math.atanh(Math.sqrt(1 - Math.exp(-s / 27) + 1e-5))) / PER + .10 * Math.sin(z * .071 + x * .043) + .05 * Math.sin(z * .19 - x * .11), id = Math.floor(ph), f = ph - id - .5;
    const a = H0 * env * (.70 + .30 * Math.sin(id * 2.4)) * (.80 + .35 * Math.sin(z * .045 + id * 1.9 + x * .03)), gr = (3 / h) ** .25, hs = a * gr, st = clamp(hs / h / .8, 0, 1), H = Math.min(hs, .62 * h), pr = f < 0 ? Math.exp(-((f / mix(.16, .035, st)) ** 2)) : Math.exp(-((f / mix(.20, .13, st)) ** 1.5));
    const q = (f < 0 ? f + 1 : f) ** .75, k = 1 - ss(s, 0, 1.3), i2 = f < 0 ? id - 1 : id, a2 = H0 * env * (.70 + .30 * Math.sin(i2 * 2.4)) * (.80 + .35 * Math.sin(z * .045 + i2 * 1.9 + x * .03)); return mix(H * pr - .22 * Math.min(H0 * env * gr, .62 * h), Math.min(a2 * 1.35, .42) * 4 * q * (1 - q) - .02, k);
  }
  damp(x, z) { const w = this.sample(x, z, 1); return w <= 0 ? 1 : 1 + (clamp(-this.sample(x, z, 0) * .6 + .20, .20, 1) - 1) * w; }
  /** choose which plants to draw and how detailed. all = every plant (for the shadow map) */
  cull(cam, all, low) {
    if (!all) this.fr.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const P = cam.position, V = this.sp;
    for (const n in this.kinds) { const k = this.kinds[n], m = k.mesh, c = [0, 0, 0], last = m.length - 1; let roots = 0;
      for (const p of k.list) p.d = Math.hypot(p.x - P.x, p.z - P.z); if (!all && !low) k.list.sort((a, b) => a.d - b.d);      // nearest first: leaves hidden behind nearer ones are skipped. Hardly any work, the list is almost in order already
      for (const p of k.list) { const d = p.d; let L = all ? Math.min(1, last) : 0; if (!all) { if (d > k.end * (low ? .5 : 1) || P.y < 9 && (p.back > 13 && d > 70 || p.back > 19 && d > 16)) continue;   // too small to see, or hidden behind the front row
          if (d > 14) { V.center.set(p.x, 3, p.z); V.radius = k.r + 3; if (!this.fr.intersectsSphere(V)) continue; } while (L < last && d > k.near[L] * (low ? .4 : 1)) L++; }
        m[L].setMatrixAt(c[L]++, p.m); if (k.root && (all || d < (p.back > 5 ? 22 : 60))) k.root.setMatrixAt(roots++, p.m); }
      m.forEach((x, i) => { x.count = c[i]; x.instanceMatrix.needsUpdate = true; }); if (k.root) { k.root.count = roots; k.root.instanceMatrix.needsUpdate = true; } }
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
  /** underwater view: only what stands in the water */
  submerged(on) { this.group.children.forEach(m => m.visible = !on || m === this.dockMesh || this.roots.includes(m)); }
}
