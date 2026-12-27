# Oblečení hráče (dres, kalhoty, štulpny) nasimulované jako látka v Blenderu → models/wear.bin.
# Použití: pip install bpy scipy scikit-image; python tools/wear.py sim <dres|kalhoty|stulpny> <pracovní složka>   (kusy lze pouštět současně)
#          python tools/wear.py out <pracovní složka> models/wear
#          python tools/wear.py glove <pracovní složka> models/glove.bin   (rukavice sevřená kolem násady)
# V pracovní složce musí být base.json: síť postavy z prohlížeče po prepBase (pos, si, sw, idx, bones, parent, jw), viz tools/wear_base.js.
# Postup: figurína s chrániči (vzdálenostní pole) → volný střih kolem ní v T-póze → figurína přejde do hokejového postoje a látka se
# přes ni fyzikálně usadí → výsledek se obráceným skinováním vrátí do T-pózy, takže záhyby v postoji sedí tam, kde vznikly.
import sys, json, os, numpy as np
from scipy.spatial import cKDTree
from scipy import sparse
W = sys.argv[3] if sys.argv[1] == 'sim' else sys.argv[2]
d = [m for m in json.load(open(W + '/base.json'))['meshes'] if m['name'].startswith('SuperHero')][0]
BP = np.array(d['pos']).reshape(-1, 3); BI = np.array(d['idx']).reshape(-1, 3); NB = len(d['bones']); BN = {n: i for i, n in enumerate(d['bones'])}
BW = np.zeros((len(BP), NB)); np.add.at(BW, (np.repeat(np.arange(len(BP)), 4), np.array(d['si'])), np.array(d['sw'])); BW /= BW.sum(1, keepdims=True)
JP = np.array([m[12:15] for m in d['jw']]); PAR = [BN.get(p, -1) if p else -1 for p in d['parent']]
HEM, PH, CUFF = 0.80, 0.575, 0.70   # lem dresu, lem kalhot, konec rukávu (T-póza, metry)

# ---------- vzdálenostní pole ----------
def cap(p, a, b, r0, r1, sq=(1, 1, 1)):
    a, b, q = np.array(a, float), np.array(b, float), np.array(sq, float); ab = b - a; t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm((p - a - t[..., None] * ab) / q, axis=-1) - (r0 + (r1 - r0) * t)
def smin(a, b, k): h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def tors(p, prof):   # průřez elipsa podle výšky: (y, poloosa x, poloosa z, posun z)
    y = p[..., 1]; pr = np.array(prof); rx, rz, cz = (np.interp(y, pr[:, 0], pr[:, i]) for i in (1, 2, 3))
    e = np.hypot(p[..., 0] / rx, (p[..., 2] - cz) / rz); return np.maximum((e - 1) * np.minimum(rx, rz), np.maximum(pr[0, 0] - y, y - pr[-1, 0]))
def mirror(p): q = p.copy(); q[..., 0] = np.abs(q[..., 0]); return q
Z = -0.065
def f_body(p, pants=False):
    q = mirror(p)
    t = tors(p, [(0.86, .16, .11, -.03), (0.95, .175, .125, -.035), (1.08, .165, .115, -.01), (1.25, .195, .14, 0), (1.40, .205, .15, -.01), (1.49, .13, .10, -.03), (1.53, .07, .07, -.035)])
    t = smin(t, cap(q, (.10, 1.44, -.03), (.225, 1.455, Z), .085, .088), .04)              # ramenní chrániče
    t = smin(t, cap(q, (.215, 1.455, Z), (.44, 1.455, -.07), .078, .058), .03)
    t = smin(t, cap(q, (.43, 1.455, -.08), (.50, 1.455, -.08), .066, .062), .02)           # loket
    t = smin(t, cap(q, (.47, 1.455, -.073), (.72, 1.455, Z), .055, .04), .02)
    r = .012 if pants else 0
    t = smin(t, cap(q, (.10, .95, -.035), (.114, .56, -.036), .112 + r * 1.6, .082 + r * 2.4), .03)
    if pants: t = smin(t, tors(p, [(0.84, .20, .15, -.04), (0.95, .20, .155, -.04), (1.04, .178, .13, -.02), (1.16, .15, .10, -.005)]), .03)
    t = smin(t, cap(q, (.114, .55, -.015), (.114, .50, -.012), .072, .068), .03)            # koleno
    t = smin(t, cap(q, (.114, .50, -.025), (.114, .14, -.05), .066, .05), .03)
    return smin(t, cap(q, (.114, .45, .0), (.114, .20, -.015), .055, .045), .03)            # chránič holeně
