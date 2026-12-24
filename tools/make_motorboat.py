"""Builds the motorboat and exports assets/motorboat.glb (+ .blend).

Run:  Blender --background --factory-startup --python tools/make_motorboat.py
Blender axes: +Y = bow, +Z = up.  In three.js that becomes -Z = bow, +Y = up.
Units are metres; z=0 is the bottom of the keel.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for o in list(bpy.data.objects): bpy.data.objects.remove(o)                # start clean, so it can also be run inside an open Blender window
for d in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.worlds, bpy.data.lights, bpy.data.cameras):
    for x in list(d): d.remove(x)
rad = math.radians
TOOLS = os.path.dirname(os.path.abspath(__file__))

# ---------------------------------------------------------------- materials
def mat(name, col, rough=.4, metal=0., coat=0., alpha=1.):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = .06
    b.inputs['Alpha'].default_value = alpha
    if alpha < 1: m.surface_render_method = 'BLENDED'
    m.diffuse_color = (*col, 1)
    return m
M = dict(
    navy=mat('HullNavy', (.012, .035, .095), .22, 0, 1), white=mat('GelcoatWhite', (.80, .80, .77), .28, 0, .8),
    red=mat('StripeRed', (.50, .03, .02), .3, 0, .8), deck=mat('Deck', (.70, .69, .65), .5),
    teak=mat('Teak', (.30, .15, .065), .6), teakd=mat('TeakSeam', (.025, .02, .018), .8),
    vinyl=mat('SeatCream', (.68, .60, .48), .55), vinyl2=mat('SeatNavy', (.02, .04, .09), .5),
    steel=mat('Stainless', (.78, .79, .80), .16, 1), black=mat('Black', (.012, .012, .014), .35, 0, .5),
    rubber=mat('Rubber', (.02, .02, .02), .75), glass=mat('Windshield', (.10, .16, .18), .04, 0, 0, .32),
    port=mat('NavRed', (.6, .01, .01), .2), stbd=mat('NavGreen', (.01, .45, .06), .2))

# ---------------------------------------------------------------- helpers
def finish(ob, m=None, angle=32, parent=None):
    if m: ob.data.materials.clear(); ob.data.materials.append(M[m])
    for p in ob.data.polygons: p.use_smooth = True
    ob.data.set_sharp_from_angle(angle=rad(angle))
    return ob
def mesh(name, verts, faces, m=None, mats=None, idx=None, angle=32, recalc=False):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces)
    if recalc:
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    if mats:
        for k in mats: me.materials.append(M[k])
        for p, i in zip(me.polygons, idx): p.material_index = i
    finish(ob, m, angle); return ob
def bake(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    old = ob.data; mw = ob.matrix_basis.copy(); n = ob.name
    me.transform(mw); bpy.data.objects.remove(ob)
    o = bpy.data.objects.new(n, me); bpy.context.collection.objects.link(o); return o
def box(name, loc, size, m, bevel=.02, rot=(0, 0, 0), seg=3, taper=None):
    bpy.ops.mesh.primitive_cube_add(size=1); ob = bpy.context.object; ob.name = name
    for v in ob.data.vertices:
        t = v.co.z + .5
        if taper: v.co.x *= 1 + (taper[0] - 1) * t; v.co.y *= 1 + (taper[1] - 1) * t
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    if bevel:
        b = ob.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'NONE'
    ob.rotation_euler = rot; ob.location = loc
    bpy.context.view_layer.update(); return finish(bake(ob), m, 40)
def tube(name, pts, r, m, cyclic=False, res=3):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = res
    cu.use_fill_caps = True
    s = cu.splines.new('POLY'); s.points.add(len(pts) - 1); s.use_cyclic_u = cyclic
    for p, q in zip(s.points, pts): p.co = (*q, 1)
    ob = bpy.data.objects.new(name, cu); bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.update(); return finish(bake(ob), m, 50)
def cyl(name, a, b, r, m, r2=None, n=24):
    a, b = Vector(a), Vector(b); d = b - a
    bpy.ops.mesh.primitive_cone_add(vertices=n, radius1=r, radius2=r if r2 is None else r2, depth=d.length)
    ob = bpy.context.object; ob.name = name; ob.rotation_mode = 'QUATERNION'
    ob.rotation_quaternion = d.to_track_quat('Z', 'Y'); ob.location = (a + b) / 2
    bpy.context.view_layer.update(); return finish(bake(ob), m, 40)
def join(obs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join(); o = bpy.context.object; o.name = name; o.data.name = name; return o
def set_pivot(ob, p):
    p = Vector(p); ob.data.transform(Matrix.Translation(-p)); ob.location = p

# ---------------------------------------------------------------- hull lines
Y0, LEN = -2.8, 6.0
Uy = lambda y: (y - Y0) / LEN
def lines(u):
    u = min(max(u, 0), 1); f = lambda a: max(0, (u - a) / (1 - a))
    bs = 1.15 * (1 - f(.35) ** 2.6) * (.93 + .07 * min(1, u / .35))
    zs = .80 + .30 * u * u
    zk = f(.55) ** 2.8 * 1.05
    bc = bs * (.86 - .35 * f(.4) ** 1.5)
    zc = min(zk + bc * math.tan(rad(18 + 26 * f(.3) ** 1.3)), zs - .02 * (1 - u) - .012)
    return bs, zs, zk, bc, zc, f(.4)
def section(u, nb=6, nt=9):
    """half section, keel -> sheer. returns (x,z) list"""
    bs, zs, zk, bc, zc, f = lines(u); out = []
    for i in range(nb):
        t = i / (nb - 1); out.append((bc * t, zk + (zc - zk) * (t + .10 * math.sin(math.pi * t) * f)))
    cw = min(.05, bs * .06); out.append((bc + cw, zc - .004))            # chine flat
    for i in range(1, nt):
        t = i / (nt - 1); x0 = bc + cw
        flare = .55 * f; s = t * (1 - flare) + t ** 2.2 * flare            # concave flare toward the bow
        s += .10 * math.sin(math.pi * t) * (1 - f)                         # slight tumble aft
        out.append((x0 + (bs - x0) * s, zc + (zs - zc) * t))
    return out
CA, CF = -2.2, .7                                                      # cockpit aft / forward
us = sorted({round(x, 5) for x in [i / 40 * .8 for i in range(41)] + [.8 + .2 * (1 - (1 - i / 16) ** 1.6) for i in range(17)]}
            | {round(Uy(CA), 5), round(Uy(CF), 5)})
ys = [Y0 + LEN * u for u in us]
parts = []

NB, NT = 9, 18
rows = [section(u, NB, NT) for u in us]; ns = len(rows[0])
V, F, I = [], [], []
for side in (1, -1):
    o = len(V)
    for y, r in zip(ys, rows): V += [(side * x, y, z) for x, z in r]
    for i in range(len(us) - 1):
        for j in range(ns - 1):
            q = [o + i * ns + j, o + i * ns + j + 1, o + (i + 1) * ns + j + 1, o + (i + 1) * ns + j]
            F.append(q); I.append(0 if j < NB else (2 if j == NB else (0 if j == ns - 2 else 1)))
# transom
o = len(V); r = rows[0]; V += [(x, ys[0], z) for x, z in r] + [(-x, ys[0], z) for x, z in r]
for j in range(ns - 1): F.append([o + j, o + ns + j, o + ns + j + 1, o + j + 1]); I.append(0 if j < NB else (2 if j == NB else (0 if j == ns - 2 else 1)))
hull = mesh('Hull', V, F, mats=['white', 'navy', 'red'], idx=I, angle=28)
bm = bmesh.new(); bm.from_mesh(hull.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0008); bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-5)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(hull.data); bm.free(); finish(hull, None, 28); parts.append(hull)

# strakes on the bottom, spray rails
for s in (1, -1):
    for frac in (.38, .70):
        pts = []
        for u in [i / 30 * .86 for i in range(31)]:
            bs, zs, zk, bc, zc, f = lines(u); pts.append((s * bc * frac, Y0 + LEN * u, zk + (zc - zk) * (frac + .10 * math.sin(math.pi * frac) * f) - .003))
        parts.append(tube('Strake', pts, .014, 'white', res=1))

# ---------------------------------------------------------------- deck
def deck_z(x, u):
    bs, zs, *_ = lines(u); return zs + .075 * (1 - min(1, abs(x) / max(bs, 1e-3)) ** 2) * min(1, (1 - u) * 5)
def deck(y0, y1, m):
    yy = [y for y in ys if y0 - 1e-3 <= y <= y1 + 1e-3]; n = 17; V, F = [], []
    for y in yy:
        u = Uy(y); bs = lines(u)[0]
        V += [((k / (n - 1) * 2 - 1) * bs, y, deck_z((k / (n - 1) * 2 - 1) * bs, u)) for k in range(n)]
    for i in range(len(yy) - 1):
        for k in range(n - 1): F.append([i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k])
    return mesh('DeckPart', V, F, m)
parts += [deck(CF, ys[-1], 'deck'), deck(ys[0], CA, 'deck')]
FLOOR = .38; SD = .2
cy = [y for y in ys if CA - 1e-3 <= y <= CF + 1e-3]
for s in (1, -1):                                                      # side decks + cockpit walls
    V, F = [], []
    for y in cy:
        u = Uy(y); bs, zs, zk, bc, zc, f = lines(u); bi = bs - SD; bf = min(bi, bc - .03)
        V += [(s * bs, y, deck_z(bs, u)), (s * (bs - .1), y, deck_z(bs - .1, u)), (s * bi, y, deck_z(bi, u)),
              (s * (bi - .015), y, zs - .02), (s * bf, y, FLOOR)]
    for i in range(len(cy) - 1):
        for k in range(4):
            q = [i * 5 + k, (i + 1) * 5 + k, (i + 1) * 5 + k + 1, i * 5 + k + 1]; F.append(q if s > 0 else q[::-1])
    w = mesh('SideDeck', V, F, 'deck'); 
    bm = bmesh.new(); bm.from_mesh(w.data)
    if sum(f.normal.z for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(w.data); bm.free(); finish(w, 'deck'); parts.append(w)
for y, flip in ((CF, 0), (CA, 1)):                                     # bulkheads
    u = Uy(y); bs, zs, zk, bc, *_ = lines(u); bi = bs - SD; bf = min(bi, bc - .03); n = 9
    top = [(-bi + 2 * bi * k / 8, y, deck_z(-bi + 2 * bi * k / 8, u)) for k in range(n)]
    q = [(-bf, y, FLOOR), (bf, y, FLOOR)] + top[::-1]; parts.append(mesh('Bulkhead', q, [list(range(len(q)))[::-1] if flip else list(range(len(q)))], 'deck'))
# teak cockpit sole with caulked seams
def planks(y0, y1, hw, z, n):
    w = 2 * hw / n; parts.append(box('Seams', (0, (y0 + y1) / 2, z - .006), (2 * hw, y1 - y0, .012), 'teakd', 0))
    for i in range(n): parts.append(box('Plank', (-hw + w * (i + .5), (y0 + y1) / 2, z + .002), (w - .009, y1 - y0 - .008, .010), 'teak', .002, seg=1))
planks(CA, .40, .76, FLOOR, 22)
# underlay so there is no gap between planks and cockpit walls
V, F = [], []
for y in cy: b = lines(Uy(y)); x = min(b[0] - SD, b[3] - .03); V += [(-x, y, FLOOR - .001), (x, y, FLOOR - .001)]
for i in range(len(cy) - 1): F.append([2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2])
parts.append(mesh('Sole', V, F, 'deck'))
q = [(-lines(0)[0] + 2 * lines(0)[0] * k / 16, ys[0], deck_z(-lines(0)[0] + 2 * lines(0)[0] * k / 16, 0)) for k in range(17)]
parts.append(mesh('TransomCap', q, [list(range(17))], 'white'))

# ================================================================ DETAIL (matched to photos of outboard bowriders and Florida bay boats)
sin, cos, pi = math.sin, math.cos, math.pi
def grid(name, nu, nv, fn, m, wrap=False, recalc=True, caps=False, mats=None, pick=None, angle=40):
    V = [fn(i / (nu if wrap else nu - 1), j / (nv - 1)) for j in range(nv) for i in range(nu)]; F, I = [], []
    for j in range(nv - 1):
        for i in range(nu if wrap else nu - 1): k = (i + 1) % nu; F.append([j * nu + i, j * nu + k, (j + 1) * nu + k, (j + 1) * nu + i]); I.append(pick(i / nu, j / (nv - 1)) if pick else 0)
    if caps: F += [list(range(nu))[::-1], [(nv - 1) * nu + i for i in range(nu)]]; I += [0, 0]
    return mesh(name, V, F, None if mats else m, mats=mats, idx=I if mats else None, recalc=recalc, angle=angle)
def place(obs, c, right, up):
    r, u = Vector(right).normalized(), Vector(up).normalized(); n = r.cross(u); M_ = Matrix((( r.x, u.x, n.x, c[0]), (r.y, u.y, n.y, c[1]), (r.z, u.z, n.z, c[2]), (0, 0, 0, 1)))
    for o in obs: o.data.transform(M_)
    return obs
def screw(p, n=(0, 0, 1), r=.0065, m='steel'): p, n = Vector(p), Vector(n).normalized(); return cyl('Screw', p - n * .002, p + n * .003, r, m, r * .6, n=8)
def extrude(name, prof, x0, x1, m, bevel=.012, seg=3):
    n = len(prof); ob = mesh(name, [(x0, y, z) for y, z in prof] + [(x1, y, z) for y, z in prof], [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)] + [list(range(n))[::-1], [n + i for i in range(n)]], m, recalc=True)
    b = ob.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = rad(25); bpy.context.view_layer.update(); return finish(bake(ob), m, 40)
FONTS = dict(dial=('bahnschrift.ttf', 'DIN Alternate Bold.ttf', 'Arial Narrow Bold.ttf'), sans=('arialbd.ttf', 'Arial Bold.ttf'),
             script=('BRUSHSCI.TTF', 'Brush Script.ttf', 'segoescb.ttf', 'SnellRoundhand.ttc'), sport=('framdit.ttf', 'trebucbi.ttf', 'Trebuchet MS Bold Italic.ttf'))
def font(kind):
    """lettering from the computer, first match wins (Windows, then Mac). None = the plain one built into Blender"""
    for f in FONTS[kind]:
        for d in ('C:/Windows/Fonts/', '/System/Library/Fonts/Supplemental/', '/System/Library/Fonts/', '/Library/Fonts/'):
            if os.path.exists(d + f): return bpy.data.fonts.load(d + f, check_existing=True)
def text(body, size, m, conform, shear=0., spacing=1., kind='dial'):
    cu = bpy.data.curves.new('T', 'FONT'); cu.body = body; cu.font = font(kind) or cu.font; cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.resolution_u = 4; cu.shear = shear; cu.space_character = spacing; cu.offset = size * .018
    ob = bpy.data.objects.new('Text', cu); bpy.context.collection.objects.link(ob); bpy.context.view_layer.update(); o = bake(ob)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > size * .35], cuts=2, use_grid_fill=False); bmesh.ops.triangulate(bm, faces=bm.faces)
    for v in bm.verts: v.co = Vector(conform(v.co.x, v.co.y))
    bm.to_mesh(o.data); bm.free(); return finish(o, m, 60)
ease = lambda t: math.copysign(1 - (1 - abs(t)) ** 2.4, t)
def pad(loc, size, m='vinyl', rot=(0, 0, 0), chans=0, pipe='vinyl2', crown=.018, stitch=True, p=5., across=False):
    """an upholstered cushion: rounded, crowned, sewn into channels, piped along its base, with real stitches. local +Z is the sitting side"""
    sx, sy, sz = size[0] / 2, size[1] / 2, size[2]; ns_ = chans; seams = [(-1 + 2 * (k + 1) / (ns_ + 1)) for k in range(ns_)] if ns_ else []
    T = sorted(set([round(ease(-1 + 2 * i / 26), 4) for i in range(27)] + [round(s + d, 4) for s in seams for d in (-.035, -.016, 0, .016, .035)])); S = [ease(-1 + 2 * i / 22) for i in range(23)]
    A, B = (S, T) if across else (T, S)
    def h(a, b):
        e = (max(0, 1 - abs(a) ** p) * max(0, 1 - abs(b) ** p)) ** (1 / 2.6); g = min([abs((b if across else a) - s) for s in seams] or [9]); w = 2 / (ns_ + 1) if ns_ else 2
        puff = sum(0 for _ in ()) if not seams else -.55 * crown * (1 - min(1, g / (w * .5)) ** .6); return sz * e + crown * (1 - a * a) * (1 - b * b) + puff * e - (.004 * math.exp(-(g / .014) ** 2) * e if seams else 0)
    V = [(a * sx, b * sy, h(a, b)) for b in B for a in A]; n = len(A); F = [[j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i] for j in range(len(B) - 1) for i in range(n - 1)]
    out = [mesh('Pad', V, F, m, angle=60)]
    ring = [(math.copysign(abs(cos(t)) ** (2 / 14), cos(t)) * sx, math.copysign(abs(sin(t)) ** (2 / 14), sin(t)) * sy, .004) for t in [2 * pi * k / 72 for k in range(72)]]
    if pipe: out.append(tube('Piping', ring, .0065, pipe, cyclic=True, res=1))
    if stitch:
        SV, SF = [], []
        for s in seams:
            for off in (-.012, .012):
                L = sx if across else sy; k = -L * .86
                while k < L * .86:
                    q = s * (sy if across else sx) + off; pts = [(k, q - .0011), (k + .009, q - .0011), (k + .009, q + .0011), (k, q + .0011)] if across else [(q - .0011, k), (q + .0011, k), (q + .0011, k + .009), (q - .0011, k + .009)]
                    i = len(SV); SV += [(x, y, h(max(-1, min(1, x / sx)), max(-1, min(1, y / sy))) + .0012) for x, y in pts]; SF.append([i, i + 1, i + 2, i + 3]); k += .016
        if SV: out.append(mesh('Stitch', SV, SF, 'thread'))
    R = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X')
    for o in out: o.data.transform(R)
    return out
M.update(chrome=mat('Chrome', (.86, .87, .88), .07, 1), alu=mat('Aluminium', (.62, .63, .65), .33, 1), thread=mat('Thread', (.86, .82, .72), .8), nonskid=mat('NonSkid', (.56, .56, .53), .92), face=mat('GaugeFace', (.006, .007, .009), .25, 0, 1),
         ink=mat('GaugeInk', (.9, .92, .9), .5), needle=mat('Needle', (.9, .10, .02), .4), screen=mat('Screen', (.02, .10, .16), .12, 0, 1), land=mat('ScreenLand', (.55, .42, .16), .3), cable=mat('Cable', (.018, .018, .02), .5), silver=mat('Silver', (.55, .57, .60), .3, .6, 1),
         lens=mat('LensWhite', (.85, .87, .85), .08, 0, 1), rope=mat('Rope', (.72, .70, .62), .95), carbon=mat('SatinBlack', (.022, .022, .024), .55), zinc=mat('Anode', (.42, .43, .44), .65, .5))
add = lambda *o: [parts.extend(x if isinstance(x, list) else [x]) for x in o]

# ---------------------------------------------------------------- hull side: pinstripes, Florida registration numbers, name on the stern
def side_x(y, z):
    u = Uy(y); s = section(u, NB, NT)[NB:]
    for (x0, z0), (x1, z1) in zip(s, s[1:]):
        if z0 <= z <= z1: return x0 + (x1 - x0) * (z - z0) / max(1e-6, z1 - z0)
    return s[-1][0]
def stripe(f0, f1, u0, u1, m):
    for s in (1, -1):
        V, F = [], []
        for i in range(61):
            u = u0 + (u1 - u0) * i / 60; bs, zs, zk, bc, zc, f = lines(u); t = i / 60; w = min(1, min(t, 1 - t) * 9)
            for g in (f0 + (f1 - f0) * (1 - w) / 2, f1 - (f1 - f0) * (1 - w) / 2): z = zc + (zs - zc) * g; y = Y0 + LEN * u; V.append((s * (side_x(y, z) + .0022), y, z))
        for i in range(60): q = [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]; F.append(q[::-1] if s > 0 else q)
        parts.append(mesh('Stripe', V, F, m))
stripe(.155, .185, .004, .93, 'silver'); stripe(.80, .835, .02, .95, 'silver'); stripe(.755, .772, .05, .80, 'red')
for s in (1, -1): parts.append(text('FL 4827 KS', .108, 'white', lambda a, b, s=s: (s * (side_x(1.42 + s * a, .80 + b) + .003), 1.42 + s * a, .80 + b), 0, 1.04, 'sans'))
def on_transom(x0, z0): return lambda a, b: (x0 - a * -1 if False else x0 + a, Y0 - .0025, z0 + b)
add(text('Sandbar', .150, 'white', on_transom(-.62, .675), 0, 1.0, 'script'), text('KEY LARGO, FL', .034, 'white', on_transom(-.62, .575), 0, 1.12, 'sans'))
# trim tabs, drain, bilge and livewell outlets, tie-down eyes, ladder
for s in (1, -1):
    add(box('TrimTab', (s * .62, -2.93, .185), (.34, .24, .008), 'alu', .003, rot=(rad(-3), rad(-s * 15), 0)), box('TabHinge', (s * .62, -2.805, .19), (.34, .020, .02), 'steel', .003, rot=(0, rad(-s * 15), 0)),
        cyl('TabRam', (s * .60, -2.80, .40), (s * .607, -2.90, .27), .013, 'carbon', n=12), cyl('TabRod', (s * .605, -2.86, .32), (s * .61, -2.95, .184), .007, 'chrome', n=10), box('TabMount', (s * .60, -2.805, .41), (.06, .02, .07), 'carbon', .008))
    e = [(s * .88 + .028 * cos(a), -2.80 - .035 * max(0, sin(a)), .50 + .03 * cos(a)) for a in [k / 12 * pi for k in range(13)]]; add(tube('SternEye', e, .008, 'chrome'), cyl('EyePlate', (s * .88, -2.798, .50), (s * .88, -2.806, .50), .036, 'chrome', n=20))
for x, z in ((-.30, .50), (.34, .52), (.42, .52)): add(cyl('Outlet', (x, -2.798, z), (x, -2.812, z), .020, 'chrome', .017, n=18), cyl('OutletHole', (x, -2.811, z), (x, -2.813, z), .011, 'rubber', n=14))
add(cyl('DrainPlug', (0, -2.798, .10), (0, -2.812, .10), .018, 'steel', n=6))

# ---------------------------------------------------------------- deck: non-skid, hatch, anchor gear, rails, fishing gear
def skid(outline, m='nonskid', lift=.0035):
    """raised non-skid panel that follows the deck's crown"""
    c = Vector((sum(p[0] for p in outline) / len(outline), sum(p[1] for p in outline) / len(outline))); V, F, n = [], [], len(outline); R = 6
    for k in range(R + 1):
        t = k / R
        for x, y in outline: q = c + (Vector((x, y)) - c) * (t if k < R else 1.004); V.append((q.x, q.y, deck_z(q.x, Uy(q.y)) + (lift if k < R else -.001)))
    for k in range(R):
        for i in range(n): F.append([k * n + i, (k + 1) * n + i, (k + 1) * n + (i + 1) % n, k * n + (i + 1) % n])
    o = mesh('NonSkid', V, F, m, angle=50); parts.append(o)
