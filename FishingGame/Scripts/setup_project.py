"""Builds the project's assets: imports the Blender parts, creates the water / spray materials and the Lake level.
Safe to run again: it replaces the assets it made. Run with UnrealEditor-Cmd ... -run=pythonscript -script=<this file>"""
import unreal as u, os
P = u.Paths.convert_relative_path_to_full(u.Paths.project_dir()); T = u.AssetToolsHelpers.get_asset_tools(); EA = u.EditorAssetLibrary; ME = u.MaterialEditingLibrary; MP = u.MaterialProperty
ONLY = os.environ.get('ONLY', '')

def imp(f, dest):
    t = u.AssetImportTask(); t.filename = P + 'Import/' + f; t.destination_path = dest; t.automated = True; t.replace_existing = True; t.save = True; T.import_asset_tasks([t]); return [str(x) for x in t.imported_object_paths]
if ONLY in ('', 'import', 'tex'):
  if ONLY != 'tex':
    for n, d in (('SM_BoatBody', '/Game/Boat'), ('SM_Outboard', '/Game/Boat'), ('SM_Propeller', '/Game/Boat'), ('SM_SteeringWheel', '/Game/Boat'), ('SM_Drop', '/Game/Water')): u.log('IMPORTED %s -> %s' % (n, imp(n + '.glb', d)))
  for tx in ('T_Foam', 'T_Seabed'):
    imp(tx + '.png', '/Game/Water')
    x = EA.load_asset('/Game/Water/' + tx); x.set_editor_property('srgb', False); x.set_editor_property('compression_settings', u.TextureCompressionSettings.TC_VECTOR_DISPLACEMENTMAP); x.set_editor_property('never_stream', True); EA.save_loaded_asset(x)
  if ONLY != 'tex':
    for a in EA.list_assets('/Game/Boat', True) + EA.list_assets('/Game/Water', True):
        o = EA.load_asset(a)
        if isinstance(o, u.StaticMesh): b = o.get_bounding_box(); u.log('MESH %s min %s max %s mats %d' % (a, b.min, b.max, len(o.static_materials)))

def new_mat(name):
    p = '/Game/Water/' + name
    if EA.does_asset_exist(p): EA.delete_asset(p)
    return T.create_asset(name, '/Game/Water', u.Material, u.MaterialFactoryNew())
F1, F2, F3 = u.CustomMaterialOutputType.CMOT_FLOAT1, u.CustomMaterialOutputType.CMOT_FLOAT2, u.CustomMaterialOutputType.CMOT_FLOAT3
class G:
    def __init__(s, m): s.m = m; s.c = {}; s.y = 0
    def ex(s, cls, **k):
        s.y += 90; e = ME.create_material_expression(s.m, cls, -900, s.y)
        for a, b in k.items(): e.set_editor_property(a, b)
        return e
    def tex(s, n):
        if n not in s.c: s.c[n] = s.ex(u.MaterialExpressionTextureObjectParameter, parameter_name=n, texture=EA.load_asset('/Game/Water/T_Seabed' if n == 'BedTex' else '/Game/Water/T_Foam'), sampler_type=u.MaterialSamplerType.SAMPLERTYPE_LINEAR_COLOR)
        return (s.c[n], '')
    def vec(s, n):                                                       # full float4 = rgb + a
        if n not in s.c: v = s.ex(u.MaterialExpressionVectorParameter, parameter_name=n); a = s.ex(u.MaterialExpressionAppendVector); ME.connect_material_expressions(v, '', a, 'A'); ME.connect_material_expressions(v, 'A', a, 'B'); s.c[n] = a
        return (s.c[n], '')
    def num(s, n, d=0.):
        if n not in s.c: s.c[n] = s.ex(u.MaterialExpressionScalarParameter, parameter_name=n, default_value=d)
        return (s.c[n], '')
    def custom(s, code, ins, out, extra=()):
        e = s.ex(u.MaterialExpressionCustom, code=code, output_type=out); L = []
        for n in ins: c = u.CustomInput(); c.set_editor_property('input_name', n); L.append(c)
        e.set_editor_property('inputs', L); L = []
        for n, t in extra: c = u.CustomOutput(); c.set_editor_property('output_name', n); c.set_editor_property('output_type', t); L.append(c)
        e.set_editor_property('additional_outputs', L)
        for n, (src, o) in ins.items():
            if not ME.connect_material_expressions(src, o, e, n): u.log_error('CONNECT FAIL ' + n)
        return e

