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

def crown(b, R, lobes, n, size, tile, H, tint=(1, 1, 1), bend=.12, core=.55, keep=.62, low=-.45, flex=.16):
    """covers lumpy lobes with leaf cards; deep and low ones are darker, like the shade inside a real tree"""
    cen = Vector((0, 0, H * .35)); tot = sum(s.x * s.x for _, s in lobes)
    for c, s in lobes: b.blob(c + Z * s.z * .12, s * core, None, 4, 6, .06, lambda n: (.014, .027, .008), RAG)
    for c, s in lobes:
        for i in range(max(3, round(n * s.x * s.x / tot))):
            for _ in range(12):
                u = R.uniform(low, 1); a = R.random() * 6.283; q = math.sqrt(1 - u * u); d = Vector((q * math.cos(a), q * math.sin(a), u)); v3 = c + Vector((d.x * s.x, d.y * s.y, d.z * s.z)); bump = noise.noise(v3 * 1.15 + Vector((H * 9, 0, 0))) + .6 * noise.noise(v3 * 2.6); k = R.uniform(.70, .98) * (1 + max(-.30, min(.13, .30 * bump))) + (.07 * R.random() ** 2 if u > .2 else 0); k = min(k, 1.02 - .16 * max(0, u)); p = c + Vector((d.x * s.x, d.y * s.y, d.z * s.z)) * k
                deep = min([((p - c2).x / s2.x) ** 2 + ((p - c2).y / s2.y) ** 2 + ((p - c2).z / s2.z) ** 2 for c2, s2 in lobes if c2 is not c] + [1.])
                if deep > keep and p.z > .15: break
            else: continue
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
    N = 28
    for i in range(N):
        k = i / (N - 1); az = i * 2.39996 + R.uniform(-.2, .2); el = math.radians(82 - 118 * k ** .8 + R.uniform(-8, 8)); L = (2.9 + 1.5 * math.sin(math.pi * min(1, .22 + k * .75))) * R.uniform(.88, 1.1); dead = k > .90; dying = .80 < k <= .90 and R.random() < .35
        if dead: el = math.radians(-62 + R.uniform(-9, 9)); L *= .8
        out = Vector((math.cos(az), math.sin(az), 0)); side0 = Vector((-out.y, out.x, 0)); p = top + Z * .25 + out * .10; ang = el; pts, dirs = [], []; seg = 7 if low else 14; droop = math.radians(R.uniform(52, 92)) * (.25 if dead else 1); sw = R.uniform(-.25, .25)
        for j in range(seg):
            pts.append(p.copy()); d = (out * math.cos(ang) + Z * math.sin(ang) + side0 * sw * j / seg).normalized(); dirs.append(d); p = p + d * L / (seg - 1); ang = max(ang - droop / (seg - 1) * (.35 + 1.3 * j / seg), -1.45)
        green = (.27, .185, .085) if dead else mix((.20, .19, .05), (.25, .17, .06), R.random()) if dying else mix((.026, .058, .016), (.050, .088, .022), R.random()); shade = 1 - .35 * k; hang = .35 + .55 * k + R.uniform(-.1, .15)
        if low:                                                             # far away: two drooping strips with the frond picture
            tint = (1., .50, .75) if dead else (1., .72, .6) if dying else (.62, .72, .74); tint = tuple(t * shade for t in tint)
            for sg in (-1, 1):
                rows = []
                for j in range(seg):
                    t = j / (seg - 1); up = dirs[j].cross(side0); up = -up if up.z < 0 else up; w = .50; s2 = (side0 * sg * math.cos(hang) - Z * math.sin(hang)).normalized(); n = (up + Z * .4 + s2 * .2)
                    rows.append((b.vert(pts[j], n, tint, .15 + .85 * t * t, (.002 + .742 * t, .125)), b.vert(pts[j] + s2 * w, n, tint, .3 + .85 * t * t, (.002 + .742 * t, .125 + sg * .117))))
                for a, c in zip(rows, rows[1:]): b.f.append((a[0], c[0], c[1], a[1]))
            continue
        b.tube(pts, lambda t: .034 * (1 - t) ** .8 + .006, mix(green, (.33, .29, .09), .6), 5, lambda t: .15 + .85 * t * t, uv=LEAF)
        n = 74
        for j in range(n):
            t = .10 + .895 * (j + .5) / n; x = t * (seg - 1); a0 = min(int(x), seg - 2); q = pts[a0].lerp(pts[a0 + 1], x - a0); d = dirs[a0].lerp(dirs[a0 + 1], x - a0).normalized(); up = d.cross(side0); up = -up if up.z < 0 else up; ll0 = .86 * math.sin(math.pi * min(1, t * .80 + .17)) ** .55; wd = .021 * (1.15 - .4 * t)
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
def mangrove(name, seed, H, W, nl=11):
    R = random.Random(seed); lobes = []
    for i in range(nl):
        a = i * 2.39996 + R.uniform(-.35, .35); r = W * .62 * math.sqrt((i + .15) / nl); s = R.uniform(.62, 1.25) * W * .30; z = H * (.66 - .32 * (r / (W * .62)) ** 2 + R.uniform(-.10, .13)); lobes.append((Vector((math.cos(a) * r, math.sin(a) * r, z)), Vector((s, s * R.uniform(.8, 1.2), s * R.uniform(.75, 1.05)))))
    for i in range(6): a = i * 1.05 + R.uniform(-.3, .3); s = W * R.uniform(.13, .19); lobes.append((Vector((math.cos(a) * W * .62, math.sin(a) * W * .62, H * R.uniform(.20, .30))), Vector((s, s, s * .9))))     # low skirts over the roots
    for suf, n, size, tile, bend in (('', 1150, .92, TREE, .14), ('_Far', 330, 1.45, TREE, .12), ('_Dist', 120, 2.2, lambda i: TREE(i) if i < 2 else MASS(i), 0)):
        b = Build(); crown(b, random.Random(seed + 1), lobes, n, size, tile, H * 1.02, (.80, .90, .78), bend, .50 if not suf else .62)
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
    for suf, n, size in (('', 420, 1.05), ('_Far', 120, 1.6)):
        b = Build(); crown(b, random.Random(seed + 1), lobes, n, size, GRAPE, H, (1, 1, 1), .10, .5, flex=.10)
        if not suf:
            for i in range(7):
                a = i * .9 + R.random(); p = Vector((math.cos(a) * .25, math.sin(a) * .25, -.1)); e = lobes[i][0]; b.tube([p, p.lerp(e, .3) + Vector((math.cos(a), math.sin(a), 0)) * .35, p.lerp(e, .7) + rvec(R, .2), e], lambda t: .085 - .055 * t, (.24, .19, .145), 7, uv=WOOD)
        b.done(name + suf)
