"""Builds the player: an angler dressed like people who fish the Keys all day (cap, sunglasses, sun gaiter, long-sleeved shirt, white boots), with a skeleton, and exports assets/angler.glb (+ .blend).
Run:  Blender --background --factory-startup --python tools/make_angler.py
Faces +Y, +Z is up, +X is the right-hand side. Metres, 1.78 m tall, arms held out to the sides at rest. src/angler.js moves the bones.
"""
import bpy, bmesh, math, os, random
from mathutils import Vector, noise
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); R = random.Random(5); V = Vector
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
clamp = lambda v, a=0., b=1.: min(b, max(a, v)); mix = lambda a, b, t: tuple(x + (y - x) * t for x, y in zip(a, b)); ss = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(clamp((v - a) / (b - a)))
def mat(name, col, rough, coat=0., metal=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = rough; b.inputs['Coat Weight'].default_value = coat; b.inputs['Metallic'].default_value = metal
    if col is None: a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
    else: b.inputs['Base Color'].default_value = (*col, 1)
    return m
M = dict(cloth=mat('AnglerCloth', None, .88), skin=mat('AnglerSkin', None, .52), boot=mat('AnglerBoot', None, .42), lens=mat('AnglerLens', (.012, .020, .032), .06, 1.), frame=mat('AnglerFrame', (.014, .014, .015), .4))
# ------------------------------------------------------------ skeleton
AD = V((.66, .04, -.75)).normalized(); SH = V((.185, -.01, 1.425)); EL = SH + AD * .285; WR = EL + (AD + V((0, .10, 0))).normalized() * .255; HD = (AD + V((0, .10, 0))).normalized()
HP, KN, AN = V((.098, 0, .930)), V((.105, .012, .500)), V((.108, -.018, .085))
B = {'Hips': (V((0, 0, .94)), V((0, 0, 1.06)), None), 'Spine': (V((0, 0, 1.06)), V((0, -.005, 1.24)), 'Hips'), 'Chest': (V((0, -.005, 1.24)), V((0, -.012, 1.475)), 'Spine'), 'Neck': (V((0, -.012, 1.475)), V((0, .008, 1.575)), 'Chest'), 'Head': (V((0, .008, 1.575)), V((0, .010, 1.78)), 'Neck')}
for s, n in ((1, 'R'), (-1, 'L')):
    f = lambda v, s=s: V((v.x * s, v.y, v.z)); B.update({f'UpperArm{n}': (f(SH), f(EL), 'Chest'), f'ForeArm{n}': (f(EL), f(WR), f'UpperArm{n}'), f'Hand{n}': (f(WR), f(WR + HD * .17), f'ForeArm{n}'), f'Thigh{n}': (f(HP), f(KN), 'Hips'), f'Shin{n}': (f(KN), f(AN), f'Thigh{n}'), f'Foot{n}': (f(AN), f(V((.112, .15, .02))), f'Shin{n}')})
# ------------------------------------------------------------ modelling: lumps and tapered limbs melted together, then smoothed
class Lump:
    def __init__(s): s.ob = []
    def ball(s, p, r, rot=(0, 0, 0)):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=18, location=p, rotation=rot); o = bpy.context.object; o.scale = r if isinstance(r, tuple) else (r,) * 3; s.ob.append(o); return s
    def limb(s, pts):                                                          # pts: (point, radius) or (point, (rx, ry)), swept
        for (p, r), (q, t) in zip(pts, pts[1:]):
            n = max(2, int((V(q) - V(p)).length / .012))
            for i in range(n + 1): k = i / n; c = V(p).lerp(V(q), k); rr = [a + (b - a) * k for a, b in zip(r if isinstance(r, tuple) else (r,) * 3, t if isinstance(t, tuple) else (t,) * 3)]; s.raw(c, rr)
        return s
    def raw(s, c, r):
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
        for v in bm.verts: v.co = V((v.co.x * r[0], v.co.y * r[1], v.co.z * r[2])) + c
        me = bpy.data.meshes.new('r'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('r', me); bpy.context.collection.objects.link(o); s.ob.append(o)
    def melt(s, name, m, voxel=.008, smooth=6, tris=6000, cut=None, warp=None, col=None, thick=None, sharp=70):
        bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in s.ob]; bpy.context.view_layer.objects.active = s.ob[0]; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); bpy.ops.object.join(); o = bpy.context.object; o.name = o.data.name = name
        md = o.modifiers.new('r', 'REMESH'); md.mode = 'VOXEL'; md.voxel_size = voxel; md = o.modifiers.new('s', 'SMOOTH'); md.factor = .6; md.iterations = smooth; apply(o)
        if cut:                                                               # open ends: sleeves, trouser legs, the neck hole
            bm = bmesh.new(); bm.from_mesh(o.data)
            for p, n in cut:                                                  # only near the cut, so it does not slice the other limb
                geo = [g for g in list(bm.verts) + list(bm.edges) + list(bm.faces) if ((g.co if hasattr(g, 'co') else g.calc_center_median() if hasattr(g, 'calc_center_median') else (g.verts[0].co + g.verts[1].co) / 2) - V(p)).length < .22]; bmesh.ops.bisect_plane(bm, geom=geo, plane_co=p, plane_no=n); bmesh.ops.delete(bm, geom=[v for v in bm.verts if (v.co - V(p)).dot(V(n)) > 1e-5 and (v.co - V(p)).length < .22], context='VERTS')
            bm.to_mesh(o.data); bm.free()
        if warp:
            ns = [v.normal.copy() for v in o.data.vertices]
            for v, n in zip(o.data.vertices, ns): v.co = warp(v.co.copy(), n)
        k = len(o.data.polygons) * 2
        if k > tris: md = o.modifiers.new('d', 'DECIMATE'); md.ratio = tris / k; apply(o)
        if thick: md = o.modifiers.new('t', 'SOLIDIFY'); md.thickness = thick; md.offset = -1; apply(o)
        return finish(o, m, col, sharp)
