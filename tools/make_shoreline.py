"""Builds the Florida Keys shoreline models and exports assets/shoreline.glb (+ .blend).
Run:  Blender --background --factory-startup --python tools/make_shoreline.py
Modelled from photos of the Keys (Bahia Honda, mangrove islands). Leaves are pictures from assets/foliage.png, made by tools/make_foliage.py.
UV: 0-1 = a place on the leaf sheet, LEAF = plain coloured leaf, WOOD (10+) = wood grain in metres, RING (30+) = palm trunk rings, ROCK (50+) = pitted stone.
Metres, +Z up, ground/water level at z=0.  Vertex colour = colour (linear); alpha = how much the wind moves that point.
"""
import bpy, math, os, random
from mathutils import Vector, Matrix, Quaternion, noise
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
MAT = bpy.data.materials.new('Shore'); MAT.use_nodes = True
_n = MAT.node_tree; _a = _n.nodes.new('ShaderNodeVertexColor'); _a.layer_name = 'Col'
_b = next(n for n in _n.nodes if n.type == 'BSDF_PRINCIPLED'); _n.links.new(_a.outputs['Color'], _b.inputs['Base Color']); _b.inputs['Roughness'].default_value = .7

LEAF, RAG, WOOD, RING, ROCK = (2016 / 2048, 32 / 2048), (2016 / 2048, 32 / 2048), 10, 30, 50; WOOD0 = (WOOD, 0)
class Build:
    def __init__(s): s.v, s.n, s.c, s.f, s.u = [], [], [], [], []
    def vert(s, p, n, c, w=0., uv=LEAF): s.u.append(uv); s.v.append(Vector(p)); s.n.append(Vector(n).normalized()); s.c.append((*c, w)); return len(s.v) - 1
    def tube(s, pts, rad, col, seg=8, flex=lambda t: 0., cap=False, uv=LEAF):
        rows = []; m = len(pts); run = 0; side = Vector((1, 0, 0))
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, m - 1)] - pts[max(i - 1, 0)]).normalized(); side = (side - d * side.dot(d)); side = side.normalized() if side.length > 1e-4 else d.orthogonal().normalized(); up = d.cross(side); t = i / (m - 1); run += (p - pts[i - 1]).length if i else 0; tuv = (lambda k: uv) if isinstance(uv, tuple) else (lambda k: (uv + 2 * abs(k / seg - .5) * 3.14 * (rad(0.3) if callable(rad) else rad), run + pts[0].x * .37))
            r = rad(t) if callable(rad) else rad; c = col(t, i) if callable(col) else col
            rows.append([s.vert(p + (side * math.cos(a) + up * math.sin(a)) * r, side * math.cos(a) + up * math.sin(a), c, flex(t), tuv(k)) for k, a in ((k, 2 * math.pi * k / seg) for k in range(seg))])
        for a, b in zip(rows, rows[1:]):
            for k in range(seg): s.f.append((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
        if cap:
            d = (pts[-1] - pts[-2]).normalized(); c = col(1, m - 1) if callable(col) else col; s.f.append(tuple(s.vert(s.v[i], d, c, 0, s.u[i]) for i in rows[-1]))
    def box(s, lo, hi, col, jit=0.):
        lo, hi = Vector(lo), Vector(hi); sz = hi - lo; ln = max(range(3), key=lambda i: sz[i]); o1, o2 = [i for i in range(3) if i != ln]; sh = (lo.x * 3.7 + lo.y * 5.3) % 7
        for ax in range(3):
            for sg in (0, 1):
                n = Vector((0, 0, 0)); n[ax] = 1 if sg else -1; u, w = (ax + 1) % 3, (ax + 2) % 3; q = []
                for a, b in ((0, 0), (1, 0), (1, 1), (0, 1)):
                    p = Vector((0, 0, 0)); p[ax] = (hi if sg else lo)[ax]; p[u] = (hi if a else lo)[u]; p[w] = (hi if b else lo)[w]; q.append(s.vert(p, n, col, 0, (WOOD + (p[o1] - lo[o1]) + (p[o2] - lo[o2]) + sh % 1, p[ln] + sh)))
                s.f.append(tuple(q if sg else q[::-1]))
    def blob(s, c, r, col, rings=5, seg=8, flex=0., shade=None, uv=LEAF):
        uv = (uv, 0) if not isinstance(uv, tuple) else uv
        rows = []
        for i in range(rings + 1):
            t = math.pi * i / rings; row = []
            for k in range(seg):
                a = 2 * math.pi * k / seg; n = Vector((math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t))); cc = shade(n) if shade else col
                row.append(s.vert(Vector(c) + Vector((n.x * r[0], n.y * r[1], n.z * r[2])), n, cc, flex, uv))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            for k in range(seg): s.f.append((a[k], b[k], b[(k + 1) % seg], a[(k + 1) % seg]))
    def done(s, name):
        me = bpy.data.meshes.new(name); me.from_pydata(s.v, [], s.f); me.materials.append(MAT)
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', [x for c in s.c for x in c]); me.color_attributes.active_color = at; me.color_attributes.render_color_index = 0
        ul = me.uv_layers.new(name='UV'); ul.data.foreach_set('uv', [x for l in me.loops for x in s.u[l.vertex_index]])
        for p in me.polygons: p.use_smooth = True
        me.normals_split_custom_set_from_vertices(s.n); ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); me.calc_loop_triangles(); print('MODEL', name, len(me.loop_triangles), 'triangles'); return ob
mix = lambda a, b, t: tuple(x + (y - x) * t for x, y in zip(a, b))
Z = Vector((0, 0, 1))
rvec = lambda R, k=1.: Vector((R.uniform(-k, k), R.uniform(-k, k), R.uniform(-k, k)))
TREE = lambda i: (i % 4, 0); GRAPE = lambda i: (i % 2, 1); WOODY = lambda i: (2, 1); SILVER = lambda i: (3, 1); MASS = lambda i: (i % 2, 2)     # squares of the leaf sheet

def card(b, p, face, up, w, h, tile, col, flex, light=None, bend=.0, flip=False, base=False, dark=None, sub=(0, 1, 0, 1)):
    """a picture of leaves from the sheet. face = where it looks, light = which way it is lit from (the shape of the whole crown)"""
    face = face.normalized(); s = up.cross(face); s = s.normalized() if s.length > .05 else face.orthogonal().normalized(); u = face.cross(s); L = (light or face).normalized(); tx, ty = tile; rows = []; cols = (-1, 0, 1) if bend else (-1, 1)
    for j in (0, 1):
        row = []
        for i in cols:
            q = p + s * w * .5 * i + u * h * (j if base else j - .5) - face * bend * w * abs(i); a = (i * (-1 if flip else 1) + 1) / 2; e = .006
            row.append(b.vert(q, (L + s * i * .35 + u * (j - .5) * .5), mix(dark, col, j) if dark else col, flex * (j if base else 1), ((tx + e + (sub[0] + a * (sub[1] - sub[0])) * (1 - 2 * e)) / 4, (3 - ty + e + (sub[2] + j * (sub[3] - sub[2])) * (1 - 2 * e)) / 4)))
        rows.append(row)
    for i in range(len(cols) - 1): b.f.append((rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]))

