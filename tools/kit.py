# Výstroj z Meshy (text → 3D s texturou): helma s mřížkou, rukavice, brankářská maska → models/kit.glb
# Použití: blender -b -P tools/kit.py -- models/kit.glb <složka se zdroji> [náhled]
# Zdroje helmet/mask-meshy.glb (detailní, ~30k trojúhelníků, s texturou) a glove-meshy-low.glb (remesh 3500) se do repa neukládají.
# Postup: barva z textury → barvy vrcholů (bez textury nejsou skvrny ani švy), u helmy pryč tmavá mřížka (postaví se z tyčí),
# zalepit malé díry, zjednodušit síť až nakonec, natočit a zmenšit na místo dřívějšího tvaru ve hře (vůči bodu připojení, metry).
# Hra pak světlé barvy vrcholů přebarví na barvu týmu (G3.kitMat).
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector, Matrix
A = sys.argv[sys.argv.index('--') + 1:]; SRC = A[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
TO_BL = Matrix.Rotation(math.radians(90), 4, 'X')   # hra (x, y, z) → Blender (x, -z, y)
col = bpy.context.scene.collection

def load(name, file):
    before = set(bpy.data.objects); bi = set(bpy.data.images)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, file))
    o = [x for x in bpy.data.objects if x not in before and x.type == 'MESH'][0]
    for x in [x for x in bpy.data.objects if x not in before and x is not o]: bpy.data.objects.remove(x)
    o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix.Identity(4); o.name = o.data.name = name
    im = [n.image for mt in o.data.materials for n in mt.node_tree.nodes if n.type == 'TEX_IMAGE' and any(l.to_socket.name == 'Base Color' for l in n.outputs['Color'].links)][0]
    W, H = im.size; px = np.empty(W * H * 4, dtype=np.float32); im.pixels.foreach_get(px); px = px.reshape(H, W, 4)
    # barva textury do rohů ploch (každý roh má svou barvu z textury)
    uv = np.empty(len(o.data.loops) * 2, dtype=np.float32); o.data.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    c = px[np.clip((uv[:, 1] * H).astype(int), 0, H - 1), np.clip((uv[:, 0] * W).astype(int), 0, W - 1)]; c[:, 3] = 1
    ca = o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); ca.data.foreach_set('color', c.ravel())
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.materials.clear(); mt = bpy.data.materials.new(name); o.data.materials.append(mt)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0015); bm.to_mesh(o.data); bm.free()   # švy textury spojit
    return o

def comps(bm):
    bm.verts.ensure_lookup_table(); seen = set(); out = []
    for v in bm.verts:
        if v.index in seen: continue
        st, c = [v], []; seen.add(v.index)
        while st:
            x = st.pop(); c.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y.index not in seen: seen.add(y.index); st.append(y)
        out.append(c)
    return out

def keep_largest(o):   # odpadlé kousky pryč
    bm = bmesh.new(); bm.from_mesh(o.data); cs = comps(bm); big = max(cs, key=len); keep = set(v.index for v in big)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in keep], context='VERTS'); bm.to_mesh(o.data); bm.free()

def vcol(o):   # barva vrcholu = průměr jeho rohů
    c = np.empty(len(o.data.loops) * 4, dtype=np.float32); o.data.color_attributes['Col'].data.foreach_get('color', c); c = c.reshape(-1, 4)[:, :3]
    vi = np.empty(len(o.data.loops), dtype=np.int32); o.data.loops.foreach_get('vertex_index', vi)
    acc = np.zeros((len(o.data.vertices), 3)); np.add.at(acc, vi, c); n = np.bincount(vi, minlength=len(o.data.vertices))
    return acc / np.maximum(n, 1)[:, None]

def split(o, thr=0.3):
    # rozdělit podle barvy na detailní síti: světlé plochy (barva týmu) a tmavé (mřížka, dlaň) → dva objekty bez barev
    c = np.empty(len(o.data.loops) * 4, dtype=np.float32); o.data.color_attributes['Col'].data.foreach_get('color', c); c = c.reshape(-1, 4)[:, :3].mean(1)
    dark_face = np.array([c[p.loop_start:p.loop_start + p.loop_total].mean() < thr for p in o.data.polygons])
    d = o.copy(); d.data = o.data.copy(); d.name = d.data.name = o.name + 'Dark'; col.objects.link(d)
    for ob, kill in ((o, dark_face), (d, ~dark_face)):
        bm = bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(kill)[0]], context='FACES'); bm.to_mesh(ob.data); bm.free()
        ob.data.color_attributes.remove(ob.data.color_attributes['Col'])
    return o, d

def drop_small(o, n=40):   # drobné odpadlé kousky (méně než n vrcholů) pryč
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[v for c in comps(bm) if len(c) < n for v in c], context='VERTS'); bm.to_mesh(o.data); bm.free()

