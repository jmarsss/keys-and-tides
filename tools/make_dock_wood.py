"""Paints the dock's wood: assets/dock_wood.jpg (color) and assets/dock_wood_n.jpg (slopes, and in blue how deep the cracks are).
Run:  Blender --background --factory-startup --python tools/make_dock_wood.py
Modelled on photos of old dock boards at Flamingo Marina, Everglades: silver gray with raised grain, long cracks, knots, and a green film along the edges.
The sheet is 2 m wide and 2 m tall, 2048 pixels each way, repeating left to right. From the top:
  rows 0-7: eight boards of 12.5 cm; then .75 m of round piling, which also repeats top to bottom; then a row of 8 cut ends (4 round logs, 4 sawn boards)."""
import bpy, os
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/assets/'; N = 2048; rng = np.random.default_rng(11)
def nz(h, ax, ay, p, w=N):
    """repeating noise; bigger ax, ay = finer in that direction"""
    fx = np.fft.fftfreq(w)[None, :] * w; fy = np.fft.fftfreq(h)[:, None] * h; q = np.real(np.fft.ifft2(np.fft.fft2(rng.standard_normal((h, w))) / (1 + (fx / ax) ** 2 + (fy / ay) ** 2) ** p)); return ((q - q.mean()) / q.std()).astype('f4')
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a + (b - a) * t
def crack(d, w): return np.clip(1 - np.abs(d) / np.maximum(w, 1e-6), 0, 1)
def timber(h, wrap, seed):
    """h pixels of wood, grain running left to right. Returns color (linear) and height in mm"""
    global rng; rng = np.random.default_rng(seed); m = h / 1024.; X = (np.arange(N)[None, :] + .5) / N * 2; Y = (np.arange(h)[:, None] + .5) / 1024.          # metres
    c = max(1, h / 128)                                                                                                       # how many boards tall
    warp = nz(h, 2.5, 2.2 * c, 1.7) * .0045 + nz(h, 9, 5 * c, 1.5) * .0011; kd = np.zeros((h, N), 'f4'); ka = np.zeros((h, N), 'f4'); fy = Y + warp; knots = []
    for _ in range(int(rng.integers(1, 4)) if not wrap else 7):
        kx, ky, r = rng.uniform(0, 2), rng.uniform(.02, m - .02), rng.uniform(.008, .018); knots.append((kx, ky, r)); dx = (X - kx + 1) % 2 - 1; dy = (Y - ky + m / 2) % m - m / 2 if wrap else Y - ky
        q = np.sqrt((dx / 1.25) ** 2 + dy ** 2) / r; fy = fy - dy * .85 * np.exp(-((dx / (r * 4.2)) ** 2 + (dy / (r * 2.0)) ** 2)); kd = np.maximum(kd, 1 - ss(.75, 1.05, q)); ka = np.maximum(ka, np.exp(-(q / 1.9) ** 2))
    if wrap: g = fy * 150 + 1.3 * nz(h, 1.6, 3, 1.8)
    else:                                                                                                                       # a flat-sawn board: the saw cuts the yearly rings at a slant, which gives the arches
        yc, d0 = rng.uniform(.03, .095), rng.uniform(.012, .05); g = np.sqrt((fy - yc) ** 2 + (d0 + .016 * np.sin(np.pi * X + rng.uniform(0, 6)) + .006 * np.sin(3 * np.pi * X + 1)) ** 2) * rng.uniform(210, 270)
    f = g % 1; late = ss(.42, .80, f) * (1 - ss(.90, 1., f)); fib = nz(h, 7, 260 * c, .9); fine = nz(h, 26, 520 * c, .75); blot = nz(h, 5, 3 * c, 1.6); pore = np.clip(nz(h, 14, 330 * c, .8) - 1.3, 0, 2)
    ck = np.zeros((h, N), 'f4')
    for _ in range(int(26 * c) if not wrap else 80):                                                                           # drying cracks follow the grain
        y0, x0, L, w = rng.uniform(0, m), rng.uniform(0, 2), rng.uniform(.05, .55) ** 1.2, rng.uniform(.0003, .0011) * (1 if rng.random() < .86 else 2.0); dx = (X - x0 + 1) % 2 - 1; j = int(min(h - 1, y0 * 1024)); col = int(x0 / 2 * N) % N
        lvl = fy[j, col]; ck = np.maximum(ck, crack(fy - lvl + .0009 * nz(1, 40, 1, 1.1), np.maximum(w * np.sqrt(np.clip(1 - (dx / L) ** 2, 0, 1)), .0009)) * np.clip(w / .0008, .35, 1) * ss(1, .75, np.abs(dx) / L) * (np.abs(dx) < L))
    for kx, ky, r in knots:                                                                                                    # star cracks in the knots
        dx = (X - kx + 1) % 2 - 1; dy = (Y - ky + m / 2) % m - m / 2 if wrap else Y - ky; a = np.arctan2(dy, dx); q = np.sqrt(dx ** 2 + dy ** 2)
        for t in rng.uniform(-3.1, 3.1, 3): ck = np.maximum(ck, crack(np.sin(a - t) * q, .0009 * (1 - q / (r * 1.2))) * (np.cos(a - t) > 0) * (q < r * 1.1) * .8)
    H = .34 * late + .13 * fib + .07 * fine - .22 * pore - 2.1 * ck + .10 * kd - .25 * ka * (1 - kd) * late
    C = np.empty((h, N, 3), 'f4'); C[:] = (.300, .290, .275); C *= (1 + .10 * fib + .07 * fine + .085 * blot)[..., None]
    C = mix(C, np.array((.375, .372, .375), 'f4'), (late * .50)[..., None]); C = mix(C, np.array((.185, .165, .140), 'f4'), (ss(.05, .38, f) * (1 - ss(.38, .50, f)) * .50)[..., None])   # raised summer wood bleaches silver, the soft wood between it stays darker
    warm = ss(.7, 2.2, nz(h, 6, 9 * c, 1.4)); C = mix(C, C * np.array((1.12, .97, .80), 'f4'), (warm * .6)[..., None])
    C = mix(C, np.array((.115, .088, .062), 'f4') * (1 + .5 * np.sin(np.minimum(kd, 1) * 9))[..., None], (kd * .72)[..., None]); C *= (1 - .32 * ka * (1 - kd))[..., None]
    streak = ss(.9, 2.4, nz(h, 5, 60 * c, 1.1)); C *= (1 - .42 * streak - .30 * np.minimum(pore, 1.2))[..., None]
    if not wrap:
        edge = np.minimum(Y, m - Y); e = np.clip(1 - edge / .030 + .30 * nz(h, 6, 3, 1.5), 0, 1) * rng.choice([.25, .5, .9]); al = np.clip(e + rng.choice([0, 0, .22, .45]) * ss(-.6, 1.2, blot), 0, .85); C = mix(C, C * np.array((.82, .93, .68), 'f4') * .88, al[..., None])
        worn = 1 - ss(0, .004, edge); H = H - worn * .7; C *= (1 - .30 * worn)[..., None]
    mid = np.array((.29, .28, .265), 'f4'); C = mid * np.clip(C / mid, .02, None) ** 1.55; C *= (1 - .90 * np.clip(ck * 1.5, 0, 1))[..., None]; return C, H, np.clip(ck * 1.25 + .25 * pore, 0, 1)
