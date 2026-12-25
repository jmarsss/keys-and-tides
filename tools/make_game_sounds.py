"""Cuts the sounds of rain, wind, waves, the hull, the reel and splashes out of long recordings into small files in assets/sounds.
Usage: blender -b --factory-startup --python tools/make_game_sounds.py -- <folder with the recordings>
The recordings are too big to keep here. All are Creative Commons 0 from freesound.org; the number at the start of each name is its number there."""
import glob, os, sys
import aud
import numpy as np
SRC = sys.argv[-1]; OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets', 'sounds')
# name: recording, from, length, crossfade (0 = plays once), stereo, samples per second, cut below (Hz), loudness (dB, average for loops and peak for the others)
CUTS = {
    'rain':   (572429, 200., 14., 1.5, True, 32000, 60, -20), 'wind':   (876000, 96., 18., 3., True, 22050, 45, -20), 'waves':  (352356, 126., 28., 3., True, 32000, 60, -20),
    'hull':   (480838, .6, 20., 2., False, 24000, 70, -20), 'reel':   (118973, 2.4, 4.2, .5, False, 32000, 300, -20), 'drag':   (563556, .30, .95, .15, False, 32000, 300, -20),
    'cast':   (529665, 1.72, .40, 0, False, 32000, 250, -2), 'splash': (507091, .85, 1.5, 0, True, 32000, 60, -2), 'plop':   (853279, 0., .30, 0, False, 32000, 60, -2)}


def cut(name, num, a, length, fade, stereo, rate, low, db):
    s = aud.Sound.file(glob.glob(os.path.join(SRC, f'{num}__*'))[0]); r = int(s.specs[0]); total = s.length; n0 = int(a * r); n = int((length + fade) * r); d = s.limit(a, a + length + fade + .05).data().astype('f8')[:n]; assert len(d) > n * .98, (name, len(d), n, total)
    if d.shape[1] > 2: d = d[:, np.argsort(-(d ** 2).sum(0))[:2]]                 # surround recording: the two loudest microphones
    if not stereo: d = d[:, [np.argmax((d ** 2).sum(0))]]
    elif d.shape[1] == 1: d = np.repeat(d, 2, 1)
    m = int(round(len(d) * rate / r)); F = np.fft.rfft(d, axis=0); f = np.fft.rfftfreq(len(d), 1 / r); F *= (1 / np.sqrt(1 + (low / np.maximum(f, 1e-6)) ** 8))[:, None]; F = F[:m // 2 + 1]; F[int(.94 * len(F)):] *= np.linspace(1, 0, len(F) - int(.94 * len(F)))[:, None]; d = np.fft.irfft(F, m, axis=0) * m / len(d)
    if fade:                                                                     # the end fades into what came just before the start, so the loop has no seam
        k = int(fade * rate); t = np.linspace(0, np.pi / 2, k)[:, None]; body = d[k:].copy(); body[-k:] = body[-k:] * np.cos(t) + d[:k] * np.sin(t); d = body; g = 10 ** (db / 20) / np.sqrt((d ** 2).mean()); d = np.tanh(d * g / .9) * .9 if abs(d * g).max() > .9 else d * g
    else: i = int(.004 * rate); o = int(.35 * len(d)); d[:i] *= np.linspace(0, 1, i)[:, None]; d[-o:] *= np.linspace(1, 0, o)[:, None] ** 2; d *= 10 ** (db / 20) / abs(d).max()
    p = os.path.join(OUT, name + '.flac'); aud.Sound.buffer(np.ascontiguousarray(d, 'f4'), rate).write(p, rate, d.shape[1], aud.FORMAT_S16, aud.CONTAINER_FLAC, aud.CODEC_FLAC, 0, 4096)
    b = aud.Sound.file(p); e = b.data(); j = abs(e[0] - e[-1]).max(); print(f'{name:7s} {len(e) / b.specs[0]:6.2f} s  {e.shape[1]} ch  {os.path.getsize(p) / 1e3:6.0f} KB  average {20 * np.log10(np.sqrt((e ** 2).mean())):.1f} dB  peak {abs(e).max():.2f}  seam {j:.3f} (typical step {np.abs(np.diff(e, axis=0)).mean():.3f})')


for name, c in CUTS.items(): cut(name, *c)
