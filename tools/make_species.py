"""Paints four more fish of the Florida Keys onto the mangrove snapper's pictures (assets/snapper/*.png): the scales, cheeks and fin rays stay, the colours change.
Run:  Blender --background --factory-startup --python tools/make_species.py     writes assets/fish/<name>_skin.jpg, _parts.jpg and _far.jpg. Their body shapes are in src/species.js.
The skin picture runs from the snout (left) to the tail (right) and from the back (top) to the belly (bottom).
"""
import bpy, numpy as np, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/assets/'; os.makedirs(ROOT + 'fish', exist_ok=True); rng = np.random.default_rng(2)
def load(n): im = bpy.data.images.load(ROOT + 'snapper/' + n); im.colorspace_settings.name = 'Non-Color'; w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); return a.reshape(h, w, 4)[::-1, :, :3].copy()
def save(a, n):
    h, w = a.shape[:2]; im = bpy.data.images.new(n, w, h); im.colorspace_settings.name = 'Non-Color'; o = np.ones((h, w, 4), np.float32); o[..., :3] = np.clip(a, 0, 1); im.pixels.foreach_set(o[::-1].ravel()); im.filepath_raw = ROOT + 'fish/' + n; im.file_format = 'JPEG'; s = bpy.context.scene.render.image_settings; im.save(quality=90)
def blur(a, r):
    for ax in (0, 1): p = np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in range(2)], 'edge'); c = np.cumsum(p, ax, dtype=np.float64); n = a.shape[ax]; a = ((np.take(c, range(2 * r + 1, 2 * r + 1 + n), ax) - np.take(c, range(n), ax)) / (2 * r + 1)).astype(np.float32)
    return a
half = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
ss = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1)); C = lambda *c: np.array(c, np.float32) / 255
def noise(u, v, fu, fv, seed):
    g = np.random.default_rng(seed).random((64, 64)).astype(np.float32); x, y = u * fu, v * fv; i, j = x.astype(int), y.astype(int); a, b = x - i, y - j; a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b); G = lambda p, q: g[q % 64, p % 64]; return (G(i, j) * (1 - a) + G(i + 1, j) * a) * (1 - b) + (G(i, j + 1) * (1 - a) + G(i + 1, j + 1) * a) * b
def lay(col, c, k): return col * (1 - k[..., None]) + c * k[..., None]
skin, parts = load('snapper_skin.png'), load('snapper_parts.png'); H, W = skin.shape[:2]; v, u = np.mgrid[0:H, 0:W].astype(np.float32); u /= W; v /= H; lum = skin @ np.array([.3, .59, .11], np.float32); detail = np.clip(lum / np.maximum(blur(lum, 46), .05), .45, 1.6)      # scale edges, mouth line and gill cover, without the snapper's own colours
def grad(*stops):
    out = np.zeros((H, W, 3), np.float32)
    for k in range(3): out[..., k] = np.interp(v, [s[0] for s in stops], [s[1][k] for s in stops])
    return out
def yellowtail():
    c = grad((0, C(92, 112, 128)), (.26, C(138, 150, 160)), (.45, C(206, 196, 194)), (.75, C(238, 226, 222)), (1, C(246, 240, 236))); sp = ss(noise(u, v, 44, 15, 5), .66, .76) * ss(v, .30, .24); c = lay(c, C(226, 192, 60), sp * .85)
    w = .030 + .055 * u ** 1.5 + .5 * ss(u, .84, .99); c = lay(c, C(240, 196, 38), ss(np.abs(v - .365 - .05 * u), w, w * .62)); lines = ss(np.abs((v * 17) % 1 - .5), .22, .10) * ss(v, .46, .52) * ss(v, .88, .78) * ss(u, .30, .40); return lay(c, C(232, 200, 110), lines * .45), dict(dorsal=C(236, 196, 52), caudal=C(244, 200, 34), anal=C(236, 206, 96), pectoral=C(232, 200, 140), pelvic=C(238, 216, 140))
