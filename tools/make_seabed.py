"""Makes the tileable Florida seabed texture. R: depth variation, G: seagrass, B: sand ripples, A: grain.
Run: Blender --background --python tools/make_seabed.py"""
import bpy, os, numpy as np
N = 1024; rng = np.random.default_rng(11); yy, xx = np.mgrid[0:N, 0:N] / N
def noise(f, o, gain=.5):
    a = np.zeros((N, N)); w = 1
    for _ in range(o):
        g = rng.random((f, f)); X = xx * f; Y = yy * f; i = X.astype(int); j = Y.astype(int); u = X - i; v = Y - j; u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10)
        a += w * ((g[j % f, i % f] * (1 - u) + g[j % f, (i + 1) % f] * u) * (1 - v) + (g[(j + 1) % f, i % f] * (1 - u) + g[(j + 1) % f, (i + 1) % f] * u) * v); w *= gain; f *= 2
        if f > N // 2: break
    a -= a.min(); return a / a.max()
bend = noise(3, 5); ripple = .5 + .5 * np.sin(2 * np.pi * (yy * 26 + 2.2 * bend + .25 * noise(16, 3))); ripple = ripple ** 1.5 * (.55 + .45 * noise(6, 3))
px = np.stack([noise(2, 6, .45), noise(7, 7, .62), ripple, .6 * rng.random((N, N)) + .4 * noise(128, 2)], -1).astype(np.float32)
im = bpy.data.images.new('T_Seabed', N, N, alpha=True); im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'CHANNEL_PACKED'; im.pixels.foreach_set(px.ravel())
im.filepath_raw = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/FishingGame/Import/T_Seabed.png'; im.file_format = 'PNG'; im.save()
