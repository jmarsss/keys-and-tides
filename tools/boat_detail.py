"""Fine detail for the motorboat. make_motorboat.py runs this file inside its own namespace, so every helper there (tube, cyl, box, place ...) works here.
Rule for this file: every wire, hose and cable starts at a real part and ends in a real fitting."""
import numpy as np
from mathutils.bvhtree import BVHTree
M.update(cred=mat('CableRed', (.42, .02, .015), .45), cyel=mat('CableYellow', (.60, .40, .03), .45), cblu=mat('CableBlue', (.03, .10, .36), .45), label=mat('LabelInk', (.02, .02, .025), .6), plate=mat('LabelPlate', (.78, .62, .10), .45), tan=mat('RodCork', (.42, .27, .14), .85))

# ---------------------------------------------------------------- helpers
def curve(ctrl, step=.012):
    """smooth line through the given points (Catmull-Rom)"""
    P = [Vector(p) for p in ctrl]; P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]; out = []
    for i in range(1, len(P) - 2):
        a, b, c, d = P[i - 1:i + 3]; n = max(2, int((c - b).length / step))
        for k in range(n): t = k / n; out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [P[-2]]
def wire(name, ctrl, r, m='cable', res=1, step=.014): return tube(name, curve(ctrl, step), r, m, res=res)
def sweep(name, path, rad_, m, n=14, angle=50):
    """round tube whose thickness changes along the path; returns the object and how far along (0-1) each vertex sits"""
    P = [Vector(p) for p in path]; N = len(P); T = [(P[min(i + 1, N - 1)] - P[max(i - 1, 0)]).normalized() for i in range(N)]; A = T[0].orthogonal().normalized(); V, F, W = [], [], []
    for i in range(N):
        A = (A - T[i] * A.dot(T[i])).normalized(); B = T[i].cross(A); r = rad_(i / (N - 1))
        for k in range(n): a = 2 * pi * k / n; V.append(tuple(P[i] + (A * cos(a) + B * sin(a)) * r)); W.append(i / (N - 1))
    for i in range(N - 1): F += [[i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k] for k in range(n)]
    F += [list(range(n))[::-1], [(N - 1) * n + k for k in range(n)]]; me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return finish(o, m, angle), W
def gland(p, n, r=.010, m='carbon'):
    """watertight cable fitting: flange, hexagonal nut, domed collar"""
    p, n = Vector(p), Vector(n).normalized(); return [cyl('Gland', p - n * .002, p + n * .004, r * 1.7, m, r * 1.6, n=20), cyl('GlandNut', p + n * .004, p + n * .012, r * 1.25, m, n=6), cyl('GlandDome', p + n * .012, p + n * .018, r * 1.0, m, r * .62, n=16)]
def clip(p, n, along, r=.004):
    """P-clip that holds a cable to a surface, with its screw"""
    p, n, d = Vector(p), Vector(n).normalized(), Vector(along).normalized(); q = n.cross(d).normalized(); return [cyl('CableClip', p + n * r - d * .004, p + n * r + d * .004, r * 1.45, 'carbon', n=12), cyl('ClipTab', p + q * r * 2.6, p + q * r * 2.6 + n * .002, .0052, 'carbon', n=12), screw(p + q * r * 2.6 + n * .001, n, .0035)]
def tie(p, d, r): p, d = Vector(p), Vector(d).normalized(); return [cyl('ZipTie', p - d * .002, p + d * .002, r, 'carbon', n=14), box('ZipHead', p + d.orthogonal().normalized() * (r + .001), (.005, .005, .005), 'carbon', .001, seg=1)]
def owall(s, y, z, off=0.): b = lines(Uy(y)); x1 = b[0] - SD - .015; x0 = min(b[0] - SD, b[3] - .03); t = (z - FLOOR) / max(.01, b[1] - .02 - FLOOR); return Vector((s * (x0 + (x1 - x0) * t - off), y, z))
AFT, FWD, X, Z = (Vector((1, 0, 0)), Vector((0, 0, 1))), (Vector((-1, 0, 0)), Vector((0, 0, 1))), Vector((1, 0, 0)), Vector((0, 0, 1))      # (right, up) of a face that looks aft / forward
def flat(t, size, m, p, face, spacing=1.04): return place([text(t, size, m, lambda a, b: (a, b, .0012), 0, spacing)], p, *face)
RIG = []                                                                   # flexible things between the still boat and the turning motor: (object, how much each vertex follows the motor)

# ---------------------------------------------------------------- 0. steering wheel (local Z is the axle)
def d_wheel():
    out = []; R0 = .178
    for k in range(84):                                                    # hand-sewn leather: small slanted stitches along the inside of the rim
        a = 2 * pi * k / 84; d, q = Vector((cos(a), sin(a), 0)), Vector((-sin(a), cos(a), 0)); out.append(tube('RimStitch', [d * (R0 - .0150) + q * -.0022 + Vector((0, 0, .0078)), d * (R0 - .0172) + Vector((0, 0, .0)), d * (R0 - .0150) + q * .0022 + Vector((0, 0, -.0078))], .0008, 'thread', res=0))
    for k in range(3):                                                     # polished collars where the spokes enter the rim, and grip pads beside them
        a = k * 2 * pi / 3 - pi / 2; d = Vector((cos(a), sin(a), 0)); q = Vector((-sin(a), cos(a), 0)); out += [box('SpokePad', d * .1585 + Vector((0, 0, .002)), (.040, .040, .010), 'alu', .004, rot=(0, 0, a)), *[screw(d * .1530 + q * s * .012 + Vector((0, 0, .007)), Z, .0034) for s in (1, -1)]]
    for k in range(6): a = k * pi / 3 + .52; out.append(screw((.0305 * cos(a), .0305 * sin(a), .0035), Z, .0034))
    out += [tube('HubRing', [(.0205 * cos(a), .0205 * sin(a), .0110) for a in [k * pi / 20 for k in range(40)]], .0014, 'chrome', cyclic=True, res=1), text('S', .024, 'chrome', lambda a, b: (a, b, .0122), 0, 1, 'script')]
    e = Vector((R0 * cos(rad(62)), R0 * sin(rad(62)), 0)); out += [cyl('KnobClamp', e + Z * .012, e + Z * .022, .011, 'chrome', n=20), grid('Knob', 20, 9, lambda a, b: (e.x + .0165 * sin(pi * (.10 + .90 * b)) * cos(a * 2 * pi), e.y + .0165 * sin(pi * (.10 + .90 * b)) * sin(a * 2 * pi), .038 - .0165 * cos(pi * (.10 + .90 * b))), 'carbon', wrap=True, caps=True, angle=70)]
    return out