def rounded(pts, r=.05, n=5):
    out = []; N = len(pts)
    for i in range(N):
        p, a, b = Vector(pts[i]), Vector(pts[i - 1]), Vector(pts[(i + 1) % N]); d0, d1 = (a - p), (b - p); q = min(r, d0.length * .45, d1.length * .45); s, e = p + d0.normalized() * q, p + d1.normalized() * q
        for k in range(n + 1): t = k / n; out.append(tuple((s * (1 - t) + p * t) * (1 - t) + (p * (1 - t) + e * t) * t))
    return out
def dense(pts, d=.06):
    out = []
    for a, b in zip(pts, pts[1:] + pts[:1]): a, b = Vector(a), Vector(b); n = max(1, int((b - a).length / d)); out += [tuple(a.lerp(b, k / n)) for k in range(n)]
    return out
for s in (1, -1):
    ed = lambda y: lines(Uy(y))[0] - .20
    L = [(s * .30, 1.30), (s * .30, 2.13)] + [(s * max(.05, ed(y)), y) for y in (2.45, 2.2, 1.9, 1.6, 1.30)] if ed(2.13) > .32 else [(s * .30, 1.35), (s * .30, 1.95), (s * ed(1.95), 1.95), (s * ed(1.7), 1.7), (s * ed(1.35), 1.35)]
    L = [(x, y) for x, y in L if abs(x) > .06]; L = L if s > 0 else L[::-1]; o = dense(rounded(L, .06)); area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(o, o[1:] + o[:1])); skid(o if area > 0 else o[::-1])
    for y0, y1 in ((-1.95, -1.05), (-.95, -.05)):
        a, b = lambda y: s * (lines(Uy(y))[0] - .045), lambda y: s * (lines(Uy(y))[0] - .165); o = dense(rounded([(a(y0), y0), (a(y1), y1), (b(y1), y1), (b(y0), y0)], .025, 4)); area = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(o, o[1:] + o[:1])); skid(o if area > 0 else o[::-1])
