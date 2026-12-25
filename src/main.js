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
import { Boat, MODELS } from './boat.js'; import { Angler } from './angler.js'; import { Shoals } from './species.js'; import { Fishing } from './fishing.js'; import { Career } from './career.js'; import { Walker } from './walk.js'; import { Shop } from './shop.js'; import { EngineSound } from './engine.js'; import { Ambience } from './ambience.js';
import { Shore, SURF_H, KEY, ISLETS, DOCK } from './shore.js'; import { DashCam } from './dashcam.js'; import { Breakers } from './breakers.js'; import { Weather } from './weather.js';
import { createMenu } from './menu.js';

// film curve applied to each colour on its own, blended with one that protects hue: keeps turquoise rich instead of washing it out
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\(\s*vec3 color\s*\)\s*\{[^}]*\}/, `
  vec3 film(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
  vec3 CustomToneMapping(vec3 color){ color *= toneMappingExposure*.72; float l = max(dot(color,vec3(.2126,.7152,.0722)),1e-4); vec3 a = film(color), b = color/l*film(vec3(l)).x; return clamp(mix(a, min(b,vec3(1.)), .30),0.,1.); }`);

const $ = s => document.querySelector(s), clamp = THREE.MathUtils.clamp, mix = THREE.MathUtils.lerp;
// ---- loading bar. step() moves it and gives the browser a moment to paint it before the next heavy piece of work
let loadAt = 0; function loading(p) { loadAt = Math.max(loadAt, p); const n = Math.round(loadAt * 100); $('#loadBar i').style.transform = `translateX(${n - 100}%)`; $('#loadBar').setAttribute('aria-valuenow', n); $('#loadPct').textContent = n + '%'; }
const step_ = p => { loading(p); return new Promise(r => { setTimeout(r, 80); requestAnimationFrame(() => setTimeout(r)); }); };
/** downloads the files side by side; the bar follows the bytes, from p0 to p1 */
async function download(files, p0, p1) {
  const all = Object.values(files).reduce((a, b) => a + b, 0), done = {}; const show = () => loading(p0 + (p1 - p0) * Object.keys(done).reduce((a, k) => a + files[k] * done[k], 0) / all);
  return Promise.all(Object.keys(files).map(async f => {
    const r = await fetch('assets/' + f); if (!r.ok) throw new Error('missing file ' + f); const size = +r.headers.get('content-length') || files[f] * 1e6, parts = []; let n = 0;
    for (const rd = r.body.getReader(); ;) { const { done: end, value } = await rd.read(); if (end) break; parts.push(value); n += value.length; done[f] = Math.min(1, n / size); show(); }
    done[f] = 1; show(); return new Blob(parts);
  }));
}
const picture = async b => { const u = URL.createObjectURL(b); try { return await new THREE.TextureLoader().loadAsync(u); } finally { URL.revokeObjectURL(u); } };
/** pictures made of squares stacked on top of each other, all put into one layered texture (a shader may only use 16 separate ones) */
async function layers(...blobs) {
  const ims = await Promise.all(blobs.map(b => createImageBitmap(b, { colorSpaceConversion: 'none' }))), w = ims[0].width, n = ims.reduce((a, i) => a + i.height / w, 0), c = Object.assign(document.createElement('canvas'), { width: w, height: w * n }).getContext('2d', { willReadFrequently: true });
  let y = 0; for (const i of ims) { c.drawImage(i, 0, y); y += i.height; i.close(); }
  const t = new THREE.DataArrayTexture(new Uint8Array(c.getImageData(0, 0, w, w * n).data.buffer), w, w, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
await step_(.04);
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
if (!renderer.extensions.has('EXT_color_buffer_float')) { $('#load').textContent = 'This browser cannot run the water simulation (floating-point render targets are missing).'; throw new Error('EXT_color_buffer_float missing'); }
renderer.extensions.has('OES_texture_float_linear'); renderer.toneMapping = THREE.CustomToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; $('#game').append(renderer.domElement);

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(52, 1, .15, 14000);
let hours = 14.5; const sky = createSky(renderer, hours), ocean = new Ocean(renderer, 2), wake = new Wake(renderer), trail = new Wake(renderer, true), water = new Water(renderer, ocean, { uniforms: { ...wake.uniforms, ...trail.uniforms } }, sky), spray = new Spray(ocean, wake, sky, water), bubbles = new Bubbles(ocean, water); spray.cam = camera;
scene.add(sky.dome, water.group, spray.mesh, bubbles.mesh);
const sun = new THREE.DirectionalLight(0xffdcae, 4.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02;
Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 40 }); scene.add(sun, sun.target);
let gltf, land, snapper, leaves, skiff, person, dockG, planks;
try {                                                                      // sizes in MB, so big files count for more
  const [a, b, c, d, e, f, h, bd, sk, an, dg, dw, dn] = await download({ 'motorboat.glb': 8.3, 'shoreline.glb': 9.5, 'snapper.glb': 1.7, 'foliage.png': 3.9, 'foliage_n.png': 4.4, 'sand.png': 8, 'foam.png': 2.3, 'seabed.png': 2.8, 'skiff.glb': .8, 'angler.glb': 2.6, 'dock.glb': 1.7, 'dock_wood.jpg': 1, 'dock_wood_n.jpg': 1.2 }, .05, .28);
  const model = async f => new GLTFLoader().parseAsync(await f.arrayBuffer(), 'assets/'); let n = 0; const tick1 = p => p.then(v => (loading(.28 + .008 * ++n), v));
  let sand; snapper = () => model(c); [gltf, land, skiff, person, dockG, sand, ...leaves] = await Promise.all([model(a), model(b), model(sk), model(an), model(dg), layers(f, h, bd), picture(d), picture(e), picture(dw), picture(dn)].map(tick1)); planks = leaves.splice(2); water.uniforms.tSand.value = sand;
} catch (e) { $('#load').textContent = 'The game could not load all of its files. Check that it is still running, then reload the page.'; throw e; }
ocean.update(0); await step_(.36);
const chart = await Shore.chart(p => step_(.36 + .36 * p)), spots = await (await fetch('assets/plant-spots.json')).json(); await step_(.72);
const shore = new Shore(renderer, sky, water, land, leaves, chart, spots, dockG, planks); scene.add(shore.group); ocean.land = shore;
for (const l of water.levels) Object.assign(l.material.uniforms, shore.uniforms);
await step_(.78); scene.fog = new THREE.FogExp2(0, 0);                                      // only thickens under water
const boat = new Boat(gltf, skiff, ocean, spray, wake), angler = new Angler(person, boat); scene.add(boat.group); boat.shore = shore; boat.pos.set(8, 0, 62); boat.reset(); const fish = await Shoals.load(snapper, ocean, water, shore); scene.add(fish.group); await step_(.82);

const sunMax = new THREE.Color();
function applyTime(quick) {
  sky.setTime(hours, quick); scene.environment = sky.env; renderer.toneMappingExposure = sky.exposure;
  const m = Math.max(sky.sunC.r, sky.sunC.g, sky.sunC.b, 1e-4); sun.color.copy(sunMax.copy(sky.sunC).multiplyScalar(1 / m)); sun.intensity = m * .885;
}
applyTime();

// ---- render targets: boat mirrored in the water, boat seen through the water
const rtOpt = { type: THREE.HalfFloatType, samples: 0 };
const reflRT = new THREE.WebGLRenderTarget(4, 4, { ...rtOpt, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), refrRT = new THREE.WebGLRenderTarget(4, 4, { ...rtOpt, samples: 4 }); refrRT.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
Object.assign(water.uniforms.tRefl, { value: reflRT.texture }); water.uniforms.tRefr.value = refrRT.texture; water.uniforms.tRefrD.value = refrRT.depthTexture;
for (const l of water.levels) for (const k of ['tRefl', 'tRefr', 'tRefrD']) l.material.uniforms[k] = water.uniforms[k];
const breakers = new Breakers(shore, water, ocean, spray, [...KEY, ...ISLETS]);
water.makeUnder(); const weather = new Weather(scene, sky, water, ocean, boat, shore);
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
// fish highlights: a bright line with a thin dark edge around everything the fish marked, and a light tint inside
output.uniforms.uLine = { value: new THREE.Vector2() }; { const s = output.material.fragmentShader, end = s.lastIndexOf('}'); output.material.fragmentShader = s.slice(0, end) + `
  if (uLine.x > 0.) { float me = fishAt(vUv), a = 0., b = 0.; for (int i=0;i<12;i++) { vec2 d = vec2(cos(float(i)*.5236),sin(float(i)*.5236))*uLine; a = max(a,fishAt(vUv+d)); b = max(b,fishAt(vUv+d*1.7)); }
    gl_FragColor.rgb = mix(mix(gl_FragColor.rgb, vec3(.03,.10,.14), .5*b*(1.-me)), vec3(1.,.84,.12), max(a*(1.-me), me*.10)); }
  gl_FragColor.a = 1.;\n` + s.slice(end); output.material.fragmentShader = output.material.fragmentShader.replace('uniform vec2 uPx;', 'uniform vec2 uPx, uLine; float fishAt(vec2 u){ return clamp((texture2D(tDiffuse,u).a-1.)*2.,0.,1.); }'); }
if (!output.material.fragmentShader.includes('*uGlow') || !output.material.fragmentShader.includes('float fishAt')) throw new Error('three.js changed its output shader'); bloom.blendMaterial.visible = false;
const world = new RenderPass(scene, camera); composer.addPass(world); composer.addPass(bloom); composer.addPass(output); const dash = new DashCam(boat); boat.onModel = n => dash.place(new THREE.Vector3(...MODELS[n].dash)); composer.addPass(dash.pass);
let sharpFish = false, wiped = false;                                   // wiped: a new size empties the pictures, so all of them must be drawn again
// how sharp the water is shaded compared with the rest of the picture. A strong graphics card does all of it; on a laptop 70% looks the same and takes half the time
const strong = (() => { const g = renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return /nvidia|geforce|rtx|radeon (rx|pro)/i.test(e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''); })(); let wet1 = strong ? 1 : .7; const RMAX = Math.min(devicePixelRatio, 2); let ratio = Math.min(devicePixelRatio, 1.5);
function resize() {
  // at Retina sharpness hardware edge smoothing costs Safari about 5 ms a frame, so a light pass does it instead
  const light = devicePixelRatio > 1.5; for (const r of [composer.renderTarget1, composer.renderTarget2]) if (r.samples !== (light ? 0 : 2)) { r.samples = light ? 0 : 2; r.dispose(); }
  if (light) output.uniforms.uPx.value.set(1 / (innerWidth * ratio), 1 / (innerHeight * ratio)); else output.uniforms.uPx.value.set(0, 0);
  const w = Math.max(innerWidth, 2), h = Math.max(innerHeight, 2); camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setPixelRatio(ratio); renderer.setSize(w, h); composer.setPixelRatio(ratio); composer.setSize(w, h);
  wiped = true; water.setSize(w * ratio * wet1, h * ratio * wet1); reflRT.setSize(Math.round(w * ratio * .5), Math.round(h * ratio * .5)); const k = sharpFish ? 1 : .5; refrRT.setSize(Math.round(w * ratio * k), Math.round(h * ratio * k));   // full sharpness for the fish outlines
}
addEventListener('resize', resize); resize();
const mir = new THREE.PerspectiveCamera(), clip = new THREE.Plane(), bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
// The mirror image and the boat's shadow take turns: each is drawn anew every other picture. In between, the old one is moved along with the boat, so it stays exactly where it belongs
const turns = { n: 0, shadow: new THREE.Matrix4(), from: new THREE.Matrix4(), refl: new THREE.Matrix4(), at: new THREE.Vector3(), m: new THREE.Matrix4(), name: '' }, dot = new THREE.WebGLRenderTarget(1, 1), nowhere = new THREE.PerspectiveCamera(1, 1, .1, .2); nowhere.position.y = 9000; nowhere.updateMatrixWorld();
function boatShadow(now) {
  const s = sun.shadow.matrix, b = boat.group.matrixWorld; if (!now) { s.copy(turns.shadow).multiply(turns.from).multiply(turns.m.copy(b).invert()); return; }
  boat.fine(1); boat.detail(1); shore.group.visible = false; renderer.setRenderTarget(dot); renderer.shadowMap.needsUpdate = true; renderer.render(scene, nowhere); shore.group.visible = true; turns.shadow.copy(s); turns.from.copy(b);      // a camera that sees nothing: only the shadow gets drawn
}
/** simpler copies when the camera is some metres away. The player on foot is always close */
function fineBoat() { const k = camera.position.distanceTo(boat.group.position) > 6 ? 1 : 0; boat.fine(k, walker.on ? 0 : k); }
function boatPasses() {
  if (wiped) { wiped = false; turns.n = 0; } const all = turns.n++ < 2 || turns.name !== boat.name, mirror = all || turns.n % 2 === 0; turns.name = boat.name;
  const vis = [water.group, sky.dome, spray.mesh, boat.mask]; weather.show(false); vis.forEach(o => o.visible = false); renderer.setClearColor(0, 0); boatShadow(all || !mirror || walker.on);
  shore.submerged(true); boat.fine(2, walker.on ? 1 : 2); boat.detail(2); if (walker.on) angler.root.visible = true; shore.cull(camera, false, true); fish.group.visible = true; renderer.setRenderTarget(refrRT); renderer.clear(); renderer.render(scene, camera); fish.group.visible = false; shore.submerged(false);   // from above, fish are only ever seen through the water
  boat.detail(1); if (mirror) {
  const y = ocean.sample(boat.pos.x, boat.pos.z, 0, [0, 0])[0], up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), look = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  mir.position.set(camera.position.x, 2 * y - camera.position.y, camera.position.z); mir.up.set(up.x, -up.y, up.z); look.y *= -1; mir.lookAt(look.add(mir.position)); mir.updateMatrixWorld(); mir.projectionMatrix.copy(camera.projectionMatrix); mir.projectionMatrix.elements[8] *= -1; mir.projectionMatrixInverse.copy(mir.projectionMatrix).invert();   // the mirrored picture is flipped left to right, so the menu's sideways shift flips too
  turns.refl.copy(bias).multiply(mir.projectionMatrix).multiply(mir.matrixWorldInverse); turns.at.copy(boat.group.position); water.uniforms.uReflM.value.copy(turns.refl);
  clip.set(new THREE.Vector3(0, 1, 0), -(y - .03)); renderer.clippingPlanes = [clip]; shore.clip.value = y - .03; shore.above(y - .03); renderer.setRenderTarget(reflRT); renderer.clear(); renderer.render(scene, mir); shore.above(-99); shore.clip.value = -99; renderer.clippingPlanes = []; } else { const p = boat.group.position; water.uniforms.uReflM.value.copy(turns.refl).multiply(turns.m.makeTranslation(turns.at.x - p.x, 0, turns.at.z - p.z)); }
  renderer.setRenderTarget(null); boat.detail(0); fineBoat(); shore.cull(camera);
  vis.forEach(o => o.visible = true); weather.show(true);
}

// ---- input
const keys = new Set(), orbit = { yaw: 0, pitch: .2, dist: 9.5, idle: 9 }, free = { on: false, yaw: 0, pitch: 0, speed: 7 }; let helm = false, drag = false, dive = false, wet = false;
function setFree(on) { free.on = on; if (on) setDash(false); if (on) { const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ'); free.yaw = e.y; free.pitch = e.x; } $('#help').classList.remove('dim'); helpNow(); }
const HELP = $('#help').innerHTML, HELP_FREE = 'Free cam: W A S D to fly, drag to look<br>E up, Q down, Shift faster<br>Slows down near things, scroll changes speed<br>G spawns fish (Free Ride)<br>F back to the boat<br>Tab hide or show this list';
const WALK = 'W A S D to walk, Shift to run<br>Drag to look, scroll to zoom<br>T go into the shop when you are there<br>Q get back in the boat<br>C first person<br>Tab hide or show this list', helpNow = () => { $('#help').innerHTML = free.on ? HELP_FREE : walker.on ? WALK : HELP; };
const MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
// Tab shows or hides the controls list and remembers it. Until it has been used, the list fades out by itself once you drive
const helpBox = $('#help'); function setHelp(on, save) { helpBox.classList.toggle('on', on); helpBox.classList.toggle('off', !on); if (save) try { localStorage.setItem('showControls', on ? 1 : 0); } catch {} }
try { const saved = localStorage.getItem('showControls'); if (saved !== null) setHelp(saved === '1'); } catch {}
addEventListener('keydown', e => { if (shop.on || shop.busy) { shop.key(e); return; } if (e.code === 'Tab' && !inMenu && panel.hidden && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); if (!e.repeat) { const c = helpBox.classList; setHelp(c.contains('off') || !c.contains('on') && (document.body.classList.contains('dash') || +getComputedStyle(helpBox).opacity < .5), true); } return; } if (e.code === 'Escape' && !inMenu) { toMenu(); return; } if (inMenu) return; if (e.target.type === 'range' && e.code.startsWith('Arrow') || e.target.type === 'checkbox' && e.code === 'Space') return; if (e.metaKey || e.ctrlKey) return; if (MOVE.includes(e.code)) { e.preventDefault(); $('#help').classList.add('dim'); } if (e.repeat) return; keys.add(e.code); if (e.code === 'Space' && fishing.active && !free.on) fishing.key(true); if (e.code === 'KeyQ' && !free.on) hopOut(); if (e.code === 'KeyE' && !free.on) { if (walker.on) say('Get back in the boat to fish (Q)'); else fishing.toggle(); } if (e.code === 'KeyX') fishing.release(); if (e.code === 'KeyK') turnKey(); if (e.code === 'KeyT') visitShop(); if (!boat.on && !ign && !free.on && !fishing.active && !walker.on && ['KeyW', 'ArrowUp', 'KeyS', 'ArrowDown'].includes(e.code)) say('The engine is off. Press K to start it'); if (e.code === 'KeyR') { fishing.toggle(false); walker.into(true); helpNow(); boat.reset(); } if (e.code === 'KeyG') spawnFish(); if (e.code === 'KeyH') setMarks(!marksIn.checked); if (e.code === 'KeyF') setFree(!free.on); if (e.code === 'KeyV' && !walker.on) setDash(!dash.on, true); if (e.code === 'KeyC') { if (dash.on) setDash(false); if (free.on) { setFree(false); return; } helm = !helm; orbit.yaw = 0; orbit.pitch = helm ? .27 : .2; } const n = +e.key; if (n >= 1 && n <= SEA_STATES.length) setSea(n - 1); });
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'Space') fishing.key(false); }); addEventListener('blur', () => { keys.clear(); fishing.key(false); });
const cv = renderer.domElement; cv.addEventListener('pointerdown', e => { if (inMenu) return; drag = true; cv.setPointerCapture(e.pointerId); }); cv.addEventListener('pointerup', () => drag = false); cv.addEventListener('pointercancel', () => drag = false);
cv.addEventListener('pointermove', e => { if (!drag || dash.on) return; if (free.on) { free.yaw -= e.movementX * .004; free.pitch = clamp(free.pitch - e.movementY * .004, -1.55, 1.55); return; } orbit.yaw -= e.movementX * .005; orbit.pitch = clamp(orbit.pitch + e.movementY * .004, helm ? -.6 : dive ? -1.2 : -.02, 1.35); orbit.idle = 0; });
cv.addEventListener('wheel', e => { e.preventDefault(); if (inMenu) return; if (free.on) { free.speed = clamp(free.speed * Math.exp(-e.deltaY * .001), .2, 60); return; } orbit.dist = clamp(orbit.dist * Math.exp(e.deltaY * .001), 4.5, 45); }, { passive: false });
// ---- settings menu
const menuBtn = $('#menu'), panel = $('#panel'), timeIn = $('#time'), bloomIn = $('#bloom'); let timeDirty = false, sharpen = 0;
menuBtn.onclick = () => { const open = panel.hidden; panel.hidden = !open; menuBtn.setAttribute('aria-expanded', open); menuBtn.blur(); };
const clock = h => { const m = Math.round(h * 60), H = Math.floor(m / 60) % 24; return `${H % 12 || 12}:${String(m % 60).padStart(2, '0')} ${H < 12 ? 'AM' : 'PM'}`; };
function setTime(h) { hours = h; timeIn.value = h; $('#timeOut').textContent = clock(h); timeIn.setAttribute('aria-valuetext', clock(h)); timeDirty = true; }
function setBloom(v) { bloom.strength = v; bloomIn.value = v; $('#bloomOut').textContent = Math.round(v * 100) + '%'; }
timeIn.oninput = () => setTime(+timeIn.value); bloomIn.oninput = () => setBloom(+bloomIn.value); setTime(hours); setBloom(bloom.strength); timeDirty = false;
const hpIn = $('#hp'), HP = [25, 20000]; function setPower(v) { boat.hp = v; const t = v.toLocaleString('en-US') + ' hp'; hpIn.value = Math.log(v / HP[0]) / Math.log(HP[1] / HP[0]); $('#hpOut').textContent = t; hpIn.setAttribute('aria-valuetext', t); }   // the slider moves in ratios, so small engines get as much room as silly ones
hpIn.oninput = () => { const v = HP[0] * (HP[1] / HP[0]) ** +hpIn.value, s = v < 100 ? 5 : v < 1000 ? 10 : v < 5000 ? 50 : 250; setPower(Math.round(v / s) * s); if (career.free) freeHp[boat.name] = boat.hp; }; setPower(boat.hp);
const engine = new EngineSound(), volIn = $('#vol'); function setVol(v) { engine.volume = v; volIn.value = v; $('#volOut').textContent = v > 0 ? Math.round(v * 100) + '%' : 'Off'; }
let volSaved = .7; try { volSaved = parseFloat(localStorage.getItem('volume') ?? .7); } catch {} setVol(volSaved >= 0 && volSaved <= 1 ? volSaved : .7); volIn.oninput = () => { setVol(+volIn.value); try { localStorage.setItem('volume', volIn.value); } catch {} };
const amb = new Ambience(engine), ambIn = $('#amb'); function setAmb(v) { amb.volume = v; ambIn.value = v; $('#ambOut').textContent = v > 0 ? Math.round(v * 100) + '%' : 'Off'; }
let ambSaved = .7; try { ambSaved = parseFloat(localStorage.getItem('nature') ?? .7); } catch {} setAmb(ambSaved >= 0 && ambSaved <= 1 ? ambSaved : .7); ambIn.oninput = () => { setAmb(+ambIn.value); try { localStorage.setItem('nature', ambIn.value); } catch {} };
for (const ev of ['pointerdown', 'keydown', 'click']) addEventListener(ev, e => { if (e.isTrusted) engine.start(); });
for (const i of [timeIn, bloomIn, hpIn, volIn, ambIn]) i.addEventListener('pointerup', () => i.blur());       // give the keyboard back to the boat
// FPS counter: frames really shown, updated twice a second. The choice is remembered.
const fpsIn = $('#fpsOn'), fpsOut = $('#fps'); let fpsN = 0, fpsT = 0;
function showFps(on) { fpsIn.checked = on; fpsOut.hidden = !on; fpsN = 0; fpsT = performance.now(); fpsOut.textContent = '-- fps'; try { localStorage.setItem('showFps', on ? 1 : 0); } catch {} }
let fpsSaved = false; try { fpsSaved = localStorage.getItem('showFps') === '1'; } catch {} showFps(fpsSaved);
const diveIn = $('#diveOn'); function setDive(on) { dive = on; diveIn.checked = on; if (!on) orbit.pitch = Math.max(orbit.pitch, helm ? -.6 : -.02); try { localStorage.setItem('underwater', on ? 1 : 0); } catch {} }
try { setDive(localStorage.getItem('underwater') === '1'); } catch {} diveIn.onchange = () => setDive(diveIn.checked); diveIn.addEventListener('pointerup', () => setTimeout(() => diveIn.blur()));
fpsIn.onchange = () => showFps(fpsIn.checked); fpsIn.addEventListener('pointerup', () => setTimeout(() => fpsIn.blur()));
function countFps(now) { if (fpsOut.hidden) return; fpsN++; if (now - fpsT >= 500) { fpsOut.textContent = Math.round(fpsN * 1000 / (now - fpsT)) + ' fps'; fpsN = 0; fpsT = now; } }
const dashIn = $('#dashOn'); function setDash(on, tell) { if (on && free.on) setFree(false); dash.set(on); dashIn.checked = on; if (tell) say(on ? 'Dash cam. Press V to go back' : 'Dash cam off'); }
dashIn.onchange = () => setDash(dashIn.checked, true); dashIn.addEventListener('pointerup', () => setTimeout(() => dashIn.blur()));
// rain and wind: strong wind on flat water would look wrong, so calm water gets choppy too, and goes back when it clears up
const rainIn = $('#rainOn'); let calm = -1; function setRain(on, straight) { rainIn.checked = on; weather.set(on, straight); if (on && ocean.state < 3) { calm = ocean.state; setSea(3); } else if (!on) { if (calm >= 0 && ocean.state === 3) setSea(calm); calm = -1; } try { localStorage.setItem('rain', on ? 1 : 0); } catch {} }
rainIn.onchange = () => setRain(rainIn.checked); rainIn.addEventListener('pointerup', () => setTimeout(() => rainIn.blur()));
// ---- the fishing business, and the fishing itself
const career = new Career({ say: t => say(t), bought: k => { if (k === 'boat') useBoat(); } }), fishing = new Fishing({ scene, boat, angler, shoals: fish, ocean, water, shore, spray, wake, gear: () => career.gear(), on: { say: t => say(t), hours: () => hours, landed: c => career.landed(c), keep: c => career.keep(c), sound: (n, v, r, at) => amb.play(n, v, r, at) } });
/** the boat you own, with its engine. The power slider only works in Free Ride */
function useBoat() { const b = career.get('boat'), n = career.free ? freeBoat : b.model; if (boat.name !== n) { fishing.toggle(false); boat.setModel(n); } hpIn.disabled = !career.free; setPower(career.free ? freeHp[n] : b.hp); boatBtns.forEach(x => x.setAttribute('aria-pressed', x.value === (career.free ? freeBoat : b.model))); }
// Free Ride: either boat, picked in Settings. Each remembers its own engine power, and the choice is remembered
const freeHp = { skiff: 25, motorboat: 300 }; let freeBoat = 'motorboat'; try { if (localStorage.getItem('freeBoat') === 'skiff') freeBoat = 'skiff'; } catch {}
function pickBoat(n) { if (!inMenu && !career.free) { say('Go Fishing uses the boat you own. Buy a bigger one in the shop'); return; } freeBoat = n; try { localStorage.setItem('freeBoat', n); } catch {} if (inMenu) { boatBtns.forEach(x => x.setAttribute('aria-pressed', x.value === n)); return; } if (boat.name === n) return; const ran = boat.on; ign = null; angler.reach = 0; useBoat(); boat.crank = false; boat.on = ran; boat.keyIn = boat.keyTurn = ran ? 1 : 0; say(n === 'skiff' ? 'You are in the skiff' : 'You are in the motorboat'); }
const boatBtns = [['skiff', 'Skiff'], ['motorboat', 'Motorboat']].map(([v, t]) => { const b = document.createElement('button'); b.textContent = t; b.value = v; b.onclick = () => { pickBoat(v); b.blur(); }; $('#boats').append(b); b.setAttribute('aria-pressed', v === freeBoat); return b; });
// getting out and walking, and the shop you walk into
const walker = new Walker({ scene, boat, angler, shore, ocean, spray, wake, say: t => say(t) }); walker.onStep = (on, v) => { if (on === 'water') amb.play('splash', .05 + .05 * v, 1.25); };
function hopOut() { if (ign) return; if (walker.on) { walker.into(); return; } fishing.toggle(false); setDash(false); if (walker.out()) { heading = walker.yaw; orbit.yaw = 0; orbit.pitch = helm ? .1 : .16; aimS.set(0, 0, 0); say(toDock() < 9 ? 'The shop is at the end of the dock' : 'Press Q next to the boat to get back in'); helpNow(); } }
const seaRT = new THREE.WebGLRenderTarget(1520, 480, { type: THREE.HalfFloatType, samples: 4 });
/** a picture of the dock and the sea as they are right now, for the shop's windows */
function outside() {
  const D = shore.dock, keep = [camera.position.clone(), camera.quaternion.clone(), camera.fov, camera.aspect, camera.near], P = [80.5, 3.6, D.z + 4]; camera.position.set(...P); camera.lookAt(P[0] - 40, 2.6, D.z - 6); camera.fov = 40; camera.aspect = 1520 / 480; camera.near = .15; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); weather.show(false); dash.pass.enabled = false; const man = angler.root.visible; angler.root.visible = false;
  water.update(camera); water.under(false, camera); breakers.mesh.visible = true; shore.under.value = 0; spray.mesh.visible = sky.dome.visible = true; scene.fog.density = 0; const old = ratio; turns.n = 0; boatPasses(); water.shade(renderer, camera); turns.n = 0; const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(seaRT); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.toneMapping = tm; void old; boat.fine(0); angler.root.visible = man;
  [camera.position, camera.quaternion].forEach((x, i) => x.copy(keep[i])); [camera.fov, camera.aspect, camera.near] = keep.slice(2); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); const y = seaRT.texture; y.repeat.set(1, -1); y.offset.set(0, 1); return { map: y, gain: sky.exposure * .55 };
}
const shop = new Shop({ daylight: () => THREE.MathUtils.smoothstep(SUN.y, -.03, .22), renderer, career, boat, angler, shoals: fish, shore, outside, say: t => say(t), closed: () => { world.scene = scene; world.camera = camera; bloom.strength = +bloomIn.value; renderer.toneMappingExposure = sky.exposure; resize(); useBoat(); last = performance.now(); } });
/** distance from the boat to the dock */
function toDock() { const D = shore.dock, x = clamp(boat.pos.x, D.x - DOCK.len + 2, D.x - 4); return Math.hypot(boat.pos.x - x, boat.pos.z - D.z); }
async function visitShop() { if (shop.busy || shop.on || walker.hop) return; if (walker.on && !walker.atShop()) { say('Walk up to the front of the shop'); return; } if (!walker.on && toDock() > 14) { say('Come to the dock to sell fish and shop'); return; } if (Math.abs(boat.speed) > 2.5) { say('Slow down at the dock first'); return; } fishing.toggle(false); setDash(false); keys.clear(); panel.hidden = true; boat.on = boat.crank = false; boat.keyIn = boat.keyTurn = 0; ign = null; await shop.enter(); if (shop.on) engine.hush(); }
// starting the engine: the key goes in, turns to start, the engine fires and the key springs back. The skiff has a pull cord
let ign = null; function turnKey() { if (ign || free.on || walker.on) return; if (fishing.active) { say('Put the rod away first (E)'); return; } if (boat.on) { boat.on = false; ign = { t: 0, off: true }; say('Engine off'); } else ign = { t: 0 }; }
function ignition(dt) {
  if (!ign) return; const i = ign, t = i.t += dt, s = (a, b) => THREE.MathUtils.smoothstep(t, a, b), key = boat.name === 'motorboat';
  if (i.off) { if (!key) { ign = null; return; } angler.reach = s(0, .35) * (1 - s(1.1, 1.5)); boat.keyTurn = 1 - s(.35, .55); boat.keyIn = 1 - s(.75, 1.0); if (t > 1.5) ign = null; return; }
  const at = key ? 1.25 : .75, fire = at + (key ? .84 : .66); if (key) { angler.reach = s(0, .38) * (1 - s(fire + .3, fire + .8)); boat.keyIn = s(.38, .68); boat.keyTurn = s(.80, .95) + s(at - .1, at) * (1 - s(fire + .05, fire + .2)); } else angler.reach = s(0, .5) * .6 + s(at, at + .22) * .4 - s(fire, fire + .5);
  if (!i.lit && t > at) { i.lit = true; boat.crank = true; engine.ignite(key ? 1 : 1.25); } if (!boat.on && t > fire) { boat.on = true; boat.crank = false; boat.rpm = 1500; } if (t > fire + .9) { angler.reach = 0; ign = null; }
}
function play(freeRide) {
  walker.into(true); helpNow(); setTimeout(() => shop.load().catch(() => {}), 4000);                    // the shop's files come in quietly while you play
  career.free = freeRide; inMenu = false; keys.clear(); panel.hidden = true; mainMenu.show(false); document.activeElement?.blur(); $('#help').classList.remove('dim'); useBoat(); ign = null; boat.on = boat.crank = false; boat.keyIn = boat.keyTurn = 0; career.show(); if (!freeRide && !career.level('finder') && marksIn.checked) setMarks(false);
  if (!freeRide) { const D = shore.dock; boat.pos.set(D.x - DOCK.len - 1.8, 0, D.z + 4.6); boat.q.setFromAxisAngle(UP, Math.PI / 2); boat.reset(); focus.copy(boat.pos); heading = Math.PI / 2; menuMix = 0; } say(boat.name === 'skiff' ? 'Press K to pull the cord, or E to fish right here' : 'Press K to put the key in and start the engine');
}
const marksIn = $('#marksOn'); function setMarks(on) { if (on && !career.free && !career.level('finder')) { marksIn.checked = false; say('You need the fish finder from the shop'); return; } marksIn.checked = on; fish.mark.value = on ? .5 : 0; sharpFish = on; resize(); try { localStorage.setItem('fishMarks', on ? 1 : 0); } catch {} }
let marksSaved = false; try { marksSaved = localStorage.getItem('fishMarks') === '1'; } catch {} setMarks(marksSaved); marksIn.onchange = () => setMarks(marksIn.checked); marksIn.addEventListener('pointerup', () => setTimeout(() => marksIn.blur()));
// fish spawner: drops a school in front of the free cam, or just ahead of the boat
const fishIn = $('#fishN'), fishOut = $('#fishOut'), note = $('#note'); let noteT = 0; function say(t) { note.textContent = t; note.hidden = false; clearTimeout(noteT); noteT = setTimeout(() => { note.hidden = true; }, 2200); }
function spawnFish(n = +fishIn.value) {
  if (!career.free) { say('Spawning fish only works in Free Ride'); return 0; }
  const d = new THREE.Vector3(0, 0, -1), a = free.on; d.applyQuaternion(a ? camera.quaternion : boat.q); const p = d.multiplyScalar(a ? 4 : 9).add(a ? camera.position : boat.pos), got = fish.spawn(n, p.x, p.z, a ? p.y : undefined);
  say(got ? `Added ${got}: ${fish.last.name.toLowerCase()}. ${fish.spawned} spawned so far` : fish.size >= 400 ? 'That is the most fish the game can hold' : fish.trough > 2 ? 'Too shallow for fish in waves this big' : 'Too shallow for fish here'); return got;
}
fishIn.oninput = () => { fishOut.textContent = fishIn.value; }; fishIn.addEventListener('pointerup', () => fishIn.blur()); $('#fishAdd').onclick = e => { spawnFish(); e.currentTarget.blur(); }; $('#fishClear').onclick = e => { const n = fish.spawned; fish.clear(); say(n ? `Removed ${n} spawned fish` : 'No spawned fish to remove'); e.currentTarget.blur(); };
const seaBtns = SEA_STATES.map((s, i) => { const b = document.createElement('button'); b.textContent = s.name; b.onclick = () => { setSea(i); b.blur(); }; $('#sea').append(b); return b; });
function setSea(i) { ocean.setState(i); shore.uniforms.uSurf.value = SURF_H[i]; seaBtns.forEach((b, j) => b.setAttribute('aria-pressed', j === i)); } setSea(2); try { if (localStorage.getItem('rain') === '1') setRain(true, true); } catch {}

