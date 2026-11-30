# Brusle pro hru: bota z modelu vygenerovaného z obrázku (TRELLIS, licence MIT) + vlastní držák a ocelový nůž.
# Použití: blender -b -P tools/gear.py -- models/gear.glb [náhled] -- <bota.glb z TRELLIS>
# Bota se pod podrážkou uřízne (vygenerovaný spodek je plný klín bez nože), zúží na skutečný poměr, zmenší na 27 cm
# a zjednoduší; textura (bota, tkaničky) zůstává a zmenší se na 512 px. Souřadnice hry: x do strany, y nahoru, z dopředu, metry.
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix
A = sys.argv[sys.argv.index('--') + 1:]; SRC = A[A.index('--') + 1] if '--' in A else None; A = A[:A.index('--')] if '--' in A else A
bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
TO_BL = Matrix.Rotation(math.radians(90), 4, 'X')   # (x, y, z) hry → (x, -z, y) Blenderu

def mk(name, bm, sub=0, smooth=True, crease=None):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); col.objects.link(ob)
    if sub: m = ob.modifiers.new('s', 'SUBSURF'); m.levels = sub; m.render_levels = sub
    apply_mods(ob)
    for p in ob.data.polygons: p.use_smooth = smooth
    return ob

def apply_mods(ob):
    bpy.context.view_layer.objects.active = ob
    for m in list(ob.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)

def loft(name, rings, sub=1, cap=True):
    # rings: seznam prstenců (každý = body v pořadí kolem); spojí se do trubice a konce se zaslepí
    bm = bmesh.new(); R = [[bm.verts.new(p) for p in r] for r in rings]; n = len(rings[0])
    for a, b in zip(R, R[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    if cap:
        for r in (R[0], R[-1]):
            c = bm.verts.new(sum((v.co for v in r), Vector()) / n)
            for i in range(n): bm.faces.new((r[i], r[(i + 1) % n], c))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mk(name, bm, sub)

def section(cx, cy, z, w, h, nt=3.0, nb=6.0, k=24, lean=0.0):
    # příčný řez boty: nahoře zaoblený, dole plochá podrážka (superelipsa s jiným exponentem nahoře a dole)
    pts = []
    for i in range(k):
        t = 2 * math.pi * i / k; c, s = math.cos(t), math.sin(t); n = nt if s > 0 else nb
        x = w * math.copysign(abs(c) ** (2 / n), c); y = (h / 2) * math.copysign(abs(s) ** (2 / n), s)
        pts.append(Vector((cx + x, cy + h / 2 + y, z + lean * (y + h / 2))))
    return pts

def interp(tab, z):
    for (z0, v0), (z1, v1) in zip(tab, tab[1:]):
        if z0 <= z <= z1: u = (z - z0) / (z1 - z0); u = u * u * (3 - 2 * u); return v0 + (v1 - v0) * u
    return tab[0][1] if z < tab[0][0] else tab[-1][1]

def rbox(name, c, size, sub=2, bev=0.0):
    # polštářek: kvádr zaoblený dělením (vypadá jako prošitý polstr)
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])) + Vector(c)
    return mk(name, bm, sub)

def bake(o):
    o.data.transform(o.matrix_world); o.matrix_world = Matrix.Identity(4)

def join(name, obs):
    for o in obs: bake(o)
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.join(); o = bpy.context.object; o.name = name; o.data.name = name; o.select_set(False); return o

def tube(name, pts, r, k=6):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = max(1, k // 4); cu.use_fill_caps = True
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts): sp.points[i].co = (p[0], p[1], p[2], 1)
    ob = bpy.data.objects.new(name, cu); col.objects.link(ob)
    for o in bpy.context.selected_objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob; bpy.ops.object.convert(target='MESH'); ob.select_set(False); return ob

SOLE = -0.012
# ======================= BOTA (vygenerovaná) =======================
bpy.ops.import_scene.gltf(filepath=SRC)
boot = [o for o in bpy.context.scene.objects if o.type == 'MESH'][0]; boot.name = 'skBoot'; boot.data.name = 'skBoot'
for o in list(bpy.context.scene.objects):
    if o.type != 'MESH': bpy.data.objects.remove(o)
