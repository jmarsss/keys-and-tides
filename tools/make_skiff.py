"""Builds the starter boat, a worn 14-foot aluminium skiff with a 25 hp tiller motor, and exports assets/skiff.glb (+ .blend).
Run:  Blender --background --factory-startup --python tools/make_skiff.py
Blender axes: +Y = bow, +Z = up. Metres, z=0 is the bottom of the keel. Its outline is the motorboat's, S times as big, because the water, the spray and the trail use that outline (src/boat.js).
"""
import bpy, bmesh, math, os, random, sys
from mathutils import Vector
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); S = .72; AFT, FORE = -2.8 * S, 3.2 * S; R = random.Random(3)
sys.path.insert(0, ROOT + '/tools'); from sign_fonts import font
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
rad = math.radians; clamp = lambda v, a=0., b=1.: min(b, max(a, v)); V3 = Vector
def mat(name, col, rough, metal=0., coat=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    for k, v in (('Base Color', (*col, 1)), ('Roughness', rough), ('Metallic', metal), ('Coat Weight', coat)): b.inputs[k].default_value = v
    return m
M = {k: mat(*v) for k, v in dict(alu=('SkiffAlu', (.52, .54, .55), .46, .85), inner=('SkiffInner', (.40, .43, .42), .62, .5), paint=('SkiffGreen', (.055, .095, .062), .50, 0, .15), wood=('SkiffWood', (.24, .155, .085), .72), black=('SkiffBlack', (.014, .014, .016), .38, 0, .4), rubber=('SkiffRubber', (.022, .022, .022), .8), red=('SkiffRed', (.42, .025, .018), .42), white=('SkiffWhite', (.70, .70, .66), .5), steel=('SkiffSteel', (.62, .63, .64), .28, 1), rope=('SkiffRope', (.46, .40, .28), .9), rust=('SkiffRust', (.20, .085, .04), .85, .2), blue=('SkiffBlue', (.03, .11, .22), .5)).items()}
def mesh(name, v, f, m, sharp=32, recalc=False):
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f)
    if recalc: bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    if m: me.materials.append(M[m])
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=rad(sharp)); return ob
def bake(ob):
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); me.transform(ob.matrix_basis); n = ob.name; bpy.data.objects.remove(ob); o = bpy.data.objects.new(n, me); bpy.context.collection.objects.link(o); return o
def fin(ob, m, a=35):
    ob.data.materials.clear(); ob.data.materials.append(M[m])
    for p in ob.data.polygons: p.use_smooth = True
    ob.data.set_sharp_from_angle(angle=rad(a)); return ob
def box(loc, size, m, bevel=.004, rot=(0, 0, 0), top=(1, 1), seg=2):
    bpy.ops.mesh.primitive_cube_add(size=1); ob = bpy.context.object
    for v in ob.data.vertices: t = v.co.z + .5; v.co = V3((v.co.x * size[0] * (1 + (top[0] - 1) * t), v.co.y * size[1] * (1 + (top[1] - 1) * t), v.co.z * size[2]))
    if bevel: b = ob.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'NONE'
    ob.location = loc; ob.rotation_euler = rot; bpy.context.view_layer.update(); return fin(bake(ob), m)
