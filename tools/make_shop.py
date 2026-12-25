"""Builds the inside of the bait shop with everything that is for sale, bakes its light, and exports assets/shop.glb, shop_light.jpg and shop_wood*.jpg (+ .blend).
Run:  Blender --background --factory-startup --python tools/make_shop.py [-- quick]
Metres, +Z up. You come in at y=0 and look along +Y. src/shop.js puts the boats, the rods and your fish in, and moves the camera.
"""
import bpy, bmesh, math, os, random, sys
import numpy as np
from mathutils import Vector as V, Matrix, noise
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/assets/'; QUICK = 'quick' in sys.argv; sys.path.insert(0, os.path.dirname(ROOT[:-1]) + '/tools'); from sign_fonts import font as lettering; R = random.Random(7)
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
mix = lambda a, b, t: tuple(x + (y - x) * t for x, y in zip(a, b))
# ------------------------------------------------------------ materials. Colour comes from the points of the model
MATS = {}
def mat(name, rough, metal=0., coat=0., alpha=1., glow=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat; b.inputs['Alpha'].default_value = alpha
    if glow: nt.links.new(a.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = glow
    MATS[name] = m; return m
mat('Wood', .72); mat('Plain', .6); mat('Gloss', .28, coat=.5); mat('Rubber', .85); mat('Steel', .28, 1.); mat('Brushed', .45, 1.); mat('Ice', .12, coat=1.); mat('Glass', .04, alpha=.13); mat('Glow', .5, glow=6.); mat('Screen', .2); mat('Map', .8); mat('View', 1.); mat('Water', .05, alpha=.35)

class Part:
    """a named piece made of simple shapes; one mesh per material"""
    def __init__(s, name, at=(0, 0, 0), parent=None): s.name, s.at, s.parent, s.g = name, V(at), parent, {}
    def add(s, m, vs, ns, fs, col, uv=None):
        g = s.g.setdefault(m, dict(v=[], n=[], c=[], f=[], u=[])); k = len(g['v']); g['v'] += [V(p) for p in vs]; g['n'] += [V(n).normalized() for n in ns]; g['c'] += [col(p) if callable(col) else col for p in vs]; g['u'] += uv or [(0, 0)] * len(vs); g['f'] += [tuple(i + k for i in f) for f in fs]; return s
    def box(s, m, lo, hi, col, b=0., M=None):
        """b = rounded edge. Wood grain runs along the longest side, every board gets its own piece of it"""
        lo, hi = V(lo), V(hi); sz = hi - lo; ln = max(range(3), key=lambda i: sz[i]); o1, o2 = [i for i in range(3) if i != ln]; ou, ov = R.random() * 7, R.random() * 7; b = min(b, *(x * .45 for x in sz)); vs, ns, fs, uv = [], [], [], []
        def quad(ps, n):
            k = len(vs); c = (ps[1] - ps[0]).cross(ps[2] - ps[1]); ps = ps if c.dot(V(n)) > 0 else ps[::-1]
            for p in ps: vs.append(p); ns.append(n); uv.append(((p[ln] - lo[ln]) / 1.6 + ou, (p[o1] - lo[o1] + p[o2] - lo[o2]) / .8 + ov))
            fs.append(tuple(range(k, k + len(ps))))
        for ax in range(3):
            u, w = (ax + 1) % 3, (ax + 2) % 3
            for sg in (-1, 1):
                n = V((0, 0, 0)); n[ax] = sg; q = []
                for a, c in ((0, 0), (1, 0), (1, 1), (0, 1)): p = V((0, 0, 0)); p[ax] = hi[ax] if sg > 0 else lo[ax]; p[u] = hi[u] - b if a else lo[u] + b; p[w] = hi[w] - b if c else lo[w] + b; q.append(p)
                quad(q, n)
                if b:                                                          # slanted strips along two of the edges of each side, enough for all twelve
                    for sw in (-1, 1):
                        nn = V((0, 0, 0)); nn[ax] = sg; nn[u] = sw; q = []
                        for a, c in ((0, 0), (1, 0), (1, 1), (0, 1)): p = V((0, 0, 0)); p[ax] = (hi[ax] if sg > 0 else lo[ax]) - (0 if a else sg * b); p[u] = (hi[u] if sw > 0 else lo[u]) - (sw * b if a else 0); p[w] = hi[w] - b if c else lo[w] + b; q.append(p)
                        quad(q, nn.normalized())
        if b:                                                                  # the eight corners
            for i in range(8):
                sg = [1 if i >> k & 1 else -1 for k in range(3)]; c = V([(hi if sg[k] > 0 else lo)[k] for k in range(3)]); quad([V([c[k] - (0 if k == ax else sg[k] * b) for k in range(3)]) for ax in range(3)], V(sg).normalized())
        if M: vs = [M @ p for p in vs]; q = M.to_3x3(); ns = [q @ n for n in ns]
        return s.add(m, vs, ns, fs, col, uv)
    def lathe(s, m, prof, col, at=(0, 0, 0), axis=(0, 0, 1), seg=32, sharp=.6):
        """prof: (distance along the axis, radius); corners sharper than `sharp` stay sharp"""
        at, ax = V(at), V(axis).normalized(); a = ax.orthogonal().normalized(); b = ax.cross(a); vs, ns, fs, uv = [], [], [], []; prof = [V((p[0], p[1])) for p in prof]; nn = []
        for p, q in zip(prof, prof[1:]): d = q - p; nn.append(V((-d.y, d.x)).normalized() if d.length > 1e-9 else V((0, 1)))
        for i, (p, q) in enumerate(zip(prof, prof[1:])):
            n0 = (nn[i] + nn[i - 1]).normalized() if i and nn[i].dot(nn[i - 1]) > sharp else nn[i]; n1 = (nn[i] + nn[i + 1]).normalized() if i + 1 < len(nn) and nn[i].dot(nn[i + 1]) > sharp else nn[i]; k = len(vs)
            for j in range(seg + 1):
                t = 2 * math.pi * j / seg; r = a * math.cos(t) + b * math.sin(t)
                for w, n in ((p, n0), (q, n1)): vs.append(at + ax * w.x + r * w.y); ns.append(r * n.y + ax * n.x); uv.append((w.x / 1.6, t * max(w.y, .02) / .8))
            for j in range(seg): u = k + j * 2; fs.append((u, u + 2, u + 3, u + 1))
        return s.add(m, vs, ns, fs, col, uv)
    def cyl(s, m, p, q, r, col, seg=20, r2=None, b=0.):
        p, q = V(p), V(q); L = (q - p).length; r2 = r if r2 is None else r2; return s.lathe(m, [(0, 0), (0, r - b), (b, r), (L - b, r2), (L, r2 - b), (L, 0)] if b else [(0, 0), (0, r), (L, r2), (L, 0)], col, p, q - p, seg)
    def tube(s, m, pts, r, col, seg=8, cap=True):
        pts = [V(p) for p in pts]; n = len(pts); vs, ns, fs, uv = [], [], [], []; side = V((.3, .9, .2)); run = 0
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized(); side = side - d * side.dot(d); side = side.normalized() if side.length > 1e-4 else d.orthogonal().normalized(); up = d.cross(side); rr = r(i / (n - 1)) if callable(r) else r; run += (p - pts[i - 1]).length if i else 0
            for j in range(seg): t = 2 * math.pi * j / seg; e = side * math.cos(t) + up * math.sin(t); vs.append(p + e * rr); ns.append(e); uv.append((run / 1.6, t * rr / .8))
        for i in range(n - 1):
            for j in range(seg): a, b = i * seg + j, i * seg + (j + 1) % seg; fs.append((a, b, b + seg, a + seg))
        if cap: fs += [tuple(range(seg))[::-1], tuple(range((n - 1) * seg, n * seg))]
        return s.add(m, vs, ns, fs, col, uv)
    def ball(s, m, c, r, col, seg=20):
        c = V(c); r = V(r) if hasattr(r, '__len__') else V((r, r, r)); vs, ns, fs = [], [], []; k = seg // 2
        for i in range(k + 1):
            for j in range(seg + 1): t, a = math.pi * i / k, 2 * math.pi * j / seg; n = V((math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t))); vs.append(c + V((n.x * r.x, n.y * r.y, n.z * r.z))); ns.append(V((n.x / r.x, n.y / r.y, n.z / r.z)))
        for i in range(k):
            for j in range(seg): a = i * (seg + 1) + j; fs.append((a, a + seg + 1, a + seg + 2, a + 1))
        return s.add(m, vs, ns, fs, col)
    def text(s, m, body, at, size, col, right=(1, 0, 0), up=(0, 0, 1), deep=.002, font='label'):
        cu = bpy.data.curves.new('t', 'FONT'); cu.body = body; cu.font = lettering(font); cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.extrude = deep; cu.resolution_u = 4; ob = bpy.data.objects.new('t', cu); bpy.context.collection.objects.link(ob); me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob)
        r, u = V(right), V(up); o = r.cross(u); P = lambda v: r * v.x + u * v.y + o * v.z
        for f in me.polygons: s.add(m, [V(at) + P(me.vertices[i].co) for i in f.vertices], [P(f.normal)] * len(f.vertices), [tuple(range(len(f.vertices)))], col)
        return s
    def quad(s, m, a, b, c, d, col): n = (V(b) - V(a)).cross(V(d) - V(a)).normalized(); return s.add(m, [a, b, c, d], [n] * 4, [(0, 1, 2, 3)], col, [(0, 0), (1, 0), (1, 1), (0, 1)])
    def done(s):
        top = bpy.data.objects.new(s.name, None); bpy.context.collection.objects.link(top); top.location = s.at
        if s.parent: top.parent = s.parent
        s.obs = []
        for m, g in s.g.items():
            me = bpy.data.meshes.new(s.name + '_' + m); me.from_pydata(g['v'], [], g['f']); me.materials.append(MATS[m]); at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', [x for c in g['c'] for x in (*c, 1)]); me.color_attributes.active_color = at; me.color_attributes.render_color_index = 0
            ul = me.uv_layers.new(name='UV'); ul.data.foreach_set('uv', [x for l in me.loops for x in g['u'][l.vertex_index]])
            for p in me.polygons: p.use_smooth = True
            me.normals_split_custom_set_from_vertices(g['n']); o = bpy.data.objects.new(s.name + '_' + m, me); bpy.context.collection.objects.link(o); o.parent = top; s.obs.append(o)
        return top
