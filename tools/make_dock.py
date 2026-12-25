"""Builds the dock and exports assets/dock.glb (+ dock.blend). Shorter than the first one: 18 m, ending where the water is 1.4 m deep.
Run:  Blender --background --factory-startup --python tools/make_dock.py      (after tools/make_dock_wood.py, which paints the wood)
Modelled from photos of old docks in the Keys and Everglades: round pilings taller than the deck, double crossbeams bolted to them, uneven gray boards, barnacles at the waterline.
x = metres out from the beach, y = across, z = up from the water. The same sizes stand in DOCK in src/shore.js.
UV: 100+ = a place on the wood sheet (2 m wide and tall), 0 = no picture. Vertex color = color, or on wood a third of the tint (the file can't hold more than 1); alpha = how shiny (metal).
"""
import bpy, math, os, random, sys
from mathutils import Vector, noise
ROOT = globals().get('ROOT') or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT + '/tools'); from sign_fonts import font
LEN, T0, WID, TW, DECK, TH = 18., 14., 1.9, 7.4, 1.15, .038
seabed = lambda x: -.12 * max(0, x - 4) + .1 if x < 14 else -1.1 - .08 * (x - 14)
R = random.Random(12); V = Vector; mix = lambda a, b, t: tuple(p + (q - p) * t for p, q in zip(a, b)); Z = V((0, 0, 1)); W = 100.
METAL, ALU, RUST = (.42, .43, .43, .55), (.62, .63, .64, .6), (.16, .075, .035, .05)
class Build:
    def __init__(s): s.v, s.n, s.c, s.u, s.f = [], [], [], [], []
    def vert(s, p, n, c, uv=(0, 0)): s.v.append(V(p)); s.n.append(V(n).normalized()); k = 3 if uv[0] > 50 else 1; s.c.append((c[0] / k, c[1] / k, c[2] / k, c[3] if len(c) == 4 else 0.)); s.u.append((uv[0], 1 - uv[1])); return len(s.v) - 1
    def quad(s, P, N, C, U):
        i = [s.vert(p, n, c, u) for p, n, c, u in zip(P, N, C, U)]; a = (V(P[1]) - V(P[0])).cross(V(P[2]) - V(P[0])); s.f.append(tuple(i if a.dot(sum((V(n) for n in N), V())) > 0 else i[::-1]))
    def tube(s, pts, rad, col, seg=8, cap=False, uv=(0, 0)):
        pts = [V(p) for p in pts]; m = len(pts); side = V((1, 0, 0)); rows = []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, m - 1)] - pts[max(i - 1, 0)]).normalized(); side = side - d * side.dot(d); side = side.normalized() if side.length > 1e-4 else d.orthogonal().normalized(); up = d.cross(side); r = rad(i / (m - 1)) if callable(rad) else rad
            rows.append([s.vert(p + (side * math.cos(a) + up * math.sin(a)) * r, side * math.cos(a) + up * math.sin(a), col(i, k) if callable(col) else col, uv) for k, a in ((k, 6.28319 * k / seg) for k in range(seg))])
        for a, b in zip(rows, rows[1:]):
            for k in range(seg): s.f.append((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
        if cap:
            for row, d in ((rows[-1], pts[-1] - pts[-2]), (rows[0][::-1], pts[0] - pts[1])): s.f.append(tuple(s.vert(s.v[i], d, tuple(s.c[i]), uv) for i in row))
    def plank(s, a, b, up, w, t, tint=(1, 1, 1), wear=.006, row=None, under=.62):
        """one piece of sawn wood from a to b (the middle of it). w = width, t = thickness along up. Its edges are worn round"""
        a, b, up = V(a), V(b), V(up).normalized(); d = (b - a).normalized(); up = (up - d * up.dot(d)).normalized(); sd = d.cross(up); L = (b - a).length; o = R.random() * 2; e = min(wear, t * .3); fl = R.random() < .5
        def face(n, across, half, dist, size, chamfers):
            r = R.randrange(8) if row is None else row; big = size > .15; v0 = .5 + R.uniform(0, max(0, .75 - size)) / 2 if big else r * .0625; k = .5 if big else min(.0625 / max(size, .06), .5); at = lambda q: v0 + ((size - q) if fl else q) * k      # q: metres across this face
            sh = lambda n: tuple(x * (under if n.z < -.5 else 1) for x in tint)
            def strip(q0, p0, n0, q1, p1, n1): s.quad([a + p0, b + p0, b + p1, a + p1], [n0, n0, n1, n1], [sh(n0), sh(n0), sh(n1), sh(n1)], [(W + o / 2, at(q0)), (W + (o + L) / 2, at(q0)), (W + (o + L) / 2, at(q1)), (W + o / 2, at(q1))])
            lo, hi = across * -(half - e) + n * dist, across * (half - e) + n * dist; strip(e, lo, n, size - e, hi, n)
            if chamfers: strip(0, across * -half + n * (dist - e), -across, e, lo, n); strip(size - e, hi, n, size, across * half + n * (dist - e), across)
        face(up, sd, w / 2, t / 2, w, True); face(-up, sd, w / 2, t / 2, w, True)
        for g in (1, -1):      # the narrow sides, without the worn part
            n = sd * g; r = R.randrange(8); h = t / 2 - e; c = tuple(x * .82 for x in tint); s.quad([a + n * w / 2 - up * h, b + n * w / 2 - up * h, b + n * w / 2 + up * h, a + n * w / 2 + up * h], [n] * 4, [c] * 4, [(W + o / 2, r * .0625 + .012), (W + (o + L) / 2, r * .0625 + .012), (W + (o + L) / 2, r * .0625 + .012 + min(t * .5, .04)), (W + o / 2, r * .0625 + .012 + min(t * .5, .04))])
        for p, n in ((a, -d), (b, d)):      # cut ends show the yearly rings
            k = R.randrange(4, 8); cor = [(-w / 2, -t / 2 + e), (-w / 2 + e, -t / 2), (w / 2 - e, -t / 2), (w / 2, -t / 2 + e), (w / 2, t / 2 - e), (w / 2 - e, t / 2), (-w / 2 + e, t / 2), (-w / 2, t / 2 - e)]; m = max(w, t, .14); h = R.uniform(0, 1 - t / m) if t < m else 0
            i = [s.vert(p + sd * x + up * y, n, tint, (W + (k + .04 + .92 * (x + w / 2) / m) * .125, .875 + (.04 + .92 * (h + (y + t / 2) / m)) * .125)) for x, y in cor]; q = (s.v[i[1]] - s.v[i[0]]).cross(s.v[i[2]] - s.v[i[0]]); s.f.append(tuple(i if q.dot(n) > 0 else i[::-1]))
    def nail(s, x, y, z):
        c = R.choice([(.13, .125, .12, .12), (.085, .07, .06, .05), (.10, .055, .032, 0.), (.17, .165, .16, .15)]); r = .0058; h = R.choice([.0012, .0016, .0035]); m = s.vert((x, y, z + h + .001), Z, c); q = [s.vert((x + math.cos(k * 1.0472) * r, y + math.sin(k * 1.0472) * r, z + h * .35), (math.cos(k * 1.0472) * .6, math.sin(k * 1.0472) * .6, 1), c) for k in range(6)]
        for k in range(6): s.f.append((m, q[k], q[(k + 1) % 6]))
    def bolt(s, p, d): p, d = V(p), V(d); s.tube([p, p + d * .006], .030, mix(METAL, RUST, R.random() * .7), 10, True); s.tube([p, p + d * .024], .016, mix(METAL, RUST, R.random()), 6, True)
    def piling(s, x, y, top, wet=True, cap=False, r=.128):
        """a round treated log, a little crooked, thinner towards the top, with an uneven sawn top"""
        lo = seabed(x) - .6; lx, ly = R.uniform(-.045, .045), R.uniform(-.045, .045); H = top - lo; n = 9; seg = 16; o, tu, sh = R.random() * 2, R.random() * 6.28, R.uniform(.80, 1.08); rows = []; f = V((R.random() * 90, R.random() * 90, 0)); green = R.uniform(.0, .5)
        for i in range(n + 1):
            t = i / n; z = lo + (H - .012) * t; c = V((x + lx * (z - DECK) / 2, y + ly * (z - DECK) / 2, z)); row = []
            for k in range(seg + 1):
                a = 6.28319 * k / seg; g = V((math.cos(a), math.sin(a), 0)); q = (r * (1.07 - .13 * t)) * (1 + .035 * noise.noise(g * 1.3 + f + V((0, 0, z * .5)))); row.append(s.vert(c + g * q, g, mix((sh, sh * .98, sh * .94), (sh * .80, sh * .92, sh * .72), green), (W + (o + z) / 2, .5 + .375 * k / seg)))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            for k in range(seg): s.f.append((a[k], a[k + 1], b[k + 1], b[k]))
        T = rows[-1]; c = sum((s.v[i] for i in T[:-1]), V()) / seg; k0 = R.randrange(4); til = V((R.uniform(-.05, .05), R.uniform(-.05, .05), 0)); up = lambda p, e: p + V((0, 0, .012 * e + (p - c).dot(til)))
        ring = [s.vert(up(c + (s.v[i] - c) * .92, 1), Z + s.n[i] * .25, (sh * 1.05,) * 3, (W + (k0 + .5 + .46 * math.cos(6.28319 * k / seg)) * .125, .875 + (.5 + .46 * math.sin(6.28319 * k / seg)) * .125)) for k, i in enumerate(T)]
        for k in range(seg): s.f.append((T[k], T[k + 1], ring[k + 1], ring[k]))
        s.f.append(tuple(ring[:-1]))
        if cap: s.tube([c + V((0, 0, -.05)), c + V((0, 0, .015)), c + V((0, 0, .03)), c + V((0, 0, .16))], lambda t: .134 if t < .5 else .137 if t < .8 else .01, (.66, .66, .63, .08), 16)      # white cone that keeps pelicans off
        if wet:
            s = fine
            for _ in range(40):
                a = R.random() * 6.28; z = R.triangular(-.42, .27, .02); g = V((math.cos(a), math.sin(a), 0)); p = V((x + lx * (z - DECK) / 2, y + ly * (z - DECK) / 2, z)) + g * r * 1.01; q = R.uniform(.009, .021); sd = V((-g.y, g.x, 0)); d = (g + V((0, 0, R.uniform(-.1, .5)))).normalized(); w = R.uniform(.55, 1); col = mix((.17, .165, .14), (.46, .45, .41), w)
                lo5 = [s.vert(p + (sd * math.cos(b) + Z * math.sin(b)) * q, sd * math.cos(b) + Z * math.sin(b) + g * .4, tuple(v * .55 for v in col)) for b in (j * 1.2566 for j in range(5))]; hi5 = [s.vert(p + d * q * 1.1 + (sd * math.cos(b) + Z * math.sin(b)) * q * .42, sd * math.cos(b) + Z * math.sin(b) + g * .8, col) for b in (j * 1.2566 for j in range(5))]
                for j in range(5): s.f.append((lo5[j], lo5[(j + 1) % 5], hi5[(j + 1) % 5], hi5[j]))
                s.f.append(tuple(s.vert(s.v[i], g, (.03, .028, .024)) for i in hi5))
        return V((x, y, top))
    def rope(s, pts, r=.012): s.tube(pts, r, lambda i, k: (.50, .43, .30) if (i + k) % 3 else (.27, .22, .14), 6)
    def done(s, name):
        for o in [o for o in bpy.data.objects if o.name == name]: bpy.data.objects.remove(o)
        me = bpy.data.meshes.new(name); me.from_pydata(s.v, [], s.f); me.materials.append(material()); at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', [x for c in s.c for x in c]); me.color_attributes.active_color = at; me.color_attributes.render_color_index = 0
        ul = me.uv_layers.new(name='UV'); ul.data.foreach_set('uv', [x for l in me.loops for x in s.u[l.vertex_index]])
        for p in me.polygons: p.use_smooth = True
        me.normals_split_custom_set_from_vertices(s.n); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); me.calc_loop_triangles(); print('MODEL', name, len(me.loop_triangles), 'triangles'); return ob
WOODMAT = None
def material():
    global WOODMAT
    if WOODMAT: return WOODMAT
    m = bpy.data.materials.get('DockWood')
    if m: bpy.data.materials.remove(m)
    m = bpy.data.materials.new('DockWood'); m.use_nodes = True; t = m.node_tree; N, L = t.nodes, t.links; b = next(n for n in N if n.type == 'BSDF_PRINCIPLED'); img = N.new('ShaderNodeTexImage'); img.image = bpy.data.images.load(ROOT + '/assets/dock_wood.jpg', check_existing=True); img.image.reload(); nr = N.new('ShaderNodeTexImage'); nr.image = bpy.data.images.load(ROOT + '/assets/dock_wood_n.jpg', check_existing=True); nr.image.reload(); nr.image.colorspace_settings.name = 'Non-Color'
    u = N.new('ShaderNodeUVMap'); x = N.new('ShaderNodeSeparateXYZ'); g = N.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = 50; c = N.new('ShaderNodeVertexColor'); c.layer_name = 'Col'; w = N.new('ShaderNodeMix'); w.data_type = 'RGBA'; w.inputs[6].default_value = (1, 1, 1, 1); k = N.new('ShaderNodeMix'); k.data_type = 'RGBA'; k.blend_type = 'MULTIPLY'; k.inputs[0].default_value = 1
    L.new(u.outputs[0], x.inputs[0]); L.new(x.outputs[0], g.inputs[0]); L.new(g.outputs[0], w.inputs[0]); L.new(img.outputs[0], w.inputs[7]); L.new(c.outputs[0], k.inputs[6]); x3 = N.new('ShaderNodeVectorMath'); x3.operation = 'SCALE'; x3.inputs['Scale'].default_value = 3; L.new(img.outputs[0], x3.inputs[0]); L.new(x3.outputs[0], w.inputs[7]); L.new(w.outputs[2], k.inputs[7]); L.new(k.outputs[2], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .85
    nm = N.new('ShaderNodeNormalMap'); nm.inputs[0].default_value = .8; L.new(g.outputs[0], nm.inputs[0]); L.new(nr.outputs[0], nm.inputs[1]); L.new(nm.outputs[0], b.inputs['Normal']); WOODMAT = m; return m
b, fine = Build(), Build(); H = TW / 2; YP = WID / 2 + .135
def tint():
    q = R.random(); g = R.uniform(.80, 1.16); return (g * 1.18, g * 1.02, g * .78) if q < .06 else (g * 1.04, g, g * .92) if q < .35 else (g, g * .995, g * .98)     # now and then a newer, yellower board
def deck(x0, x1, joists, y0, y1, split=False):
    x, i = x0, 0
    while x < x1 - .1:
        w = .139; X = x + w / 2; z = DECK - TH / 2 + R.uniform(-.003, .003); cut = [(y0, y1)] if not split else [(y0, joists[5 if i % 2 else 8]), (joists[5 if i % 2 else 8], y1)]
        for a, c in cut:
            e0, e1 = (R.uniform(0, .03) if a == y0 else -.002), (R.uniform(0, .03) if c == y1 else -.002); sk = R.uniform(-.004, .004); dz = R.uniform(-.003, .003); wz = R.uniform(-.018, .018); b.plank((X - sk, a - e0, z - dz), (X + sk, c + e1, z + dz), (wz, 0, 1), w - R.uniform(0, .004), TH, tint())
            for y in joists:
                if a - .01 < y < c + .01:
                    yy = min(max(y, a + .02), c - .02); t = (yy - a) / (c - a); top = z + TH / 2 - dz + 2 * dz * t
                    for dx in (-.045, .045): fine.nail(X + dx + R.uniform(-.008, .008), yy + R.uniform(-.008, .008), top - wz * dx)
        x += w + .0085; i += 1
WJ = [-.88, 0, .88]; HJ = [-3.62 + i * .6033 for i in range(13)]; dark = (.62, .60, .56)
deck(-1.5, T0, WJ, -WID / 2, WID / 2); deck(T0, LEN - .02, HJ, -H, H, True)
for y in WJ: b.plank((-1.5, y, DECK - TH - .095), (6.2, y, DECK - TH - .095), Z, .042, .19, dark); b.plank((6.2, y, DECK - TH - .095), (T0 + .1, y, DECK - TH - .095), Z, .042, .19, dark)
for y in HJ: b.plank((T0 + .05, y, DECK - TH - .095), (LEN - .06, y, DECK - TH - .095), Z, .042, .19, dark)
zc = DECK - TH - .19 - .115
def bent(x, ys, y0, y1, tops, caps=()):
    for g in (-1, 1): b.plank((x + g * .152, y0, zc), (x + g * .152, y1, zc), Z, .045, .23, tuple(v * R.uniform(.9, 1.1) for v in dark))
    for i, (y, t) in enumerate(zip(ys, tops)):
        b.piling(x, y, t, x > 5, i in caps)
        for g in (-1, 1):
            for q in (-.055, .055): fine.bolt((x + g * .175, y + q * .6, zc + q), (g, 0, 0))
for i, x in enumerate((.5, 3.2, 5.9, 8.6, 11.3)): b_ = R.uniform; tall = i != 0; bent(x, (-YP, YP), -YP - .16, YP + .16, [DECK + (b_(.75, 1.0) if tall else b_(.30, .38)) for _ in (0, 1)])
bent(T0 + .22, (-H + .25, -1.25, 1.25, H - .25), -H, H, [zc + .10] * 4); bent(LEN + .115, (-H + .2, -1.3, 1.3, H - .2), -H + .02, H - .02, [DECK + R.uniform(.85, 1.1), DECK + .12, DECK + .14, DECK + R.uniform(.85, 1.1)], (0, 3))
for g in (-1, 1): b.plank((T0, g * (H + .008), DECK - .135), (LEN - .05, g * (H + .008), DECK - .135), Z, .040, .235, (.86, .84, .80))      # skirt boards round the end
b.plank((T0 - .012, -H, DECK - .135), (T0 - .012, -WID / 2 - .02, DECK - .135), Z, .038, .235, (.86, .84, .80)); b.plank((T0 - .012, WID / 2 + .02, DECK - .135), (T0 - .012, H, DECK - .135), Z, .038, .235, (.86, .84, .80))
for g in (-1, 1): b.plank((T0 + .3, g * 3.45, -.55), (LEN + .1, g * 3.45, .62), Z, .042, .14, (.55, .54, .48)); fine.bolt((LEN - .15, g * 3.475, .53), (0, g, 0))      # slanted braces
# ---- things on the dock
b.plank((LEN - .035, -H, DECK - .118), (LEN - .035, H, DECK - .118), Z, .034, .16, (.86, .84, .80))
def cleat(x, y, turn=0):
    c, s = math.cos(turn), math.sin(turn); P = lambda q, z: (x - q * s, y + q * c, DECK + z)
    for q in (-.05, .05): b.tube([P(q, 0), P(q, .012), P(q, .055)], lambda t: .034 if t < .3 else .016, METAL, 8)
    b.tube([P(q, .055 + .018 * abs(q) / .15) for q in (-.15, -.11, -.05, .05, .11, .15)], lambda t: .010 + .010 * math.sin(math.pi * min(max(t, .08), .92)), METAL, 8, True)
for y in (-2.45, 0, 2.45): cleat(LEN - .16, y)
for g in (-1, 1): cleat(16, g * (H - .13), math.pi / 2)
for x, y in ((LEN - .75, .75), (T0 + 1.65, -H + .55)): b.rope([(x + math.cos(a) * (.235 - .0102 * a), y + math.sin(a) * (.235 - .0102 * a), DECK + .014 + .002 * math.sin(a * 3)) for a in (i * .38 for i in range(52))])
for g in (-1, 1):                                                               # lines on the tall corner pilings
    X, Y = LEN + .115, g * (H - .2); b.rope([(X + math.cos(a) * .136, Y + math.sin(a) * .136, DECK + .45 + .0075 * a) for a in (i * .45 for i in range(56))]); b.rope([(X - .13, Y - g * .02, DECK + .46), (X - .22, Y - g * .06, DECK + .25), (X - .30, Y - g * .12, DECK + .06), (X - .40, Y - g * .22, DECK + .014), (X - .62, Y - g * .36, DECK + .014), (X - .80, Y - g * .30, DECK + .014)])
lx = 15.6
for g in (-.21, .21): b.tube([(lx + g, H + .10, -1.0), (lx + g, H + .10, DECK + .62), (lx + g, H + .06, DECK + .78), (lx + g, H - .06, DECK + .84), (lx + g, H - .20, DECK + .78), (lx + g, H - .25, DECK + .62), (lx + g, H - .25, DECK)], .019, ALU, 8)
for i in range(7): b.plank((lx - .20, H + .10, -.9 + i * .3), (lx + .20, H + .10, -.9 + i * .3), Z, .07, .022, (1.6, 1.6, 1.5))
P4 = (.80, .78, .73)
for x in (16.15, 17.4):                                                         # fish cleaning table
    for y in (-H + .13, -H + .62): b.plank((x, y, DECK), (x, y, DECK + .86), (1, 0, 0), .088, .088, P4)
    b.plank((x, -H + .08, DECK + .80), (x, -H + .67, DECK + .80), Z, .04, .09, P4)
for y in (-H + .175, -H + .585): b.plank((16.1, y, DECK + .24), (17.45, y, DECK + .24), Z, .14, .03, tint())
b.plank((16.05, -H + .13, DECK + .88), (17.5, -H + .13, DECK + .88), Z, .14, .035, tint()); b.plank((16.05, -H + .275, DECK + .88), (17.5, -H + .275, DECK + .88), Z, .14, .035, tint()); b.plank((16.05, -H + .42, DECK + .88), (17.5, -H + .42, DECK + .88), Z, .14, .035, tint()); b.plank((16.05, -H + .565, DECK + .88), (17.5, -H + .565, DECK + .88), Z, .14, .035, tint()); b.plank((16.05, -H + .05, DECK + .97), (17.5, -H + .05, DECK + .97), Z, .025, .20, tint())
def slab(lo, hi, c):
    lo, hi = V(lo), V(hi)
    for ax in range(3):
        for g in (0, 1):
            n = V((0, 0, 0)); n[ax] = 1 if g else -1; u, w = (ax + 1) % 3, (ax + 2) % 3; P = []
            for i, j in ((0, 0), (1, 0), (1, 1), (0, 1)): p = V((0, 0, 0)); p[ax] = (hi if g else lo)[ax]; p[u] = (hi if i else lo)[u]; p[w] = (hi if j else lo)[w]; P.append(p)
            b.quad(P, [n] * 4, [c] * 4, [(0, 0)] * 4)
slab((16.35, -H + .20, DECK + .898), (16.95, -H + .55, DECK + .920), (.62, .61, .55, .10)); b.tube([(17.2, -H + .10, DECK), (17.2, -H + .10, DECK + 1.20), (17.2, -H + .14, DECK + 1.29), (17.2, -H + .22, DECK + 1.32), (17.2, -H + .30, DECK + 1.28), (17.2, -H + .32, DECK + 1.20)], .013, METAL, 8)
b.tube([(16.6, -H + .40, DECK + .932), (16.72, -H + .36, DECK + .932)], .011, (.06, .05, .045), 6, True); slab((16.72, -H + .345, DECK + .930), (16.90, -H + .372, DECK + .933), ALU)      # fillet knife
b.tube([(15.78, -H + .42, DECK), (15.78, -H + .42, DECK + .35), (15.78, -H + .42, DECK + .36)], lambda t: .125 + .022 * t, (.70, .69, .63, .08), 18); b.tube([(15.78, -H + .42, DECK + .02), (15.78, -H + .42, DECK + .022)], .12, (.30, .29, .26), 18, True)
for y in (1.5, 3.1):                                                            # bench
    for x in (14.42, 14.72): b.plank((x, y, DECK), (x, y, DECK + .40), (0, 1, 0), .088, .06, P4)
    b.plank((14.36, y, DECK + .36), (14.78, y, DECK + .36), Z, .04, .09, P4)
for x in (14.42, 14.57, 14.72): b.plank((x, 1.3, DECK + .425), (x, 3.3, DECK + .425), Z, .14, .038, tint())
b.plank((14.35, -H + .35, DECK), (14.35, -H + .35, DECK + 2.15), (1, 0, 0), .10, .10, P4)      # lamp post: a brass-colored dock lamp with a cage
q = V((14.35, -H + .35, DECK + 2.15)); b.tube([q, q + Z * .05], .07, (.20, .16, .10, .4), 12, True); b.tube([q + Z * .05, q + Z * .12, q + Z * .22, q + Z * .27], lambda t: (.062, .068, .06, .03)[round(t * 3)], (.80, .74, .55, .6), 12); b.tube([q + Z * .25, q + Z * .27, q + Z * .33], lambda t: (.13, .125, .02)[round(t * 2)], (.13, .22, .20, .3), 14)
for k in range(4): a = k * 1.5708 + .4; b.tube([q + V((math.cos(a) * .072, math.sin(a) * .072, .05)), q + V((math.cos(a) * .078, math.sin(a) * .078, .26))], .005, (.20, .16, .10, .4), 5)
px, py = 17.62, 2.1                                                             # weigh station
for y in (py - .7, py + .7): b.plank((px, y, DECK), (px, y, DECK + 2.32), (1, 0, 0), .10, .10, P4)
b.plank((px, py - .95, DECK + 2.40), (px, py + .95, DECK + 2.40), Z, .10, .15, P4); b.plank((px, py - .8, DECK + 2.63), (px, py + .8, DECK + 2.63), Z, .035, .30, (.16, .62, .78))
b.tube([(px, py, DECK + 2.32), (px, py, DECK + 2.10)], .006, METAL, 5); b.tube([(px - .035, py, DECK + 1.97), (px + .035, py, DECK + 1.97)], .14, (.70, .68, .60, .25), 20, True); b.tube([(px - .04, py, DECK + 1.97), (px + .04, py, DECK + 1.97)], .012, METAL, 8, True); b.tube([(px, py, DECK + 1.84), (px, py + .01, DECK + 1.66), (px, py + .03, DECK + 1.59), (px, py + .065, DECK + 1.58), (px, py + .08, DECK + 1.63)], .008, METAL, 6)
for g in (-1, 1): slab((px + g * .036 - .002, py - .004, DECK + 1.965), (px + g * .036 + .002, py + .004, DECK + 2.08), (.5, .03, .02))
def words(text, at, size, col, right, up, deep=.004, kind='brush'):
    cu = bpy.data.curves.new('t', 'FONT'); cu.body = text; cu.font = font(kind); cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.extrude = deep; cu.resolution_u = 2; ob = bpy.data.objects.new('t', cu); bpy.context.scene.collection.objects.link(ob); me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob); right, up = V(right), V(up); out = right.cross(up); P = lambda v: right * v.x + up * v.y + out * v.z
    for f in me.polygons:
        if f.normal.z > .5: b.f.append(tuple(b.vert(V(at) + P(me.vertices[i].co), P(f.normal), col, (W + me.vertices[i].co.x / 2, .55 + me.vertices[i].co.y / 2)) for i in f.vertices))
for g in (1, -1): words('Weigh In', (px + g * .0185, py, DECK + 2.635), .40, (2.7, 2.6, 2.2), (0, g, 0), (0, 0, 1))
def trap(x, y, z, turn):                                                        # spiny lobster trap made of slats
    c, s = math.cos(turn), math.sin(turn); P = lambda p, q, h: (x + p * c - q * s, y + p * s + q * c, z + h)
    def slat(a, d, up, w, t): b.plank(P(*a), P(*d), up, w, t, tuple(v * R.uniform(.8, 1.05) for v in (.80, .72, .60)), .003)
    for i in range(5):
        h = .04 + i * .083
        for q in (-.29, .29): slat((-.40, q, h), (.40, q, h), Z, .018, .055)
        for q in (-.40, .40): slat((q, -.28, h), (q, .28, h), Z, .018, .055)
    for i in range(6): slat((-.41, -.25 + i * .1, .415), (.41, -.25 + i * .1, .415), Z, .065, .016)
for a in ((14.85, -2.45, DECK, .05), (14.88, -1.72, DECK, -.07), (14.86, -2.10, DECK + .425, .12)): trap(*a)
b.rope([(14.86 + math.cos(a) * (.16 - .006 * a), -2.10 + math.sin(a) * (.16 - .006 * a), DECK + .862 + .001 * a) for a in (i * .42 for i in range(40))], .009);
for y in (-2.35, .0, 2.35):                                                     # old tyres as bumpers, hung on rope
    b.tube([(LEN + .30, y + math.cos(a) * .22, DECK - .52 + math.sin(a) * .22) for a in (i * 6.28319 / 16 for i in range(19))], .078, (.030, .030, .032, .06), 8)
    for g in (-1, 1): b.rope([(LEN + .29, y + g * .10, DECK - .28), (LEN + .22, y + g * .11, DECK - .12), (LEN + .02, y + g * .12, DECK - .005), (LEN - .06, y + g * .12, DECK + .01)], .010)
ob = b.done('Dock'); small = fine.done('DockSmall')      # nails, bolts and barnacles: only drawn close by
if bpy.app.background:
    for o in list(bpy.data.objects):
        if o not in (ob, small): bpy.data.objects.remove(o)
    bpy.ops.wm.save_as_mainfile(filepath=ROOT + '/assets/dock.blend')
    bpy.ops.export_scene.gltf(filepath=ROOT + '/assets/dock.glb', export_format='GLB', export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_materials='EXPORT', export_image_format='NONE', export_normals=True, export_texcoords=True)
    from shrink_glb import shrink; shrink(ROOT + '/assets/dock.glb')
