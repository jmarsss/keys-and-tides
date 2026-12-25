// Everything you hear besides the engine: rain, wind, waves on the beach, water against the hull, the reel, the cast and splashes. All real recordings.
// The files are cut by tools/make_game_sounds.py. They play through the same audio player as the engine (src/engine.js), which starts with the first click or key.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ss = (v, a, b) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const LOOPS = ['rain', 'wind', 'waves', 'hull', 'reel', 'drag'], ONCE = ['cast', 'splash', 'plop'];
const SURF = [.14, .40, .60, .75, .9, 1.1], LAP = [.25, .6, .85, 1, 1, .9];                       // how loud the beach and the hull are in each of the six waters
const REACH = [4, 10, 20, 36, 60], DIRS = Array.from({ length: 12 }, (_, i) => [Math.sin(i / 12 * 6.2832), Math.cos(i / 12 * 6.2832)]);

export class Ambience {
  constructor(engine) { this.engine = engine; this.volume = .7; this.L = {}; this.B = {}; this.look = 0; this.near = 999; this.side = 0; this.level = {}; }
  async load(c) {
    this.c = c; this.out = new GainNode(c, { gain: 0 }); this.tone = new BiquadFilterNode(c, { type: 'lowpass', frequency: 16000, Q: .3 }); this.limit = new DynamicsCompressorNode(c, { threshold: -8, ratio: 6, attack: .003, release: .2 }); this.tone.connect(this.out).connect(this.limit).connect(c.destination);
    await Promise.all([...LOOPS, ...ONCE].map(async n => {
      const r = await fetch(new URL(`../assets/sounds/${n}.flac`, import.meta.url)); if (!r.ok) throw new Error('missing sound ' + n); const buffer = await c.decodeAudioData(await r.arrayBuffer()); this.B[n] = buffer; if (!LOOPS.includes(n)) return;
      const s = new AudioBufferSourceNode(c, { buffer, loop: true }), f = new BiquadFilterNode(c, { type: 'lowpass', frequency: 16000, Q: .3 }), g = new GainNode(c, { gain: 0 }), p = new StereoPannerNode(c); s.connect(f).connect(g).connect(p).connect(this.tone); s.start(0, Math.random() * buffer.duration); this.L[n] = { s, f, g, p };
    })); this.ready = true;
  }
  /** a sound that plays once. at: where it happens, or nothing for right here */
  play(n, vol = 1, rate = 1, at) {
    if (!this.ready || this.c.state !== 'running' || vol < .01) return; let pan = 0; if (at && this.cam) { const [d, s] = this.from(at.x, at.y, at.z); vol /= 1 + (d / 9) ** 1.4; pan = s * .8; } const s = new AudioBufferSourceNode(this.c, { buffer: this.B[n], playbackRate: rate * (.94 + Math.random() * .12) }); s.connect(new GainNode(this.c, { gain: vol })).connect(new StereoPannerNode(this.c, { pan })).connect(this.tone); s.start(); this.last = n; this.count = (this.count || 0) + 1;
  }
  /** how far away something is, and how far to the right */
  from(x, y, z) { const e = this.cam.matrixWorld.elements, dx = x - e[12], dy = y - e[13], dz = z - e[14], d = Math.hypot(dx, dy, dz); return [d, clamp((dx * e[0] + dy * e[1] + dz * e[2]) / Math.max(d, .5), -1, 1)]; }
  set(n, v, pan = 0, tone = 16000, rate = 1, k = .12) { const L = this.L[n], t = this.c.currentTime; this.level[n] = v; L.g.gain.setTargetAtTime(v, t, k); L.p.pan.setTargetAtTime(pan, t, .15); L.f.frequency.setTargetAtTime(tone, t, .15); L.s.playbackRate.setTargetAtTime(rate, t, .06); }
  /** the closest beach round the camera, looked up a few times a second */
  beach(shore) {
    const e = this.cam.matrixWorld.elements, x = e[12], z = e[14]; let near = 999, bx = 0, bz = 0; if (Math.abs(shore.height(x, z)) < .35) near = 1; for (const [a, b] of DIRS) { let was = shore.height(x, z) > 0; for (const r of REACH) { const on = shore.height(x + a * r, z + b * r) > 0; if (on !== was) { near = Math.min(near, r); bx += a / r; bz += b / r; break; } } }
    this.near = near; const l = Math.hypot(bx, bz) || 1; this.side = near < 3 ? 0 : clamp((bx * e[0] + bz * e[2]) / l, -1, 1) * ss(near, 2, 14);
  }
  /** once per frame. inside: in the shop. wet: the camera is under water */
  update(dt, { cam, boat, fishing, weather, ocean, shore, wet = false, menu = false, inside = false }) {
    if (!this.ready) { const c = this.engine.ctx; if (c && !this.asked) { this.asked = true; this.load(c).catch(e => console.warn(e.message)); } return; }
    if (!inside) this.cam = cam; const t = this.c.currentTime; if (!inside && (this.look -= dt) < 0) { this.look = .3; this.beach(shore); } const sea = ocean.state, up = this.cam.matrixWorld.elements[13], high = 1 / (1 + (Math.max(0, up - 4) / 25) ** 2), v = Math.hypot(ocean.wind?.[0] || 0, ocean.wind?.[1] || 0), rain = weather.k * weather.k * (3 - 2 * weather.k);
    this.out.gain.setTargetAtTime(this.volume ** 1.6 * 2.2 * (menu ? .45 : 1), t, .15); this.tone.frequency.setTargetAtTime(wet ? 420 : inside ? 900 : 16000, t, .12);
    this.set('rain', rain * (wet ? .35 : inside ? .9 : .62)); this.set('wind', ss(v, 2, 15) * .75 * (wet ? .05 : inside ? .7 : 1) + (wet || inside ? 0 : .04 * ss(v, .5, 3)), .25 * Math.sin(t * .13), 500 + 5500 * ss(v, 3, 14), .9 + .012 * v);
    this.set('waves', SURF[sea] * 1.0 / (1 + (this.near / 13) ** 1.5) * high * (wet ? .3 : 1) * (this.near > 500 ? 0 : 1), this.side * .7, clamp(15000 / (1 + this.near / 16), 1500, 15000));
    const [d, s] = this.from(boat.pos.x, boat.pos.y, boat.pos.z), sp = Math.abs(boat.speed); this.set('hull', inside ? 0 : LAP[sea] * .60 * (1 - .8 * ss(sp, 2.5, 9)) / (1 + (d / 6) ** 1.6), clamp(s * d / 8, -.7, .7), clamp(14000 / (1 + d / 20), 900, 14000), 1 + .04 * Math.min(sp, 6));
    if (boat.thud > 0) { if (!inside && (this.hit ?? 0) < t) { this.hit = t + .22; this.play('splash', clamp((boat.thud - 1.6) * .28, .06, .85), .72 + .25 * Math.random(), boat.pos); } boat.thud = 0; }
    // the reel ticks as fast as its handle turns; the drag sings when the fish takes line
    const w = !inside && fishing.active && dt > 0 ? fishing.pose.reel / dt : 0, g = w > 0 ? fishing.gear().speed : 1, slip = !inside && fishing.state === 'fight' ? clamp(fishing.takes || 0, 0, 2) : 0; this.set('reel', w > 0 ? .30 : 0, 0, 12000, .62 + .38 * g, .03); this.set('drag', slip > .12 ? .16 + .24 * Math.min(1, slip) : 0, 0, 14000, .75 + .35 * slip, .04);
  }
}