def f_jersey(p):
    q = mirror(p)
    t = tors(p, [(0.70, .285, .225, -.035), (0.95, .272, .21, -.025), (1.10, .258, .19, -.005), (1.28, .258, .188, 0), (1.42, .245, .178, -.015), (1.50, .16, .125, -.03), (1.56, .10, .095, -.035)])
    t = smin(t, cap(q, (.10, 1.44, -.03), (.225, 1.452, Z), .108, .118), .05)
    t = smin(t, cap(q, (.215, 1.44, Z), (.47, 1.442, -.072), .122, .098), .07)
    return smin(t, cap(q, (.47, 1.442, -.072), (.76, 1.45, Z), .098, .07), .03)
def f_pants(p):
    q = mirror(p); a = tors(p, [(0.80, .20, .155, -.04), (0.95, .212, .165, -.04), (1.06, .19, .145, -.02), (1.10, .185, .14, -.015)])
    t = smin(a, cap(q, (.105, .93, -.038), (.132, .54, -.034), .132, .112), .03)
    return np.maximum(t, np.where(p[..., 1] < .83, .024 - q[..., 0], -1))   # rozkrok: dvě nohavice, ne sukně
def f_sock(p):
    q = mirror(p); t = cap(q, (.114, .66, -.03), (.114, .50, -.018), .088, .086); t = smin(t, cap(q, (.114, .50, -.018), (.114, .30, -.03), .084, .078), .03)
    return smin(t, cap(q, (.114, .30, -.03), (.114, .08, -.07), .076, .058), .03)
def iso(f, lo, hi, h):
    from skimage.measure import marching_cubes
    ax = [np.arange(a, b + h, h) for a, b in zip(lo, hi)]; g = np.stack(np.meshgrid(*ax, indexing='ij'), -1); v = f(g).astype(np.float32)
    v = np.maximum(v, np.max(np.concatenate([np.array(lo) + 1.5 * h - g, g - np.array(hi) + 1.5 * h], -1), -1))   # uzavřený tvar i na okraji mřížky
    V, F, _, _ = marching_cubes(v, 0.0, spacing=(h, h, h)); return V + np.array(lo), F   # normály ven (jinak kolize táhne látku dovnitř)

# ---------- skinování ----------
def lap(F, n):
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); A = sparse.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr(); A.data[:] = 1
    return sparse.diags(1 / np.maximum(1, np.asarray(A.sum(1)).ravel())) @ A
KEEP = [i for n, i in BN.items() if not any(k in n for k in ('index', 'middle', 'ring', 'pinky', 'thumb', 'leaf', 'Head', 'ball', 'foot'))]
def weights(V, F, it, only=None):
    B = np.where(BP[:, 1] < 1.56)[0]; D, I = cKDTree(BP[B]).query(V, k=10); w = 1 / (D + 0.012) ** 2; w /= w.sum(1, keepdims=True)
    X = np.einsum('nk,nkb->nb', w, BW[B][I]); keep = np.zeros(NB, bool); keep[KEEP] = 1
    for s in 'lr': X[:, BN['lowerarm_' + s]] += X[:, [i for n, i in BN.items() if n.endswith('_' + s) and any(k in n for k in ('hand', 'index', 'middle', 'ring', 'pinky', 'thumb'))]].sum(1); X[:, BN['hand_' + s]] = 0; X[:, BN['calf_' + s]] += X[:, BN['foot_' + s]] + X[:, BN['ball_' + s]]
    if only: k = np.zeros(NB, bool); k[[BN[o] for o in only]] = 1; keep &= k
    X[:, ~keep] = 0; X += 1e-9 * keep; L = lap(F, len(V))
    for _ in range(it): X = 0.4 * X + 0.6 * (L @ X)
    return X / X.sum(1, keepdims=True)
def rot(ax, deg):
    a = np.radians(deg); x, y, z = np.array(ax, float) / np.linalg.norm(ax); K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
