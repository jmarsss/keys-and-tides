"""Models real leaves, twigs, palm fronds, grass and seaweed, then photographs them from above into one sheet for the game.
Makes assets/foliage.png (colour + cut-out) and assets/foliage_n.png (which way each leaf faces). tools/make_shoreline.py uses the same layout.
Run:  Blender --background --factory-startup --python tools/make_foliage.py
Sheet, 4 x 4 squares, row 0 at the top:  red mangrove x4 | sea grape x2, buttonwood, bay cedar | mangrove mass x2, sea oats, grass | palm frond (3 wide), seaweed + white patch
"""
import bpy, math, os, random, numpy as np
from mathutils import Vector
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PX = 2048
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
V, F, C = [], [], []; R = random.Random(4); X = Vector((1, 0, 0)); Z = Vector((0, 0, 1)); U = R.uniform
mix = lambda a, b, t: tuple(x + (y - x) * t for x, y in zip(a, b)); rv = lambda k=1: Vector((U(-k, k), U(-k, k), U(-k, k)))
OV = ([0, .12, .35, .65, .88, 1], [.06, .5, .95, 1, .6, .02]); RD = ([0, .03, .09, .18, .32, .5, .68, .82, .92, .98, 1], [.30, .55, .76, .90, .99, 1, .93, .77, .55, .28, .04]); NA = ([0, .3, .7, 1], [.5, 1, .8, .02])
def leaf(p, d, up, L, W, col, shp=OV, fold=.25, curl=.15, rib=None):
    d = d.normalized(); s = d.cross(up); s = s.normalized() if s.length > .01 else d.orthogonal().normalized(); n = s.cross(d); rows = []; rib = rib or mix(col, (.45, .50, .22), .28)
    for t, w in zip(*shp):
        m = p + d * L * t - n * curl * L * t * t; e = s * W * w * .5; h = n * fold * W * w * .5; i = len(V); V.extend([m - e + h, m, m + e + h]); C.extend([mix(col, (.02, .03, .01), .10), mix(col, rib, .25) if shp is RD else rib, col]); rows.append(i)
    for a, b in zip(rows, rows[1:]): F.extend([(a, a + 1, b + 1, b), (a + 1, a + 2, b + 2, b + 1)])
    if shp is RD and L > .1:                                                # sea grape: pale midrib and side veins
        q = lambda t, k: p + d * L * t - n * curl * L * t * t + s * W * .5 * k + n * (fold * W * .5 * abs(k) + .003); twig(q(0, 0), q(.95, 0), .0034, rib)
        for t, e in ((.02, .30), (.16, .52), (.34, .70), (.54, .86)):
            for k in (-1, 1): twig(q(t, 0), q(e, k * .80 * (1.05 - .35 * abs(e - .5))), .0011, mix(col, rib, .45))
def twig(a, b, r, col=(.13, .10, .07)):
    d = (b - a).normalized(); s = d.cross(Z).normalized(); i = len(V); V.extend([a - s * r, a + Z * r, a + s * r, b - s * r * .6, b + Z * r * .6, b + s * r * .6]); C.extend([col] * 6); F.extend([(i, i + 1, i + 4, i + 3), (i + 1, i + 2, i + 5, i + 4)])
def spot(cx, cy, r, ragged=.0):                                             # a point inside a round, slightly ragged patch of the square
    while True:
        x, y = U(-1, 1), U(-1, 1); a = math.atan2(y, x); k = 1 - ragged * (.5 + .5 * math.sin(a * 5 + cx * 3) * math.sin(a * 3 + 1 + cy))
        if x * x + y * y < k * k: return Vector((cx + x * r, cy + y * r, 0)), math.hypot(x, y)
def rosette(p, ax, L, n, green, W=.42):
    e1 = ax.orthogonal().normalized(); e2 = ax.cross(e1); a0 = U(0, 6.28)
    for k in range(n):
        a = a0 + k * 2.4; lift = .25 + .9 * k / n; o = e1 * math.cos(a) + e2 * math.sin(a); c = mix(green, (.16, .21, .045), R.random() ** 2 * .7); c = (.34, .27, .04) if R.random() < .02 else c
        leaf(p, o + ax * lift, ax, L * U(.75, 1.1) * (1 - .3 * k / n), L * W, c, OV, .3, U(.05, .3))
