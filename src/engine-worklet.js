// The outboard's sound, built one sample at a time the way the engine makes it. Runs on the browser's audio thread.
//  1 every cylinder fires in turn: a pressure pulse, never twice quite the same
//  2 the pulse travels down the exhaust pipe and bounces back and forth in it, then leaves under water through the propeller hub, which muffles it and makes it burble
//  3 air rushing into the intakes, chopped up by the valves: the growl under load
//  4 the block and cowl ringing from each bang, valve ticks, and a faint whine from the gears
class Outboard extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [['rpm', 700], ['load', .1], ['wet', 1], ['cyl', 4]].map(([name, defaultValue]) => ({ name, defaultValue, minValue: 0, maxValue: 8000, automationRate: 'k-rate' })); }
  constructor() {
    super(); const F = sampleRate; this.cyc = 0; this.last = -1; this.tick = 0;
    this.age = new Float32Array(8).fill(9); this.amp = new Float32Array(8); this.bias = [1, .90, 1.05, .93, 1.02, .88, .97, 1.08];       // no two cylinders are equal
    this.pipe = new Float32Array(Math.ceil(F * .012)); this.w = 0; this.refl = 0;
    this.res = [[118, 5, 1], [236, 7, .8], [415, 8, .55], [905, 9, .50], [1840, 10, .38], [3300, 9, .26]].map(([f, q, g]) => ({ f, q, g, a: 0, b: 0 }));
    this.lp1 = this.lp2 = this.nz = this.nz2 = this.slow = this.in1 = this.in2 = this.dc = this.dcx = this.hiss = this.gear = this.jit = 0; this.bub = Array.from({ length: 10 }, () => ({ t: 9, f: 200, a: 0, d: .02, p: 0 }));
  }
  process(_, [out], P) {
    const o = out[0], F = sampleRate, dt = 1 / F, rpm = Math.max(P.rpm[0], 60), load = P.load[0], wet = P.wet[0], N = Math.round(P.cyl[0]) || 4, rps = rpm / 60, hi = Math.min(1, rpm / 6000), idle = Math.max(0, 1 - (rpm - 650) / 1700);
    const tau = Math.min(.0042, .050 / rps), lenP = Math.min(this.pipe.length - 2, F * .0041), out1 = 1 - Math.exp(-6.283 * (wet * (620 + 1500 * hi) + (1 - wet) * 3800) * dt), inF = 2 * Math.sin(3.1416 * (300 + 620 * hi + 260 * load) * dt), bubRate = wet * (60 * idle + 14) * dt;
    for (let i = 0; i < o.length; i++) {
      this.jit += (Math.random() - .5 - this.jit) * .0006; this.cyc += rps * .5 * dt * (1 + this.jit * (1.2 * idle + .15)); if (this.cyc >= 1) this.cyc -= 1;                            // one full cycle = two turns; an idling engine hunts a little
      const n = Math.random() * 2 - 1, k = Math.floor(this.cyc * N); let bang = 0;
      if (k !== this.last) { this.last = k; const c = k % 8; this.age[c] = 0; this.amp[c] = (.30 + .70 * load) * this.bias[c] * (1 + (Math.random() - .5) * (.18 + .36 * idle)); bang = this.amp[c]; }
      let p = 0, open = 0; for (let c = 0; c < N; c++) { const a = this.age[c] += dt, x = a / tau; if (x < 9) { const e = x * Math.exp(1 - x) * this.amp[c]; p += e; open += e; } }
      this.nz += (n - this.nz) * .30; const src = p * (1 + .55 * this.nz * (1 + load));                                                                                                   // turbulent gas, not a clean pulse
      // exhaust pipe: a delay line with a lossy, inverting reflection at the open end
      let r = this.w - lenP; if (r < 0) r += this.pipe.length; const r0 = Math.floor(r), fr = r - r0, back = this.pipe[r0] * (1 - fr) + this.pipe[(r0 + 1) % this.pipe.length] * fr;
      this.refl += (back - this.refl) * .33; const tube = src - .42 * this.refl; this.pipe[this.w] = tube; this.w = (this.w + 1) % this.pipe.length;
      this.slow += ((Math.random() * 2 - 1) * 26 - this.slow) * 60 * dt * .5; const gulp = 1 + wet * idle * Math.max(-.65, Math.min(.65, this.slow * 1.6));                                // water closing over the outlet and being blown open again
      this.lp1 += (tube * gulp - this.lp1) * out1; this.lp2 += (this.lp1 - this.lp2) * out1; this.hiss += (n - this.hiss) * .45; let s = this.lp2 * .95 + (n - this.hiss) * (.006 + .030 * hi * (.4 + load)) * (.35 + Math.min(1.2, open));          // plus the hiss of air through the cowl
      // bubbles: each one rings at a pitch set by its size and rises a little as it breaks free
      if (Math.random() < bubRate) { const b = this.bub.find(b => b.t > b.d * 6); if (b) { b.t = 0; b.p = 0; b.f = 130 + 620 * Math.random() ** 2; b.d = 5 / b.f + .006; b.a = (.10 + .22 * Math.random()) * (.35 + .65 * idle) * (.5 + open); } }
      for (const b of this.bub) if (b.t < b.d * 6) { b.t += dt; b.p += 6.2832 * b.f * (1 + .35 * b.t / b.d * .5) * dt; s += Math.sin(b.p) * b.a * Math.exp(-b.t / b.d) * Math.min(1, b.t * 900); }
      // intake: rushing air through a resonant airbox
      const air = n * (.10 + .90 * Math.min(1, open)) * (.10 + .95 * load * hi + .22 * hi); this.in1 += inF * this.in2; const hp = air - this.in1 - .75 * this.in2; this.in2 += inF * hp; s += this.in2 * .62;
      // block and cowl: struck by every bang, and by the valves closing
      this.tick = Math.floor(this.cyc * N * 2 + .37) !== this.vt ? .34 + .30 * hi : 0; this.vt = Math.floor(this.cyc * N * 2 + .37); const hit = bang * (.8 + 1.1 * load) + this.tick * (n * .5 + .5);
      for (const q of this.res) { const g = 6.2832 * q.f * dt; q.b += g * (hit * 14 / Math.sqrt(q.f) - q.a - q.b / q.q); q.a += g * q.b; s += q.a * q.g * .20; }
      this.gear += rps * 13 * dt; if (this.gear >= 1) this.gear -= 1; s += (Math.sin(6.2832 * this.gear) + .4 * Math.sin(12.566 * this.gear + 1)) * .010 * hi * (.4 + load);
      const y = s - this.dcx + .9935 * this.dc; this.dcx = s; this.dc = y; o[i] = Math.tanh(y * 1.25) * .8;
    }
    return true;
  }
}
registerProcessor('outboard', Outboard);