def crown(b, R, lobes, n, size, tile, H, tint=(1, 1, 1), bend=.12, core=.55, keep=.62, low=-.45, flex=.16, wild=.0):
    """covers lumpy lobes with leaf cards; deep and low ones are darker, like the shade inside a real tree"""
    cen = Vector((0, 0, H * .35)); tot = sum(s.x * s.x for _, s in lobes)
    for c, s in lobes: b.blob(c + Z * s.z * .12, s * core, None, 3 if size > 1.2 else 4, 4 if size > 1.2 else 6, .06, lambda n: (.014, .027, .008), RAG)
    for c, s in lobes:
        for i in range(max(3, round(n * s.x * s.x / tot))):
            for _ in range(12):
                u = R.uniform(low, 1); a = R.random() * 6.283; q = math.sqrt(1 - u * u); d = Vector((q * math.cos(a), q * math.sin(a), u)); v3 = c + Vector((d.x * s.x, d.y * s.y, d.z * s.z)); bump = noise.noise(v3 * 1.15 + Vector((H * 9, 0, 0))) + .6 * noise.noise(v3 * 2.6); k = R.uniform(.70, .98) * (1 + max(-.30, min(.13, .30 * bump))) + (.07 * R.random() ** 2 if u > .2 else 0); k = min(k, 1.02 - .16 * max(0, u)); p = c + Vector((d.x * s.x, d.y * s.y, d.z * s.z)) * k
                deep = min([((p - c2).x / s2.x) ** 2 + ((p - c2).y / s2.y) ** 2 + ((p - c2).z / s2.z) ** 2 for c2, s2 in lobes if c2 is not c] + [1.])
                if deep > keep and p.z > .15: break
            else: continue
            if u > -.1 and R.random() < wild: p = p + (d * .55 + Z * .75 + rvec(R, .35)).normalized() * size * R.uniform(.22, .62)      # young shoots grow past the rest
            hv = max(0, min(1, p.z / H)); ao = (.36 + .64 * hv ** .8) * max(.34, min(1.12, .66 + .75 * bump + .35 * (k - .85))) * (.7 + .3 * min(1, deep)); w = size * R.uniform(.78, 1.25); g = tuple(min(1, t * ao * f) for f in (R.uniform(.70, 1.22),) for t in tint)
            card(b, p, d + rvec(R, .75) + Z * .10, Z + rvec(R, .45) + d * .5, w, w, tile(R.randrange(4)), g, flex * (.5 + .7 * hv), d * .8 + (p - cen).normalized() * .6, bend, R.random() < .5)

# ------------------------------------------------------------ coconut palm: leaning trunk with ring scars, a full crown that droops, dead brown skirt, nuts
def palm(name, seed, H, lean, low=False):
    R = random.Random(seed); b = Build(); m = 9 if low else 30
    P = [Vector((lean * (t ** 1.6 * .55 + math.sin(t * 1.5) * .45), .3 * math.sin(t * 3.1 + seed) * lean * .25, H * t - .35 * (1 - t))) for t in (i / (m - 1) for i in range(m))]
    bark = lambda t, i: mix(mix((.17, .15, .12), (.34, .305, .25), min(1, t * 6)), (.27, .235, .18), t)
    b.tube(P, lambda t: .118 + .17 * math.exp(-t * 17) + .02 * (1 - t) + (.035 if t > .965 else 0), bark, 6 if low else 13, lambda t: .10 * t * t, uv=RING)
    top = P[-1]; b.blob(top + Z * .10, (.19, .19, .42), (.15, .11, .055), 4, 7, .1, uv=WOOD)
    if not low:
        for i in range(12): a = i * 2.39996; o = Vector((math.cos(a), math.sin(a), 0)); b.tube([top - Z * .25 + o * .10, top + Z * .05 + o * .20, top + Z * .35 + o * .34], lambda t: .055 * (1 - .5 * t), mix((.20, .15, .08), (.17, .19, .05), R.random()), 5, lambda t: .1)     # old leaf bases
        for g in range(3):                                                    # bunches of nuts on orange stalks
            a = g * 2.1 + R.random(); o = Vector((math.cos(a), math.sin(a), 0)); e = top + o * .52 - Z * .30; b.tube([top + o * .12 + Z * .1, top + o * .42 + Z * .02, e], .018, (.36, .24, .07), 4, lambda t: .1)
            for i in range(6): q = e + rvec(R, .15) - Z * .10 - o * .08; b.blob(q, (.105, .105, .135), mix((.10, .15, .03), (.33, .20, .05), R.random() ** 1.5), 6, 9, .1)
    N = 26
    for i in range(N):
        k = i / (N - 1); az = i * 2.39996 + R.uniform(-.2, .2); el = math.radians(80 - 100 * k ** .85 + R.uniform(-9, 9)); L = (3.3 + 1.5 * math.sin(math.pi * min(1, .22 + k * .75))) * R.uniform(.86, 1.12); dead = k > .90; dying = .80 < k <= .90 and R.random() < .35
        if dead: el = math.radians(-62 + R.uniform(-9, 9)); L *= .8
        out = Vector((math.cos(az), math.sin(az), 0)); side0 = Vector((-out.y, out.x, 0)); p = top + Z * .25 + out * .10; ang = el; pts, dirs = [], []; seg = 7 if low else 14; droop = math.radians(R.uniform(78, 128) - 18 * k) * (.25 if dead else 1); sw = R.uniform(-.25, .25)
        for j in range(seg):
            pts.append(p.copy()); d = (out * math.cos(ang) + Z * math.sin(ang) + side0 * sw * j / seg).normalized(); dirs.append(d); p = p + d * L / (seg - 1); ang = max(ang - droop / (seg - 1) * (.15 + 1.7 * (j / seg) ** 1.4), -1.50)
        green = (.27, .185, .085) if dead else mix((.20, .19, .05), (.25, .17, .06), R.random()) if dying else mix((.026, .058, .016), (.050, .088, .022), R.random()); shade = 1 - .35 * k; hang = .50 + .65 * k + R.uniform(-.12, .18)
        if low:                                                             # far away: two drooping strips with the frond picture
            tint = (1., .50, .75) if dead else (1., .72, .6) if dying else (.62, .72, .74); tint = tuple(t * shade for t in tint)
            for sg in (-1, 1):
                rows = []
                for j in range(seg):
                    t = j / (seg - 1); up = dirs[j].cross(side0); up = -up if up.z < 0 else up; w = .66 * (1 - .35 * t); s2 = (side0 * sg * math.cos(hang) - Z * math.sin(hang)).normalized(); n = (up + Z * .4 + s2 * .2)
                    rows.append((b.vert(pts[j], n, tint, .15 + .85 * t * t, (.002 + .742 * t, .125)), b.vert(pts[j] + s2 * w, n, tint, .3 + .85 * t * t, (.002 + .742 * t, .125 + sg * .117))))
                for a, c in zip(rows, rows[1:]): b.f.append((a[0], c[0], c[1], a[1]))
            continue
        b.tube(pts, lambda t: .034 * (1 - t) ** .8 + .006, mix(green, (.33, .29, .09), .6), 5, lambda t: .15 + .85 * t * t, uv=LEAF)
        n = 92
        for j in range(n):
            t = .10 + .895 * (j + .5) / n; x = t * (seg - 1); a0 = min(int(x), seg - 2); q = pts[a0].lerp(pts[a0 + 1], x - a0); d = dirs[a0].lerp(dirs[a0 + 1], x - a0).normalized(); up = d.cross(side0); up = -up if up.z < 0 else up; ll0 = .98 * math.sin(math.pi * min(1, t * .80 + .17)) ** .55; wd = .0175 * (1.15 - .4 * t)
            for sg in (-1, 1):
                if R.random() < (.35 if dead else .05): continue
                ll = ll0 * R.uniform(.80, 1.08); o = (side0 * sg + d * (.42 + .75 * t) + up * .22 + rvec(R, .10)).normalized(); fall = hang * R.uniform(.8, 1.25); r = q.copy(); dd = o; w = d * wd; nr = (up * .7 + Z * .5 + side0 * sg * .25).normalized(); f = .2 + .8 * t * t; c = mix(tuple(v * shade for v in green), (.115, .155, .034), R.random() ** 2 * .45); c0 = mix(c, (.02, .035, .008), .45); prev = None
                if R.random() < .05: c = (.26, .19, .075)
                for g, ww in enumerate((.55, 1., .8, 0)):
                    n2 = (nr + Z * .2 * g).normalized(); cc = mix(c0, c, min(1, g / 1.5)) if g < 3 else mix(c, (.27, .24, .09), .45); now = (b.vert(r - w * ww, n2, cc, f + .1 * g, LEAF), b.vert(r + w * ww, n2, cc, f + .1 * g, LEAF)) if ww else (b.vert(r, n2, cc, f + .3, LEAF),)
                    if prev: b.f.append((prev[0], prev[1], now[1], now[0]) if ww else (prev[0], prev[1], now[0]))
                    prev = now; r = r + dd * ll / 3; dd = (dd - Z * fall * .55).normalized()
    return b.done(name)