# ---------------------------------------------------------------- 1. stern and motor rigging
def d_rigging():
    dz = lambda x, y=-2.5: deck_z(x, Uy(y)); ramp = lambda t: 1 - max(0, min(1, (t - .12) / .70)) ** 2 * (3 - 2 * max(0, min(1, (t - .12) / .70)))
    # the main loom: one ribbed conduit holds the engine harness, battery leads and control cables, and runs into a flanged boot on the deck
    p1 = Vector((.035, -2.50, dz(.035))); path = curve([(0, -2.875, .950), (.002, -2.80, .985), (.012, -2.70, 1.030), (.026, -2.585, 1.015), (.034, -2.515, .955), p1 + Z * .012], .0024)
    o, w = sweep('Loom', path, lambda t: .0285 + .0030 * (1 if int(round(t * (len(path) - 1))) % 4 < 2 else -.6), 'cable', 20, 80); RIG.append((o, [ramp(t) for t in w]))
    o, w = sweep('LoomCuff', path[8:24], lambda t: .0375 - .004 * t, 'rubber', 24); RIG.append((o, [1.] * len(w)))
    add(cyl('LoomFlange', p1 - Z * .002, p1 + Z * .007, .064, 'carbon', .061, n=36), cyl('LoomBoot', p1 + Z * .006, p1 + Z * .034, .046, 'rubber', .035, n=32), cyl('LoomClamp', p1 + Z * .026, p1 + Z * .034, .0375, 'chrome', n=32), box('ClampScrew', p1 + Vector((.040, 0, .030)), (.012, .010, .009), 'steel', .002))
    for k in range(6): a = k * pi / 3 + .3; add(screw(p1 + Vector((.053 * cos(a), .053 * sin(a), .007)), r=.0048))
    # fuel: line with a primer bulb and hose clamps, from the cowl to a brass-style deck fitting
    p2 = Vector((-.150, -2.49, dz(-.15))); fp = curve([(-.050, -2.872, .940), (-.066, -2.80, .955), (-.088, -2.71, .965), (-.115, -2.60, .950), (-.140, -2.52, .925), p2 + Z * .020], .004); bulb = lambda t: .0065 + .0145 * max(0, 1 - ((t - .50) / .135) ** 2) ** .55
    o, w = sweep('FuelLine', fp, bulb, 'rubber', 16, 70); RIG.append((o, [ramp(t) for t in w]))
    for t in (.345, .655, .95):
        i = int(t * (len(fp) - 1)); o, w = sweep('HoseClamp', fp[i:i + 3], lambda t: .0088, 'chrome', 16); RIG.append((o, [ramp(i / (len(fp) - 1))] * len(w)))
    add(cyl('FuelFlange', p2 - Z * .002, p2 + Z * .005, .024, 'chrome', .022, n=24), cyl('FuelBarb', p2 + Z * .004, p2 + Z * .026, .010, 'steel', .0075, n=6)); [parts.append(screw(p2 + Vector((.017 * cos(a), .017 * sin(a), .005)), r=.0032)) for a in (0, 2.1, 4.2)]
    # hydraulic steering: two hoses from the cylinder's end fittings to a pair of bulkhead fittings
    pl = Vector((.200, -2.53, dz(.2, -2.53))); add(box('HoseplatePad', pl + Z * .003, (.085, .044, .007), 'chrome', .003)); [parts.append(screw(pl + Vector((d, .0, .006)), r=.0036)) for d in (-.036, .036)]
    for k, x0 in enumerate((-.085, .085)):
        e = pl + Vector((-.016 + .032 * k, 0, .006)); add(cyl('SteerPort', (x0, -2.880, .917), (x0, -2.880, .933), .009, 'steel', n=6), cyl('HosePort', e, e + Z * .016, .0095, 'steel', n=6), cyl('HoseSwage', e + Z * .014, e + Z * .034, .0078, 'chrome', n=14), cyl('HoseSwage', (x0, -2.880, .931), (x0, -2.872, .950), .0078, 'chrome', n=14))
        add(wire('SteerHose', [(x0, -2.874, .944), (x0 + .012, -2.835, .972 + .012 * k), (.105 + .030 * k, -2.735, 1.000 + .016 * k), (.165 + .035 * k, -2.60, .975 + .012 * k), e + Vector((0, -.012, .065)), e + Z * .030], .0062, 'cable', 2))
    # trim tabs: a hydraulic line from the top of each ram to a fitting in the transom
    for s in (1, -1): add(cyl('TabPort', (s * .600, -2.835, .360), (s * .585, -2.850, .368), .006, 'steel', n=6), wire('TabHose', [(s * .588, -2.846, .366), (s * .555, -2.862, .372), (s * .500, -2.850, .352), (s * .455, -2.825, .335), (s * .440, -2.812, .330)], .0042), *gland((s * .440, -2.800, .330), (0, -1, 0), .0075))
    # depth transducer on the transom, its cable clipped up to a clamshell cover
    add(box('SonarBracket', (-.335, -2.806, .185), (.045, .010, .085), 'steel', .003), box('Transducer', (-.335, -2.850, .138), (.036, .095, .028), 'carbon', .012, rot=(rad(-3), 0, 0), seg=4), box('SonarArm', (-.335, -2.822, .152), (.040, .036, .012), 'steel', .003), *[screw((-.335 + d, -2.811, z), (0, -1, 0), .0045) for d in (-.013, .013) for z in (.165, .205)])
    add(wire('SonarCable', [(-.335, -2.815, .152), (-.318, -2.812, .195), (-.262, -2.806, .260), (-.240, -2.805, .350), (-.238, -2.805, .480), (-.238, -2.806, .600)], .0040), grid('Clamshell', 18, 8, lambda a, b: (-.238 + .024 * cos(pi * a) * sin(pi / 2 * (1 - b * .92)), -2.800 - .016 * sin(pi * a) * sin(pi / 2 * (1 - b * .92)), .595 + .046 * b), 'chrome', recalc=False), *[screw((-.238 + d, -2.803, .612), (0, -1, 0), .0036) for d in (-.028, .028)])
    for z in (.300, .400, .520): add(*clip((-.239, -2.800, z), (0, -1, 0), (0, 0, 1)))
    # stern light: plug-in base with its own wire
    z = deck_z(-.93, Uy(-2.7)); add(cyl('LightFoot', (-.93, -2.70, z), (-.93, -2.70, z + .006), .034, 'chrome', .032, n=26), wire('LightWire', [(-.945, -2.70, z + .018), (-.968, -2.692, z + .020), (-.990, -2.672, z + .018), (-.992, -2.655, z + .015)], .0028), *gland((-.992, -2.655, deck_z(-.992, Uy(-2.655))), Z, .0055)); [parts.append(screw((-.93 + .027 * cos(a), -2.70 + .027 * sin(a), z + .005), r=.0034)) for a in (.8, 2.9, 5.)]
    # VHF whip antenna on a ratchet mount, coax to a deck gland
    a0 = Vector((.985, -2.715, deck_z(.985, Uy(-2.715)))); up = Vector((.03, -.16, 1)).normalized(); add(box('AntBase', a0 + Z * .006, (.052, .080, .012), 'chrome', .005), cyl('AntRatchet', a0 + Vector((-.022, 0, .034)), a0 + Vector((.022, 0, .034)), .020, 'chrome', n=24), box('AntLever', a0 + Vector((.025, .012, .042)), (.008, .050, .010), 'steel', .003), cyl('AntFerrule', a0 + up * .034, a0 + up * .150, .0145, 'chrome', .0125, n=20), cyl('AntWhip', a0 + up * .145, a0 + up * 2.05, .0095, 'white', .0032, n=12), cyl('AntJoint', a0 + up * 1.00, a0 + up * 1.045, .0095, 'chrome', n=14), cyl('AntTip', a0 + up * 2.05, a0 + up * 2.065, .0055, 'carbon', .003, n=10))
    for dx in (-.019, .019):
        for dy in (-.030, .030): add(screw(a0 + Vector((dx, dy, .012)), r=.0042))
    g = Vector((.905, -2.735, deck_z(.905, Uy(-2.735)))); add(wire('Coax', [a0 + up * .040 + Vector((-.010, -.012, 0)), a0 + Vector((-.030, -.030, .030)), a0 + Vector((-.055, -.026, .016)), g + Vector((.012, 0, .024)), g + Z * .014], .0030), *gland(g, Z, .0060))
    # transom: hull number, vents, U-bolt nuts, extra anode
    add(flat('KTB48276L627', .017, 'white', (.62, -2.8005, .735), AFT), cyl('HullAnode', (.24, -2.800, .30), (.24, -2.816, .30), .036, 'zinc', .030, n=28), screw((.24, -2.816, .30), (0, -1, 0), .009))
    # ground strap and power-trim lines on the motor bracket
    add(wire('GroundStrap', [(.128, -2.900, .700), (.110, -2.925, .665), (.080, -2.945, .690), (.055, -2.950, .720)], .0035, 'silver'), wire('TrimLine', [(.018, -2.905, .600), (.050, -2.915, .640), (.085, -2.905, .600), (.108, -2.890, .540)], .0032), wire('TrimLine', [(-.018, -2.905, .600), (-.050, -2.915, .650), (-.085, -2.905, .610), (-.108, -2.890, .550)], .0032), cyl('SteerNutL', (-.236, -2.880, .895), (-.222, -2.880, .895), .024, 'steel', n=6), cyl('SteerNutR', (.222, -2.880, .895), (.236, -2.880, .895), .024, 'steel', n=6))
    for s in (1, -1): add(box('SteerEar', (s * .205, -2.905, .872), (.014, .080, .060), 'carbon', .005), cyl('Zerk', (s * .150, -2.945, .868), (s * .150, -2.945, .880), .0045, 'chrome', .003, n=8))

