"""Exports each boat part, a spray droplet and the foam texture for Unreal.
Run: Blender --background assets/motorboat.blend --python tools/export_unreal.py"""
import bpy, os, numpy as np
from mathutils import Matrix
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/FishingGame/Import/'
def out(ob, name):
    bpy.ops.object.select_all(action='DESELECT'); ob.hide_set(False); ob.parent = None; ob.matrix_world = Matrix.Identity(4); ob.name = name; ob.data.name = name
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(filepath=R + name + '.glb', export_format='GLB', use_selection=True, export_apply=True)
for n in ('BoatBody', 'Outboard', 'Propeller', 'SteeringWheel'): out(bpy.data.objects[n], 'SM_' + n)
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=.5); o = bpy.context.object; bpy.ops.object.shade_smooth(); out(o, 'SM_Drop')

# Foam: a raft of bubbles of many sizes, crowded along winding lines the way real foam drains into lace. Tileable.
N = 1024; rng = np.random.default_rng(4); yy, xx = np.mgrid[0:N, 0:N] / N
def noise(f, o=5):                                                     # tileable fractal noise from random waves
    a = np.zeros((N, N)); w = 1
    for k in range(o):
        g = rng.random((f, f)); X = xx * f; Y = yy * f; i = X.astype(int); j = Y.astype(int); u = X - i; v = Y - j; u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10)
        a += w * ((g[j % f, i % f] * (1 - u) + g[j % f, (i + 1) % f] * u) * (1 - v) + (g[(j + 1) % f, i % f] * (1 - u) + g[(j + 1) % f, (i + 1) % f] * u) * v); w *= .5; f *= 2
    a -= a.min(); return a / a.max()
wx, wy = noise(4), noise(4)
def ridge(f, s): n = noise(f, 4); d = np.abs(n - np.median(n)); return np.exp(-(d / s) ** 2)
lace = np.maximum.reduce([ridge(5, .035), .9 * ridge(8, .04), .75 * ridge(13, .05), .6 * ridge(21, .06)])
big = noise(4, 6); cover = np.clip(lace * .62 + big * .55 - .1, 0, 1)
bub = np.zeros((N, N)); H = np.zeros((N, N))
for r, cnt in ((11, 500), (7, 2200), (4.5, 7000), (3, 16000)):
    for _ in range(cnt):
        cx, cy = rng.random(2) * N
        if rng.random() > cover[int(cy), int(cx)] ** 1.3 + .08: continue
        rr = r * rng.uniform(.6, 1.25); q = int(rr) + 1; X = (np.arange(int(cx) - q, int(cx) + q + 2)); Y = (np.arange(int(cy) - q, int(cy) + q + 2)); d = np.hypot(X[None, :] - cx, Y[:, None] - cy) / rr
        dome = np.sqrt(np.clip(1 - d * d, 0, 1)); ring = np.exp(-((d - .88) / .16) ** 2); ix = np.ix_(Y % N, X % N); bub[ix] = np.maximum(bub[ix], ring * .85 + dome * .30); H[ix] = np.maximum(H[ix], dome * rr / 11)
def rank(a): r = np.empty(a.size); r[np.argsort(a.ravel())] = np.linspace(0, 1, a.size); return r.reshape(a.shape)
thr = rank(cover * .8 + bub * .28 + rng.random((N, N)) * .02)             # R: evens out so coverage maps straight to white area
gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)); gy = (np.roll(H, -1, 0) - np.roll(H, 1, 0))
px = np.stack([thr, np.clip(bub, 0, 1), np.clip(.5 + gx * 1.2, 0, 1), np.clip(.5 + gy * 1.2, 0, 1)], -1).astype(np.float32)
im = bpy.data.images.new('T_Foam', N, N, alpha=True); im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'CHANNEL_PACKED'; im.pixels[:] = px.ravel(); im.filepath_raw = R + 'T_Foam.png'; im.file_format = 'PNG'; im.save()
v = np.concatenate([px[..., :1].repeat(3, 2), (px[..., :1] > .55).astype(np.float32).repeat(3, 2) * (.5 + .5 * px[..., 1:2])], 1); v = np.concatenate([v, np.ones((N, 2 * N, 1), np.float32)], 2)
im = bpy.data.images.new('v', 2 * N, N); im.pixels[:] = v.ravel(); im.filepath_raw = '/private/tmp/claude-501/s/391988151784/scratchpad/foam.png'; im.file_format = 'PNG'; im.save()