o = dense(rounded([(-.95, -2.70), (-.34, -2.70), (-.34, -2.30), (-.95, -2.30)], .04)); skid(o); o = dense(rounded([(.34, -2.70), (.95, -2.70), (.95, -2.30), (.34, -2.30)], .04)); skid(o)
hz = deck_z(0, Uy(1.62)); ang = math.atan2(deck_z(0, Uy(1.85)) - deck_z(0, Uy(1.40)), .45)
def tilt(obs, c, a):
    for q in obs: q.data.transform(Matrix.Translation(c) @ Matrix.Rotation(a, 4, 'X'))
    return obs
add(tilt([box('HatchRim', (0, 0, .006), (.50, .50, .026), 'alu', .012), box('HatchLid', (0, 0, .020), (.45, .45, .020), 'carbon', .012), box('HatchGlass', (0, 0, .031), (.39, .39, .004), 'face', .002)] + [box('HatchHinge', (x, .24, .03), (.06, .035, .014), 'chrome', .004) for x in (-.14, .14)] + [box('HatchDog', (x, -.20, .034), (.03, .05, .012), 'chrome', .004) for x in (-.13, .13)], (0, 1.62, hz), ang))
az = deck_z(0, Uy(2.35)); add(tilt([box('AnchorLid', (0, 0, .005), (.24, .30, .016), 'white', .010), box('AnchorLatch', (0, -.11, .016), (.05, .025, .008), 'chrome', .003), cyl('AnchorHinge', (-.09, .15, .01), (.09, .15, .01), .007, 'chrome', n=10)], (0, 2.35, az), .02))
bz = deck_z(0, Uy(3.0)); add(box('RollerBase', (0, 3.02, bz + .012), (.09, .34, .012), 'steel', .004), box('RollerCheekL', (-.040, 3.17, bz + .045), (.006, .16, .07), 'steel', .003), box('RollerCheekR', (.040, 3.17, bz + .045), (.006, .16, .07), 'steel', .003), cyl('Roller', (-.036, 3.21, bz + .035), (.036, 3.21, bz + .035), .026, 'rubber', n=18))
# plough anchor in the roller with its rope
add(tube('AnchorShank', [(0, 2.86, bz + .05), (0, 3.22, bz + .068), (0, 3.30, bz - .02)], .011, 'zinc'), mesh('Fluke', [(0, 3.32, bz - .15), (-.085, 3.27, bz + .0), (.085, 3.27, bz + .0), (0, 3.20, bz - .03), (0, 3.31, bz + .01)], [[0, 1, 4], [0, 4, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2, 4]], 'zinc', recalc=True), tube('AnchorRope', [(0, 2.86, bz + .05), (.01, 2.78, bz + .02), (0, 2.70, bz + .012), (-.01, 2.58, bz + .010), (0, 2.49, bz + .008)], .007, 'rope'))
# rub rail with stainless insert and screws
parts.append(tube('RubRail', rail_ := [(lines(u)[0] + .008, Y0 + LEN * u, lines(u)[1] - .015) for u in us] + [(-lines(u)[0] - .008, Y0 + LEN * u, lines(u)[1] - .015) for u in us[::-1]], .028, 'rubber', res=4)); parts.append(tube('RubInsert', [(x + math.copysign(.021, x), y, z) for x, y, z in rail_], .012, 'chrome', res=3))
for s in (1, -1):
    for k in range(26): u = .02 + .90 * k / 25; b = lines(u); parts.append(screw((s * (b[0] + .040), Y0 + LEN * u, b[1] - .015), (s, 0, 0), .005, 'steel'))
# bow rail: two bars, welded stanchions on round bases
br = []
for i in range(57):
    a = i / 56 * 2 - 1; u = .60 + (1 - abs(a) ** 1.6) * .365; bs, zs, *_ = lines(u); x = math.copysign(max(bs - .085, 0), a) if abs(a) > .01 else 0; br.append((x, Y0 + LEN * u, zs + .02 + .27 * min(1, (1 - abs(a)) * 6) ** .7))
parts.append(tube('BowRail', br, .0135, 'chrome', res=4)); parts.append(tube('MidRail', [(x, y, lines(Uy(y))[1] + .02 + (z - lines(Uy(y))[1] - .02) * .52) for x, y, z in br[6:-6]], .008, 'chrome'))
for i in (0, 6, 12, 18, 24, 32, 38, 44, 50, 56):
    x, y, z = br[i]; g = deck_z(x, Uy(y)); add(cyl('StanchionBase', (x, y, g - .002), (x, y, g + .012), .026, 'chrome', .020, n=20)); 
    if 0 < i < 56: add(cyl('Stanchion', (x, y - .02, g), (x, y, z), .0105, 'chrome', n=14))
    for a in (0, 2.1, 4.2): add(screw((x + .018 * cos(a), y + .018 * sin(a), g + .008), r=.004))