def outer_only(o):
    # skořepina má vnější a těsně pod ním vnitřní povrch; zjednodušení by je propletlo (tmavé fleky) → vnitřní pryč
    vs = [v.co for v in o.data.vertices]; center = Vector([(min(v[i] for v in vs) + max(v[i] for v in vs)) / 2 for i in range(3)])   # střed obalového kvádru
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.dot(f.calc_center_median() - center) < -0.15 * (f.calc_center_median() - center).length], context='FACES')
    bm.to_mesh(o.data); bm.free()

def finish(o, tris, smooth=0.0, fill=True, renorm=True):
    # malé díry zalepit, síť zjednodušit, případně jemně vyhladit (bez změny objemu), stínování hladké
    if fill:
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=24); bm.to_mesh(o.data); bm.free()
    bpy.context.view_layer.objects.active = o
    if tris < len(o.data.polygons):
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / len(o.data.polygons); m.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier='d')
    if renorm: bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()   # plochy jednotně ven (jen u uzavřených skořepin)
    if smooth:
        m = o.modifiers.new('s', 'CORRECTIVE_SMOOTH'); m.factor = smooth; m.iterations = 4; m.smooth_type = 'LENGTH_WEIGHTED'
        bpy.ops.object.modifier_apply(modifier='s')
    for p in o.data.polygons: p.use_smooth = True

def fit(o, f):   # f: Blender souřadnice zdroje → souřadnice hry vůči bodu připojení
    for v in o.data.vertices: v.co = f(v.co)
    o.data.transform(TO_BL); o.data.update()

def tube(pts, r=0.0028):
    cu = bpy.data.curves.new('t', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 1; cu.use_fill_caps = True
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts): sp.points[i].co = (p[0], -p[2], p[1], 1)   # hra → Blender
    ob = bpy.data.objects.new('t', cu); col.objects.link(ob); return ob

# ======================= helma =======================
h = load('helmet', 'helmet-meshy.glb'); keep_largest(h)
h, hd = split(h); bpy.data.objects.remove(hd)   # tmavé části helmy (mřížka, polstrování, řemínek) nahradí vlastní mřížka a vložka
keep_largest(h); k = 0.28 / 1.476 * 1.1   # o 10 % větší než dřívější tvar, ať hlava nikde neprolézá
WX = 0.78   # užší do stran: skutečná helma je jen o málo širší než obličej
fit(h, lambda c: Vector((c.x * k * WX, (c.z - 0.951) * k + 0.128, -c.y * k + (0.926 * k - 0.16))))
# obličej volný jako u skutečné helmy: vpředu skořepina končí nad obočím (po fit: Blender x, -z hry, y hry)
bm = bmesh.new(); bm.from_mesh(h.data)
for co, no in (((0, 0, 0.03), (0, 0, 1)), ((0, -0.035, 0), (0, 1, 0))):   # nejdřív síť rozříznout rovinami, pak vyjmout výřez → rovné okraje
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < 0.03 and -f.calc_center_median().y > 0.035], context='FACES'); bm.to_mesh(h.data); bm.free()
outer_only(h); drop_small(h, 150); finish(h, 3000, 0.25, True)   # malé otvory zalepit (výřez obličeje je velký, zůstane)
# vnitřní tmavá vložka pod skořepinou (zbylé otvory v helmě nemají ukazovat kůži hlavy)
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1.0)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < (-0.1 if v.co.y < -0.25 else -0.8)], context='VERTS')   # vpředu jen nad čelem, po stranách a vzadu až pod uši
for v in bm.verts: v.co = Vector((v.co.x * 0.136 * WX, -(v.co.y * 0.15 + 0.012), v.co.z * 0.125 - 0.012))
me = bpy.data.meshes.new('helmetLiner'); bm.to_mesh(me); bm.free(); lo = bpy.data.objects.new('helmetLiner', me); col.objects.link(lo)
for p in me.polygons: p.use_smooth = True
# plexi (štít) přes oči: zahnutý pás od kšiltu dolů k nosu, ve hře průhledný
def pt(a, y): R = 0.158 - 0.01 * max(0, (-0.02 - y) / 0.1); return Vector((R * 0.9 * WX * math.sin(a), y, 0.03 + R * math.cos(a)))
bm = bmesh.new(); NA, NY = 18, 4; grid = [[bm.verts.new(pt(-1.0 + 2.0 * i / NA, 0.03 - 0.095 * j / NY)) for i in range(NA + 1)] for j in range(NY + 1)]   # od kšiltu nad obočím k nosu
for j in range(NY):
    for i in range(NA): bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