# ------------------------------------------------------------ red mangrove. Crown and roots are separate (the roots also show through the water)
def mangrove(name, seed, H, W, nl=17):
    R = random.Random(seed); lobes = []
    for i in range(nl):
        a = i * 2.39996 + R.uniform(-.35, .35); r = W * .62 * math.sqrt((i + .15) / nl); s = R.uniform(.50, 1.15) * W * .25; z = H * (.66 - .34 * (r / (W * .62)) ** 2 + R.uniform(-.17, .22)); lobes.append((Vector((math.cos(a) * r, math.sin(a) * r, z)), Vector((s, s * R.uniform(.75, 1.25), s * R.uniform(.48, .85)))))
    for i in range(6): a = i * 1.05 + R.uniform(-.3, .3); s = W * R.uniform(.13, .19); lobes.append((Vector((math.cos(a) * W * .62, math.sin(a) * W * .62, H * R.uniform(.20, .30))), Vector((s, s, s * .9))))     # low skirts over the roots
    for suf, n, size, tile, bend in (('', 1500, .74, TREE, .16), ('_Far', 380, 1.28, TREE, .12), ('_Dist', 150, 1.95, lambda i: TREE(i) if i < 2 else MASS(i), 0)):
        b = Build(); crown(b, random.Random(seed + 1), lobes, n, size, tile, H * 1.02, (.86, .92, .74), bend, .40 if not suf else .54, wild=.16)
        b.done(name + suf)
    b = Build(); g = lambda z, t=0: mix((.030, .024, .015), mix((.125, .080, .050), (.165, .135, .105), min(1, max(0, (z - .5) / .9))), min(1, max(0, (z - .10) / .30)))        # wet and dark below the tide line, red-brown, then grey
    tr = []
    for i in range(5):                                                          # crooked trunks and main limbs
        a = i * 1.35 + R.random(); r = W * .17; p0 = Vector((math.cos(a) * r, math.sin(a) * r, R.uniform(.7, 1.15))); p1 = lobes[i][0]; pts = [p0, p0.lerp(p1, .35) + rvec(R, .22), p0.lerp(p1, .7) + rvec(R, .25), p1]; b.tube(pts, lambda t: .095 - .055 * t, (.125, .103, .082), 7, uv=WOOD); tr.append(p0)
        for j in range(3): q = pts[1 + j % 2]; e = lobes[(i * 3 + j + 5) % nl][0]; b.tube([q, q.lerp(e, .5) + rvec(R, .2) - Z * .1, e], lambda t: .045 - .025 * t, (.115, .096, .076), 5, uv=WOOD)
    for i in range(46):                                                         # prop roots arch out and down, and fork
        a = i * 2.39996; r0 = W * R.uniform(.05, .36); r1 = r0 + R.uniform(.35, 1.45); h = R.uniform(.55, 1.75); a2 = a + R.uniform(-.45, .45); pts = []; wob = rvec(R, .06)
        for j in range(9): t = j / 8; r = r0 + (r1 - r0) * math.sin(t * math.pi / 2) ** .85; aa = a + (a2 - a) * t; pts.append(Vector((math.cos(aa) * r, math.sin(aa) * r, h + .16 * math.sin(math.pi * min(1, t * 2.0)) - (h + 1.0) * t ** 2.0)) + wob * math.sin(t * 5))
        k = R.uniform(.018, .040); b.tube(pts, lambda t: k * (1.1 - .3 * t), lambda t, j, pts=pts: g(pts[j].z), 6, uv=WOOD)
        for f in range(R.choice((0, 1, 1, 2))):
            j0 = R.randint(3, 5); q = pts[j0]; ab = a + R.uniform(-1.3, 1.3); e = q + Vector((math.cos(ab) * R.uniform(.2, .5), math.sin(ab) * R.uniform(.2, .5), -q.z - 1.)); mm = [q.lerp(e, t) + Vector((0, 0, .30 * math.sin(math.pi * t))) for t in (0, .2, .4, .7, 1)]; b.tube(mm, k * .72, lambda t, j, mm=mm: g(mm[j].z), 5, uv=WOOD)
    for i in range(16):                                                         # thin straight roots hanging from the branches
        a = R.random() * 6.283; r = W * R.uniform(.1, .55); h = R.uniform(1.2, 2.); p = Vector((math.cos(a) * r, math.sin(a) * r, h)); e = p + Vector((R.uniform(-.1, .1), R.uniform(-.1, .1), -h * R.uniform(.5, 1.5))); b.tube([p, p.lerp(e, .5) + rvec(R, .03), e], .010, (.20, .135, .09), 4, uv=WOOD)
    b.done(name + '_Roots')

# ------------------------------------------------------------ low plants of the dunes
def grape(name, seed, H, W):
    R = random.Random(seed); lobes = []
    for i in range(9): a = i * 2.39996 + R.uniform(-.3, .3); r = W * .60 * math.sqrt((i + .2) / 9); s = W * .34 * R.uniform(.8, 1.15); lobes.append((Vector((math.cos(a) * r, math.sin(a) * r, H * (.60 - .32 * (r / (W * .6)) ** 2))), Vector((s, s, s * .82))))
    for suf, n, size in (('', 460, .92), ('_Far', 130, 1.5)):
        b = Build(); crown(b, random.Random(seed + 1), lobes, n, size, GRAPE, H, (1, 1, 1), .10, .44, flex=.10, wild=.24)
        if not suf:
            for i in range(7):
                a = i * .9 + R.random(); p = Vector((math.cos(a) * .25, math.sin(a) * .25, -.1)); e = lobes[i][0]; b.tube([p, p.lerp(e, .3) + Vector((math.cos(a), math.sin(a), 0)) * .35, p.lerp(e, .7) + rvec(R, .2), e], lambda t: .085 - .055 * t, (.24, .19, .145), 7, uv=WOOD)
        b.done(name + suf)
def scrub(name, seed, H, W, tile):
    R = random.Random(seed); lobes = [(Vector((math.cos(i * 2.4) * W * .34 * (i > 0), math.sin(i * 2.4) * W * .34 * (i > 0), H * R.uniform(.38, .5))), Vector((W * .36, W * .36, H * .5)) * R.uniform(.85, 1.15)) for i in range(5)]
    for suf, n, size in (('', 190, .60), ('_Far', 52, 1.05)): b = Build(); crown(b, random.Random(seed + 1), lobes, n, size, tile, H * .9, (1, 1, 1), .10, .36, low=-.75, wild=.38); b.done(name + suf)