const waterBtns = WATERS.map((w, i) => { const b = document.createElement('button'); b.textContent = w.name; b.onclick = () => { setWater(i); b.blur(); }; $('#water').append(b); return b; });
function setWater(i) { water.setWater(i); waterBtns.forEach((b, j) => b.setAttribute('aria-pressed', j === i)); } setWater(0);

// ---- main menu: the boat runs a wide circle in open water, seen from ahead on its left side
let inMenu = false, menuMix = 0; const CIRCLE = { x: -75, z: 30, r: 68 }, menuQ = new THREE.Quaternion(), menuM = new THREE.Matrix4(), menuEye = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const mainMenu = createMenu($('#main'), { play: () => play(false), free: () => play(true), settings: () => { panel.hidden = !panel.hidden; }, controls: v => { if (v) panel.hidden = true; }, log: v => { if (v) panel.hidden = true; } });
// the menu camera drifts a little toward the mouse
const drift = { x: 0, y: 0, tx: 0, ty: 0 }, still = matchMedia('(prefers-reduced-motion: reduce)');
addEventListener('pointermove', e => { if (inMenu) { drift.tx = e.clientX / innerWidth * 2 - 1; drift.ty = e.clientY / innerHeight * 2 - 1; } }); document.addEventListener('pointerleave', () => { drift.tx = drift.ty = 0; });
function toMenu(quick) {
  fishing.toggle(false); walker.into(true); helpNow(); ign = null; angler.reach = 0; boat.on = true; boat.crank = false; boat.keyIn = boat.keyTurn = 1; if (free.on) setFree(false); setDash(false); helm = false; inMenu = true; keys.clear(); panel.hidden = true; menuBtn.setAttribute('aria-expanded', false); mainMenu.show(true); orbit.yaw = 0; orbit.pitch = .2; orbit.dist = 9.5;
  const d = Math.hypot(boat.pos.x - CIRCLE.x, boat.pos.z - CIRCLE.z); if (quick || Math.abs(d - CIRCLE.r) > 30) { boat.pos.set(CIRCLE.x + CIRCLE.r, 0, CIRCLE.z); boat.q.identity(); boat.reset(); boat.vel.set(0, 0, -12); boat.throttle = 1; heading = 0; focus.copy(boat.pos); }
}
$('#toMain').onclick = () => toMenu();
function autopilot() { const a = Math.atan2(boat.pos.z - CIRCLE.z, boat.pos.x - CIRCLE.x) - .42, x = CIRCLE.x + CIRCLE.r * Math.cos(a) - boat.pos.x, z = CIRCLE.z + CIRCLE.r * Math.sin(a) - boat.pos.z, i = boat.wakeInfo, l = Math.hypot(x, z) || 1; return clamp((i.fz * x - i.fx * z) / l * 2.2, -1, 1); }