def pose(k):   # hokejový postoj: předklon, pokrčené nohy, ruce před tělem; k = 0 (T-póza) … 1
    R = {n: np.eye(3) for n in BN}
    for s in ('spine_01', 'spine_02', 'spine_03'): R[s] = rot((1, 0, 0), 8 * k)
    for s, S in (('l', 1), ('r', -1)):
        R['thigh_' + s] = rot((0, 0, 1), 7 * S * k) @ rot((1, 0, 0), -34 * k); R['calf_' + s] = rot((1, 0, 0), 42 * k)
        R['upperarm_' + s] = rot((0, 1, 0), -38 * S * k) @ rot((0, 0, 1), -52 * S * k); R['lowerarm_' + s] = rot((0, 1, 0), -48 * S * k)
        R['clavicle_' + s] = rot((0, 1, 0), -6 * S * k)
    G = [None] * NB
    def g(i):
        if G[i] is None:
            loc = np.eye(4); loc[:3, :3] = R[d['bones'][i]]; loc[:3, 3] = JP[i] - loc[:3, :3] @ JP[i]; G[i] = loc if PAR[i] < 0 else g(PAR[i]) @ loc
        return G[i]
    return np.array([g(i) for i in range(NB)])
def skin(V, X, M): T = np.einsum('nb,bij->nij', X, M); return np.einsum('nij,nj->ni', T[:, :3, :3], V) + T[:, :3, 3], T

