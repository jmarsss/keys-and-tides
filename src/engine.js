// Places the outboard's sound in the world: louder and clearer up close, softer and duller far away, muffled when the camera is under water.
// The sound itself is made in engine-worklet.js. Nothing is recorded.
const MAKE = new URL('./engine-worklet.js', import.meta.url), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const cylinders = hp => hp <= 200 ? 4 : hp <= 350 ? 6 : 8;          // as on real outboards of that power
export async function buildEngine(ctx) { await ctx.audioWorklet.addModule(MAKE); return new AudioWorkletNode(ctx, 'outboard', { numberOfInputs: 0, outputChannelCount: [1] }); }
export class EngineSound {
  constructor() { this.volume = .7; }
  /** browsers only allow sound after a click or key press, so this is called from the first one */
  async start() {
    if (this.ctx) { if (!document.hidden) this.ctx.resume(); return; } if (!window.AudioContext) return; const c = this.ctx = new AudioContext({ latencyHint: 'interactive' }); if (!c.audioWorklet) return;
    const n = await buildEngine(c); this.far = new BiquadFilterNode(c, { type: 'lowpass', frequency: 9000, Q: .4 }); this.gain = new GainNode(c, { gain: 0 }); this.pan = new StereoPannerNode(c); this.limit = new DynamicsCompressorNode(c, { threshold: -10, ratio: 5, attack: .004, release: .18 });
    n.connect(this.far).connect(this.gain).connect(this.pan).connect(this.limit).connect(c.destination); this.node = n; document.addEventListener('visibilitychange', () => document.hidden ? c.suspend() : c.resume());
  }
  update(boat, cam, wet, menu) {
    if (!this.node) return; const t = this.ctx.currentTime, P = this.node.parameters, set = (p, v, k = .04) => p.setTargetAtTime(v, t, k), m = boat.motor.matrixWorld.elements, c = cam.position, dx = m[12] - c.x, dy = m[13] - c.y, dz = m[14] - c.z, d = Math.hypot(dx, dy, dz);
    set(P.get('rpm'), boat.rpm, .03); set(P.get('load'), boat.load); set(P.get('wet'), boat.propWet, .02); set(P.get('cyl'), cylinders(boat.hp), .001);
    const near = 1 / (1 + (d / 7) ** 1.35), e = cam.matrixWorld.elements, side = (dx * e[0] + dy * e[1] + dz * e[2]) / Math.max(d, .5);
    set(this.gain.gain, this.volume ** 1.6 * 1.5 * near * (.55 + .45 * clamp(boat.rpm / 5000, 0, 1)) * (menu ? .35 : 1) * (wet ? .8 : 1), .06); set(this.far.frequency, wet ? 480 : clamp(11000 / (1 + d / 28), 700, 11000), .05); set(this.pan.pan, clamp(side * .75, -.75, .75), .06);
  }
}