def surface(names):
    """the finished skin of some motor parts, to press stickers and fittings onto"""
    V, F = [], []
    for o in op:
        if names(o.name.split('.')[0]) if callable(names) else o.name.split('.')[0] in names: n = len(V); V += [o.matrix_world @ v.co for v in o.data.vertices]; F += [[n + i for i in p.vertices] for p in o.data.polygons]
    return BVHTree.FromPolygons(V, F)
def stub(name, p, r, l, m, cap):
    """short pipe standing square on the skin of the motor"""
    s = math.copysign(1, p[0]); c, n, *_ = surface(('Cowl', 'Pan')).ray_cast(Vector(p), Vector((-s, 0, 0))); n = n if n.x * s > 0 else -n; return [cyl(name + 'Base', c - n * .004, c + n * .003, r * 1.5, m, n=20), cyl(name, c, c + n * l, r, m, n=20), cyl(name + 'Cap', c + n * l, c + n * (l + .004), r * (1.14 if l < .014 else .7), cap, n=20)]
def stick(objs, lift=.0014):
    """lay flat stickers exactly on the cowl, however it curves"""
    t = surface(('Cowl',))
    for o in objs:
        bm = bmesh.new(); bm.from_mesh(o.data)
        for _ in range(3):
            e = [e for e in bm.edges if e.calc_length() > .014]
            if e: bmesh.ops.subdivide_edges(bm, edges=e, cuts=1); bmesh.ops.triangulate(bm, faces=bm.faces)
        for v in bm.verts:
            s = math.copysign(1, v.co.x); h = t.ray_cast(Vector((s * .6, v.co.y, v.co.z)), Vector((-s, 0, 0)))
            if h[0]: v.co.x = h[0].x + s * lift
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-5); bm.to_mesh(o.data); bm.free(); o.data.validate()
def d_motor():
    """small parts that turn with the engine"""
    out = [box('SteerArm', (0, -2.915, .905), (.040, .085, .016), 'carbon', .005), cyl('SteerPin', (0, -2.885, .890), (0, -2.885, .925), .009, 'steel', n=12), cyl('CotterPin', (-.022, -3.600, -.20), (.022, -3.600, -.20), .0022, 'steel', n=8)] + stub('FlushPort', (-.4, -3.36, .868), .014, .012, 'carbon', 'needle') + stub('TellTale', (.4, -3.40, .862), .007, .016, 'rubber', 'cable')
    f = (Vector((0, 1, 0)), Z); b = (Vector((0, -1, 0)), Z)
    for s, fr in ((1, f), (-1, b)):
        lx = lambda y, z: s * (cowl_side(y, z, .0024))
        out += [text('V8  32 VALVE  4.6 L', .015, 'silver', lambda p, q, s=s: (lx(-3.06 + s * p, 1.078 + q), -3.06 + s * p, 1.078 + q), .15, 1.1)]
        for z in (.12, .20, .42, .52): out.append(screw((s * (.050 + .055 * max(0, z - .05)), -3.235, z), (s, -.25, 0), .0075))
        out += place([box('OilLabel', (0, 0, .001), (.046, .026, .001), 'plate', 0), text('CAUTION', .0085, 'label', lambda p, q: (p, q + .006, .0022)), text('HOT WHEN RUNNING', .0040, 'label', lambda p, q: (p, q - .005, .0022))], (s * .0985, -3.10, .640), Vector((0, s, 0)), Vector((s * .22, 0, 1)))
    out += [tube('CowlHandle', [(-.045, -3.495, 1.155), (-.045, -3.530, 1.150), (.045, -3.530, 1.150), (.045, -3.495, 1.155)], .008, 'carbon')]
    op.extend(out); t = surface(lambda n: n not in ('Screw', 'WaterIntake', 'Text', 'OilLabel', 'Decal'))
    for o in op:                                                           # screws and water intakes on the leg sit right on its skin
        c = sum((o.matrix_world @ v.co for v in o.data.vertices), Vector()) / max(1, len(o.data.vertices)); s = math.copysign(1, c.x)
        if o.name.split('.')[0] in ('Screw', 'WaterIntake') and c.z < .80 and abs(c.x) > .02:
            h = t.ray_cast(Vector((s * .4, c.y, c.z)), Vector((-s, 0, 0)))
            if h[0]:
                for v in o.data.vertices: v.co.x += h[0].x + s * .001 - c.x
    stick([o for o in op if o.name.split('.')[0] in ('Text', 'Decal') and all(abs(v.co.x) > .13 and v.co.z > .95 for v in o.data.vertices)])

