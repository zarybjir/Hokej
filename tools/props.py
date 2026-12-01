# Rolba, branka, lapačka a hokejky z Meshy (obrázek z Gemini → image-to-3D s texturou) → models/props.glb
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

# rolba: zdroj má délku podél x (sedadlo a kondicionér na −x = vzadu), šířku podél y, výšku z → 19 × 7,6 × 8 stop
load('zam', 'zam.glb', 9000, lambda c, mn, mx: (c.x * 19 / (mx.x - mn.x), (c.z - mn.z) * 8 / (mx.z - mn.z), -c.y * 7.6 / (mx.y - mn.y)))
# branka: ústí ke −y zdroje, hloubka do +y, šířka podél x, výška z → šířka 6,24 (tyče ±3), výška 4,1, hloubka 3,45 stopy
load('goal', 'goal.glb', 12000, lambda c, mn, mx: ((c.y - mn.y) * 3.45 / (mx.y - mn.y), (c.z - mn.z) * 4.1 / (mx.z - mn.z), c.x * 6.24 / (mx.x - mn.x)))
# lapačka (levá ruka v klidové póze: ruka míří do +x): kapsa ke −y zdroje → dopředu (+z), prsty (z zdroje) → +x, výška 38 cm
load('catcher', 'catch.glb', 5000, lambda c, mn, mx: ((c.z - (mn.z + mx.z) / 2) * 0.38 / (mx.z - mn.z), -(c.x - (mn.x + mx.x) / 2) * 0.38 / (mx.z - mn.z), -(c.y - (mn.y + mx.y) / 2) * 0.38 / (mx.z - mn.z)))
# hokejky: zdroj leží v rovině x–z (knoflík vlevo nahoře, čepel vpravo dole, tloušťka podél y).
# Výstup: pata čepele v počátku, násada podél +y až ke knoflíku v y = 5 stop, špička čepele směrem +z, plocha čepele kolmo na x.
# Hra násadu natáhne mezi patu a ruku (osa y), čepel zůstane ve skutečné velikosti.
def stick(name, file, tris):
    before = set(bpy.data.objects); bi = set(bpy.data.images)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, file))
    o = [x for x in bpy.data.objects if x not in before and x.type == 'MESH'][0]
    for x in [x for x in bpy.data.objects if x not in before and x is not o]: bpy.data.objects.remove(x)
    for im in set(bpy.data.images) - bi: im.name = name + '_tex'
    o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix.Identity(4); o.name = o.data.name = name
    vs = [v.co.copy() for v in o.data.vertices]; z0 = min(v.z for v in vs); zr = max(v.z for v in vs) - z0
    knob = min(vs, key=lambda v: v.x); toe = max(vs, key=lambda v: v.x)
    heel = min((v for v in vs if v.z < z0 + 0.05 * zr), key=lambda v: v.x)
    Y = (knob - heel); L = Y.length; Y.normalize(); Z = (toe - heel); Z = (Z - Y * Z.dot(Y)).normalized(); X = Y.cross(Z)
    k = 5.0 / L
    for v in o.data.vertices: d = v.co - heel; g = (d.dot(X) * k, d.dot(Y) * k, d.dot(Z) * k); v.co = Vector((g[0], -g[2], g[1]))
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1.0, tris / len(o.data.polygons)); bpy.ops.object.modifier_apply(modifier='d')
    for p in o.data.polygons: p.use_smooth = True
    for mt in o.data.materials:
        b = mt.node_tree.nodes.get('Principled BSDF')
        if b: b.inputs['Metallic'].default_value = 0.0; b.inputs['Roughness'].default_value = 0.5
    print('PROP', name, len(o.data.polygons), 'čepel', round((toe - heel).length * k, 2), 'stopy')
stick('gstick', 'gstick.glb', 2500)
stick('pstick', 'pstick.glb', 2000)
for im in bpy.data.images:
    if im.size[0] > 512: im.scale(1024, 1024) if im.name.startswith('zam') else im.scale(512, 512)
for o in bpy.data.objects: o.select_set(o.type == 'MESH')
bpy.ops.export_scene.gltf(filepath=A[0], export_format='GLB', use_selection=True, export_materials='EXPORT', export_normals=True, export_texcoords=True, export_apply=True, export_image_format='JPEG')