def apply(o):
    bpy.context.view_layer.objects.active = o
    for md in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)
def finish(o, m, col=None, sharp=70):
    me = o.data; me.materials.clear(); me.materials.append(M[m])
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(sharp)); at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); ns = [v.normal.copy() for v in me.vertices]
    for i, v in enumerate(me.vertices): at.data[i].color = (*(col(v.co, ns[i]) if callable(col) else col or (1, 1, 1)), 1)
    me.color_attributes.active_color = at; return o
def seg(p, a, b): d = b - a; t = clamp((p - a).dot(d) / d.length_squared); return (p - a - d * t).length, t
def folds(p, n, amt, hot):                                                    # wrinkles gather where cloth bends: hot = [(joint, reach)]
    k = .25 + sum(1.1 * math.exp(-((p - j).length / r) ** 2) for j, r in hot); w = noise.noise(V((p.x * 9, p.y * 9, p.z * 26)) + V((3, 1, 0))) * .6 + (1 - abs(noise.noise(V((p.x * 13, p.y * 13, p.z * 34))) * 2)) * .4 + .4 * noise.noise(p * 7); return p + n * w * amt * k
mir = lambda v: V((-v.x, v.y, v.z))
OUT = {}
# shirt: pale seafoam sun shirt with sleeves to the wrist
l = Lump().limb([((0, -.018, 1.405), (.140, .080, .035)), ((0, -.008, 1.345), (.164, .106, .05)), ((0, -.002, 1.21), (.156, .106, .05)), ((0, 0, 1.08), (.156, .110, .05)), ((0, -.004, .97), (.186, .134, .04)), ((0, -.006, .885), (.203, .150, .02))]).ball((.070, .040, 1.335), (.078, .056, .070)).ball((-.070, .040, 1.335), (.078, .056, .070)).limb([((0, -.018, 1.44), (.075, .068, .04)), ((0, -.006, 1.50), (.066, .064, .02))])
for s in (1, -1):
    f = (lambda v: v) if s > 0 else mir; l.limb([(V((0, -.022, 1.470)), .050), (f(SH + V((-.045, -.010, .004))), .050), (f(SH + V((-.012, 0, -.012))), .055)]); l.limb([(f(SH + V((-.02, 0, -.014))), .058), (f(SH.lerp(EL, .45)), .053), (f(EL), .049), (f(EL.lerp(WR, .45)), .045), (f(WR + HD * .012), .036)])
