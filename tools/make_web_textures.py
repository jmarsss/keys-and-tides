"""Packs the foam and seabed pictures for the browser (3 channels, no transparency, so every browser reads them the same).
Run: Blender --background --python tools/make_web_textures.py"""
import bpy, os, zlib, struct, numpy as np
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def png(a, path):
    h, w, _ = a.shape; raw = np.concatenate([np.zeros((h, 1), np.uint8), a.reshape(h, w * 3)], 1).tobytes(); c = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + c(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + c(b'IDAT', zlib.compress(raw, 9)) + c(b'IEND', b''))
for src, dst in (('T_Foam', 'foam'), ('T_Seabed', 'seabed')):
    im = bpy.data.images.load(R + '/FishingGame/Import/' + src + '.png'); im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'CHANNEL_PACKED'; w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a)
    png((a.reshape(h, w, 4)[..., :3] * 255 + .5).astype(np.uint8), R + '/assets/' + dst + '.png'); print(dst, a.reshape(-1, 4).mean(0))