for s in (1, -1):
    for y in (-2.50, .98, 2.30):                                          # horn cleats
        x = s * (lines(Uy(y))[0] - .095); z = deck_z(x, Uy(y)); add(box('CleatBase', (x, y, z + .004), (.036, .125, .010), 'chrome', .004), grid('CleatHorn', 12, 17, lambda a, b, x=x, y=y, z=z: (x + (.013 - .006 * abs(2 * b - 1)) * cos(a * 2 * pi), y + (b - .5) * .215, z + .046 + .010 * abs(2 * b - 1) ** 2 + (.011 - .005 * abs(2 * b - 1)) * sin(a * 2 * pi)), 'chrome', wrap=True, caps=True))
        for d in (-.034, .034): add(cyl('CleatLeg', (x, y + d, z + .004), (x, y + d * .85, z + .044), .012, 'chrome', .010, n=14), screw((x, y + d * 1.5, z + .010), r=.005))
    u = .915; b = lines(u); y = Y0 + LEN * u; x = s * (b[0] - .075); z = deck_z(x, u); add(box('NavBase', (x, y - .1, z + .010), (.055, .13, .020), 'chrome', .008), box('NavLens', (x + s * .004, y - .1, z + .036), (.040, .105, .036), 'stbd' if s > 0 else 'port', .014, seg=5), box('NavTop', (x, y - .1, z + .056), (.046, .11, .008), 'chrome', .004))
    for y in (-1.62, -.98):                                               # flush rod holders in the gunwale: this will be a fishing boat
        x = s * (lines(Uy(y))[0] - .105); z = deck_z(x, Uy(y)); add(cyl('RodFlange', (x, y, z), (x, y, z + .009), .044, 'chrome', .038, n=28), cyl('RodHole', (x, y, z + .008), (x, y, z + .0105), .025, 'rubber', n=24)); [parts.append(screw((x + .034 * cos(a), y + .034 * sin(a), z + .007), r=.0045)) for a in (.5, 2.6, 4.7)]
    add(tube('GrabRail', [(s * (lines(Uy(.50))[0] - .165), y, z) for y, z in ((-.62, .84), (-.60, .885), (-.52, .905), (-.20, .912), (-.12, .895), (-.10, .85))], .0105, 'chrome'))
x = lines(Uy(-2.05))[0] - .10; z = deck_z(x, Uy(-2.05)); add(cyl('FuelRim', (x, -2.10, z), (x, -2.10, z + .008), .046, 'chrome', .042, n=32), cyl('FuelCap', (x, -2.10, z + .007), (x, -2.10, z + .012), .033, 'steel', n=28), box('FuelSlot', (x, -2.10, z + .013), (.034, .006, .003), 'rubber', .001), text('GAS', .014, 'rubber', lambda a, b, x=x, z=z: (x + a, -2.137 + b * .6, z + .0092)))
z = deck_z(-.99, Uy(-2.62)); add(cyl('LightBase', (-.93, -2.70, z), (-.93, -2.70, z + .03), .022, 'carbon', n=18), cyl('LightPole', (-.93, -2.70, z + .02), (-.93, -2.70, z + .98), .0085, 'alu', n=12), cyl('LightCollar', (-.93, -2.70, z + .97), (-.93, -2.70, z + .99), .018, 'carbon', n=18), cyl('LightLens', (-.93, -2.70, z + .99), (-.93, -2.70, z + 1.035), .017, 'lens', n=18), cyl('LightCap', (-.93, -2.70, z + 1.035), (-.93, -2.70, z + 1.045), .019, 'carbon', .012, n=18))

# swim platforms: moulded, teak inlay, brackets, ladder on starboard
for s in (1, -1):
    add(box('Swim', (s * .66, -3.03, .400), (.60, .54, .055), 'white', .024, seg=5), box('SwimLip', (s * .66, -3.03, .374), (.54, .48, .03), 'carbon', .01)); parts.append(tube('SwimEdge', [(s * .66 + a, -3.03 + b, .400) for a, b in rounded([(-.302, -.272), (.302, -.272), (.302, .24), (-.302, .24)], .04)], .009, 'rubber', cyclic=True))
    for k in range(8): add(box('SwimTeak', (s * .66 - .2275 + k * .065, -3.045, .431), (.058, .42, .010), 'teak', .002, seg=1))
    add(box('SwimSeam', (s * .66, -3.045, .4275), (.52, .425, .006), 'teakd', 0)); [parts.append(tube('SwimStay', [(s * .66 + d, -2.80, .22), (s * .66 + d, -3.16, .375)], .013, 'steel')) for d in (-.2, .2)]; [parts.append(screw((s * .66 + a, -3.03 + b, .4275), r=.006)) for a in (-.275, .275) for b in (-.235, .20)]
for x in (.56, .76): add(tube('Ladder', [(x, -3.30, .30), (x, -3.315, .36), (x, -3.30, .42), (x, -3.10, .449)], .012, 'chrome'), tube('LadderDown', [(x, -3.30, .345), (x, -3.02, .345)], .011, 'chrome'))
for y in (-3.27, -3.12): add(box('LadderStep', (.66, y, .345), (.20, .055, .016), 'carbon', .006))
add(tube('LadderGrab', [(.50, -3.20, .43), (.50, -3.20, .50), (.50, -2.98, .50), (.50, -2.98, .43)], .010, 'chrome'))

# ---------------------------------------------------------------- windshield: heavy anodised frame, gasket, opening centre section
path = []
for i in range(81):
    a = i / 80 * 2 - 1; s = math.copysign(1, a); t = abs(a)
    if t < .62: q = t / .62; x = .90 * sin(q * pi / 2) ** .9 if q > 0 else 0; y = 1.12 - .42 * (1 - cos(q * pi / 2))
    else: q = (t - .62) / .38; x = .90; y = .70 - .85 * q
    x = min(x, lines(Uy(y))[0] - .13); path.append((s * x, y, t))
lo, hi = [], []
for x, y, t in path: z = deck_z(x, Uy(y)) + .004; k = max(0, (t - .62) / .38); h = .43 * (1 - .50 * k ** 1.6); lo.append((x, y, z)); hi.append((x * .93, y - .25 * (1 - .75 * k), z + h))
n = len(lo); mid = lambda t: [tuple(Vector(a).lerp(Vector(b), t)) for a, b in zip(lo, hi)]
g0, g1 = mid(.03), mid(.97); parts.append(mesh('Glass', g0 + g1, [[i, i + 1, n + i + 1, n + i] for i in range(n - 1)], 'glass', angle=60))
def bar(name, pts, w, d, m, cyc=False):                                    # rectangular extrusion that follows a curve, standing up along the glass
    V, F = [], []; N = len(pts)
    for i, p in enumerate(pts):
        p = Vector(p); t = (Vector(pts[min(i + 1, N - 1)]) - Vector(pts[max(i - 1, 0)])).normalized(); up = (Vector(hi[min(i, n - 1)]) - Vector(lo[min(i, n - 1)])).normalized() if N == n else Vector((0, 0, 1)); s = t.cross(up).normalized(); up = s.cross(t)
        for a, b in ((-1, -.6), (-.6, -1), (.6, -1), (1, -.6), (1, .6), (.6, 1), (-.6, 1), (-1, .6)): V.append(tuple(p + s * a * w / 2 + up * b * d / 2))
    for i in range(N - 1): F += [[i * 8 + k, i * 8 + (k + 1) % 8, (i + 1) * 8 + (k + 1) % 8, (i + 1) * 8 + k] for k in range(8)]
    F += [list(range(8)), [(N - 1) * 8 + k for k in range(8)]]; return mesh(name, V, F, m, recalc=True, angle=35)
add(bar('WsTop', hi, .024, .030, 'alu'), bar('WsBase', lo, .034, .030, 'alu'), bar('WsGasketB', mid(.05), .012, .014, 'rubber'), bar('WsGasketT', mid(.95), .012, .012, 'rubber'))
for i in (0, 18, 32, 48, 62, 80): a, b = Vector(lo[i]), Vector(hi[i]); parts.append(tube('WsPost', [a, a.lerp(b, .5), b], .0125, 'alu', res=4))
for i in (32, 48):
    for t in (.22, .78): p = Vector(lo[i]).lerp(Vector(hi[i]), t); add(box('WsHinge', p + Vector((0, -.012, 0)), (.030, .020, .055), 'chrome', .005))
for i in range(4, 80, 6): x, y, z = lo[i]; parts.append(screw((x * 1.018, y + .016, z + .002), (x * .3, 1, .4), .005))
for s in (1, -1): x, y, z = lo[72 if s > 0 else 8]; b = Vector(hi[72 if s > 0 else 8]); add(tube('WsStay', [b - Vector((0, 0, .015)), (b.x - s * .05, b.y - .02, z + .02)], .007, 'chrome'))

# ---------------------------------------------------------------- cockpit sides: padded coaming, pockets, speakers, cup holders, gear
wall = lambda y: min(lines(Uy(y))[0] - SD, lines(Uy(y))[3] - .03)
for s in (1, -1):
    ya, yb = -2.12, .34; nn = 60
    def coam(a, b, s=s):
        y = ya + (yb - ya) * b; e = min(1, min(b, 1 - b) * 22) ** .5; g = abs((b * 5) % 1 - .5) * 2; x0 = lines(Uy(y))[0] - SD + .005; t = a * 2 * pi; r = .034 * e * (1 - .22 * max(0, g - .93) / .07); return (s * (x0 - .018 + r * .8 * cos(t)), y, lines(Uy(y))[1] - .050 + r * 1.75 * sin(t))
    parts.append(grid('Coaming', 16, 121, coam, 'vinyl2', wrap=True, caps=True, angle=70)); parts.append(tube('CoamPiping', [(s * (lines(Uy(y))[0] - SD - .036), y, lines(Uy(y))[1] - .052) for y in [ya + .05 + (yb - ya - .1) * k / nn for k in range(nn + 1)]], .004, 'vinyl', res=1))
    def on_wall(y, z, off=0.):                                             # point on the slanted cockpit wall
        b = lines(Uy(y)); x1 = b[0] - SD - .015; x0 = wall(y); t = (z - FLOOR) / max(.01, b[1] - .02 - FLOOR); return (s * (x0 + (x1 - x0) * t - off), y, z)
    for y0, y1 in ((-1.45, -.80),):                                         # storage pocket with teak-edged lip
        P = [on_wall(y0, .50, .012), on_wall(y1, .50, .012), on_wall(y1, .66, .055), on_wall(y0, .66, .055), on_wall(y0, .66, 0), on_wall(y1, .66, 0)]; parts.append(mesh('Pocket', P, [[0, 1, 2, 3], [3, 2, 5, 4], [0, 3, 4], [1, 5, 2]], 'white', recalc=True)); add(tube('PocketLip', [P[3], P[2]], .010, 'teak'))
    c = Vector(on_wall(-.62, .56, .004)); nrm = Vector((-s, 0, .12)).normalized(); add(cyl('SpeakerRim', c, c + nrm * .012, .082, 'chrome', .076, n=40), cyl('SpeakerCone', c + nrm * .006, c + nrm * .013, .070, 'carbon', .060, n=36), cyl('SpeakerDome', c + nrm * .012, c + nrm * .020, .022, 'silver', .010, n=20)); 
    for k in range(8): a = k * pi / 4; u_ = Vector((0, cos(a), sin(a))); add(tube('Grille', [c + nrm * .015 + u_ * .018, c + nrm * .017 + u_ * .070], .0022, 'chrome', res=0))
    for y in (-1.98, .02): x = s * (lines(Uy(y))[0] - .105); z = deck_z(x, Uy(y)); add(cyl('CupRim', (x, y, z), (x, y, z + .007), .047, 'chrome', .044, n=32), cyl('CupWell', (x, y, z + .006), (x, y, z + .0085), .039, 'rubber', n=28))
    parts.append(tube('ToeRail', [on_wall(y, FLOOR + .02, .008) for y in [-2.15 + 2.6 * k / 30 for k in range(31)]], .010, 'teak')); add(*[cyl('ToeCap', Vector(on_wall(y, FLOOR + .02, .008)) - Vector((0, d, 0)), Vector(on_wall(y, FLOOR + .02, .008)) + Vector((0, d, 0)), .0135, 'chrome', n=18) for y, d in ((-2.148, .012), (.448, .012))])