# ---------------------------------------------------------------- 2. helm electrics
def d_helm():
    p0 = len(parts)
    for sx in (-1, 1):
        for t in (.10, .90): add(place([screw((0, 0, .006), r=.0042)], P_(.425 + sx * .318, t), R_, U_))
    for k, t in enumerate(('NAV', 'ANCH', 'BILGE', 'LIVE', 'WIPER', 'ACC')): add(place([text(t, .0062, 'ink', lambda a, b: (a, .0212 + b, .0068), 0, 1.05)], P_(.255 + k * .031 + (.10 if k > 2 else 0), .11), R_, U_))
    add(place([box('PlotKey', (-.045 + .0125 * k, -.040, .0195), (.008, .0035, .002), 'ink', .0005, seg=1) for k in range(7)] + [tube('Track', [(-.045, -.026, .0212), (-.020, -.018, .0212), (.004, -.022, .0212), (.022, .010, .0212), (.040, .022, .0212)], .0006, 'needle', res=0), text('14.2 FT', .0085, 'ink', lambda a, b: (a - .028, b + .027, .0212)), text('24.71 N  81.09 W', .0050, 'ink', lambda a, b: (a + .022, b + .029, .0212))], P_(.695, .46), R_, U_))
    # push-to-reset breakers, power sockets
    zf = lambda z: .415 + .015 * (.690 - z) / .31
    for k in range(6):
        x = .625 + k * .026; q = place([cyl('BreakerNut', (0, 0, 0), (0, 0, .004), .0088, 'chrome', n=6), cyl('Breaker', (0, 0, .004), (0, 0, .011), .0056, 'carbon', .005, n=16), cyl('BreakerDot', (0, 0, .011), (0, 0, .0115), .0032, 'ink', n=12), text(('10', '10', '15', '20', '5', '30')[k], .0065, 'label', lambda a, b: (a, b - .0155, .0008))], (x, zf(.600), .600), *AFT); add(q)
    add(flat('CIRCUIT BREAKERS', .0072, 'label', (.690, zf(.622) - .0004, .622), AFT))
    for x, t in ((.135, '12V'), (.185, 'USB')):
        add(place([cyl('SocketRim', (0, 0, 0), (0, 0, .005), .0185, 'carbon', n=28), cyl('SocketCap', (0, 0, .005), (0, 0, .009), .0150, 'rubber', .0140, n=24), text(t, .0075, 'ink', lambda a, b: (a, b, .0096))], (x, zf(.600), .600), *AFT))
    # VHF radio on the passenger pad: bracket, knobs, screen, mic on a curly cord, power and antenna leads into the dash
    c = Vector((-.215, .585, .997)); rot = (rad(-6), 0, 0); add(box('Vhf', c, (.165, .120, .056), 'carbon', .008, rot=rot), tube('VhfBracket', [c + Vector((-.092, .01, .004)), c + Vector((-.092, .012, -.040)), c + Vector((.092, .012, -.040)), c + Vector((.092, .01, .004))], .0045, 'steel'), *[cyl('VhfKnobSide', c + Vector((s * .083, .01, .004)), c + Vector((s * .104, .01, .004)), .013, 'carbon', n=12) for s in (1, -1)])
    face = (X, Vector((0, .104, .994)))
    add(place([box('VhfLcd', (-.012, .004, .0005), (.066, .032, .002), 'screen', .001), text('16', .020, 'ink', lambda a, b: (a - .026, b + .005, .0022)), text('156.800 MHz', .0055, 'ink', lambda a, b: (a + .003, b + .010, .0022)), text('25W  INTL', .0045, 'ink', lambda a, b: (a + .003, b - .002, .0022))] + [cyl('VhfKnob', (.046 + .024 * k, .010, 0), (.046 + .024 * k, .010, .014), .0085, 'carbon', .0075, n=18) for k in (0, 1)] + [box('VhfKey', (-.012 + .0135 * (k - 2), -.019, .0015), (.0105, .006, .003), 'silver', .001, seg=1) for k in range(6)], c + Vector((0, -.0610, .006)), *face))
    m0 = Vector((0, .528, .888)); add(box('MicClip', m0 + Vector((0, .016, .010)), (.022, .014, .030), 'steel', .003), box('Mic', m0, (.056, .026, .074), 'carbon', .011, seg=4), box('MicKey', m0 + Vector((-.030, 0, .012)), (.006, .014, .030), 'rubber', .002), *[box('MicSlot', m0 + Vector((0, -.0135, .012 - .006 * k)), (.030, .0015, .0022), 'rubber', 0) for k in range(5)])
    path = curve([c + Vector((-.055, -.062, -.012)), (-.262, .462, .950), (-.235, .402, .860), (-.140, .385, .800), (-.050, .420, .792), (-.006, .490, .815), m0 + Vector((0, 0, -.036))], .0016); H = []; n = len(path); A = Vector((0, 0, 1))
    for i, p in enumerate(path):
        t = (Vector(path[min(i + 1, n - 1)]) - Vector(path[max(i - 1, 0)])).normalized(); A = (A - t * A.dot(t)).normalized(); B = t.cross(A); e = min(1, min(i, n - 1 - i) / 22); a = i * .72; H.append(Vector(p) + (A * cos(a) + B * sin(a)) * .0062 * e)
    add(tube('MicCord', H, .0017, 'cable', res=0))
    for x, r, mt, g in ((-.250, .0028, 'cred', -.262), (-.236, .0028, 'cable', -.240), (-.175, .0034, 'cable', -.176)):
        gz = .957 - .042 * (.715 - .62) / .155; add(wire('VhfLead', [(x, .645, .992), (x, .672, .992), (g, .700, .972), (g, .715, gz + .012)], r), *gland((g, .715, gz), (0, .26, 1), .0055))
    # fuse block in the gap between the consoles: every fuse has a feed on one side and a load on the other, and all of them join the loom
    b = Vector((0, .694, .640)); add(box('FuseBlock', b, (.084, .016, .150), 'carbon', .004), flat('FUSES', .008, 'ink', (0, .6856, .705), AFT)); cols = ('cred', 'cyel', 'cblu', 'stbd', 'cred', 'cyel')
    for k in range(6):
        z = .690 - .019 * k; add(box('Fuse', (0, .682, z), (.020, .012, .011), cols[k], .002, seg=1), *[screw((s * .027, .686, z), (0, -1, 0), .0042) for s in (1, -1)])
        for s in (1, -1): add(wire('FuseWire', [(s * .027, .683, z), (s * (.036 + .0012 * k), .672, z + .004), (s * (.044 - .001 * k), .660 - .002 * k, z + .040), (s * .040, .640, .765), (s * (.052 + .001 * k), .626 + .002 * k, .796)], .0021, 'cred' if s < 0 else cols[(k + 2) % 6], 0))
    add(wire('DashLoom', [(-.066, .628, .800), (-.030, .622, .806), (.030, .622, .806), (.066, .628, .800)], .0095), *[q for x in (-.034, 0, .034) for q in tie((x, .6222, .8060), (1, 0, 0), .0108)], *[cyl('Grommet', (s * .0585, .628, .800), (s * .0635, .628, .800), .0165, 'rubber', n=22) for s in (1, -1)])
    # throttle and shift cables leave the control box through a boot in the cockpit side
    lift(parts[p0:], DL); w0 = owall(1, .200, .560); add(cyl('BootFlange', w0 + X * .004, w0 - X * .004, .038, 'carbon', n=28), cyl('ThrottleBoot', w0 - X * .003, w0 + Vector((-.034, 0, .022)), .031, 'rubber', .018, n=24)); [parts.append(screw(w0 + Vector((-.004, .030 * cos(a), .030 * sin(a))), (-1, 0, 0), .0036)) for a in (.8, 2.4, 3.9, 5.5)]
    for k, d in enumerate((-.045, .045)): add(cyl('CableNut', (.775, .20 + d, .712 + TL), (.775, .20 + d, .698 + TL), .0095, 'steel', n=6), wire('ControlCable', [(.775, .20 + d, .702 + TL), (.772, .20 + d * .95, .665 + TL * .8), (.790, .20 + d * .5, .610 + TL * .4), w0 + Vector((-.055, d * .18, .034)), w0 + Vector((-.022, d * .12, .014))], .0058, 'cable' if k else 'cred', 2))
    add(wire('TrimWire', [(.775, .125, .715 + TL), (.785, .118, .660 + TL * .8), (.812, .150, .600 + TL * .4), w0 + Vector((-.024, -.010, .018))], .0026))
    p1 = len(parts)
    # steering column boot, tilt lever, kill-switch clip on the end of its cord
    for k in range(5): d = (WJ - WQ).normalized(); p = WQ + d * (.002 + .010 * k); add(cyl('ColumnRib', p, p + d * .008, .046 - .003 * k, 'rubber', .043 - .003 * k, n=28))
    q = WJ; add(cyl('TiltHousing', q - X * .031, q + X * .031, .030, 'carbon', n=28), *[cyl('TiltBolt', q + X * s * .030, q + X * s * .036, .010, 'chrome', n=6) for s in (1, -1)], tube('TiltLever', [q + Vector((-.030, 0, 0)), q + Vector((-.070, -.004, -.006)), q + Vector((-.088, -.010, -.012))], .0050, 'chrome'), box('TiltKnob', q + Vector((-.096, -.012, -.014)), (.024, .013, .013), 'carbon', .004), place([tube('KillClip', [(.028 + a, -.0086 + b, .0304 + c) for a, b, c in ((0, .002, 0), (.008, -.010, .003), (.006, -.022, .005), (-.006, -.022, .005), (-.008, -.010, .003))], .0018, 'steel', cyclic=True)], P_(.135, .10), R_, U_)); lift(parts[p1:], DL)