def scrub(name, seed, H, W, tile):
    R = random.Random(seed); lobes = [(Vector((math.cos(i * 2.4) * W * .34 * (i > 0), math.sin(i * 2.4) * W * .34 * (i > 0), H * R.uniform(.38, .5))), Vector((W * .36, W * .36, H * .5)) * R.uniform(.85, 1.15)) for i in range(5)]
    for suf, n, size in (('', 150, .72), ('_Far', 42, 1.15)): b = Build(); crown(b, random.Random(seed + 1), lobes, n, size, tile, H * .9, (1, 1, 1), .10, .42, low=-.75); b.done(name + suf)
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
def driftwood(name, seed):
    R = random.Random(seed); b = Build(); c = (.40, .37, .325); P = [Vector((x, .22 * math.sin(x * 1.3 + 1), .15 + .07 * math.sin(x * 2.1))) for x in (i * .28 - 1.7 for i in range(14))]; b.tube(P, lambda t: .17 * (1 - .6 * t) + .05 * math.exp(-t * 12), c, 10, cap=True, uv=WOOD)
    for i, l in ((3, .9), (6, 1.25), (8, .7), (10, .8), (0, .5), (1, .45)): a = R.uniform(-1, 1); d = Vector((.45 if i > 1 else -.8, math.sin(a * 2.6), .55 + .4 * R.random())).normalized(); q = P[i]; b.tube([q, q + d * l * .5 + rvec(R, .06), q + d * l + Vector((.12, 0, .06))], lambda t: .06 * (1 - .82 * t), mix(c, (.46, .43, .38), R.random()), 6, uv=WOOD)
    b.done(name)
def pencils(name, seed):                                                      # breathing roots of black mangrove sticking out of the mud
    R = random.Random(seed); b = Build()
    for i in range(110): a = R.random() * 6.283; r = 1.5 * math.sqrt(R.random()); p = Vector((math.cos(a) * r, math.sin(a) * r, -.15)); h = R.uniform(.25, .46); b.tube([p, p + Vector((R.uniform(-.03, .03), R.uniform(-.03, .03), h))], lambda t: .011 * (1 - .45 * t), lambda t, i: mix((.05, .042, .03), (.25, .215, .17), t), 4, uv=WOOD)
    b.done(name)

