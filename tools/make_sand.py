"""Makes assets/sand.png: four seamless square pictures stacked on top of each other, which the game loads as one layered texture.
  0 grain   single grains of coral sand           red, green = slope   blue = how light each grain is
  1 form    dry beach, trampled and wind blown    red, green = slope   blue = height
  2 ripple  ripples left by the water             red, green = slope   blue = height
  3 debris  seaweed strands and broken shells     red = seaweed, green = shells (both: how early each piece shows up as they get denser), blue = shade
Only needs numpy. Run: Blender --background --python tools/make_sand.py"""
import os, zlib, struct, numpy as np
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); N = 1024; rng = np.random.default_rng(7)
fy, fx = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N, indexing='ij'); K = np.hypot(fx, fy)          # waves per tile
norm = lambda a: (a - a.mean()) / a.std()
filt = lambda F: norm(np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * F).real)                             # noise shaped in frequency, so it always tiles
band = lambda lo, hi, p=1.: filt(np.where((K >= lo) & (K <= hi), 1 / np.maximum(K, 1) ** p, 0))
blur = lambda a, s: np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * s * K / N) ** 2)).real
def slopes(h, metres, full):                                                                                       # height in metres -> 0..1, where full is the steepest slope kept
    px = metres / N; gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px); gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px)
    print('slope rms %.3f, 99%% %.3f' % (np.hypot(gx, gy).std(), np.quantile(np.abs(gx), .99))); return .5 + .5 * np.clip(gx / full, -1, 1), .5 + .5 * np.clip(gy / full, -1, 1)
unit = lambda a: np.clip(.5 + a / 6, 0, 1)

def splat(n, rmin, rmax, fn):
    """calls fn(rows, cols, dx, dy, r) for n random spots, wrapping round the edges. dx, dy in pixels"""
    for _ in range(n):
        cx, cy = rng.random(2) * N; r = rmin + (rmax - rmin) * rng.random() ** 2; e = int(np.ceil(r)) + 1; o = np.arange(-e, e + 1); ix, iy = int(cx), int(cy)
        dx, dy = np.meshgrid(o + ix - cx, o + iy - cy); fn(np.ix_((iy + o) % N, (ix + o) % N), dx, dy, r)

def grain():                                                                                                      # .4 m wide
    h = blur(rng.standard_normal((N, N)), .75); h = norm(h) * .00022 + band(4, 60, .6) * .00025; tone = norm(blur(rng.standard_normal((N, N)), .6)) * .10 + band(3, 40, .5) * .035
    def bit(s, dx, dy, r):
        a = rng.random() * 3.14; u = dx * np.cos(a) + dy * np.sin(a); v = (dy * np.cos(a) - dx * np.sin(a)) * rng.uniform(1.1, 1.9); q = np.hypot(u, v) / r; m = np.clip((1 - q) * r * .8, 0, 1)
        h[s] += np.sqrt(np.clip(1 - q * q, 0, 1)) * r * .00022; tone[s] = tone[s] * (1 - m) + m * rng.choice([.34, .26, -.30, -.16, .12])
    splat(5200, 1.4, 4.2, bit); splat(130, 4, 9, bit); x, y = slopes(h, .4, 1.5); return x, y, np.clip(.5 + tone - tone.mean(), 0, 1)
def form():                                                                                                       # 4 m wide: old footprints worn soft by the wind, rims pushed up between them
    h = band(1, 7, 1.1) * .012
    def dip(s, dx, dy, r):
        a = rng.random() * 6.28; u = (dx * np.cos(a) + dy * np.sin(a)) / 1.0; v = (dy * np.cos(a) - dx * np.sin(a)) * rng.uniform(1.3, 1.9); q = np.hypot(u, v) / r * 1.55; d = r * 4 / N * rng.uniform(.07, .17)
        w = np.exp(-(q / .72) ** 4); h[s] = h[s] * (1 - .55 * w) - d * w + d * .42 * np.exp(-((q - 1.02) / .20) ** 2)
    splat(900, 34, 84, dip); h = blur(h, 4.5); h += band(14, 90, 1.) * .0022 + band(60, 330, .9) * .0009; h += np.sin(2 * np.pi * (34 * np.arange(N)[:, None] / N + band(1, 6, 1.4) * .7)) * .0011 * np.clip(band(1, 4) * .6 + .3, 0, 1)
    x, y = slopes(h, 4., 1.); return x, y, unit(norm(h))