hot = [(f(v), r) for f in (lambda v: v, mir) for v, r in ((EL, .085), (SH + V((-.04, .03, -.08)), .09), (WR - HD * .04, .06))] + [(V((0, 0, 1.02)), .13)]
def shirt_c(p, n):
    c = V((.315, .475, .455)); d = noise.noise(p * 5) * .05; k = 1 + d
    if abs(p.x) < .011 and p.y > .03 and 1.0 < p.z < 1.47: k *= .80            # button strip
    if 1.255 < p.z < 1.37 and .035 < abs(p.x) < .125 and p.y > .045: k *= .90 if not (1.345 < p.z and abs(p.x) < .125) else .74      # chest pockets and their flaps
    if p.y < -.05 and 1.335 < p.z < 1.355: k *= .72                           # the vent across the back
    if p.z < 1.10: k *= .92 + .08 * ss(p.z, 1.02, 1.10)
    return (c * k)[:]
OUT['Shirt'] = l.melt('Shirt', 'cloth', .0075, 5, 9000, [((0, 0, .885), (0, 0, -1)), ((.12, 0, .885), (0, 0, -1)), ((-.12, 0, .885), (0, 0, -1)), ((0, -.006, 1.492), (0, .12, 1)), (WR + HD * .008, HD), (mir(WR + HD * .008), mir(HD))], lambda p, n: folds(p, n, .0085, hot), shirt_c, .0035)
# shorts, belt
l = Lump().ball((0, -.012, .955), (.160, .122, .085)).ball((0, -.045, .90), (.150, .100, .085))
for s in (1, -1): f = (lambda v: v) if s > 0 else mir; l.limb([(f(HP + V((-.012, -.008, .0))), (.098, .108, .09)), (f(HP.lerp(KN, .45)), (.092, .098, .05)), (f(HP.lerp(KN, .86)), (.090, .094, .02))])
hs = [(f(v), r) for f in (lambda v: v, mir) for v, r in ((HP + V((0, .08, -.03)), .09), (HP.lerp(KN, .8), .07))]
def short_c(p, n):
    k = 1 + .06 * noise.noise(p * 7); k *= .72 if .985 < p.z else 1; k *= .84 if abs(abs(p.x) - .185) < .03 and .62 < p.z < .76 else 1; return (V((.275, .225, .155)) * k)[:]
OUT['Shorts'] = l.melt('Shorts', 'cloth', .0085, 5, 5200, [((0, 0, 1.004), (0, 0, 1)), (HP.lerp(KN, .82), (0, 0, -1)), (mir(HP.lerp(KN, .82)), (0, 0, -1))], lambda p, n: folds(p, n, .0075, hs), short_c, .004)
# legs
l = None
for s, nm in ((1, 'R'), (-1, 'L')):
    f = (lambda v: v) if s > 0 else mir; l = Lump().limb([(f(HP.lerp(KN, .5)), .070), (f(HP.lerp(KN, .85)), .057), (f(KN), (.054, .056, .05)), (f(KN.lerp(AN, .30) + V((.002, -.018, 0))), (.054, .060, .05)), (f(KN.lerp(AN, .68)), .043), (f(AN + V((0, 0, .05))), .036)]).ball(f(KN + V((0, .040, .004))), (.034, .022, .040))
    OUT['Leg' + nm] = l.melt('Leg' + nm, 'skin', .008, 5, 1300, None, None, lambda p, n: mix((.44, .235, .150), (.36, .175, .105), clamp(.5 + noise.noise(p * 9))))
    l = Lump().limb([(f(AN + V((0, -.004, .20))), (.062, .066, .03)), (f(AN + V((0, 0, .06))), (.050, .056, .04)), (f(AN + V((0, .002, .0))), (.048, .062, .05))]).limb([(f(AN + V((0, -.030, -.040))), (.041, .044, .042)), (f(AN + V((.003, .06, -.045))), (.045, .05, .040)), (f(AN + V((.006, .145, -.052))), (.045, .05, .031))])
    OUT['Boot' + nm] = l.melt('Boot' + nm, 'boot', .007, 4, 1700, [(f(AN + V((0, 0, .195))), (0, 0, 1))], lambda p, n: V((p.x, p.y, max(p.z, .003))), lambda p, n: (.10, .10, .095) if p.z < .020 else mix((.66, .655, .62), (.42, .39, .33), clamp(ss(.10, .0, p.z) * .5 + .25 * noise.noise(p * 14))) if p.z < .262 else (.12, .13, .14), .004)
