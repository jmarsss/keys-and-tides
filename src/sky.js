// Physically based sky (Rayleigh + Mie scattering) with clouds, baked once to a cubemap that lights everything.
import * as THREE from 'three';
export const SUN = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 24), THREE.MathUtils.degToRad(208));

const FRAG = `
  varying vec3 vD; uniform vec3 uSun; uniform float uDay, uStorm;
  const float RE = 6371e3, RA = 6471e3; const vec3 BR = vec3(5.8e-6,13.5e-6,33.1e-6); const vec3 BO = vec3(1.1e-6,3.2e-6,.14e-6); const float BM = 4e-6;
  vec2 sph(vec3 o, vec3 d, float r){ float b = dot(o,d), c = dot(o,o)-r*r, h = b*b-c; if (h<0.) return vec2(1e9,-1e9); h = sqrt(h); return vec2(-b-h,-b+h); }
  vec2 dens(float h){ return exp(-max(h,-15000.)/vec2(8000.,1200.)); }
  vec3 trans(vec3 p, vec3 d){ float t = sph(p,d,RA).y, s = t/8.; vec2 od = vec2(0); for (int i=0;i<8;i++) od += dens(length(p+d*s*(float(i)+.5))-RE)*s; return exp(-((BR+BO)*od.x+BM*1.1*od.y)); }
  vec3 atmo(vec3 d, float maxT){
    vec3 o = vec3(0,RE+20.,0); float t = min(sph(o,d,RA).y,maxT), s = t/24., mu = dot(d,uSun); vec3 r = vec3(0), m = vec3(0); vec2 od = vec2(0);
    for (int i=0;i<24;i++){ vec3 p = o+d*s*(float(i)+.5); vec2 q = dens(length(p)-RE)*s; od += q; vec3 T = trans(p,uSun)*exp(-((BR+BO)*od.x+BM*1.1*od.y)); r += q.x*T; m += q.y*T; }
    float g = .78, pr = .0597*(1.+mu*mu), pm = .1194*(1.-g*g)*(1.+mu*mu)/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
    return 20.*(r*BR*pr*1.0 + m*BM*pm + r*BR*.03); }
  float h3(vec3 p){ p = fract(p*.1031); p += dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
  float ns(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); vec2 e = vec2(0,1);
    return mix(mix(mix(h3(i),h3(i+e.yxx),f.x),mix(h3(i+e.xyx),h3(i+e.yyx),f.x),f.y),mix(mix(h3(i+e.xxy),h3(i+e.yxy),f.x),mix(h3(i+e.xyy),h3(i+e.yyy),f.x),f.y),f.z); }
  // fair-weather cumulus: flat bases, puffy tops. p in metres; fine = also carve the small billows
  const float C0 = 1100., C1 = 2100.;
  float cloud(vec3 p, bool fine){
    float h = (p.y-C0)/(C1-C0); if (h<0.||h>1.) return 0.; vec3 q = p/vec3(1250.,900.,1250.);
    float c = ns(q)*.60+ns(q*2.13+7.)*.28 + (ns(vec3(p.xz/7000.,3.))-.5)*.30; float d = c+.03-mix(.50,.80,pow(h,1.3))-.25*(1.-smoothstep(0.,.10,h));
    if (d < -.12) return 0.; float w = ns(q*4.7+3.)*.5; if (fine) w += ns(q*10.1)*.27+ns(q*21.)*.15+ns(q*43.)*.08; else w += .25;
    return clamp((d-(w-.42)*.30)*7.,0.,1.); }
  void main(){
    vec3 d = normalize(vD); float y = d.y; vec3 e = normalize(vec3(d.x,max(y,.0015),d.z)); vec3 c = atmo(e,1e9);
    vec3 sunT = trans(vec3(0,RE+3500.,0),uSun); vec3 amb = atmo(vec3(0,1,0),1e9);
    // by day the air near the horizon is a pale blue-white, because light there has bounced many times
    float day = smoothstep(.12,.55,uSun.y); c = mix(c, dot(c,vec3(.21,.72,.07))*vec3(.74,.98,1.12), day*.85*exp(-e.y*7.)); c *= mix(vec3(1), vec3(.44,.68,.96), day*smoothstep(.0,.45,e.y));
    if (y > .012){
      float t0 = C0/e.y, ds = (C1-C0)/e.y/40., T = 1., j = h3(vec3(gl_FragCoord.xy,1.)), mu = dot(e,uSun), hit = 0.; vec3 L = vec3(0);
      float ph = mix(.55,1.,.5+.5*mu) + 2.2*pow(max(mu,0.),10.)*.6;
      for (int i=0;i<40;i++){ vec3 p = e*(t0+ds*(float(i)+j)); float dn = cloud(p,true); if (dn<=0.) continue;
        float od = cloud(p+uSun*70.,true)*90. + cloud(p+uSun*200.,false)*170. + cloud(p+uSun*430.,false)*280.; float h = (p.y-C0)/(C1-C0);
        vec3 S = sunT*(.95*exp(-od*.010)+.42*exp(-od*.0020))*ph + mix(amb,vec3(dot(amb,vec3(.3,.6,.1))),.55*day)*mix(1.0,2.0,h) + .03*uDay*mix(.5,1.,h);
        float a = 1.-exp(-dn*min(ds,260.)*.014); L += T*a*S; hit += T*a*(t0+ds*float(i)); T *= 1.-a; if (T<.02) break; }
      float al = 1.-T; if (al > .001) { float air = exp(-hit/al/26000.); c = mix(c, L/al, al*air*smoothstep(.012,.05,y)); } }
    if (uStorm > .001) {                                             // rain clouds: one low grey ceiling with darker, torn undersides, and pale veils of rain near the horizon
      vec2 q = e.xz/(e.y+.16); float n = ns(vec3(q*1.3,2.))*.5+ns(vec3(q*2.9+4.,5.))*.27+ns(vec3(q*6.3,9.))*.15+ns(vec3(q*13.7,1.))*.08, veil = exp(-e.y*9.);
      vec3 g = mix(vec3(.40,.45,.50)*mix(.52,1.28,smoothstep(.25,.75,n)), vec3(.56,.62,.66)*(.92+.16*ns(vec3(d.x*7.,d.z*7.,3.))), veil)*uDay; c = mix(c, g, uStorm); }
    c += vec3(.0070,.0112,.0200)*(.55+.45*e.y);                       // moonlit night: dark blue, but you can still see where you are going
    c = mix(c, vec3(.008,.028,.038)*uDay, smoothstep(0.,-.06,y));
    gl_FragColor = vec4(c,1.);
  }`;