def oats(name, seed, tufts, plumes, r0):
    for suf, k in (('', 1.), ('_Far', .4)):
        R = random.Random(seed); b = Build()
        for i in range(int((tufts + plumes) * k)):
            pl = i % (tufts + plumes) >= tufts * (1 if k == 1 else .4); a = R.random() * 6.283; r = r0 * math.sqrt(R.random()); p = Vector((math.cos(a) * r, math.sin(a) * r, -.06)); f = R.random() * 6.283; g = R.uniform(.50, .84); w = (1.05 if pl else 1.15) / k ** .35; h = (R.uniform(1.35, 1.75) if pl else R.uniform(.6, .95))
            card(b, p, Vector((math.cos(f), math.sin(f), R.uniform(-.1, .1))), Z + rvec(R, .12), w, h, (2, 2) if pl else (3, 2), (g, g * .95, g * R.uniform(.85, 1.15)), .55, Z + Vector((math.cos(a), math.sin(a), 0)) * .3, 0, R.random() < .5, True, (.42 * g, .42 * g, .38 * g))
        b.done(name + suf)
def agave(name, seed):
    R = random.Random(seed); b = Build()
    for i in range(46):
        k = i / 45; a = i * 2.39996; el = math.radians(82 - 74 * k + R.uniform(-5, 5)); o = Vector((math.cos(a), math.sin(a), 0)); d = o * math.cos(el) + Z * math.sin(el); s = Vector((-o.y, o.x, 0)); L = R.uniform(.75, 1.0) * (.7 + .4 * k); up = s.cross(d) * -1; up = up if up.z > 0 else -up; c = mix((.075, .125, .055), (.13, .17, .06), R.random()); c = (.30, .24, .11) if k > .93 else c; rows = []
        for t, w in ((0, .035), (.35, .046), (.75, .026), (1, .002)): q = o * .04 + Z * .02 + d * L * t - Z * .10 * t * t * L; cc = mix(mix(c, (.03, .04, .02), .5 * (1 - t)), (.24, .13, .06), t ** 6); rows.append((b.vert(q - s * w + up * w * .5, up - s * .5, cc, .1 * t, LEAF), b.vert(q, up, mix(cc, (.02, .03, .01), .2), .1 * t, LEAF), b.vert(q + s * w + up * w * .5, up + s * .5, cc, .1 * t, LEAF)))
        for x, y in zip(rows, rows[1:]): b.f += [(x[0], x[1], y[1], y[0]), (x[1], x[2], y[2], y[1])]
    b.done(name)
def wrack(name, seed):
    R = random.Random(seed); b = Build()
    for i in range(7): a = R.random() * 6.283; card(b, Vector((R.uniform(-.9, .9), R.uniform(-.25, .25), .035 + .02 * i)), Z + rvec(R, .16), Vector((math.cos(a), math.sin(a), 0)), R.uniform(.9, 1.5), R.uniform(.7, 1.1), (3, 3), (.9, .9, .9), 0, Z, .04)
    b.done(name)
def rock(name, seed, r, flat):                                                # pitted grey Key Largo limestone
    b = Build(); rows = []; n, m = 18, 26
    for i in range(n + 1):
        row = []
        for k in range(m):
            t = math.pi * i / n; a = 2 * math.pi * k / m; d = Vector((math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t))); s = Vector((seed * 7.3, 0, 0)); f = lambda d: 1 + .42 * noise.noise(d * 1.3 + s) + .20 * noise.noise(d * 3.1 + s) - .13 * abs(noise.noise(d * 7 + s)) - .07 * abs(noise.noise(d * 15 + s)); q = d * f(d); e1 = d.orthogonal() * .06; e2 = d.cross(e1); p1 = (d + e1).normalized(); p2 = (d + e2).normalized(); nr = (p1 * f(p1) - q).cross(p2 * f(p2) - q); nr = nr if nr.dot(d) > 0 else -nr; pit = max(0, min(1, (f(d) - .75) * 2)); p = Vector((q.x * r, q.y * r * .8, q.z * r * flat)); c = mix((.21, .19, .15), (.40, .37, .305), pit); c = mix((.045, .045, .032), c, max(0, min(1, (p.z + .05) / .22)))
            row.append(b.vert(p, (nr.normalized() * .55 + d * .45 + Z * .25), c, 0, (ROCK + p.x, p.y + p.z)))
        rows.append(row)
    for x, y in zip(rows, rows[1:]):
        for k in range(m): b.f.append((x[k], y[k], y[(k + 1) % m], x[(k + 1) % m]))
    b.done(name)

# ------------------------------------------------------------ fan palms: a leaf is a fan of narrow folded strips whose tips split and hang
def fan(b, R, p, d, stalk, size, col, low=False, dead=False):
    d = d.normalized(); s = d.cross(Z); s = s.normalized() if s.length > .05 else Vector((1, 0, 0)); up = s.cross(d); f = .35
    e = p + d * stalk - Z * stalk * stalk * .10; b.tube([p, p.lerp(e, .5) + up * .05 * stalk, e], lambda t: .015 * (1.4 - .6 * t), mix(col, (.20, .19, .06), .5), 3 if low else 5, lambda t: .3 * t); d2 = (d - Z * .28 * stalk).normalized(); up = s.cross(d2)
    n = 9 if low else 40; dead_c = (.23, .17, .09)
    for i in range(n):
        a = (i / (n - 1) - .5) * math.radians(262); L = size * (1 - .24 * abs(a / 2.29) ** 2) * R.uniform(.92, 1.06); o = (d2 * math.cos(a) + s * math.sin(a) + up * (.22 + .10 * abs(math.sin(a)))).normalized(); w = Vector(o).cross(up).normalized() * L * (.19 if low else .047); c = mix(col, (.17, .19, .05), R.random() ** 2 * .5); c = mix(c, dead_c, .9) if dead or R.random() < .04 else c; fold = up * L * .012 * (1 if i % 2 else -1)
        nr = (up * .75 + Z * .45 + s * math.sin(a) * .25).normalized(); q = e.copy(); dd = o; prev = None
        for g, (k, ww) in enumerate(((0, .14), (.55, 1.), (.26, .62), (.24, 0))):
            q = q + dd * L * k; dd = (dd - Z * (.20 if g < 2 else .75) * R.uniform(.7, 1.3) * (1.6 if dead else 1)).normalized() if g else dd; cc = mix(mix(c, (.02, .035, .01), .35), c, min(1, g / 1.5)); cc = mix(cc, (.27, .22, .09), .55) if g == 3 else cc
            now = (b.vert(q - w * ww + fold, nr, cc, f + .12 * g), b.vert(q + w * ww - fold, nr, cc, f + .12 * g)) if ww else (b.vert(q, nr, cc, f + .4),)
            if prev: b.f.append((prev[0], prev[1], now[1], now[0]) if ww else (prev[0], prev[1], now[0]))
            prev = now
def palmetto(name, seed):                                                     # saw palmetto: stems creep along the sand, leaves stand up out of them
    for suf, low in (('', False), ('_Far', True)):
        R = random.Random(seed); b = Build()
        for i in range(0, 30, 2 if low else 1):
            a = i * 2.39996 + R.uniform(-.3, .3); r = .95 * math.sqrt((i + .2) / 30); o = Vector((math.cos(a), math.sin(a), 0)); el = math.radians(82 - 52 * r + R.uniform(-9, 9)); k = R.random(); fan(b, R, o * r * .75 + Z * .02, o * math.cos(el) + Z * math.sin(el), R.uniform(.45, .85), R.uniform(.44, .60), mix((.050, .095, .036), (.105, .150, .072), k), low, i > 27)
        for i in range(0 if low else 4): a = i * 1.7 + 1; o = Vector((math.cos(a), math.sin(a), 0)); b.tube([o * .2 - Z * .05, o * .6 + Z * .07, o * 1.1 + Z * .05], .06, (.15, .115, .08), 7, cap=True, uv=WOOD)
        b.done(name + suf)