# ---------------------------------------------------------------- 3. deck, hull and fishing gear
def link(p, d, up, L_=.019, W_=.0065, r=.0026):
    d, up = Vector(d).normalized(), Vector(up); up = (up - d * up.dot(d)).normalized(); q = []
    for k in range(16): a = 2 * pi * k / 16; q.append(Vector(p) + d * (cos(a) * W_ + math.copysign(L_ / 2 - W_ / 2, cos(a))) + up * sin(a) * W_)
    return tube('ChainLink', q, r, 'silver', cyclic=True, res=1)
def rod(s, y):
    x = s * (lines(Uy(y))[0] - .105); b = Vector((x, y, deck_z(x, Uy(y)) + .006)); d = Vector((s * .10, -.34, 1)).normalized(); q = d.cross(X).normalized(); q = q if q.y < 0 else -q; at = lambda t, o=0.: b + d * t + q * o
    add(cyl('RodButt', at(-.004), at(.035), .0165, 'rubber', .0145, n=18), cyl('RodGrip', at(.035), at(.150), .0135, 'tan', .0125, n=18), cyl('ReelSeat', at(.150), at(.290), .0115, 'carbon', n=18), cyl('SeatRing', at(.150), at(.160), .0145, 'chrome', n=18), cyl('SeatRing', at(.280), at(.290), .0145, 'chrome', n=18), cyl('ForeGrip', at(.290), at(.400), .0130, 'tan', .0085, n=18), cyl('RodTaper', at(.395), at(1.95), .0062, 'carbon', .0016, n=10))
    gs = [(.62, .017, .040), (.88, .012, .028), (1.12, .0085, .020), (1.34, .0065, .015), (1.55, .005, .012), (1.75, .004, .009), (1.95, .003, .002)]; line_ = [at(.235, .085)]
    for t, r, h in gs:
        o = at(t, h); e = d; u = q; v = d.cross(q); add(tube('Guide', [o + (u * cos(a) + v * sin(a)) * r for a in [k * pi / 7 for k in range(14)]], .0011, 'chrome', cyclic=True, res=0), cyl('Whip', at(t - .013), at(t + .013), .0072 - .0022 * t, 'cblu', n=10)); line_.append(o)
        if h > .008: add(*[tube('GuideLeg', [at(t + e_, .002), o - u * r], .0009, 'chrome', res=0) for e_ in (-.012, .012)])
    add(tube('FishLine', line_, .0005, 'thread', res=0))
    # spinning reel: foot, body, spool with line on it, rotor arm, handle
    v = d.cross(q); body_ = at(.215, .072); add(tube('ReelFoot', [at(.215, .012), at(.212, .040), body_], .0062, 'carbon'), cyl('ReelBody', body_ - v * .017, body_ + v * .017, .025, 'carbon', .022, n=28), cyl('ReelRotor', body_ + d * .012, body_ + d * .032, .024, 'silver', .026, n=28), cyl('SpoolLine', body_ + d * .034, body_ + d * .060, .0195, 'thread', n=28), cyl('SpoolLip', body_ + d * .060, body_ + d * .065, .0235, 'chrome', .022, n=28), cyl('DragKnob', body_ + d * .065, body_ + d * .073, .011, 'carbon', .009, n=12), tube('Bail', [body_ + d * .030 + v * .026, body_ + d * .062 + v * .031, body_ + d * .075 + q * .022, body_ + d * .062 - v * .031, body_ + d * .030 - v * .026], .0014, 'chrome', res=1), tube('ReelCrank', [body_ + v * .017, body_ + v * .030, body_ + v * .034 - d * .042], .0034, 'steel'), cyl('CrankKnob', body_ + v * .034 - d * .042, body_ + v * .058 - d * .042, .0085, 'carbon', .0075, n=16))
