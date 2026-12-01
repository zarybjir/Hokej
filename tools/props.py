# Lapačka a hokejky z Meshy (obrázek z Gemini → image-to-3D s texturou) → models/props.glb
# Použití: blender -b -P tools/props.py -- models/props.glb <složka se zdroji zam/goal/catch/gstick/pstick.glb>
# Zdroje (~4–6 MB každý) se do repa neukládají. Každý díl: síť zjednodušit, textura 512 px, souřadnice přímo pro hru
# (three.js: x, y nahoru, z): rolba ve stopách (délka podél x, vpředu +x, kondicionér vzadu), branka ve stopách
# (ústí na x = 0, hloubka do +x, tyče na z = ±3), lapačka v metrech vůči kosti ruky jako dřívější disk.
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix
A = sys.argv[sys.argv.index('--') + 1:]; SRC = A[1]
bpy.ops.wm.read_factory_settings(use_empty=True)

def load(name, file, tris, f):
    before = set(bpy.data.objects); bi = set(bpy.data.images)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, file))
    o = [x for x in bpy.data.objects if x not in before and x.type == 'MESH'][0]
    for x in [x for x in bpy.data.objects if x not in before and x is not o]: bpy.data.objects.remove(x)
    for im in set(bpy.data.images) - bi: im.name = name + '_tex'
    o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix.Identity(4); o.name = o.data.name = name
    vs = [v.co for v in o.data.vertices]; mn = Vector([min(v[i] for v in vs) for i in range(3)]); mx = Vector([max(v[i] for v in vs) for i in range(3)])
    for v in o.data.vertices: g = f(v.co, mn, mx); v.co = Vector((g[0], -g[2], g[1]))   # hra (x, y, z) → Blender (x, -z, y); export to vrátí
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1.0, tris / len(o.data.polygons)); bpy.ops.object.modifier_apply(modifier='d')
    for p in o.data.polygons: p.use_smooth = True
    for mt in o.data.materials:
        b = mt.node_tree.nodes.get('Principled BSDF')
        if b: b.inputs['Metallic'].default_value = 0.0; b.inputs['Roughness'].default_value = 0.5
    print('PROP', name, len(o.data.polygons), [round(min(v.co[i] for v in o.data.vertices), 2) for i in range(3)], [round(max(v.co[i] for v in o.data.vertices), 2) for i in range(3)])
    return o

def by_color(name, file, f, parts, keep=None):
    # textura → barevné třídy ploch (parts: [(přípona, podmínka(r, g, b), počet trojúhelníků)]); každá třída zvlášť,
    # síť se spojí ve švech a teprve pak zjednoduší → žádné roztrhané švy textury
    import numpy as np
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, file))
    o = [x for x in bpy.data.objects if x not in before and x.type == 'MESH'][0]
    for x in [x for x in bpy.data.objects if x not in before and x is not o]: bpy.data.objects.remove(x)
    o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix.Identity(4)
    im = [n.image for mt in o.data.materials for n in mt.node_tree.nodes if n.type == 'TEX_IMAGE'][0]; W, H = im.size
    px = np.empty(W * H * 4, dtype=np.float32); im.pixels.foreach_get(px); px = px.reshape(H, W, 4)
    uv = np.empty(len(o.data.loops) * 2, dtype=np.float32); o.data.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    cl = px[np.clip((uv[:, 1] * H).astype(int), 0, H - 1), np.clip((uv[:, 0] * W).astype(int), 0, W - 1), :3]
    fc = [cl[p.loop_start:p.loop_start + p.loop_total].mean(0) for p in o.data.polygons]
    kp = [keep(p.center) if keep else True for p in o.data.polygons]   # výběr ploch podle polohy ve zdroji (např. bez rukávů)
    vs = [v.co for v in o.data.vertices]; mn = Vector([min(v[i] for v in vs) for i in range(3)]); mx = Vector([max(v[i] for v in vs) for i in range(3)])
    for v in o.data.vertices: g = f(v.co, mn, mx); v.co = Vector((g[0], -g[2], g[1]))
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.materials.clear(); taken = [False] * len(fc)
    for suf, cond, tris in parts:
        want = [kp[i] and not taken[i] and cond(*fc[i]) for i in range(len(fc))]
        for i, w in enumerate(want): taken[i] = taken[i] or w
        if suf is None: continue
        c = o.copy(); c.data = o.data.copy(); c.name = c.data.name = name + suf; bpy.context.scene.collection.objects.link(c)
        bm = bmesh.new(); bm.from_mesh(c.data); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[fa for fa in bm.faces if not want[fa.index]], context='FACES')
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.003); bm.to_mesh(c.data); bm.free()
        bpy.context.view_layer.objects.active = c
        if len(c.data.polygons) > tris:
            m = c.modifiers.new('d', 'DECIMATE'); m.ratio = tris / len(c.data.polygons); bpy.ops.object.modifier_apply(modifier='d')
        for p in c.data.polygons: p.use_smooth = True
        print('PROP', c.name, len(c.data.polygons))
    bpy.data.objects.remove(o)