# hands: closed around something about 3 cm thick, in thin sun gloves with bare fingertips
for s, nm in ((1, 'R'), (-1, 'L')):
    f = (lambda v: v) if s > 0 else mir; side = V((0, 1, 0)); side = (side - HD * side.dot(HD)).normalized(); palm = HD.cross(side).normalized(); palm = palm if palm.x < 0 else -palm; P = lambda a, b, c: f(WR + HD * a + side * b + palm * c)      # along the hand, towards the thumb, out of the palm
    l = Lump().limb([(P(-.03, 0, 0), .030), (P(.015, 0, 0), .029)]); [l.limb([(P(.02, b * .75, -.002), .0175), (P(.085, b, -.004), .0155)]) for b in (-.030, -.010, .011, .031)]
    for b, L in ((-.031, .86), (-.0105, 1.), (.0105, 1.02), (.0315, .94)): l.limb([(P(.085, b, -.004), .0125), (P(.085 + .032 * L, b, .010), .0115), (P(.085 + .028 * L, b, .036 * L), .0105), (P(.085 + .002, b, .046 * L), .0095)])
    l.limb([(P(.025, .028, .008), .017), (P(.058, .044, .024), .0135), (P(.088, .034, .044), .0115), (P(.104, .016, .053), .010)])
    tip = [P(.085 + .015, b, .042) for b in (-.031, -.0105, .0105, .0315)] + [P(.100, .020, .051)]
    OUT['Hand' + nm] = l.melt('Hand' + nm, 'skin', .0042, 3, 3000, None, None, lambda p, n, tip=tip: (.44, .235, .150) if min((p - t).length for t in tip) < .021 else (.165, .185, .200))