# ---------- simulace ----------
def sim(name):
    import bpy, bmesh, time
    t0 = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; N = 10
    cfg = {'dres': (f_jersey, .016, (-.77, .69, -.34), (.77, 1.62, .32), 40), 'kalhoty': (f_pants, .017, (-.30, .50, -.28), (.30, 1.14, .24), 14), 'stulpny': (f_sock, .013, (-.26, .02, -.22), (.26, .76, .16), 10)}[name]
    toB = lambda V: np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1); frB = lambda V: np.stack([V[:, 0], V[:, 2], -V[:, 1]], 1)
    def mesh(n, V, F): m = bpy.data.meshes.new(n); m.from_pydata(toB(V).tolist(), [], F.tolist()); m.update(); o = bpy.data.objects.new(n, m); sc.collection.objects.link(o); return o
    def anim(o, V, X):   # figurína i připnuté okraje látky přejdou z T-pózy do postoje v N krocích
        o.shape_key_add(name='0')
        for i in range(1, N + 1):
            k = o.shape_key_add(name=str(i)); u = i / N; k.data.foreach_set('co', toB(skin(V, X, pose(u))[0]).ravel()); fr = 1 + 4 * i
            for f, v in ((fr - 4, 0), (fr, 1)) + (((fr + 4, 0),) if i < N else ()): k.value = v; k.keyframe_insert('value', frame=f)
        for fc in [fc for l in o.data.shape_keys.animation_data.action.layers for s in l.strips for cb in s.channelbags for fc in cb.fcurves]:
            for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'
    CV, CF = iso(lambda p: f_body(p, name == 'dres'), (-.76, .06, -.30), (.76, 1.56, .24), .014); CX = weights(CV, CF, 6)
    col = mesh('telo', CV, CF); anim(col, CV, CX); bpy.context.view_layer.objects.active = col; md = col.modifiers.new('c', 'COLLISION'); col.collision.thickness_outer = .004; col.collision.cloth_friction = 3 if name == 'dres' else 40
    V, F = iso(cfg[0], cfg[2], cfg[3], .010); o = mesh(name, V, F); bpy.context.view_layer.objects.active = o; o.select_set(True)
    o.data.remesh_voxel_size = cfg[1]; o.data.remesh_voxel_adaptivity = 0; bpy.ops.object.voxel_remesh()
    n = len(o.data.vertices); a = np.empty(n * 3); o.data.vertices.foreach_get('co', a); V = frB(a.reshape(-1, 3)); h = cfg[1]
    if name == 'dres': dn = np.hypot(V[:, 0], V[:, 2] + .035) * 1.0; out = (V[:, 1] < HEM) & (np.abs(V[:, 0]) < .4) | (np.abs(V[:, 0]) > CUFF) | (V[:, 1] > 1.47) & (dn < .088 + .25 * np.maximum(0, V[:, 2] + .02))
    elif name == 'kalhoty': out = (V[:, 1] < PH) | (V[:, 1] > 1.055)
    else: out = (V[:, 1] < .13) | (V[:, 1] > .635)
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(out)[0]], context='VERTS')
    for _ in range(2): bmesh.ops.delete(bm, geom=[v for v in bm.verts if len(v.link_faces) < 2], context='VERTS')
    for v in bm.verts:   # rovné okraje
        if v.is_boundary:
            x, y = abs(v.co.x), v.co.z
            if name == 'dres':
                if y < HEM + .04 and x < .4: v.co.z = HEM
                elif x > CUFF - .03: v.co.x = np.sign(v.co.x) * CUFF
            elif name == 'kalhoty': v.co.z = PH if y < .8 else 1.055
            else: v.co.z = .13 if y < .4 else .635
    bm.to_mesh(o.data); n = len(bm.verts); bnd = np.array([v.is_boundary for v in bm.verts]); bm.free(); a = np.empty(n * 3); o.data.vertices.foreach_get('co', a); V = frB(a.reshape(-1, 3))
    Q = [tuple(p.vertices) for p in o.data.polygons]; F = np.array([t for q in Q for t in ([q[:3], (q[0], q[2], q[3])] if len(q) == 4 else [q[:3]])])
    X = weights(V, F, cfg[4])
    if name == 'dres':   # dolní lem jde s boky, stehna ho jen částečně zvedají
        k = np.clip((1.02 - V[:, 1]) / .12, 0, 1)[:, None] * (np.abs(V[:, 0]) < .4)[:, None] * .3; p = np.zeros(NB); p[BN['pelvis']] = 1; X = X * (1 - k) + p * k
    pin = np.zeros(n)
    if name == 'dres': pin[bnd & (V[:, 1] > 1.44) & (np.abs(V[:, 0]) < .2)] = 1; pin[bnd & (np.abs(V[:, 0]) > .6)] = .55
    elif name == 'kalhoty': pin[:] = .06; pin[V[:, 1] > 1.03] = 1   # vycpávky drží tvar
    else: pin[bnd] = 1
    vg = o.vertex_groups.new(name='pin')
    for i in np.where(pin > 0)[0]: vg.add([int(i)], float(pin[i]), 'REPLACE')
    anim(o, V, X); md = o.modifiers.new('cl', 'CLOTH'); s = md.settings; s.vertex_group_mass = 'pin'; s.quality = 10 if name == 'kalhoty' else 6; s.time_scale = 1
    mass, ten, bend, shr = {'dres': (.3, 15, 4, -.01), 'kalhoty': (.5, 30, 12, 0), 'stulpny': (.3, 15, 1.5, -.005)}[name]
    s.mass = mass; s.tension_stiffness = s.compression_stiffness = ten; s.shear_stiffness = ten * .4; s.bending_stiffness = bend; s.air_damping = 2; s.tension_damping = s.compression_damping = 8; s.bending_damping = .4; s.shrink_min = shr; s.pin_stiffness = 1
    c = md.collision_settings; c.collision_quality = 2; c.distance_min = .004; c.use_self_collision = False; c.self_distance_min = .004; c.self_friction = 3
    E = 4 * N + 34; md.point_cache.frame_end = E; sc.frame_end = E
    print(name, 'příprava', n, round(time.time() - t0), 's', flush=True)
    for f in range(1, E + 1):
        sc.frame_set(f)
        if f % 10 == 0: print(name, f, E, round(time.time() - t0), 's', flush=True)
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; a = np.empty(n * 3); e.vertices.foreach_get('co', a); P = frB(a.reshape(-1, 3))
    _, T = skin(V, X, pose(1.0)); U = np.einsum('nij,nj->ni', np.linalg.inv(T[:, :3, :3]), P - T[:, :3, 3])
    np.savez(f'{W}/{name}.npz', rest=V, posed=P, pos=U, F=F, X=X, bnd=bnd, col=skin(CV, CX, pose(1.0))[0], colF=CF); print(name, n, len(F), 'max posun', np.abs(U - V).max().round(3), round(time.time() - t0), 's')

