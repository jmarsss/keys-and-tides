import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Ocean, SEA_STATES } from './ocean.js';
import { Wake } from './wake.js';
import { createSky, SUN } from './sky.js';
import { Water, WATERS } from './water.js';
import { Spray } from './spray.js';
import { Bubbles } from './bubbles.js';
import { Boat } from './boat.js'; import { EngineSound } from './engine.js';
import { Shore, SURF_H } from './shore.js';
import { createMenu } from './menu.js';

// film curve applied to each colour on its own, blended with one that protects hue: keeps turquoise rich instead of washing it out
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\(\s*vec3 color\s*\)\s*\{[^}]*\}/, `
  vec3 film(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
  vec3 CustomToneMapping(vec3 color){ color *= toneMappingExposure*.72; float l = max(dot(color,vec3(.2126,.7152,.0722)),1e-4); vec3 a = film(color), b = color/l*film(vec3(l)).x; return clamp(mix(a, min(b,vec3(1.)), .30),0.,1.); }`);

const $ = s => document.querySelector(s), clamp = THREE.MathUtils.clamp, mix = THREE.MathUtils.lerp;
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
if (!renderer.extensions.has('EXT_color_buffer_float')) { $('#load').textContent = 'This browser cannot run the water simulation (floating-point render targets are missing).'; throw new Error('EXT_color_buffer_float missing'); }
renderer.extensions.has('OES_texture_float_linear'); renderer.toneMapping = THREE.CustomToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; $('#game').append(renderer.domElement);

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(52, 1, .15, 14000);
let hours = 14.5; const sky = createSky(renderer, hours), ocean = new Ocean(renderer, 1), wake = new Wake(renderer), water = new Water(renderer, ocean, wake, sky), spray = new Spray(ocean, wake, sky, water), bubbles = new Bubbles(ocean, water); spray.cam = camera;
scene.add(sky.dome, water.group, spray.mesh, bubbles.mesh);
const sun = new THREE.DirectionalLight(0xffdcae, 4.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02;
Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 40 }); scene.add(sun, sun.target);
const [gltf, land, ...leaves] = await Promise.all([...['motorboat', 'shoreline'].map(n => new GLTFLoader().loadAsync(`assets/${n}.glb`)), ...['foliage', 'foliage_n'].map(n => new THREE.TextureLoader().loadAsync(`assets/${n}.png`))]); ocean.update(0);
const shore = new Shore(renderer, sky, water, land, leaves); scene.add(shore.group); ocean.damp = (x, z) => shore.damp(x, z); ocean.surf = (x, z, t) => shore.surf(x, z, t);
for (const l of water.levels) Object.assign(l.material.uniforms, shore.uniforms);
scene.fog = new THREE.FogExp2(0, 0);                                      // only thickens under water
const boat = new Boat(gltf, ocean, spray, wake); scene.add(boat.group); boat.shore = shore; boat.pos.set(8, 0, 62); boat.reset();

const sunMax = new THREE.Color();
function applyTime(quick) {
  sky.setTime(hours, quick); scene.environment = sky.env; renderer.toneMappingExposure = sky.exposure;
  const m = Math.max(sky.sunC.r, sky.sunC.g, sky.sunC.b, 1e-4); sun.color.copy(sunMax.copy(sky.sunC).multiplyScalar(1 / m)); sun.intensity = m * .885;
}
applyTime();