def mangrove(cx, cy):
    root = Vector((cx, cy - .40, -.3)); pts = sorted((spot(cx, cy + .01, .37, .25)[0] for _ in range(30)), key=lambda p: -abs(p.y - cy))
    for i in range(130): p, r = spot(cx, cy, .36, .3); p.z = U(-.42, -.2); leaf(p, rv(), Z + rv(.6), U(.09, .13), .045, mix((.018, .036, .010), (.04, .07, .015), R.random()))
    for p in pts: p.z = U(-.12, .1); twig(root + (p - root) * .35 + rv(.04), p, .006); rosette(p, (Z * .75 + (p - Vector((cx, cy - .2, -.3))) * 1.1 + rv(.35)).normalized(), .125, R.randint(6, 9), mix((.040, .085, .018), (.075, .130, .024), R.random()))
def mass(cx, cy):
    for i in range(500): p, r = spot(cx, cy, .40, .22); p.z = -.35; leaf(p, rv(), Z + rv(.5), .08, .04, mix((.012, .026, .008), (.028, .050, .012), R.random()))
    for i in range(300):
        p, r = spot(cx, cy, .44, .22); q = 7; lump = math.sin(p.x * q * 3.1 + cy) * math.sin(p.y * q * 2.7 + cx); p.z = -.12 * r + .10 * lump + U(-.05, .05); rosette(p, (Z + Vector((p.x - cx, p.y - cy, 0)) * 1.2 + rv(.4)).normalized(), .050, 6, mix((.036, .078, .017), (.080, .130, .025), .5 + .3 * lump + U(-.2, .2)))
def grape(cx, cy):
    root = Vector((cx, cy - .42, -.3))
    for i in range(16): p, r = spot(cx, cy, .30); p.z = U(-.42, -.28); leaf(p, rv(), Z + rv(.4), .19, .20, mix((.022, .045, .014), (.05, .085, .02), R.random()), RD, .15)
    for i in range(19):
        p, r = spot(cx, cy, .33, .15); p.z = U(-.15, .12); q = R.random(); c = mix((.050, .105, .030), (.115, .175, .045), R.random()); c = (.36, .11, .03) if q < .07 else (.38, .28, .05) if q < .13 else c; d = p - Vector((cx, cy - .15, 0)); twig(root + (p - root) * .4, p, .008, (.20, .13, .08)); L = U(.15, .21)
        leaf(p - d * .15, d + rv(.35), Z + rv(.45), L, L * 1.12, c, RD, U(-.05, .22), U(0, .2), mix(c, (.55, .42, .22), .38))
    for i in range(2):
        p, r = spot(cx, cy, .22); p.z = .1
        for k in range(26): t = k / 26; o = p + Vector((U(-.016, .008), -.13 * t, U(0, .02))); leaf(o, X, Z, .017, .017, mix((.10, .16, .04), (.20, .10, .08), R.random() ** 2), RD, 0, 0)
def scrub(cx, cy, silver):
    root = Vector((cx, cy - .42, -.3))
    for i in range(34): p, r = spot(cx, cy, .38); p.z = -.15; twig(root + (p - root) * U(.1, .5), p, .004, (.24, .20, .16))
    for i in range(330):
        p, r = spot(cx, cy, .41, .3); p.z = U(-.4, .12); k = (p.z + .4) / .52; c = mix((.10, .125, .09), (.27, .32, .24), k) if silver else mix((.022, .045, .012), (.085, .145, .030), k); c = mix(c, (.20, .20, .06), R.random() ** 3 * .6)
        for j in range(3): leaf(p, (p - root) * .8 + rv(.8), Z + rv(.6), U(.045, .07), .017 if silver else .026, c, OV if not silver else NA, .3)