if sys.argv[1] == 'sim': sim(sys.argv[2])

# ---------- export: zjednodušení, normály a zastínění z jemné sítě ----------
def vnorm(V, F): n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros_like(V); [np.add.at(N, F[:, i], n) for i in range(3)]; return N / np.maximum(1e-12, np.linalg.norm(N, axis=1, keepdims=True))
def out(dst, target={'dres': 12500, 'kalhoty': 2800, 'stulpny': 3200}):
    import bpy
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    D = {n: np.load(f'{W}/{n}.npz') for n in target}; bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    tree = [BVHTree.FromPolygons(D[n]['posed'].tolist(), D[n]['F'].tolist()) for n in D]; rng = np.random.default_rng(3); parts = []
    for n, tg in target.items():
        z = D[n]; V, F, U, X = z['rest'], z['F'], z['pos'], z['X']; L = lap(F, len(V)); 
        bd = z['bnd']; L = L.tolil(); L[bd] = 0; L = L.tocsr() + sparse.diags(bd.astype(float))
        for a in (.6, -.62) * 5: U = U + a * (L @ U - U)   # šum o velikosti jednoho dílku pryč (Taubin), záhyby zůstanou
        G = U.copy()
        for _ in range(24): G = .3 * G + .7 * (L @ G)
        U = U + {'dres': .7, 'kalhoty': .3, 'stulpny': .4}[n] * (U - G) * (~bd)[:, None]   # záhyby o něco hlubší, ať jsou vidět i z herní kamery
        m = bpy.data.meshes.new(n); m.from_pydata(U.tolist(), [], F.tolist()); o = bpy.data.objects.new(n, m); sc.collection.objects.link(o); md = o.modifiers.new('d', 'DECIMATE'); md.ratio = min(1, tg / len(F))
        e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; e.calc_loop_triangles(); P = np.array([v.co for v in e.vertices]); T = np.array([t.vertices for t in e.loop_triangles])
        bv = BVHTree.FromPolygons(U.tolist(), F.tolist()); hit = [bv.find_nearest(Vector(p)) for p in P]; fi = F[[h[2] for h in hit]]; A, Bb, Cc = (U[fi[:, i]] for i in range(3)); q0 = np.array([h[0] for h in hit])   # nejbližší místo jemné sítě → barycentrické souřadnice
        v0, v1, v2 = Bb - A, Cc - A, q0 - A; dd = lambda a, b: np.einsum('ij,ij->i', a, b); de = np.maximum(1e-14, dd(v0, v0) * dd(v1, v1) - dd(v0, v1) ** 2); b1 = (dd(v1, v1) * dd(v2, v0) - dd(v0, v1) * dd(v2, v1)) / de; b2 = (dd(v0, v0) * dd(v2, v1) - dd(v0, v1) * dd(v2, v0)) / de; w = np.clip(np.stack([1 - b1 - b2, b1, b2], 1), 0, 1); w /= w.sum(1, keepdims=True)
        I = fi[np.arange(len(P)), w.argmax(1)]; bl = lambda Y: np.einsum('nk,nkj->nj', w, Y[fi]); N = bl(vnorm(U, F)); N /= np.linalg.norm(N, axis=1, keepdims=True); R = bl(V); XX = bl(X)
        # spodní vrstvy se pod horními stáhnou a neviditelná část se zahodí, ať při pohybu neprosvítají (kalhoty pod dresem, štulpny pod kalhotami)
        if n == 'kalhoty': P = P - N * (.030 * np.clip((R[:, 1] - .79) / .09, 0, 1))[:, None]; T = T[(R[T][:, :, 1].min(1) < .95)]
        if n == 'stulpny': P = P - N * (.022 * np.clip((R[:, 1] - .545) / .05, 0, 1))[:, None]
        T = T[~((np.sign(R[T][:, :, 0]).min(1) < 0) & (np.sign(R[T][:, :, 0]).max(1) > 0) & (R[T][:, :, 1].min(1) < .8))] if n != 'dres' else T   # žádná plocha mezi nohama
        PN = vnorm(z['posed'], F)[I]; Q = z['posed'][I]; ao = np.zeros(len(P)); K = 40
        for i in range(len(P)):
            a = rng.normal(size=(K, 3)); a /= np.linalg.norm(a, axis=1, keepdims=True); a = a + PN[i] * 1.02; a /= np.linalg.norm(a, axis=1, keepdims=True); o0 = Vector(Q[i] + PN[i] * .006); h = 0
            for r in a:
                h += any(t.ray_cast(o0, Vector(r), .16)[0] is not None for t in tree)
            ao[i] = 1 - h / K
        ao = .5 * ao + .5 * (lap(T, len(P)) @ ao); reg = {'dres': 0, 'kalhoty': 1, 'stulpny': 2}[n]
        if n == 'dres': R[:, 1] = np.clip(R[:, 1], HEM + .001, 1.499)
        elif n == 'kalhoty': R[:, 1] = np.clip(R[:, 1], .587, HEM - .004)
        else: R[:, 1] = np.clip(R[:, 1], .118, .584)
        parts.append((P, N, R, XX, ao, T, np.full(len(P), reg))); print(n, len(P), len(T), 'ao', ao.min().round(2), ao.mean().round(2))
    b = (BP[:, 1] > 1.44) & (BP[:, 1] < 1.60) & (np.hypot(BP[:, 0], BP[:, 2] + .03) < .078); fk = b[BI].all(1); ids = np.unique(BI[fk]); mp = np.full(len(BP), -1); mp[ids] = np.arange(len(ids)); R = np.tile([0, 1.51, 0], (len(ids), 1))   # krk ze základní postavy
    parts.append((BP[ids], vnorm(BP, BI)[ids], R, BW[ids], np.full(len(ids), .85), mp[BI[fk]], np.zeros(len(ids))))
    o = 0; T = []
    for p in parts: T.append(p[5] + o); o += len(p[0])
    P, N, R, X, ao, reg = (np.concatenate([p[i] for p in parts]) for i in (0, 1, 2, 3, 4, 6)); T = np.concatenate(T); top = np.argsort(-X, 1)[:, :4]; w = np.take_along_axis(X, top, 1); w /= w.sum(1, keepdims=True); w = np.round(w * 255); w[:, 0] += 255 - w.sum(1)
    us = np.unique(T); mp = np.full(len(P), 0); mp[us] = np.arange(len(us)); T = mp[T]; P, N, R, ao, top, w = P[us], N[us], R[us], ao[us], top[us], w[us]
    q = lambda a: np.round(a / 1.8 * 32767).astype('<i2')   # metry → int16 (±1,8 m)
    pad = lambda b: b + b'\0' * (-len(b) % 4)
    with open(dst + '.bin', 'wb') as f:
        f.write(np.array([len(P), len(T) * 3], '<u4').tobytes())
        for a in (q(P), q(R), np.round(N * 127).astype('i1'), np.round(ao * 255).clip(0, 255).astype('u1'), top.astype('u1'), w.astype('u1'), T.astype('<u2')): f.write(pad(a.tobytes()))
    print('celkem', len(P), 'vrcholů', len(T), 'trojúhelníků', os.path.getsize(dst + '.bin'), 'B')
