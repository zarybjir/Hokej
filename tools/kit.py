# Výstroj z Meshy (text → 3D, textura): helma s mřížkou, rukavice, brankářská maska → models/kit.glb
# Použití: blender -b -P tools/kit.py -- models/kit.glb <složka se zdroji> [náhled]
# Zdroje (helmet/glove/mask-meshy.glb) se do repa neukládají (7 MB každý): Meshy text-to-3D → textura → remesh (helma i maska 5000, rukavice 3500 trojúhelníků); mřížku helmy staví skript z tyčí.
# Každý díl: odstranit odpadlé kousky, natočit a zmenšit na místo dřívějšího tvaru ve hře (souřadnice hry vůči bodu
# připojení na kost, metry), zjednodušit síť, texturu zmenšit na 512 px. Bílé plochy textury hra přebarví na barvu týmu.
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix
A = sys.argv[sys.argv.index('--') + 1:]
SRC = A[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
TO_BL = Matrix.Rotation(math.radians(90), 4, 'X')   # hra (x, y, z) → Blender (x, -z, y)

def load(name, file):
    before = set(bpy.data.objects); bi, bm_ = set(bpy.data.images), set(bpy.data.materials)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, file))
    for im in set(bpy.data.images) - bi: im.name = name + '_' + im.name   # stejně pojmenované textury z různých souborů by se jinak sdílely
    for mt in set(bpy.data.materials) - bm_: mt.name = name + '_' + mt.name
    o = [x for x in bpy.data.objects if x not in before and x.type == 'MESH'][0]
    for x in [x for x in bpy.data.objects if x not in before and x is not o]: bpy.data.objects.remove(x)
    o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix.Identity(4); o.name = name; o.data.name = name
    return o

def keep_largest(o):
    # odpadlé kousky (např. bradový chránič vedle helmy): ponechat jen největší souvislý díl
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
    bm.verts.ensure_lookup_table(); seen = {}; best = None
    for v in bm.verts:
        if v.index in seen: continue
        st, c = [v], []; seen[v.index] = 1
        while st:
            x = st.pop(); c.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y.index not in seen: seen[y.index] = 1; st.append(y)
        if best is None or len(c) > len(best): best = c
    keep = set(v.index for v in best)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in keep], context='VERTS'); bm.to_mesh(o.data); bm.free()

def fit(o, f):   # f: Blender souřadnice zdroje → souřadnice hry vůči bodu připojení
    for v in o.data.vertices: v.co = f(v.co)
    o.data.transform(TO_BL); o.data.update()

def slim(o, tris=None):
    # síť už zjednodušil Meshy (remesh s přepočítanou texturou); tady jen barevná textura 512 px, bez normálové a kovové mapy
    for mt in o.data.materials:
        nt = mt.node_tree; bsdf = nt.nodes.get('Principled BSDF')
        for n in list(nt.nodes):
            if n.type == 'TEX_IMAGE' and not any(l.to_socket.name == 'Base Color' for l in n.outputs['Color'].links): nt.nodes.remove(n)
            elif n.type in ('NORMAL_MAP', 'SEPARATE_COLOR', 'SEPARATE_RGB'): nt.nodes.remove(n)
        if bsdf: bsdf.inputs['Roughness'].default_value = 0.45; bsdf.inputs['Metallic'].default_value = 0.0
    for p in o.data.polygons: p.use_smooth = True
    return o

# helma: šířka skořepiny jako dřív (0,28 m), vršek a záda na stejném místě; mřížka vpředu dolů k bradě
h = load('helmet', 'helmet-meshy.glb'); keep_largest(h); k = 0.28 / 1.476 * 1.1   # o 10 % větší než dřívější tvar: uvnitř je skořepina užší a hlava by prolézala
fit(h, lambda c: Vector((c.x * k, (c.z - 0.951) * k + 0.128, -c.y * k + (0.926 * k - 0.16))))
h = slim(h)
# díry ve skořepině (větrací otvory, švy): zalepit okraje do obvodu ~8 cm; velké otvory (obličej, spodek) zůstanou
bm = bmesh.new(); bm.from_mesh(h.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=40)
bm.to_mesh(h.data); bm.free()
# vnitřní vložka: tmavá skořepina těsně pod helmou, aby zbylými otvory neprosvítala kůže hlavy
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1.0)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.25], context='VERTS')   # jen horní část (kalota)
for v in bm.verts: v.co = Vector((v.co.x * 0.122, -(v.co.y * 0.142 + 0.006), v.co.z * 0.118 - 0.012))   # Blender souřadnice: x, -z hry, y hry
liner = bpy.data.meshes.new('helmetLiner'); bm.to_mesh(liner); bm.free(); lo = bpy.data.objects.new('helmetLiner', liner); bpy.context.scene.collection.objects.link(lo)
for p in liner.polygons: p.use_smooth = True
# mřížka helmy: zjednodušená síť tenké tyče slévá, proto se tmavé plochy vpředu pod kšiltem odeberou a mřížka se postaví z tyčí
import numpy as np
im = [n.image for mt in h.data.materials for n in mt.node_tree.nodes if n.type == 'TEX_IMAGE'][0]; W, H = im.size
px = np.empty(W * H * 4, dtype=np.float32); im.pixels.foreach_get(px); px = px.reshape(H, W, 4)
uv = h.data.uv_layers.active.data; bm = bmesh.new(); bm.from_mesh(h.data); ul = bm.loops.layers.uv.active; kill = []
for f in bm.faces:
    u = sum((l[ul].uv for l in f.loops), Vector((0, 0))) / len(f.loops); c = f.calc_center_median()   # c: Blender souřadnice (x, -z hry, y hry)
    col = px[min(H - 1, int(u.y * H)) % H, min(W - 1, int(u.x * W)) % W, :3]
    if col.mean() < 0.25 and c.z < -0.005 and -c.y > 0.035 and abs(c.x) < 0.15: kill.append(f)   # tmavé (mřížka, řemínek) pod kšiltem v přední části; chrániče uší jsou světlé a zůstanou
