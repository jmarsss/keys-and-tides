// Wind waves. A JONSWAP spectrum is split over three FFT "cascades" (long, medium, small waves).
// The GPU evaluates all of it for rendering. The CPU evaluates the SAME long + medium waves
// so the boat floats on exactly the water you see.
import * as THREE from 'three';
import { FFT, pass, simMaterial, target } from './gpu.js';

const G = 9.81, N = 256, TAU = Math.PI * 2;
// still: no wind waves at all. gain: taller waves than the wind alone would make. deep: how much deeper the open water gets, so the troughs do not reach the bottom. chop: how far the water is drawn toward the crests, which makes them sharper and the troughs flatter (1 is plain theory). big: how far the deepest troughs reach below still water, in metres; in shallow water the waves are kept small enough not to dig into the bottom
export const SEA_STATES = [
  { name: 'Glassy', wind: 0, fetch: 1, still: true },
  { name: 'Calm', wind: 2.6, fetch: 1200 },
  { name: 'Lake', wind: 5.2, fetch: 5000, chop: 1.1 },
  { name: 'Choppy', wind: 8.5, fetch: 16000, chop: 1.25 },
  { name: 'Rough', wind: 12.5, fetch: 60000, chop: 1.3, big: 1.9 },
  { name: 'Stormy', wind: 24, fetch: 150000, gain: 2.6, deep: 4, big: 8 },
];
const CASCADES = [
  { L: 256, kMin: 0, kMax: TAU / 8, cpu: 128 },
  { L: 37, kMin: TAU / 8, kMax: TAU / .6, cpu: 64 },
  { L: 5.3, kMin: TAU / .6, kMax: TAU / .055, cpu: 0 },
];
const WIND_DIR = -0.6;

function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const spreadNorm = new Map();
function spread(theta, s) {
  s = Math.round(s * 4) / 4; let n = spreadNorm.get(s);
  if (!n) { let a = 0; for (let i = 0; i < 256; i++) a += Math.pow(Math.abs(Math.cos((i / 256 * TAU - Math.PI) / 2)), 2 * s) * TAU / 256; n = 1 / a; spreadNorm.set(s, n); }
  return n * Math.pow(Math.abs(Math.cos(theta / 2)), 2 * s);
}
function spectrum(kx, kz, sea) {                       // energy density S(kx,kz)
  if (sea.still) return 0;
  const k = Math.hypot(kx, kz), w = Math.sqrt(G * k);
  const wp = 22 * Math.cbrt(G * G / (sea.wind * sea.fetch)), alpha = .076 * Math.pow(sea.wind ** 2 / (sea.fetch * G), .22);
  const sig = w <= wp ? .07 : .09, r = Math.exp(-((w - wp) ** 2) / (2 * sig * sig * wp * wp));
  const S = alpha * G * G / w ** 5 * Math.exp(-1.25 * (wp / w) ** 4) * Math.pow(3.3, r);
  const q = w / wp, s = Math.max(.75, q < 1 ? 6.97 * q ** 4.06 : 9.77 * q ** -2.3);
  let th = Math.atan2(kz, kx) - WIND_DIR; th = Math.atan2(Math.sin(th), Math.cos(th));
  return S * spread(th, s) * (G / (2 * w)) / k * (sea.gain || 1);
}