def ends(k):
    """256 pixels square of end grain: rings, and cracks from the middle outwards"""
    global rng; rng = np.random.default_rng(70 + k); y, x = np.mgrid[0:256, 0:256] / 256. - .5; rnd = k < 4; cx, cy = (rng.uniform(-.05, .05), rng.uniform(-.05, .05)) if rnd else (rng.uniform(-.3, .3), rng.uniform(.6, 1.1))
    r = np.hypot(x - cx, y - cy) + .012 * nz(256, 3, 3, 1.6, 256); f = (r * (26 if rnd else 22)) % 1; late = ss(.45, .8, f) * (1 - ss(.9, 1, f)); a = np.arctan2(y - cy, x - cx); n = nz(256, 60, 60, .8, 256); ck = np.zeros((256, 256), 'f4')
    for t in rng.uniform(-3.1, 3.1, 9 if rnd else 0): L = rng.uniform(.2, .55); ck = np.maximum(ck, crack(np.sin(a - t + .05 * np.sin(r * 30)) * r, .013 * (1 - np.clip(np.abs(r - L * .8) / L, 0, 1))) * (np.cos(a - t) > 0))
    if not rnd:
        for _ in range(4): x0 = rng.uniform(-.45, .45); ck = np.maximum(ck, crack(x - x0 - .04 * np.sin(y * 6), .008))
    C = mix(np.array((.155, .140, .118)), np.array((.265, .250, .228)), late[..., None]) * (1 + .13 * n + .10 * nz(256, 5, 5, 1.5, 256))[..., None] * (1 - .85 * ck)[..., None]; return C.astype('f4'), (.3 * late + .1 * n - 1.6 * ck).astype('f4'), ck
A = [timber(128, False, 20 + i) for i in range(8)] + [timber(768, True, 50)]; E = [ends(k) for k in range(8)]
C, H, K = [np.concatenate([a[i] for a in A] + [np.concatenate([e[i] for e in E], 1)], 0) for i in range(3)]
gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / 2; gy = np.empty_like(H); s = 0                                                     # mm per pixel; one pixel is close to 1 mm
for h in [128] * 8 + [768, 256]: b = H[s:s + h]; gy[s:s + h] = ((np.roll(b, -1, 0) - np.roll(b, 1, 0)) / 2) if h == 768 else np.gradient(b, axis=0); s += h
nn = np.stack([-gx, -gy, np.ones_like(gx)], -1); nn /= np.linalg.norm(nn, axis=-1, keepdims=True); nn = nn * .5 + .5; nn[..., 2] = 1 - K
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-6, 1) ** (1 / 2.4) - .055)
def save(name, arr, q):
    im = bpy.data.images.get(name) or bpy.data.images.new(name, N, N, alpha=False); im.colorspace_settings.name = 'Non-Color'; px = np.ones((N, N, 4), 'f4'); px[..., :3] = np.clip(arr[::-1], 0, 1); im.pixels.foreach_set(px.ravel()); im.filepath_raw = ROOT + name; im.file_format = 'JPEG'; im.save(filepath=ROOT + name, quality=q); print(name, os.path.getsize(ROOT + name) // 1024, 'KB')
save('dock_wood.jpg', srgb(C), 88); save('dock_wood_n.jpg', nn, 90)
