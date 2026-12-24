// Barreling waves. When a big wave on the beach gets too steep, its top is thrown forward, falls in an arc over a hollow, and crashes.
// The water surface itself cannot fold over that far, so the falling lip is a sheet of its own that starts at the crest. The wave it belongs to is worked out exactly as in surf() in shore.js.
import * as THREE from 'three';
import { LAND, PER, plunge } from './shore.js';
const BASE = 16, STEP = .4, ROWS = 20, clamp = THREE.MathUtils.clamp;      // the line along the beach the sheets are measured from: metres from the shore, metres between points
const travel = s => 9.96 * Math.atanh(Math.sqrt(1 - Math.exp(-s / 27) + 1e-5)), NEAR = travel(8);
const COMMON = `const float X0 = ${NEAR.toFixed(4)}, P = ${PER.toFixed(1)};
  float wob(vec2 p){ return .10*sin(p.y*.071+p.x*.043)+.05*sin(p.y*.19-p.x*.11); }`;
// the wave does not break everywhere at the same moment: it peels along the beach, so an open tube runs next to white water
const peel = (run, id) => .24 * Math.sin(run * .13 + id * 2.1) + .07 * Math.sin(run * .9 + id) + .03 * Math.sin(run * 2.7), FALL = .517, THROW = 1.25;   // FALL: seconds to fall, times the root of the height
const LIP = `
  float peel(float run, float id){ return .24*sin(run*.13+id*2.1)+.07*sin(run*.9+id)+.03*sin(run*2.7); }
  // the shape of the sheet, seen from the side, in metres from the crest. v runs from the crest (0) to the edge (1)
  vec2 lip(float v, float b, float H){
    float w = v*1.12-.12, T = ${FALL}*sqrt(H), tt = max(w,0.)*min(b,1.)*T, V = sqrt(9.81*H)*${THROW}, back = min(w,0.)*H*2.2;
    vec2 fly = vec2(V*tt+back, .60*sqrt(H)*tt-4.905*tt*tt+back*.28);                        // thrown: straight on, and down faster and faster
    float th = max(w,0.)*1.5708, k = smoothstep(.98,1.25,b), low = 1.-.55*smoothstep(1.05,1.8,b); vec2 roll = vec2(V*T*(.80+.25*k)*sin(th)+back, -H*low*(1.-cos(th))-H*(1.-low)*w+back*.28);   // landed: a round, tumbling front
    return mix(fly,roll,k); }`;

