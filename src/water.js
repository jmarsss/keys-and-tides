// The visible water: an endless surface built from nested grids that follow the camera (a geometry clipmap),
// displaced by the ocean + wake simulations and shaded with Fresnel reflection, sun glitter, foam and a real sandy bottom.
import * as THREE from 'three';
import { SUN } from './sky.js';
import { WAKE_L, FAR_L } from './wake.js';
import { LAND, SAND } from './shore.js';

const M = 128, LEVELS = 10, S0 = .13, WEDGES = 64, TAU = Math.PI * 2;

const tex = f => { const t = new THREE.TextureLoader().load('assets/' + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 2; return t; };   // made by tools/make_web_textures.py
/** Florida waters. abs, sca: light absorbed / scattered per metre (red, green, blue). bed: how deep compared with the Keys depth map, small bumps, seagrass. */
export const WATERS = [
  { name: 'Keys', abs: [.56, .058, .051], sca: [.006, .027, .032], bed: [1, 1.3, .25] },
  { name: 'Inshore', abs: [.42, .13, .22], sca: [.035, .075, .050], bed: [.55, .8, .62] },
  { name: 'Deep blue', abs: [.36, .048, .018], sca: [.0016, .0046, .0100], bed: [12, 4, 0] },
];

const VERT = `
  uniform float uS; uniform vec2 uO, uCam; uniform sampler2D tDisp[2], tWake, tFarS; uniform float uL[3]; uniform vec2 uWakeC, uFarC;
  uniform mat4 uReflM; varying vec2 vP; varying vec3 vW; varying vec4 vR, vC; varying float vH, vDm; uniform float uTime; ${LAND}
  vec3 oc(sampler2D t, float L, vec2 p, float s){ return textureLod(t, p/L+.5/256., max(0.,log2(s/(L/256.)))).xyz; }
  void main(){
    vec2 g = position.xz, p = uO+g*uS; vec2 a = abs(p-uCam)/(uS*${(M / 2).toFixed(1)}); float m = clamp((max(a.x,a.y)-.70)/.25,0.,1.);
    p -= fract(g*.5)*2.*uS*m; float s = uS*(1.+m);
    vec3 d = oc(tDisp[0],uL[0],p,s) + oc(tDisp[1],uL[1],p,s);
    vec4 lg = land(p); vDm = landDamp(lg,p); d *= vDm; vec4 sf = vec4(0.);
    if (lg.g > .001 && uSurf > 0.) { sf = surf(p,lg,uTime); d.y += sf.x; vec2 gd = vec2(land(p+vec2(1.5,0)).a-land(p-vec2(1.5,0)).a, land(p+vec2(0,1.5)).a-land(p-vec2(0,1.5)).a); d.xz += gd/max(length(gd),.01)*sf.w*sf.w*max(sf.x,0.)*(.35+1.5*sf.z); }   // the crest leans toward the beach as it breaks
    vec3 w = vec3(p.x,0.,p.y)+d; vec2 q = abs(w.xz-uWakeC);
    if (max(q.x,q.y) < ${(WAKE_L / 2).toFixed(1)}) w += textureLod(tWake, w.xz/${WAKE_L.toFixed(1)}, max(0.,log2(s/${(WAKE_L / 512).toFixed(4)}))).xyz*vDm*(1.-smoothstep(${(WAKE_L * .40).toFixed(1)},${(WAKE_L * .49).toFixed(1)},max(q.x,q.y)));
    vec2 q2 = abs(w.xz-uFarC); if (max(q2.x,q2.y) < ${(FAR_L / 2).toFixed(1)}) w.y += textureLod(tFarS, w.xz/${FAR_L.toFixed(1)}, max(0.,log2(s/${(FAR_L / 1024).toFixed(4)}))).w*vDm*smoothstep(${(WAKE_L * .37).toFixed(1)},${(WAKE_L * .47).toFixed(1)},max(q.x,q.y));   // farther back the coarse version takes over
    vP = p; vW = w; vH = d.y; vR = uReflM*vec4(w,1.); gl_Position = vC = projectionMatrix*viewMatrix*vec4(w,1.);
  }`;
const FRAG = `
  uniform sampler2D tDisp[2], tSlope[3], tWake, tWakeS, tFoam, tFarS, tRefl, tRefr, tRefrD; uniform samplerCube tSky;
  uniform float uL[3], uVar[3]; uniform vec2 uWakeC, uFarC; uniform vec3 uSun, uSunC, uAmb, uBoat; uniform vec3 uAbs, uSca, uBed; uniform vec2 uFwd, uNF; uniform float uTime, uBS;
  varying vec2 vP; varying vec3 vW; varying vec4 vR, vC; varying float vH, vDm; ${LAND} ${SAND}
  vec4 bedT(vec2 u){ return texture(tSand,vec3(u.x,1.-u.y,5.)); }
  // The same picture, but the blur level is worked out once per pixel instead of on every look-up: on a laptop this is several times cheaper. k = log2 of how many metres the picture covers.
  // soft: 1 when looking down through the moving surface, which hides the finest detail anyway
  float still = 1.;                                                       // how clearly fine patterns on the bottom show: moving water bends them out of recognition
  float gLod = 0.; void footprint(vec2 p, float soft){ gLod = soft+.25*log2(max(dot(dFdx(p),dFdx(p))*dot(dFdy(p),dFdy(p)),1e-14))+10.3; }
  void scatter(vec2 p){ float a = gLod; footprint(p,0.); gLod = clamp(gLod,a,a+5.); }                       // waves bend neighbouring lines of sight apart: they land further from each other, so less detail is needed
  vec4 bedL(vec2 u, float k){ return textureLod(tSand,vec3(u.x,1.-u.y,5.),max(gLod-k,0.)); }
  float lin(float z){ return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); }
  float bedY(vec2 p){ vec4 g = land(p); if (g.g > .999) return g.r; return mix(-max(.7, uBed.x*deepMap(p)-uBed.y*(textureLod(tSand,vec3(p.y/93.+.31,1.-(p.x/93.+.31),5.),1.).r-.565)*.6), g.r, g.g); }
  // rings where raindrops hit: every cell holds one drop at a time, each time in a new spot
  vec2 rh(vec2 p){ vec3 q = fract(p.xyx*vec3(.1031,.1030,.0973)); q += dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
  vec2 ring(vec2 p, float cell, float speed, float px){ vec2 c = floor(p/cell), h = rh(c); float t = uTime*speed+h.x*9., n = floor(t); t -= n; vec2 o = rh(c+n*17.3), d = (p/cell-c-.5-(o-.5)*.5)*cell; float r = length(d)+1e-4, R = t*cell*.34, w = cell*.05+px*.6, x = (r-R)/w; return d/r*x*exp(-x*x)*(1.-t)*(1.-t)*step(o.x*.99,uRain); }
  // is the boat between this point and the light? follows the ray up through slices of the real hull outline
  float shade(vec3 p, vec3 sd, float soft){
    vec3 q = (p-uBoat)/uBS; float reach = 4.5+soft+max(.9-q.y,0.)/max(sd.y,.03); if (dot(q.xz,q.xz) > reach*reach) return 1.;   // too far from the boat to be in its shadow
    vec3 o = vec3(-q.x*uFwd.y+q.z*uFwd.x, q.y, -dot(q.xz,uFwd)), l = vec3(-sd.x*uFwd.y+sd.z*uFwd.x, max(sd.y,.03), -dot(sd.xz,uFwd)); float k = 0.;
    for (int i=0;i<4;i++) { float y = .06+.24*float(i); if (y < o.y) continue; vec2 h = o.xz+l.xz/l.y*(y-o.y); float u = clamp(((2.8-h.y)/6.-.35)/.65,0.,1.), w = 1.16*(1.-pow(u,2.6))*(.84+.16*float(i)/3.);
      k = max(k, smoothstep(soft,-soft,abs(h.x)-w)*smoothstep(soft,-soft,h.y-2.8)*smoothstep(soft,-soft,-3.2-h.y)); }
    return 1.-k; }
  // colour of the bottom at p: sand and seagrass, lit by sunlight that the waves above gather and spread
  vec3 seabed(vec2 p, float d, float dist){
    float near = 1.-smoothstep(18.,70.,dist), r1 = bedL(p/4.6,2.20).b, r2 = bedL(p.yx/1.9+.4,0.93).g, r3a = bedL(p.yx/37.+.1,5.21).g;
    float g = bedL(p/140.,7.13).g*.62 + bedL(p.yx/23.+.2,4.52).g*.30 + mix(.5,bedL(p/3.1,1.63).g,near)*.08, th = mix(.80,.30,uBed.z), fine = mix(.5,bedL(p/.9,-0.15).g,near), clump = bedL(p.yx/6.3+.6,2.66).g,
      grass = clamp(smoothstep(th-.075,th+.10,g)*1.7-(fine*.55+clump*.45)*.75,0.,1.)*smoothstep(.7,1.5,d)*(1.-smoothstep(5.,9.,d))*mix(1.,.62,smoothstep(20.,170.,dist));   // turtle grass thins out into bare sand; far off, the water between washes it out
    vec3 col = mix(mix(vec3(.52,.47,.38),vec3(.68,.63,.54),r1*.6+r2*.4), mix(vec3(.055,.080,.030),vec3(.155,.190,.070),fine), grass*.90); col *= mix(vec3(.30,.258,.215), vec3(1.), smoothstep(-.12,1.5,d));   // wet sand is darker
    float bare = 1.-grass; vec3 l = -refract(-uSun, vec3(0,1,0), .75);
    if (dist < 110. && bare > .05) {                                    // ripples in the sand, in patches, with dark bits gathered in the troughs; grains and shells close by
      float fade = 1.-smoothstep(45.,110.,dist), lod = max(log2(max(dist*.42,1.)),gLod-1.2), k = (.35+.65*smoothstep(.40,.60,r3a))*smoothstep(.10,.55,d)*(1.-smoothstep(5.,11.,d))*fade*bare*still; if (k > .01) { vec2 q = p+vec2(r3a,bedL(p/29.+.7,4.86).r)*1.9;
      vec4 rp = textureLod(tSand,vec3((mat2(.86,.51,-.51,.86)*q)/2.6,2.),lod); col *= mix(1.,clamp(1.-dot(slopeOf(rp,1.),l.xz/l.y)*1.15,.5,1.5)*(.80+.40*rp.b),k); }
      if (dist < 22.) { float nr = 1.-smoothstep(9.,22.,dist); vec4 gr = textureLod(tSand,vec3(p/.40,0.),lod+2.4), sh = textureLod(tSand,vec3(p/1.6,3.),lod+.6); col *= 1.+(gr.b-.5)*1.5*nr*bare; col = mix(col, vec3(.70,.64,.55)*(.4+.8*sh.b)*mix(.55,1.,smoothstep(0.,1.,d)), smoothstep(.72,.80,sh.g)*nr*bare*.8); }
    }
    float cau = 1.;
    if (near > .01 && d < 12.) {
      vec2 q = p + l.xz/l.y*d; float k = .25*d, h1 = .29, h2 = .10, lod = 2.+.35*d, lod1 = max(gLod-2.-log2(uL[1]),0.);
      #define S1(o) textureLod(tSlope[1],(q+o)/uL[1],lod1).xy
      #define S2(o) textureLod(tSlope[2],(q+o)/uL[2],lod).xy
      vec2 dx = (S1(vec2(h1,0))-S1(vec2(-h1,0)))/(2.*h1) + (S2(vec2(h2,0))-S2(vec2(-h2,0)))/(2.*h2), dy = (S1(vec2(0,h1))-S1(vec2(0,-h1)))/(2.*h1) + (S2(vec2(0,h2))-S2(vec2(0,-h2)))/(2.*h2);
      float J = (1.+k*dx.x)*(1.+k*dy.y)-k*k*dx.y*dy.x; cau = mix(1., clamp(.25+.70/(abs(J)+.18),.4,2.7), near*.9);
    }
    return col*(uAmb*.80*exp(-uAbs*d*1.2) + uSunC*.40*l.y*step(.0,uSun.y)*exp(-uAbs*d/l.y)*cau*mix(.12,1.,shade(vec3(p.x,-d,p.y),l,.03+.02*d)*landShade(vec3(p.x,-d,p.y))));
  }
  void main(){
    vec3 E = cameraPosition-vW; float dist = length(E); vec3 V = E/dist;
    float px = sqrt(length(dFdx(vP))*length(dFdy(vP))); footprint(vP,1.);
    vec4 s = vec4(0); float lost = .00035;
    // slopes from every wave cascade; what is too small to see at this distance becomes roughness instead
    #define C(i) s += texture2D(tSlope[i], vP/uL[i]+.5/256.); lost += uVar[i]*smoothstep(0.,6.,log2(max(px*256./uL[i],1e-4)));
    C(0) float tall = texture2D(tDisp[0],vP/uL[0]+.5/256.).y*vDm*vDm; vec2 along = clamp(tall*s.xy*.30,-3.,3.);   // measured along a steep face there is more water than seen from above: this shifts the pictures so they do not stretch on it
    C(1) vec2 gP = vP+along;
    float gust = mix(.55,1.40,smoothstep(.36,.64,bedT(vP/71.+uTime*vec2(-.010,.007)).g*.6+bedT(vP.yx/19.+uTime*vec2(.012,-.018)).r*.4)); { vec4 s0 = s; float l0 = lost; s = vec4(0.); lost = 0.; s += texture2D(tSlope[2], gP/uL[2]+.5/256.); lost += uVar[2]*smoothstep(0.,6.,log2(max(px*256./uL[2],1e-4)));          // gusts darken the water in moving patches
      vec2 fq = mat2(.75,.66,-.66,.75)*gP*1.9; s.xy += (texture2D(tSlope[2],fq/uL[2]).xy*mat2(.75,.66,-.66,.75))*.45*(1.-smoothstep(8.,40.,dist)); s = s0+s*gust; lost = l0+lost*gust*gust; }
    vec2 wq = abs(vW.xz-uWakeC); float inW = 1.-smoothstep(${(WAKE_L * .40).toFixed(1)},${(WAKE_L * .49).toFixed(1)},max(wq.x,wq.y)); vec2 wuv = vW.xz/${WAKE_L.toFixed(1)};
    vec4 ws = texture2D(tWakeS,wuv)*inW, wf = max(texture2D(tFoam,wuv),0.)*inW; { vec2 q2 = abs(vW.xz-uFarC); float inF = smoothstep(${(WAKE_L * .37).toFixed(1)},${(WAKE_L * .47).toFixed(1)},max(wq.x,wq.y))*(1.-smoothstep(${(FAR_L * .36).toFixed(1)},${(FAR_L * .46).toFixed(1)},max(q2.x,q2.y))); if (inF > .001) { vec4 fr = texture2D(tFarS,vW.xz/${FAR_L.toFixed(1)}); s.xy += fr.xy*inF; wf.g += max(fr.z,0.)*inF; } } s += ws; s *= max(vDm,.16); float bed0 = bedY(vW.xz), dep = vW.y-bed0; vec4 lg = land(vP); float onLand = lg.g; vec4 sf = vec4(0.);
    if (onLand > .001 && lg.a > -55. && lg.b < .98) { sf = surf(vP,lg,uTime); float e = max(.10,px); vec4 gx = land(vP+vec2(1,0))-lg, gz = land(vP+vec2(0,1))-lg; vec2 dr = vec2(gx.r,gz.r), ds = lg.r > -.02 ? -dr*4. : -vec2(gx.a,gz.a); ds /= max(length(ds),.2); along += ds*max(sf.x,0.)*.9; s.xy += ds*clamp((surf(vP,lg+vec4(dot(dr,ds)*e,0.,0.,lg.r > -.02 ? 0. : -e),uTime).x-sf.x)/e,-1.8,1.8); }   // slope of the beach waves, straight out from the shore
    if (uRain > .01) { float nr = 1.-smoothstep(7.,26.,dist); if (nr > .01) s.xy += (ring(vP,.23,2.3,px)+ring(mat2(.8,.6,-.6,.8)*vP+3.7,.34,1.9,px)+ring(mat2(.6,-.8,.8,.6)*vP+9.1,.15,2.9,px)*.7)*nr*1.7; lost += uRain*.0055*(1.-.7*nr); }     // too far off to see the rings, they only make the water dull
    float caps = texture2D(tDisp[0],vP/uL[0]+.5/256.).a + texture2D(tDisp[1],vP/uL[1]+.5/256.).a*.8;
    vec3 N = normalize(vec3(-s.x/max(1.+s.z,.35), 1., -s.y/max(1.+s.w,.35)));
    if (dot(N,V) < .02) N = normalize(N + V*(.02-dot(N,V)));
    // foam coverage
    vec2 fp = vW.xz+along+s.xy*.06, fx = dFdx(fp), fy = dFdy(fp); vec4 pa = vec4(.5), pb = vec4(.5);
    float far = smoothstep(25.,180.,dist), cov = clamp(wf.r*.80+wf.g*.55+caps*.62*vDm,0.,1.); cov = max(cov, sf.y*(.55+.75*bedT(vW.xz/2.7).g));
    float rows = smoothstep(.24,.55,uSurf)*(1.-smoothstep(120.,600.,dist)); if (rows > .01) { vec2 wd = vec2(dot(gP,vec2(.825,-.565)),dot(gP,vec2(.565,.825))); wd.x *= 1.+1.6*smoothstep(2.,6.,uSea.z); cov = max(cov, rows*vDm*(.10+.34*smoothstep(.50,.74,bedT(vec2(wd.x/90.,wd.y/11.)).g*.6+bedT(vec2(wd.y/4.3,wd.x/47.)).r*.4))); }   // strong wind combs the old foam into streaks
    float shoal = smoothstep(2.,6.,uSea.z)*smoothstep(.10,.0,abs(vDm-.20)-.16)*(1.-smoothstep(200.,900.,dist)); if (shoal > .01) cov = max(cov, shoal*(.20+.55*smoothstep(-.1,1.1,vH))*(.35+1.1*smoothstep(.36,.66,bedT(gP/13.).g*.55+bedT(gP.yx/37.+.3).r*.45)));   // storm waves tripping over the shallows: churned white water
    if (cov > .015) { pa = textureGrad(tSand, vec3(fp/1.55,4.), fx/1.55, fy/1.55); pb = textureGrad(tSand, vec3(fp.yx/6.1+.37,4.), fx.yx/6.1, fy.yx/6.1); }   // no foam here: nothing to look up
    float pt = mix(pb.r*.62+pa.r*.38,.5,far*.7), sw = mix(.07,.45,clamp(cov*.7+far*.5,0.,1.)), th0 = 1.-cov;
    float foam = smoothstep(th0-sw*.35,th0+sw,pt*.94+.03)*smoothstep(.015,.14,cov); foam *= mix(.62+.38*pa.g,1.,clamp(wf.r*.8,0.,1.));
    lost += foam*.06;
    float sg = sqrt(lost), NoV = clamp(dot(N,V),.001,1.);
    float F = .02+.98*pow(1.-NoV, 5.*exp(-2.69*sg))/(1.+22.7*pow(sg,1.5));
    // reflections: sky, plus the mirrored boat
    vec3 R = reflect(-V,N); R.y = abs(R.y); R = normalize(R+vec3(0,sg*1.5,0));
    vec3 refl = textureLod(tSky, R, clamp(log2(sg*600.),0.,7.)).rgb;
    vec2 ruv = vR.xy/vR.w + N.xz*vec2(.30,.48)*min(1.,6./dist); vec4 br = texture2D(tRefl, ruv, 2.6);
    refl = mix(refl, br.rgb/max(br.a,.01), clamp(br.a,0.,1.)*step(0.,ruv.x)*step(ruv.x,1.)*step(ruv.y,1.));
    // soft boat shadow: does the ray toward the sun hit the boat?
    float sh = shade(vW, uSun, .06)*landShade(vW);
    // sun glitter (Beckmann distribution of facets)
    vec3 H = normalize(V+uSun); float c2 = max(H.y*0.+dot(N,H),.001); c2 *= c2; float m2 = lost*1.1+.0004, D = exp(-(1.-c2)/(c2*m2))/(PI*m2*c2*c2);
    float NoL = max(dot(N,uSun),0.), Fh = .02+.98*pow(1.-clamp(dot(V,H),0.,1.),5.);
    vec3 spec = uSunC*.65*min(Fh*D/(4.*max(NoV,.08))*step(.0001,NoL), 90.)*sh*(1.-foam);
    // look down through the surface: bend the view ray, find the bottom, and fade it by what the water in between absorbs
    float cl = clamp(wf.b*.8+caps*.2+max(sf.y-.45,0.)*.9,0.,1.); vec3 Nr = normalize(mix(vec3(0,1,0),N,.6)), T = refract(-V,Nr,.75); T.y = min(T.y,-.25);
    float bd = max(.02, dep); vec2 bp = vW.xz-T.xz/T.y*bd; bd = max(.02, vW.y-bedY(bp)); bp = vW.xz-T.xz/T.y*bd; float path = bd/-T.y; scatter(bp); still = exp(-bd*bd*(uVar[1]+uVar[2])*14.);     // the sand ripples would turn into swirly lines under waves
    vec3 irr = uAmb*.95 + uSunC*.40*max(uSun.y,0.), ext = uAbs+uSca, trn = exp(-ext*path);
    vec3 deep = uSca/ext*irr*.36, body = deep*(1.-trn)*mix(.55,1.,sh); if (max(trn.g,trn.b) > .01) body += seabed(bp, bd, dist)*trn*mix(vec3(1.),vec3(.34,.31,.25),lg.b*onLand*smoothstep(-9.,-.5,lg.a));   // dark mud and roots in front of the mangroves

    float thin = max(0.,vH+.25)*pow(max(dot(uSun,-V)*.5+.5,0.),3.)*pow(max(.7-.5*dot(uSun,N),0.),2.); body += (uSca/ext*vec3(.4,1.,1.))*uSunC*.44*thin;
    body = mix(body, mix(vec3(.20,.56,.56),vec3(.46,.72,.72),cl)*irr*.60, cl*cl*.8);          // rising bubbles make the water milky
    // the hull seen through the water
    vec2 suv = vC.xy/vC.w*.5+.5; vec2 off = N.xz*.07*min(1.,5./dist); float zw = lin(gl_FragCoord.z);
    vec4 rf = texture2D(tRefr,suv+off); float th = 0., mark = 0.; if (rf.a > .0) { th = lin(texture2D(tRefrD,suv+off).r)-zw; if (th < 0.) { rf = texture2D(tRefr,suv); th = lin(texture2D(tRefrD,suv).r)-zw; } }
    rf.a = min(rf.a,1.); float ma = texture2D(tRefr,suv).a; if (ma > 1. && lin(texture2D(tRefrD,suv).r) > zw) mark = min(ma-1.,.5);   // a highlighted fish: looked up straight, so ripples do not bend its outline
    if (rf.a > .3 && th > 0.) { vec3 tr = exp(-th*ext*1.8); body = mix(body, rf.rgb/rf.a*.8*tr+deep*(1.-tr), clamp(rf.a,0.,1.)*(1.-cl*.8)*exp(-th*.25)); }
    vec3 col = mix(body, refl, F*(1.-foam*.9)) + spec;
    vec3 Nf = normalize(N+vec3(pa.b-.5,0.,pb.b-.5)*vec3(2.0)*(1.-far*.8));
    vec3 fc = mix(vec3(.66,.73,.75),vec3(.90,.92,.92),clamp(wf.r+sf.y*1.3+.35*pa.g,0.,1.))*(uAmb*.95 + uSunC*max(dot(Nf,uSun),0.)*.40*mix(.30,1.,sh) + uSunC*.02)*.84*mix(1.,mix(.66,1.06,pa.r*.5+pb.r*.5),1.-far);
    col = mix(col, fc, foam*.94);
    // aerial haze toward the horizon
    vec3 hz = textureLod(tSky, normalize(vec3(-V.x,.015,-V.z)), 3.).rgb; col = mix(col, hz, 1.-exp(-pow(dist/9000.*(1.+15.*uRain),1.35)));
    gl_FragColor = vec4(col,1.+mark);
  }`;

// Shading the water is by far the most expensive part of the picture. So its colours are worked out in a smaller picture of their own (Water.shade), and this puts them
// on the full-size surface: every wave crest, and every edge where water meets the boat or the beach, stays as sharp as the screen.
const SKIN = `
  uniform sampler2D tLow, tRefr, tRefrD; uniform vec2 uNF; uniform float uMarks; varying vec4 vC; varying vec2 vP; varying vec3 vW; varying vec4 vR; varying float vH, vDm;
  void main(){
    vec2 u = vC.xy/vC.w*.5+.5, e = 1./vec2(textureSize(tLow,0)); vec3 c = textureLod(tLow,u,0.).rgb, a = textureLod(tLow,u+vec2(e.x,0.),0.).rgb, b = textureLod(tLow,u-vec2(e.x,0.),0.).rgb, d = textureLod(tLow,u+vec2(0.,e.y),0.).rgb, f = textureLod(tLow,u-vec2(0.,e.y),0.).rgb;
    c = clamp(c+(c-(a+b+d+f)*.25)*.85, min(c,min(min(a,b),min(d,f))), max(c,max(max(a,b),max(d,f))));      // brings back the crispness lost by enlarging, without bright or dark outlines
    float m = 0.; if (uMarks > 0.) { float k = texture2D(tRefr,u).a; if (k > 1. && texture2D(tRefrD,u).r > gl_FragCoord.z) m = min(k-1.,.5); }
    gl_FragColor = vec4(c,1.+m); }`;

// ------------------------------------------------------------------ seen from below
export const VEIL = `
  // the glow of the water itself, seen looking along dir, and what distance does to colours down there
  vec3 veil(vec3 dir){ vec3 irr = uAmb*.95+uSunC*.40*max(uSun.y,0.), e = uAbs+uSca; return uSca/e*irr*.62*(.85+.55*dir.y+.5*pow(max(dot(dir,uSun),0.),6.))*exp(min(cameraPosition.y,0.)*.05); }
  vec3 murk(vec3 c, vec3 dir, float d){ return mix(veil(dir), c, exp(-(uAbs+uSca)*d)); }`;
const FN = FRAG.slice(0, FRAG.indexOf('  void main(){')) + VEIL;
const UNDER = `${FN}
  void main(){
    vec3 I = vW-cameraPosition; float dist = length(I); I /= dist; footprint(vW.xz,0.);
    vec4 s = texture2D(tSlope[0],vP/uL[0]+.5/256.)+texture2D(tSlope[1],vP/uL[1]+.5/256.)+texture2D(tSlope[2],vP/uL[2]+.5/256.);
    vec2 wq = abs(vW.xz-uWakeC); float inW = 1.-smoothstep(${(WAKE_L * .40).toFixed(1)},${(WAKE_L * .49).toFixed(1)},max(wq.x,wq.y)); vec2 wuv = vW.xz/${WAKE_L.toFixed(1)}; s += texture2D(tWakeS,wuv)*inW; vec4 wf = max(texture2D(tFoam,wuv),0.)*inW; s *= vDm;
    vec3 N = -normalize(vec3(-s.x/max(1.+s.z,.35),1.,-s.y/max(1.+s.w,.35))); if (dot(N,I) > -.02) N = normalize(N-I*(.02+dot(N,I)));
    // straight up you look out through a round window; outside it the surface is a mirror (total internal reflection)
    vec3 T = refract(I,N,1.333), R = reflect(I,N); float F = 1.; vec3 sky = vec3(0.);
    if (dot(T,T) > .1) { float c = clamp(-dot(T,N),0.,1.); F = .02+.98*pow(1.-c,5.); T.y = max(T.y,.01); sky = textureLod(tSky,normalize(T),1.).rgb + uSunC*min(12.,40.*pow(max(dot(normalize(T),uSun),0.),900.))*landShade(vW)*shade(vW,uSun,.06); }
    R.y = min(R.y,-.04); float bd = max(.05,vW.y-bedY(vW.xz)); vec2 bp = vW.xz+R.xz/-R.y*bd; bd = max(.05,vW.y-bedY(bp)); float path = min(bd/-R.y,80.); bp = vW.xz+R.xz*path; scatter(bp);
    vec3 refl = murk(seabed(bp,bd,dist+path),normalize(R),path), col = mix(sky,refl,F);
    float cov = clamp(wf.r*.8+wf.g*.4,0.,1.), foam = smoothstep(1.-cov,1.35-cov,texture(tSand,vec3(vW.xz/1.55,4.)).r*.94+.03)*smoothstep(.015,.14,cov); vec3 irr = uAmb*.95+uSunC*.40*max(uSun.y,0.);
    col = mix(col, irr*vec3(.40,.52,.54), max(foam*.85,clamp(wf.b*.45,0.,.6)));       // foam and bubbles glow white against the light
    gl_FragColor = vec4(murk(col,I,dist),1.);
  }`;
const BED_VS = `uniform vec2 uAt; varying vec3 vW; void main(){ vec2 p = uAt+position.xz; float y = bedY(p); vW = vec3(p.x, y-.07*smoothstep(-1.55,-1.25,y), p.y); gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.); }`;
const BED_FS = `void main(){ vec3 I = vW-cameraPosition; float dist = length(I); I /= dist; footprint(vW.xz,0.); gl_FragColor = vec4(murk(seabed(vW.xz,max(-vW.y,.05),dist),I,dist),1.); }`;
const TUFT = 26;                                                        // metres around the camera that get real blades of grass
const BLADE_VS = `attribute vec4 aAt; uniform vec2 uAt; varying vec3 vW; varying vec2 vB; void main(){
    vec2 q = uAt+(fract((aAt.xy*${TUFT.toFixed(1)}-uAt)/${TUFT.toFixed(1)}+.5)-.5)*${TUFT.toFixed(1)}; float y = bedY(q), d = -y, th = mix(.80,.30,uBed.z);
    float g = bedT(q/140.).g*.62+bedT(q.yx/23.+.2).g*.30+bedT(q/3.1).g*.08, k = smoothstep(th-.05,th+.08,g)*smoothstep(.7,1.5,d)*(1.-smoothstep(5.,9.,d)), r = length(q-uAt)/${(TUFT / 2).toFixed(1)};
    k = step(aAt.w,k)*(1.-smoothstep(.75,1.,r)); float h = (.20+.22*aAt.w)*k, c = cos(aAt.z*6.283), n = sin(aAt.z*6.283), t = position.y;
    vec2 sway = vec2(.8,-.6)*(.5+.5*sin(uTime*.9+q.x*.35+q.y*.28))*.55+vec2(c,n)*.25; vec3 w = vec3(q.x,y,q.y)+vec3(c,0.,n)*position.x*k+vec3(position.z*n,0.,-position.z*c)+vec3(sway.x,1.-.25*t,sway.y)*vec3(t*t*h,t*h,t*t*h);
    vB = vec2(t,aAt.w); vW = w; gl_Position = projectionMatrix*viewMatrix*vec4(w,1.); if (k < .01) gl_Position = vec4(2.,2.,2.,1.); }`;
const BLADE_FS = `varying vec2 vB; void main(){ vec3 I = vW-cameraPosition; float dist = length(I); I /= dist; float d = max(-vW.y,.05);
    vec3 c = mix(vec3(.05,.075,.02),mix(vec3(.17,.25,.06),vec3(.25,.24,.13),step(.78,fract(vB.y*7.3))),vB.x);      // old tips are pale brown, as in the photos
    vec3 l = c*(uAmb*.80+uSunC*.45*max(uSun.y,0.)*landShade(vW)*shade(vW,uSun,.1))*exp(-uAbs*d*1.2)*(.55+.45*vB.x); gl_FragColor = vec4(murk(l,I,dist),1.); }`;

export class Water {
  constructor(renderer, ocean, wake, sky) {
    this.group = new THREE.Group(); this.dome = sky.dome; const n = M + 1, pos = new Float32Array(n * n * 3);
    for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o += 3) { pos[o] = i - M / 2; pos[o + 2] = j - M / 2; }
    const pa = new THREE.BufferAttribute(pos, 3);
    const index = (hx, hz) => {                                         // hole is where the next finer level sits
      const out = [], q = M / 4;
      for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
        if (hx !== null && i >= q + hx && i < 3 * q + hx && j >= q + hz && j < 3 * q + hz) continue;
        const a = j * n + i; if ((i + j) & 1) out.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); else out.push(a, a + n, a + n + 1, a, a + n + 1, a + 1);
      }
      // sorted by compass direction, like slices of a cake, and stored twice in a row: whatever way you look, the slices in view are one unbroken piece of the list
      const by = Array.from({ length: WEDGES }, () => []), start = [0], X = i => i % n - M / 2, Z = i => Math.floor(i / n) - M / 2;
      for (let k = 0; k < out.length; k += 3) { const [a, b, c] = [out[k], out[k + 1], out[k + 2]], w = Math.floor((Math.atan2(X(a) + X(b) + X(c), Z(a) + Z(b) + Z(c)) / TAU + 1) * WEDGES) % WEDGES; by[w].push(a, b, c); }
      for (let i = 0; i < 2 * WEDGES; i++) start.push(start[i] + by[i % WEDGES].length); const ix = by.flat();
      const g = new THREE.BufferGeometry(); g.setAttribute('position', pa); g.setIndex(ix.concat(ix)); g.start = start; g.setDrawRange(0, ix.length); return g;
    };
    this.full = Array.from({ length: LEVELS }, () => index(null)); this.holes = Array.from({ length: LEVELS }, () => ({})); for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) { const g = index(x, z); for (const h of this.holes) { const c = h[x + ',' + z] = new THREE.BufferGeometry(); c.setAttribute('position', pa); c.setIndex(g.index); c.start = g.start; } }      // every level has its own slice of the same list
    const amb = sky.amb, sun = sky.sunC;
    this.uniforms = { ...ocean.uniforms, ...wake.uniforms, uCam: { value: new THREE.Vector2() }, uReflM: { value: new THREE.Matrix4() },
      tPat: { value: tex('foam.png') }, tBed: { value: tex('seabed.png') }, tSand: { value: null }, uAbs: { value: new THREE.Vector3() }, uSca: { value: new THREE.Vector3() }, uBed: { value: new THREE.Vector3() }, tRefl: { value: null }, tRefr: { value: null }, tRefrD: { value: null }, tSky: sky.tSky,
      uSun: { value: SUN }, uSunC: { value: sun }, uAmb: { value: amb }, uBoat: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector2() }, uBS: { value: 1 }, uNF: { value: new THREE.Vector2() }, uTime: { value: 0 } };
    this.reach = 3; this.setWater(0);
    this.levels = Array.from({ length: LEVELS }, (_, l) => {
      const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, defines: { PI: '3.14159265' }, side: THREE.DoubleSide, uniforms: { ...this.uniforms, uS: { value: S0 * 2 ** l }, uO: { value: new THREE.Vector2() } } });
      const m = new THREE.Mesh(this.full[l], mat); m.frustumCulled = false; m.renderOrder = 2; this.group.add(m); return m;
    });
  }
  /** everything only seen from below: the underside of the surface, the sea bed and its grass. Call once, after all uniforms are in place. */
  makeUnder() {
    this.top = this.levels.map(l => l.material); this.low = this.top.map(m => { const u = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: UNDER, defines: m.defines, side: THREE.DoubleSide }); u.uniforms = m.uniforms; return u; });
    this.tLow = { value: null }; this.uMarks = { value: 0 }; this.skin = this.top.map(m => { m.uniforms.tLow = this.tLow; m.uniforms.uMarks = this.uMarks; const u = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: SKIN, side: THREE.DoubleSide }); u.uniforms = m.uniforms; return u; });
    this.small = new THREE.Scene(); this.twins = this.levels.map((l, i) => { const m = new THREE.Mesh(l.geometry, this.top[i]); m.frustumCulled = false; m.renderOrder = 2; this.small.add(m); return m; }); this.small.add(Object.assign(new THREE.Mesh(this.dome.geometry, this.dome.material), { frustumCulled: false, renderOrder: 3 }));      // the sky fills the rest, so the horizon blends into the right colour
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); this.tLow.value = this.rt.texture;
    const at = this.at = { value: new THREE.Vector2() }, make = (vs, fs, side) => { const m = new THREE.ShaderMaterial({ vertexShader: FN.replace(/varying vec2 vP; varying vec3 vW;.*?;\s*varying float vH, vDm;/s, '').replace(/void footprint.*/, '').replace(/void scatter.*/, '') + vs, fragmentShader: FN.replace(/varying vec2 vP; varying vec3 vW;.*?;\s*varying float vH, vDm;/s, 'varying vec3 vW;') + fs, defines: { PI: '3.14159265' }, side }); m.uniforms = { ...this.top[0].uniforms, uAt: at }; return m; };
    const RI = 152, SE = 96, p = [0, 0, 0], ix = []; for (let i = 0; i < RI; i++) for (let j = 0; j < SE; j++) { const r = .3 * 1.058 ** i, a = j / SE * Math.PI * 2; p.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
    for (let j = 0; j < SE; j++) { const k = (j + 1) % SE; ix.push(0, 1 + k, 1 + j); for (let i = 0; i < RI - 1; i++) { const a = 1 + i * SE + j, b = 1 + i * SE + k; ix.push(a, b, a + SE, b, b + SE, a + SE); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); this.bed = new THREE.Mesh(g, make(BED_VS, BED_FS, THREE.DoubleSide));
    const b = new THREE.InstancedBufferGeometry(), v = [], bi = [], NB = 26000; for (let k = 0; k < 3; k++) { const o = k * 7, z = [-.07, .015, .05][k], X = [.035, -.045, .02][k], H = [.78, 1, .6][k]; for (let s = 0; s < 3; s++) for (const e of [-1, 1]) v.push(e * .006 * (1 - s * .18) + X, s / 3 * H, z); v.push(X, H, z); bi.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4, o + 3, o + 5, o + 4, o + 4, o + 5, o + 6); }
    const A = new Float32Array(NB * 4).map(() => Math.random()); b.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); b.setIndex(bi); b.setAttribute('aAt', new THREE.InstancedBufferAttribute(A, 4)); b.instanceCount = NB; this.grass = new THREE.Mesh(b, make(BLADE_VS, BLADE_FS, THREE.DoubleSide));
    for (const m of [this.bed, this.grass]) { m.frustumCulled = false; m.visible = false; this.group.add(m); }
  }
  /** the small picture with the water's colours. w, h: its size */
  setSize(w, h) { this.rt.setSize(Math.max(4, Math.round(w)), Math.max(4, Math.round(h))); }
  shade(r, cam) { if (this.isUnder !== 'skin') return; const t = r.getRenderTarget(); r.setRenderTarget(this.rt); r.clear(); r.render(this.small, cam); r.setRenderTarget(t); }
  under(on, cam) { if (on) this.at.value.set(cam.position.x, cam.position.z); const k = on ? 'low' : this.full1 ? 'top' : 'skin'; if (k === this.isUnder) return; this.isUnder = k; this.levels.forEach((l, i) => l.material = this[k][i]); this.bed.visible = this.grass.visible = on; }
  /** height of the sea bed, the same sums as bedY() in the shader. land(x, z, c) = the shore's height map */
  bedHeight(x, z, land) {
    const img = this.uniforms.tBed.value.image; if (!this.px && img?.width) { const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }), k = c.getContext('2d', { willReadFrequently: true }); k.drawImage(img, 0, 0); this.px = k.getImageData(0, 0, img.width, img.height); }
    const B = this.uniforms.uBed.value, P = this.px, tx = (u, v) => { if (!P) return .565; const W = P.width, H = P.height, X = ((u % 1 + 1) % 1) * W, Y = (1 - (v % 1 + 1) % 1) * H; return P.data[4 * ((Math.floor(Y) % H) * W + Math.floor(X) % W)] / 255; };
    const deep = -Math.max(.7, B.x * land(x, z, 4) - B.y * (tx(z / 93 + .31, x / 93 + .31) - .565) * .6), g = land(x, z, 1); return deep + (land(x, z, 0) - deep) * g;
  }
  /** big seas get deeper water, eased in over a few seconds */
  deepen(to, dt) { this.deep = (this.deep || 1) + (to - (this.deep || 1)) * (1 - Math.exp(-dt / 1.5)); this.uniforms.uBed.value.x = this.kind.bed[0] * this.deep; }
  setWater(i) { const w = this.kind = WATERS[i], u = this.uniforms; u.uAbs.value.set(...w.abs); u.uSca.value.set(...w.sca); u.uBed.value.set(...w.bed); }
  /** the compass directions the camera can see: [middle, half the width], or null when it looks too steeply down (or up) for that */
  view(cam) {
    const c = this.vc ||= new THREE.Vector3(), d = this.vd ||= new THREE.Vector3(), I = cam.projectionMatrixInverse, W = cam.matrixWorld, dir = (x, y) => d.set(x, y, .5).applyMatrix4(I).transformDirection(W);
    dir(0, 0); if (Math.abs(d.y) > .85) return null; const mid = Math.atan2(d.x, d.z); let half = 0;
    for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) { dir(x, y); if (Math.hypot(d.x, d.z) < .25) return null; const a = Math.atan2(d.x, d.z) - mid; half = Math.max(half, Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))); }
    return half > 1.5 ? null : [mid, half];
  }
  update(cam) {
    const V = this.view(cam);
    this.uniforms.uCam.value.set(cam.position.x, cam.position.z); this.uniforms.uNF.value.set(cam.near, cam.far); let px = 0, pz = 0;
    this.levels.forEach((m, l) => {
      const s = S0 * 2 ** l, x = Math.round(cam.position.x / (2 * s)) * 2 * s, z = Math.round(cam.position.z / (2 * s)) * 2 * s;
      m.material.uniforms.uO.value.set(x, z);
      if (l) m.geometry = this.holes[l][Math.round((px - x) / s) + ',' + Math.round((pz - z) / s)] || this.full[l];
      // the waves carry the surface sideways, so leave room for that: a lot close by, hardly any far away. The two finest squares are right under the camera and are always drawn whole
      const g = m.geometry, S = g.start, inner = S0 * 2 ** l * M / 4, extra = l < 2 ? 9 : (this.reach + 3 * s) / inner, part = V ? V[1] + extra + TAU / WEDGES : 9;
      if (part < 3) { const a = Math.floor(((V[0] - part) / TAU + 2) * WEDGES), b = Math.ceil(((V[0] + part) / TAU + 2) * WEDGES), k = a % WEDGES; g.setDrawRange(S[k], S[k + b - a] - S[k]); } else g.setDrawRange(0, S[WEDGES]);
      if (this.twins) this.twins[l].geometry = m.geometry; px = x; pz = z;
    });
  }
}