# ------------------------------------------------------------ the room
W, D, H, RG = 5., 7., 3.0, 4.7
OX0, OX1, OH = .75, 4.75, 2.75                                                  # the wide opening to the boat shed
room = Part('Room'); TIMBER = (.20, .125, .070); TEAL = (.30, .44, .42); CREAM = (.66, .62, .52)
paint = lambda base: (lambda k: tuple(min(1, x * k) for x in mix(base, (.42, .34, .25), .10 + .16 * R.random() ** 3)))(R.uniform(.86, 1.08))
floorc = lambda: mix((.30, .185, .105), (.17, .105, .062), R.random())
x = -W
while x < W - .01:                                                              # floor boards, two or three lengths each
    w = .145; y = 0
    while y < D + .15: L = min(R.uniform(1.8, 3.6), D + .15 - y); room.box('Wood', (x + .0015, y + .0015, -.03), (x + w - .0015, y + L - .0015, 0), floorc(), .002); y += L
    x += w
room.box('Plain', (-W - .2, -.2, -.12), (W + .2, D + .2, -.031), (.03, .025, .02))
def wall(p0, p1, z0, z1, out, col, bh=.165):                                    # boards from p0 to p1, facing the room
    z = z0; p0, p1 = V(p0), V(p1)
    while z < z1 - .01:
        h = min(bh, z1 - z); lo = V((min(p0.x, p1.x), min(p0.y, p1.y), z + .002)); hi = V((max(p0.x, p1.x), max(p0.y, p1.y), z + h - .002)); t = R.uniform(.022, .027); o = V(out); hi2 = hi.copy(); lo2 = lo.copy()
        for i in range(2):
            if o[i] > 0: lo2[i] -= .03; hi2[i] += t - .025
            if o[i] < 0: hi2[i] += .03; lo2[i] -= t - .025
        room.box('Wood', lo2, hi2, paint(col), .003); z += bh
WIN = (1.5, 3.7, 1.30, 2.35)
for z0, z1, c in ((0, .99, TEAL), (.99, H, CREAM)):
    wall((-W, 0, 0), (-W, D, 0), z0, z1, (1, 0, 0), c); wall((-W, D, 0), (OX0, D, 0), z0, min(z1, OH), (0, -1, 0), c)
    wall((-W, 0, 0), (-.75, 0, 0), z0, z1, (0, 1, 0), c); wall((.75, 0, 0), (W, 0, 0), z0, z1, (0, 1, 0), c)
    wall((W, 0, 0), (W, WIN[0], 0), z0, z1, (-1, 0, 0), c); wall((W, WIN[1], 0), (W, D, 0), z0, z1, (-1, 0, 0), c)
wall((W, WIN[0], 0), (W, WIN[1], 0), 0, .99, (-1, 0, 0), TEAL); wall((W, WIN[0], 0), (W, WIN[1], 0), .99, WIN[2], (-1, 0, 0), CREAM); wall((W, WIN[0], 0), (W, WIN[1], 0), WIN[3], H, (-1, 0, 0), CREAM); wall((OX1, D, 0), (W, D, 0), 0, OH, (0, -1, 0), CREAM); wall((-W, D, 0), (W, D, 0), OH, H, (0, -1, 0), CREAM)
z = H
while z < RG - .1: t = (z - H) / (RG - H); w = W * (1 - t) + .1; [wall((-w, y, 0), (w, y, 0), z, min(z + .165, RG), (0, o, 0), CREAM) for y, o in ((D, -1), (0, 1))]; z += .165
for sg, y0, y1 in ((-1, 0, D), (1, 0, WIN[0] - .06), (1, WIN[1] + .06, D)): room.box('Wood', (sg * W - (.045 if sg > 0 else -.02) - .0, y0, .985), (sg * W + (.0 if sg > 0 else .065) - (.02 if sg > 0 else .0), y1, 1.055), TIMBER, .004)
room.box('Wood', (-W, D - .055, .985), (OX0, D - .02, 1.055), TIMBER, .004)
for sg in (-1, 1):                                                              # skirting, corner posts
    room.box('Wood', (sg * (W - .045), 0, 0), (sg * (W - .02), D, .13), TIMBER, .003) if sg < 0 else room.box('Wood', (W - .045, 0, 0), (W - .02, D, .13), TIMBER, .003)
    for y in (.06, D - .06): room.box('Wood', (min(sg * W, sg * (W - .14)), y - .07, 0), (max(sg * W, sg * (W - .14)), y + .07, H), TIMBER, .006)
for x in (OX0, OX1): room.box('Wood', (x - .09, D - .12, 0), (x + .09, D + .14, OH + .02), TIMBER, .008)
room.box('Wood', (OX0 - .22, D - .13, OH), (OX1 + .22, D + .15, OH + .24), TIMBER, .008)
S = Matrix.Translation
for sg in (-1, 1):                                                              # roof boards on rafters, and the trusses
    a = math.atan2(RG - H, W); L = math.hypot(RG - H, W) + .5; M = S((0, 0, RG)) @ Matrix.Rotation(sg * a, 4, 'Y')
    d = .02
    while d < L: room.box('Wood', (min(sg * d, sg * (d + .155)), -.2, .02), (max(sg * d, sg * (d + .155)), D + .2, .045), mix((.42, .30, .185), (.30, .205, .12), R.random()), .002, M); d += .158
    for y in np.linspace(.02, D - .02, 9): room.box('Wood', (min(0, sg * L), y - .025, -.10), (max(0, sg * L), y + .025, .02), TIMBER, .004, M)
for y in (2.35, 4.65):
    room.box('Wood', (-W, y - .07, H - .06), (W, y + .07, H + .10), TIMBER, .008); room.box('Wood', (-.07, y - .06, H + .1), (.07, y + .06, RG - .06), TIMBER, .008)
    for sg in (-1, 1): room.box('Wood', (-.055, -.05, 0), (.055, .05, 2.15), TIMBER, .006, S((sg * 2.05, y, H + .06)) @ Matrix.Rotation(-sg * math.radians(58), 4, 'Y'))