# head: mostly under the cap, glasses and gaiter, so only the cheeks, nose and ears need to be skin
l = Lump().ball((0, .000, 1.690), (.076, .096, .098)).ball((0, .030, 1.640), (.062, .070, .075)).ball((0, .055, 1.600), (.040, .045, .035)).ball((0, .078, 1.665), (.050, .030, .050)).limb([((0, .098, 1.690), (.010, .012, .012)), ((0, .114, 1.660), (.014, .016, .012))]).ball((.032, .070, 1.655), (.024, .020, .020)).ball((-.032, .070, 1.655), (.024, .020, .020)).limb([((0, -.010, 1.50), .052), ((0, .004, 1.60), .052)])
for s in (1, -1): l.ball((s * .079, -.004, 1.672), (.011, .020, .032), (0, 0, s * .35)); l.ball((s * .083, -.010, 1.690), (.009, .018, .016))
OUT['HeadSkin'] = l.melt('HeadSkin', 'skin', .0050, 4, 4200, None, None, lambda p, n: mix(mix((.46, .245, .155), (.36, .165, .095), clamp(.5 + noise.noise(p * 11))), (.50, .19, .12), .45 * math.exp(-((p - V((0, .118, 1.664))).length / .03) ** 2)))
# hair showing under the back of the cap
l = Lump().ball((0, -.030, 1.672), (.0765, .078, .062)); OUT['Hair'] = l.melt('Hair', 'cloth', .005, 2, 1200, [((0, .015, 1.68), (0, 1, .25))], lambda p, n: p + n * .0035 * noise.noise(V((p.x * 60, p.y * 60, p.z * 9))), lambda p, n: mix((.050, .030, .018), (.105, .066, .036), clamp(.5 + noise.noise(V((p.x * 70, p.y * 70, p.z * 8))))))
# gaiter round the neck and over the chin and mouth, printed like fish scales
l = Lump().limb([((0, -.012, 1.462), (.088, .084, .025)), ((0, -.004, 1.505), (.074, .074, .03)), ((0, .004, 1.550), (.066, .070, .03)), ((0, .016, 1.585), (.066, .078, .03))]).ball((0, .030, 1.640), (.0745, .082, .052)).ball((0, .056, 1.602), (.046, .050, .038)).ball((0, .098, 1.655), (.030, .028, .034))
OUT['Gaiter'] = l.melt('Gaiter', 'cloth', .0052, 4, 3600, [((0, .03, 1.660), (0, -.22, 1)), ((0, 0, 1.452), (0, 0, -1))], lambda p, n: p + n * .0018 * math.sin(p.z * 150 + 5 * noise.noise(p * 14)) * ss(1.60, 1.52, p.z), lambda p, n: mix((.055, .150, .190), (.20, .36, .36), .5 + .5 * math.sin(p.x * 260 + (int(p.z * 110) % 2) * 3.14) * math.sin(p.z * 345)), .0025)
# cap: crown, curved bill, button, stitched seams, a mesh back and a patch
def dome(u, a): r = 1 - .10 * u ** 3; return V((math.sin(a) * .0905 * math.cos(u * 1.5) ** .72 * r, -.004 + math.cos(a) * .110 * math.cos(u * 1.5) ** .72, 1.702 + .094 * math.sin(u * 1.5)))
v, f = [], []; na, nu = 96, 26
for i in range(nu): v += [dome(i / (nu - 1), 2 * math.pi * k / na) for k in range(na)]
for i in range(nu - 1): f += [(i * na + k, (i + 1) * na + k, (i + 1) * na + (k + 1) % na, i * na + (k + 1) % na)[::-1] for k in range(na)]
def bill(t, w): a = w * 1.02; e = dome(0, a); L = .072 * (1 - abs(w) ** 2.6) ** .6; return e + V((math.sin(a) * .010 * t, L * t * 1.0, -.004 - .020 * t * t - .017 * w * w * t))
i0 = len(v); nw = 25
for j in range(9): v += [bill(j / 8, k / (nw - 1) * 2 - 1) for k in range(nw)]
for j in range(8): f += [(i0 + j * nw + k, i0 + (j + 1) * nw + k, i0 + (j + 1) * nw + k + 1, i0 + j * nw + k + 1)[::-1] for k in range(nw - 1)]
me = bpy.data.meshes.new('Cap'); me.from_pydata(v, [], f); cap = bpy.data.objects.new('Cap', me); bpy.context.collection.objects.link(cap); md = cap.modifiers.new('t', 'SOLIDIFY'); md.thickness = .0032; md.offset = 1; apply(cap)
def cap_c(p, n):
    if p.z < 1.712 and (p.x / .0905) ** 2 + ((p.y + .004) / .110) ** 2 > 1.10: return (.030, .065, .120)
    a = math.atan2(p.x, p.y + .004); seam = min(abs(a - q) for q in (-2.09, -1.05, 0, 1.05, 2.09, 3.14, -3.14)); front = abs(a) < 1.10; c = (.62, .60, .54) if front else (.030, .065, .120)
    if front and ((p.x / .034) ** 2 + ((p.z - 1.742) / .022) ** 2) < 1: c = (.030, .150, .185) if ((p.x / .029) ** 2 + ((p.z - 1.742) / .018) ** 2) < 1 else (.72, .32, .05)
    return mix(c, (.02, .03, .04), .35 if seam < .02 and p.z > 1.71 and not front else 0)