VS = '''
float2 o = Centre.zw, p = o + Grid*Cell, a = abs(p-Cam.xy)/(Cell*64.0); float m = saturate((max(a.x,a.y)-0.70)/0.25);
p -= frac(Grid*0.5)*2.0*Cell*m; float s = Cell*(1.0+m);
#define OC(T,L) Texture2DSampleLevel(T, T##Sampler, p/L+0.5/256.0, max(0.0,log2(s*256.0/L))).xyz
float3 w = float3(p,0) + OC(Disp0,256.0) + OC(Disp1,37.0) + OC(Disp2,5.3);
float2 q = abs(w.xy-Centre.xy); if (max(q.x,q.y) < 39.0) w += Texture2DSampleLevel(WakeDisp, WakeDispSampler, w.xy/80.0+0.5/512.0, max(0.0,log2(s*512.0/80.0))).xyz;
PO = p; return (w-float3(o+Grid*Cell,0))*100.0;
'''
PS = '''
float2 W = WPos.xy*0.01; float3 E = (CamPos-WPos)*0.01; float dist = length(E); float3 V = E/dist;
float px = sqrt(length(ddx(P))*length(ddy(P))+1e-12); float4 s = 0; float lost = 0.0004;
#define SL(T,L,v) s += Texture2DSample(T, T##Sampler, P/L+0.5/256.0); lost += v*smoothstep(0.0,6.0,log2(max(px*256.0/L,1e-4)));
SL(Slope0,256.0,SlopeVar.x) SL(Slope1,37.0,SlopeVar.y) SL(Slope2,5.3,SlopeVar.z)
float2 wq = abs(W-Centre.xy); float inW = max(wq.x,wq.y) < 39.0 ? 1.0 : 0.0; float2 du = ddx(W), dv = ddy(W);
s += Texture2DSampleGrad(WakeSlope, WakeSlopeSampler, W/80.0+0.5/512.0, du/80.0, dv/80.0)*inW;
float4 wf = max(Texture2DSampleGrad(FoamMap, FoamMapSampler, W/80.0+0.5/1024.0, du/80.0, dv/80.0),0)*inW;
float caps = Texture2DSample(Disp0, Disp0Sampler, P/256.0+0.5/256.0).a + 0.8*Texture2DSample(Disp1, Disp1Sampler, P/37.0+0.5/256.0).a;
float3 N = normalize(float3(-s.x/max(1.0+s.z,0.35), -s.y/max(1.0+s.w,0.35), 1.0));
// foam: coverage decides how much of the bubble raft shows, so it thins into lace and single bubbles as it dies
float2 fp = W + (s.xy)*0.06; float4 t0 = Texture2DSample(Pattern, PatternSampler, fp/1.55), t1 = Texture2DSample(Pattern, PatternSampler, fp.yx/6.1+0.37);
float far = smoothstep(25.0,180.0,dist); float cov = saturate(wf.x*0.80 + wf.y*0.55 + caps*0.62);
float r = lerp(t1.r*0.62+t0.r*0.38, 0.5, far*0.7), th = 1.0-cov, sw = lerp(0.07,0.45,saturate(cov*0.7+far*0.5));
float f = smoothstep(th-sw*0.35, th+sw, r*0.94+0.03)*smoothstep(0.015,0.14,cov); f *= lerp(0.62+0.38*t0.g, 1.0, saturate(wf.x*0.8));
float2 b = (t0.ba-0.5)*(1.0-far)*0.9 + (t1.ba-0.5)*0.6; N = normalize(N + float3(-b*f,0));
if (dot(N,V) < 0.02) N = normalize(N+V*(0.02-dot(N,V)));
FoamA = saturate(f); Rough = lerp(saturate(pow(max(lost*2.0,1e-6),0.25)), 0.72, FoamA); Bub = saturate(wf.z*0.75+caps*0.15);
FoamC = lerp(float3(0.70,0.76,0.78), float3(0.93,0.94,0.94), saturate(wf.x+0.35*t0.g));
// cut the water out of the boat, and out of the area a finer grid already covers
float3 q = WPos*0.01-BoatP.xyz; float bx = dot(q,BoatF.xyz), by = abs(dot(q,BoatR.xyz)), bz = dot(q,BoatU.xyz), uu = saturate((bx+2.8)/6.0), hw = 1.15*(1.0-pow(saturate((uu-0.35)/0.65),2.6))*(0.93+0.07*min(1.0,uu/0.35))-0.13;
Mask = (bx > -2.72 && bx < 2.9 && by < hw && bz > 0.30 && bz < 1.6) ? 0.0 : 1.0;
if (Finest < 0.5) { float2 c = abs(P-Cam.zw); if (max(c.x,c.y) < Cell*31.75) Mask = 0.0; }
return N;
'''
if ONLY in ('', 'mat'):
    m = new_mat('M_Water'); g = G(m)
    m.set_editor_property('shading_model', u.MaterialShadingModel.MSM_SINGLE_LAYER_WATER); m.set_editor_property('blend_mode', u.BlendMode.BLEND_MASKED); m.set_editor_property('tangent_space_normal', False); m.set_editor_property('two_sided', True)
    vs = g.custom(VS, dict(Grid=(g.ex(u.MaterialExpressionTextureCoordinate), ''), Cell=g.num('Cell', .1), Cam=g.vec('Cam'), Centre=g.vec('Centre'), Disp0=g.tex('Disp0'), Disp1=g.tex('Disp1'), Disp2=g.tex('Disp2'), WakeDisp=g.tex('WakeDisp')), F3, [('PO', F2)])
    ME.connect_material_property(vs, 'return', MP.MP_WORLD_POSITION_OFFSET); vi = g.ex(u.MaterialExpressionVertexInterpolator); u.log('VI %s' % ME.connect_material_expressions(vs, 'PO', vi, ''))
    ins = dict(P=(vi, ''), WPos=(g.ex(u.MaterialExpressionWorldPosition), ''), CamPos=(g.ex(u.MaterialExpressionCameraPositionWS), ''))
    for n in ('Slope0', 'Slope1', 'Slope2', 'Disp0', 'Disp1', 'WakeSlope', 'FoamMap', 'Pattern'): ins[n] = g.tex(n)
    for n in ('Cam', 'Centre', 'SlopeVar', 'BoatP', 'BoatF', 'BoatR', 'BoatU'): ins[n] = g.vec(n)
    ins['Cell'] = g.num('Cell'); ins['Finest'] = g.num('Finest', 1)
    ps = g.custom(PS, ins, F3, [('FoamA', F1), ('Rough', F1), ('Bub', F1), ('Mask', F1), ('FoamC', F3)])
    for o, p in (('return', MP.MP_NORMAL), ('FoamA', MP.MP_OPACITY), ('Rough', MP.MP_ROUGHNESS), ('Mask', MP.MP_OPACITY_MASK), ('FoamC', MP.MP_BASE_COLOR)): u.log('%s %s' % (o, ME.connect_material_property(ps, o, p)))
    ME.connect_material_property(g.ex(u.MaterialExpressionConstant, r=.255), '', MP.MP_SPECULAR)
    w = g.ex(u.MaterialExpressionSingleLayerWaterMaterialOutput)
    # per centimetre: clear Florida Keys water: red goes first, so pale sand turns turquoise. Bubbles scatter a lot of light, which is what makes a wake glow pale green-blue
    sca = g.custom('return (float3(0.016,0.040,0.052) + B*B*float3(2.6,2.9,2.85))*0.01;', dict(B=(ps, 'Bub')), F3); ab = g.ex(u.MaterialExpressionConstant3Vector, constant=u.LinearColor(.0034, .00062, .00036, 0))
    for s_, n in ((sca, 'Scattering Coefficients'), (ab, 'Absorption Coefficients'), (g.ex(u.MaterialExpressionConstant, r=.2), 'Phase G')): u.log('SLW %s %s' % (n, ME.connect_material_expressions(s_, '', w, n) or ME.connect_material_expressions(s_, '', w, n.replace(' ', ''))))
    u.log('SLW inputs %s' % ME.get_material_expression_input_names(w)); ME.recompile_material(m); EA.save_loaded_asset(m)

    # ---- the seabed: pale sand, ripples, seagrass, and sunlight focused by the simulated waves above
    m = new_mat('M_Seabed'); g = G(m); m.set_editor_property('blend_mode', u.BlendMode.BLEND_MASKED); m.set_editor_property('tangent_space_normal', False)
    HB = '#define BH(q) (-Bed.x + Bed.y*((Texture2DSampleLevel(BedTex,BedTexSampler,(q)/310.0,LOD).r-0.5)*2.2 + (Texture2DSampleLevel(BedTex,BedTexSampler,(q).yx/93.0+0.31,LOD).r-0.5)*0.7))\n'
    vs = g.custom(HB + '''
float2 o = Centre.zw, p = o + Grid*Cell, a = abs(p-Cam.xy)/(Cell*64.0); float mm = saturate((max(a.x,a.y)-0.70)/0.25); p -= frac(Grid*0.5)*2.0*Cell*mm;
#define LOD max(0.0,log2(Cell*(1.0+mm)*1024.0/93.0))
PO = p; float z = BH(p); return (float3(p,z)-float3(o+Grid*Cell,0))*100.0;
#undef LOD
''', dict(Grid=(g.ex(u.MaterialExpressionTextureCoordinate), ''), Cell=g.num('Cell', .1), Cam=g.vec('Cam'), Centre=g.vec('Centre'), Bed=g.vec('Bed'), BedTex=g.tex('BedTex')), F3, [('PO', F2)])
    ME.connect_material_property(vs, 'return', MP.MP_WORLD_POSITION_OFFSET); vi = g.ex(u.MaterialExpressionVertexInterpolator); ME.connect_material_expressions(vs, 'PO', vi, '')
    ins = dict(P=(vi, ''), WPos=(g.ex(u.MaterialExpressionWorldPosition), ''), CamPos=(g.ex(u.MaterialExpressionCameraPositionWS), ''), Bed=g.vec('Bed'), Sun=g.vec('Sun'), Cam=g.vec('Cam'), Cell=g.num('Cell'), Finest=g.num('Finest', 1))
    for n in ('BedTex', 'Slope1', 'Slope2'): ins[n] = g.tex(n)
    ps = g.custom(HB + '''
#define LOD 0.0
float2 W = P; float dist = length(CamPos-WPos)*0.01, d = max(0.2,-WPos.z*0.01), near = 1.0-smoothstep(20.0,90.0,dist);
float e = 0.6; float2 gr = float2(BH(W+float2(e,0))-BH(W-float2(e,0)), BH(W+float2(0,e))-BH(W-float2(0,e)))/(2.0*e);
float4 r1 = Texture2DSample(BedTex,BedTexSampler,W/4.6), r2 = Texture2DSample(BedTex,BedTexSampler,W.yx/1.3+0.4);
float g1 = Texture2DSample(BedTex,BedTexSampler,W/140.0).g*0.62 + Texture2DSample(BedTex,BedTexSampler,W.yx/23.0+0.2).g*0.30 + Texture2DSample(BedTex,BedTexSampler,W/3.1).g*0.08*near + 0.04*(1.0-near);
float th = lerp(0.80,0.30,Bed.z), grass = smoothstep(th-0.018, th+0.035, g1), blade = lerp(0.5,Texture2DSample(BedTex,BedTexSampler,W/0.9).g*0.5+r2.a*0.5,near);
float3 sand = lerp(float3(0.66,0.61,0.52), float3(0.80,0.76,0.67), r1.b*0.6+0.4*r2.a); float3 weed = lerp(float3(0.030,0.045,0.018), float3(0.10,0.13,0.045), blade);
float3 col = lerp(sand, weed, grass*0.93);
// wave lens: how much the curved surface overhead gathers or spreads the sun at this spot
float2 s = W - Sun.xy/max(0.35,-Sun.z)*d*0.72; float k = 0.25*d; float h1 = 0.29, h2 = 0.10;
#define S1(o) Texture2DSampleLevel(Slope1,Slope1Sampler,(s+o)/37.0,0).xy
#define S2(o) Texture2DSampleLevel(Slope2,Slope2Sampler,(s+o)/5.3,2.0+0.35*d).xy
float2 dx = (S1(float2(h1,0))-S1(float2(-h1,0)))/(2.0*h1) + (S2(float2(h2,0))-S2(float2(-h2,0)))/(2.0*h2);
float2 dy = (S1(float2(0,h1))-S1(float2(0,-h1)))/(2.0*h1) + (S2(float2(0,h2))-S2(float2(0,-h2)))/(2.0*h2);
float J = (1.0+k*dx.x)*(1.0+k*dy.y) - k*k*dx.y*dy.x; float cau = lerp(1.0, clamp(0.25+0.70/(abs(J)+0.18), 0.40, 2.6), (1.0-smoothstep(15.0,60.0,dist))*0.85);
float3 down = exp(-float3(0.34,0.062,0.036)*d*1.15); Col = saturate(col*down*cau);
Mask = 1.0; if (Finest < 0.5) { float2 c = abs(P-Cam.zw); if (max(c.x,c.y) < Cell*31.75) Mask = 0.0; }
float2 rip = (float2(ddx(r1.b),ddy(r1.b)))*0.0; return normalize(float3(-gr - rip, 1.0));
''', ins, F3, [('Col', F3), ('Mask', F1)])
    for o, p in (('return', MP.MP_NORMAL), ('Col', MP.MP_BASE_COLOR), ('Mask', MP.MP_OPACITY_MASK)): u.log('BED %s %s' % (o, ME.connect_material_property(ps, o, p)))
    ME.connect_material_property(g.ex(u.MaterialExpressionConstant, r=.9), '', MP.MP_ROUGHNESS); ME.connect_material_property(g.ex(u.MaterialExpressionConstant, r=.1), '', MP.MP_SPECULAR); ME.recompile_material(m); EA.save_loaded_asset(m)

    m = new_mat('M_Drop'); g = G(m); m.set_editor_property('used_with_instanced_static_meshes', True)
    ME.connect_material_property(g.ex(u.MaterialExpressionConstant3Vector, constant=u.LinearColor(.80, .86, .88, 1)), '', MP.MP_BASE_COLOR); ME.connect_material_property(g.ex(u.MaterialExpressionConstant, r=.12), '', MP.MP_ROUGHNESS); ME.recompile_material(m); EA.save_loaded_asset(m)

    m = new_mat('M_Mist'); g = G(m); m.set_editor_property('used_with_instanced_static_meshes', True); m.set_editor_property('blend_mode', u.BlendMode.BLEND_TRANSLUCENT); m.set_editor_property('two_sided', True); m.set_editor_property('translucency_lighting_mode', u.TranslucencyLightingMode.TLM_VOLUMETRIC_NON_DIRECTIONAL)
    a = g.custom('''float2 d = UV*2.0-1.0; float r = saturate(1.0-dot(d,d)); float t = Texture2DSample(Pattern,PatternSampler,UV*0.24+R*7.0).r;
if (Kind > 0.5) { float th = lerp(0.30,1.0,saturate(Age)); return smoothstep(th-0.05, th+0.22, t*0.75+r*0.45)*smoothstep(0.0,0.35,r)*0.62; }
return r*r*(0.35+0.65*t)*0.10*saturate(6.0*(1.0-Age));''', dict(UV=(g.ex(u.MaterialExpressionTextureCoordinate), ''), Pattern=g.tex('Pattern'), R=(g.ex(u.MaterialExpressionPerInstanceRandom), ''), Age=(g.ex(u.MaterialExpressionPerInstanceCustomData, data_index=0), ''), Kind=(g.ex(u.MaterialExpressionPerInstanceCustomData, data_index=1), '')), F1)
    df = g.ex(u.MaterialExpressionDepthFade, fade_distance_default=35.); ME.connect_material_expressions(a, '', df, 'Opacity'); ME.connect_material_property(df, '', MP.MP_OPACITY)
    ME.connect_material_property(g.ex(u.MaterialExpressionConstant3Vector, constant=u.LinearColor(.9, .92, .93, 1)), '', MP.MP_BASE_COLOR); ME.recompile_material(m); EA.save_loaded_asset(m)