def tube(pts, r, m, res=3, cyc=False):
    cu = bpy.data.curves.new('t', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = res; cu.use_fill_caps = True; s = cu.splines.new('POLY'); s.points.add(len(pts) - 1); s.use_cyclic_u = cyc
    for p, q in zip(s.points, pts): p.co = (*q, 1)
    ob = bpy.data.objects.new('t', cu); bpy.context.collection.objects.link(ob); bpy.context.view_layer.update(); return fin(bake(ob), m, 60)
def cyl(a, b, r, m, r2=None, n=20):
    a, b = V3(a), V3(b); d = b - a; bpy.ops.mesh.primitive_cone_add(vertices=n, radius1=r, radius2=r if r2 is None else r2, depth=d.length); ob = bpy.context.object; ob.rotation_mode = 'QUATERNION'; ob.rotation_quaternion = d.to_track_quat('Z', 'Y'); ob.location = (a + b) / 2; bpy.context.view_layer.update(); return fin(bake(ob), m)
def text(s, at, size, m, right, up, kind='number'):
    cu = bpy.data.curves.new('x', 'FONT'); cu.body = s; cu.font = font(kind); cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.extrude = .0006; cu.resolution_u = 3; ob = bpy.data.objects.new('x', cu); bpy.context.collection.objects.link(ob); bpy.context.view_layer.update(); o = bake(ob); right, up = V3(right).normalized(), V3(up).normalized(); n = right.cross(up)
    for v in o.data.vertices: v.co = V3(at) + right * v.co.x + up * v.co.y + n * v.co.z
    return fin(o, m)
def join(parts, name):
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts: p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join(); o = bpy.context.object; o.name = o.data.name = name; return o
def pivot(ob, p): p = V3(p); [setattr(v, 'co', v.co - p) for v in ob.data.vertices]; ob.location = p

# ---------------------------------------------------------------- hull: a shallow V in riveted sheet
def sec(y):
    """half width at the top edge, its height, keel height, half width and height of the chine"""
    u = clamp(((y / S + 2.8) / 6 - .35) / .65); w = max(.012, 1.10 * S * (1 - u ** 2.6)); top = .545 + .20 * u ** 2.2; k = .50 * max(0, u - .52) ** 2.1 * 2.2; cw = w * (.80 - .30 * u ** 1.6); return w, top, k, cw, min(top - .05, k + .065 + .30 * u ** 1.8)
N = 46; Y = [AFT + (FORE - AFT) * (1 - (1 - i / (N - 1)) ** 1.25) for i in range(N)]
def ring(y, off=0.):
    w, top, k, cw, cz = sec(y); off *= clamp(w / .30); w, cw = max(.006, w - off), max(.004, cw - off); k += off * 1.1; cz = min(cz + off * .9, top - .02); out = [(0, k), (cw * .33, k + (cz - k) * .30), (cw * .66, k + (cz - k) * .64), (cw, cz)]
    for i in range(1, 9): t = i / 8; press = (.010 if i in (3, 6) else 0) * (1 if off == 0 else -1); out.append((cw + (w - cw) * t ** .8 + press, cz + (top - cz) * t))      # two pressed ribs stiffen the sides
    return out
def shell(off, m, flip, y0=0, y1=N):
    v, f = [], []; n = len(ring(0))
    for y in Y[y0:y1]: r = ring(y, off); v += [(x, y, z) for x, z in r] + [(-x, y, z) for x, z in r[1:]]
    c = 2 * n - 1
    for i in range(y1 - y0 - 1):
        for k in range(n - 1): f.append((i * c + k, i * c + k + 1, (i + 1) * c + k + 1, (i + 1) * c + k))
        ids = [0] + list(range(n, c))
        for a, b in zip(ids, ids[1:]): f.append((i * c + b, i * c + a, (i + 1) * c + a, (i + 1) * c + b))
    if flip: f = [q[::-1] for q in f]
    return mesh('shell', v, f, m, 24)
P = [shell(0, 'paint', False), shell(.006, 'inner', True, 0, N - 11)]
for off, m, fl in ((0, 'paint', 0), (.006, 'inner', 1)):                       # transom
    r = ring(AFT, off); v = [(x, AFT + off * 1.5, z) for x, z in r] + [(-x, AFT + off * 1.5, z) for x, z in r[:0:-1]]; q = list(range(len(v))); P.append(mesh('transom', v, [q[::-1] if fl else q], m))
rim = [V3((sec(y)[0], y, sec(y)[1])) for y in Y]; P += [tube(rim, .016, 'alu'), tube([V3((-p.x, p.y, p.z)) for p in rim], .016, 'alu')]; w, t = sec(AFT)[:2]; P.append(tube([(-w, AFT, t), (w, AFT, t)], .016, 'alu'))
for sg in (-1, 1):
    P.append(tube([V3((sg * (sec(y)[3] + .004), y, sec(y)[4])) for y in Y[:-2]], .008, 'alu', 2)); P.append(tube([V3((sg * sec(y)[3] * .5, y, (sec(y)[2] + sec(y)[4]) / 2 - .008)) for y in Y[:-8]], .008, 'alu', 1))      # chine and strakes
P.append(tube([(0, y, sec(y)[2] - .008) for y in Y], .013, 'alu', 2)); P.append(tube([(0, FORE - .02, sec(FORE)[2]), (0, FORE + .015, sec(FORE)[1] + .01)], .015, 'alu'))
riv = []
def rivets(pts, step, m='alu'):
    acc = 0
    for a, b in zip(pts, pts[1:]):
        a, b = V3(a), V3(b); L = (b - a).length
        while acc < L: riv.append(a.lerp(b, acc / L)); acc += step
        acc -= L
for sg in (-1, 1): rivets([V3((sg * (sec(y)[0] + .002), y, sec(y)[1] - .035)) for y in Y[:-3]], .055); rivets([V3((sg * (sec(y)[3] + (sec(y)[0] - sec(y)[3]) * .12 + .003), y, sec(y)[4] + .028)) for y in Y[:-5]], .055)
v, f = [], []
for p in riv: i = len(v); v += [tuple(p + V3(d) * .0052) for d in ((1, 0, 0), (0, 1, 0), (-1, 0, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))]; f += [(i + a, i + b, i + c) for a, b, c in ((0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (1, 0, 5), (2, 1, 5), (3, 2, 5), (0, 3, 5))]
P.append(mesh('rivets', v, f, 'alu', 90))
def inside(y, z):                                                              # half width of the inside at a height
    r = ring(y, .010)
    for (x0, z0), (x1, z1) in zip(r, r[1:]):
        if z0 <= z <= z1: return x0 + (x1 - x0) * (z - z0) / max(1e-5, z1 - z0)
    return r[-1][0]
for y in (-1.72, -1.42, -1.12, -.82, -.52, -.22, .08, .38, .68, .98):    # ribs across the bottom and up the sides
    r = ring(y, .012); pts = [(-x, y, z) for x, z in r[:0:-1] if z < .42] + [(x, y, z) for x, z in r if z < .42]; P.append(tube(pts, .010, 'inner', 1))
FL = .155                                                                     # plywood floor between the benches, worn grey
for k in range(5): x = (k - 2) * .165; g = R.uniform(-.02, .02); P.append(box((x, -.28, FL - .008), (.160, 2.34, .016), 'wood', .003))
for y0, d, z in ((-1.52, .32, .43), (.02 - .12, .24, .43), (1.22, .42, .46)):   # benches: folded sheet with a board on top
    w0 = min(inside(y0 - d / 2, z), inside(y0 + d / 2, z)) - .004; P += [box((0, y0, z - .012), (w0 * 2, d, .022), 'inner', .004), box((0, y0, z + .008), (w0 * 2 - .10, d - .05, .018), 'wood', .004)]
    for e in (-1, 1): yb = y0 + e * (d / 2 - .006); lo = max(FL - .01, sec(yb)[2] + .02); hs = [lo + (z - .02 - lo) * q / 6 for q in range(7)]; ws = [max(.005, inside(yb, h) - .012) for h in hs]; P.append(mesh('front', [(-a, yb, h) for a, h in zip(ws, hs)] + [(a, yb, h) for a, h in zip(ws, hs)] + [(-a, yb - e * .005, h) for a, h in zip(ws, hs)] + [(a, yb - e * .005, h) for a, h in zip(ws, hs)], [q for j in range(6) for q in ((j, j + 7, j + 8, j + 1)[::e], (j + 14, j + 15, j + 22, j + 21)[::e])], 'inner', 30, True))
P.append(box((0, AFT + .035, .44), (.46, .05, .22), 'wood', .006)); P += [box((sg * (sec(AFT + .1)[0] - .09), AFT + .10, sec(AFT)[1] - .004), (.17, .17, .010), 'alu', .003, (0, 0, sg * .1)) for sg in (-1, 1)]
P.append(box((0, FORE - .36, sec(FORE - .36)[1] - .012), (sec(FORE - .40)[0] * 1.55, .30, .012), 'alu', .003, top=(.98, 1)))      # bow plate with a cleat and a handle
bz = sec(FORE - .36)[1]; P += [cyl((0, FORE - .36 + s, bz - .01), (0, FORE - .36 + s, bz + .035), .008, 'steel') for s in (-.03, .03)] + [tube([(0, FORE - .46, bz + .042), (0, FORE - .26, bz + .042)], .009, 'steel')]
for sg in (-1, 1):                                                              # oars tucked along the sides, their locks, a grab handle, the registration
    y0 = .50; x0 = sec(y0)[0]; P += [box((sg * x0, y0, sec(y0)[1] + .004), (.05, .09, .030), 'steel', .005), tube([(sg * (x0 + .002) + .034 * math.sin(a) * 1, y0 + .034 * math.cos(a), sec(y0)[1] + .055) for a in [i * .35 - 2.6 for i in range(16)]], .006, 'steel')]
    a, b = V3((sg * (inside(-1.25, .33) - .07), -1.25, .33)), V3((sg * (inside(.74, .37) - .10), .60, .37)); d = (b - a).normalized(); P += [tube([a, b], .017, 'wood'), box(tuple(b - d * .10), (.020, .44, .120), 'red' if sg > 0 else 'wood', .009, (0, 0, math.atan2(-d.x, d.y)), seg=3), tube([a - d * .12, a], .014, 'rubber')]
    yy = 1.28; q = lambda y, t: V3((sg * (sec(y)[3] + (sec(y)[0] - sec(y)[3]) * t ** .8 + .0035), y, sec(y)[4] + (sec(y)[1] - sec(y)[4]) * t)); al = (q(yy + .1, .62) - q(yy - .1, .62)) * -sg; P.append(text('FL 0417 KT', q(yy, .62) + V3((sg * .004, 0, 0)), .098, 'white', al * -1, q(yy, .8) - q(yy, .45)))
# life in the boat: fuel tank and hose, bucket, rope, tackle box, cooler, landing net, a patch of duct tape
P += [box((.42, -1.16, FL + .115), (.25, .36, .20), 'red', .030, seg=4), cyl((.42, -1.10, FL + .21), (.42, -1.10, FL + .245), .030, 'black'), tube([(.44, -1.24, FL + .22), (.42, -1.32, FL + .30), (.30, -1.52, .47), (.14, -1.78, .52), (.06, -1.98, .60)], .008, 'black')]
P += [cyl((-.45, -.52, FL), (-.45, -.52, FL + .29), .105, 'white', .135, 28), tube([(-.45 + .137 * math.cos(a), -.52, FL + .285 - .12 * math.sin(a)) for a in [i * math.pi / 14 for i in range(15)]], .003, 'steel')]
P.append(tube([((.13 + .012 * math.sin(a * 1.7)) * math.cos(a) - .16, (.13 + .012 * math.sin(a * 1.7)) * math.sin(a) + .92 - .28, FL + .014 + .0028 * a) for a in [i * .3 for i in range(90)]], .0085, 'rope', 1)); P.append(tube([(-.03, .62, FL + .08), (0, 1.0, .30), (.05, 1.24, .50), (.01, FORE - .40, bz + .02)], .0085, 'rope', 1))
P += [box((.34, .36, FL + .10), (.22, .38, .17), 'blue', .012), box((.34, .36, FL + .192), (.225, .385, .030), 'white', .010), tube([(.34, .28, FL + .21), (.34, .29, FL + .245), (.34, .43, FL + .245), (.34, .44, FL + .21)], .008, 'black')]
P += [box((-.32, .36, FL + .13), (.30, .42, .24), 'white', .030, seg=4), box((-.32, .36, FL + .268), (.312, .432, .050), 'red', .018, seg=4)]
P += [tube([(-.60, -.95, .40), (-.52, .10, .47)], .010, 'alu'), tube([(-.50 + .0 + .13 * math.sin(a), .28 - .17 * math.cos(a), .475) for a in [i * .3 for i in range(21)]], .007, 'alu')]
for i in range(7): P.append(tube([(-.50 + .125 * math.sin(a0), .28 - .165 * math.cos(a0), .474) for a0 in (0,)] + [(-.50 + .06 * math.cos(i * .9), .28 + .08 * math.sin(i * .9), .40), (-.50 + .125 * math.sin(i * .9), .28 - .165 * math.cos(i * .9), .474)], .0018, 'black', 0))
P.append(box((inside(-.6, .36) - .006, -.6, .36), (.006, .13, .085), 'steel', .002, (0, -.12, 0)))
for i in range(16): y = R.uniform(AFT + .1, .45); sg = R.choice((-1, 1)); t = R.uniform(.2, .9); w, top, k, cw, cz = sec(y); L = R.uniform(.05, .22); P.append(tube([(sg * (cw + (w - cw) * t ** .8 + .0045), y, cz + (top - cz) * t), (sg * (cw + (w - cw) * (t - .02) ** .8 + .0045), y + L, cz + (top - cz) * (t - .02))], .0016, 'alu', 0))      # scratches down to bare metal
body = join(P, 'BoatBody')

# ---------------------------------------------------------------- motor: an old 25 hp two-stroke with a tiller
PV = (0, AFT - .06, .52); ay = AFT - .20
def cowl():
    v, f = [], []; rows = [(.62, .115, .19, .0), (.64, .135, .215, .0), (.72, .142, .225, .0), (.82, .140, .222, .0), (.89, .125, .205, .01), (.935, .095, .165, .015), (.955, .05, .09, .02)]; n = 32
    for z, a, b, o in rows:
        for k in range(n): t = 2 * math.pi * k / n; c, s = math.cos(t), math.sin(t); e = .62; v.append((math.copysign(abs(c) ** e, c) * a, ay - .02 + o + math.copysign(abs(s) ** e, s) * b, z))
    for i in range(len(rows) - 1): f += [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for k in range(n)]
    f += [tuple(range((len(rows) - 1) * n, len(rows) * n)), tuple(range(n))[::-1]]; return mesh('cowl', v, f, 'black', 40)
O = [cowl(), box((0, ay - .02, .628), (.27, .43, .018), 'white', .004), box((0, ay, .585), (.20, .32, .08), 'rubber', .015), box((0, ay - .01, .33), (.095, .17, .50), 'black', .025, top=(1.25, 1.35), seg=3), box((0, ay - .05, .075), (.20, .34, .012), 'black', .004), box((0, ay - .02, -.02), (.055, .17, .28), 'black', .018, top=(1.2, 1.1), seg=3), box((0, ay + .01, -.25), (.016, .15, .16), 'black', .006, (.18, 0, 0))]
O += [cyl((0, ay + .13, -.14), (0, ay - .15, -.14), .046, 'black', .034, 24), cyl((0, ay + .21, -.14), (0, ay + .13, -.14), .008, 'black', .046, 24)]
O += [box((sg * .10, AFT - .035, .50), (.030, .11, .24), 'steel', .006) for sg in (-1, 1)] + [cyl((sg * .10, AFT + .02, .50), (sg * .10, AFT + .10, .50), .010, 'steel') for sg in (-1, 1)] + [box((sg * .10, AFT + .105, .50), (.012, .010, .075), 'steel', .003) for sg in (-1, 1)] + [cyl((-.13, AFT - .05, .57), (.13, AFT - .05, .57), .013, 'steel')]
O += [tube([(.02, ay + .20, .665), (.035, AFT + .12, .70), (.05, AFT + .34, .725)], .017, 'black'), cyl((.05, AFT + .32, .724), (.066, AFT + .50, .742), .021, 'rubber', .019, 24)] + [cyl((.0505 + .0145 * i / 9, AFT + .335 + .016 * i, .7255 + .0016 * i), (.0512 + .0145 * i / 9, AFT + .342 + .016 * i, .7262 + .0016 * i), .0228, 'rubber', n=20) for i in range(9)]
O += [box((0, ay + .215, .80), (.11, .016, .045), 'rubber', .004), box((0, ay + .235, .80), (.085, .014, .022), 'red', .005)]      # pull cord handle
for sg in (-1, 1): O += [text('25', (sg * .1445, ay - .09, .80), .085, 'white', (0, sg, 0), (0, 0, 1), 'sport'), box((sg * .1425, ay - .02, .725), (.003, .36, .020), 'red', .001), text('KEY WEST', (sg * .1448, ay + .07, .80), .034, 'white', (0, sg, 0), (0, 0, 1), 'label')]
motor = join(O, 'Outboard'); pivot(motor, PV)
v, f = [], []; py = ay - .175                                                    # three-bladed propeller
for b in range(3):
    a0 = b * 2.0944; i0 = len(v)
    for i in range(7):
        t = i / 6; r = .028 + .098 * t; wd = .055 * math.sin(math.pi * (.18 + .72 * t)) + .010; pitch = math.atan(.040 / r)
        for s in (-1, 0, 1): a = a0 + s * wd * math.cos(pitch) / max(r, .05); v.append((r * math.sin(a), py + s * wd * math.sin(pitch) - .010 * t, -.14 + r * math.cos(a)))
    for i in range(6): f += [(i0 + i * 3 + k, i0 + i * 3 + k + 1, i0 + (i + 1) * 3 + k + 1, i0 + (i + 1) * 3 + k) for k in (0, 1)]
prop = join([mesh('blades', v, f, 'alu', 60), cyl((0, py + .04, -.14), (0, py - .04, -.14), .032, 'black', .022, 20)], 'Propeller'); pivot(prop, (0, py, -.14))

# ---------------------------------------------------------------- helpers for the game: a lid that keeps the lake out, and a simple closed hull for the forces
v, f = [], []; ys = [y for y in Y if AFT + .01 < y < FORE - .10]
for y in [AFT + .008] + ys: w, top = sec(y)[:2]; v += [(-w + .004, y, top - .012), (w - .004, y, top - .012)]
for i in range(len(ys)): f.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
mask = mesh('WaterMask', v, f, None); v, f = [], []; cu = [0, .1, .2, .3, .4, .5, .6, .7, .78, .86, .93, .985]; n = 9
for u in cu:
    y = AFT + (FORE - AFT) * u; w, top, k, cw, cz = sec(y); r = [(0, k), (cw * .5, (k + cz) / 2), (cw, cz), ((cw + w) / 2 + .01, (cz + top) / 2), (w, top)]; v += [(x, y, z) for x, z in r] + [(-x, y, z) for x, z in r[:0:-1]]
for i in range(len(cu) - 1): f += [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for k in range(n)]
f += [tuple(range(n)), tuple((len(cu) - 1) * n + k for k in range(n))]; col = mesh('HullCollider', v, f, None, recalc=True)
root = bpy.data.objects.new('Skiff', None); bpy.context.collection.objects.link(root)
for o in (body, motor, mask, col): o.parent = root
prop.parent = motor; prop.location = V3((0, py, -.14)) - V3(PV); bpy.context.view_layer.update()
for o in (body, motor, prop): o.data.calc_loop_triangles(); print('MODEL', o.name, len(o.data.loop_triangles))
print('PIVOT', PV, 'PROP', py)
bpy.ops.wm.save_as_mainfile(filepath=ROOT + '/assets/skiff.blend'); bpy.ops.export_scene.gltf(filepath=ROOT + '/assets/skiff.glb', export_format='GLB', export_yup=True)