OUT['Cap'] = finish(cap, 'cloth', cap_c, 50); OUT['CapButton'] = Lump().ball((0, -.004, 1.7985), (.007, .007, .004)).melt('CapButton', 'cloth', .002, 1, 200, None, None, (.030, .065, .120))
# polarised wrap-around sunglasses
def lens(s, u, w): a = s * (.16 + .82 * u); r = 1.03; h = .0205 * (1 - .35 * u ** 2) * (1 - (1 - min(1, u * 5)) ** 2 * .5); return V((math.sin(a) * .0800 * r, .010 + math.cos(a) * .0985 * r, 1.690 - .002 * u + h * w - .004 * (1 - u) * w))
v, f = [], []
for s in (1, -1):
    i0 = len(v); v += [lens(s, i / 12, j / 6 * 2 - 1) for i in range(13) for j in range(7)]; f += [((i0 + i * 7 + j, i0 + (i + 1) * 7 + j, i0 + (i + 1) * 7 + j + 1, i0 + i * 7 + j + 1) if s < 0 else (i0 + i * 7 + j + 1, i0 + (i + 1) * 7 + j + 1, i0 + (i + 1) * 7 + j, i0 + i * 7 + j)) for i in range(12) for j in range(6)]
me = bpy.data.meshes.new('Lens'); me.from_pydata(v, [], f); o = bpy.data.objects.new('Lens', me); bpy.context.collection.objects.link(o); OUT['Lens'] = finish(o, 'lens')
fr = []
def rod(pts, r):
    cu = bpy.data.curves.new('t', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 1; cu.use_fill_caps = True; s = cu.splines.new('POLY'); s.points.add(len(pts) - 1)
    for p, q in zip(s.points, pts): p.co = (*q, 1)
    o = bpy.data.objects.new('t', cu); bpy.context.collection.objects.link(o); bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o); q = bpy.data.objects.new('f', me); bpy.context.collection.objects.link(q); fr.append(q)
for s in (1, -1): rod([lens(s, i / 12, 1.04) for i in range(13)], .0023); rod([lens(s, i / 12, -1.02) for i in range(13)], .0014); rod([lens(s, 1, .3), V((s * .0825, .012, 1.692)), V((s * .083, -.020, 1.688))], .0026); rod([lens(s, 0, .9), lens(s, 0, -.8)], .0016)
rod([lens(1, 0, .45), V((0, .114, 1.699)), lens(-1, 0, .45)], .0026); bpy.ops.object.select_all(action='DESELECT'); [q.select_set(True) for q in fr]; bpy.context.view_layer.objects.active = fr[0]; bpy.ops.object.join(); OUT['Frame'] = finish(bpy.context.object, 'frame')
# ------------------------------------------------------------ bones and weights
arm = bpy.data.objects.new('Angler', bpy.data.armatures.new('Angler')); bpy.context.collection.objects.link(arm); bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = arm; arm.select_set(True); bpy.ops.object.mode_set(mode='EDIT')
for n, (a, b, p) in B.items():
    e = arm.data.edit_bones.new(n); e.head = a; e.tail = b; e.roll = 0
    if p: e.parent = arm.data.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')