export class Breakers {
  constructor(shore, water, ocean, spray, seeds) {
    Object.assign(this, { shore, water, ocean, spray }); this.line = this.trace(seeds); const pos = [], nor = [], v = [], ix = []; let run = 0;
    this.line.forEach((q, i) => { q.run = run;
      for (let r = 0; r < ROWS; r++) { pos.push(q.x, r / (ROWS - 1), q.z); nor.push(q.nx, q.nz); v.push(run); } run += STEP;
      const n = this.line[i + 1]; if (n && !n.first) for (let r = 0; r < ROWS - 1; r++) { const a = i * ROWS + r; ix.push(a, a + 1, a + ROWS, a + ROWS, a + 1, a + ROWS + 1); }
    });
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aN', new THREE.Float32BufferAttribute(nor, 2)); g.setAttribute('aRun', new THREE.Float32BufferAttribute(v, 1)); g.setIndex(ix);
    g.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array([0, 1]), 1)); g.instanceCount = 2;      // at most two waves are in the breaking zone at once
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, uniforms: water.levels[0].material.uniforms, vertexShader: `
      attribute vec2 aN; attribute float aRun, aK; uniform highp sampler2DArray tSand; uniform sampler2D tDisp[2]; uniform float uL[3], uTime; varying vec3 vW; varying vec4 vS; varying float vRun, vHide, vId; varying vec3 vT; varying vec2 vA; ${LAND} ${COMMON} ${LIP}
      void main(){
        gl_Position = vec4(2.,2.,2.,1.); vW = vec3(0.); vS = vec4(0.); vRun = aRun; vHide = 0.; vId = 0.; if (uSurf < .3) return;
        float id = floor((uTime+X0)/P+wob(position.xz)-.5)+1.+aK, s = 0.; vec2 p = position.xz; vec4 g = land(p);
        for (int i=0;i<3;i++) { float th = tanh(max(P*(id+.5-wob(p))-uTime,.01)/9.96); s = -27.*log(1.-th*th); g = land(p); p += aN*clamp(-g.a-s,-25.,25.); }
        g = land(p); vec2 pl = plunge(p,g,id); float b = pl.x+peel(aRun,id), H = pl.y; vId = id; if (s > 50. || abs(-g.a-s) > 1. || b < .02 || b > 2. || H < .35 || g.b > .5) vHide = 1.; b = clamp(b,0.,2.); H = max(H,.05);   // hidden pieces keep their place, so nothing gets stretched toward them
        // where the crest is: the same sums as the water surface
        vec3 d = (textureLod(tDisp[0],p/uL[0]+.5/256.,0.).xyz+textureLod(tDisp[1],p/uL[1]+.5/256.,1.).xyz)*landDamp(g,p); vec4 sf = surf(p,g,uTime); d.y += sf.x; d.xz += aN*max(sf.x,0.)*(.35+1.5*sf.z);
        float v = position.y, V = sqrt(9.81*H)*${THROW}, arc = 0., k = smoothstep(1.,1.3,b); vec2 q = lip(v,b,H), a0 = lip(0.,b,H); for (int i=1;i<=6;i++) { vec2 a1 = lip(v*float(i)/6.,b,H); arc += length(a1-a0); a0 = a1; }      // length measured along the sheet, so the foam on it is never stretched
        vec2 t2 = lip(min(v+.03,1.),b,H)-lip(max(v-.03,0.),b,H); t2 /= max(length(t2),1e-4); vec2 u = vec2(aRun,arc-uTime*2.6);
        float n = (textureLod(tSand,vec3(u/3.1,4.),2.).r-.45)*.75+(textureLod(tSand,vec3(u.yx/1.3+.4,4.),2.).r-.45)*.35; q += vec2(-t2.y,t2.x)*n*H*smoothstep(0.,.25,v)*(.05+.30*k);      // lumps of white water
        vW = vec3(p.x,0.,p.y)+d+vec3(aN.x*q.x,q.y,aN.y*q.x); vT = vec3(aN.x*t2.x,t2.y,aN.y*t2.x); vA = aN; vS = vec4(v,b,H,arc); gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.);
      }`, fragmentShader: `
      uniform highp sampler2DArray tSand; uniform samplerCube tSky; uniform vec3 uSun, uSunC, uAmb, uAbs, uSca; uniform float uTime; varying vec3 vW, vT; varying vec2 vA; varying vec4 vS; varying float vRun, vHide, vId;
      float froth(vec2 u){ return texture(tSand,vec3(u/1.7,4.)).r*.55+texture(tSand,vec3(u.yx/.61+.3,4.)).r*.45; }
      void main(){ if (vHide > .001 || abs(vId-floor(vId+.5)) > .0005) discard;      // never bridge two different waves
       
        vec3 V = cameraPosition-vW; float dist = length(V); V /= dist; float v = clamp(vS.x*1.12-.12,0.,1.), b = vS.y, k = smoothstep(1.,1.3,b);
        vec3 Tr = normalize(vec3(-vA.y,0.,vA.x)), Tv = normalize(vT), N = normalize(cross(Tr,Tv)); if (N.y < 0. && k > .5) N = -N;
        vec2 u = vec2(vRun,vS.w-uTime*2.6); float ft = froth(u), e = .05, hu = froth(u+vec2(e,0.))-ft, hv = froth(u+vec2(0.,e))-ft; if (dot(N,V) < 0.) N = -N; N = normalize(N-(Tr*hu+Tv*hv)*mix(.50,1.1,k)*exp(-dist/60.));
        float cov = clamp(.04+.40*smoothstep(.62,1.,v)+.08*smoothstep(.12,.0,v)+k*.95,0.,1.15), foam = smoothstep(1.-cov,1.30-cov,ft*.96+.06);
        float tear = smoothstep(.80,1.03,v)*.80*(1.-.35*k)+smoothstep(1.45,2.,b)*1.15, a = smoothstep(tear-.10,tear+.08,ft+.12)*smoothstep(0.,.10,vS.x)*smoothstep(.35,.55,vS.z)*smoothstep(.02,.12,b); if (a < .02) discard;           // the edge shreds into fingers and drops
        vec3 irr = uAmb*.95+uSunC*.40*max(uSun.y,0.), ext = uAbs+uSca; float thin = mix(.55,.16,v), F = .02+.98*pow(1.-clamp(dot(N,V),0.,1.),5.), glow = pow(max(dot(uSun,-V)*.5+.5,0.),2.);
        vec3 through = textureLod(tSky,normalize(vec3(-V.x,abs(V.y)*.4+.12,-V.z)),4.).rgb, body = mix(uSca/ext*irr*.85, mix(uSca/ext*irr*vec3(.80,.92,.90), through*vec3(.20,.72,.66), smoothstep(-.12,.22,-V.y)), exp(-thin*3.2))+uSca/ext*vec3(.4,1.,1.)*uSunC*(.03+.30*glow*smoothstep(-.25,.15,-V.y))*(1.-v*.4); body *= vec3(1.5,.96,.76);   // light shines through the thin sheet; near the sand the water is greener than out deep
        vec3 H = normalize(V+uSun), col = mix(body, textureLod(tSky,reflect(-V,N)*vec3(1.,sign(reflect(-V,N).y),1.),3.).rgb, min(F,.45)*(1.-smoothstep(.75,1.05,b)))+uSunC*.7*pow(max(dot(N,H),0.),260.);
        vec3 fc = vec3(.90,.92,.92)*(uAmb*.95*(.62+.38*N.y)+uSunC*(.05+.40*max(dot(N,uSun),0.)))*.84*mix(mix(.55,.80,k),1.08,ft); col = mix(col,fc,foam*.95);
        col = mix(col, textureLod(tSky, normalize(vec3(-V.x,.015,-V.z)), 3.).rgb, 1.-exp(-pow(dist/9000.,1.35))); gl_FragColor = vec4(col,a*mix(.90,1.,foam));
      }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; water.group.add(this.mesh);
  }
  /** walks along every sandy beach at a fixed distance from the shore */
  trace(seeds) {
    const S = this.shore, a = (x, z) => S.sample(x, z, 3), out = [], seen = new Set(), key = (x, z) => Math.round(x / 2) + ',' + Math.round(z / 2), grad = (x, z) => { const gx = a(x + 1.5, z) - a(x - 1.5, z), gz = a(x, z + 1.5) - a(x, z - 1.5), l = Math.hypot(gx, gz) || 1; return [gx / l, gz / l]; };
    const settle = (x, z) => { for (let i = 0; i < 4; i++) { const [gx, gz] = grad(x, z), e = clamp(-a(x, z) - BASE, -6, 6); x += gx * e; z += gz * e; } return [x, z]; };
    for (const [cx, cz] of seeds) for (let k = 0; k < 8; k++) {
      let x = cx, z = cz; const ux = Math.cos(k * Math.PI / 4), uz = Math.sin(k * Math.PI / 4); for (let i = 0; i < 400 && a(x, z) > -BASE; i++) { x += ux; z += uz; } [x, z] = settle(x, z); if (seen.has(key(x, z)) || Math.abs(a(x, z) + BASE) > 1) continue; let first = true;
      for (let i = 0; i < 4000; i++) {
        const [gx, gz] = grad(x, z), c = key(x, z), sandy = S.sample(x, z, 2) < .5 && S.sample(x, z, 1) > .5; if (i > 12 && seen.has(c) && c !== this.lastKey) break; seen.add(c); this.lastKey = c;
        if (sandy) { out.push({ x, z, nx: gx, nz: gz, first }); first = false; } else first = true;
        [x, z] = settle(x - gz * STEP, z + gx * STEP); if (!isFinite(x) || Math.abs(a(x, z) + BASE) > 2) break;
      }
    }
    return out;
  }
  /** splashes where the lip lands, drops off its edge, and mist blown back off the crest */
  update(dt, cam) {
    const S = this.shore, H0 = S.uniforms.uSurf.value, t = this.ocean.time, sp = this.spray, o = [0, 0], r = Math.random; if (H0 < .3) return;
    for (let i = this.odd ^= 1; i < this.line.length; i += 2) {
      const q = this.line[i], far = Math.hypot(q.x - cam.x, q.z - cam.z); if (far > 75) continue; const wob = (x, z) => .10 * Math.sin(z * .071 + x * .043) + .05 * Math.sin(z * .19 - x * .11), id0 = Math.floor((t + NEAR) / PER + wob(q.x, q.z) - .5) + 1;
      for (let k = 0; k < 2; k++) {
        let x = q.x, z = q.z, s = 0; const id = id0 + k; for (let n = 0; n < 2; n++) { const th = Math.tanh(Math.max(PER * (id + .5 - wob(x, z)) - t, .01) / 9.96); s = -27 * Math.log(1 - th * th); const e = clamp(-S.sample(x, z, 3) - s, -25, 25); x += q.nx * e; z += q.nz * e; } if (s > 45) continue;
        const [b0, H] = plunge.js(S, x, z, id), b = b0 + peel(q.run, id); if (b0 === 0 || b < .15 || b > 1.9 || H < .38) continue; const thin = far < 35 ? 1 : .5, T = FALL * Math.sqrt(H), V = Math.sqrt(9.81 * H) * THROW, j = (r() - .5) * 1.2, X = x - q.nz * j, Z = z + q.nx * j;
        if (b > .85 && b < 1.3) {                                             // it lands: water is punched up and forward
          const lx = X + q.nx * V * T * (.75 + .5 * r()), lz = Z + q.nz * V * T * (.75 + .5 * r()), y = this.ocean.sample(lx, lz, 0, o, 1)[0] + .05, f = V * (.45 + .75 * r()), up = Math.sqrt(H) * (1.6 + 3.4 * r()), side = (r() - .5) * 1.6;
          if (r() < dt * 9 * thin) sp.add(lx, y, lz, q.nx * f - q.nz * side, up * .8, q.nz * f + q.nx * side, 2, 1.1 + 1.2 * H * r(), .75);
          if (r() < dt * 4 * thin) sp.add(lx, y + .2 * H, lz, q.nx * f * .8, up * .4, q.nz * f * .8, 1, 1.4 + 1.2 * H, .5);
          if (far < 40) for (let n = 0; n < 2; n++) if (r() < dt * 15) sp.add(lx, y, lz, q.nx * f * 1.2 - q.nz * side * 1.6, up * (.8 + .6 * r()), q.nz * f * 1.2 + q.nx * side * 1.6, 0);
        } else if (b >= 1.3) {                                                  // the white front keeps boiling and spitting
          const lx = X + q.nx * V * T * r(), lz = Z + q.nz * V * T * r(), y = this.ocean.sample(lx, lz, 0, o, 1)[0] + .1, up = Math.sqrt(H) * (.8 + 2 * r());
          if (r() < dt * 1.6 * thin) sp.add(lx, y + .2 * H, lz, q.nx * V * .5, up * .4, q.nz * V * .5, 1, 1.1 + .8 * H, .4); if (r() < dt * 2.5 * thin) sp.add(lx, y, lz, q.nx * V * .6, up, q.nz * V * .6, 2, .8 + H * r(), .7); if (far < 40 && r() < dt * 9) sp.add(lx, y, lz, q.nx * V * .7 + (r() - .5), up * 1.3, q.nz * V * .7 + (r() - .5), 0);
        } else if (b < .85) {
          const tt = b * T * (.6 + .4 * r()), y = this.ocean.sample(x, z, 0, o, 1)[0]; if (far < 40 && r() < dt * 7) sp.add(X + q.nx * V * tt, y - 4.9 * tt * tt, Z + q.nz * V * tt, q.nx * V, -9.81 * tt, q.nz * V, 0);          // drops torn off the falling edge
          if (r() < dt * .7 * thin) sp.add(X, y + .05, Z, -q.nx * 1.5, 1.2 + r(), -q.nz * 1.5, 1, 1.5 + H, .45);                                                                             // spray blown back off the top
        }
      }
    }
  }
}