b = Vector((-.70, .36, .44)); add(cyl('Extinguisher', b, b + Vector((0, 0, .24)), .038, 'red', n=28), cyl('ExtTop', b + Vector((0, 0, .24)), b + Vector((0, 0, .275)), .036, 'red', .014, n=28), box('ExtValve', b + Vector((0, 0, .295)), (.028, .05, .035), 'carbon', .006), tube('ExtHandle', [b + Vector((0, .02, .315)), b + Vector((0, -.06, .33))], .006, 'steel'), tube('ExtHose', [b + Vector((.012, -.02, .29)), b + Vector((.045, -.05, .27)), b + Vector((.045, -.045, .12))], .006, 'cable'), box('ExtStrap', b + Vector((0, 0, .13)), (.082, .082, .018), 'carbon', .004))
add(box('FloorHatch', (0, -1.02, FLOOR + .0085), (.50, .70, .006), 'nonskid', .002), tube('FloorHatchRim', [(a, -1.02 + c, FLOOR + .010) for a, c in rounded([(-.26, -.36), (.26, -.36), (.26, .36), (-.26, .36)], .03)], .006, 'alu', cyclic=True), cyl('FloorRing', (0, -.74, FLOOR + .010), (0, -.74, FLOOR + .015), .030, 'chrome', n=28), tube('RingPull', [(.018 * cos(a), -.74 + .018 * sin(a), FLOOR + .017) for a in [k * pi / 10 for k in range(20)]], .003, 'steel', cyclic=True))

# ---------------------------------------------------------------- dash
# Everything here is drawn at its old height and then lifted: DL for the dash with its wheel and dials, TL for the throttle. So the wheel clears your legs and the dash is as high as on a real boat
DL, TL, dash0 = .15, .07, len(parts)
def lift(objs, d):
    for o in objs: o.location.z += d
hood = [(.78, .905), (.60, .985), (.44, .980), (.425, .962), (.452, .945), (.398, .770), (.345, .752), (.340, .735), (.415, .690), (.43, FLOOR - DL), (.78, FLOOR - DL)]
low = [(.78, .905), (.62, .945), (.47, .935), (.440, .905), (.425, .70), (.44, FLOOR - DL), (.78, FLOOR - DL)]
add(extrude('HelmPod', hood, .06, .79, 'white', .016), extrude('PassengerPod', low, -.79, -.06, 'white', .018), box('DashBridge', (0, .66, .885), (.16, .22, .05), 'white', .012))
add(extrude('DashPadH', [(.775, .915), (.60, .997), (.452, .992), (.440, .978), (.60, .982), (.775, .902)], .065, .785, 'vinyl2', .006), extrude('DashPadP', [(.775, .915), (.62, .957), (.478, .948), (.466, .930), (.62, .940), (.775, .900)], -.785, -.065, 'vinyl2', .006))
R_, a0, a1 = Vector((1, 0, 0)), Vector((0, .398, .770)), Vector((0, .452, .945)); U_ = (a1 - a0).normalized(); N_ = R_.cross(U_)
P_ = lambda x, t, o=0.: Vector((x, 0, 0)) + a0.lerp(a1, t) + N_ * o
add(place([box('Panel', (0, 0, .002), (.66, .165, .008), 'carbon', .003), tube('PanelTrim', [(a, b, .005) for a, b in rounded([(-.33, -.083), (.33, -.083), (.33, .083), (-.33, .083)], .015)], .003, 'chrome', cyclic=True)], P_(.425, .5), R_, U_))
WH, WA = Vector((.42, .262, .900)), Vector((0, sin(rad(60)), -cos(rad(60))))      # steering wheel: its centre, and the way its axle points. High enough that the gauges show through its upper half
WJ, WQ = WH + WA * .080, Vector((.42, .376, .752))                         # the tilt joint behind the wheel, and where the column stands on the ledge of the dash
NEEDLES = []                                                               # each needle is its own object, resting at zero; src/boat.js turns them
def gauge(x, t, r, label, n, red=.8, step=1, ends=None):
    o = [grid('Bezel', 40, 7, lambda a, b: ((r * (1.14 - .16 * b)) * cos(a * 2 * pi), (r * (1.14 - .16 * b)) * sin(a * 2 * pi), .006 + .012 * sin(pi * min(1, b * 1.1)) ** .7), 'chrome', wrap=True, recalc=False), cyl('Dial', (0, 0, .004), (0, 0, .010), r, 'face', n=40)]; V, F, V2, F2 = [], [], [], []
    for k in range(n * 5 + 1):
        a = rad(225 - 270 * k / (n * 5)); big = k % 5 == 0; d, q = Vector((cos(a), sin(a), 0)), Vector((-sin(a), cos(a), 0)) * (.0012 if big else .0006); v, f = (V2, F2) if k / (n * 5) > red else (V, F); i = len(v); r0 = r * (.76 if big else .84); v += [tuple(d * r0 - q + Vector((0, 0, .0106))), tuple(d * r * .93 - q + Vector((0, 0, .0106))), tuple(d * r * .93 + q + Vector((0, 0, .0106))), tuple(d * r0 + q + Vector((0, 0, .0106)))]; f.append([i, i + 1, i + 2, i + 3])
        if big and r > .04 and k // 5 % 1 == 0: o.append(text(str(k // 5 * step), r * .20, 'ink', lambda p, s_, d=d: (d.x * r * .60 + p, d.y * r * .60 + s_, .0107)))
    o += [mesh('Ticks', V, F, 'ink')] + ([mesh('RedTicks', V2, F2, 'needle')] if V2 else [])
    for word, a in zip(ends or (), (225, -45)): o.append(text(word, r * .26, 'ink', lambda p, s_, a=rad(a): (cos(a) * r * .56 + p, sin(a) * r * .56 + s_, .0107)))
    a = rad(225); d = Vector((cos(a), sin(a), 0)); q = Vector((-d.y, d.x, 0)) * max(.0011, r * .036); z = Vector((0, 0, .0125)); up = Vector((0, 0, .0010))
    hand = mesh('Needle' + label.split()[0].title(), [tuple(p + z + h) for h in (up * 0, up) for p in (-d * r * .20 - q, d * r * .84 - q * .22, d * r * .84 + q * .22, -d * r * .20 + q)], [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], 'needle')
    c = P_(x, t); hand.matrix_world = Matrix(((R_.x, U_.x, N_.x, c.x), (R_.y, U_.y, N_.y, c.y), (R_.z, U_.z, N_.z, c.z), (0, 0, 0, 1))); NEEDLES.append(hand)
    o += [cyl('HandHub', (0, 0, .010), (0, 0, .0155), r * .10, 'carbon', n=16), text(label, r * .155, 'ink', lambda p, s_: (p, -r * .52 + s_, .0107))]
    add(place(o, P_(x, t), R_, U_))
gauge(.315, .56, .052, 'KNOTS', 6, 2, 40); gauge(.535, .56, .052, 'RPM x1000', 7, .86); gauge(.430, .74, .024, 'TRIM', 2, 2, ends='DU'); gauge(.165, .72, .026, 'FUEL', 2, 2, ends='EF'); gauge(.165, .30, .026, 'TEMP', 2, .85, ends='CH'); gauge(.430, .36, .024, 'OIL', 2, 2, ends='LH')
# chartplotter showing a little chart of the Keys
scr = [box('Plotter', (0, 0, .009), (.125, .090, .020), 'carbon', .006), box('Screen', (0, 0, .0195), (.105, .070, .002), 'screen', .001)]
for cx, cy_, rx, ry in ((-.03, .012, .016, .006), (-.008, .004, .012, .005), (.012, -.006, .013, .005), (.034, -.018, .010, .006)): scr.append(mesh('Isle', [(cx + rx * cos(a) * (1 + .2 * sin(3 * a)), cy_ + ry * sin(a), .0208) for a in [k * pi / 9 for k in range(18)]], [list(range(18))], 'land'))
add(place(scr + [cyl('PlotKnob', (.056, .02, .018), (.056, .02, .026), .005, 'alu', n=14)], P_(.695, .46), R_, U_))
for k in range(6):                                                         # rocker switches below the gauges
    add(place([box('SwitchBezel', (0, 0, .004), (.024, .034, .006), 'carbon', .002), box('Rocker', (0, 0, .009), (.016, .026, .008), 'black', .003, rot=(rad(10 if k % 3 else -10), 0, 0)), box('SwitchLamp', (0, .009, .0135), (.006, .002, .001), 'needle' if k % 3 == 0 else 'ink', 0)], P_(.255 + k * .031 + (.10 if k > 2 else 0), .11), R_, U_))