DK = (.05, .04, .03)                                                            # a dark layer behind the boards, so no daylight shows between them
for a, b in (((-W - .06, -.06, -.03), (-W - .035, D + .06, H + .1)), ((-W, D + .035, -.03), (OX0, D + .06, H + .1)), ((OX1, D + .035, -.03), (W, D + .06, H + .1)), ((OX0, D + .035, OH), (OX1, D + .06, H + .1)), ((-W, -.06, -.03), (-.75, -.035, H + .1)), ((.75, -.06, -.03), (W, -.035, H + .1)), ((-.75, -.06, 2.2), (.75, -.035, H + .1)), ((W + .035, -.06, -.03), (W + .06, WIN[0] - .07, H + .1)), ((W + .035, WIN[1] + .07, -.03), (W + .06, D + .06, H + .1)), ((W + .035, WIN[0] - .07, -.03), (W + .06, WIN[1] + .07, WIN[2] - .07)), ((W + .035, WIN[0] - .07, WIN[3] + .07), (W + .06, WIN[1] + .07, H + .1))): room.box('Plain', a, b, DK)
for y, o in ((D + .045, -1), (-.045, 1)): room.add('Plain', [(-W - .1, y, H), (W + .1, y, H), (0, y, RG + .06)], [(0, o, 0)] * 3, [(0, 1, 2) if o < 0 else (2, 1, 0)], DK)
for sg in (-1, 1): a = math.atan2(RG - H, W); L = math.hypot(RG - H, W) + .5; room.box('Plain', (min(0, sg * L), -.2, .05), (max(0, sg * L), D + .2, .07), DK, 0, Matrix.Translation((0, 0, RG)) @ Matrix.Rotation(sg * a, 4, 'Y'))
for z in np.arange(2.2, H - .01, .165): room.box('Wood', (-.75, -.03, z + .002), (.75, .024, z + .163), paint(CREAM), .003)
for sg in (-1, 1): room.box('Wood', (min(sg * .75, sg * .87), -.05, 0), (max(sg * .75, sg * .87), .06, 2.3), TIMBER, .006)
room.box('Wood', (-.05, -.1, RG - .16), (.05, D + .1, RG - .02), TIMBER, .006)
y0, y1, z0, z1 = WIN                                                            # window on the right
for a, b in (((W - .06, y0 - .07, z0 - .07), (W + .06, y1 + .07, z0)), ((W - .05, y0 - .07, z1), (W + .06, y1 + .07, z1 + .07)), ((W - .05, y0 - .07, z0), (W + .06, y0, z1)), ((W - .05, y1, z0), (W + .06, y1 + .07, z1)), ((W - .02, (y0 + y1) / 2 - .025, z0), (W + .03, (y0 + y1) / 2 + .025, z1)), ((W - .015, y0, (z0 + z1) / 2 - .018), (W + .025, y1, (z0 + z1) / 2 + .018))): room.box('Wood', a, b, (.62, .60, .54), .004)
room.box('Wood', (W - .13, y0 - .1, z0 - .10), (W + .02, y1 + .1, z0 - .068), (.62, .60, .54), .005)
# the boat shed behind: concrete, posts, roof beams, a rail
room.box('Plain', (-4.5, D + .15, -.14), (12, 20, -.02), (.33, .32, .30)); 
for x in (-4.2, 3.6, 11.6):
    for y in (D + .5, 13.4, 19.6):
        if not (x == 3.6 and y < 14): room.box('Wood', (x - .11, y - .11, -.02), (x + .11, y + .11, 4.6), TIMBER, .01)
for y in (D + .5, 10.5, 13.4, 16.5, 19.6): room.box('Wood', (-4.5, y - .08, 4.6), (12, y + .08, 4.86), TIMBER, .008)
for i in range(60): x = -4.6 + i * .28; room.box('Brushed', (x, D + .16, 4.88 + (.018 if i % 2 else 0)), (x + .28, 20.2, 4.89 + (.018 if i % 2 else 0)), (.42, .43, .43))
room.box('Wood', (-4.5, D + .15, 0), (-4.4, 20, 2.4), (.35, .30, .24)); 
# ------------------------------------------------------------ furniture
def shelf(x0, x1, y0, y1, z, t=.035): room.box('Wood', (x0, y0, z - t), (x1, y1, z), mix((.40, .265, .15), (.31, .20, .115), R.random()), .005)
# rod rack on the back wall
for z, d in ((.16, .30), (1.62, .10)): room.box('Wood', (-4.55, D - .02 - d, z - .05), (-2.05, D - .02, z + .02), (.27, .165, .09), .006)
for i in range(8): x = -4.35 + i * .30; room.lathe('Rubber', [(0, .030), (.012, .034), (.024, .030), (.024, .018), (0, .018)], (.03, .03, .03), (x, D - .235, .18), seg=18)
room.box('Wood', (-4.1, D - .06, 2.32), (-2.5, D - .025, 2.62), (.055, .19, .24), .006); room.text('Plain', 'RODS', (-3.3, D - .061, 2.465), .22, (.85, .80, .66), font='engraved')
# glass case with the reels
cx0, cx1, cy0, cy1 = -1.95, .15, 4.25, 4.95
room.box('Wood', (cx0, cy0, 0), (cx1, cy1, .10), (.06, .045, .035), .004); 
for i in range(14): w = (cx1 - cx0) / 14; room.box('Wood', (cx0 + i * w + .001, cy0 + .01, .10), (cx0 + (i + 1) * w - .001, cy1 - .01, .78), paint(TEAL), .004)
room.box('Wood', (cx0 - .02, cy0 - .02, .78), (cx1 + .02, cy1 + .02, .83), (.33, .21, .12), .006); room.box('Plain', (cx0 + .03, cy0 + .03, .83), (cx1 - .03, cy1 - .03, .838), (.10, .13, .14))
for x in (cx0 + .008, cx1 - .008):
    for y in (cy0 + .008, cy1 - .008): room.box('Brushed', (x - .008, y - .008, .83), (x + .008, y + .008, 1.20), (.70, .66, .55))
for a, b in (((cx0, cy0, 1.20), (cx1, cy0 + .016, 1.216)), ((cx0, cy1 - .016, 1.20), (cx1, cy1, 1.216)), ((cx0, cy0, 1.20), (cx0 + .016, cy1, 1.216)), ((cx1 - .016, cy0, 1.20), (cx1, cy1, 1.216))): room.box('Brushed', a, b, (.70, .66, .55))
case = Part('CaseGlass'); case.box('Glass', (cx0 + .004, cy0 + .004, 1.205), (cx1 - .004, cy1 - .004, 1.212), (.8, .95, .92)); case.box('Glass', (cx0 + .016, cy0 + .004, .84), (cx1 - .016, cy0 + .009, 1.2), (.8, .95, .92)); [case.box('Glass', (x, cy0 + .016, .84), (x + .005, cy1 - .016, 1.2), (.8, .95, .92)) for x in (cx0 + .004, cx1 - .009)]; case.done()
for i in range(4): x = -1.68 + i * .52; room.box('Wood', (x - .10, 4.50, .838), (x + .10, 4.70, .88), (.045, .035, .03), .006)
# shelves with the line, left wall towards the back
for z in (1.16, 1.60, 2.04): shelf(-W + .02, -W + .34, 4.55, 6.55, z)
for y in (4.57, 5.55, 6.53): room.box('Wood', (-W + .02, y - .018, 1.06), (-W + .30, y + .018, 2.42), TIMBER, .003)
def clutter(x0, x1, y0, y1, z):                                                # packed small goods: tackle trays, boxes, jars
    y = y0
    while y < y1 - .08:
        w = R.uniform(.07, .19); h = R.uniform(.08, .27); c = R.choice(((.42, .05, .035), (.045, .14, .30), (.55, .36, .05), (.58, .56, .50), (.06, .20, .11), (.50, .17, .04), (.07, .07, .08)))
        if y + w > y1: break
        if R.random() < .3: room.cyl('Gloss', ((x0 + x1) / 2, y + w / 2, z), ((x0 + x1) / 2, y + w / 2, z + h * .7), w * .42, c, 18, b=.006); room.cyl('Plain', ((x0 + x1) / 2, y + w / 2, z + h * .7), ((x0 + x1) / 2, y + w / 2, z + h * .7 + .02), w * .44, (.75, .73, .68), 18, b=.004)
        else: room.box('Gloss', (x0 + .02, y, z), (x1 - R.uniform(.02, .06), y + w, z + h), c, .005); room.box('Plain', (x1 - .062, y + w * .15, z + h * .35), (x1 - .018, y + w * .85, z + h * .75), (.75, .72, .62), .001)
        y += w + R.uniform(.008, .03)