def grunt():
    c = grad((0, C(176, 146, 60)), (.3, C(220, 182, 70)), (.7, C(230, 196, 92)), (1, C(236, 218, 160))); q = v * 13 + .55 * np.sin(u * 5 + 1) + (1 - ss(u, 0, .34)) * 1.3 * np.sin(v * 7) + .22 * noise(u, v, 26, 9, 8); d = np.abs(q % 1 - .5); k = ss(v, .93, .84) * ss(u, .02, .07) * ss(u, .97, .90); c = lay(c, C(70, 78, 82), ss(d, .27, .19) * k * .75); return lay(c, C(104, 172, 214), ss(d, .20, .10) * k), dict(dorsal=C(196, 164, 74), caudal=C(48, 44, 42), anal=C(202, 172, 84), pectoral=C(222, 190, 100), pelvic=C(210, 180, 90))
def mutton():
    c = grad((0, C(98, 106, 66)), (.24, C(134, 130, 84)), (.42, C(204, 142, 116)), (.66, C(228, 164, 146)), (1, C(246, 226, 214))); bars = ss(np.sin(u * 46 + v * 3), .1, .9) * ss(v, .50, .30) * ss(u, .30, .40); c = lay(c, C(96, 92, 62), bars * .30)
    c = lay(c, C(22, 20, 22), ss(np.hypot((u - .655) / .020, (v - .300) / .050), 1, .72)); b = ss(np.abs(v - .47 - .10 * np.sin(u * 11) - .012 * np.sin(u * 60)), .016, .007) * ss(u, .33, .27) * ss(u, .04, .08); c = lay(c, C(92, 164, 206), b); return c, dict(dorsal=C(196, 104, 78), caudal=C(206, 82, 62), anal=C(212, 96, 76), pectoral=C(220, 140, 116), pelvic=C(214, 104, 84))
def grouper():
    c = grad((0, C(84, 76, 60)), (.4, C(124, 112, 90)), (.8, C(156, 144, 122)), (1, C(178, 166, 146))); n = noise(u, v, 13, 6, 11) * .75 + noise(u, v, 40, 18, 12) * .25; blot = ss(n, .50, .60) * ss(v, .92, .70); c = lay(c, C(56, 48, 40), blot * .82); return lay(c, C(166, 112, 62), ss(noise(u, v, 90, 40, 13), .70, .80) * .55 * ss(v, 1, .5)), dict(dorsal=C(84, 74, 60), caudal=C(58, 52, 48), anal=C(72, 64, 54), pectoral=C(116, 92, 64), pelvic=C(84, 72, 58))
P2 = parts @ np.array([.3, .59, .11], np.float32); boxes = dict(dorsal=(0, 256, 0, 1024), caudal=(256, 512, 0, 512), anal=(256, 512, 512, 1024), pectoral=(512, 768, 0, 512), pelvic=(512, 768, 512, 1024))
for name, f in (('yellowtail', yellowtail), ('grunt', grunt), ('mutton', mutton), ('grouper', grouper)):
    c, fins = f(); s = c * (.30 + .70 * detail[..., None]); tail = ss(u, .93, .995)[..., None]; s = s * (1 - tail) + fins['caudal'] * (.5 + .5 * detail[..., None]) * tail; p = parts.copy()
    for k, (a, b, x, y) in boxes.items():
        q = P2[a:b, x:y]; d = (q / q.mean())[..., None]; e = np.linspace(1, 0, b - a)[:, None, None]; col = np.broadcast_to(fins[k], d.shape[:2] + (3,)).copy()
        if name == 'grunt' and k == 'caudal': col = lay(col, C(214, 178, 70), np.broadcast_to(ss(e, .80, .97)[..., 0], col.shape[:2]))
        if name == 'grouper': col = col * (1 - .45 * ss(e, .72, .86)) + C(190, 180, 160) * .45 * ss(e, .95, .99)
        p[a:b, x:y] = col * (.45 + .55 * d)
    far = np.concatenate([half(s), np.zeros((512, 1024, 3), np.float32)]); far[512:] = np.concatenate([half(p[i:i + 2].repeat(2, 1))[:1] if 0 else (p[i:i + 1] + p[i + 1:i + 2]) / 2 for i in range(0, 1024, 2)])
    save(half(s), f'{name}_skin.jpg'); save(half(p), f'{name}_parts.jpg'); save(half(far), f'{name}_far.jpg')