// ---- render targets: boat mirrored in the water, boat seen through the water
const rtOpt = { type: THREE.HalfFloatType, samples: 0 };
const reflRT = new THREE.WebGLRenderTarget(4, 4, { ...rtOpt, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), refrRT = new THREE.WebGLRenderTarget(4, 4, rtOpt); refrRT.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
Object.assign(water.uniforms.tRefl, { value: reflRT.texture }); water.uniforms.tRefr.value = refrRT.texture; water.uniforms.tRefrD.value = refrRT.depthTexture;
for (const l of water.levels) for (const k of ['tRefl', 'tRefr', 'tRefrD']) l.material.uniforms[k] = water.uniforms[k];
water.makeUnder();
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2, resolveDepthBuffer: false }));
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .22, .6, 1.6); const bloomSize = bloom.setSize.bind(bloom); bloom.setSize = (w, h) => bloomSize(w / 2, h / 2);   // glow is soft, half size looks the same
// The glow is added in the final colour pass, not painted onto the full-size picture first: at Retina size that extra repaint is expensive.
const output = new OutputPass(), glow = output.uniforms.tGlow = { value: bloom.renderTargetsHorizontal[0].texture }; output.uniforms.uGlow = { value: 1 }; output.uniforms.uPx = { value: new THREE.Vector2() };
output.material.fragmentShader = output.material.fragmentShader.replace('uniform sampler2D tDiffuse;', `uniform sampler2D tDiffuse, tGlow; uniform float uGlow; uniform vec2 uPx;
  float lum(vec3 c){ float l = dot(c,vec3(.3,.59,.11)); return l/(l+.35); }
  // light edge smoothing (FXAA): finds the direction of an edge and blurs along it, never across it
  vec3 smoothEdges(vec2 u, vec3 c){
    float a = lum(texture2D(tDiffuse,u+vec2(-.5,-.5)*uPx).rgb), b = lum(texture2D(tDiffuse,u+vec2(.5,-.5)*uPx).rgb), d = lum(texture2D(tDiffuse,u+vec2(-.5,.5)*uPx).rgb), e = lum(texture2D(tDiffuse,u+vec2(.5,.5)*uPx).rgb), m = lum(c);
    float lo = min(m,min(min(a,b),min(d,e))), hi = max(m,max(max(a,b),max(d,e))); if (hi-lo < max(.03,hi*.10)) return c;
    vec2 g = vec2((d+e)-(a+b),(a+d)-(b+e)); g = clamp(g/(min(abs(g.x),abs(g.y))+max((a+b+d+e)*.03,.008)),-6.,6.)*uPx;
    vec3 s = .5*(texture2D(tDiffuse,u-g*.1667).rgb+texture2D(tDiffuse,u+g*.1667).rgb), w = s*.5+.25*(texture2D(tDiffuse,u-g*.5).rgb+texture2D(tDiffuse,u+g*.5).rgb); float l = lum(w); return l < lo || l > hi ? s : w; }`).replace('gl_FragColor = texture2D( tDiffuse, vUv );', 'gl_FragColor = texture2D( tDiffuse, vUv ); if (uPx.x > 0.) gl_FragColor.rgb = smoothEdges(vUv, gl_FragColor.rgb); gl_FragColor.rgb += texture2D( tGlow, vUv ).rgb*uGlow;');
if (!output.material.fragmentShader.includes('*uGlow')) throw new Error('three.js changed its output shader'); bloom.blendMaterial.visible = false;
composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(output);
const RMAX = Math.min(devicePixelRatio, 2); let ratio = Math.min(devicePixelRatio, 1.5);
function resize() {
  // at Retina sharpness hardware edge smoothing costs Safari about 5 ms a frame, so a light pass does it instead
  const light = devicePixelRatio > 1.5; for (const r of [composer.renderTarget1, composer.renderTarget2]) if (r.samples !== (light ? 0 : 2)) { r.samples = light ? 0 : 2; r.dispose(); }
  if (light) output.uniforms.uPx.value.set(1 / (innerWidth * ratio), 1 / (innerHeight * ratio)); else output.uniforms.uPx.value.set(0, 0);
  const w = Math.max(innerWidth, 2), h = Math.max(innerHeight, 2); camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setPixelRatio(ratio); renderer.setSize(w, h); composer.setPixelRatio(ratio); composer.setSize(w, h);
  for (const r of [reflRT, refrRT]) r.setSize(Math.round(w * ratio * .5), Math.round(h * ratio * .5));
}
addEventListener('resize', resize); resize();
const mir = new THREE.PerspectiveCamera(), clip = new THREE.Plane(), bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
function boatPasses() {
  const vis = [water.group, sky.dome, spray.mesh, boat.mask]; vis.forEach(o => o.visible = false); renderer.setClearColor(0, 0);
  shore.submerged(true); boat.detail(2); shore.cull(camera, false, true); renderer.setRenderTarget(refrRT); renderer.clear(); renderer.render(scene, camera); shore.submerged(false); boat.detail(1);
  const y = ocean.sample(boat.pos.x, boat.pos.z, 0, [0, 0])[0], up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), look = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  mir.position.set(camera.position.x, 2 * y - camera.position.y, camera.position.z); mir.up.set(up.x, -up.y, up.z); look.y *= -1; mir.lookAt(look.add(mir.position)); mir.updateMatrixWorld(); mir.projectionMatrix.copy(camera.projectionMatrix); mir.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  water.uniforms.uReflM.value.copy(bias).multiply(mir.projectionMatrix).multiply(mir.matrixWorldInverse);
  clip.set(new THREE.Vector3(0, 1, 0), -(y - .03)); renderer.clippingPlanes = [clip]; shore.clip.value = y - .03; renderer.setRenderTarget(reflRT); renderer.clear(); renderer.render(scene, mir); shore.clip.value = -99; renderer.clippingPlanes = []; renderer.setRenderTarget(null); boat.detail(0); shore.cull(camera);
  vis.forEach(o => o.visible = true);
}