clutter(-W + .03, -W + .27, 4.62, 5.50, 1.60); clutter(-W + .03, -W + .27, 5.60, 6.48, 1.60); clutter(-W + .03, -W + .27, 4.62, 5.50, 2.04); clutter(-W + .03, -W + .27, 5.60, 6.48, 2.04)
room.box('Wood', (-W + .02, 4.5, 0), (-W + .52, 6.6, .10), TIMBER, .004)
for i in range(3): y = 4.55 + i * .68; room.box('Wood', (-W + .03, y, .11), (-W + .50, y + .64, .88), mix((.33, .21, .12), (.27, .17, .095), R.random()), .008); room.box('Wood', (-W + .50, y + .03, .15), (-W + .515, y + .61, .84), (.36, .235, .135), .004); room.box('Brushed', (-W + .515, y + .26, .70), (-W + .535, y + .38, .715), (.6, .56, .45), .003)
room.box('Wood', (-W + .02, 4.48, .88), (-W + .56, 6.62, .92), (.36, .235, .135), .006)
# low stage for the coolers, left wall in front; the map of the Keys hangs above it
room.box('Wood', (-W + .02, 1.05, .0), (-W + 1.02, 4.25, .20), (.20, .125, .07), .01)
for i in range(7): room.box('Wood', (-W + .02 + i * .144, 1.03, .20), (-W + .16 + i * .144, 4.27, .225), mix((.38, .25, .14), (.30, .195, .11), R.random()), .004)
m0, m1, mz0, mz1 = 1.45, 3.65, 1.30, 2.62; view = Part('MapBoard'); view.quad('Map', (-W + .055, m0, mz0), (-W + .055, m1, mz0), (-W + .055, m1, mz1), (-W + .055, m0, mz1), (.8, .8, .8)); view.done()
for a, b in (((-W + .02, m0 - .06, mz0 - .06), (-W + .08, m1 + .06, mz0)), ((-W + .02, m0 - .06, mz1), (-W + .08, m1 + .06, mz1 + .06)), ((-W + .02, m0 - .06, mz0), (-W + .08, m0, mz1)), ((-W + .02, m1, mz0), (-W + .08, m1 + .06, mz1))): room.box('Wood', a, b, (.16, .095, .05), .008)
# counter with ice for the fish you bring in, right wall in front
fx0, fx1, fy0, fy1 = W - 1.25, W - .16, 1.25, 3.95
for i in range(18): w = (fy1 - fy0) / 18; room.box('Wood', (fx0 + .03, fy0 + i * w + .001, .06), (fx0 + .06, fy0 + (i + 1) * w - .001, .80), paint(TEAL), .004)
for y in (fy0, fy1 - .03): room.box('Wood', (fx0 + .03, y, .0), (fx1, y + .03, .80), paint(TEAL), .004)
room.box('Plain', (fx0 + .08, fy0 + .05, 0), (fx0 + .10, fy1 - .05, .06), (.03, .03, .03))
Z0, Z1 = .86, 1.10                                                             # the tray leans towards you
tray = lambda x: Z0 + (Z1 - Z0) * (x - fx0) / (fx1 - fx0)
for a, b in (((fx0, fy0, .78), (fx0 + .03, fy1, Z0 + .035)), ((fx1 - .03, fy0, .78), (fx1, fy1, Z1 + .05)), ((fx0, fy0, .78), (fx1, fy0 + .03, Z1 + .03)), ((fx0, fy1 - .03, .78), (fx1, fy1, Z1 + .03))): room.box('Brushed', a, b, (.62, .63, .63), .004)
ice = Part('IceBed'); N, Q = 60, 130; vs = []; ns = []
hh = lambda x, y: tray(x) + .020 * noise.noise(V((x * 5, y * 5, 3))) + .012 * noise.noise(V((x * 17, y * 17, 1))) + .006 * noise.noise(V((x * 45, y * 45, 2)))
for j in range(Q + 1):
    for i in range(N + 1): x = fx0 + .03 + (fx1 - fx0 - .06) * i / N; y = fy0 + .03 + (fy1 - fy0 - .06) * j / Q; vs.append((x, y, hh(x, y))); e = .006; ns.append((hh(x - e, y) - hh(x + e, y), hh(x, y - e) - hh(x, y + e), 2 * e))
ice.add('Ice', vs, ns, [(j * (N + 1) + i, j * (N + 1) + i + 1, (j + 1) * (N + 1) + i + 1, (j + 1) * (N + 1) + i) for j in range(Q) for i in range(N)], (.74, .83, .88))
for i in range(1500): x = R.uniform(fx0 + .05, fx1 - .05); y = R.uniform(fy0 + .05, fy1 - .05); s = R.uniform(.005, .013); ice.box('Ice', (-s, -s * .8, -s * .6), (s, s * .8, s * .6), mix((.70, .80, .86), (.92, .95, .97), R.random()), 0, S((x, y, hh(x, y) + s * .2)) @ Matrix.Rotation(R.random() * 6, 4, 'X') @ Matrix.Rotation(R.random() * 6, 4, 'Z'))
ice.done(); room.box('Wood', (W - .06, 1.75, 2.50), (W - .025, 3.45, 2.80), (.055, .19, .24), .006); room.text('Plain', 'We Buy Fish', (W - .061, 2.6, 2.645), .26, (.85, .80, .66), (0, -1, 0), font='script')
# a hanging scale over the fish
room.cyl('Steel', (4.0, 1.55, 2.95), (4.0, 1.55, 2.2), .004, (.6, .6, .6), 6); room.cyl('Gloss', (4.0, 1.50, 2.02), (4.0, 1.60, 2.02), .15, (.60, .06, .04), 40, b=.012); room.cyl('Plain', (4.0, 1.494, 2.02), (4.0, 1.50, 2.02), .125, (.82, .80, .72), 40)
for i in range(24): a = math.pi * 2 * i / 24; room.box('Plain', (-.002, -.001, .098 if i % 3 else .085), (.002, .001, .118), (.05, .05, .05), 0, S((4.0, 1.4935, 2.02)) @ Matrix.Rotation(a, 4, 'Y'))
room.box('Plain', (-.003, -.002, -.02), (.003, .001, .10), (.55, .05, .03), 0, S((4.0, 1.4915, 2.02)) @ Matrix.Rotation(.5, 4, 'Y')); room.tube('Steel', [(4.0, 1.55, 1.87), (4.0, 1.55, 1.76), (4.015, 1.55, 1.73), (4.04, 1.55, 1.735), (4.05, 1.55, 1.76)], .005, (.7, .7, .7))
# bait corner: a steel bench on the right wall towards the back
bx0, by0, by1 = W - .78, 4.35, 6.70
room.box('Brushed', (bx0, by0, .86), (W - .03, by1, .90), (.60, .61, .61), .005); room.box('Brushed', (W - .05, by0, .90), (W - .035, by1, 1.10), (.60, .61, .61), .003)
for x in (bx0 + .04, W - .10):
    for y in (by0 + .05, (by0 + by1) / 2, by1 - .05): room.cyl('Brushed', (x, y, 0), (x, y, .86), .02, (.60, .61, .61), 14)