boot.data.transform(boot.matrix_world); boot.matrix_world = Matrix.Identity(4); boot.parent = None
bm = bmesh.new(); bm.from_mesh(boot.data)
cut = -0.25   # tady končí bota a začíná vygenerovaný klín držáku (zjištěno z šířky řezů)
r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, cut), plane_no=(0, 0, 1), clear_inner=True)
edges = [e for e in r['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
bmesh.ops.holes_fill(bm, edges=edges)
bm.to_mesh(boot.data); bm.free()
vs = boot.data.vertices; ymin, ymax = min(v.co.y for v in vs), max(v.co.y for v in vs); L = ymax - ymin; yc = (ymin + ymax) / 2
k = 0.27 / L
for v in vs: v.co = Vector(((v.co.x) * k * 0.8, (v.co.y - yc) * k, (v.co.z - cut) * k + SOLE))   # Blender: -y je dopředu (špička), z nahoru
m = boot.modifiers.new('d', 'DECIMATE'); m.ratio = 2000 / max(1, len(boot.data.polygons)); apply_mods(boot)
for p in boot.data.polygons: p.use_smooth = True
import numpy as np
for im in bpy.data.images:
    if im.size[0] > 512: im.scale(512, 512)
    px = np.empty(im.size[0] * im.size[1] * im.channels, dtype=np.float32); im.pixels.foreach_get(px); px = px.reshape(-1, im.channels)
    lum = px[:, :3].mean(1, keepdims=True); k = np.where(lum > 0.75, 1.0, 1.7)   # zapečené odlesky ztmavit, tkaničky (světlé) nechat
    px[:, :3] = np.clip(px[:, :3], 0, 1) ** k; im.pixels.foreach_set(px.ravel()); im.update()
boot.data.transform(TO_BL.inverted())   # do souřadnic hry jako ostatní díly (na konci se všechno otočí zpět)
# držák nože: dvě věže (pata, špička), mezi nimi oblouk; nahoře široký, dole úzký
def holder_ring(z, ytop, ybot, wt, wb):
    return [Vector(p) for p in [(-wt, ytop, z), (wt, ytop, z), (wb, ybot, z), (-wb, ybot, z)]]
HZ = [-0.135, -0.13, -0.11, -0.085, -0.06, -0.03, 0.0, 0.03, 0.06, 0.085, 0.11, 0.135, 0.145]
HB = {-0.135: -0.034, -0.13: -0.054, -0.11: -0.056, -0.085: -0.056, -0.06: -0.05, -0.03: -0.048, 0.0: -0.048, 0.03: -0.048, 0.06: -0.05, 0.085: -0.056, 0.11: -0.056, 0.135: -0.05, 0.145: -0.03}
holder = loft('skHolder', [holder_ring(z, SOLE + 0.006, HB[z], 0.02 if abs(z) < 0.12 else 0.015, 0.007) for z in HZ], sub=1)
for zc in (-0.036, 0.036):   # dvě okna mezi věžemi (protáhlý ovál napříč celým držákem)
    bm = bmesh.new(); prof = []
    for i in range(20):
        t = 2 * math.pi * i / 20; prof.append((zc + 0.02 * math.copysign(abs(math.cos(t)) ** 0.6, math.cos(t)), -0.034 + 0.008 * math.sin(t)))
    f = bm.faces.new([bm.verts.new((-0.05, y, z)) for z, y in prof]); ex = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, verts=[e for e in ex['geom'] if isinstance(e, bmesh.types.BMVert)], vec=(0.1, 0, 0)); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    cut = mk('cut', bm)
    m = holder.modifiers.new('w', 'BOOLEAN'); m.object = cut; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'; apply_mods(holder); bpy.data.objects.remove(cut)
# nůž: tenká ocel, spodní hrana s výbrusem (rocker), přední konec zvednutý
run = []
for i in range(31):
    z = -0.15 + 0.305 * i / 30; y = -0.074 + 0.9 * max(0, abs(z - 0.005) - 0.085) ** 2 / 0.06; run.append((z, min(y, -0.05)))
rr = []
for z, yb in run: rr.append([Vector((-0.0022, -0.051, z)), Vector((0.0022, -0.051, z)), Vector((0.0022, yb + 0.003, z)), Vector((0, yb, z)), Vector((-0.0022, yb + 0.003, z))])
runner = loft('skRunner', rr, sub=0)
for p in runner.data.polygons: p.use_smooth = False


holder.data.materials.clear(); runner.data.materials.clear()   # po vyříznutí oken: jeden kus, jeden materiál (jinak se při exportu rozpadne)
NAMES = ['skBoot', 'skHolder', 'skRunner']
for o in list(col.objects):
    if o.type == 'MESH' and o.name in NAMES: bake(o); o.data.transform(TO_BL)
    elif o.type in ('MESH', 'CURVE'): bpy.data.objects.remove(o)
tri = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in col.objects if o.type == 'MESH'}
print('GEAR', tri, sum(tri.values()))
for o in col.objects:
    if o.type == 'MESH': o.data.validate()
for o in col.objects: o.select_set(o.type == 'MESH')
bpy.ops.export_scene.gltf(filepath=A[0], export_format='GLB', use_selection=True, export_materials='EXPORT', export_normals=True, export_texcoords=True, export_apply=True, export_image_format='JPEG')
if len(A) > 1:   # náhled ze šesti stran (Workbench, textura bez světel scény)
    pre = A[1]; sc = bpy.context.scene; sc.render.engine = 'BLENDER_WORKBENCH'; sc.render.resolution_x = sc.render.resolution_y = 420
    sh = sc.display.shading; sh.light = 'STUDIO'; sh.show_cavity = True; sh.color_type = 'TEXTURE'
    for o in col.objects:
        if o.name == 'skHolder': o.data.materials.append(bpy.data.materials.new('w')); o.data.materials[0].diffuse_color = (0.92, 0.92, 0.9, 1)
        if o.name == 'skRunner': o.data.materials.append(bpy.data.materials.new('s')); o.data.materials[0].diffuse_color = (0.7, 0.72, 0.76, 1)
    sh.color_type = 'TEXTURE'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); col.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'
    pts = [o.matrix_world @ Vector(c) for o in col.objects if o.type == 'MESH' for c in o.bound_box]; c = sum(pts, Vector()) / len(pts)
    cam.data.ortho_scale = max((max(p[i] for p in pts) - min(p[i] for p in pts)) for i in range(3)) * 1.2
    for k, d in enumerate([Vector((1, 0, 0)), Vector((0.8, -0.9, 0.5)), Vector((-0.8, 0.9, 0.4)), Vector((0, -1, 0.15))]):
        d.normalize(); cam.location = c + d * 2; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = '%s_%d.png' % (pre, k); bpy.ops.render.render(write_still=True)
    for o in col.objects:
        if o.name in ('skHolder', 'skRunner'): o.data.materials.clear()