// ---- input
const keys = new Set(), orbit = { yaw: 0, pitch: .2, dist: 9.5, idle: 9 }, free = { on: false, yaw: 0, pitch: 0, speed: 7 }; let helm = false, drag = false, dive = false, wet = false;
function setFree(on) { free.on = on; if (on) { const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ'); free.yaw = e.y; free.pitch = e.x; } $('#help').classList.remove('dim'); $('#help').innerHTML = on ? HELP_FREE : HELP; }
const HELP = $('#help').innerHTML, HELP_FREE = 'Free cam: W A S D to fly, drag to look<br>E up, Q down, Shift faster<br>Scroll changes speed<br>F back to the boat';
const MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
addEventListener('keydown', e => { if (e.code === 'Escape' && !inMenu) { toMenu(); return; } if (inMenu) return; if (e.target.type === 'range' && e.code.startsWith('Arrow') || e.target.type === 'checkbox' && e.code === 'Space') return; if (e.metaKey || e.ctrlKey) return; if (MOVE.includes(e.code)) { e.preventDefault(); $('#help').classList.add('dim'); } if (e.repeat) return; keys.add(e.code); if (e.code === 'KeyR') boat.reset(); if (e.code === 'KeyF') setFree(!free.on); if (e.code === 'KeyC') { if (free.on) { setFree(false); return; } helm = !helm; orbit.yaw = 0; orbit.pitch = helm ? .27 : .2; } const n = +e.key; if (n >= 1 && n <= SEA_STATES.length) setSea(n - 1); });
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
const cv = renderer.domElement; cv.addEventListener('pointerdown', e => { if (inMenu) return; drag = true; cv.setPointerCapture(e.pointerId); }); cv.addEventListener('pointerup', () => drag = false); cv.addEventListener('pointercancel', () => drag = false);
cv.addEventListener('pointermove', e => { if (!drag) return; if (free.on) { free.yaw -= e.movementX * .004; free.pitch = clamp(free.pitch - e.movementY * .004, -1.55, 1.55); return; } orbit.yaw -= e.movementX * .005; orbit.pitch = clamp(orbit.pitch + e.movementY * .004, helm ? -.6 : dive ? -1.2 : -.02, 1.35); orbit.idle = 0; });
cv.addEventListener('wheel', e => { e.preventDefault(); if (inMenu) return; if (free.on) { free.speed = clamp(free.speed * Math.exp(-e.deltaY * .001), 1, 60); return; } orbit.dist = clamp(orbit.dist * Math.exp(e.deltaY * .001), 4.5, 45); }, { passive: false });
// ---- settings menu
const menuBtn = $('#menu'), panel = $('#panel'), timeIn = $('#time'), bloomIn = $('#bloom'); let timeDirty = false, sharpen = 0;
menuBtn.onclick = () => { const open = panel.hidden; panel.hidden = !open; menuBtn.setAttribute('aria-expanded', open); menuBtn.blur(); };
const clock = h => { const m = Math.round(h * 60), H = Math.floor(m / 60) % 24; return `${H % 12 || 12}:${String(m % 60).padStart(2, '0')} ${H < 12 ? 'AM' : 'PM'}`; };
function setTime(h) { hours = h; timeIn.value = h; $('#timeOut').textContent = clock(h); timeIn.setAttribute('aria-valuetext', clock(h)); timeDirty = true; }
function setBloom(v) { bloom.strength = v; bloomIn.value = v; $('#bloomOut').textContent = Math.round(v * 100) + '%'; }
timeIn.oninput = () => setTime(+timeIn.value); bloomIn.oninput = () => setBloom(+bloomIn.value); setTime(hours); setBloom(bloom.strength); timeDirty = false;
const hpIn = $('#hp'); function setPower(v) { boat.hp = v; hpIn.value = v; $('#hpOut').textContent = v + ' hp'; } hpIn.oninput = () => setPower(+hpIn.value); setPower(boat.hp);
const engine = new EngineSound(), volIn = $('#vol'); function setVol(v) { engine.volume = v; volIn.value = v; $('#volOut').textContent = v > 0 ? Math.round(v * 100) + '%' : 'Off'; }
let volSaved = .7; try { volSaved = parseFloat(localStorage.getItem('volume') ?? .7); } catch {} setVol(volSaved >= 0 && volSaved <= 1 ? volSaved : .7); volIn.oninput = () => { setVol(+volIn.value); try { localStorage.setItem('volume', volIn.value); } catch {} };
for (const ev of ['pointerdown', 'keydown', 'click']) addEventListener(ev, e => { if (e.isTrusted) engine.start(); });
for (const i of [timeIn, bloomIn, hpIn, volIn]) i.addEventListener('pointerup', () => i.blur());       // give the keyboard back to the boat
// FPS counter: frames really shown, updated twice a second. The choice is remembered.
const fpsIn = $('#fpsOn'), fpsOut = $('#fps'); let fpsN = 0, fpsT = 0;
function showFps(on) { fpsIn.checked = on; fpsOut.hidden = !on; fpsN = 0; fpsT = performance.now(); fpsOut.textContent = '-- fps'; try { localStorage.setItem('showFps', on ? 1 : 0); } catch {} }
let fpsSaved = false; try { fpsSaved = localStorage.getItem('showFps') === '1'; } catch {} showFps(fpsSaved);
const diveIn = $('#diveOn'); function setDive(on) { dive = on; diveIn.checked = on; if (!on) orbit.pitch = Math.max(orbit.pitch, helm ? -.6 : -.02); try { localStorage.setItem('underwater', on ? 1 : 0); } catch {} }
try { setDive(localStorage.getItem('underwater') === '1'); } catch {} diveIn.onchange = () => setDive(diveIn.checked); diveIn.addEventListener('pointerup', () => setTimeout(() => diveIn.blur()));
fpsIn.onchange = () => showFps(fpsIn.checked); fpsIn.addEventListener('pointerup', () => setTimeout(() => fpsIn.blur()));
function countFps(now) { if (fpsOut.hidden) return; fpsN++; if (now - fpsT >= 500) { fpsOut.textContent = Math.round(fpsN * 1000 / (now - fpsT)) + ' fps'; fpsN = 0; fpsT = now; } }
const seaBtns = SEA_STATES.map((s, i) => { const b = document.createElement('button'); b.textContent = s.name; b.onclick = () => { setSea(i); b.blur(); }; $('#sea').append(b); return b; });
function setSea(i) { ocean.setState(i); shore.uniforms.uSurf.value = SURF_H[i]; seaBtns.forEach((b, j) => b.setAttribute('aria-pressed', j === i)); } setSea(1);

const waterBtns = WATERS.map((w, i) => { const b = document.createElement('button'); b.textContent = w.name; b.onclick = () => { setWater(i); b.blur(); }; $('#water').append(b); return b; });
function setWater(i) { water.setWater(i); waterBtns.forEach((b, j) => b.setAttribute('aria-pressed', j === i)); } setWater(0);

// ---- main menu: the boat runs a wide circle in open water, seen from ahead on its left side
let inMenu = false, menuMix = 0; const CIRCLE = { x: -75, z: 30, r: 68 }, menuQ = new THREE.Quaternion(), menuM = new THREE.Matrix4(), menuEye = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const mainMenu = createMenu($('#main'), { play: () => { inMenu = false; keys.clear(); panel.hidden = true; mainMenu.show(false); document.activeElement?.blur(); $('#help').classList.remove('dim'); }, settings: () => { panel.hidden = !panel.hidden; }, controls: v => { if (v) panel.hidden = true; } });
// the menu camera drifts a little toward the mouse
const drift = { x: 0, y: 0, tx: 0, ty: 0 }, still = matchMedia('(prefers-reduced-motion: reduce)');
addEventListener('pointermove', e => { if (inMenu) { drift.tx = e.clientX / innerWidth * 2 - 1; drift.ty = e.clientY / innerHeight * 2 - 1; } }); document.addEventListener('pointerleave', () => { drift.tx = drift.ty = 0; });
function toMenu(quick) {
  if (free.on) setFree(false); helm = false; inMenu = true; keys.clear(); panel.hidden = true; menuBtn.setAttribute('aria-expanded', false); mainMenu.show(true); orbit.yaw = 0; orbit.pitch = .2; orbit.dist = 9.5;
  const d = Math.hypot(boat.pos.x - CIRCLE.x, boat.pos.z - CIRCLE.z); if (quick || Math.abs(d - CIRCLE.r) > 30) { boat.pos.set(CIRCLE.x + CIRCLE.r, 0, CIRCLE.z); boat.q.identity(); boat.reset(); boat.vel.set(0, 0, -12); boat.throttle = 1; heading = 0; focus.copy(boat.pos); }
}
$('#toMain').onclick = () => toMenu();
function autopilot() { const a = Math.atan2(boat.pos.z - CIRCLE.z, boat.pos.x - CIRCLE.x) - .42, x = CIRCLE.x + CIRCLE.r * Math.cos(a) - boat.pos.x, z = CIRCLE.z + CIRCLE.r * Math.sin(a) - boat.pos.z, i = boat.wakeInfo, l = Math.hypot(x, z) || 1; return clamp((i.fz * x - i.fx * z) / l * 2.2, -1, 1); }

// ---- camera
/** keep the camera off the ground, and above the water unless the underwater camera is on */
function keepClear(p, gap) {
  const deep = dive || free.on;                                           // free cam may always dive
  const s = ocean.sample(p.x, p.z, 0, [0, 0])[0], bed = water.bedHeight(p.x, p.z, (x, z, c) => shore.sample(x, z, c)); p.y = Math.max(p.y, Math.max(shore.height(p.x, p.z), deep ? bed : -99) + (bed > s - .6 ? .7 : .35));
  if (!deep) p.y = Math.max(p.y, s + gap); else if (Math.abs(p.y - s) < .16) p.y = s + (p.y < s ? -.16 : .16);   // never half in, half out
}
let heading = 0; const focus = boat.pos.clone(), fw = new THREE.Vector3(), eye = new THREE.Vector3(), aim = new THREE.Vector3();
function updateCamera(dt) {
  fw.set(0, 0, -1).applyQuaternion(boat.q); const hd = Math.atan2(-fw.x, -fw.z); let d = hd - heading; d = Math.atan2(Math.sin(d), Math.cos(d)); heading += d * (1 - Math.exp(-dt * 2.4));
  orbit.idle += dt; if (!drag && orbit.idle > 3 && Math.abs(boat.speed) > 3) orbit.yaw *= Math.exp(-dt * 1.2);
  if (free.on) {
    const k = (...c) => c.some(x => keys.has(x)) ? 1 : 0, v = free.speed * (k('ShiftLeft', 'ShiftRight') ? 4 : 1) * dt; camera.quaternion.setFromEuler(new THREE.Euler(free.pitch, free.yaw, 0, 'YXZ'));
    aim.set(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), 0, k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp')).applyQuaternion(camera.quaternion); aim.y += k('KeyE', 'Space') - k('KeyQ'); camera.position.addScaledVector(aim, v); camera.fov = 60; keepClear(camera.position, .3);
  } else if (helm) {
    camera.position.copy(eye.set(.42, 1.52, .42).applyQuaternion(boat.q).add(boat.group.position)); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-orbit.pitch, orbit.yaw, 0, 'YXZ')); camera.quaternion.copy(boat.q).multiply(q); camera.fov = 68;
  } else {
    focus.x = boat.pos.x; focus.z = boat.pos.z; focus.y += (boat.pos.y - focus.y) * (1 - Math.exp(-dt * 4)); const a = heading + orbit.yaw, c = Math.cos(orbit.pitch), r = orbit.dist + clamp(boat.speed, 0, 22) * .10;
    eye.set(Math.sin(a) * c, Math.sin(orbit.pitch), Math.cos(a) * c).multiplyScalar(r).add(focus); eye.y += .55; keepClear(eye, .45);
    camera.position.copy(eye); aim.copy(focus); aim.y += .75 - clamp(-orbit.pitch * 2, 0, .9); camera.lookAt(aim); camera.fov = 52 + clamp(boat.speed, 0, 22) * .35;
  }
  if (menuMix > 0 || inMenu) {
    menuMix = clamp(menuMix + (inMenu ? dt / 1.2 : -dt / 1.7), 0, 1); const m = menuMix * menuMix * (3 - 2 * menuMix), s = Math.sin(heading), c = Math.cos(heading), at = (r, f, y) => menuEye.set(boat.pos.x + c * r - s * f, y, boat.pos.z - s * r - c * f);   // r = to starboard, f = ahead
    const e = still.matches ? 0 : 1 - Math.exp(-dt * 3); drift.x += (drift.tx - drift.x) * e; drift.y += (drift.ty - drift.y) * e;
    aim.copy(at(.1 - drift.x * .12, .3, focus.y + .45 - drift.y * .06)); at(-4.6 - drift.x * .8, 8.4 - drift.x * .35, focus.y + 1.75 - drift.y * .35); const sy = ocean.sample(menuEye.x, menuEye.z, 0, [0, 0])[0]; menuEye.y = Math.max(menuEye.y, sy + .8); menuQ.setFromRotationMatrix(menuM.lookAt(menuEye, aim, UP));
    camera.position.lerp(menuEye, m); camera.quaternion.slerp(menuQ, m); camera.fov = mix(camera.fov, 44, m);
  }
  const v = window.game?.view; if (v) { camera.position.set(...v.p); camera.lookAt(...v.t); camera.fov = 52; }   // fixed camera for tests
  camera.updateProjectionMatrix(); if (menuMix > 0 && !v) { camera.projectionMatrix.elements[8] = -.36 * menuMix * menuMix * (3 - 2 * menuMix); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); }   // boat to the right, room for the signs
  camera.updateMatrixWorld(); const c = camera.position; wet = !helm && c.y < ocean.sample(c.x, c.z, 0, [0, 0])[0];
}