// The same atmosphere on the CPU, used for the colour of direct sunlight and of the light coming from the sky.
const RE = 6371e3, RA = 6471e3, BR = [5.8e-6, 13.5e-6, 33.1e-6], BO = [1.1e-6, 3.2e-6, .14e-6], BM = 4e-6;
const exit = (o, d) => { const b = o.dot(d); return -b + Math.sqrt(Math.max(0, b * b - o.dot(o) + RA * RA)); };
function depth(o, d, n, out) { const s = exit(o, d) / n, p = new THREE.Vector3(); out[0] = out[1] = 0; for (let i = 0; i < n; i++) { const h = Math.max(-15000, p.copy(d).multiplyScalar(s * (i + .5)).add(o).length() - RE); out[0] += Math.exp(-h / 8000) * s; out[1] += Math.exp(-h / 1200) * s; } return out; }
const tr = (r, m) => BR.map((b, i) => Math.exp(-((b + BO[i]) * r + BM * 1.1 * m)));
function skyLight(sun) {                                                // average light from the whole sky dome
  const o = new THREE.Vector3(0, RE + 20, 0), d = new THREE.Vector3(), p = new THREE.Vector3(), q = [0, 0], c = [0, 0, 0]; let W = 0;
  for (const y of [.12, .4, .75]) for (let k = 0; k < 6; k++) {
    const r = Math.sqrt(1 - y * y), a = k * Math.PI / 3 + .3; d.set(r * Math.cos(a), y, r * Math.sin(a)); W += y;
    const s = exit(o, d) / 12, mu = d.dot(sun), pr = .0597 * (1 + mu * mu) + .03, pm = .1194 * .3916 * (1 + mu * mu) / (2.6084 * Math.pow(1.6084 - 1.56 * mu, 1.5)); let R = 0, M = 0;
    for (let i = 0; i < 12; i++) {
      p.copy(d).multiplyScalar(s * (i + .5)).add(o); const h = p.length() - RE, a1 = Math.exp(-h / 8000) * s, a2 = Math.exp(-h / 1200) * s; R += a1; M += a2; depth(p, sun, 6, q); const t = tr(R + q[0], M + q[1]);
      for (let j = 0; j < 3; j++) c[j] += 20 * t[j] * (a1 * BR[j] * pr + a2 * BM * pm) * y;
    }
  }
  return c.map(x => x / W);
}
const lum = c => c[0] * .21 + c[1] * .72 + c[2] * .07;

