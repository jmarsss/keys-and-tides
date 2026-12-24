"""Cuts the outboard recordings in assets/sounds/source into seamless loops, each at one exact engine speed (assets/sounds/*.flac).

Run:  Blender --background --factory-startup --python tools/make_engine_loops.py     (Blender only lends its Python and numpy)
All three recordings are Creative Commons 0 from freesound.org: 334173 by abricenop, 454201 and 637744 by kyles.
"""
import numpy as np, os, subprocess, tempfile, wave
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/assets/sounds/'; SRC = ROOT + 'source/'; F = 44100; rng = np.random.default_rng(4); TMP = tempfile.mkdtemp()

def load(name):
    p = TMP + '/in.wav'; subprocess.run(['afconvert', '-f', 'WAVE', '-d', f'LEI16@{F}', '-c', '1', '--mix', SRC + name, p], check=True)
    w = wave.open(p); return np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(float) / 32768
def steady(x, f0, spread=.12):
    """follow one strong tone near f0 Hz and stretch time so it stays exactly level: the loop then has one constant engine speed"""
    n, hop = int(.24 * F), int(.02 * F); N = 1 << 16; win = np.hanning(n); fr, at = [], []; f = f0
    for i in range(0, len(x) - n, hop):
        s = np.abs(np.fft.rfft(x[i:i + n] * win, N)); a, b = int(f * (1 - spread) * N / F), int(f * (1 + spread) * N / F); k = a + int(np.argmax(s[a:b])); fr.append(k * F / N); at.append(i + n / 2); f += (fr[-1] - f) * .3
    fr = np.array(fr); k = 15; fr = np.convolve(np.pad(fr, k // 2, 'edge'), np.ones(k) / k, 'valid'); ref = float(np.median(fr)); rate = np.interp(np.arange(len(x)), at, fr) / ref; tau = np.concatenate([[0], np.cumsum(rate)])[:len(x)]
    return np.interp(np.interp(np.arange(0, tau[-1]), tau, np.arange(len(x))), np.arange(len(x)), x), ref, (float(fr.min()), float(fr.max()))
def level(x, t=.35):
    """even out slow loudness swings, so the loop does not pump"""
    n = int(t * F); e = np.sqrt(np.convolve(np.pad(x * x, n // 2, 'reflect'), np.ones(n) / n, 'same')[n // 2:n // 2 + len(x)]); return x / np.maximum(e, e.max() * .2) * float(np.median(e))
def match(x, tail, lo, hi):
    """where in x[lo:hi] the wave looks most like tail"""
    m = len(tail); seg = x[lo:hi + m]; N = 1 << int(np.ceil(np.log2(len(seg) + m))); c = np.fft.irfft(np.fft.rfft(seg, N) * np.conj(np.fft.rfft(tail, N)), N)[:hi - lo]; e = np.concatenate([[0], np.cumsum(seg ** 2)]); c = c / np.sqrt((e[m:m + hi - lo] - e[:hi - lo]) * (tail ** 2).sum() + 1e-12); k = int(np.argmax(c)); return lo + k, float(c[k])
def fade(a, b, r):
    """crossfade; matching waves (r near 1) add up, unrelated ones need more"""
    t = np.linspace(0, 1, len(a)); u, v = 1 - t, t; g = np.sqrt(u * u + v * v + 2 * max(r, 0) * u * v); return (a * u + b * v) / g
def weave(x, secs, ov=.14):
    """a long loop from a short steady stretch: about one second at a time, always jumping between two spots where the wave lines up"""
    ov = int(ov * F); out = x[:ov * 2].copy(); pos = ov * 2; marks = []; L = int(secs * F)
    while len(out) < L + F:
        n = int(F * rng.uniform(.8, 1.5)); n = min(n, len(x) - pos); out = np.concatenate([out, x[pos:pos + n]]); tail = out[-ov:]; best = (0, -1.)
        for _ in range(4):
            lo = int(rng.integers(0, max(1, len(x) - ov - F))); k, r = match(x, tail, lo, min(lo + F // 2, len(x) - ov - F // 2))
            if r > best[1] and abs(k + ov - pos - n) > F // 4: best = (k, r)
        k, r = best; out[-ov:] = fade(tail, x[k:k + ov], r); pos = k + ov; marks.append(r)
    return close(out, L, ov, marks)
def close(out, L, ov, marks=()):
    k, r = match(out, out[:ov], L - F // 2, min(L + F // 2, len(out) - ov)); loop = out[:k].copy(); loop[:ov] = fade(out[k:k + ov], out[:ov], r); return loop, list(marks) + [r]
def save(name, x, rms):
    x = x - x.mean(); x = x * rms / np.sqrt((x * x).mean()); x = np.tanh(x * 1.0) if np.abs(x).max() > .95 else x; p = TMP + '/o.wav'; w = wave.open(p, 'w'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(F); w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()); w.close()
    subprocess.run(['afconvert', '-f', 'flac', '-d', 'flac', p, ROOT + name + '.flac'], check=True); return x
def hp(x, f):
    X = np.fft.rfft(x); q = np.fft.rfftfreq(len(x), 1 / F); return np.fft.irfft(X * (q / np.hypot(q, f)) ** 2, len(x))
def report(n, x, marks, extra=''):
    e = [np.sqrt((x[i:i + F // 4] ** 2).mean()) for i in range(0, len(x) - F // 4, F // 4)]; print('LOOP', n, f'{len(x) / F:.2f}s joins {min(marks):.2f}..{np.mean(marks):.2f} loudness swing {20 * np.log10(max(e) / min(e)):.1f} dB jump at loop point {abs(x[0] - x[-1]):.3f}', extra)

v = load('freesound_334173_mercury_verado.mp3')                            # six cylinders fire three times a turn: rpm = firing tone * 20
for n, a, b, f, k in (('idle', 22.4, 26.9, 104, 3), ('fast', 31.6, 35.9, 132, 2)):
    x, ref, r = steady(hp(v[int(a * F):int(b * F)], 24), f); x, m = weave(level(x), 11); report(n, save(n, x, .16), m, f'rpm {ref / k * 20:.0f}, tone was {r[0]:.1f}..{r[1]:.1f} Hz')
h = load('freesound_637744_onboard_high_speed.mp3'); x, ref, r = steady(hp(h[int(66 * F):int(86 * F)], 40), 297, .03); x, m = close(level(x, .8), 15 * F, int(.2 * F)); report('high', save('high', x, .20), m, f'rpm {ref * 20:.0f}, tone was {r[0]:.1f}..{r[1]:.1f} Hz')
l = load('freesound_454201_low_gear_bubbling.mp3'); x, m = close(level(hp(l[int(3 * F):int(20 * F)], 40), 1.2), 15 * F, int(.9 * F)); report('burble', save('burble', x, .16), m)