def blade(p, h, lean, w, c, tip=(.42, .33, .16), n=5):
    i0 = len(V)
    for k in range(n + 1): t = k / n; q = p + Vector((lean * t ** 2.2, h * t * (1 - .16 * abs(lean) * t), 0)); ww = w * (1 - t) ** .7; V.extend([q - X * ww, q + X * ww]); C.extend([mix(mix(c, (.10, .09, .04), .5 * (1 - t) ** 2), tip, t * t * .8)] * 2)
    for k in range(n): a = i0 + 2 * k; F.append((a, a + 1, a + 3, a + 2))
def grass(cx, cy):
    for i in range(150): u = U(-1, 1); blade(Vector((cx + u * .16, cy - .47, U(-.2, .2))), U(.40, .92), u * .22 + U(-.17, .17), U(.0028, .0050), mix((.17, .20, .065), (.38, .33, .16), R.random()))
def oats(cx, cy):
    for i in range(26): u = U(-1, 1); blade(Vector((cx + u * .10, cy - .47, -.2)), U(.25, .55), u * .2 + U(-.12, .12), .0035, mix((.17, .20, .065), (.40, .34, .16), R.random()))
    for i in range(5):
        x0 = cx - .16 + i * .08; h = U(.72, .93); ln = U(.04, .16) * (1 if i > 1 else -.6); pts = [Vector((x0 + ln * t ** 2.5 * 1.6, cy - .47 + h * (t - .10 * t ** 5), 0)) for t in (k / 24 for k in range(25))]
        for a, b in zip(pts, pts[1:]): twig(a, b, .0032, (.42, .34, .16))
        for k in range(15, 25):
            for j in range(8): s = 1 if ln > 0 else -1; e = pts[k] + Vector((s * U(-.022, .050), -U(.008, .085), U(-.04, .05))); twig(pts[k], e, .0012, (.42, .34, .16)); leaf(e, Vector((s * .25 + U(-.4, .4), -1, 0)), Z + rv(.5), U(.024, .036), .0105, mix((.30, .20, .10), (.50, .375, .20), R.random()), OV, .2)
def frond(x0, cy):                                                         # rachis along x; leaflets of a coconut palm lean forward and split here and there
    n = 118
    for k in range(40): a, b = (Vector((x0 + 2.94 * t, cy, .03)) for t in (k / 40, (k + 1) / 40)); twig(a, b, .016 * (1 - k / 44), (.30, .30, .10))
    for i in range(n):
        t = (i + .5) / n; x = x0 + .10 + 2.80 * t; ll = .43 * math.sin(math.pi * min(1, t * .80 + .17)) ** .55
        for sg in (-1, 1):
            if R.random() < .035: continue
            c = mix((.040, .080, .018), (.095, .145, .030), R.random()); c = mix(c, (.33, .25, .09), .55 if R.random() < .06 else 0); d = Vector((.42 + .75 * t + U(-.1, .1), sg, U(-.1, .1))); leaf(Vector((x, cy, U(-.03, .02))), d, Z + rv(.35), ll * U(.86, 1.05) * (1 / d.normalized().y if False else 1), .026, c, NA, .5, U(-.05, .08), mix(c, (.2, .24, .07), .5))
def wrack(cx, cy):
    for i in range(420):
        p, r = spot(cx, cy, .36, .5); p.z = U(-.1, .1); a = U(-1.1, 1.1) + (3.14 if R.random() < .5 else 0); c = mix((.050, .034, .020), (.17, .115, .055), R.random() ** 1.5); c = (.30, .27, .20) if R.random() < .05 else c; leaf(p, Vector((math.cos(a), math.sin(a) * .7, U(-.2, .2))), Z, U(.06, .17), .010, c, NA, .1, U(-.5, .5))
cen = lambda c, r: (c + .5, 3.5 - r)
for k in range(4): mangrove(*cen(k, 0))
grape(*cen(0, 1)); grape(*cen(1, 1)); scrub(*cen(2, 1), False); scrub(*cen(3, 1), True); mass(*cen(0, 2)); mass(*cen(1, 2)); oats(*cen(2, 2)); grass(*cen(3, 2)); frond(0, .5); wrack(3.5, .5)