ALLOW = dict(Shirt=['Hips', 'Spine', 'Chest', 'Neck', 'UpperArmR', 'ForeArmR', 'UpperArmL', 'ForeArmL'], Shorts=['Hips', 'Spine', 'ThighR', 'ThighL'], LegR=['ThighR', 'ShinR'], LegL=['ThighL', 'ShinL'], BootR=['ShinR', 'FootR'], BootL=['ShinL', 'FootL'], HandR=['HandR', 'ForeArmR'], HandL=['HandL', 'ForeArmL'], Gaiter=['Neck', 'Head', 'Chest'], HeadSkin=['Neck', 'Head'])
def torso(p, n):                                                              # the trunk follows height, the sleeves follow the arm
    w = {}; s = 'R' if p.x > 0 else 'L'; q = V((abs(p.x), p.y, p.z)); d, t = seg(q, SH - AD * .02, WR); along = (q - SH).dot(AD); a = ss(along + (abs(p.x) - .185) * .9, -.045, .055) if n == 'Shirt' and p.z > 1.10 or abs(p.x) > .22 else 0
    if a > 0: e = ss((q - EL).dot(AD), -.045, .045); w['UpperArm' + s] = a * (1 - e); w['ForeArm' + s] = a * e
    r = 1 - a; k = ss(p.z, 1.02, 1.12); c = ss(p.z, 1.18, 1.30); h = ss(p.z, 1.455, 1.53); w['Hips'] = r * (1 - k); w['Spine'] = r * k * (1 - c); w['Chest'] = r * c * (1 - h); w['Neck'] = r * h; return w
for n, o in OUT.items():
    names = ALLOW.get(n, ['Head']); gs = {b: o.vertex_groups.new(name=b) for b in B}
    for v in o.data.vertices:
        p = v.co
        if n == 'Shirt': w = torso(p, n)
        elif n == 'Shorts': s = 'R' if p.x > 0 else 'L'; t = ss(HP.z - p.z + (abs(p.x) - .10) * .35, -.075, .085); mid = .5 * ss(.045, .0, abs(p.x)); w = {'Hips': 1 - t, 'Thigh' + s: t * (1 - mid), 'Thigh' + ('L' if s == 'R' else 'R'): t * mid}
        elif n in ('LegR', 'LegL'): t = ss(KN.z - p.z, -.055, .055); w = {names[0]: 1 - t, names[1]: t}
        elif n in ('BootR', 'BootL'): t = ss(AN.z + .035 - p.z, -.035, .035); w = {names[0]: 1 - t, names[1]: t}
        elif n in ('HandR', 'HandL'): t = ss((V((abs(p.x), p.y, p.z)) - WR).dot(HD), -.022, .012); w = {names[0]: t, names[1]: 1 - t}
        elif n == 'Gaiter': h = ss(p.z, 1.53, 1.60); c = ss(1.51, 1.47, p.z); w = {'Head': h, 'Chest': (1 - h) * c, 'Neck': (1 - h) * (1 - c)}
        elif n == 'HeadSkin': h = ss(p.z, 1.52, 1.59); w = {'Head': h, 'Neck': 1 - h}
        else: w = {'Head': 1}
        for b, x in w.items():
            if x > .002: gs[b].add([v.index], x, 'REPLACE')
    o.parent = arm; md = o.modifiers.new('a', 'ARMATURE'); md.object = arm
# things that only make sense together are one object: the body, and everything on the head (hidden when you look out of its eyes)
def join(names, new):
    bpy.ops.object.select_all(action='DESELECT'); [OUT[n].select_set(True) for n in names]; bpy.context.view_layer.objects.active = OUT[names[0]]; bpy.ops.object.join(); o = bpy.context.object; o.name = o.data.name = new; o.data.calc_loop_triangles(); print('MODEL', new, len(o.data.loop_triangles))
join(['Shirt', 'Shorts', 'LegR', 'LegL', 'BootR', 'BootL', 'HandR', 'HandL'], 'AnglerBody'); join(['HeadSkin', 'Hair', 'Gaiter', 'Cap', 'CapButton', 'Lens', 'Frame'], 'AnglerHead')
bpy.ops.wm.save_as_mainfile(filepath=ROOT + '/assets/angler.blend'); bpy.ops.export_scene.gltf(filepath=ROOT + '/assets/angler.glb', export_format='GLB', export_yup=True, export_vertex_color='MATERIAL', export_skins=True, export_animations=False)