# ------------------------------------------------------------ chickee: the open palm-thatch hut of South Florida, on cypress logs
def chickee():
    R = random.Random(12); b = Build(); LX, LY, EV, RG = 2.6, 1.9, 2.35, 4.1; log = (.27, .22, .165)
    for x in (-LX, 0, LX):
        for y in (-LY, LY): b.tube([Vector((x + R.uniform(-.04, .04), y, -.6)), Vector((x + R.uniform(-.05, .05), y + R.uniform(-.04, .04), 1.)), Vector((x, y, EV + .1))], lambda t: .115 - .02 * t, log, 12, cap=True, uv=WOOD)
        b.tube([Vector((x, 0, EV)), Vector((x, 0, RG - .1))], .06, log, 8, uv=WOOD); b.tube([Vector((x, -LY - .1, EV)), Vector((x, LY + .1, EV))], .075, log, 8, uv=WOOD)
    for y in (-LY, LY): b.tube([Vector((-LX - .5, y, EV + .08)), Vector((LX + .5, y, EV + .08))], .075, log, 9, uv=WOOD)
    b.tube([Vector((-LX - .5, 0, RG - .1)), Vector((LX + .5, 0, RG - .1))], .07, log, 9, uv=WOOD)
    ex, ey, ez = LX + .85, LY + .75, EV - .28
    for sg in (-1, 1):
        for i in range(9): x = -LX - .4 + i * (2 * LX + .8) / 8; b.tube([Vector((x, 0, RG - .14)), Vector((x, sg * (ey - .1), ez - .02))], .032, log, 5, uv=WOOD)
        n = Vector((0, sg * (RG - ez), ey)).normalized(); q = [b.vert(p, n, (.05, .038, .024), 0, LEAF) for p in (Vector((-ex + .15, 0, RG)), Vector((ex - .15, 0, RG)), Vector((ex - .1, sg * ey, ez)), Vector((-ex + .1, sg * ey, ez)))]; b.f.append(tuple(q))
        for r in range(13):                                                     # overlapping rows of thatch, bottom row first
            t = 1.0 - r / 12.6; w = .95
            for i in range(11): x = -ex + (i + R.uniform(.2, .8)) * 2 * ex / 11; p = Vector((x, sg * ey * t, RG + (ez - RG) * t)) + n * .03; dn = Vector((R.uniform(-.12, .12), sg * ey, ez - RG)).normalized(); g = R.uniform(.60, .95) * (.82 + .18 * (r % 2)); card(b, p - dn * .50 + n * .05, n + rvec(R, .07) - dn * .10, dn, w * R.uniform(1., 1.25), R.uniform(.78, .95), (3, 2), (g * .62, g * .57, g * .86), .04, n + Z * .3, 0, R.random() < .5, True, (g * .34, g * .31, g * .45), (.22, .78, .04, .96))
    for i in range(26): x = -ex + (i + .5) * 2 * ex / 26; f = R.choice((-1, 1)); card(b, Vector((x, 0, RG + .16)), Vector((R.uniform(-.2, .2), f, .5)), Vector((R.uniform(-.2, .2), f * .7, -.6)), .95, .7, (3, 2), (.44, .41, .60), .05, Z, 0, False, True, (.26, .24, .34), (.22, .78, .04, .96))
    gy = (.34, .315, .28)                                                      # picnic table underneath
    for i in range(5): b.box((-.95, -.37 + i * .152, .74), (.95, -.37 + i * .152 + .14, .78), mix(gy, (.24, .21, .18), R.random()))
    for s in (-1, 1):
        for i in range(2): b.box((-.95, s * .62 + (i - 1) * .15, .43), (.95, s * .62 + (i - 1) * .15 + .14, .47), mix(gy, (.24, .21, .18), R.random()))
        x = s * .68; b.box((x - .03, -.72, .36), (x + .03, .72, .43), gy); b.box((x - .03, -.36, .66), (x + .03, .36, .74), gy)
        for y in (-1, 1): b.tube([Vector((x, y * .58, 0)), Vector((x, y * .24, .70))], .045, gy, 4, uv=WOOD)
    b.done('Chickee')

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
    b.done('Dock')

palm('PalmA', 1, 8.6, 3.0); palm('PalmA_Far', 1, 8.6, 3.0, True); palm('PalmB', 7, 5.6, 1.6); palm('PalmB_Far', 7, 5.6, 1.6, True); palm('PalmC', 4, 10.6, 2.0); palm('PalmC_Far', 4, 10.6, 2.0, True)
mangrove('MangroveA', 3, 4.8, 5.0); mangrove('MangroveB', 9, 3.6, 4.6, 9); mangrove('MangroveC', 5, 6.4, 5.6, 13)
grape('Grape', 6, 2.7, 3.6); scrub('ScrubA', 2, 1.35, 2.3, WOODY); scrub('ScrubB', 8, 1.0, 1.9, SILVER)
oats('Oats', 2, 12, 9, .75); oats('Grass', 5, 15, 0, .8); agave('Agave', 3); wrack('Wrack', 4); rock('RockA', 1, .8, .55); rock('RockB', 5, .42, .7); driftwood('Driftwood', 3); pencils('Pencils', 6)
chickee(); dock()
bpy.ops.wm.save_as_mainfile(filepath=ROOT + '/assets/shoreline.blend')
bpy.ops.export_scene.gltf(filepath=ROOT + '/assets/shoreline.glb', export_format='GLB', export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_materials='EXPORT', export_normals=True, export_texcoords=True)