me = bpy.data.meshes.new('Sheet'); me.from_pydata(V, [], F); at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', [x for c in C for x in (*c, 1)]); ob = bpy.data.objects.new('Sheet', me); bpy.context.collection.objects.link(ob)
for p in me.polygons: p.use_smooth = True
print('SHEET', len(F), 'faces')
def mat(normal):
    m = bpy.data.materials.new('M'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); o = t.nodes.new('ShaderNodeOutputMaterial')
    if normal: g = t.nodes.new('ShaderNodeNewGeometry'); a = t.nodes.new('ShaderNodeVectorMath'); a.operation = 'MULTIPLY_ADD'; a.inputs[1].default_value = a.inputs[2].default_value = (.5, .5, .5); t.links.new(g.outputs['Normal'], a.inputs[0]); s = t.nodes.new('ShaderNodeEmission'); t.links.new(a.outputs[0], s.inputs[0])
    else: g = t.nodes.new('ShaderNodeVertexColor'); g.layer_name = 'Col'; s = t.nodes.new('ShaderNodeBsdfDiffuse'); t.links.new(g.outputs['Color'], s.inputs[0])
    t.links.new(s.outputs[0], o.inputs['Surface']); return m
S = bpy.context.scene; S.render.engine = 'CYCLES'; S.render.resolution_x = S.render.resolution_y = PX; S.render.film_transparent = True; S.cycles.max_bounces = 2; w = bpy.data.worlds.new('W'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.15
c = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); c.data.type = 'ORTHO'; c.data.ortho_scale = 4; c.location = (2, 2, 5); S.collection.objects.link(c); S.camera = c; S.render.image_settings.file_format = 'OPEN_EXR'; S.render.image_settings.color_mode = 'RGBA'
def shoot(m, n):
    me.materials.clear(); me.materials.append(m); S.cycles.samples = n; f = bpy.app.tempdir + 'sheet.exr'; S.render.filepath = f; bpy.ops.render.render(write_still=True); i = bpy.data.images.load(f, check_existing=False); a = np.empty(PX * PX * 4, np.float32); i.pixels.foreach_get(a); return a.reshape(PX, PX, 4)
def finish(rgb, al, blank):                                                 # spread colours past the cut-out edge so far-away leaves get no dark rims
    know = al > .5; out = np.where(know[..., None], rgb, 0); W = know.astype(np.float32)
    for _ in range(24):
        s = sum(np.roll(out * W[..., None], d, a) for d, a in ((1, 0), (-1, 0), (1, 1), (-1, 1))); n = sum(np.roll(W, d, a) for d, a in ((1, 0), (-1, 0), (1, 1), (-1, 1))); new = (W == 0) & (n > 0); out[new] = s[new] / n[new][:, None]; W[new] = 1
    T = PX // 4
    for j in range(4):
        for i in range(4): sl = np.s_[j * T:j * T + T, i * T:i * T + T]; k = know[sl]; m = out[sl][k].mean(0); o = out[sl]; o[W[sl] == 0] = m if blank is None else blank
    return out
def save(a, name): im = bpy.data.images.new(name, PX, PX, alpha=True); im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'CHANNEL_PACKED'; im.pixels.foreach_set(a.astype(np.float32).ravel()); im.filepath_raw = ROOT + '/assets/' + name; im.file_format = 'PNG'; im.save()
col = shoot(mat(False), 48); al = np.clip(col[..., 3], 0, 1); rgb = col[..., :3] / np.maximum(al, 1e-3)[..., None]; nor = shoot(mat(True), 8); nr = nor[..., :3] / np.maximum(nor[..., 3], 1e-3)[..., None]
rgb = np.clip(finish(rgb, al, None), 0, 1); rgb = np.where(rgb < .0031308, rgb * 12.92, 1.055 * rgb ** (1 / 2.4) - .055); nr = finish(nr, al, (.5, .5, 1)); al[:64, -64:] = 1; rgb[:64, -64:] = 1; nr[:64, -64:] = (.5, .5, 1)
save(np.dstack([rgb, al]), 'foliage.png'); save(np.dstack([np.clip(nr, 0, 1), np.ones_like(al)]), 'foliage_n.png'); print('SAVED')