for v in bm.verts: v.co = Vector((v.co.x, -v.co.z, v.co.y))   # hra → Blender
me = bpy.data.meshes.new('helmetVisor'); bm.to_mesh(me); bm.free(); vo = bpy.data.objects.new('helmetVisor', me); col.objects.link(vo)
for p in me.polygons: p.use_smooth = True
# ======================= maska brankáře =======================
m = load('mask', 'mask-meshy.glb'); keep_largest(m); k = 0.28 / 1.487
fit(m, lambda c: Vector((c.x * k, (c.z - 0.951) * k + 0.154, -c.y * k + (0.919 * k - 0.157))))
m, md = split(m); md.name = md.data.name = 'maskCage'
outer_only(m); drop_small(m); finish(m, 3000, 0.3); drop_small(md, 20); finish(md, 2500, 0, False)
# ======================= rukavice (levá: prsty k +x, hřbet nahoru; pravá = zrcadlo) =======================
g = load('gloveL', 'glove-meshy-low.glb')   # rukavice z remeshe Meshy (3500): zjednodušení detailní sítě by na prstech dělalo fleky; keep_largest(g); k = 0.26 / 1.9
fit(g, lambda c: Vector((c.z * k + 0.018, -c.y * k, c.x * k)))
g, gd = split(g); gd.name = gd.data.name = 'gloveLPalm'
drop_small(g); finish(g, 1800, 0, False, False); drop_small(gd, 20); finish(gd, 500, 0, False, False)
for a, b in ((g, 'gloveR'), (gd, 'gloveRPalm')):   # pravá = zrcadlo
    r = a.copy(); r.data = a.data.copy(); r.name = r.data.name = b; col.objects.link(r)
    r.data.transform(Matrix.Scale(-1, 4, Vector((1, 0, 0)))); r.data.flip_normals()

# ======================= beton a vyrážečka brankáře (náhledy bez textury, jednobarevné díly) =======================
# UV = pohled zepředu, aby seděly týmové pruhy z textury betonů
def plain(name, file, tris, f, uvf):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, file))
    o = [x for x in bpy.data.objects if x not in before and x.type == 'MESH'][0]
    for x in [x for x in bpy.data.objects if x not in before and x is not o]: bpy.data.objects.remove(x)
    o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix.Identity(4); o.name = o.data.name = name; o.data.materials.clear()
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0015); bm.to_mesh(o.data); bm.free()
    keep_largest(o); fit(o, f); finish(o, tris, 0.2)
    uvl = o.data.uv_layers.new(name='UV')
    for lp in o.data.loops: uvl.data[lp.index].uv = uvf(o.data.vertices[lp.vertex_index].co)
k = 0.74 / 1.9   # beton: výška 74 cm, od brusle nad koleno (nahrazuje i dřívější stehenní díl)
plain('gpad', 'gpad-meshy.glb', 2500, lambda c: Vector((c.x * k, c.z * k + 0.04, -c.y * k - 0.05)), lambda co: (co.x / 0.29 + 0.5, (co.z + 0.33) / 0.74))
kb = 0.36 / 1.9   # vyrážečka: deska 36 cm na hřbetu pravé ruky (v klidové póze ruka míří do −x, deska je za rukou v −z)
plain('gblocker', 'gblocker-meshy.glb', 1500, lambda c: Vector((c.x * kb, c.z * kb, c.y * kb - 0.02)), lambda co: (co.x / 0.24 + 0.5, co.z / 0.36 + 0.5))

for o in bpy.data.objects:
    if o.type == 'MESH': print('KIT', o.name, len(o.data.polygons))
for o in bpy.data.objects: o.select_set(o.type == 'MESH')
bpy.ops.export_scene.gltf(filepath=A[0], export_format='GLB', use_selection=True, export_materials='EXPORT', export_normals=True, export_texcoords=True, export_colors=False, export_apply=True)
if len(A) > 2:   # náhled v barvách vrcholů
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_WORKBENCH'; sc.render.resolution_x = sc.render.resolution_y = 360
    sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'OBJECT'
    for o in bpy.data.objects:
        if o.type == 'MESH': o.color = (0.1, 0.1, 0.11, 1) if ('Dark' in o.name or 'Cage' in o.name or 'Palm' in o.name or 'Liner' in o.name) else (0.85, 0.2, 0.2, 1); sc.display.shading.show_cavity = True
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); col.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = 0.45
    for name in ('helmet', 'mask', 'gloveL'):
        for o in bpy.data.objects:
            if o.type == 'MESH': o.hide_render = not o.name.startswith(name)
        o = bpy.data.objects[name]; c = sum((Vector(v.co) for v in o.data.vertices), Vector()) / len(o.data.vertices)
        for i, d in enumerate([Vector((0.6, -1, 0.4)), Vector((0, 0, 1)), Vector((-0.9, 0.5, 0.3))]):
            d.normalize(); cam.location = c + d; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
            sc.render.filepath = '%s_%s_%d.png' % (A[2], name, i); bpy.ops.render.render(write_still=True)