// ---- camera
/** keep the camera off the ground, and above the water unless the underwater camera is on */
function keepClear(p, gap) {
  const deep = dive || free.on;                                           // free cam may always dive
  const s = ocean.sample(p.x, p.z, 0, [0, 0])[0], bed = water.bedHeight(p.x, p.z, (x, z, c) => shore.sample(x, z, c)); p.y = Math.max(p.y, Math.max(shore.height(p.x, p.z), deep ? bed : -99) + (free.on ? .04 : bed > s - .6 ? .7 : .35)); const skin = free.on ? .05 : .16;
  if (!deep) p.y = Math.max(p.y, s + gap); else if (Math.abs(p.y - s) < skin) p.y = s + (p.y < s ? -skin : skin);   // never half in, half out
}
/** free cam: roughly how many metres to the closest thing (ground, water, boat, dock, plants). Close up it flies slower and can see things right in front of the lens */
const local = new THREE.Vector3(), turn = new THREE.Quaternion();
function room(p) {
  if (wet) return .15; const D = shore.dock; let d = Math.min(p.y - shore.height(p.x, p.z), Math.abs(p.y - ocean.sample(p.x, p.z, 0, [0, 0])[0]));
  local.copy(p).sub(boat.group.position).applyQuaternion(turn.copy(boat.q).invert()); d = Math.min(d, Math.hypot(Math.max(Math.abs(local.x) - 1.3, 0), Math.max(local.y - 2.2, -local.y - .8, 0), Math.max(Math.abs(local.z) - 3.9, 0)));
  if (p.y < 6 && p.x > D.x - 40 && p.x < D.x + 20 && Math.abs(p.z - D.z) < 16) d = Math.min(d, .3);      // dock and hut
  if (p.y < 14) for (const n in shore.kinds) { const k = shore.kinds[n], q = k.list[0]; if (q) d = Math.min(d, Math.max(q.d - k.r * .6, .15)); }                       // the lists are kept nearest first
  return Math.max(d, 0);
}
let heading = 0; const focus = boat.pos.clone(), fw = new THREE.Vector3(), eye = new THREE.Vector3(), aim = new THREE.Vector3(), aimS = new THREE.Vector3(); let showK = 0, walkR = 3.5; const v3a = new THREE.Vector3();
function updateCamera(dt) {
  camera.near = .15;
  if (!walker.on) { fw.set(0, 0, -1).applyQuaternion(boat.q); const hd = Math.atan2(-fw.x, -fw.z); let d = hd - heading; d = Math.atan2(Math.sin(d), Math.cos(d)); heading += d * (1 - Math.exp(-dt * 2.4)); }
  orbit.idle += dt; if (!drag && orbit.idle > 3 && Math.abs(boat.speed) > 3) orbit.yaw *= Math.exp(-dt * 1.2);
  if (free.on) {
    const k = (...c) => c.some(x => keys.has(x)) ? 1 : 0, near = room(camera.position), v = free.speed * mix(.15, 1, clamp(near / 2, 0, 1)) * (k('ShiftLeft', 'ShiftRight') ? 4 : 1) * dt; camera.quaternion.setFromEuler(new THREE.Euler(free.pitch, free.yaw, 0, 'YXZ'));
    aim.set(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), 0, k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp')).applyQuaternion(camera.quaternion); aim.y += k('KeyE', 'Space') - k('KeyQ'); camera.position.addScaledVector(aim, v); camera.fov = 60; keepClear(camera.position, .3); camera.near = clamp(room(camera.position) * .1, .02, .15);
  } else if (dash.on && !inMenu) {
    dash.aim(camera, dt);
  } else if (walker.on) {                                                  // on foot: over the shoulder, or from the player's eyes
    const a = heading + orbit.yaw, c = Math.cos(orbit.pitch), W = walker.pos, m = aimS.lengthSq() ? aimS : aimS.copy(W); m.x += (W.x - m.x) * (1 - Math.exp(-dt * 12)); m.z += (W.z - m.z) * (1 - Math.exp(-dt * 12)); m.y += (W.y - m.y) * (1 - Math.exp(-dt * 7));
    if (helm) { camera.near = .05; eye.copy(angler.eye).applyAxisAngle(UP, walker.yaw).add(W); camera.position.copy(eye); camera.quaternion.setFromEuler(new THREE.Euler(-orbit.pitch, a, 0, 'YXZ')); camera.fov = 68; }
    else { if (!drag && orbit.idle > 1.2 && walker.v > .5) { let d = walker.yaw - a; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < 2.4) orbit.yaw += d * (1 - Math.exp(-dt * .9)); } let r = clamp(orbit.dist * .37, 1.5, 9); const o = v3a.set(Math.sin(a) * c, Math.sin(orbit.pitch), Math.cos(a) * c); aim.set(m.x + Math.cos(a) * .30, m.y + 1.50, m.z - Math.sin(a) * .30); for (let q = .4; q < r; q += .2) { const x = aim.x + o.x * q, z = aim.z + o.z * q, y = aim.y + o.y * q, [s, t] = walker.shop(x, z); if (shore.height(x, z) > y - .15 || Math.abs(s) < 3.9 && t > -3.2 && t < 3.2 && y > shore.hut.position.y + (t > 2.1 ? 2.0 : -1)) { r = Math.max(.8, q - .25); break; } } while (r > 1 && walker.solid(aim.x + o.x * r, aim.z + o.z * r)) r -= .2; walkR += (r - walkR) * (1 - Math.exp(-dt * (r < walkR ? 20 : 4))); eye.copy(aim).addScaledVector(o, walkR); keepClear(eye, .25); camera.position.copy(eye); camera.lookAt(aim); camera.fov = 56 + walker.v * .8; }
  } else if (helm) {
    camera.near = .05; camera.position.copy(eye.copy(angler.eye).applyQuaternion(boat.q).add(boat.group.position)); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-orbit.pitch, orbit.yaw, 0, 'YXZ')); camera.quaternion.copy(boat.q).multiply(q); camera.fov = 68;
  } else if (fishing.active) {                                             // over the shoulder of whoever is fishing
    if (fishing.state === 'fight' && !drag && orbit.idle > .6) { let d = fishing.ang - heading - orbit.yaw; orbit.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-dt * 1.6)); } showK += ((fishing.state === 'land' ? 1 : 0) - showK) * (1 - Math.exp(-dt * 3)); const a = heading + orbit.yaw + 2.75 * showK, c = Math.cos(orbit.pitch), r = mix(clamp(orbit.dist * .36, 1.9, 9), 1.75, showK);      // comes round to the front to show the catch
    aim.copy(angler.eye).applyQuaternion(boat.q).add(boat.group.position); const m = aimS.lengthSq() ? aimS.lerp(aim, 1 - Math.exp(-dt * 5)) : aimS.copy(aim); eye.set(Math.sin(a) * c + Math.cos(a) * .22, Math.sin(orbit.pitch) * (1 - .8 * showK), Math.cos(a) * c - Math.sin(a) * .22).multiplyScalar(r).add(m); eye.y += .12; keepClear(eye, .3); camera.position.copy(eye); aim.set(m.x - Math.sin(a) * 3 + Math.cos(a) * .3, m.y - .25 - mix(Math.sin(orbit.pitch) * 2.2, .35, showK), m.z - Math.cos(a) * 3 - Math.sin(a) * .3); camera.lookAt(aim); camera.fov = 55;
  } else {
    aimS.set(0, 0, 0); focus.x = boat.pos.x; focus.z = boat.pos.z; focus.y += (boat.pos.y - focus.y) * (1 - Math.exp(-dt * 4)); const a = heading + orbit.yaw, c = Math.cos(orbit.pitch), r = orbit.dist + clamp(boat.speed, 0, 22) * .10;
    eye.set(Math.sin(a) * c, Math.sin(orbit.pitch), Math.cos(a) * c).multiplyScalar(r).add(focus); eye.y += .55; keepClear(eye, .45);
    camera.position.copy(eye); aim.copy(focus); aim.y += .75 - clamp(-orbit.pitch * 2, 0, .9); camera.lookAt(aim); camera.fov = 52 + clamp(boat.speed, 0, 22) * .35 + clamp(boat.speed - 22, 0, 30) * .22;
  }
  if (menuMix > 0 || inMenu) {
    menuMix = clamp(menuMix + (inMenu ? dt / 1.2 : -dt / 1.7), 0, 1); const m = menuMix * menuMix * (3 - 2 * menuMix), s = Math.sin(heading), c = Math.cos(heading), at = (r, f, y) => menuEye.set(boat.pos.x + c * r - s * f, y, boat.pos.z - s * r - c * f);   // r = to starboard, f = ahead
    const e = still.matches ? 0 : 1 - Math.exp(-dt * 3); drift.x += (drift.tx - drift.x) * e; drift.y += (drift.ty - drift.y) * e;
    aim.copy(at(.1 - drift.x * .12, .3, focus.y + .45 - drift.y * .06)); at(-4.6 - drift.x * .8, 8.4 - drift.x * .35, focus.y + 1.75 - drift.y * .35); const sy = ocean.sample(menuEye.x, menuEye.z, 0, [0, 0])[0]; menuEye.y = Math.max(menuEye.y, sy + .8); menuQ.setFromRotationMatrix(menuM.lookAt(menuEye, aim, UP));
    camera.position.lerp(menuEye, m); camera.quaternion.slerp(menuQ, m); camera.fov = mix(camera.fov, 44, m);
  }
  const v = window.game?.view; if (v) { camera.position.set(...v.p); camera.lookAt(...v.t); camera.fov = 52; }   // fixed camera for tests
  camera.updateProjectionMatrix(); if (menuMix > 0 && !v) { camera.projectionMatrix.elements[8] = -.36 * menuMix * menuMix * (3 - 2 * menuMix); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); }   // boat to the right, room for the signs
  camera.updateMatrixWorld(); const c = camera.position; angler.head.visible = !helm || free.on || inMenu; wet = (!helm || walker.on) && !dash.on && c.y < ocean.sample(c.x, c.z, 0, [0, 0])[0];
}

