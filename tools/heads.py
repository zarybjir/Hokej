# Hlavy hráčů z Meshy (image-to-3D z portrétů z Gemini) → models/heads.glb
# Použití: blender -b -P tools/heads.py -- models/heads.glb <složka se zdroji head0.glb, head1.glb…> [náhled.png]
# Zdroje (busty s texturou, ~3 MB) se do repa neukládají.
# Postup: bustu uříznout pod krkem (kde se začínají rozšiřovat ramena) (síť se dál nezjednodušuje – rozbilo by to mapování textury; počet trojúhelníků se zadává už v Meshy),
# zmenšit texturu a posadit na místo hlavy základní postavy
# (souřadnice postavy v metrech: y nahoru, z dopředu; temeno 1,83, šířka hlavy 0,204 – užší než helma, jinak brada zapadne do límce). Ve hře G3.loadBase → G3.pheads, HModel ji připne ke kosti hlavy.
import bpy, bmesh, sys, os, math, glob
import numpy as np
from mathutils import Vector, Matrix
A = sys.argv[sys.argv.index('--') + 1:]; OUT, SRC = A[0], A[1]
TOP, WID, DEP, TEX = 1.826, 0.204, 0.25, 768
bpy.ops.wm.read_factory_settings(use_empty=True)
heads = []
for i, f in enumerate(sorted(glob.glob(os.path.join(SRC, 'head*.glb')))):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f)
    o = [x for x in bpy.data.objects if x not in before and x.type == 'MESH'][0]
    for x in [x for x in bpy.data.objects if x not in before and x is not o]: bpy.data.objects.remove(x)
    o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix.Identity(4); o.name = o.data.name = 'head%d' % i
    me = o.data; co = np.array([v.co[:] for v in me.vertices])   # Blender: x do strany, z nahoru, obličej k −y
    zmin, zmax = co[:, 2].min(), co[:, 2].max(); H = zmax - zmin
    # profil šířky po výšce: hlava = nejširší místo v horní polovině, krk = nejužší místo pod ní
    me.calc_loop_triangles(); tri = np.array([t.vertices[:] for t in me.loop_triangles]); rs = np.random.RandomState(1)   # síť je řídká: šířku měřit z bodů rozsetých po ploškách
    w3 = rs.dirichlet((1, 1, 1), (len(tri), 12)); co = np.einsum('tsk,tkc->tsc', w3, co[tri]).reshape(-1, 3)
    zs = np.linspace(zmin, zmax, 81); wd = np.array([np.ptp(co[(co[:, 2] >= a) & (co[:, 2] < b), 0]) if ((co[:, 2] >= a) & (co[:, 2] < b)).sum() > 3 else 0 for a, b in zip(zs[:-1], zs[1:])])
    ih = 40 + int(np.argmax(wd[40:])); hw = wd[ih]
    lo = max(0, int(ih - 2.2 * hw / H * 80)); ineck = lo + int(np.argmin(wd[lo:ih - 6]))
    il = ineck
    while il > 0 and wd[il - 1] <= wd[ineck] * 1.3: il -= 1   # krk nechat celý: řez až tam, kde se začínají rozšiřovat ramena
    zcut = max(zs[il], zmax - (TOP - 1.5) * hw / WID)   # ne hlouběji než do límce dresu
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, zcut), plane_no=(0, 0, 1), clear_inner=True)
    bm.to_mesh(me); bm.free()
    co = np.array([v.co[:] for v in me.vertices]); up = co[co[:, 2] > zs[ih] - 0.15 * hw]
    cx = (up[:, 0].min() + up[:, 0].max()) / 2; k = WID / hw; dep = np.ptp(up[:, 1]); kz = min(k, DEP / dep); cy = (up[:, 1].min() + up[:, 1].max()) / 2
    # hra: (x, y nahoru, z dopředu) = Blender (x, z, −y); předozadně se hlava stlačí, ať se vejde do helmy
    for v in me.vertices: v.co = Vector(((v.co.x - cx) * k, (v.co.y - cy) * kz + 0.004, TOP - (zmax - v.co.z) * k))
    im = [n.image for mt in me.materials for n in mt.node_tree.nodes if n.type == 'TEX_IMAGE' and any(l.to_socket.name == 'Base Color' for l in n.outputs['Color'].links)][0]
    im.scale(TEX, TEX)
    # barva kůže pro krk postavy: medián textury v místě čela a tváří (zepředu, mezi očima a bradou)
    px = np.empty(TEX * TEX * 4, dtype=np.float32); im.pixels.foreach_get(px); px = px.reshape(TEX, TEX, 4)
    uvl = me.uv_layers.active.data; cols = []
    for p in me.polygons:
        c = p.center
        if c.y < -0.07 and abs(c.x) < 0.07 and TOP - 0.2 < c.z < TOP - 0.06:
            for li in p.loop_indices: u = uvl[li].uv; cols.append(px[min(TEX - 1, int(u.y * TEX)), min(TEX - 1, int(u.x * TEX)), :3])
    sk = np.median(np.array(cols), axis=0) if cols else np.array([0.6, 0.4, 0.3]); sk = np.where(sk <= 0.0031308, sk * 12.92, 1.055 * np.power(sk, 1 / 2.4) - 0.055)   # lineární → sRGB
    o['skin'] = '#%02x%02x%02x' % tuple(int(np.clip(v, 0, 1) * 255) for v in sk)
    for mt in me.materials:
        bsdf = [n for n in mt.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'][0]; bsdf.inputs['Roughness'].default_value = 0.75; bsdf.inputs['Metallic'].default_value = 0
        for n in [n for n in mt.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image is not im]: mt.node_tree.nodes.remove(n)
    heads.append(o); print('HEAD', i, os.path.basename(f), 'tris', len(me.polygons), 'cut', round((zcut - zmin) / H, 2), 'skin', o['skin'], 'z', round(min(v.co.z for v in me.vertices), 3))
for o in bpy.data.objects: o.select_set(o in heads)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_image_format='JPEG', export_jpeg_quality=82, export_extras=True, export_apply=True, export_animations=False)
print('OK', OUT, os.path.getsize(OUT))
if len(A) > 2:   # náhled zepředu a z boku
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'FLAT'; sc.display.shading.color_type = 'TEXTURE'; sc.render.resolution_x = 900; sc.render.resolution_y = 450
    for j, o in enumerate(heads): o.location.x = j * 0.35
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(0.8, 0.35 * len(heads) + 0.1); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    mid = 0.35 * (len(heads) - 1) / 2
    co.location = (mid + 1.2, -2, 1.68); co.rotation_euler = (math.radians(90), 0, math.radians(31)); sc.render.filepath = A[2]; bpy.ops.render.render(write_still=True)