def d_deck():
    bz_ = deck_z(0, Uy(3.0)); az_ = lambda y: deck_z(0, Uy(y))
    # anchor chain, shackle and hawse pipe
    for k in range(13): y = 2.850 - .0205 * k; add(link((.004 * sin(k * .9), y, max(az_(y) + .010, bz_ + .050 - .0065 * k)), (0, 1, -.2 if k < 6 else 0), (1, 0, .6) if k % 2 else (-.6, 0, 1)))
    add(tube('Shackle', [(-.011, 2.862, bz_ + .050), (-.012, 2.880, bz_ + .053), (0, 2.893, bz_ + .055), (.012, 2.880, bz_ + .053), (.011, 2.862, bz_ + .050)], .0035, 'steel'), cyl('ShacklePin', (-.018, 2.862, bz_ + .050), (.018, 2.862, bz_ + .050), .0034, 'steel', n=8), cyl('HawseRim', (0, 2.515, az_(2.515) - .001), (0, 2.515, az_(2.515) + .008), .030, 'chrome', .027, n=28), cyl('HawseHole', (0, 2.515, az_(2.515) + .007), (0, 2.515, az_(2.515) + .0085), .020, 'rubber', n=24))
    # bow eye through the stem
    u = .895; zk = lines(u)[2]; p, q_ = Vector((0, Y0 + LEN * u, zk)), Vector((0, Y0 + LEN * (u + .02), lines(u + .02)[2])); t = (q_ - p).normalized(); n = Vector((0, t.z, -t.y)); add(tube('BowEye', [p + t * (.030 * cos(a)) + n * (.040 * sin(a) + .002) for a in [k * pi / 14 for k in range(15)]], .0062, 'chrome'), *[cyl('EyeWasher', p + t * d, p + t * d + n * .006, .015, 'chrome', n=20) for d in (-.030, .030)])
    # nav light wires dive through small glands behind each lamp
    for s in (1, -1): u = .915; y = Y0 + LEN * u - .19; x = s * (lines(u)[0] - .070); z = deck_z(x, Uy(y)); add(wire('NavWire', [(x, y + .028, z + .014), (x, y + .014, z + .020), (x, y + .002, z + .014)], .0024), *gland((x, y, z), Z, .0045))
    # hull sides: engine-room vents, registration stickers
    for s in (1, -1):
        for k in range(5): z = .615 + .016 * k; add(box('VentSlat', (s * (side_x(-2.38, z) + .004), -2.38, z), (.010, .150, .006), 'chrome', .002, rot=(0, rad(s * 28), 0), seg=1))
        add(tube('VentFrame', [(s * (side_x(-2.38 + a, .647 + b) + .003), -2.38 + a, .647 + b) for a, b in rounded([(-.086, -.046), (.086, -.046), (.086, .046), (-.086, .046)], .014)], .0045, 'chrome', cyclic=True), *[screw((s * (side_x(-2.38 + a, .647 + b) + .004), -2.38 + a, .647 + b), (s, 0, 0), .004) for a in (-.078, .078) for b in (-.038, .038)])
        yv = 1.42 - s * 0 - .47; add(place([box('RegSticker', (0, 0, .0010), (.052, .052, .001), 'cblu', 0), text('FL', .016, 'white', lambda a, b: (a, b + .012, .0022)), text('27', .022, 'white', lambda a, b: (a, b - .010, .0022))], (s * (side_x(yv, .80) + .001), yv, .80), Vector((0, s, 0)), Z))
    # wiper on the helm side of the glass: motor, arm, blade, wire to the deck
    i0 = 55; a, b_ = Vector(lo[i0]), Vector(hi[i0]); upg = (b_ - a).normalized(); tg = (Vector(lo[i0 + 1]) - Vector(lo[i0 - 1])).normalized(); ng = tg.cross(upg).normalized(); ng = ng if ng.y > 0 else -ng; w0 = a + upg * .050 + ng * .016; dr = (upg * .95 - tg * .42).normalized(); tip = w0 + dr * .235 + ng * .010
    add(cyl('WiperHub', w0 - ng * .014, w0 + ng * .012, .016, 'carbon', .013, n=22), tube('WiperArm', [w0 + ng * .008, w0 + dr * .12 + ng * .016, tip], .0036, 'carbon'), cyl('WiperNut', w0 + ng * .012, w0 + ng * .018, .007, 'chrome', n=6), tube('WiperFrame', [tip - upg * .115 + ng * -.004, tip + ng * .001, tip + upg * .115 - ng * .004], .0030, 'carbon'), tube('WiperBlade', [tip - upg * .130 - ng * .010, tip - ng * .008, tip + upg * .130 - ng * .010], .0026, 'rubber'))
    g = a + ng * .055 + tg * .02; g.z = deck_z(g.x, Uy(g.y)); add(wire('WiperWire', [w0 - upg * .012 + ng * .004, w0 - upg * .034 + ng * .018, g + Vector((0, 0, .026)), g + Z * .012], .0026), *gland(g, Z, .0050))
    rod(1, -1.62); rod(-1, -1.62)
    # hatch: gasket and bolts; rub rail end caps at the transom
    for x in (-.225, .225):
        for y in (-.225, 0, .225): add(tilt([screw((x, y, .019), r=.0045)], (0, 1.62, hz), ang))
    for s in (1, -1): add(box('RailCap', (s * (lines(0)[0] + .010), Y0 - .012, lines(0)[1] - .015), (.066, .026, .066), 'chrome', .012), screw((s * (lines(0)[0] + .010), Y0 - .026, lines(0)[1] - .015), (0, -1, 0), .006))

