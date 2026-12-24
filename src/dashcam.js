// A small dash cam on the boat. Its picture goes through what a cheap camera does to the world: a wide bent lens, blown-out highlights,
// too much sharpening, smeared colour, grain, compression blocks and a time stamp. Only this view gets it; the other cameras stay clean.
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SUN } from './sky.js';

const AT = new THREE.Vector3(0, 1.505, -.865), TILT = -.13, MONTHS = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');   // where it sits on the boat (right, up, back), and how far it looks down
const two = n => String(n).padStart(2, '0');

export class DashCam {
  constructor(boat) {
    this.boat = boat; this.on = false; this.t = 0; this.expo = 1; this.sec = -1;
    const cv = this.cv = Object.assign(document.createElement('canvas'), { width: 1024, height: 48 }), tex = this.tex = new THREE.CanvasTexture(cv); tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
    this.pass = new ShaderPass({ uniforms: { tDiffuse: { value: null }, tStamp: { value: tex }, uT: { value: 0 }, uAsp: { value: 1 }, uExp: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `
      uniform sampler2D tDiffuse, tStamp; uniform float uT, uAsp, uExp; varying vec2 vUv;
      float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      float luma(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
      vec2 lens(vec2 u){ vec2 d = (u-.5)*vec2(uAsp,1.); float m = .25*(uAsp*uAsp+1.), r = dot(d,d); return .5+d*(1.+.42*r)/(1.+.42*m)/vec2(uAsp,1.); }   // wide lens: straight lines bow outward
      vec3 at(vec2 u){ return texture2D(tDiffuse,clamp(u,.001,.999)).rgb; }
      void main(){
        const float H = 900.; vec2 px = vec2(1./uAsp,1.)/H, u = vUv;
        vec2 c = lens(u), o = c-.5; float edge = dot(o,o);
        // colour fringes toward the corners, and the soft picture of a small lens
        vec2 f = o*edge*.006, s = px*(.55+1.5*edge); vec3 m = vec3(at(c-f).r,at(c).g,at(c+f).b);
        vec3 b = (at(c+s*vec2(1.,.5))+at(c+s*vec2(-.5,1.))+at(c+s*vec2(-1.,-.5))+at(c+s*vec2(.5,-1.)))*.25; m = mix(m,b,.55);
        vec3 w = (at(c+px*vec2(3.2,0.))+at(c-px*vec2(3.2,0.))+at(c+px*vec2(0.,3.2))+at(c-px*vec2(0.,3.2)))*.25;
        // colour is stored at a quarter of the sharpness of brightness; then the camera sharpens brightness too much, which leaves pale outlines
        float Y = luma(m), Yw = luma(w); vec3 col = w-Yw; Y += clamp((Y-Yw)*.85,-.10,.10);
        vec2 q = floor(vUv*vec2(uAsp,1.)*H/16.); float tick = floor(uT*12.);
        Y += (hash(q+tick*7.)-.5)*.010; col = floor(col*42.+.5+(hash(q+3.)-.5)*.6)/42.;                                                     // compression blocks
        vec3 a = max(Y+col*.80,0.);
        // small sensor: bright things burn out early, shadows go murky, the colours lean a little green and yellow
        a *= uExp; a = a*a*(1.02+.0*a)+a*.13; a = mix(a, 1.-exp(-a*1.9), .62); a = pow(a,vec3(.74)); a *= vec3(1.015,1.01,.945); a = mix(vec3(luma(a)),a,.86); a = .022+a*.985;
        // salt and finger marks on the glass, only visible where light catches them
        vec2 g = vUv*vec2(uAsp,1.); float mark = 0.; for (int i=0;i<7;i++) { float k = float(i); vec2 p = vec2(hash(vec2(k,2.))*uAsp,hash(vec2(k,9.))); float r = .012+.030*hash(vec2(k,5.)); mark += smoothstep(r,r*.35,length((g-p)*vec2(1.,.8+.5*hash(vec2(k,7.)))))*(.35+.65*hash(vec2(k,4.))); }
        a = mix(a, vec3(luma(w))*.55+.36, clamp(mark,0.,1.)*.075);
        a *= 1.-1.15*edge*edge*1.6-.22*edge;                                                                                               // darker corners
        float n = hash(floor(vUv*vec2(uAsp,1.)*H*.8)+fract(uT*7.31)*917.)-.5, n2 = hash(floor(vUv*vec2(uAsp,1.)*H*.4)+fract(uT*5.17)*613.)-.5; a += (n*.050+n2*.030)*(1.15-.75*luma(a))+vec3(n2,-n,n)*.008;             // grain, strongest in the shadows
        // time stamp, burned into the picture
        vec2 t = (vUv-vec2(.022/uAsp*1.,.030))*vec2(uAsp,1.)/vec2(.032*1024./48.,.032); if (t.x > 0. && t.x < 1. && t.y > 0. && t.y < 1.) { vec4 k = texture2D(tStamp,t); a = mix(a,k.rgb/max(k.a,.01),k.a*.92); }
        gl_FragColor = vec4(clamp(a,0.,1.),1.);
      }` }); this.pass.enabled = false;
    // the camera itself: a black box on a sticky mount, with a glass lens
    const g = this.body = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: 0x101214, roughness: .55 }), glass = new THREE.MeshStandardMaterial({ color: 0x05070c, roughness: .06, metalness: .4 }), add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
    add(new THREE.BoxGeometry(.078, .048, .034), dark, 0, 0, 0); add(new THREE.CylinderGeometry(.017, .019, .016, 24), dark, .012, 0, -.024, Math.PI / 2); add(new THREE.CylinderGeometry(.012, .012, .002, 24), glass, .012, 0, -.033, Math.PI / 2);
    add(new THREE.CylinderGeometry(.0022, .0022, .002, 10), new THREE.MeshBasicMaterial({ color: 0xff2a1c }), -.028, .015, .018, Math.PI / 2);
    this.stem = add(new THREE.CylinderGeometry(.006, .008, 1, 12), dark, 0, 0, 0); this.foot = add(new THREE.CylinderGeometry(.026, .030, .008, 24), dark, 0, 0, 0);
    this.place(AT); boat.group.add(g);
  }
  /** puts the camera on the boat and stretches its stand down to whatever is below it */
  place(at) {
    this.at = at; this.body.position.copy(at); this.body.visible = false; this.boat.group.updateMatrixWorld(true); const M = this.boat.group.matrixWorld, o = at.clone().applyMatrix4(M), d = new THREE.Vector3(0, -1, 0).transformDirection(M), hit = new THREE.Raycaster(o, d, .03, 1.5).intersectObject(this.boat.group, true).find(h => h.object.name !== 'HullCollider' && h.object.visible && !this.body.getObjectById(h.object.id));
    const h = this.drop = hit ? hit.distance : .10; this.stem.scale.y = Math.max(h - .02, .01); this.stem.position.y = -h / 2 - .01; this.foot.position.y = -h + .004; this.body.visible = true;
  }
  set(on) { this.on = on; this.sec = -1; document.body.classList.toggle('dash', on); }
  /** puts the game camera inside the dash cam. It is bolted down: the picture only moves when the boat does */
  aim(camera, dt) {
    const b = this.boat; this.t += dt; camera.position.copy(this.at).applyQuaternion(b.q).add(b.group.position); camera.quaternion.copy(b.q).multiply(Q.setFromEuler(E.set(TILT, 0, 0, 'YXZ'))); camera.fov = 74; camera.near = .04; this.body.visible = false;
  }
  /** once per picture: exposure hunts a little behind the light, and the clock ticks */
  update(camera, dt, hours) {
    const v = this.pass.uniforms, live = this.pass.enabled; if (!live) { this.t += dt; this.body.visible = true; return; }
    F.set(0, 0, -1).applyQuaternion(camera.quaternion); const want = 1.10 - .30 * Math.max(F.dot(SUN), 0) ** 3 - F.y * .55; this.expo += (clamp(want, .72, 1.45) - this.expo) * (1 - Math.exp(-dt * 2.2)); v.uExp.value = this.expo; v.uT.value = this.t % 600; v.uAsp.value = innerWidth / innerHeight;
    const s = Math.floor(this.t); if (s === this.sec) return; this.sec = s; const n = new Date(), day = Math.floor((hours * 3600 + s) % 86400), kn = Math.round(Math.abs(this.boat.speed * 1.94384));
    const c = this.cv.getContext('2d'); c.clearRect(0, 0, 1024, 48); c.font = '600 34px Consolas, Menlo, monospace'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = 6; c.strokeStyle = '#000'; c.fillStyle = '#f4f2e6'; const txt = `${MONTHS[n.getMonth()]} ${two(n.getDate())} ${n.getFullYear()}  ${two(Math.floor(day / 3600))}:${two(Math.floor(day / 60) % 60)}:${two(day % 60)}  ${String(kn).padStart(2, ' ')} KN`; c.strokeText(txt, 4, 25); c.fillText(txt, 4, 25); this.tex.needsUpdate = true;
  }
}
const Q = new THREE.Quaternion(), E = new THREE.Euler(), F = new THREE.Vector3(), clamp = THREE.MathUtils.clamp;