def sabal(name, seed, H):                                                     # cabbage palm, the Florida state tree: straight grey trunk, round head, a skirt of dead leaves
    for suf, low in (('', False), ('_Far', True)):
        R = random.Random(seed); b = Build(); m = 7 if low else 22; P = [Vector((.22 * math.sin(t * 2.2), .15 * math.sin(t * 3.4 + 1), H * t - .3 * (1 - t))) for t in (i / (m - 1) for i in range(m))]
        b.tube(P, lambda t: .17 + .06 * math.exp(-t * 14) + (.05 * max(0, t - .72) / .28), lambda t, i: mix((.25, .225, .19), (.17, .135, .095), max(0, (t - .6) / .4)), 7 if low else 14, lambda t: .05 * t * t, uv=RING); top = P[-1]
        for i in range(0 if low else 70):                                       # criss-cross stubs of old leaves below the head
            t = .70 + .30 * i / 70; q = P[min(m - 1, int(t * (m - 1)))]; a = i * 2.39996; o = Vector((math.cos(a), math.sin(a), 0)); z = Vector((q.x, q.y, H * t - .3 * (1 - t))); b.tube([z + o * .16, z + o * .27 + Z * .16, z + o * .33 + Z * .34], lambda t: .036 * (1 - .5 * t), mix((.19, .14, .09), (.27, .23, .17), R.random()), 4, uv=WOOD)
        for i in range(34):
            k = i / 33; a = i * 2.39996 + R.uniform(-.2, .2); o = Vector((math.cos(a), math.sin(a), 0)); el = math.radians(80 - 135 * k + R.uniform(-8, 8)); fan(b, R, top + Z * (.35 - .45 * k) + o * .12, o * math.cos(el) + Z * math.sin(el), R.uniform(.8, 1.25) * (.7 if k > .88 else 1), R.uniform(.78, .98), mix((.040, .080, .026), (.085, .130, .045), R.random()), low, k > .88)
        for g in range(0 if low else 3): a = g * 2.2 + .5; o = Vector((math.cos(a), math.sin(a), 0)); pts = [top + Z * .2, top + o * .7 + Z * .5, top + o * 1.5 + Z * .15, top + o * 2. - Z * .5]; b.tube(pts, lambda t: .016, (.24, .20, .09), 4, lambda t: .3 * t); [b.tube([pts[1].lerp(pts[3], u), pts[1].lerp(pts[3], u) + rvec(R, .22) - Z * .32], .006, (.20, .15, .07), 3, lambda t: .4) for u in (j / 13 for j in range(14))]
        b.done(name + suf)
def buttonwood(name, seed):                                                   # a small wind-bent tree with an open crown on crooked grey limbs
    H, W = 4.4, 4.2; R0 = random.Random(seed); ends = []
    limbs = []
    for i in range(6):
        a = i * 1.1 + R0.uniform(-.3, .3); r = W * R0.uniform(.22, .48); o = Vector((math.cos(a) * r + .5, math.sin(a) * r, H * R0.uniform(.56, .86))); limbs.append([Vector((0, 0, .5)), Vector((o.x * .25, o.y * .25, H * .28)) + rvec(R0, .15), o.lerp(Vector((0, 0, H * .3)), .35) + rvec(R0, .25), o]); s = W * R0.uniform(.15, .23); ends.append((o, Vector((s, s, s * .55)))); q = o + Vector((math.cos(a + .9) * W * .16, math.sin(a + .9) * W * .16, R0.uniform(-.35, .35))); ends.append((q, Vector((s * .75, s * .75, s * .45))))
    for suf, n, size in (('', 430, .60), ('_Far', 120, 1.05)):
        b = Build(); crown(b, random.Random(seed + 1), ends, n, size, WOODY, H, (.95, .98, .82), .10, .34, low=-.6, wild=.3); bark = (.215, .185, .150)
        b.tube([Vector((-.12, 0, -.3)), Vector((.04, .05, .25)), Vector((0, 0, .6))], lambda t: .20 - .05 * t, bark, 6 if suf else 12, uv=WOOD)
        for pts in limbs: b.tube(pts, lambda t: .125 - .085 * t, bark, 5 if suf else 9, uv=WOOD)
        b.done(name + suf)
def vine(name, seed):                                                         # railroad vine: long runners across the sand, thick two-lobed leaves, pink flowers
    R = random.Random(seed); b = Build()
    for i in range(9):
        a = i * .7 + R.uniform(-.3, .3); p = Vector((R.uniform(-.3, .3), R.uniform(-.3, .3), .05)); pts = []
        for j in range(12): pts.append(p.copy()); p = p + Vector((math.cos(a), math.sin(a), 0)) * .20; p.z = .045 + .02 * math.sin(j * 1.7); a += R.uniform(-.28, .28)
        b.tube(pts, .007, (.17, .09, .045), 4)
        for j in range(1, 12):
            for sg in (-1, 1):
                if R.random() < .16: continue
                q = pts[j]; d = Vector((R.uniform(-1, 1), R.uniform(-1, 1), .35)).normalized(); s = d.cross(Z).normalized(); n = (Z + d * -.3 + rvec(R, .3)).normalized(); e = q + d * .07 + Z * .05; L = R.uniform(.045, .068); c = mix((.055, .115, .028), (.125, .190, .052), R.random()); m = b.vert(e, n, mix(c, (.3, .32, .12), .35), .05)
                ring = [b.vert(e + d * L * y + s * L * x + n * abs(x) * L * .35, n + s * x * .3, c, .06) for x, y in ((0, -.75), (.62, -.55), (.98, .1), (.78, .85), (.32, 1.05), (0, .78), (-.32, 1.05), (-.78, .85), (-.98, .1), (-.62, -.55))]
                for k in range(10): b.f.append((m, ring[k], ring[(k + 1) % 10]))
        if i % 2 == 0:
            q = pts[R.randint(4, 10)] + Z * .11; m = b.vert(q - Z * .035, Z, (.16, .02, .09), .1); ring = [b.vert(q + Vector((math.cos(t) * .042, math.sin(t) * .042, .008 * math.cos(5 * t))), Z + Vector((math.cos(t), math.sin(t), 0)) * -.4, (.50, .16, .40), .12) for t in (k * 6.283 / 15 for k in range(15))]
            for k in range(15): b.f.append((m, ring[k], ring[(k + 1) % 15]))
    b.done(name)

def driftwood(name, seed):
    R = random.Random(seed); b = Build(); c = (.40, .37, .325); P = [Vector((x, .22 * math.sin(x * 1.3 + 1), .15 + .07 * math.sin(x * 2.1))) for x in (i * .28 - 1.7 for i in range(14))]; b.tube(P, lambda t: .17 * (1 - .6 * t) + .05 * math.exp(-t * 12), c, 10, cap=True, uv=WOOD)
    for i, l in ((3, .9), (6, 1.25), (8, .7), (10, .8), (0, .5), (1, .45)): a = R.uniform(-1, 1); d = Vector((.45 if i > 1 else -.8, math.sin(a * 2.6), .55 + .4 * R.random())).normalized(); q = P[i]; b.tube([q, q + d * l * .5 + rvec(R, .06), q + d * l + Vector((.12, 0, .06))], lambda t: .06 * (1 - .82 * t), mix(c, (.46, .43, .38), R.random()), 6, uv=WOOD)
    b.done(name)