// ---- main loop
let auto = null;                                                        // used by automated tests
function tick(dt) {
  const k = (...c) => c.some(x => keys.has(x)) ? 1 : 0;
  boat.input.throttle = auto ? auto.throttle : inMenu ? clamp((16.5 - boat.vel.length()) / 2, .15, 1) : free.on ? 0 : k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown', 'Space'); boat.input.steer = auto ? auto.steer : inMenu ? autopilot() : free.on ? 0 : k('KeyA', 'ArrowLeft') - k('KeyD', 'ArrowRight');
  ocean.update(dt); boat.update(dt); spray.update(dt); bubbles.update(dt, boat); wake.update(dt, ocean.time, boat.wakeInfo);
}
const veilC = new THREE.Color();
function underLight() {                                                  // the colour everything fades to down there; same sums as veil() in water.js
  const u = water.uniforms, f = (a, s, A, S) => s / (a + s) * (A * .95 + S * .4 * Math.max(SUN.y, 0)) * .62 * .85 * Math.exp(Math.min(camera.position.y, 0) * .05), a = u.uAbs.value, s = u.uSca.value;
  veilC.setRGB(f(a.x, s.x, sky.amb.x ?? sky.amb.r, sky.sunC.r), f(a.y, s.y, sky.amb.y ?? sky.amb.g, sky.sunC.g), f(a.z, s.z, sky.amb.z ?? sky.amb.b, sky.sunC.b)); scene.fog.color.copy(veilC); scene.fog.density = .55 * (a.y + s.y); renderer.setClearColor(veilC, 1); shore.cull(camera);
}
function draw(dt) {
  if (timeDirty) { timeDirty = false; applyTime(true); sharpen = .2; } else if (sharpen > 0 && (sharpen -= dt) <= 0) applyTime(false);
  updateCamera(dt); water.update(camera); const u = water.uniforms; u.uBoat.value.copy(boat.group.position); u.uFwd.value.set(boat.wakeInfo.fx, boat.wakeInfo.fz); u.uTime.value = ocean.time;
  sun.target.position.copy(boat.pos); sun.position.copy(boat.pos).addScaledVector(SUN, 20);
  if (sharpen <= 0) shore.shadows(); water.under(wet, camera); shore.under.value = wet ? 1 : 0; spray.mesh.visible = sky.dome.visible = !wet; bubbles.show(wet); if (wet) underLight(); else { scene.fog.density = 0; boatPasses(); } renderer.shadowMap.needsUpdate = true; output.uniforms.uGlow.value = bloom.enabled ? 1 : 0; composer.render(dt);
  engine.update(boat, camera, wet, inMenu);
  $('#kn').textContent = Math.abs(boat.speed * 1.94384).toFixed(0); const t = boat.throttle; $('#thr i').style.cssText = `transform:scaleX(${Math.abs(t)});background:${t < 0 ? '#ffb25c' : '#fff'}`; $('#gear').textContent = t > .03 ? 'Forward' : t < -.03 ? 'Reverse' : 'Neutral';
}
let last = 0;
// Sharpness serves smoothness: 60 frames a second comes first. Late frames bring it down one step at once; it only goes back up after a long clean run,
// and it remembers the step that was too much, so it does not keep trying it and stuttering.
const STEPS = [.7, .8, .9, 1].map(x => x * RMAX), top = STEPS.length - 1, pace = { n: 0, late: 0, sum: 0, clean: 0, ceil: top, floor: 0, hold: 0, wait: 120, skip: 30, ms: 16.7 };   // never below 70% of full Retina: lower looks blocky
let step = top; ratio = STEPS[step]; resize();
function setStep(i) { step = i; ratio = STEPS[i]; resize(); pace.skip = 8; pace.clean = 0; }
function sharpness(dt) {
  if (!document.hasFocus() && !game.force) pace.skip = 30;                // in the background the system slows the page down; that says nothing about the game
  if (pace.skip > 0) { pace.skip--; pace.n = pace.late = pace.sum = 0; return; }
  pace.n++; pace.sum += dt; if (dt > .0215) pace.late++; pace.hold -= dt; if (pace.hold <= 0) { pace.ceil = top; pace.floor = 0; }
  if (pace.n < 40) return; const bad = pace.late / pace.n, t = pace.sum; pace.ms = t / pace.n * 1000; pace.n = pace.late = pace.sum = 0;
  if (bad > .4 && step === 0) { pace.floor = pace.ceil = top; pace.hold = 300; setStep(top); }   // even the softest picture did not help, so something else is slowing the computer: don't stay blurry for nothing
  else if (bad > .09 && step > pace.floor) { pace.ceil = step - 1; pace.hold = pace.wait; pace.wait = Math.min(pace.wait * 2, 1800); setStep(Math.max(pace.floor, step - (bad > .4 ? 2 : 1))); }
  else if (bad > .03) pace.clean = 0; else if ((pace.clean += t) > 6 && step < pace.ceil) setStep(step + 1);
}
function frame(now) {
  requestAnimationFrame(frame); countFps(now); const raw = (now - last) / 1000; last = now; if (raw > .5 || raw <= 0 || game.paused) return; const dt = Math.min(raw, 1 / 20); sharpness(raw); tick(dt); draw(dt);   // sharpness first: changing it wipes the canvas, so it must be drawn again before it is shown
}
toMenu(true); menuMix = 1; for (let i = 0; i < 150; i++) tick(1 / 60);                                 // the boat is already up to speed when the picture appears
draw(1 / 60); $('#load').remove(); requestAnimationFrame(frame);
window.game = { engine, toMenu, menu: () => [inMenu, menuMix], free, setFree, setDive, isWet: () => wet, sharpness, setStep, pace, STEPS, shore, composer, bloom, reflRT, refrRT, scene, setWater, setPower, setTime, setBloom, sky,  stats: () => ({ ms: pace.ms, ratio }),  boat, ocean, wake, water, camera, orbit, renderer, spray, bubbles, setSea, run(sec, input, dt = 1 / 60) { auto = input || null; for (let t = 0; t < sec; t += dt) { tick(dt); updateCamera(dt); } draw(dt); auto = null; } };
