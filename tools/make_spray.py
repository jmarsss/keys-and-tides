# Makes assets/spray.png: 16 pictures of thrown water, lit from three sides, so the game can light them from wherever the sun is.
# Each one is a small 3D cloud of water. Light is followed through it from the right, the left and above (red, green, blue); alpha = how much water is in the way.
# Rows 0-1: billowing mist. Rows 2-3: torn sheets with threads and drops, flying upwards in the picture.
# Run: /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python tools/make_spray.py   (about 20 s)
import os, zlib, struct, numpy as np
from concurrent.futures import ThreadPoolExecutor
N, D = 256, 96; OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets', 'spray.png')
Y, X, Z = np.meshgrid(np.linspace(1, -1, N, dtype=np.float32), np.linspace(-1, 1, N, dtype=np.float32), np.linspace(-1, 1, D, dtype=np.float32), indexing='ij')
KY, KX, KZ = np.meshgrid(np.fft.fftfreq(N, 1 / N).astype(np.float32), np.fft.fftfreq(N, 1 / N).astype(np.float32), np.fft.rfftfreq(D, 1 / D).astype(np.float32), indexing='ij')

def noise(R, slope, lo, hi, sy=1.):
    """random field with detail at every size; sy > 1 draws it out along the flight direction"""
    k = np.sqrt((KY * sy) ** 2 + KX ** 2 + KZ ** 2) + 1e-3; w = np.fft.rfftn(R.standard_normal((N, N, D), dtype=np.float32)) * k ** -slope * (k > lo) * np.exp(-(k / hi) ** 2)
    f = np.fft.irfftn(w, s=(N, N, D)).astype(np.float32); return f / f.std()

def light(d, axis, flip, k):
    a = np.flip(d, axis) if flip else d; t = np.cumsum(a, axis=axis) * k; t = np.flip(t, axis) if flip else t; return .62 * np.exp(-t) + .38 * np.exp(-t * .22)     # second part: light that has bounced around inside

def tile(i):
    R = np.random.default_rng(40 + i); mist = i < 8
    if mist:
        c = [(R.uniform(-.30, .30), R.uniform(-.30, .30), R.uniform(-.2, .2), R.uniform(.34, .56)) for _ in range(6)]; body = np.max([1 - np.sqrt((X - a) ** 2 + (Y - b) ** 2 + (Z - e) ** 2) / r for a, b, e, r in c], axis=0)
        big, fine = noise(R, 2.6, 1.5, 40), noise(R, 1.75, 5, 90); d = np.clip(body * 1.5 + big * .27 + fine * .15 - .12 - 1.5 * np.clip((np.sqrt(X * X + Y * Y) - .52) / .42, 0, 1) ** 1.5, 0, 1) ** 1.35; d *= np.clip(.75 + .45 * fine, .05, 2); dens, kl = 9., 5.5
    else:
        w = .18 + .26 * (Y + 1) / 2; bend = .25 * R.uniform(-1, 1) * Y ** 2; body = 1 - np.sqrt(((X - bend) / w) ** 2 + (Z / (w * .7)) ** 2 + (np.maximum(np.abs(Y + .05) - .35, 0) / .52) ** 2)
        big, thread = noise(R, 2.2, 2, 50, 2.), 1 - np.abs(noise(R, 1.9, 3, 110, 3.6)); d = np.clip(body * .95 + big * .30 + thread * .42 - .42 - 1.4 * np.clip((np.sqrt(X * X * 1.3 + Y * Y) - .62) / .33, 0, 1) ** 1.5, 0, 1); d = d ** 1.5 * np.clip(.4 + .8 * thread, .03, 2)
        drops = np.zeros_like(d); n = 1500; a = np.clip(R.normal(0, .42, (n, 3)), -.95, .95) * (1., 1., .8) + (0, .12, 0); r = .0035 + .012 * R.random(n) ** 7
        for (px, py, pz), q in zip(a, r):                                       # loose drops thrown clear of the sheet, each a short streak
            if abs(px) > .10 + .75 * (py + 1) / 2 * R.random() ** .5 or abs(py) > .9: continue
            iy, ix, iz = int((1 - py) / 2 * N), int((px + 1) / 2 * N), int((pz + 1) / 2 * D); m = 9; s = np.s_[max(iy - m, 0):iy + m, max(ix - m, 0):ix + m, max(iz - 3, 0):iz + 3]
            drops[s] = np.maximum(drops[s], np.clip(1.6 - np.sqrt((X[s] - px) ** 2 + ((Y[s] - py) * .38) ** 2) / q, 0, 1) * (np.abs(Z[s] - pz) < .03))
        d = np.maximum(d, drops * .9); dens, kl = 15., 7.
    edge = np.clip((1 - np.maximum(np.abs(X), np.abs(Y))) / .10, 0, 1); d = d * edge * dens / D; q = kl * D / N / dens * dens / 9
    lr, ll, lt = light(d, 1, True, q), light(d, 1, False, q), light(d, 0, False, q); tau = np.cumsum(d, axis=2); seen = np.exp(-tau) * d; tot = seen.sum(2) + 1e-5; al = 1 - np.exp(-tau[:, :, -1])
    return i, np.dstack([((seen * l).sum(2) + .004 * .85) / (tot + .004) for l in (lr, ll, lt)] + [al])

A = np.zeros((4 * N, 4 * N, 4), np.float32)
with ThreadPoolExecutor(4) as ex:
    for i, t in ex.map(tile, range(16)): A[i // 4 * N:i // 4 * N + N, i % 4 * N:i % 4 * N + N] = t
img = (np.clip(A, 0, 1) * 255 + .5).astype(np.uint8); raw = b''.join(b'\0' + img[y].tobytes() for y in range(img.shape[0])); chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
open(OUT, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 4 * N, 4 * N, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')); print('SAVED spray.png', [round(float(x), 2) for x in A.reshape(-1, 4).mean(0)])
bg = np.array([.12, .35, .42]); lit = A[..., 2:3] * .6 + A[..., 0:1] * .4; pv = (np.clip(bg * (1 - A[..., 3:]) + lit * A[..., 3:], 0, 1) ** (1 / 1.6) * 255).astype(np.uint8); P = os.environ.get('PREVIEW')
if P: raw = b''.join(b'\0' + pv[y].tobytes() for y in range(pv.shape[0])); open(P, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 4 * N, 4 * N, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))