def pencils(name, seed):                                                      # breathing roots of black mangrove sticking out of the mud
    R = random.Random(seed); b = Build()
    for i in range(110): a = R.random() * 6.283; r = 1.5 * math.sqrt(R.random()); p = Vector((math.cos(a) * r, math.sin(a) * r, -.15)); h = R.uniform(.25, .46); b.tube([p, p + Vector((R.uniform(-.03, .03), R.uniform(-.03, .03), h))], lambda t: .011 * (1 - .45 * t), lambda t, i: mix((.05, .042, .03), (.25, .215, .17), t), 4, uv=WOOD)
    b.done(name)

# ------------------------------------------------------------ bait shop: the hut grown up. Thatch roof, plank walls, a counter that looks out over the water, and everything a tackle shop hangs outside
def words(b, text, at, size, col, right, up, deep=.012):                       # painted wooden letters
    cu = bpy.data.curves.new('t', 'FONT'); cu.body = text; cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.extrude = deep; cu.resolution_u = 3; ob = bpy.data.objects.new('t', cu); bpy.context.collection.objects.link(ob); me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob); right, up = Vector(right), Vector(up); out = right.cross(up)
    P = lambda v: right * v.x + up * v.y + out * v.z
    for f in me.polygons: b.f.append(tuple(b.vert(Vector(at) + P(me.vertices[i].co), P(f.normal), col, 0, LEAF) for i in f.vertices))
def trap(b, x, y, z, turn, R):                                                 # spiny lobster trap made of slats
    c, s = math.cos(turn), math.sin(turn); g = mix((.25, .22, .18), (.36, .32, .25), R.random())
    def slat(x0, y0, z0, x1, y1, z1):
        i0 = len(b.v); b.box((x0, y0, z0), (x1, y1, z1), g)
        for i in range(i0, len(b.v)): v = b.v[i]; n = b.n[i]; b.v[i] = Vector((x + v.x * c - v.y * s, y + v.x * s + v.y * c, z + v.z)); b.n[i] = Vector((n.x * c - n.y * s, n.x * s + n.y * c, n.z))
    for i in range(6): h = i * .068; [slat(-.40, q, h, .40, q + .018, h + .045) for q in (-.30, .282)]; [slat(q, -.30, h, q + .018, .30, h + .045) for q in (-.40, .382)]
    for i in range(7): q = -.29 + i * .083; slat(-.40, q, .40, .40, q + .055, .418)
def shop():
    R = random.Random(12); b = Build(); LX, LY, EV, RG = 2.9, 2.0, 2.45, 4.35; log = (.27, .22, .165)
    paint = lambda: mix(mix((.135, .215, .215), (.215, .300, .290), R.random()), (.30, .27, .22), R.random() ** 3 * .8); trim = (.70, .68, .62)
    for x in (-LX, 0, LX):
        for y in (-LY, LY): b.tube([Vector((x, y, -.7)), Vector((x + R.uniform(-.04, .04), y, 1.)), Vector((x, y, EV + .1))], lambda t: .115 - .02 * t, log, 12, cap=True, uv=WOOD)
        b.tube([Vector((x, 0, EV)), Vector((x, 0, RG - .1))], .06, log, 8, uv=WOOD); b.tube([Vector((x, -LY - .1, EV)), Vector((x, LY + .1, EV))], .075, log, 8, uv=WOOD)
    for y in (-LY, LY): b.tube([Vector((-LX - .5, y, EV + .08)), Vector((LX + .5, y, EV + .08))], .075, log, 9, uv=WOOD)
    b.tube([Vector((-LX - .5, 0, RG - .1)), Vector((LX + .5, 0, RG - .1))], .07, log, 9, uv=WOOD)
    for i in range(41): x = -LX - .15 + i * .15; b.box((x + .004, -LY - .15, .10), (x + .144, LY + .55, .14), mix((.30, .27, .23), (.22, .19, .16), R.random()))      # floor
    b.box((-LX - .1, -LY - .1, -.3), (LX + .1, LY + .5, .098), (.09, .08, .065))
    for i in range(15):                                                         # plank walls: the back and both ends; the front is open above a counter
        z = .14 + i * .155
        b.box((-LX, -LY - .03, z), (LX, -LY + .02, z + .150), paint())
        for x in (-LX, LX): b.box((x - .025, -LY, z), (x + .025, LY - .55 if z > 1 else LY, z + .150), paint())
        if z < 1.0: b.box((-LX, LY - .03, z), (LX - .95, LY + .02, z + .150), paint())
    for i in range(3): b.box((-LX - .06, LY - .28 + i * .15, 1.08), (LX - .90, LY - .14 + i * .15, 1.12), mix((.36, .30, .22), (.28, .23, .17), R.random()))      # counter
    for z in (.95, 1.45, 1.95):                                                 # shelves full of tackle boxes, line spools and jars
        b.box((-LX + .1, -LY + .03, z), (LX - .1, -LY + .33, z + .03), (.33, .28, .21)); x = -LX + .2
        while x < LX - .35:
            w = R.uniform(.10, .28); h = R.uniform(.10, .32); c = R.choice(((.50, .06, .04), (.05, .16, .34), (.60, .42, .06), (.62, .61, .57), (.07, .24, .13), (.55, .20, .05), (.10, .10, .11)))
            if R.random() < .35: b.tube([Vector((x + w / 2, -LY + .18, z + .03)), Vector((x + w / 2, -LY + .18, z + .03 + h))], w * .42, c, 10, cap=True)
            else: b.box((x, -LY + .06, z + .03), (x + w, -LY + .28, z + .03 + h), c)
            x += w + R.uniform(.02, .07)
    ex, ey, ez = LX + .85, LY + 1.05, EV - .30
    for sg in (-1, 1):
        for i in range(10): x = -LX - .4 + i * (2 * LX + .8) / 9; b.tube([Vector((x, 0, RG - .14)), Vector((x, sg * (ey - .1), ez - .02))], .032, log, 5, uv=WOOD)
        n = Vector((0, sg * (RG - ez), ey)).normalized(); b.f.append(tuple(b.vert(p, n, (.05, .038, .024), 0, LEAF) for p in (Vector((-ex + .15, 0, RG)), Vector((ex - .15, 0, RG)), Vector((ex - .1, sg * ey, ez)), Vector((-ex + .1, sg * ey, ez)))))
        for r in range(16):
            t = 1.0 - r / 15.6
            for i in range(13): x = -ex + (i + R.uniform(.1, .9)) * 2 * ex / 13; p = Vector((x, sg * ey * t, RG + (ez - RG) * t)) + n * .03; dn = Vector((R.uniform(-.16, .16), sg * ey, ez - RG)).normalized(); g = R.uniform(.52, .98) * (.82 + .18 * (r % 2)); card(b, p - dn * .50 + n * .05, n + rvec(R, .10) - dn * .10, dn, R.uniform(.85, 1.15), R.uniform(.72, 1.02), (3, 2), (g * .62, g * .57, g * .86), .04, n + Z * .3, 0, R.random() < .5, True, (g * .30, g * .27, g * .40), (.22, .78, .04, .96))
    for i in range(28): x = -ex + (i + .5) * 2 * ex / 28; f = R.choice((-1, 1)); card(b, Vector((x, 0, RG + .16)), Vector((R.uniform(-.2, .2), f, .5)), Vector((R.uniform(-.2, .2), f * .7, -.6)), .95, .7, (3, 2), (.44, .41, .60), .05, Z, 0, False, True, (.26, .24, .34), (.22, .78, .04, .96))
    # signs
    sy, sz = LY + .42, EV - .50; b.box((-1.55, sy - .05, sz - .24), (1.55, sy, sz + .24), (.055, .19, .24)); b.box((-1.60, sy - .06, sz + .23), (1.60, sy + .01, sz + .27), trim); b.box((-1.60, sy - .06, sz - .27), (1.60, sy + .01, sz - .23), trim); [b.tube([Vector((x, sy - .02, sz + .25)), Vector((x, sy - .02, EV + .25))], .008, (.12, .12, .12), 5) for x in (-1.3, 1.3)]
    words(b, 'BAIT & TACKLE', (0, sy + .004, sz - .01), .36, (.85, .80, .66), (-1, 0, 0), (0, 0, 1))
    b.box((-LX + .25, LY + .021, .38), (-LX + 2.05, LY + .035, .92), (.72, .69, .60)); words(b, 'WE BUY FISH', (-LX + 1.15, LY + .036, .66), .24, (.55, .06, .04), (-1, 0, 0), (0, 0, 1), .004)
    # hanging buoys, rods against the counter, an ice chest, lobster traps, a life ring, stools
    for i in range(9): x = -LX + .2 + i * .33; h = R.uniform(.25, .6); q = Vector((LX + .10 + R.uniform(0, .05), -LY + .35 + i * .30, EV - .05)); b.tube([q, q - Z * h], .006, (.4, .35, .25), 4); c = R.choice(((.62, .06, .04), (.70, .68, .62), (.70, .32, .03), (.65, .55, .06), (.05, .22, .42))); b.blob(q - Z * (h + .15), (.075, .075, .16), c, 7, 10, shade=lambda n, c=c: (.72, .70, .65) if abs(n.z) < .28 else c)
    for i in range(6): x = LX - .8 + i * .11; b.tube([Vector((x, LY - .10, .14)), Vector((x + .03, LY - .32, 1.3)), Vector((x + .06, LY - .52, 2.35))], lambda t: .013 * (1 - .75 * t) + .002, R.choice(((.05, .05, .06), (.30, .07, .04), (.06, .13, .22))), 6); b.tube([Vector((x + .012, LY - .15, .42)), Vector((x + .012, LY - .06, .42))], .032, (.5, .5, .52), 9, cap=True)
    b.box((-LX - .95, .2, .0), (-LX - .30, 1.35, .62), (.70, .71, .70)); b.box((-LX - .97, .18, .62), (-LX - .28, 1.37, .70), (.60, .62, .62)); words(b, 'ICE', (-LX - .955, .78, .34), .34, (.05, .20, .42), (0, -1, 0), (0, 0, 1), .004)
    for x, y, z, t in ((LX + .85, 1.2, -.05, .1), (LX + .9, .45, -.05, -.12), (LX + .87, .85, .38, .25), (LX + 1.75, .8, -.05, .6)): trap(b, x, y, z, t, R)
    ring = [Vector((-LX - .06, -.6 + math.cos(a) * .27, 1.55 + math.sin(a) * .27)) for a in (i * 6.2832 / 24 for i in range(25))]; b.tube(ring, .062, lambda t, i: (.72, .10, .05) if i % 6 < 2 else (.78, .77, .73), 9)
    for x in (-1.9, -1.0, -.1): b.tube([Vector((x, LY + .62, .1)), Vector((x, LY + .62, .72))], .035, (.45, .46, .47), 8); b.tube([Vector((x, LY + .62, .72)), Vector((x, LY + .62, .77))], .17, (.40, .09, .05), 14, cap=True); b.tube([Vector((x, LY + .62, .1)), Vector((x, LY + .62, .125))], .19, (.45, .46, .47), 14, cap=True)
    b.done('Shop')

