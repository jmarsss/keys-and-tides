// The outboard's sound: real recordings, played faster or slower with the engine and blended into each other as the revs change.
// The loops are cut by tools/make_engine_loops.py, which also measures the engine speed each one was recorded at (rpm below).
const LOOPS = { idle: 670, fast: 1328, high: 5923, burble: 0 }, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ss = (v, a, b) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const SCREAM = .24;                                                      // how much higher than recorded the engine sings near full revs
const BUBBLES = .26;                                                      // how loud the bubbling water is next to the engine
export class EngineSound {
  constructor() { this.volume = .7; this.files = Promise.all(Object.keys(LOOPS).map(n => fetch(new URL(`../assets/sounds/${n}.flac`, import.meta.url)).then(r => { if (!r.ok) throw new Error('missing sound ' + n); return r.arrayBuffer(); }))); this.files.catch(e => console.warn(e.message)); }
  /** builds the player in any audio context and returns where the sound comes out */
  async build(c) {
    const data = await this.files, bufs = await Promise.all(data.map(d => c.decodeAudioData(d.slice(0)))), mix = new GainNode(c); this.L = {}; this.c = c; this.wob = 0;
    this.tone = new BiquadFilterNode(c, { type: 'lowpass', frequency: 6000, Q: .3 }); this.body = new BiquadFilterNode(c, { type: 'lowshelf', frequency: 160, gain: 0 });
    Object.keys(LOOPS).forEach((n, i) => {
      const s = new AudioBufferSourceNode(c, { buffer: bufs[i], loop: true }), g = new GainNode(c, { gain: 0 }); let o = s; if (n === 'idle' || n === 'fast') o = o.connect(new BiquadFilterNode(c, { type: 'highshelf', frequency: 420, gain: 9 }));   // these two were recorded a little way off; bring the mechanical detail forward
      o.connect(g).connect(n === 'burble' ? mix : this.tone); s.start(0, bufs[i].duration * .37 * i % bufs[i].duration); this.L[n] = { s, g };
    });
    this.tone.connect(this.body).connect(mix); return mix;
  }
  /** rpm, load 0..1, wet = propeller in the water 0..1 */
  drive(rpm, load, wet, hp, k = .035) {
    const t = this.c.currentTime, set = (p, v) => k ? p.setTargetAtTime(v, t, k) : p.setValueAtTime(v, t), L = this.L; this.wob += ((Math.random() - .5) * .05 - this.wob) * .06; const r = rpm * (1 + this.wob * ss(rpm, 1600, 700)) * (1 + SCREAM * ss(rpm, 2800, 6200));
    const a = ss(rpm, 780, 1150), b = ss(rpm, 2100, 3300), push = .55 + .45 * load, lvl = { idle: Math.cos(a * Math.PI / 2) * .8, fast: Math.sin(a * Math.PI / 2) * Math.cos(b * Math.PI / 2) * push, high: Math.sin(b * Math.PI / 2) * push * (.8 + .25 * ss(rpm, 3000, 6000)) };
    for (const n in lvl) { set(L[n].g.gain, lvl[n]); set(L[n].s.playbackRate, clamp(r / LOOPS[n], .3, 3)); }
    set(L.burble.g.gain, wet * BUBBLES * (1 - .62 * ss(rpm, 1200, 4500))); set(L.burble.s.playbackRate, .88 + .45 * clamp(rpm / 6000, 0, 1)); set(this.tone.frequency, 2600 + 13000 * load * load + 5000 * (1 - wet)); set(this.body.gain, clamp((hp - 150) / 75, -1, 5));
  }
  /** browsers only allow sound after a click or key press, so this is called from the first one */
  async start() {
    if (this.ctx) { if (!document.hidden) this.ctx.resume(); return; } if (!window.AudioContext) return; const c = this.ctx = new AudioContext({ latencyHint: 'interactive' });
    let n; try { n = await this.build(c); } catch { return; } this.far = new BiquadFilterNode(c, { type: 'lowpass', frequency: 9000, Q: .4 }); this.gain = new GainNode(c, { gain: 0 }); this.pan = new StereoPannerNode(c); this.limit = new DynamicsCompressorNode(c, { threshold: -10, ratio: 5, attack: .004, release: .18 });
    this.body2 = new GainNode(c, { gain: 0 }); n.connect(this.body2).connect(this.far).connect(this.gain).connect(this.pan).connect(this.limit).connect(c.destination); this.ready = true;
    fetch(new URL('../assets/sounds/start.wav', import.meta.url)).then(r => r.arrayBuffer()).then(b => c.decodeAudioData(b)).then(b => { this.startBuf = b; }).catch(() => {}); document.addEventListener('visibilitychange', () => document.hidden ? c.suspend() : c.resume());
  }
  /** the real start of a Mercury outboard: the starter turns it over for about half a second, it fires, and the running sound takes over */
  ignite(rate = 1) { this.lit = this.ctx ? this.ctx.currentTime : -99; if (!this.ready || !this.startBuf) return; const s = new AudioBufferSourceNode(this.ctx, { buffer: this.startBuf, playbackRate: rate }); s.connect(new GainNode(this.ctx, { gain: .8 })).connect(this.far); s.start(); }
  hush() { if (this.ready) this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, .1); }
  /** louder and clearer up close, softer and duller far away, muffled when the camera is under water */
  update(boat, cam, wet, menu) {
    if (!this.ready) return; const t = this.ctx.currentTime, set = (p, v, k = .06) => p.setTargetAtTime(v, t, k), m = boat.motor.matrixWorld.elements, c = cam.position, dx = m[12] - c.x, dy = m[13] - c.y, dz = m[14] - c.z, d = Math.hypot(dx, dy, dz), e = cam.matrixWorld.elements;
    this.drive(boat.rpm * (boat.name === 'skiff' ? 1.22 : 1), boat.load, boat.propWet, boat.hp); const run = ss(boat.rpm, 260, 560) * ss(t - (this.lit ?? -99), 1.0, 2.6); set(this.body2.gain, run);
    set(this.gain.gain, this.volume ** 1.6 * 4 / (1 + (d / 7) ** 1.35) * (.55 + .45 * clamp(boat.rpm / 5000, 0, 1)) * (menu ? .35 : 1) * (wet ? .8 : 1)); set(this.far.frequency, wet ? 480 : clamp(14000 / (1 + d / 28), 700, 14000)); set(this.pan.pan, clamp((dx * e[0] + dy * e[1] + dz * e[2]) / Math.max(d, .5) * .75, -.75, .75));
  }
}