if sys.argv[1] == 'out': out(sys.argv[3])

# ---------- rukavice sevřená kolem násady ----------
# Souřadnice levé ruky v T-póze, počátek = osa násady v dlani (GRIP v players3d.js): x od zápěstí k prstům, y hřbet ruky, z po násadě k čepeli.
def glove(dst):
    def seg(p, a, b, r0, r1=None): return cap(p, a, b, r0, r0 if r1 is None else r1)
    def box(p, c, h, r, ang=0):
        q = p - np.array(c); a = np.radians(ang); q = np.stack([q[..., 0] * np.cos(a) + q[..., 1] * np.sin(a), -q[..., 0] * np.sin(a) + q[..., 1] * np.cos(a), q[..., 2]], -1); e = np.abs(q) - (np.array(h) - r)
        return np.linalg.norm(np.maximum(e, 0), axis=-1) + np.minimum(e.max(-1), 0) - r
    def f(p):
        t = box(p, (-.045, .028, 0), (.050, .024, .047), .02, 8)                                                    # hřbet a dlaň
        t = smin(t, seg(p, (-.10, .035, 0), (-.06, .030, 0), .036, .036), .02)
        for i, z in enumerate((-.037, -.0125, .0125, .037)):                                                        # prsty: tři vycpané články obtočené kolem násady
            k = 1 - .06 * abs(i - 1.6); K = [(-.004, .044, z), (.036, .024, z), (.040, -.014, z * .97), (.010, -.037, z * .95)]
            g = np.minimum.reduce([smin(seg(p, np.add(K[j], np.subtract(K[j + 1], K[j]) * .12), np.add(K[j], np.subtract(K[j + 1], K[j]) * .88), .0150 * k), 9, .001) for j in range(3)])
            t = smin(t, g, .0035)
        th = np.minimum(seg(p, (-.062, .004, .044), (-.032, -.026, .055), .0185), seg(p, (-.026, -.031, .056), (.012, -.047, .052), .0165)); t = smin(t, th, .004)   # palec přes ukazovák
        for x, y, h in ((-.020, .054, .011), (-.045, .058, .0125), (-.071, .057, .012)): t = smin(t, box(p, (x, y, 0), (h, .012, .046), .0095, 6), .003)            # tři vycpávky na hřbetu
        q = p - np.array((0, .034, 0)); r = np.hypot(q[..., 1], q[..., 2] * .92); u = np.clip((-.095 - q[..., 0]) / .075, 0, 1)                                   # manžeta
        c = np.maximum(np.abs(r - (.043 + .017 * u)) - .0065, np.maximum(q[..., 0] + .092, -.172 - q[..., 0])); c = np.minimum(c, np.maximum(r - .046, np.maximum(q[..., 0] + .09, -.125 - q[..., 0])))
        t = smin(t, c, .005); return np.maximum(t, .0158 - np.hypot(p[..., 0], p[..., 1]))                         # otvor pro násadu
    import bpy
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    V, F = iso(f, (-.19, -.09, -.085), (.075, .115, .095), .0026); bpy.ops.wm.read_factory_settings(use_empty=True)
    m = bpy.data.meshes.new('g'); m.from_pydata(V.tolist(), [], F.tolist()); o = bpy.data.objects.new('g', m); bpy.context.scene.collection.objects.link(o); md = o.modifiers.new('d', 'DECIMATE'); md.ratio = 2400 / len(F)
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; e.calc_loop_triangles(); P = np.array([v.co for v in e.vertices]); T = np.array([t.vertices for t in e.loop_triangles])
    N = vnorm(V, F)[cKDTree(V).query(P)[1]]; bv = BVHTree.FromPolygons(V.tolist(), F.tolist()); rng = np.random.default_rng(1); ao = np.zeros(len(P))
    for i in range(len(P)):
        a = rng.normal(size=(48, 3)); a /= np.linalg.norm(a, axis=1, keepdims=True); a = a + N[i] * 1.02; a /= np.linalg.norm(a, axis=1, keepdims=True); ao[i] = 1 - np.mean([bv.ray_cast(Vector(P[i] + N[i] * .002), Vector(r), .05)[0] is not None for r in a])
    C = P[T].mean(1); rr = np.hypot(C[:, 0], C[:, 1]); nt = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); nt /= np.linalg.norm(nt, axis=1, keepdims=True) + 1e-12
    dark = (rr < .027) & (np.abs(C[:, 2]) < .07) | (C[:, 0] < -.005) & (C[:, 0] > -.09) & (nt[:, 1] < -.35) & (C[:, 1] < .02) & (C[:, 2] < .038) | (C[:, 0] < -.16) & (nt[:, 0] < -.5)   # dlaň a vnitřek manžety
    T = np.concatenate([T[~dark], T[dark]]); pad = lambda b: b + b'\0' * (-len(b) % 4)
    with open(dst, 'wb') as h:
        h.write(np.array([len(P), 3 * int((~dark).sum()), 3 * int(dark.sum())], '<u4').tobytes())
        for a in (np.round(P / .25 * 32767).astype('<i2'), np.round(N * 127).astype('i1'), np.round(ao * 255).astype('u1'), T.astype('<u2')): h.write(pad(a.tobytes()))
    print('rukavice', len(P), len(T), 'tmavé', int(dark.sum()), os.path.getsize(dst), 'B')
if sys.argv[1] == 'glove': glove(sys.argv[3])