if ONLY in ('', 'level'):
    L = u.get_editor_subsystem(u.LevelEditorSubsystem); A = u.get_editor_subsystem(u.EditorActorSubsystem)
    if EA.does_asset_exist('/Game/Maps/Lake'):                          # refresh only the actors this script made; anything added by hand stays
        L.load_level('/Game/Maps/Lake')
        for a in A.get_all_level_actors():
            if a.get_actor_label() in ('Sun', 'Atmosphere', 'Sky Light', 'Clouds', 'Fog', 'Look', 'Water', 'Motorboat') or a.actor_has_tag('setup'): A.destroy_actor(a)
    else: L.new_level('/Game/Maps/Lake')
    sp = lambda c, z=0, r=u.Rotator(): A.spawn_actor_from_class(c, u.Vector(0, 0, z), r)
    s = sp(u.DirectionalLight, 500, u.Rotator(roll=0, pitch=-50, yaw=235)); s.set_actor_label('Sun'); c = s.get_component_by_class(u.DirectionalLightComponent); c.set_mobility(u.ComponentMobility.MOVABLE); c.set_editor_property('atmosphere_sun_light', True); c.set_editor_property('intensity', 10.); c.set_editor_property('light_source_angle', .55); c.set_editor_property('cast_cloud_shadows', False)
    sp(u.SkyAtmosphere).set_actor_label('Atmosphere'); k = sp(u.SkyLight, 300); k.set_actor_label('Sky Light'); c = k.get_component_by_class(u.SkyLightComponent); c.set_mobility(u.ComponentMobility.MOVABLE); c.set_editor_property('real_time_capture', True)
    k = sp(u.VolumetricCloud); k.set_actor_label('Clouds'); c = k.get_component_by_class(u.VolumetricCloudComponent)      # full quality costs over 25 ms a frame
    for a, b in dict(view_sample_count_scale=.35, reflection_view_sample_count_scale_value=.12, shadow_view_sample_count_scale=.3, shadow_reflection_view_sample_count_scale_value=.1).items(): c.set_editor_property(a, b)

    v = sp(u.PostProcessVolume); v.set_actor_label('Look'); v.set_editor_property('unbound', True); st = v.get_editor_property('settings')
    for a, b in dict(auto_exposure_bias=.1, auto_exposure_min_brightness=-2., auto_exposure_max_brightness=14., bloom_intensity=.45, motion_blur_amount=.12, vignette_intensity=.25).items(): st.set_editor_property('override_' + a, True); st.set_editor_property(a, b)
    v.set_editor_property('settings', st); sp(u.load_class(None, '/Script/FishingGame.WaterActor')).set_actor_label('Water'); sp(u.load_class(None, '/Script/FishingGame.BoatPawn'), -35).set_actor_label('Motorboat'); u.log('LEVEL saved %s' % L.save_current_level())
u.log('SETUP DONE')