# ------------------------------------------------------------ dock: runs along +X from the beach (x=0) to a T-shaped end
LEN, WID, DECK, T0, TW = 34., 1.9, 1.15, 29.5, 8.
def dock():
    R = random.Random(5); b = Build()
    def wood(): g = R.uniform(.22, .40); return mix((g, g * .94, g * .85), (g * .9, g * .72, g * .52), R.random() ** 3)
    def planks(x0, x1, y0, y1):
        x = x0
        while x < x1 - .05:
            w = .142; z = DECK + R.uniform(-.004, .004); e = R.uniform(0, .035); c = wood(); b.box((x + .004 + R.uniform(0, .004), y0 - e, z - .038), (x + w - .004, y1 + e * R.random(), z), c)
            for yy in ((y0 + .14, y1 - .14) if y1 - y0 < 3 else (y0 + .14, (y0 + y1) / 2, y1 - .14)):
                for dx in (.04, .10): b.tube([Vector((x + dx, yy, z - .01)), Vector((x + dx, yy, z + .0025))], .0055, (.09, .055, .035), 5, cap=True)      # nail heads
            x += w
    planks(-1.5, T0, -WID / 2, WID / 2); planks(T0, LEN, -TW / 2, TW / 2)
    dark = (.17, .15, .125)
    for y in (-WID / 2 + .12, 0, WID / 2 - .12): b.box((-1.5, y - .04, DECK - .24), (T0, y + .04, DECK - .042), dark)
    for x in (T0 + .15, (T0 + LEN) / 2, LEN - .15): b.box((x - .04, -TW / 2, DECK - .24), (x + .04, TW / 2, DECK - .042), dark)
    for y in (-TW / 2 - .02, TW / 2 - .02): b.box((T0, y, DECK - .2), (LEN, y + .04, DECK - .01), dark)
    b.box((LEN - .02, -TW / 2, DECK - .2), (LEN + .02, TW / 2, DECK - .01), dark)
    def piling(x, y, top, depth, cap):
        def col(t, i): z = -depth + (top + depth) * t; return mix((.045, .042, .030), (.23, .20, .165), min(1, max(0, (z - .15) / .45))) if z > -.35 else (.05, .055, .035)
        n = 14; lx = R.uniform(-.03, .03); b.tube([Vector((x + lx * i / n, y, -depth + (top + depth) * i / n)) for i in range(n + 1)], .125, col, 14, cap=True, uv=WOOD)
        for i in range(9 if x > 6 else 0): a = R.random() * 6.283; h = R.uniform(-.25, .16); b.blob((x + math.cos(a) * .125, y + math.sin(a) * .125, h), (.035, .035, .03), (.36, .35, .31), 3, 5)       # barnacles
        if cap: b.tube([Vector((x + lx, y, top - .02)), Vector((x + lx, y, top + .05)), Vector((x + lx, y, top + .20))], lambda t: .15 if t < .9 else .012, (.72, .72, .70), 12)
    for i in range(10):
        x = .8 + i * 3.15
        for sg in (-1, 1): tall = i % 3 == 2; piling(x, sg * (WID / 2 + (.10 if tall else -.16)), DECK + .95 if tall else DECK - .05, 1.6 + .13 * x * .6, tall)
        b.box((x - .16, -WID / 2, DECK - .40), (x - .08, WID / 2, DECK - .235), dark)
    for x in (T0 + .25, LEN + .10):
        for y in (-TW / 2 + .2, -1.4, 1.4, TW / 2 - .2): t = x > LEN; piling(x, y, DECK + 1.0 if t else DECK - .05, 4.2, t)
    st = (.62, .63, .64)
    for y in (-2.7, 0, 2.7):                                                    # cleats on the end
        b.box((LEN - .28, y - .03, DECK), (LEN - .22, y + .03, DECK + .07), st); b.tube([Vector((LEN - .25, y - .15, DECK + .085)), Vector((LEN - .25, y + .15, DECK + .085))], .017, st, 6)
    for s in (-.22, .22): b.tube([Vector((T0 + 1.6 + s, TW / 2 + .10, -1.1)), Vector((T0 + 1.6 + s, TW / 2 + .10, DECK + .75)), Vector((T0 + 1.6 + s, TW / 2 - .22, DECK + .85)), Vector((T0 + 1.6 + s, TW / 2 - .30, DECK))], .022, st, 6)
    for i in range(8): z = -1. + i * .3; b.box((T0 + 1.38, TW / 2 + .07, z), (T0 + 1.82, TW / 2 + .13, z + .035), st)
    def rope(pts, r=.014): b.tube([Vector(p) for p in pts], r, lambda t, i: mix((.50, .44, .32), (.38, .32, .22), (i % 2)), 6)
    for x0, y0 in ((LEN - .95, 2.7), (T0 + .7, -2.9)): rope([(x0 + math.cos(a) * (.24 - .011 * a), y0 + math.sin(a) * (.24 - .011 * a), DECK + .016) for a in (i * .45 for i in range(40))], .013)      # flat coils of rope
    for x, y in ((LEN + .10, -TW / 2 + .2), (LEN + .10, TW / 2 - .2)): rope([(x + math.cos(a) * .137, y + math.sin(a) * .137, DECK + .62 + .009 * a) for a in (i * .52 for i in range(38))]); rope([(x, y + .13, DECK + .62), (x - .25, y * .93, DECK + .15), (x - .75, y * .88, DECK + .02)])
    # fish cleaning table with a hose pipe and a cutting board
    for x in (LEN - 1.75, LEN - .75):
        for y in (-TW / 2 + .16, -TW / 2 + .62): b.box((x - .04, y - .04, DECK), (x + .04, y + .04, DECK + .88), dark)
    b.box((LEN - 1.9, -TW / 2 + .06, DECK + .88), (LEN - .6, -TW / 2 + .74, DECK + .92), (.62, .63, .62)); b.box((LEN - 1.6, -TW / 2 + .2, DECK + .92), (LEN - 1.05, -TW / 2 + .58, DECK + .945), (.70, .68, .62)); b.box((LEN - 1.9, -TW / 2 + .04, DECK + .92), (LEN - .6, -TW / 2 + .07, DECK + 1.12), wood())
    b.tube([Vector((LEN - .8, -TW / 2 + .1, DECK)), Vector((LEN - .8, -TW / 2 + .1, DECK + 1.25)), Vector((LEN - .8, -TW / 2 + .2, DECK + 1.36)), Vector((LEN - .8, -TW / 2 + .34, DECK + 1.28))], .017, (.66, .66, .64), 8)
    for x in (T0 + 1.2, T0 + 2.9):                                              # rod holders on the rail side, a bucket by the table
        b.tube([Vector((x, TW / 2 + .06, DECK + .02)), Vector((x, TW / 2 + .06, DECK + .42))], .032, (.74, .74, .72), 10)
    b.tube([Vector((LEN - 2.3, -TW / 2 + .5, DECK)), Vector((LEN - 2.3, -TW / 2 + .5, DECK + .34))], lambda t: .13 + .025 * t, (.80, .79, .74), 16)
    # lantern post and a bench, like the resort docks in the photos
    b.tube([Vector((T0 + .5, -TW / 2 + .5, DECK)), Vector((T0 + .5, -TW / 2 + .5, DECK + 2.3))], .045, (.20, .18, .15), 8); b.box((T0 + .38, -TW / 2 + .38, DECK + 2.3), (T0 + .62, -TW / 2 + .62, DECK + 2.62), (.75, .68, .48)); b.box((T0 + .33, -TW / 2 + .33, DECK + 2.62), (T0 + .67, -TW / 2 + .67, DECK + 2.67), (.05, .05, .05))
    for y in (1.6, 3.1): b.box((T0 + .35, y, DECK), (T0 + .75, y + .08, DECK + .42), dark)
    for x in (.30, .47, .64): b.box((T0 + x, 1.45, DECK + .42), (T0 + x + .14, 3.35, DECK + .46), (.36, .33, .29))
    # weigh station: a post with a hanging scale and a board, traps waiting to go out, tyres as bumpers
    px, py = LEN - .45, TW / 2 - 1.2
    for y in (py - .65, py + .65): b.box((px - .05, y - .05, DECK), (px + .05, y + .05, DECK + 2.35), dark)
    b.box((px - .06, py - .85, DECK + 2.30), (px + .06, py + .85, DECK + 2.42), dark); b.tube([Vector((px, py, DECK + 2.3)), Vector((px, py, DECK + 2.1))], .006, st, 5); b.tube([Vector((px - .03, py, DECK + 1.97)), Vector((px + .03, py, DECK + 1.97))], .14, (.72, .70, .62), 18, cap=True); b.tube([Vector((px, py, DECK + 1.84)), Vector((px, py + .02, DECK + 1.62)), Vector((px, py + .05, DECK + 1.57)), Vector((px, py + .08, DECK + 1.62))], .008, st, 6)
    b.box((px - .03, py - .72, DECK + 2.42), (px + .03, py + .72, DECK + 2.80), (.055, .19, .24)); words(b, 'WEIGH IN', (px + .032, py, DECK + 2.61), .27, (.85, .80, .66), (0, 1, 0), (0, 0, 1)); words(b, 'WEIGH IN', (px - .032, py, DECK + 2.61), .27, (.85, .80, .66), (0, -1, 0), (0, 0, 1))
    for x, y, z, t in ((T0 + .75, -TW / 2 + 1.3, DECK, .05), (T0 + .78, -TW / 2 + 2.0, DECK, -.06), (T0 + .76, -TW / 2 + 1.65, DECK + .43, .10)): trap(b, x, y, z, t, R)
    for y in (-2.6, -.5, .6, 2.4): ring = [Vector((LEN + .12, y + math.cos(a) * .24, DECK - .42 + math.sin(a) * .24)) for a in (i * 6.2832 / 18 for i in range(19))]; b.tube(ring, .085, (.028, .028, .030), 9)
    b.done('Dock')