// ---- main loop
let auto = null;                                                        // used by automated tests
function tick(dt) {
  const k = (...c) => c.some(x => keys.has(x)) ? 1 : 0;
  boat.input.throttle = auto ? auto.throttle : inMenu ? clamp((16.5 - boat.vel.length()) / 2, .15, 1) : free.on || fishing.active || walker.on ? 0 : k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown', 'Space'); boat.input.steer = auto ? auto.steer : inMenu ? autopilot() : free.on || fishing.active || walker.on ? 0 : k('KeyA', 'ArrowLeft') - k('KeyD', 'ArrowRight');
  if (auto?.throttle) boat.on = true; ocean.update(dt); ignition(dt); boat.update(dt); stroll(dt, k); fishing.update(dt, heading + orbit.yaw, free.on ? 0 : k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), inMenu); angler.update(dt, fishing.pose, helm && !fishing.active && !walker.on ? clamp(orbit.yaw, -1.2, 1.2) * .9 : 0); fishing.draw(dt); if (!career.free) career.work(dt); breakers.update(dt, camera.position); spray.update(dt); bubbles.update(dt, boat, dive || free.on || wet); fish.update(dt, boat); wake.update(dt, ocean.time, boat.wakeInfo); trail.update(dt, ocean.time, boat.wakeInfo);
}
/** walking goes where the camera looks */
function stroll(dt, k) {
  if (!walker.on) { shore.uniforms.uMan.value.w = 0; return; } const a = heading + orbit.yaw, A = game.walkTo, f = free.on ? 0 : k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), r = free.on ? 0 : k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), l = Math.hypot(f, r) || 1; let x = (-Math.sin(a) * f + Math.cos(a) * r) / l, z = (-Math.cos(a) * f - Math.sin(a) * r) / l; if (A) { x = A[0] - walker.pos.x; z = A[1] - walker.pos.z; const d = Math.hypot(x, z); if (d < .25) game.walkTo = null; x /= d || 1; z /= d || 1; }
  walker.update(dt, x, z, k('ShiftLeft', 'ShiftRight') || !!game.run_); if (!walker.on) { aimS.set(0, 0, 0); orbit.yaw = 0; orbit.pitch = helm ? .27 : .2; helpNow(); } const p = walker.pos; shore.uniforms.uMan.value.set(p.x, p.y, p.z, walker.on && SUN.y > .02 ? 1 : 0);
}
const veilC = new THREE.Color();
function underLight() {                                                  // the colour everything fades to down there; same sums as veil() in water.js
  const u = water.uniforms, f = (a, s, A, S) => s / (a + s) * (A * .95 + S * .4 * Math.max(SUN.y, 0)) * .62 * .85 * Math.exp(Math.min(camera.position.y, 0) * .05), a = u.uAbs.value, s = u.uSca.value;
  veilC.setRGB(f(a.x, s.x, sky.amb.x ?? sky.amb.r, sky.sunC.r), f(a.y, s.y, sky.amb.y ?? sky.amb.g, sky.sunC.g), f(a.z, s.z, sky.amb.z ?? sky.amb.b, sky.sunC.b)); scene.fog.color.copy(veilC); scene.fog.density = .55 * (a.y + s.y); renderer.setClearColor(veilC, 1); shore.cull(camera);
}
function hear(dt, inside) { amb.update(dt, { cam: camera, boat, fishing, weather, ocean, shore, wet, menu: inMenu, inside }); }
function draw(dt) {
  if (weather.update(dt, camera)) { applyTime(true); sharpen = .8; } else if (timeDirty) { timeDirty = false; applyTime(true); sharpen = .2; } else if (sharpen > 0 && (sharpen -= dt) <= 0) applyTime(false);
  water.deepen(SEA_STATES[ocean.state].deep || 1, dt); shore.sea(SEA_STATES[ocean.state].big || 0, water.uniforms.uBed.value, dt); updateCamera(dt); water.reach = 2 + (SEA_STATES[ocean.state].big || 0); water.update(camera); const u = water.uniforms; u.uBoat.value.copy(boat.group.position); u.uFwd.value.set(boat.wakeInfo.fx, boat.wakeInfo.fz); u.uBS.value = boat.wakeInfo.s; u.uTime.value = ocean.time;
  dash.pass.enabled = dash.on && menuMix < .02; dash.update(camera, dt, hours); const mid = walker.on ? walker.pos : boat.pos; sun.target.position.copy(mid); sun.position.copy(mid).addScaledVector(SUN, 20);
  if (sharpen <= 0) shore.shadows(); water.under(wet, camera); breakers.mesh.visible = !wet; shore.under.value = wet ? 1 : 0; spray.mesh.visible = sky.dome.visible = !wet; bubbles.show(wet); fish.show(camera); scene.updateMatrixWorld(); fish.group.visible = wet; if (wet) { weather.show(false); fineBoat(); underLight(); renderer.shadowMap.needsUpdate = true; turns.n = 0; } else { scene.fog.density = 0; boatPasses(); water.uMarks.value = fish.mark.value; water.shade(renderer, camera); } output.uniforms.uGlow.value = bloom.enabled ? 1 : 0; if (fish.mark.value) { const r = Math.max(1.6, innerHeight * ratio / 480); output.uniforms.uLine.value.set(r / (innerWidth * ratio), r / (innerHeight * ratio)); } else output.uniforms.uLine.value.set(0, 0); composer.render(dt);
  engine.update(boat, camera, wet, inMenu); hear(dt);
  $('#kn').textContent = Math.abs(boat.speed * 1.94384).toFixed(0); const t = boat.throttle; $('#thr i').style.cssText = `transform:scaleX(${Math.abs(t)});background:${t < 0 ? '#ffb25c' : '#fff'}`; { const t = inMenu || fishing.active || free.on || walker.hop ? '' : walker.on ? walker.atShop() ? 'T: go into the shop' : walker.near() ? 'Q: get back in the boat' : '' : Math.abs(boat.speed) < 1.6 && toDock() < 14 ? toDock() < 5 ? 'Q: get out and walk     T: straight to the shop' : 'T: straight to the shop' : ''; if (tip.textContent !== t) tip.textContent = t; if (tip.hidden === !!t) tip.hidden = !t; } $('#gear').textContent = !boat.on ? 'Engine off' : t > .03 ? 'Forward' : t < -.03 ? 'Reverse' : 'Neutral';
}
const tip = $('#tip'); let last = 0;
// Sharpness serves smoothness: 60 frames a second comes first. Late frames bring it down one step at once; it only goes back up after a long clean run,
// and it remembers the step that was too much, so it does not keep trying it and stuttering.
// The first step down only touches the water, the most expensive part; the boat and the islands stay sharp
const WET = strong ? [.7, .7, .8, .8, 1] : [.62, .6, .58, .56, .7], STEPS = [.7, .8, .9, 1, 1].map(x => x * RMAX), top = STEPS.length - 1, pace = { n: 0, late: 0, sum: 0, clean: 0, ceil: top, floor: 0, hold: 0, wait: 120, skip: 30, ms: 16.7 };   // never below 70% of full Retina: lower looks blocky
let step = top; ratio = STEPS[step]; wet1 = WET[step]; resize(); scene.matrixWorldAutoUpdate = false;      // everything is put in place once per picture (in draw), not again for each of the passes
function setStep(i) { step = i; ratio = STEPS[i]; wet1 = WET[i]; resize(); pace.skip = 8; pace.clean = 0; }
function sharpness(dt) {
  if (!document.hasFocus() && !game.force) pace.skip = 30;                // in the background the system slows the page down; that says nothing about the game
  if (pace.skip > 0) { pace.skip--; pace.n = pace.late = pace.sum = 0; return; }
  pace.n++; pace.sum += dt; if (dt > .0215) pace.late++; pace.hold -= dt; if (pace.hold <= 0) { pace.ceil = top; pace.floor = 0; }
  if (pace.n < 40) return; const bad = pace.late / pace.n, t = pace.sum; pace.ms = t / pace.n * 1000; pace.n = pace.late = pace.sum = 0;
  if (bad > .09 && step > pace.floor) { pace.ceil = step - 1; pace.hold = pace.wait; pace.wait = Math.min(pace.wait * 2, 1800); setStep(Math.max(pace.floor, step - (bad > .4 ? 2 : 1))); }
  else if (bad > .03) pace.clean = 0; else if ((pace.clean += t) > 6 && step < pace.ceil) setStep(step + 1);
}
function frame(now) {
  requestAnimationFrame(frame); countFps(now); const raw = (now - last) / 1000; last = now; if (raw > .5 || raw <= 0 || game.paused) return; const dt = Math.min(raw, 1 / 20); sharpness(raw); if (shop.on) { indoors(dt); return; } tick(dt); draw(dt);   // sharpness first: changing it wipes the canvas, so it must be drawn again before it is shown
}
/** inside the shop only the shop is drawn; the sea waits */
function indoors(dt) { if (!career.free) career.work(dt); shop.update(dt); hear(dt, true); world.scene = shop.scene; world.camera = shop.camera; renderer.toneMappingExposure = 1.7; bloom.strength = .16; output.uniforms.uGlow.value = 1; output.uniforms.uLine.value.set(0, 0); dash.pass.enabled = false; renderer.shadowMap.needsUpdate = true; renderer.clippingPlanes = shopCut; composer.render(dt); renderer.clippingPlanes = []; }
const shopCut = [shop.cut];
toMenu(true); menuMix = 1; await step_(.85); for (let i = 0; i < 150; i++) { tick(1 / 60); if (i % 30 === 29) await step_(.85 + .11 * (i + 1) / 150); }                                 // the boat is already up to speed when the picture appears
draw(1 / 60); await step_(1); $('#load').remove(); requestAnimationFrame(frame);
window.game = { amb, walker, shop, hopOut, indoors, step: () => step, passes: boatPasses, waterScale(v) { wet1 = v; resize(); }, angler, fishing, career, play, turnKey, visitShop, weather, setRain, breakers, dash, setDash, engine, toMenu, menu: () => [inMenu, menuMix], free, setFree, setDive, isWet: () => wet, sharpness, setStep, pace, STEPS, shore, composer, bloom, reflRT, refrRT, scene, setWater, setPower, setTime, setBloom, sky,  stats: () => ({ ms: pace.ms, ratio }),  boat, ocean, wake, trail, water, camera, orbit, renderer, spray, bubbles, fish, spawnFish, setMarks, setSea, pickBoat, run(sec, input, dt = 1 / 60) { auto = input || null; for (let t = 0; t < sec; t += dt) { tick(dt); updateCamera(dt); } draw(dt); auto = null; } };