# ---------------------------------------------------------------- 4. cockpit
def d_cockpit():
    ring, plug = ([], []), ([], [])
    for i in range(22):                                                    # teak plugs over the plank screws
        x = -.76 + (1.52 / 22) * (i + .5)
        for y in (-2.16, -1.50, -.62, .02, .36):
            if y == -1.50 and abs(x) > .70: continue
            for d in (-.017, .017):
                for V, F, r, h in ((*ring, .0048, .0074), (*plug, .0040, .0079)): k = len(V); V += [(x + d + r * cos(a), y + r * sin(a), FLOOR + h) for a in [j * pi / 4 for j in range(8)]]; F.append(list(range(k, k + 8)))
    add(mesh('BungRing', *ring, 'teakd'), mesh('BungTop', *plug, 'teak'))
    for s in (1, -1):
        for k in range(12): y = -2.03 + .205 * k; add(cyl('Snap', (s * (lines(Uy(y))[0] - SD - .008), y, lines(Uy(y))[1] + .006), (s * (lines(Uy(y))[0] - SD - .008), y, lines(Uy(y))[1] + .012), .0068, 'chrome', .005, n=14))
        for y in (-1.55, -.30, .28):                                       # courtesy lights
            p = owall(s, y, .455); n = Vector((-s, 0, .12)).normalized(); add(cyl('StepLight', p, p + n * .006, .021, 'chrome', .019, n=26), cyl('StepLens', p + n * .005, p + n * .008, .014, 'lens', .012, n=20))
        for k in range(8): a = k * pi / 4 + .4; p = owall(s, -.62, .56, .004); n = Vector((-s, 0, .12)).normalized(); add(screw(p + n * .0050 + Vector((0, cos(a), sin(a))) * .078, n, .0034))
        for y in (-1.45, -.80): add(screw(owall(s, y, .640, .010), (-s, 0, 0), .004))
        add(*[box('BenchHinge', (s * .20 + s * .33 * k, -1.606, .628), (.050, .020, .010), 'chrome', .003) for k in (0, 1)])
    # battery switch with its label, bilge pump switch, builder's capacity plate on the front of the bench
    add(place([cyl('BatRim', (0, 0, 0), (0, 0, .010), .046, 'carbon', .043, n=36), cyl('BatDial', (0, 0, .010), (0, 0, .016), .034, 'cred', .031, n=32), box('BatKnob', (0, 0, .024), (.014, .056, .016), 'cred', .005), *[text(t, .0085, 'white', lambda a, b, q=q: (a + q[0], b + q[1], .0105)) for t, q in (('OFF', (0, .0385)), ('1', (-.0385, 0)), ('2', (.0385, 0)), ('ALL', (0, -.0385)))], text('MAIN BATTERY', .010, 'label', lambda a, b: (a, b + .058, .0012))], (-.52, -1.609, .50), *FWD))
    add(place([box('PumpPlate', (0, 0, .002), (.040, .062, .004), 'carbon', .003), box('PumpRocker', (0, -.004, .008), (.017, .028, .010), 'black', .003, rot=(rad(9), 0, 0)), text('BILGE', .0075, 'ink', lambda a, b: (a, b + .022, .0046))], (-.400, -1.609, .50), *FWD))
    add(place([box('CapPlate', (0, 0, .001), (.150, .098, .002), 'plate', .001, seg=1)] + [text(t, z, 'label', lambda a, b, y=y: (a, b + y, .0026)) for t, z, y in (('MAXIMUM CAPACITIES', .0098, .036), ('8 PERSONS OR 1200 LBS', .0082, .017), ('1650 LBS PERSONS, MOTOR, GEAR', .0060, .002), ('300 H.P. MOTOR', .0082, -.014), ('SANDBAR BOAT WORKS  KEY LARGO FL', .0050, -.034))] + [screw((a, b, .001), r=.003) for a in (-.069, .069) for b in (-.043, .043)], (.52, -1.609, .50), *FWD))
    # fire extinguisher: gauge, pin, label and wall bracket
    b = Vector((-.70, .36, .44)); add(cyl('ExtGauge', b + Vector((0, -.026, .300)), b + Vector((0, -.034, .300)), .011, 'chrome', n=20), cyl('ExtDial', b + Vector((0, -.034, .300)), b + Vector((0, -.0350, .300)), .0088, 'ink', n=18), tube('ExtPin', [b + Vector((.012 + .009 * cos(a), -.004 + .009 * sin(a), .318)) for a in [k * pi / 6 for k in range(12)]], .0013, 'steel', cyclic=True, res=0), text('FIRE', .024, 'white', lambda a_, c_: (b.x + .0386 * sin(a_ / .0386), b.y - .0386 * cos(a_ / .0386), b.z + .185 + c_)), text('PULL PIN  AIM  SQUEEZE', .0062, 'white', lambda a_, c_: (b.x + .0386 * sin(a_ / .0386), b.y - .0386 * cos(a_ / .0386), b.z + .160 + c_)), box('ExtBracket', b + Vector((0, .060, .13)), (.050, .050, .20), 'steel', .003))
    # cooler: hinges, drain plug, feet, badge
    c = Vector((-.52, -1.36, FLOOR)); add(*[box('CoolerHinge', c + Vector((d, -.146, .240)), (.045, .010, .034), 'silver', .003) for d in (-.12, .12)], cyl('CoolerDrain', c + Vector((.198, .06, .05)), c + Vector((.212, .06, .05)), .013, 'carbon', n=16), *[box('CoolerFoot', c + Vector((a, q, .010)), (.05, .05, .018), 'rubber', .005) for a in (-.16, .16) for q in (-.10, .10)], flat('TIDEWATER 40', .024, 'navy', c + Vector((0, .1412, .15)), FWD))
    # seats: swivel plates, bolts and fore-aft rail stops
    for x in (.42, -.42): add(cyl('Swivel', (x, -.50, .600), (x, -.50, .621), .095, 'silver', n=36), *[box('SeatRail', (x + d, -.50, .623), (.022, .330, .012), 'alu', .002) for d in (-.105, .105)], *[cyl('SeatBolt', (x + a, -.50 + q, .611), (x + a, -.50 + q, .6235), .008, 'steel', n=6) for a in (-.105, .105) for q in (-.14, .14)])
    # fold-out tackle drawer in the port cockpit side, dash label, compass screws
    add(*[screw((.42 + .040 * cos(a), .56 + .040 * sin(a), .991 + DL), r=.0034) for a in (.7, 2.4, 4.0, 5.5)], place([text('SANDBAR 197', .013, 'navy', lambda a, q: (a, q, .001), .2, 1.1)], (-.43, .4135, .665 + DL), X, Z))

# ---------------------------------------------------------------- 5. surfaces: small repeating pictures for grain, leather, non-slip and rope
def tile_noise(n, fx, fy, seed, pw=1.):
    """noise that repeats without a seam. fx, fy: how fine it is in each direction"""
    r = np.random.default_rng(seed); F_ = np.fft.fft2(r.standard_normal((n, n))); k = np.fft.fftfreq(n) * n; kx, ky = np.meshgrid(k, k); q = np.sqrt((kx / fx) ** 2 + (ky / fy) ** 2); a = np.real(np.fft.ifft2(F_ * np.exp(-q ** 2) * q ** pw)); return (a - a.mean()) / a.std()