/** hours (0-24) -> sun direction, for a late-summer day in the Florida Keys (25 degrees north). The sun sets ahead of the boat's starting heading. */
export function sunAt(hours, out = SUN) {
  const H = (hours - 12) * Math.PI / 12, la = 25 * Math.PI / 180, de = 14 * Math.PI / 180;
  const y = Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(H), w = Math.cos(de) * Math.sin(H), s = Math.cos(la) * Math.sin(de) * -1 + Math.sin(la) * Math.cos(de) * Math.cos(H);
  const a = Math.atan2(w, s) + THREE.MathUtils.degToRad(96), r = Math.sqrt(1 - y * y); return out.set(r * Math.sin(a), y, r * Math.cos(a));
}

export function createSky(renderer, hours) {
  sunAt(hours); const uDay = { value: 1 }, uStorm = { value: 0 }, sunC = new THREE.Color(), amb = new THREE.Color();
  const box = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { uSun: { value: SUN }, uDay, uStorm },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: FRAG }));
  // a small sky while the slider is moving, the sharp one as soon as it stops
  const mk = n => { const t = new THREE.WebGLCubeRenderTarget(n, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); return { rt: t, cam: new THREE.CubeCamera(.1, 100, t) }; }, big = mk(1024), small = mk(384), tSky = { value: big.rt.texture };
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer); s.add(box); let env = null;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { tSky, uSun: { value: SUN }, uSunC: { value: sunC } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position = p.xyww; gl_Position.z *= .999999; }',
    // near the horizon air bends light: the sun's disc is squashed and its lower edge is redder than its upper edge
    fragmentShader: `uniform samplerCube tSky; uniform vec3 uSun, uSunC; varying vec3 vD; void main(){ vec3 d = normalize(vD); vec3 c = textureLod(tSky, vec3(d.x,max(d.y,.002),d.z), 0.).rgb;
      float low = 1.-smoothstep(0.,.16,uSun.y), dy = d.y-uSun.y; vec3 q = normalize(vec3(d.x,uSun.y+dy*(1.+.28*low),d.z)); float r = length(q-uSun), t = clamp(dy/.018+.5,0.,1.);
      vec3 disc = uSunC*mix(vec3(1), mix(vec3(1.,.55,.30), vec3(1.,1.05,1.25), t), low); float m = max(dot(d,uSun),0.);
      c += disc*(smoothstep(.0105,.0088,r)*mix(8.,3.2,low) + pow(m,1800.)*.23); gl_FragColor = vec4(c,1.); }` }));
  dome.frustumCulled = false; dome.renderOrder = 3;
  // brightness scale chosen so 16:45 matches the look the game was tuned for
  const REF = sunAt(16.75, new THREE.Vector3()), eye = new THREE.Vector3(0, RE + 20, 0), light = d => tr(...depth(eye, d, 24, [0, 0])); const a0 = skyLight(REF), kS = 4.25 / lum(light(REF)), kA = .387 / lum(a0);
  const sky = {
    dome, tSky, env: null, sunC, amb, exposure: 1, storm: 0,               // storm: 0 fair, 1 covered with rain clouds
    setTime(h, quick = false) {
      sunAt(h); const up = THREE.MathUtils.smoothstep(SUN.y, -.012, .012), t = light(SUN), a = skyLight(SUN).map(x => x * kA);
      sunC.setRGB(...t.map(x => x * kS * up)); amb.setRGB(a[0] + .003, a[1] + .0045, a[2] + .008); uDay.value = lum(a) / .387; const S = uStorm.value = sky.storm, l = lum(a); sunC.multiplyScalar(1 - .955 * S); amb.lerp(new THREE.Color(l * 1.12, l * 1.24, l * 1.34), S); amb.r += .012; amb.g += .019; amb.b += .031;      // rain clouds block the sun and spread its light over the whole sky
      sky.exposure = THREE.MathUtils.clamp(Math.pow(.387 / (lum(a) + .004), .55), .62, 5);                       // eyes adapt as it gets dark
      const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; const c = quick ? small : big; c.cam.update(renderer, s); tSky.value = c.rt.texture; env?.dispose(); env = pm.fromCubemap(c.rt.texture); renderer.toneMapping = tm; sky.env = env.texture;
    },
  };
  sky.setTime(hours); return sky;
}