// ------------------------------------------------------------------ CPU field
// Two complex grids are transformed together, four numbers per grid point: h + i*Dx, Dz + i*dh/dt
class CpuField {
  constructor(c, M) {
    Object.assign(this, { c, M, L: c.L }); this.d = new Float64Array(4 * M * M);
    this.rev = new Uint16Array(M); const bits = Math.log2(M);
    for (let i = 0; i < M; i++) { let r = 0; for (let j = 0; j < bits; j++) if (i >> j & 1) r |= 1 << (bits - 1 - j); this.rev[i] = r; }
    this.cos = new Float64Array(M / 2); this.sin = new Float64Array(M / 2);
    for (let i = 0; i < M / 2; i++) { this.cos[i] = Math.cos(TAU * i / M); this.sin[i] = Math.sin(TAU * i / M); }
    const at = [], num = [], rows = new Set();
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const mi = i < M / 2 ? i : i - M, mj = j < M / 2 ? j : j - M; if (Math.abs(mi) >= M / 2 || Math.abs(mj) >= M / 2 || (!mi && !mj)) continue;
      const kx = mi * TAU / c.L, kz = mj * TAU / c.L, k = Math.hypot(kx, kz); if (k < c.kMin || k >= c.kMax) continue;
      at.push(4 * (j * M + i), 4 * (((mj + N) % N) * N + (mi + N) % N)); num.push(kx / k, kz / k, Math.sqrt(G * k)); rows.add(j);
    }
    this.at = Uint32Array.from(at); this.num = Float64Array.from(num); this.rows = [...rows];   // only rows that hold waves need the first transform
  }
  /** transform along one axis. st = distance between neighbours, w = how many numbers lie side by side and are transformed alike */
  fft1(d, off, st, w) {
    const { M, rev, cos, sin } = this;
    for (let i = 0; i < M; i++) { const j = rev[i]; if (j > i) for (let p = off + i * st, q = off + j * st, e = p + w; p < e; p++, q++) { const t = d[p]; d[p] = d[q]; d[q] = t; } }
    for (let s = 2; s <= M; s <<= 1) {
      const h = s >> 1, step = M / s;
      for (let j = 0; j < h; j++) {
        const c = cos[j * step], sn = sin[j * step];
        for (let i = j; i < M; i += s) for (let p = off + i * st, q = p + h * st, e = p + w; p < e; p += 2, q += 2) {
          const a = d[q], b = d[q + 1], xr = a * c - b * sn, xi = a * sn + b * c, u = d[p], v = d[p + 1];
          d[q] = u - xr; d[q + 1] = v - xi; d[p] = u + xr; d[p + 1] = v + xi;
        }
      }
    }
  }
  update(t) {
    const { M, d, at, num } = this, H = this.c.h0; d.fill(0);
    for (let m = 0, k = 0; m < at.length; m += 2, k += 3) {
      const o = at[m], p = at[m + 1], ux = num[k], uz = num[k + 1], w = num[k + 2], A = H[p], B = H[p + 1], P = H[p + 2], Q = H[p + 3], c = Math.cos(w * t), s = Math.sin(w * t);
      const r1 = A * c + B * s, i1 = B * c - A * s, r2 = P * c + Q * s, i2 = P * s - Q * c, hr = r1 + r2, hi = i1 + i2, tr = -w * (i2 - i1), ti = w * (r2 - r1);
      d[o] = hr - ux * hr; d[o + 1] = hi - ux * hi;                   // h + i*Dx,  Dx^ = i*ux*h^
      d[o + 2] = -uz * hi - ti; d[o + 3] = uz * hr + tr;              // Dz + i*dh/dt
    }
    for (const j of this.rows) this.fft1(d, 4 * j * M, 4, 4);
    this.fft1(d, 0, 4 * M, 4 * M);
  }
  /** adds [h, Dx, Dz, dh/dt] at undisplaced x,z using Catmull-Rom interpolation. late = seconds since this field was worked out */
  add(x, z, out, late) {
    const { M, d, L } = this, mk = M - 1, fx = x / L * M, fz = z / L * M, ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    const wx = cr(tx, W1), wz = cr(tz, W2), A = 4 * ((ix - 1) & mk), B = 4 * (ix & mk), C = 4 * ((ix + 1) & mk), D = 4 * ((ix + 2) & mk), a = wx[0], b = wx[1], c = wx[2], e = wx[3]; let h = 0, X = 0, Z = 0, v = 0;      // written out in full: this runs thousands of times per picture
    for (let j = 0; j < 4; j++) {
      const r = 4 * M * ((iz + j - 1) & mk), p = r + A, q = r + B, s = r + C, u = r + D, w = wz[j];
      h += (d[p] * a + d[q] * b + d[s] * c + d[u] * e) * w; X += (d[p + 1] * a + d[q + 1] * b + d[s + 1] * c + d[u + 1] * e) * w; Z += (d[p + 2] * a + d[q + 2] * b + d[s + 2] * c + d[u + 2] * e) * w; v += (d[p + 3] * a + d[q + 3] * b + d[s + 3] * c + d[u + 3] * e) * w;
    }
    out[0] += h + v * late; out[1] += X; out[2] += Z; out[3] += v;
  }
}
const W1 = new Float64Array(4), W2 = new Float64Array(4), TMP = new Float64Array(4);
function cr(t, w) { const a = t * t, b = a * t; w[0] = -.5 * t + a - .5 * b; w[1] = 1 - 2.5 * a + 1.5 * b; w[2] = .5 * t + 2 * a - 1.5 * b; w[3] = .5 * (b - a); return w; }