def tile_cells(n, cells, seed):
    r = np.random.default_rng(seed); p = (np.stack(np.meshgrid(np.arange(cells), np.arange(cells)), -1).reshape(-1, 2) + r.random((cells * cells, 2)) * .85) / cells; y, x = np.mgrid[0:n, 0:n] / n; d1, d2 = np.full((n, n), 9.), np.full((n, n), 9.)
    for q in p: dx, dy = np.abs(x - q[0]), np.abs(y - q[1]); d = np.hypot(np.minimum(dx, 1 - dx), np.minimum(dy, 1 - dy)) * cells; near = d < d1; d2 = np.where(near, d1, np.minimum(d2, d)); d1 = np.where(near, d, d1)
    return np.clip((d2 - d1) * 2.2, 0, 1) ** .5
def picture(name, a, srgb=False):
    a = np.clip(a, 0, 1); a = np.repeat(a[..., None], 3, 2) if a.ndim == 2 else a; h_, w_ = a.shape[:2]; im = bpy.data.images.new(name, w_, h_, alpha=False); im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; px = np.ones((h_, w_, 4), np.float32); px[..., :3] = a; im.pixels.foreach_set(px.ravel()); im.pack(); return im
def bumps(name, h_, k): gx, gy = (np.roll(h_, -1, 1) - np.roll(h_, 1, 1)) * k, (np.roll(h_, -1, 0) - np.roll(h_, 1, 0)) * k; l = np.sqrt(gx * gx + gy * gy + 1); return picture(name, np.stack([-gx / l * .5 + .5, -gy / l * .5 + .5, 1 / l * .5 + .5], -1))
TILE = {'Teak': .42, 'SeatCream': .070, 'SeatNavy': .070, 'NonSkid': .064, 'Rope': .020, 'Deck': .9, 'GelcoatWhite': .9, 'Rubber': .055, 'SatinBlack': .055, 'RodCork': .06}      # size of one repeat in metres
def d_surfaces():
    n = 512; g = tile_noise(n, 34, 2.0, 1) * .6 + tile_noise(n, 90, 3.0, 2) * .5 + tile_noise(n, 7, 1.2, 3) * .7; pore = np.clip(tile_noise(n, 170, 7, 4) - 1.5, 0, 1); lin = np.array([.30, .15, .065]) * (1 + .20 * g[..., None] * np.array([.9, 1., 1.1])) * (1 - .55 * pore[..., None]); srgb = lambda c: np.where(c < .0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-6), 1 / 2.4) - .055)
    skin = tile_cells(n, 26, 5); s_ = 256; y, x = np.mgrid[0:s_, 0:s_] / s_; dm = np.clip((np.minimum(np.abs(((x + y) * 8) % 1 - .5), np.abs(((x - y) * 8) % 1 - .5))) * 5, 0, 1); rp = np.abs(np.sin((x + y) * 2 * pi * 2)) ** .5; dirt = tile_noise(n, 5, 5, 8) * .5 + tile_noise(n, 22, 22, 9) * .35
    im = dict(teak=picture('boat_teak', srgb(np.clip(lin, 0, 1)), True), teak_n=bumps('boat_teak_n', g * .10 - pore * .5, 1.3), skin_n=bumps('boat_leather_n', skin + tile_noise(n, 120, 120, 6) * .04, 1.1), skid_n=bumps('boat_nonskid_n', dm, 1.6), rope_n=bumps('boat_rope_n', rp, 2.4), wear=picture('boat_wear_orm', np.stack([np.ones((n, n)), np.clip(.80 + .13 * dirt, .45, 1), np.zeros((n, n))], -1)))
    def use(name, col=None, nrm=None, strength=1., orm=False):
        m = bpy.data.materials[name]; nt = m.node_tree; b = next(q for q in nt.nodes if q.type == 'BSDF_PRINCIPLED')
        def tex(i): t = nt.nodes.new('ShaderNodeTexImage'); t.image = im[i]; return t
        if col: nt.links.new(tex(col).outputs[0], b.inputs['Base Color'])
        if nrm: q = nt.nodes.new('ShaderNodeNormalMap'); q.inputs[0].default_value = strength; nt.links.new(tex(nrm).outputs[0], q.inputs['Color']); nt.links.new(q.outputs[0], b.inputs['Normal'])
        if orm:                                                            # uneven shine where hands, feet and salt have been
            s = nt.nodes.new('ShaderNodeSeparateColor'); k = nt.nodes.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = b.inputs['Roughness'].default_value * 1.25; nt.links.new(tex('wear').outputs[0], s.inputs[0]); nt.links.new(s.outputs[1], k.inputs[0]); nt.links.new(k.outputs[0], b.inputs['Roughness'])
    use('Teak', 'teak', 'teak_n', .8); use('SeatCream', None, 'skin_n', .55); use('SeatNavy', None, 'skin_n', .55); use('NonSkid', None, 'skid_n', .9); use('Rope', None, 'rope_n', 1.); use('Rubber', None, 'skin_n', .35); use('SatinBlack', None, 'skin_n', .30); use('RodCork', None, 'skin_n', .6); use('Deck', orm=True); use('GelcoatWhite', orm=True)
def unwrap(ob):
    """lay the pictures on flat from the side each face looks at; the grain always runs along the boat"""
    me = ob.data; [me.uv_layers.remove(l) for l in list(me.uv_layers)]; uv = me.uv_layers.new(name='UVMap'); nl, nf = len(me.loops), len(me.polygons); mw = np.array(ob.matrix_world); co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]
    vi = np.empty(nl, int); me.loops.foreach_get('vertex_index', vi); no = np.empty(nf * 3); me.polygons.foreach_get('normal', no); no = np.abs(no.reshape(-1, 3) @ mw[:3, :3].T); mi, tot = np.empty(nf, int), np.empty(nf, int); me.polygons.foreach_get('material_index', mi); me.polygons.foreach_get('loop_total', tot)
    size = np.array([TILE.get(m.name.split('.')[0], 0) if m else 0 for m in me.materials] or [0]); ax = np.repeat(no.argmax(1), tot); s = np.repeat(size[np.minimum(mi, len(size) - 1)], tot); p = co[vi]; a = np.where((ax == 0)[:, None], p[:, [2, 1]], np.where((ax == 1)[:, None], p[:, [0, 2]], p[:, [0, 1]])); uv.data.foreach_set('uv', np.where((s > 0)[:, None], a / np.maximum(s, 1e-6)[:, None], 0).astype(np.float32).ravel())