# rolba: zdroj má délku podél x (sedadlo a kondicionér na −x = vzadu), šířku podél y, výšku z → 19 × 7,6 × 8 stop
# rolba zůstává postavená kódem (G3.buildZamboni): vygenerovaná měla šmouhy v textuře
# branka zůstává postavená kódem (G3.buildNets): síť z modelu se zjednodušením rozpadá na střepy
# hrudní chránič brankáře (pod dresem): jen trup s rameny (rukávy by se s pažemi neohýbaly), hladký, v barvě dresu;
# zdroj: šířka podél x (rukávy |x| > 0,5), výška z, vpředu −y → hra v metrech vůči bind póze (spodek v pase 1,0 m)
kc = 0.47
by_color('chest', 'chest.glb', lambda c, mn, mx: (c.x * kc, (c.z - mn.z) * kc + 1.0, -c.y * kc + 0.02),
         [('Body', lambda r, g, b: True, 1500)], keep=lambda c: abs(c.x) < 0.5)
# chránič je pod dresem: jeden kus, panely a lemy vyhlazené (dres přes ně jen splývá)
o = bpy.data.objects['chestBody']; bpy.context.view_layer.objects.active = o
m = o.modifiers.new('s', 'SMOOTH'); m.factor = 0.9; m.iterations = 25; bpy.ops.object.modifier_apply(modifier='s')
# lapačka (levá ruka v klidové póze: ruka míří do +x): kapsa ke −y zdroje → dopředu (+z), prsty (z zdroje) → +x, výška 38 cm
load('catcher', 'catch.glb', 2000, lambda c, mn, mx: ((c.z - (mn.z + mx.z) / 2) * 0.38 / (mx.z - mn.z), -(c.x - (mn.x + mx.x) / 2) * 0.38 / (mx.z - mn.z), -(c.y - (mn.y + mx.y) / 2) * 0.38 / (mx.z - mn.z)))
# hokejky: zdroj leží v rovině x–z (knoflík vlevo nahoře, čepel vpravo dole, tloušťka podél y).
# Výstup: pata čepele v počátku, násada podél +y až ke knoflíku v y = 5 stop, špička čepele směrem +z, plocha čepele kolmo na x.
# Hra násadu natáhne mezi patu a ruku (osa y), čepel zůstane ve skutečné velikosti.
def stick(name, file, tris):
    # bez textury: barva z textury rozdělí plochy na tmavé (násada, čepel) a světlé (omotávka, knoflík);
    # pak se síť spojí ve švech a teprve potom zjednoduší → žádné díry ani chybějící kusy
    import numpy as np
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, file))
    o = [x for x in bpy.data.objects if x not in before and x.type == 'MESH'][0]
    for x in [x for x in bpy.data.objects if x not in before and x is not o]: bpy.data.objects.remove(x)
    o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix.Identity(4)
    im = [n.image for mt in o.data.materials for n in mt.node_tree.nodes if n.type == 'TEX_IMAGE'][0]; W, H = im.size
    px = np.empty(W * H * 4, dtype=np.float32); im.pixels.foreach_get(px); px = px.reshape(H, W, 4)
    uv = np.empty(len(o.data.loops) * 2, dtype=np.float32); o.data.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    lum = px[np.clip((uv[:, 1] * H).astype(int), 0, H - 1), np.clip((uv[:, 0] * W).astype(int), 0, W - 1), :3].mean(1)
    light = [lum[p.loop_start:p.loop_start + p.loop_total].mean() > 0.45 for p in o.data.polygons]
    vs = [v.co.copy() for v in o.data.vertices]; z0 = min(v.z for v in vs); zr = max(v.z for v in vs) - z0
    knob = min(vs, key=lambda v: v.x); toe = max(vs, key=lambda v: v.x)
    heel = min((v for v in vs if v.z < z0 + 0.05 * zr), key=lambda v: v.x)
    Y = (knob - heel); L = Y.length; Y.normalize(); Z = (toe - heel); Z = (Z - Y * Z.dot(Y)).normalized(); X = Y.cross(Z); k = 5.0 / L
    for v in o.data.vertices: d = v.co - heel; g = (d.dot(X) * k, d.dot(Y) * k, d.dot(Z) * k); v.co = Vector((g[0], -g[2], g[1]))
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.materials.clear()
    for part, want in (('Dark', False), ('Light', True)):
        c = o.copy(); c.data = o.data.copy(); c.name = c.data.name = name + part; col = bpy.context.scene.collection; col.objects.link(c)
        bm = bmesh.new(); bm.from_mesh(c.data); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if light[f.index] != want], context='FACES')
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005 * k)
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=12)
        bm.to_mesh(c.data); bm.free()
        bpy.context.view_layer.objects.active = c
        m = c.modifiers.new('d', 'DECIMATE'); m.ratio = min(1.0, (tris if not want else tris // 3) / max(1, len(c.data.polygons))); bpy.ops.object.modifier_apply(modifier='d')
        for p in c.data.polygons: p.use_smooth = True
        print('PROP', c.name, len(c.data.polygons))
    bpy.data.objects.remove(o)
stick('gstick', 'gstick.glb', 1500)
stick('pstick', 'pstick.glb', 1200)
for im in bpy.data.images:
    if im.size[0] > 512: im.scale(512, 512) if im.name.startswith(('zam', 'goal')) else im.scale(256, 256)
for o in bpy.data.objects: o.select_set(o.type == 'MESH')
bpy.ops.export_scene.gltf(filepath=A[0], export_format='GLB', use_selection=True, export_materials='EXPORT', export_normals=True, export_texcoords=True, export_apply=True, export_image_format='JPEG')