// ------------------------------------------------------------------ ocean
export class Ocean {
  constructor(renderer, state = 1) {
    this.renderer = renderer; this.time = 0; this.blend = 1; this.state = state;
    this.casc = CASCADES.map((d, ci) => {
      const c = { ...d }, r = rng(1234 + ci * 77); c.g = new Float32Array(2 * N * N);
      for (let i = 0; i < c.g.length; i += 2) { const m = Math.sqrt(-2 * Math.log(1 - r())), p = TAU * r(); c.g[i] = m * Math.cos(p); c.g[i + 1] = m * Math.sin(p); }
      c.h0 = new Float32Array(4 * N * N); c.tex = new THREE.DataTexture(c.h0, N, N, THREE.RGBAFormat, THREE.FloatType);
      c.out = [0, 1].map(() => target(N, { count: 2, type: THREE.HalfFloatType, mips: true, aniso: 4 })); c.cur = 0; for (const o of c.out) o.textures[0].anisotropy = 1;
      if (d.cpu) c.field = new CpuField(c, d.cpu); return c;
    });
    this.fft = new FFT(N, 2); this.work = [0, 1].map(() => target(N, { count: 2, tiles: this.casc.length }));   // all wave sizes side by side
    this.spec = simMaterial(`
      uniform sampler2D tH0[3]; uniform float uT, uLs[3]; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
      vec2 mi(vec2 a){ return vec2(-a.y, a.x); }
      void main(){
        ivec2 p = ivec2(gl_FragCoord.xy); int c = p.x/${N}; p.x -= c*${N}; vec2 k = waveVec(p, ${N}, uLs[c]); float kl = length(k); vec4 h0 = c==0 ? texelFetch(tH0[0],p,0) : c==1 ? texelFetch(tH0[1],p,0) : texelFetch(tH0[2],p,0);
        if (kl < 1e-6) { o0 = o1 = vec4(0); return; }
        float w = sqrt(G*kl)*uT; vec2 e = vec2(cos(w), sin(w)), u = k/kl;
        vec2 h = cmul(h0.xy, vec2(e.x,-e.y)) + cmul(vec2(h0.z,-h0.w), e), ih = mi(h);
        vec2 dx = u.x*ih, dz = u.y*ih, dxz = -k.x*u.y*h;               // choppy displacement and its derivatives
        o0 = vec4(h + mi(dx), dz + mi(dxz));
        o1 = vec4(k.x*ih + mi(k.y*ih), -k.x*u.x*h + mi(-k.y*u.y*h));
      }`, { tH0: { value: this.casc.map(c => c.tex) }, uT: { value: 0 }, uLs: { value: this.casc.map(c => c.L) } });
    this.asm = simMaterial(`
      uniform sampler2D t0, t1, tPrev; uniform float uDt, uThr, uChop; uniform int uTile; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
      void main(){
        ivec2 p = ivec2(gl_FragCoord.xy); ivec2 q = p+ivec2(uTile*${N},0); vec4 a = texelFetch(t0,q,0), b = texelFetch(t1,q,0); a.yzw *= uChop; b.zw *= uChop;
        float J = (1.+b.z)*(1.+b.w) - a.w*a.w;                          // < 1 where the surface bunches up: breaking crests
        float f = max(texelFetch(tPrev,p,0).a*exp(-uDt/2.8), clamp((uThr-J)*9., 0., 1.));
        o0 = vec4(a.y, a.x, a.z, f); o1 = b;
      }`, { t0: { value: null }, t1: { value: null }, tPrev: { value: null }, uDt: { value: 0 }, uThr: { value: .5 }, uChop: { value: 1 }, uTile: { value: 0 } });
    this.uniforms = {
      tDisp: { value: [] }, tSlope: { value: [] }, uL: { value: CASCADES.map(c => c.L) }, uVar: { value: [0, 0, 0] },
    };
    this.setWind(state); this.build(SEA_STATES[state]);
  }
  compute(sea) {
    return this.casc.map(c => {
      const amp = new Float32Array(N * N), dk = TAU / c.L; let v = 0;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        if (i === N / 2 || j === N / 2 || (!i && !j)) continue;
        const kx = (i < N / 2 ? i : i - N) * dk, kz = (j < N / 2 ? j : j - N) * dk, k = Math.hypot(kx, kz); if (k < c.kMin || k >= c.kMax) continue;
        const S = spectrum(kx, kz, sea); v += k * k * S * dk * dk; amp[j * N + i] = .5 * Math.sqrt(S) * dk;
      }
      return { amp, v };
    });
  }
  apply(list) {
    this.casc.forEach((c, ci) => {
      const { amp, v } = list[ci], { g, h0 } = c; c.v = v; this.uniforms.uVar.value[ci] = v;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const o = j * N + i, q = ((N - j) % N) * N + (N - i) % N, p = 4 * o;
        h0[p] = g[2 * o] * amp[o]; h0[p + 1] = g[2 * o + 1] * amp[o]; h0[p + 2] = g[2 * q] * amp[q]; h0[p + 3] = g[2 * q + 1] * amp[q];
      }
      c.tex.needsUpdate = true;
    });
  }
  build(sea) { this.chop = this.chopTo = sea.chop || 1; this.now = this.compute(sea); this.apply(this.now); }
  setWind(i) { const v = SEA_STATES[i].wind * .45; this.wind = [Math.cos(WIND_DIR) * v, Math.sin(WIND_DIR) * v]; }      // carries the spray
  setState(i) { if (i === this.state) return; this.state = i; this.setWind(i); this.from = this.now.map(c => ({ amp: c.amp.slice(), v: c.v })); this.to = this.compute(SEA_STATES[i]); this.chopFrom = this.chop; this.chopTo = SEA_STATES[i].chop || 1; this.blend = 0; }
  update(dt) {
    this.time += dt;
    if (this.blend < 1) {                                               // wind picks up / dies down over a few seconds
      this.blend = Math.min(1, this.blend + dt / 4); const t = this.blend * this.blend * (3 - 2 * this.blend); this.chop = this.chopFrom + (this.chopTo - this.chopFrom) * t;
      this.now.forEach((c, i) => { const a = this.from[i], b = this.to[i]; c.v = a.v + (b.v - a.v) * t; for (let j = 0; j < c.amp.length; j++) c.amp[j] = a.amp[j] + (b.amp[j] - a.amp[j]) * t; });
      this.apply(this.now);
    }
    this.spec.uniforms.uT.value = this.time; pass(this.renderer, this.spec, this.work[0]); const r = this.fft.run(this.renderer, this.work[0], this.work[1], 1);
    this.turn ^= 1;                                                     // the long and the medium waves take turns; in between, the water carries on at the speed it had
    this.casc.forEach((c, i) => {
      if (c.field && (i === this.turn || c.field.when === undefined)) { c.field.update(this.time); c.field.when = this.time; }
      const u = this.asm.uniforms; u.uTile.value = i;
      u.t0.value = r.textures[0]; u.t1.value = r.textures[1]; u.tPrev.value = c.out[c.cur].textures[0]; u.uDt.value = dt; u.uChop.value = this.chop; u.uThr.value = [.84, .57, -9][i];
      c.cur ^= 1; pass(this.renderer, this.asm, c.out[c.cur]);
      if (i < 2) this.uniforms.tDisp.value[i] = c.out[c.cur].textures[0];   // the finest ripples only tilt the surface
      this.uniforms.tSlope.value[i] = c.out[c.cur].textures[1];
    });
  }
  /** water height and vertical speed at a world position. out = [height, dh/dt]. ahead = seconds after the last update. level = only the height is wanted */
  sample(x, z, ahead, out, iter = 2, level) {
    let qx = x, qz = z; const t = TMP, f0 = this.casc[0].field, f1 = this.casc[1].field;
    for (let i = 0; ; i++) {
      t[0] = t[1] = t[2] = t[3] = 0; f0.add(qx, qz, t, this.time - f0.when); f1.add(qx, qz, t, this.time - f1.when); t[1] *= this.chop; t[2] *= this.chop;
      if (i === iter) break; qx = x - t[1]; qz = z - t[2];               // undo the horizontal (choppy) displacement
    }
    const S = this.land; if (!S) { out[0] = t[0] + t[3] * ahead; out[1] = t[3]; return out; }
    const a = S.spot(x, z), m = S.damp(x, z, a); out[0] = (t[0] + t[3] * ahead) * m; out[1] = t[3] * m; const T = this.time + ahead, y = S.surf(x, z, T, a); if (y) { out[0] += y; if (!level) out[1] += (S.surf(x, z, T + .02, a) - y) / .02; } return out;
  }
}