add(place([cyl('KeyRing', (0, 0, .003), (0, 0, .010), .012, 'chrome', n=24), cyl('Kill', (.032, 0, .003), (.032, 0, .012), .010, 'needle', n=20)] + [tube('KillCord', [(.032 + .006 * cos(a * 9), -.002 * a + .006 * sin(a * 9), .016 + .0022 * a) for a in [q * .06 for q in range(110)]], .0016, 'needle', res=1)], P_(.135, .10), R_, U_))
# the ignition key is a part of its own, so the game can put it in and turn it: blade, bow, split ring and an orange foam float
KP = P_(.135, .10); key = join(place([box('KeyBlade', (0, 0, .006), (.0022, .0075, .026), 'steel', .0004), box('KeyBow', (0, 0, .029), (.0032, .022, .022), 'black', .003), tube('KeyRing2', [(.011 * sin(a), -.016 - .011 * cos(a) * .9, .033 + .003 * sin(a)) for a in [q * pi / 9 for q in range(19)]], .0009, 'steel', res=1), cyl('KeyFloat', (.004, -.032, .036), (.006, -.084, .030), .0105, 'needle', .0095, n=20)], KP, R_, U_), 'IgnitionKey'); set_pivot(key, KP); NEEDLES.append(key)
add(cyl('CompassBase', (.42, .56, .985), (.42, .56, 1.006), .045, 'carbon', .038, n=32), grid('CompassDome', 28, 9, lambda a, b: (.42 + .036 * cos(b * pi / 2) * cos(a * 2 * pi), .56 + .036 * cos(b * pi / 2) * sin(a * 2 * pi), 1.005 + .034 * sin(b * pi / 2)), 'face', wrap=True))
# compass: the card floats and keeps pointing north while the boat turns under it. You read it on the side facing the wheel, so each mark sits opposite its own direction
CC = Vector((.42, .56, 1.005)); dome = lambda th, el, R=.0366: tuple(CC + Vector((R * cos(el) * cos(th), R * cos(el) * sin(th), R * .945 * sin(el))))
cc = []; V, F = [], []
for k in range(36):
    th, w, e1 = rad(-90 - k * 10), rad(1.6 if k % 3 == 0 else .9), rad(15 if k % 3 == 0 else 12); i = len(V); V += [dome(th - w, rad(6)), dome(th + w, rad(6)), dome(th + w, e1), dome(th - w, e1)]; F.append([i, i + 1, i + 2, i + 3])
cc.append(mesh('CardTicks', V, F, 'ink'))
for k, s in enumerate('N 3 6 E 12 15 S 21 24 W 30 33'.split()): cc.append(text(s, .0135 if s in 'NESW' else .0085, 'ink', lambda p, s_, k=k: dome(rad(-90 - k * 30) + p / (.0366 * cos(rad(30))), rad(30) + s_ / .0366)))
card = join(cc, 'CompassCard'); set_pivot(card, CC); NEEDLES.append(card)
add(mesh('Lubber', [dome(rad(-90) - .025, rad(43), .0372), dome(rad(-90) + .025, rad(43), .0372), dome(rad(-90) + .025, rad(60), .0372), dome(rad(-90) - .025, rad(60), .0372)], [[0, 1, 2, 3]], 'needle'))
lift(parts[dash0:] + NEEDLES, DL); dash1 = len(parts)
# throttle: binnacle on the starboard side, on a bracket from the side deck
add(box('BinMount', (.850, .20, .765), (.110, .120, .040), 'carbon', .010))
c = Vector((.775, .20, .800)); add(box('Binnacle', c + Vector((0, 0, -.02)), (.085, .20, .14), 'carbon', .028, seg=5), cyl('BinDrum', c + Vector((-.055, 0, .015)), c + Vector((.045, 0, .015)), .058, 'black', n=40), cyl('BinCap', c + Vector((-.062, 0, .015)), c + Vector((-.052, 0, .015)), .036, 'chrome', .046, n=36), tube('ThrottleArm', [c + Vector((-.052, 0, .02)), c + Vector((-.056, .018, .10)), c + Vector((-.050, .030, .165))], .010, 'chrome'),
    grid('ThrottleGrip', 20, 15, lambda a, b: (c.x - .095 + .12 * b, c.y + .033 + (.017 + .005 * sin(pi * b)) * sin(pi * min(1, .06 + b * .94 if b < .5 else 1.0 - b + .06)) ** .25 * cos(a * 2 * pi), c.z + .178 + (.014 + .005 * sin(pi * b)) * sin(pi * min(1, .06 + b * .94 if b < .5 else 1.0 - b + .06)) ** .25 * sin(a * 2 * pi)), 'black', wrap=True, caps=True, angle=60), box('TrimButton', c + Vector((-.098, .033, .180)), (.006, .012, .020), 'needle', .002))
lift(parts[dash1:], TL); dash2 = len(parts)
# glove box, grab handle, vents, stereo
add(box('GloveDoor', (-.43, .424, .60), (.50, .016, .20), 'white', .008, rot=(rad(-3), 0, 0)), tube('GloveGap', [(-.43 + a, .4185, .60 + b) for a, b in rounded([(-.252, -.102), (.252, -.102), (.252, .102), (-.252, .102)], .02)], .0035, 'rubber', cyclic=True), cyl('GloveLatch', (-.43, .417, .68), (-.43, .408, .68), .016, 'chrome', n=24), tube('PassGrab', [(-.60, .435, .84), (-.60, .385, .85), (-.26, .385, .85), (-.26, .435, .84)], .012, 'chrome'),
    box('Stereo', (-.43, .423, .765), (.19, .014, .056), 'carbon', .006, rot=(rad(-4), 0, 0)), box('StereoLcd', (-.415, .4145, .768), (.085, .003, .030), 'screen', .001, rot=(rad(-4), 0, 0)), cyl('StereoKnob', (-.495, .416, .766), (-.495, .400, .766), .014, 'alu', n=24))
for x in (-.12, -.74):
    add(cyl('Vent', (x, .43, .80), (x, .418, .80), .030, 'carbon', n=28)); [parts.append(box('Slat', (x, .4165, .80 + d), (.046, .003, .003), 'rubber', 0)) for d in (-.012, 0, .012)]
add(cyl('Column', WQ, WJ, .029, 'carbon', .024, n=28), cyl('Axle', WJ, WH + WA * .010, .021, 'carbon', .019, n=28)); lift(parts[dash2:], DL)
add(box('FootRest', (.42, .36, .455), (.46, .10, .020), 'nonskid', .006, rot=(rad(38), 0, 0)), *[box('FootBracket', (.42 + d, .408, .428), (.012, .084, .044), 'steel', .003) for d in (-.18, .18)])

# ---------------------------------------------------------------- seats: wrap-around helm buckets on pedestals, piped and stitched
def bucket(x, y):
    zb = .70; add(cyl('PedBase', (x, y, FLOOR), (x, y, FLOOR + .014), .165, 'alu', .150, n=48), cyl('PedCone', (x, y, FLOOR + .014), (x, y, FLOOR + .05), .075, 'alu', .045, n=36), cyl('Pedestal', (x, y, FLOOR + .03), (x, y, .56), .036, 'alu', n=32), cyl('PedInner', (x, y, .55), (x, y, .63), .028, 'chrome', n=28), box('Slider', (x, y, .632), (.30, .34, .022), 'carbon', .006), tube('SliderLever', [(x + .10, y + .14, .63), (x + .12, y + .27, .635)], .006, 'chrome'))
    for k in range(6): a = k * pi / 3; add(screw((x + .135 * cos(a), y + .135 * sin(a), FLOOR + .014), r=.009))
    add(box('SeatShell', (x, y + .01, .672), (.50, .50, .065), 'vinyl2', .030, seg=5), pad((x, y + .03, .695), (.45, .46, .075), 'vinyl', chans=4, crown=.022)); H = lambda a: .155 + .345 * (cos(min(1, abs(a) / rad(118)) * pi / 2)) ** .75
    A = rad(118); rr = .265; na, ns_ = 61, 28
    def sec(q, b):
        a = (b * 2 - 1) * A; h = H(a); t = q * 2 * pi; ct, st = cos(t), sin(t); e = .45; dx = math.copysign(abs(ct) ** e, ct) * .040; dz = (math.copysign(abs(st) ** e, st) * .5 + .5) * h; ends = min(1, (1 - abs(b * 2 - 1)) * 14) ** .5; dx *= ends; lean = .13 * dz * max(0, cos(a)); ch = 0
        if ct < -.2 and .22 < dz / h < .90: g = abs(((a / rad(24)) + 50) % 1 - .5) * 2; ch = .010 * (1 - g ** 6) - .002
        r = rr + dx - ch + dz * .05; return (x + sin(a) * r * .98, y - .02 - cos(a) * r - lean, zb - .015 + dz * ends + (1 - ends) * h * .5)
    add(grid('SeatBack', ns_, na, sec, None, wrap=True, caps=True, mats=['vinyl2', 'vinyl'], pick=lambda q, b: 1 if .335 < q < .665 and .06 < b < .94 else 0, angle=75))
    for q in (.335, .665): add(tube('BackPiping', [Vector(sec(q, .06 + .88 * k / 50)) for k in range(51)], .0055, 'red' if q < .5 else 'vinyl', res=1))
    add(tube('SeatGrab', [(x - .15, y - .345, 1.02), (x - .15, y - .40, 1.04), (x + .15, y - .40, 1.04), (x + .15, y - .345, 1.02)], .010, 'chrome'))
    for d in (.03, .06): SV, SF = [], [];
bucket(.42, -.50); bucket(-.42, -.50)
# stern bench: moulded base with a hatch, three channelled cushions, arm rolls
add(box('BenchBase', (0, -1.90, .50), (1.62, .58, .28), 'white', .030, seg=5), box('BenchDoor', (0, -1.606, .50), (.56, .014, .19), 'white', .008), tube('BenchDoorGap', [(a, -1.601, .50 + b) for a, b in rounded([(-.282, -.097), (.282, -.097), (.282, .097), (-.282, .097)], .02)], .0035, 'rubber', cyclic=True), cyl('BenchLatch', (0, -1.600, .57), (0, -1.592, .57), .018, 'chrome', n=26), box('BenchBackShell', (0, -2.145, .82), (1.64, .075, .40), 'vinyl2', .034, rot=(rad(8), 0, 0), seg=5))
for k in (-1, 0, 1): add(pad((k * .535, -1.875, .635), (.525, .52, .095), 'vinyl', chans=4), pad((k * .535, -2.100, .835), (.520, .30, .055), 'vinyl', rot=(rad(-82), 0, pi), chans=4, crown=.014))
for s in (1, -1): add(grid('ArmRoll', 24, 21, lambda a, b, s=s: (s * .775 + .050 * min(1, min(b, 1 - b) * 9) ** .5 * cos(a * 2 * pi), -2.08 + .44 * b, .755 + .062 * min(1, min(b, 1 - b) * 9) ** .5 * sin(a * 2 * pi)), 'vinyl2', wrap=True, caps=True, angle=70))
# coiled dock line and a cooler: things people leave in a boat
coil = [((.105 + .010 * sin(a * 1.7)) * cos(a) + .56, (.105 + .010 * sin(a * 1.7)) * sin(a) - 1.33, FLOOR + .0125 + .0021 * a + .003 * sin(a * 5)) for a in [q * .16 for q in range(200)]]; add(tube('DockLine', coil, .0075, 'rope', res=1))
c = Vector((-.52, -1.36, FLOOR)); add(box('Cooler', c + Vector((0, 0, .13)), (.40, .28, .23), 'white', .026, seg=5), box('CoolerLid', c + Vector((0, 0, .272)), (.415, .295, .055), 'navy', .020, seg=5), tube('CoolerHandle', [c + Vector((-.205, 0, .20)), c + Vector((-.225, 0, .25)), c + Vector((-.18, 0, .33)), c + Vector((.18, 0, .33)), c + Vector((.225, 0, .25)), c + Vector((.205, 0, .20))], .008, 'alu'), box('CoolerLatch', c + Vector((0, .150, .235)), (.04, .012, .06), 'rubber', .005))
exec(compile(open(os.path.join(TOOLS, 'boat_detail.py'), encoding='utf-8').read(), 'boat_detail.py', 'exec'))   # the fine detail