palm('PalmA', 1, 8.6, 3.0); palm('PalmA_Far', 1, 8.6, 3.0, True); palm('PalmB', 7, 5.6, 1.6); palm('PalmB_Far', 7, 5.6, 1.6, True); palm('PalmC', 4, 10.6, 2.0); palm('PalmC_Far', 4, 10.6, 2.0, True)
mangrove('MangroveA', 3, 4.8, 5.0); mangrove('MangroveB', 9, 3.6, 4.6, 14); mangrove('MangroveC', 5, 6.8, 5.6, 21)
grape('Grape', 6, 2.7, 3.6); scrub('ScrubA', 2, 1.35, 2.3, WOODY); scrub('ScrubB', 8, 1.0, 1.9, SILVER)
oats('Oats', 2, 12, 9, .75); oats('Grass', 5, 15, 0, .8); agave('Agave', 3); wrack('Wrack', 4); rock('RockA', 1, .8, .55); rock('RockB', 5, .42, .7); driftwood('Driftwood', 3); pencils('Pencils', 6)
palmetto('Palmetto', 4); sabal('Sabal', 6, 6.2); buttonwood('Buttonwood', 3); vine('Vine', 8); shop(); dock()
bpy.ops.wm.save_as_mainfile(filepath=ROOT + '/assets/shoreline.blend')
bpy.ops.export_scene.gltf(filepath=ROOT + '/assets/shoreline.glb', export_format='GLB', export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_materials='EXPORT', export_normals=True, export_texcoords=True)
import sys; sys.path.insert(0, ROOT + '/tools'); from shrink_glb import shrink; shrink(ROOT + '/assets/shoreline.glb')