bmesh.ops.delete(bm, geom=kill, context='FACES'); bm.to_mesh(h.data); bm.free(); print('KIT mřížka pryč', len(kill), 'ploch')
keep_largest(h)   # volné střípky po mřížce pryč
def tube(pts, r=0.0028, k=6):
    cu = bpy.data.curves.new('t', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 1; cu.use_fill_caps = True
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts): sp.points[i].co = (p[0], -p[2], p[1], 1)   # hra → Blender
    ob = bpy.data.objects.new('t', cu); bpy.context.scene.collection.objects.link(ob); return ob
# oblouk před obličejem (souřadnice hry vůči bodu připojení): od kšiltu (y -0.02) k bradě (y -0.235), šířka ±0.125
def pt(a, y): R = 0.158 - 0.022 * max(0, (-0.02 - y) / 0.2); return (R * 0.88 * math.sin(a), y, 0.035 + R * math.cos(a))
bars = [tube([pt(-0.95 + 1.9 * i / 16, y) for i in range(17)]) for y in (-0.03, -0.075, -0.12, -0.165, -0.21)]
bars += [tube([pt(a, -0.03 - 0.2 * j / 8) for j in range(9)]) for a in (-0.78, -0.5, -0.25, 0.0, 0.25, 0.5, 0.78)]
bars += [tube([pt(-0.95 + 1.9 * i / 16, -0.235) for i in range(17)], 0.0045), tube([pt(-0.95, -0.03 - 0.2 * j / 8) for j in range(9)], 0.0045), tube([pt(0.95, -0.03 - 0.2 * j / 8) for j in range(9)], 0.0045)]
for x in bpy.context.selected_objects: x.select_set(False)
for o in bars: o.select_set(True)
bpy.context.view_layer.objects.active = bars[0]; bpy.ops.object.convert(target='MESH'); bpy.ops.object.join(); cg = bpy.context.object; cg.name = cg.data.name = 'helmetCage'
for p in cg.data.polygons: p.use_smooth = True
# maska brankáře: šířka 0,28 m, vršek a týl jako dřívější maska
m = load('mask', 'mask-meshy.glb'); keep_largest(m); k = 0.28 / 1.487
fit(m, lambda c: Vector((c.x * k, (c.z - 0.951) * k + 0.154, -c.y * k + (0.919 * k - 0.157))))
m = slim(m)
# rukavice (levá): ve zdroji manžeta nahoru (+z), prsty dolů, hřbet k -y → ve hře prsty k +x, hřbet nahoru, délka 0,26 m
g = load('gloveL', 'glove-meshy.glb'); keep_largest(g); k = 0.26 / 1.9
TH = -1   # strana palce (zrcadlení zdroje); ověřeno na náhledu: palec míří dopředu
fit(g, lambda c: Vector((c.z * k + 0.018, -c.y * k, -TH * c.x * k)))   # otočeno o 180° kolem svislé osy: prsty k +x, manžeta k zápěstí
if TH > 0: g.data.flip_normals()
g = slim(g)
gr = g.copy(); gr.data = g.data.copy(); gr.name = 'gloveR'; gr.data.name = 'gloveR'; bpy.context.scene.collection.objects.link(gr)
gr.data.transform(Matrix.Scale(-1, 4, Vector((1, 0, 0)))); gr.data.flip_normals()   # pravá = zrcadlo levé
for o in bpy.data.objects:
    if o.type == 'MESH': print('KIT', o.name, len(o.data.polygons), [round(min(v.co[i] for v in o.data.vertices), 3) for i in range(3)], [round(max(v.co[i] for v in o.data.vertices), 3) for i in range(3)])
for o in bpy.data.objects: o.select_set(o.type == 'MESH')
for im in list(bpy.data.images):
    if im.users == 0: bpy.data.images.remove(im)
    elif im.size[0] > 512: im.scale(512, 512)
bpy.ops.export_scene.gltf(filepath=A[0], export_format='GLB', use_selection=True, export_materials='EXPORT', export_normals=True, export_texcoords=True, export_apply=True, export_image_format='JPEG')
if len(A) > 2:   # náhled: helma, maska, rukavice zepředu-shora (souřadnice hry: +z dopředu)
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_WORKBENCH'; sc.render.resolution_x = sc.render.resolution_y = 360
    sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'
    for name in ('helmet', 'mask', 'gloveL'):
        bpy.data.objects['helmetCage'].hide_render = name != 'helmet'
        for o in bpy.data.objects:
            if o.type == 'MESH' and o.name != 'helmetCage': o.hide_render = o.name != name
        o = bpy.data.objects[name]; pts = [Vector(v.co) for v in o.data.vertices]; c = sum(pts, Vector()) / len(pts)
        cam.data.ortho_scale = 0.45
        for i, d in enumerate([Vector((0.6, -1, 0.4)), Vector((0, 0, 1)), Vector((0, -1, 0.05))]):   # šikmo zepředu (Blender -y = dopředu), shora
            d.normalize(); cam.location = c + d; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
            sc.render.filepath = '%s_%s_%d.png' % (A[2], name, i); bpy.ops.render.render(write_still=True)