# ---------------------------------------------------------------- steering wheel (local Z is the axle)
def rim(a, b):
    t = b * 2 * pi; grip = 1 + .10 * sin(3 * t + pi / 2) ** 8; r = .0165 * grip * (1 + (.06 * abs(sin(t * 60)) if False else 0)); q = a * 2 * pi; R = .178 - (.012 if False else 0); return ((R + r * cos(q)) * cos(t), (R + r * cos(q)) * sin(t), r * sin(q) * 1.08)
wp = [grid('Rim', 18, 97, rim, 'carbon', wrap=True, recalc=False, angle=80), tube('RimSeam', [(.1615 * cos(a), .1615 * sin(a), 0) for a in [k * pi / 60 for k in range(120)]], .0016, 'thread', cyclic=True, res=0), cyl('Hub', (0, 0, -.055), (0, 0, -.004), .034, 'carbon', .046, n=36), cyl('HubCap', (0, 0, -.004), (0, 0, .010), .036, 'chrome', .026, n=36), cyl('HubBadge', (0, 0, .009), (0, 0, .0115), .018, 'navy', n=28)]
for k in range(3):
    a = k * 2 * pi / 3 - pi / 2; d, q = Vector((cos(a), sin(a), 0)), Vector((-sin(a), cos(a), 0)); w0, w1 = .021, .013
    for sg in (-1, 1): p0, p1 = d * .036 + q * sg * w0, d * .166 + q * sg * w1; p0.z = -.008; p1.z = -.002; wp.append(tube('Spoke', [p0, p0.lerp(p1, .5) - q * sg * .003, p1], .0068, 'alu'))
    p0, p1 = d * .125, d * .166; wp.append(mesh('SpokeWeb', [tuple(p0 - q * .014 + Z3) for Z3 in (Vector((0, 0, -.001)),)] + [tuple(p1 - q * .013), tuple(p1 + q * .013), tuple(p0 + q * .014 + Vector((0, 0, -.001)))], [[0, 1, 2, 3]], 'alu')); so = wp[-1].modifiers.new('s', 'SOLIDIFY'); so.thickness = .006; bpy.context.view_layer.update(); wp[-1] = finish(bake(wp[-1]), 'alu')
    wp += [screw(d * .027 + Vector((0, 0, .000)), (0, 0, 1), .0045)]
wp += d_wheel(); wheel = join(wp, 'SteeringWheel'); wheel.location = WH + Vector((0, 0, DL)); wheel.rotation_euler = (rad(60), 0, 0)

# ---------------------------------------------------------------- outboard: sculpted cowl, graphics, midsection, bracket, rigging
PV = (0, -2.92, .70); op = []
#        z     half width  front y   back y   squareness  slope
CW = [(.905, .185, -2.860, -3.470, 3.2, 0), (.925, .205, -2.845, -3.490, 3.4, 0), (.985, .218, -2.835, -3.510, 3.6, .01), (1.06, .224, -2.832, -3.525, 3.6, .02), (1.14, .222, -2.842, -3.530, 3.5, .04), (1.22, .214, -2.862, -3.520, 3.3, .07), (1.30, .200, -2.890, -3.495, 3.1, .10), (1.37, .180, -2.925, -3.455, 2.9, .13), (1.42, .154, -2.970, -3.405, 2.7, .15), (1.448, .118, -3.025, -3.345, 2.5, .16), (1.462, .070, -3.085, -3.275, 2.3, .16), (1.466, .012, -3.160, -3.200, 2.2, .16)]
def cw(z):
    for a, b in zip(CW, CW[1:]):
        if a[0] <= z <= b[0]: t = (z - a[0]) / (b[0] - a[0]); return [p + (q - p) * t for p, q in zip(a, b)]
    return list(CW[0] if z < CW[0][0] else CW[-1])
def crease(z, y): return .008 * math.exp(-((z - (1.150 + .20 * (y + 3.17))) / .016) ** 2) - .006 * math.exp(-((z - (1.110 + .20 * (y + 3.17))) / .022) ** 2)   # shoulder line along the side
def cowl_pt(a, z0, off=0.):
    _, hw, yf, yb, e, sl = cw(z0); yc = (yf + yb) / 2; c_, s_ = cos(a), sin(a); y = yc + math.copysign(abs(c_) ** (2 / e), c_) * (yf - yb) / 2; x = math.copysign(abs(s_) ** (2 / e), s_) * hw; z = z0 + sl * (y + 3.17); k = crease(z, y) * abs(s_) ** 1.5 + off; return (x + math.copysign(k, x) * min(1, abs(x) / .05), y, z)
def cowl_side(y, z, off):                                                  # x on the cowl's flank for a given y, z
    z0 = z
    for _ in range(4): z0 = z - cw(z0)[5] * (y + 3.17)
    _, hw, yf, yb, e, sl = cw(z0); q = min(1, abs((y - (yf + yb) / 2) / ((yf - yb) / 2))); return hw * (1 - q ** e) ** (1 / e) + crease(z, y) + off
zz = sorted({c[0] for c in CW} | {.905 + (1.462 - .905) * k / 44 for k in range(45)}); op.append(grid('Cowl', 72, len(zz), lambda a, b: cowl_pt(a * 2 * pi, zz[min(len(zz) - 1, int(round(b * (len(zz) - 1))))]), 'black', wrap=True, caps=True, angle=65))
op += [grid('CowlSeal', 60, 5, lambda a, b: tuple(Vector(cowl_pt(a * 2 * pi, .925)) * 1.0 + Vector((math.copysign(.004 * sin(b * pi), sin(a * 2 * pi)), 0, (b - .5) * .016))), 'rubber', wrap=True), grid('Pan', 60, 7, lambda a, b: (lambda p: (p[0] * (.72 + .29 * b ** .6), -3.15 + (p[1] + 3.15) * (.76 + .25 * b ** .6), .800 + .118 * b))(cowl_pt(a * 2 * pi, .925)), 'silver', wrap=True, caps=True, angle=50)]
def flank(y0, y1, f0, f1, m, off=.0018, n=36):
    for s in (1, -1):
        V, F = [], []
        for i in range(n + 1): y = y0 + (y1 - y0) * i / n; V += [(s * cowl_side(y, f0(i / n), off), y, f0(i / n)), (s * cowl_side(y, f1(i / n), off), y, f1(i / n))]
        for i in range(n): q = [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]; F.append(q if s > 0 else q[::-1])
        op.append(mesh('Decal', V, F, m, angle=80))
flank(-2.90, -3.40, lambda t: .990 + .012 * t, lambda t: 1.012 + .030 * t, 'red'); flank(-2.90, -3.37, lambda t: 1.022 + .034 * t, lambda t: 1.029 + .038 * t, 'silver')
for s in (1, -1):
    cy_ = -3.12; op.append(text('300', .125, 'white', lambda a, b, s=s: (s * cowl_side(cy_ + s * a, 1.282 + b + .06 * (s * a), .0024), cy_ + s * a, 1.282 + b + .06 * (s * a)), 0, 1.0, 'sport')); op.append(text('FOUR STROKE', .034, 'silver', lambda a, b, s=s: (s * cowl_side(-3.12 + s * a, 1.206 + b, .0075), -3.12 + s * a, 1.206 + b), 0, 1.08, 'sport'))
    for k in range(5): y = -3.375 - .018 * k; op.append(box('Louvre', (s * cowl_side(y, 1.30 - .012 * k, -.001), y, 1.30 - .012 * k), (.010, .007, .060), 'rubber', .002, rot=(rad(20), 0, 0), seg=1))
op += [box('Intake', (0, -3.462, 1.30), (.19, .050, .060), 'rubber', .018, rot=(rad(-22), 0, 0)), box('CowlLatch', (0, -3.500, .935), (.060, .022, .034), 'steel', .007)]
def foil(name, zs, m, n=36):                                               # stacked streamlined sections: (z, chord, thick, y)
    V, F = [], []
    for z, c, t, y in zs:
        for k in range(n): a = k / n * 2 * pi; V.append((t / 2 * sin(a) * (1 - .30 * cos(a)), y + c / 2 * cos(a), z))
    for i in range(len(zs) - 1):
        for k in range(n): F.append([i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k])
    F += [list(range(n))[::-1], [(len(zs) - 1) * n + k for k in range(n)]]; return mesh(name, V, F, m, recalc=True, angle=45)
op += [foil('Leg', [(-.17, .30, .062, -3.17), (-.08, .315, .070, -3.165), (.02, .335, .082, -3.16), (.18, .35, .105, -3.155), (.36, .37, .135, -3.15), (.55, .39, .175, -3.14), (.70, .42, .215, -3.135), (.82, .47, .28, -3.14)], 'black'),
       foil('LegCollar', [(.300, .41, .165, -3.150), (.320, .425, .180, -3.150), (.352, .425, .182, -3.150), (.372, .41, .168, -3.150)], 'carbon'), foil('Skeg', [(-.47, .09, .008, -3.300), (-.44, .15, .013, -3.270), (-.36, .235, .022, -3.225), (-.28, .29, .030, -3.195), (-.20, .33, .040, -3.18)], 'black')]