room.box('Brushed', (bx0 + .03, by0 + .04, .26), (W - .06, by1 - .04, .28), (.55, .56, .56), .003)
for i, c in enumerate(((.70, .69, .65), (.10, .22, .34), (.70, .69, .65))): room.cyl('Plain', (W - .40, 4.75 + i * .75, .28), (W - .40, 4.75 + i * .75, .62), .14, c, 28, .165, .008)
room.box('Wood', (W - .06, 4.95, 1.98), (W - .025, 6.15, 2.28), (.055, .19, .24), .006); room.text('Plain', 'BAIT', (W - .061, 5.55, 2.125), .21, (.85, .80, .66), (0, -1, 0), font='marker')
# fish finder stand, between the case and the opening
room.box('Wood', (.02, D - .50, 0), (.60, D - .03, .96), (.30, .19, .105), .012); room.box('Wood', (-.01, D - .53, .96), (.63, D - .02, 1.0), (.38, .25, .14), .006); room.box('Wood', (.05, D - .515, .06), (.57, D - .50, .92), (.055, .19, .24), .006)
# things on the walls and the beams: buoys, a net, a life ring, an oar pair, lobster traps, coils of rope
def buoy(p, c, r=.085): room.tube('Plain', [V(p) + V((0, 0, .5)), V(p) + V((0, 0, .1))], .006, (.42, .36, .25), 6); room.lathe('Plain', [(-.17, 0), (-.165, .03), (-.12, r * .85), (-.04, r), (.04, r), (.12, r * .85), (.165, .03), (.17, 0)], lambda q, c=c, z=p[2]: (.72, .70, .64) if abs(q[2] - z) < .045 else c, p, seg=22)
for i in (0, 3, 4, 5, 6, 7, 8): buoy((-4.3 + i * 1.07 + R.uniform(-.15, .15), 4.65 + R.uniform(-.02, .02), H - .52 - R.uniform(0, .16)), R.choice(((.55, .055, .035), (.62, .27, .03), (.58, .47, .05), (.045, .19, .36), (.06, .30, .20)))) if abs(-4.3 + i * 1.07) > 1.2 else None
ring = [V((-1.35 + math.cos(a) * .30, D - .085, 2.02 + math.sin(a) * .30)) for a in np.linspace(0, 2 * math.pi, 49)]; [room.tube('Plain', ring[i:i + 7], .062, (.66, .085, .04) if (i // 6) % 2 else (.76, .74, .68), 14) for i in range(0, 48, 6)]
for sg in (-1, 1): a = sg * .16; M = S((-.62, D - .05, 2.0)) @ Matrix.Rotation(a, 4, 'Y'); room.box('Wood', (-.016, -.016, -.9), (.016, .016, .45), (.42, .28, .15), .008, M); room.box('Wood', (-.065, -.008, .45), (.065, .008, .92), (.50, .10, .05), .006, M)
def trap(x, y, z, a):
    M = S((x, y, z)) @ Matrix.Rotation(a, 4, 'Z'); c = lambda: mix((.30, .25, .19), (.20, .16, .115), R.random())
    for i in range(6): h = i * .068; [room.box('Wood', (-.40, q, h), (.40, q + .018, h + .045), c(), .002, M) for q in (-.30, .282)]; [room.box('Wood', (q, -.30, h), (q + .018, .30, h + .045), c(), .002, M) for q in (-.40, .382)]
    for i in range(7): room.box('Wood', (-.40, -.29 + i * .083, .40), (.40, -.235 + i * .083, .418), c(), .002, M)
trap(-4.25, .55, .0, .06); trap(-4.27, .56, .42, -.08); trap(1.25, 6.45, 0, 1.45)
def coil(x, y, z, r, turns, c): room.tube('Rubber', [(x + math.cos(t) * (r + R.uniform(-.006, .006)), y + math.sin(t) * r, z + .016 + .028 * (t // 6.283 % 3) + .003 * math.sin(t * 5)) for t in np.arange(0, turns * 6.283, .25)], .014, c, 6)
coil(1.25, 6.42, .42, .20, 5, (.45, .37, .22)); coil(-.55, 6.45, 0, .24, 6, (.10, .18, .26))
# lamps
LAMPS = [(-2.9, 2.35, 2.42), (2.3, 2.35, 2.42), (-.9, 4.65, 2.30), (-3.4, 4.65, 2.42), (3.6, 4.65, 2.42)]; lamp = Part('Lamps')
for x, y, z in LAMPS:
    room.cyl('Rubber', (x, y, z + .20), (x, y, H), .006, (.03, .03, .03), 8); lamp.lathe('Gloss', [(.20, .02), (.17, .045), (.13, .06), (.09, .13), (.03, .19), (.0, .20), (.002, .193), (.03, .183), (.09, .12), (.13, .05)], (.05, .16, .17), (x, y, z), seg=36); lamp.ball('Glow', (x, y, z + .06), .042, (1., .72, .42), 18)
lamp.done()
# ------------------------------------------------------------ what is for sale
class Reel(Part):                                                              # round parts grow with the size of the reel
    k = 1.
    def lathe(s, m, prof, col, at=(0, 0, 0), axis=(0, 0, 1), seg=32, sharp=.6, own=True): return super().lathe(m, [(a * s.k, b * s.k) for a, b in prof] if own else prof, col, V(at) * s.k if own else at, axis, seg, sharp)
    def cyl(s, m, p, q, r, col, seg=20, r2=None, b=0.): keep, s.k = s.k, 1.; Part.cyl(s, m, p, q, r, col, seg, r2, b); s.k = keep; return s
def reel(i, x, y, z):
    """a spinning reel, foot up. Four of them, from rusty to tournament"""
    body, trim, spool, line, knob = [((.10, .085, .07), (.30, .155, .075), (.27, .20, .145), (.50, .50, .44), (.05, .04, .035)), ((.045, .05, .055), (.42, .43, .44), (.46, .47, .48), (.30, .46, .30), (.03, .03, .03)), ((.055, .10, .16), (.66, .67, .68), (.62, .63, .65), (.68, .58, .06), (.02, .02, .025)), ((.018, .018, .02), (.80, .50, .12), (.80, .52, .14), (.06, .28, .62), (.55, .06, .03))][i]
    k = [.92, .95, 1.05, 1.18][i]; mm, mt = ('Brushed', 'Plain') if i == 0 else ('Steel', 'Gloss'); P = Reel(f'Reel_{i}', (x, y, z)); P.k = k; s = lambda *p: V(p) * k
    # spool axis along -Y (towards you), foot above the body
    P.tube(mt, [s(0, .010, .062), s(0, .012, .10), s(0, .008, .128)], lambda t: .0085 * k * (1 + .3 * (2 * t - 1) ** 2), body, 14); P.box(mt, s(-.0085, -.030, .128), s(.0085, .042, .134), body, .003)
    P.ball(mt, s(0, .014, .036), s(.021, .032, .034), body, 28); P.lathe(mt, [(0, .0), (.002, .017), (.012, .021), (.03, .024), (.036, .0245)], body, s(0, .030, .034), (0, -1, 0), 32)
    P.cyl(mm, s(-.024, .016, .036), s(.026, .016, .036), .011 * k, trim, 24, b=.002)
    for a in range(3): P.cyl(mm, s(.0205 + (.0), .030 * math.cos(a * 2.1) * .55 + .014, .036 + .030 * math.sin(a * 2.1) * .6), s(.0225, .030 * math.cos(a * 2.1) * .55 + .014, .036 + .030 * math.sin(a * 2.1) * .6), .0022 * k, trim, 10)
    ro = Reel(f'Reel_{i}_Rotor', s(0, 0, .034)); ro.k = k
    ro.lathe(mt, [(-.004, .0), (-.004, .0255), (.004, .0285), (.020, .0275), (.024, .0250), (.024, 0)], body, (0, 0, 0), (0, -1, 0), 40)
    for sg in (-1, 1): ro.tube(mt, [s(sg * .027, -.010, 0), s(sg * .036, -.022, 0), s(sg * .038, -.042, 0), s(sg * .036, -.058, 0)], lambda t: (.0062 - .0014 * t) * k, body, 12); ro.ball(mm, s(sg * .0365, -.058, 0), .0062 * k, trim, 16)
    ro.tube(mm, [s(math.cos(a) * .0385, -.060 - .012 * math.sin(a), math.sin(a) * .036) for a in np.linspace(0, math.pi, 22)], .0013 * k, (.75, .75, .74), 8); ro.cyl(mm, s(.0365, -.058, .0), s(.0365, -.058, .011), .0042 * k, trim, 16, b=.001)
    ro.lathe(mm, [(.026, 0), (.026, .0275), (.028, .0285), (.031, .0275), (.032, .0215), (.033, .0215)], spool, (0, 0, 0), (0, -1, 0), 48)
    n = 13; prof = [(.033, .0200)] + [(.033 + .019 * (j + q) / n, .0232 + (.0006 if q == .5 else 0) + .0008 * math.sin(j * .5)) for j in range(n) for q in (0, .5)] + [(.052, .0225)]; ro.lathe('Plain', prof, line, (0, 0, 0), (0, -1, 0), 48)
    ro.lathe(mm, [(.052, .0205), (.053, .0275), (.0555, .0285), (.058, .0272), (.0595, .021), (.0595, .013), (.0615, .0125)], spool, (0, 0, 0), (0, -1, 0), 48)
    ro.lathe(mt, [(.0605, .0135), (.067, .0130), (.0685, .0115), (.0685, 0)], trim if i > 1 else body, (0, 0, 0), (0, -1, 0), 24); ro.box(mt, s(-.012, -.0725, -.0022), s(.012, -.067, .0022), trim, .001)
    if i > 1: [ro.cyl(mt, s(.0245 * math.cos(a), -.0598, .0245 * math.sin(a)), s(.0245 * math.cos(a), -.0592, .0245 * math.sin(a)), .0021 * k, (.01, .01, .01), 10) for a in np.linspace(0, 6.283, 13)[:-1]]
    for g in ro.g.values(): pass
    h = Part(f'Reel_{i}_Handle', s(-.024, .016, .036)); h.cyl(mm, (0, 0, 0), s(-.012, 0, 0), .0055 * k, trim, 16, b=.001); h.tube(mm, [s(-.013, 0, 0), s(-.015, 0, -.02), s(-.022, 0, -.045), s(-.026, 0, -.056)], lambda t: (.0045 - .001 * t) * k, trim, 12); h.cyl(mm, s(-.025, 0, -.056), s(-.032, 0, -.056), .003 * k, (.7, .7, .7), 12)
    if i < 2: h.box('Rubber', s(-.052, -.006, -.066), s(-.031, .006, -.046), knob, .004)
    else: h.ball('Rubber', s(-.043, 0, -.056), s(.0125, .0145, .0145), knob, 24); h.cyl(mm, s(-.0555, 0, -.056), s(-.0545, 0, -.056), .006 * k, trim, 16)
    t = P.done(); ro.parent = t; ro.done(); h.parent = t; h.done()
    if i == 0:                                                                 # rust spots
        for o in P.obs + ro.obs + h.obs:
            c = o.data.color_attributes['Col']
            for v in o.data.vertices: q = noise.noise(v.co * 90) * .6 + noise.noise(v.co * 240) * .4; f = max(0, min(1, (q - .02) * 5)); c.data[v.index].color = (*mix(c.data[v.index].color[:3], (.17, .055, .018), f * .8), 1)
for i in range(4): reel(i, -1.68 + i * .52, 4.60, .882)
def spool(i, x, y, z):
    lc, bc, lb, nm = [((.62, .66, .64), (.70, .69, .64), '6', 'MONO'), ((.18, .42, .24), (.045, .10, .16), '12', 'MONO'), ((.72, .62, .05), (.03, .03, .035), '20', 'BRAID'), ((.05, .24, .55), (.62, .10, .035), '40', 'BRAID')][i]; r = [.050, .056, .060, .072][i]; h = [.050, .055, .060, .075][i]
    P = Part(f'Line_{i}', (x, y, z)); ax = (1, 0, 0); fl = lambda s0: [(s0, .012), (s0, r), (s0 + .0015, r + .0015), (s0 + .0045, r + .0015), (s0 + .006, r), (s0 + .006, .012)]; c0 = (-h / 2, 0, r + .0015)
    P.lathe('Gloss', fl(0), bc, c0, ax, 56); P.lathe('Gloss', fl(h - .006), bc, c0, ax, 56); P.lathe('Plain', [(0, .012), (h, .012)][::-1], (.02, .02, .02), c0, ax, 24)
    n = int((h - .014) / .0016); P.lathe('Gloss' if i < 2 else 'Plain', [(.006, r * .86)] + [(.007 + (h - .014) * (j + q) / n, r * .88 + (.0007 if q else 0) + .0010 * math.sin(j * .9 + i)) for j in range(n) for q in (0, .5)] + [(h - .006, r * .86)], lc, c0, ax, 56, sharp=-2)
    P.lathe('Plain', [(h + .0002, r * .34), (h + .0008, r * .34), (h + .0008, r * .93), (h + .0002, r * .93)][::-1], (.82, .80, .72) if i != 2 else (.72, .62, .05), c0, ax, 56); P.text('Plain', lb, (h / 2 + .0010, 0, r + .0015 + r * .60), r * .44, (.03, .04, .05), (0, 1, 0), (0, 0, 1), .0003); P.text('Plain', nm, (h / 2 + .0010, 0, r + .0015 - r * .62), r * .24, (.03, .04, .05), (0, 1, 0), (0, 0, 1), .0003); P.done()
for i in range(4): spool(i, -W + .20, 4.90 + i * .44, 1.16 if False else .922 + .0) if False else spool(i, -W + .36, 4.86 + i * .47, .92)
def shrimp(P, M, k=1., c=(.62, .36, .26)):
    pts = [V((math.sin(t * 2.1) * .030 - .0, 0, math.cos(t * 2.1) * .030)) for t in np.linspace(-.75, .95, 26)]; q = M.to_3x3()
    P.tube('Gloss', [M @ (p * k) for p in pts], lambda t: k * (.0078 * math.sin(min(1, t * 1.25 + .12) * 1.75) * (1 - .72 * max(0, t - .3) / .7) * (1 + .06 * math.sin(t * 44))) + .0004, c, 10)
    for i in range(5): p = pts[8 + i * 3]; d = -p.normalized(); [P.tube('Gloss', [M @ (p * k), M @ ((p + d * .012 + V((0, sg * .004, 0))) * k)], .0006 * k, c, 4, False) for sg in (-1, 1)]
    for sg in (-1, 1): P.tube('Gloss', [M @ (pts[0] * k), M @ ((pts[0] + V((-.02, sg * .006, .004))) * k), M @ ((pts[0] + V((-.055, sg * .018, -.006))) * k)], .0005 * k, c, 4, False); P.ball('Gloss', M @ ((pts[1] + V((-.001, sg * .0045, .005))) * k), .0014 * k, (.01, .01, .01), 8)
    e = pts[-1]; d = (pts[-1] - pts[-3]).normalized()
    for a in (-.6, -.2, .2, .6): P.tube('Gloss', [M @ (e * k), M @ ((e + d * .014 + V((0, a * .014, 0))) * k)], lambda t: .0022 * k * (1 - .4 * t), c, 6)
def fry(P, M, L):                                                              # pilchard: deep silver body, dark back, forked tail
    n, s = 18, 12; vs, ns, fs = [], [], []; hgt = lambda t: .135 * math.sin(math.pi * min(1, t ** .62)) ** .8 * (1 - .15 * t) + .010; q = M.to_3x3()
    for i in range(n + 1):
        t = i / n
        for j in range(s): a = 2 * math.pi * j / s; vs.append(V((L * (t - .5), L * hgt(t) * .42 * math.cos(a), L * hgt(t) * math.sin(a)))); ns.append(V((0, math.cos(a) / .42, math.sin(a))))
    for i in range(n):
        for j in range(s): a, b = i * s + j, i * s + (j + 1) % s; fs.append((a, a + s, b + s, b))
    cl = lambda z: mix((.70, .73, .74), (.06, .13, .15), max(0, min(1, z / (L * .11) * 1.4 - .2))); g = [cl(v.z) for v in vs]; k = iter(g); P.add('Steel', [M @ v for v in vs], [q @ x for x in ns], fs, lambda p: next(k))
    for sg in (-1, 1): e = V((L * .47, 0, 0)); P.add('Gloss', [M @ v for v in (e, e + V((L * .17, .0006, sg * L * .13)), e + V((L * .07, 0, 0)))] * 2, [q @ V((0, 1, 0))] * 3 + [q @ V((0, -1, 0))] * 3, [(0, 1, 2), (5, 4, 3)], (.34, .38, .36)); P.ball('Gloss', M @ V((-L * .41, sg * L * .030, L * .02)), L * .017, (.01, .01, .01), 8)
RX = Matrix.Rotation
B0 = Part('Bait_0', (4.62, 4.62, .90)); B0.box('Plain', (-.11, -.085, 0), (.11, .085, .012), (.80, .82, .84), .005); [B0.box('Plain', a, b, (.80, .82, .84), .003) for a, b in (((-.11, -.085, 0), (-.103, .085, .045)), ((.103, -.085, 0), (.11, .085, .045)), ((-.11, -.085, 0), (.11, -.078, .045)), ((-.11, .078, 0), (.11, .085, .045)))]
for i in range(34): shrimp(B0, S((R.uniform(-.075, .075), R.uniform(-.055, .055), .022 + .022 * i / 34)) @ RX(R.random() * 6.28, 4, 'Z') @ RX(1.4 + R.uniform(-.3, .3), 4, 'X'), R.uniform(.70, .85), mix((.60, .47, .42), (.66, .56, .52), R.random()))
for i in range(60): s = R.uniform(.004, .009); B0.box('Ice', (-s, -s, -s * .6), (s, s, s * .6), (.85, .92, .95), 0, S((R.uniform(-.09, .09), R.uniform(-.065, .065), .040)) @ RX(R.random() * 6, 4, 'Z') @ RX(R.random() * 6, 4, 'X'))
B0.done()
def tank(name, y, w, d, h):
    P = Part(name, (4.56, y, .90)); g = (.8, .95, .92); w2, d2 = w / 2, d / 2
    for z0, z1 in ((0, .022), (h, h + .018)): [P.box('Rubber', a, b, (.018, .02, .022), .002) for a, b in (((-d2, -w2, z0), (-d2 + .012, w2, z1)), ((d2 - .012, -w2, z0), (d2, w2, z1)), ((-d2, -w2, z0), (d2, -w2 + .012, z1)), ((-d2, w2 - .012, z0), (d2, w2, z1)))]
    P.box('Plain', (-d2 + .004, -w2 + .004, .004), (d2 - .004, w2 - .004, .012), (.30, .27, .20)); [P.ball('Plain', (R.uniform(-d2 + .02, d2 - .02), R.uniform(-w2 + .02, w2 - .02), .013), R.uniform(.004, .009), mix((.45, .40, .31), (.22, .19, .15), R.random()), 6) for _ in range(150)]
    P.box('Glass', (-d2 + .002, -w2 + .002, .01), (-d2 + .006, w2 - .002, h), g); P.box('Glass', (d2 - .006, -w2 + .002, .01), (d2 - .002, w2 - .002, h), g); [P.box('Glass', (-d2 + .006, a, .01), (d2 - .006, a + .004, h), g) for a in (-w2 + .002, w2 - .006)]; P.box('Water', (-d2 + .008, -w2 + .008, h * .86 - .001), (d2 - .008, w2 - .008, h * .86), (.35, .72, .70)); P.tube('Rubber', [(d2 + .012, w2 * .6, h + .05), (d2 - .02, w2 * .6, h + .05), (d2 - .035, w2 * .6, h), (d2 - .035, w2 * .6, .03)], .004, (.6, .7, .7), 8); return P
T1 = tank('Bait_1', 5.08, .40, .28, .25)
T1.done()
for i in range(9): s = Part(f'Bait_1_Swim{i}', (R.uniform(-.09, .09), R.uniform(-.15, .15), R.uniform(.035, .17)), bpy.data.objects['Bait_1']); shrimp(s, RX(R.uniform(-.2, .2), 4, 'X'), R.uniform(.75, .95), mix((.42, .33, .20), (.55, .44, .28), R.random())); s.done()
T2 = tank('Bait_2', 5.68, .56, .34, .32); T2.done()
for i in range(12): s = Part(f'Bait_2_Swim{i}', (R.uniform(-.10, .10), R.uniform(-.2, .2), R.uniform(.06, .24)), bpy.data.objects['Bait_2']); fry(s, Matrix.Identity(4), R.uniform(.085, .115)); s.done()
B3 = Part('Bait_3', (4.55, 6.32, .90)); B3.lathe('Plain', [(0, 0), (0, .118), (.004, .122), (.25, .140), (.255, .147), (.268, .147), (.268, .136), (.03, .113), (.03, 0)], (.76, .75, .70), seg=48); B3.lathe('Plain', [(.075, .1282), (.076, .1290), (.200, .1375), (.201, .1368)], (.045, .16, .30), seg=48)
B3.text('Plain', 'CHUM', (-.1395, 0, .14), .062, (.85, .82, .70), (0, -1, 0), (.062, 0, .998), .002, font='marker'); B3.lathe('Gloss', [(.215, .134), (.222, .10), (.226, 0)], (.20, .06, .045), seg=32)
for i in range(16): a = R.random() * 6.28; r = R.uniform(0, .07); fry(B3, S((math.cos(a) * r, math.sin(a) * r, .235 + i * .003)) @ RX(R.random() * 6.28, 4, 'Z') @ RX(R.uniform(-.35, .35), 4, 'Y') @ RX(1.2, 4, 'X'), R.uniform(.08, .11))
B3.tube('Steel', [(0, math.cos(a) * .147, .245 - math.sin(a) * .13) for a in np.linspace(0, math.pi, 24)], .0025, (.7, .7, .7), 8); B3.done()
def cooler(i, x, y, z, w, d, h, body, lid):
    P = Part(f'Cooler_{i}', (x, y, z)); t = .035 if i else .02; m = 'Plain' if i == 0 else 'Gloss'; b = .018; hb = h * .80                      # lid hinges at the wall (-X); you look from +X
    P.box(m, (-d / 2, -w / 2, .02), (d / 2, w / 2, .02 + t), body, .006); [P.box(m, lo, hi, body, b if min(hi[k] - lo[k] for k in range(3)) > .03 else .008) for lo, hi in (((d / 2 - t, -w / 2, .02), (d / 2, w / 2, hb)), ((-d / 2, -w / 2, .02), (-d / 2 + t, w / 2, hb)), ((-d / 2, -w / 2, .02), (d / 2, -w / 2 + t, hb)), ((-d / 2, w / 2 - t, .02), (d / 2, w / 2, hb)))]
    [P.box('Rubber', (a - .025, c - .03, 0), (a + .025, c + .03, .022), (.02, .02, .02), .004) for a in (-d / 2 + .06, d / 2 - .06) for c in (-w / 2 + .07, w / 2 - .07)]
    P.box('Rubber', (-d / 2 + t * .4, -w / 2 + t * .4, hb - .002), (d / 2 - t * .4, w / 2 - t * .4, hb - .0015), (.03, .03, .03)) if False else None
    if i: P.cyl('Rubber', (d / 2 - .004, w * .36, .07), (d / 2 + .014, w * .36, .07), .018, (.03, .03, .03), 18, b=.003)
    for sg in (-1, 1): yy = sg * w / 2; P.tube('Rubber' if i else 'Plain', [(-d * .16, yy, hb * .80), (-d * .16, yy + sg * .035, hb * .80), (d * .16, yy + sg * .035, hb * .80), (d * .16, yy, hb * .80)], .010 + .003 * (i > 1), (.03, .03, .03) if i else (.70, .69, .66), 10)
    n = 26; vv, nn = [], []; zz = lambda a, c: hb - .055 + .014 * noise.noise(V((a * 14, c * 14, i))) + .008 * noise.noise(V((a * 40, c * 40, i)))
    for a in range(n + 1):
        for c in range(n + 1): p, q = -d / 2 + t + (d - 2 * t) * a / n, -w / 2 + t + (w - 2 * t) * c / n; vv.append((p, q, zz(p, q))); e = .004; nn.append((zz(p - e, q) - zz(p + e, q), zz(p, q - e) - zz(p, q + e), 2 * e))
    P.add('Ice', vv, nn, [(a * (n + 1) + c, (a + 1) * (n + 1) + c, (a + 1) * (n + 1) + c + 1, a * (n + 1) + c + 1) for a in range(n) for c in range(n)], (.74, .83, .88)); [P.box('Ice', (-s, -s, -s * .7), (s, s, s * .7), mix((.72, .82, .88), (.93, .96, .98), R.random()), 0, S((p, q, zz(p, q))) @ RX(R.random() * 6, 4, 'X') @ RX(R.random() * 6, 4, 'Z')) for p, q, s in ((R.uniform(-d / 2 + t, d / 2 - t), R.uniform(-w / 2 + t, w / 2 - t), R.uniform(.006, .013)) for _ in range(int(420 * d * w / .3)))]
    top = P.done(); L = Part(f'Cooler_{i}_Lid', (-d / 2, 0, hb), top); L.box(m, (-.006, -w / 2 - .006, .003), (d + .008, w / 2 + .006, h * .20), lid, b); L.box(m, (.07, -w / 2 + .07, h * .20 - .002), (d - .07, w / 2 - .07, h * .20 + .008), lid, .006); L.text('Plain', ['BAIT', '14', '30', '80'][i], (d / 2, 0, h * .20 + .0085), min(.12, d * .34), mix(lid, (.03, .03, .03), .75) if sum(lid) > 1 else (.85, .82, .7), (0, 1, 0), (-1, 0, 0), .0012)
    if i: [L.box('Rubber', (d + .004, sg * w * .3 - .022, -.045), (d + .022, sg * w * .3 + .022, h * .14), (.025, .025, .025), .006) for sg in (-1, 1)]
    L.done()
cooler(0, -4.42, 1.36, .225, .36, .26, .26, (.76, .75, .70), (.52, .055, .035)); cooler(1, -4.42, 1.95, .225, .56, .36, .37, (.055, .20, .34), (.78, .77, .73)); cooler(2, -4.42, 2.72, .225, .78, .43, .43, (.70, .66, .56), (.70, .66, .56)); cooler(3, -4.42, 3.66, .225, .98, .56, .54, (.80, .80, .77), (.80, .80, .77))
F1 = Part('Finder_1', (.31, D - .28, 1.0)); F1.box('Rubber', (-.07, -.05, 0), (.07, .05, .012), (.03, .03, .032), .004); F1.tube('Rubber', [(-.165, 0, .13), (-.165, 0, .03), (-.12, 0, .012), (.12, 0, .012), (.165, 0, .03), (.165, 0, .13)], .009, (.03, .03, .032), 10); [F1.cyl('Rubber', (sg * .150, 0, .13), (sg * .185, 0, .13), .021, (.025, .025, .027), 20, b=.004) for sg in (-1, 1)]
M = S((0, 0, .13)) @ RX(math.radians(-12), 4, 'X'); F1.box('Rubber', (-.152, -.026, -.098), (.152, .034, .098), (.028, .030, .033), .010, M); F1.box('Gloss', (-.142, -.0275, -.088), (.142, -.024, .088), (.008, .009, .010), .001, M); [F1.box('Rubber', (.108, -.031, -.066 + k * .031), (.132, -.026, -.047 + k * .031), (.10, .105, .11), .003, M) for k in range(5)]; F1.box('Plain', (-.03, -.0285, .0805), (.03, -.0272, .0835), (.55, .55, .53), 0, M); F1.tube('Rubber', [(.05, .04, .10), (.08, .09, .06), (.10, .14, .01), (.16, .16, .004), (.22, .08, .004)], .005, (.02, .02, .02), 8); F1.done()
sc = Part('FinderScreen', (0, 0, 0), bpy.data.objects['Finder_1']); q = [M @ V(p) for p in ((-.134, -.0282, -.076), (.098, -.0282, -.076), (.098, -.0282, .076), (-.134, -.0282, .076))]; sc.quad('Screen', *q, (.8, .8, .8)); sc.done()
# where the picture of the outside goes
bk = Part('Backdrop'); n = 24; RAD = 17.; vs, ns, uv = [], [], []
for i in range(n + 1): a = math.radians(-62 + 124 * i / n); [(vs.append((3 + math.sin(a) * RAD, 6 + math.cos(a) * RAD, z)), ns.append((-math.sin(a), -math.cos(a), 0)), uv.append((i / n, k))) for k, z in ((0, -3.6), (1, 8.))]
bk.add('View', vs, ns, [(i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1) for i in range(n)], (.55, .75, .85), uv); bk.done()
wv = Part('WindowView'); wv.quad('View', (W + 1.6, 5.6, .2), (W + 1.6, -.4, .2), (W + 1.6, -.4, 3.4), (W + 1.6, 5.6, 3.4), (.55, .75, .85)); wv.done()
room.done()
# ------------------------------------------------------------ wood grain picture, repeats in both directions
def grain(n=1024):
    rng = np.random.default_rng(3); fx = np.fft.fftfreq(n)[None, :] * n; fy = np.fft.fftfreq(n)[:, None] * n
    def nz(ax, ay, p): f = np.fft.fft2(rng.standard_normal((n, n))) / (1 + (fx / ax) ** 2 + (fy / ay) ** 2) ** p; q = np.real(np.fft.ifft2(f)); return (q - q.mean()) / q.std()
    warp = nz(2.2, 3.5, 1.6); y = np.arange(n)[:, None] / n; ring = np.sin(2 * np.pi * (9 * y + .85 * warp)); ring2 = np.sin(2 * np.pi * (31 * y + 2.4 * warp + .3 * nz(5, 20, 1.2)))
    fib = nz(5, 190, 1.0); fine = nz(18, 420, .8); pores = np.clip(nz(16, 260, .8) - 1.5, 0, 2); a = .80 + .055 * ring + .035 * ring2 + .055 * fib + .03 * fine - .13 * pores + .035 * nz(3, 3, 1.4)
    hgt = .30 * ring2 + .8 * fib + .5 * fine - 2.0 * pores; dx = np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1); dy = np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0); nn = np.stack([-dx * .55, dy * .55, np.ones_like(dx)], -1); nn /= np.linalg.norm(nn, axis=-1, keepdims=True); return np.clip(a, 0, 1), nn * .5 + .5
def save(name, arr, q):
    h, w = arr.shape[:2]; im = bpy.data.images.new(name, w, h, alpha=False); im.colorspace_settings.name = 'Non-Color'; px = np.ones((h, w, 4), 'f'); px[..., :3] = arr if arr.ndim == 3 else arr[..., None]; im.pixels.foreach_set(px.ravel()); sc = bpy.context.scene; sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = q; sc.render.image_settings.color_mode = 'RGB'; sc.view_settings.view_transform = 'Raw' if 'Raw' in [i.identifier for i in sc.view_settings.bl_rna.properties['view_transform'].enum_items] else sc.view_settings.view_transform; im.filepath_raw = ROOT + name; im.file_format = 'JPEG'; im.save(filepath=ROOT + name, quality=q) if True else None
a, nn = grain(); save('shop_wood.jpg', a, 88); save('shop_wood_n.jpg', nn, 88)
# ------------------------------------------------------------ light
def light(kind, name, at, energy, col, size=.1, rot=None, sizey=None):
    l = bpy.data.lights.new(name, kind); l.energy = energy; l.color = col; o = bpy.data.objects.new(name, l); bpy.context.collection.objects.link(o); o.location = at
    if kind == 'AREA': l.size = size; l.shape = 'RECTANGLE'; l.size_y = sizey or size
    elif kind == 'SUN': l.angle = size
    else: l.shadow_soft_size = size
    if rot is not None: o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = V(rot).to_track_quat('-Z', 'Y')
    return o
for x, y, z in LAMPS: light('POINT', 'lamp', (x, y, z + .03), 62, (1., .74, .47), .05)
sun = light('SUN', 'sun', (0, 0, 9), 7.5, (1., .90, .74), .012, (-.80, .34, -.62)); w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True; next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (.56, .74, 1., 1); next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND').inputs[1].default_value = 1.5
door = light('AREA', 'door', (0, -.6, 1.4), 90, (.85, .93, 1.), 1.5, (0, 1, 0), 2.4)
for n in ('Backdrop_View', 'WindowView_View'): bpy.data.objects[n].hide_render = True
# the boats and rods throw shade too, but are not part of this file
extra = []
def boat(f, at, yaw):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=ROOT + f); new = [o for o in bpy.data.objects if o not in before]; e = bpy.data.objects.new('e', None); bpy.context.collection.objects.link(e); e.location = at; e.rotation_euler = (0, 0, yaw); extra.extend(new + [e])
    for o in new:
        if o.parent is None: o.parent = e
boat('skiff.glb', (.55, 10.6, .62), math.radians(20)); boat('motorboat.glb', (6.4, 12.4, .85), math.radians(24))
cr = Part('Stands')
for x, y, a, w, z in ((.55, 10.6, 20, 1.0, .40), (6.4, 12.4, 24, 1.7, .42)):
    for d in (-1.3, 1.3): M = S((x, y, 0)) @ RX(math.radians(a), 4, 'Z') @ S((0, d, 0)); [cr.box('Wood', lo, hi, (.33, .22, .13), .008, M) for lo, hi in (((-w / 2, -.07, z - .09), (w / 2, .07, z)), ((-w / 2 + .05, -.06, -.02), (-w / 2 + .17, .06, z - .09)), ((w / 2 - .17, -.06, -.02), (w / 2 - .05, .06, z - .09)))]
cr.done()
rods = Part('RodShade'); [rods.cyl('Plain', (-4.05 + i * .60, D - .235, .18), (-4.05 + i * .60, D - .08, 2.1), .008, (.1, .1, .1), 6) for i in range(4)]; e = rods.done(); extra += [e] + rods.obs
# one mesh for everything that never moves, with a second set of picture coordinates for the light
st = [o for p in ('Room', 'Stands') for o in bpy.data.objects[p].children]; bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in st]; bpy.context.view_layer.objects.active = st[0]; bpy.ops.object.join(); rm = bpy.context.object; rm.name = 'Static'; me = rm.data; ul = me.uv_layers.new(name='Light'); me.uv_layers.active = ul
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-6) if False else None; bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=.0006, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT'); print('STATIC', len(me.polygons), 'faces')
SIZE = 1024 if QUICK else 4096; img = bpy.data.images.new('light', SIZE, SIZE, float_buffer=True, alpha=False); img.colorspace_settings.name = 'Linear Rec.709'
for m in me.materials: n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; m.node_tree.nodes.active = n
s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 64 if QUICK else 900; s.cycles.max_bounces = 10; s.cycles.diffuse_bounces = 8; s.cycles.sample_clamp_indirect = 4; s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
try:
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.get_devices(); [setattr(d, 'use', d.type != 'CPU') for d in p.devices]; s.cycles.device = 'GPU'
except Exception as e: print('no graphics chip for the light:', e)
bpy.ops.object.select_all(action='DESELECT'); rm.select_set(True); bpy.context.view_layer.objects.active = rm; bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=6, use_clear=True); print('BAKED')
px = np.empty(SIZE * SIZE * 4, 'f'); img.pixels.foreach_get(px); px = px.reshape(SIZE, SIZE, 4)[..., :3]; print('LIGHT', np.percentile(px, [5, 50, 90, 99, 99.9]))
save('shop_light.jpg', np.clip(px / 4., 0, 1) ** (1 / 2.2), 90)                 # stored darker and curved, so bright spots and dark corners both survive; src/shop.js undoes it
# the same room after dark: only the lamps, and a little blue from outside
N2 = SIZE // 2; img2 = bpy.data.images.new('night', N2, N2, float_buffer=True, alpha=False); img2.colorspace_settings.name = 'Linear Rec.709'
for m in me.materials: next(n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE').image = img2
sun.data.energy = 0; door.data.energy = .8; next(n for n in bpy.context.scene.world.node_tree.nodes if n.type == 'BACKGROUND').inputs[1].default_value = .025; s.cycles.samples = 64 if QUICK else 500
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=3, use_clear=True); px = np.empty(N2 * N2 * 4, 'f'); img2.pixels.foreach_get(px); save('shop_night.jpg', np.clip(px.reshape(N2, N2, 4)[..., :3] / 4., 0, 1) ** (1 / 2.2), 90)
# ------------------------------------------------------------ save
for o in extra: bpy.data.objects.remove(o)
for m in me.materials: m.node_tree.nodes.remove(next(n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE'))
bpy.data.images.remove(img); bpy.data.images.remove(img2); bpy.data.orphans_purge(do_recursive=True); bpy.ops.wm.save_as_mainfile(filepath=ROOT + 'shop.blend')
for o in list(bpy.data.objects):
    if o.type == 'LIGHT': bpy.data.objects.remove(o)
bpy.ops.export_scene.gltf(filepath=ROOT + 'shop.glb', export_format='GLB', export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_materials='EXPORT', export_normals=True, export_texcoords=True); sys.path.insert(0, os.path.dirname(ROOT[:-1]) + '/tools'); from shrink_glb import shrink; shrink(ROOT + 'shop.glb', ('Wood', 'Screen', 'Map', 'View')); print('DONE', os.path.getsize(ROOT + 'shop.glb') / 1e6, 'MB')