def ripple():                                                                                                     # 3 m wide: crests that wander, split and join. A narrow band of waves, then only its phase is kept
    F = np.exp(-((fx) / 5.) ** 2 - ((fy - 27) / 5.) ** 2); z = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * F); z /= np.abs(z).mean(); amp = np.clip(np.abs(z) * 1.6, 0, 1); p = np.angle(z)
    h = (np.exp(1.1 * np.cos(p + .35 * np.sin(p))) - 1.3) * .0075 * amp + band(2, 9) * .004 + band(60, 300, .9) * .0006; x, y = slopes(h, 3., 1.); return x, y, unit(norm(h))
def debris():                                                                                                     # 1.6 m wide
    weed, shell, shade = np.zeros((N, N)), np.zeros((N, N)), np.full((N, N), .5)
    for _ in range(1500):                                                                                         # seaweed: thin curling strands, many with little leaves
        x, y = rng.random(2) * N; a, da = rng.random() * 6.28, rng.normal(0, .05); v, tone, w = .15 + .85 * rng.random(), rng.uniform(.25, .8), rng.choice([.8, 1.2, 1.9]); leaf = rng.random() < .55
        for k in range(rng.integers(30, 120)):
            da += rng.normal(0, .02); da *= .97; a += da; x += np.cos(a) * 1.2; y += np.sin(a) * 1.2; ends = [(x, y, w)]
            if leaf and k % 9 == 0: b = a + rng.choice([-1, 1]) * rng.uniform(.5, 1.1); ends += [(x + np.cos(b) * t, y + np.sin(b) * t, 2.3 * np.sin(np.pi * min(1, (t + 1) / 13)) + .3) for t in range(1, 12)]
            for X, Y, r in ends:
                e = int(r) + 2; ix, iy = int(X), int(Y); o = np.arange(-e, e + 1); d = np.hypot(*np.meshgrid(o + ix - X, o + iy - Y)); s = np.ix_((iy + o) % N, (ix + o) % N); m = np.clip(r + .5 - d, 0, 1) * v
                up = m > weed[s]; g = shade[s]; g[up] = (tone * (.65 + .45 * np.clip(1 - d / (r + .5), 0, 1)))[up]; shade[s] = g; weed[s] = np.maximum(weed[s], m)
    def bit(s, dx, dy, r):                                                                                        # shells: chips with straight broken edges, some still ribbed
        n = rng.integers(4, 7); a = np.sort(rng.random(n) * 6.28); d = np.max([(dx * np.cos(t) + dy * np.sin(t)) / rng.uniform(.45, .95) for t in a], 0); m = np.clip(r - d, 0, 1) * (np.hypot(dx, dy) < r * 1.05); v = .1 + .9 * rng.random(); up = m * v > shell[s]
        t = rng.uniform(.35, .95) * (1 + (.16 * np.sin(np.arctan2(dy + r, dx) * rng.integers(14, 26)) if rng.random() < .5 else 0)) * (1 + .18 * (dx - dy) / r); g = shade[s]; g[up] = np.broadcast_to(t, g.shape)[up]; shade[s] = g; shell[s] = np.maximum(shell[s], m * v)
    splat(1500, 1.6, 6, bit); splat(140, 6, 15, bit); return weed, shell, np.clip(shade, 0, 1)

a = np.concatenate([np.stack(f(), -1) for f in (grain, form, ripple, debris)]); a = (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8); print('means', [[int(v) for v in a[i * N:(i + 1) * N].reshape(-1, 3).mean(0)] for i in range(4)])
h, w, _ = a.shape; d = a.astype(np.int16); d[1:] -= a[:-1].astype(np.int16); raw = np.concatenate([np.full((h, 1), 2, np.uint8), (d & 255).astype(np.uint8).reshape(h, w * 3)], 1); raw[0, 0] = 0
c = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
open(R + '/assets/sand.png', 'wb').write(b'\x89PNG\r\n\x1a\n' + c(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + c(b'IDAT', zlib.compress(raw.tobytes(), 9)) + c(b'IEND', b'')); print('sand.png', os.path.getsize(R + '/assets/sand.png') >> 10, 'KB')