def plate(name, z, half, y0, y1, th, m):                                    # anti-ventilation plate: rounded, wider aft
    o = [(half * (.45 + .55 * min(1, t * 2.2)) * min(1, (1 - t) * 6) ** .5, y0 + (y1 - y0) * t) for t in [k / 24 for k in range(25)]]; o = o + [(-x, y) for x, y in o[::-1]]; n = len(o); return mesh(name, [(x, y, z) for x, y in o] + [(x, y, z - th) for x, y in o], [list(range(n)), [n + i for i in range(n)][::-1]] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)], m, recalc=True)
op += [plate('CavPlate', .035, .145, -2.98, -3.60, .012, 'black'), plate('SplashPlate', .235, .105, -2.97, -3.40, .009, 'black'), foil('TrimAnode', [(-.055, .075, .010, -3.535), (.022, .095, .018, -3.530)], 'zinc', 16)]
prof = [(-2.835, .003), (-2.845, .020), (-2.875, .040), (-2.93, .056), (-3.02, .068), (-3.14, .073), (-3.28, .072), (-3.38, .067), (-3.445, .060)]
op.append(grid('GearCase', 40, len(prof), lambda a, b: (lambda p: (p[1] * cos(a * 2 * pi), p[0], -.20 + p[1] * sin(a * 2 * pi)))(prof[int(round(b * (len(prof) - 1)))]), 'black', wrap=True, caps=True))
for s in (1, -1):
    for k in range(5): op.append(box('WaterIntake', (s * (.0345), -3.07 - .020 * k, -.075), (.006, .010, .055), 'rubber', .001, rot=(rad(14), 0, 0), seg=1))
    for z in (.45, .56, .67): op.append(screw((s * (.070 + .09 * (z - .3)), -3.05, z), (s, .4, 0), .010))
    op += [box('ClampPlate', (s * .125, -2.845, .62), (.032, .100, .46), 'carbon', .012), box('ClampArm', (s * .098, -2.925, .74), (.026, .15, .16), 'black', .014), cyl('TiltTubeEnd', (s * .118, -2.945, .845), (s * .185, -2.945, .845), .021, 'steel', n=24), cyl('TiltNut', (s * .183, -2.945, .845), (s * .198, -2.945, .845), .026, 'steel', n=6)]
    for z in (.46, .56, .76): op += [cyl('MountBolt', (s * .125, -2.895, z), (s * .125, -2.907, z), .013, 'steel', n=6), cyl('Washer', (s * .125, -2.893, z), (s * .125, -2.897, z), .018, 'chrome', n=20)]
op += [cyl('TiltTube', (-.13, -2.945, .845), (.13, -2.945, .845), .024, 'carbon', n=28), cyl('Swivel', (0, -2.955, .38), (0, -2.955, .90), .050, 'black', n=28), cyl('TrimRam', (0, -2.885, .42), (0, -2.915, .64), .026, 'carbon', n=24), cyl('TrimRod', (0, -2.915, .63), (0, -2.935, .77), .013, 'chrome', n=20), cyl('SteerRam', (-.23, -2.880, .895), (.23, -2.880, .895), .019, 'chrome', n=24), cyl('SteerBody', (-.11, -2.880, .895), (.11, -2.880, .895), .028, 'carbon', n=28)]
op += [cyl('RigCollar', (0, -2.875, .950), (0, -2.838, .962), .058, 'rubber', .048, n=28), cyl('FuelCollar', (-.052, -2.872, .940), (-.056, -2.840, .946), .016, 'rubber', .013, n=18)]
# the bracket is bolted to the transom, so it belongs to the boat; only what hangs from the swivel turns with the wheel
STILL = ('ClampPlate', 'ClampArm', 'TiltTube', 'TiltNut', 'MountBolt', 'Washer', 'TrimRam', 'TrimRod', 'SteerRam', 'SteerBody')
parts += [o for o in op if o.name.startswith(STILL)]; op = [o for o in op if not o.name.startswith(STILL)]
# == DETAILS ==
for f in (d_rigging, d_motor, d_helm, d_deck, d_cockpit): f()
# == JOIN ==
d_surfaces(); body = join(parts, 'BoatBody')
motor = join(op, 'Outboard'); set_pivot(motor, PV)
pp = [grid('PropHub', 32, 9, lambda a, b: ((.058 - .010 * b ** 2) * cos(a * 2 * pi), -3.445 - .150 * b, -.20 + (.058 - .010 * b ** 2) * sin(a * 2 * pi)), 'chrome', wrap=True), cyl('Exhaust', (0, -3.590, -.20), (0, -3.592, -.20), .044, 'rubber', n=28), cyl('PropNut', (0, -3.585, -.20), (0, -3.612, -.20), .017, 'steel', n=6), cyl('PropShaft', (0, -3.60, -.20), (0, -3.622, -.20), .009, 'steel', n=14), cyl('PropFlare', (0, -3.590, -.20), (0, -3.600, -.20), .049, 'chrome', .055, n=32)]
for b in range(3):
    V, F = [], []; nr, nc = 18, 15
    for i in range(nr):
        t = i / (nr - 1); r = .046 + .139 * t; ch = .165 * max(.02, sin(pi * min(1, .26 + .74 * t))) ** .62; pitch = math.atan2(.45 / (2 * pi), r)
        for j in range(nc): s = (j / (nc - 1) - .5); a = b * 2 * pi / 3 + s * ch * cos(pitch) / r + .42 * t * t; cup = .010 * max(0, s - .30) / .2; V.append((r * cos(a), -3.515 + s * ch * sin(pitch) - .040 * t - cup + .010 * (s * 2) ** 2, -.20 + r * sin(a)))
    for i in range(nr - 1): F += [[i * nc + j, i * nc + j + 1, (i + 1) * nc + j + 1, (i + 1) * nc + j] for j in range(nc - 1)]
    bl = mesh('Blade', V, F, 'chrome'); so = bl.modifiers.new('s', 'SOLIDIFY'); so.thickness = .0055; so.offset = 0; bpy.context.view_layer.update(); pp.append(finish(bake(bl), 'chrome', 50))
prop = join(pp, 'Propeller'); set_pivot(prop, (0, -3.52, -.20))

# ---------------------------------------------------------------- helpers for the game
# WaterMask: invisible lid that stops the lake drawing inside the cockpit
V, F = [], []
for y in cy: b = lines(Uy(y)); x = b[0] - SD * .5; V += [(-x, y, b[1] - .01), (x, y, b[1] - .01)]
for i in range(len(cy) - 1): F.append([2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2])
mask = mesh('WaterMask', V, F)
# HullCollider: closed low-poly hull used for the buoyancy / planing forces
cu = [0, .1, .2, .3, .4, .5, .6, .7, .78, .86, .93, .985]; V, F = [], []; m = 4
for u in cu:
    bs, zs, zk, bc, zc, f = lines(u); ring = [(0, zk), (bc * .5, (zk + zc) / 2), (bc + .04, zc), ((bc + bs) / 2 + .02, (zc + zs) / 2), (bs, zs)]
    V += [(x, Y0 + LEN * u, z) for x, z in ring] + [(-x, Y0 + LEN * u, z) for x, z in ring[:0:-1]]
n = 9
for i in range(len(cu) - 1): F += [[i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k] for k in range(n)]
F += [list(range(n)), [(len(cu) - 1) * n + k for k in range(n)]]
col = mesh('HullCollider', V, F, recalc=True)

root = bpy.data.objects.new('Motorboat', None); bpy.context.collection.objects.link(root)
bpy.context.view_layer.update()
for o in [body, wheel, motor, mask, col] + NEEDLES: o.parent = root
prop.parent = motor; prop.location = Vector((0, -3.52, -.20)) - Vector(PV)
bpy.context.view_layer.update()
# loom and fuel line bend between the boat and the motor: a tiny skeleton with one bone that stays and one that turns (src/boat.js)
sk = bpy.data.objects.new('RigSkeleton', bpy.data.armatures.new('RigSkeleton')); bpy.context.collection.objects.link(sk); sk.parent = root
bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = sk; sk.select_set(True); bpy.ops.object.mode_set(mode='EDIT')
for n_ in ('RigStill', 'RigTurn'): b_ = sk.data.edit_bones.new(n_); b_.head = PV; b_.tail = Vector(PV) + Vector((0, 0, .1))
bpy.ops.object.mode_set(mode='OBJECT')
for o, w_ in RIG:
    a_, b_ = o.vertex_groups.new(name='RigTurn'), o.vertex_groups.new(name='RigStill')
    for i, q in enumerate(w_): a_.add([i], q, 'REPLACE'); b_.add([i], 1 - q, 'REPLACE')
loom = join([o for o, _ in RIG], 'RigLoom'); loom.parent = sk; loom.modifiers.new('Skeleton', 'ARMATURE').object = sk; sk.hide_render = True
for o in (body, wheel, motor, prop, loom): unwrap(o)
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=ROOT + '/assets/motorboat.glb', export_format='GLB', export_apply=False, export_yup=True, export_image_format='JPEG', export_jpeg_quality=88)
mask.hide_render = col.hide_render = True; mask.hide_set(True); col.hide_set(True)
vol = bmesh.new(); vol.from_mesh(col.data); print('collider volume', vol.calc_volume()); 
print('TRIS', sum(len(p.vertices) - 2 for o in (body, wheel, motor, prop) for p in o.data.polygons))

# ---------------------------------------------------------------- preview render setup
sc = bpy.context.scene; w = bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True
bg = next(x for x in w.node_tree.nodes if x.type == 'BACKGROUND'); bg.inputs[0].default_value = (.55, .68, .85, 1); bg.inputs[1].default_value = .8
sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN')); sun.data.energy = 3.5; sun.rotation_euler = (rad(45), rad(12), rad(35)); bpy.context.collection.objects.link(sun)
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); bpy.context.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 45
bpy.ops.wm.save_as_mainfile(filepath=ROOT + '/assets/motorboat.blend')
if '--' in sys.argv:
    out = sys.argv[sys.argv.index('--') + 1]
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 40; sc.cycles.use_denoising = True; sc.render.resolution_x, sc.render.resolution_y = 1300, 800
    sc.view_settings.view_transform = 'AgX'
    for k, p in enumerate([(6.2, 6.5, 2.6), (-5.2, -7.2, 3.4), (2.6, -3.6, 4.2), (7.5, 1, -.9)]):
        cam.location = p; cam.rotation_euler = (Vector((0, -.1, .55)) - Vector(p)).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = f'{out}/boat{k}.png'; bpy.ops.render.render(write_still=True)
