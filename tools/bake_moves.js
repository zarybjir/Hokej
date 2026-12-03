// Převod nasnímaných pohybů (CMU mocap, sada codepawl/cmu-mocap-glb na stejné kostře) na models/moves.json.
// Ukládají se dráhy chodidel, rukou a výška pánve vůči tělu (v délkách nohy); klouby si hra dopočítá IK.
// Použití: node tools/bake_moves.js <složka s .glb>   (běžící server.py na portu 47098, Playwright)
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const dir = process.argv[2];
const SRC = process.argv[3] === 'skate' ? { skate: 'uthana-skate' } : { run: '09_01-run', jog: '16_35-run-jog', kick: '10_01-soccer-kick-ball' };
// bruslení (Uthana Text to Motion přes Scenario, kostra UE5 Manny): node tools/bake_moves.js <složka s uthana-skate.glb> skate → doplní moves.json
if (!process.argv[3] || process.argv[3] === 'skate') (async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto('http://127.0.0.1:47098/index.html?mute=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForFunction(() => window.GLTFLoader && window.THREE, null, { timeout: 120000 });
  const out = {};
  for (const [name, id] of Object.entries(SRC)) {
    const b64 = fs.readFileSync(path.join(dir, id + '.glb')).toString('base64');
    const raw = await p.evaluate(async (b64) => {
      const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const L = new GLTFLoader(); if (window.MeshoptDecoder) L.setMeshoptDecoder(MeshoptDecoder);
      const gl = await new Promise((ok, no) => L.parse(u.buffer, '', ok, no));
      const sc = gl.scene, clip = gl.animations[0], mix = new THREE.AnimationMixer(sc); mix.clipAction(clip).play();
      const bone = {}; sc.traverse((o) => { if (o.isBone) bone[o.name] = o; });
      const names = ['pelvis', 'foot_l', 'foot_r', 'ball_l', 'ball_r', 'hand_l', 'hand_r', 'Head', 'thigh_l', 'calf_l', 'neck_01'];
      const fr = [], v = new THREE.Vector3(), n = Math.floor(clip.duration * 60);
      for (let i = 0; i <= n; i++) { mix.setTime(i / 60); sc.updateMatrixWorld(true); const f = {}; for (const k of names) { v.setFromMatrixPosition((bone[k] || bone[k.toLowerCase()]).matrixWorld); f[k] = [v.x, v.y, v.z]; } fr.push(f); }
      return { fr, dur: clip.duration, tracks: clip.tracks.length };
    }, b64);
    out[name] = raw; console.log(name, id, raw.fr.length, 'snímků');
  }
  await b.close();
  const sub = (a, c) => [a[0] - c[0], a[1] - c[1], a[2] - c[2]], len = (a) => Math.hypot(a[0], a[1], a[2]), r3 = (x) => Math.round(x * 1000) / 1000;
  const res = {};
  for (const [name, { fr }] of Object.entries(out)) {
    const leg = len(sub(fr[0].thigh_l, fr[0].calf_l)) + len(sub(fr[0].calf_l, fr[0].foot_l));
    const N = fr.length, minY = Math.min(...fr.map((f) => Math.min(f.ball_l[1], f.ball_r[1])));
    // směr pohybu (vodorovně) a levá strana
    let dx = fr[N - 1].pelvis[0] - fr[0].pelvis[0], dz = fr[N - 1].pelvis[2] - fr[0].pelvis[2];
    if (name === 'kick') { const c = Math.floor(N / 2); dx = fr[c].ball_l[0] + fr[c].ball_r[0] - fr[c].foot_l[0] - fr[c].foot_r[0]; dz = fr[c].ball_l[2] + fr[c].ball_r[2] - fr[c].foot_l[2] - fr[c].foot_r[2]; }
    const d = Math.hypot(dx, dz), F = [dx / d, dz / d], Lf = [F[1], -F[0]];   // vlevo = nahoru × dopředu
    const side0 = (fr[0].foot_l[0] - fr[0].foot_r[0]) * Lf[0] + (fr[0].foot_l[2] - fr[0].foot_r[2]) * Lf[1]; if (side0 < 0) { Lf[0] *= -1; Lf[1] *= -1; }
    const rel = (f, k) => { const q = sub(f[k], f.pelvis); return [(q[0] * F[0] + q[2] * F[1]) / leg, (q[0] * Lf[0] + q[2] * Lf[1]) / leg, (f[k][1] - minY) / leg]; };
    const pose = (f) => ({ fl: rel(f, 'ball_l'), fr: rel(f, 'ball_r'), hl: rel(f, 'hand_l'), hr: rel(f, 'hand_r'), pz: [(f.pelvis[1] - minY) / leg], ln: [((f.neck_01[0] - f.pelvis[0]) * F[0] + (f.neck_01[2] - f.pelvis[2]) * F[1]) / leg] });
    const P = fr.map(pose), keys = ['fl', 'fr', 'hl', 'hr', 'pz', 'ln'];
    let a = 0, e = N - 1, extra = {};
    if (name === 'kick') {
      // okno kolem úderu: snímek s nejrychlejším chodidlem
      let best = 0, bi = 0, foot = 'fr';
      for (let i = 2; i < N - 2; i++) for (const k of ['fl', 'fr']) { const s = len(sub(P[i + 1][k], P[i - 1][k])); if (s > best) { best = s; bi = i; foot = k; } }
      a = Math.max(0, bi - 27); e = Math.min(N - 1, bi + 27); extra = { hit: r3((bi - a) / (e - a)), foot: foot === 'fl' ? 1 : -1 };
    } else {
      // jeden běžecký cyklus: dvojice snímků s nejpodobnějším postojem
      let best = 1e9; const dist = (i, j) => keys.slice(0, 4).reduce((s, k) => s + len(sub(P[i][k], P[j][k])), 0);
      const w0 = name === 'skate' ? 60 : 30, w1 = name === 'skate' ? 150 : 66;   // bruslařský cyklus (levý + pravý odraz) je delší než běžecký
      for (let i = 0; i < N - w0; i++) for (let j = i + w0; j < Math.min(N, i + w1); j++) { const q = dist(i, j); if (q < best) { best = q; a = i; e = j; } }
      const pd = sub(fr[e].pelvis, fr[a].pelvis); extra = { stride: r3(Math.hypot(pd[0], pd[2]) / leg), secs: r3((e - a) / 60) };
    }
    const M = 32, S = {}; for (const k of keys) S[k] = [];
    for (let i = 0; i < M; i++) {
      const u = i / (name === 'kick' ? M - 1 : M), x = a + u * (e - a), i0 = Math.floor(x), i1 = Math.min(N - 1, i0 + 1), t = x - i0;
      for (const k of keys) S[k].push(P[i0][k].map((v0, c) => { let v = v0 + (P[i1][k][c] - v0) * t; if (name !== 'kick') v -= (P[e][k][c] - P[a][k][c]) * u; return v; }));   // uzavření smyčky
    }
    if (name !== 'kick') { let s0 = 0, m = -9; S.fl.forEach((q, i) => { if (q[0] > m) { m = q[0]; s0 = i; } }); for (const k of keys) S[k] = S[k].slice(s0).concat(S[k].slice(0, s0)); }   // cyklus začíná levou nohou vpředu
    res[name] = { n: M, ...extra }; for (const k of keys) res[name][k] = S[k].flat().map(r3);
    console.log(name, 'okno', a, e, JSON.stringify(extra));
  }
  const mvf = path.join(__dirname, '..', 'models', 'moves.json');
  fs.writeFileSync(mvf, JSON.stringify(process.argv[3] === 'skate' ? { ...JSON.parse(fs.readFileSync(mvf, 'utf8')), ...res } : res));
  console.log('models/moves.json', fs.statSync(path.join(__dirname, '..', 'models', 'moves.json')).size, 'B');
})();

// ---------- oslavy: rotace kostí horní poloviny těla jako klipy (models/clips.json) ----------
// Použití: node tools/bake_moves.js <složka s .glb> clips
if (process.argv[3] === 'clips') (async () => {
  // [soubor, od s, do s]: strkanice = přetahování dvou lidí (subjekt A), jen úsek v sevření
  const CL = { joy: '142_09-joy', wave: '141_16-wave-hello', wrestle: ['22_17-rush-up-arm-wrestle-2-subjects-subject-a', 0.6, 6.2] };
  const UP = ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r'];
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage(); await p.goto('http://127.0.0.1:47098/index.html?mute=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForFunction(() => window.GLTFLoader && window.THREE);
  const res = {};
  for (const [name, src] of Object.entries(CL)) {
    const [id, t0, t1] = Array.isArray(src) ? src : [src], b64 = fs.readFileSync(path.join(dir, id + '.glb')).toString('base64');
    res[name] = await p.evaluate(async ([b64, UP, t0, t1]) => {
      const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const L = new GLTFLoader(); if (window.MeshoptDecoder) L.setMeshoptDecoder(MeshoptDecoder);
      const gl = await new Promise((ok, no) => L.parse(u.buffer, '', ok, no)), clip = gl.animations[0], a0 = t0 || 0, dur = (t1 || clip.duration) - a0, n = Math.floor(dur * 20), bones = {};
      for (const t of clip.tracks) { const [bone, prop] = t.name.split('.'); if (prop !== 'quaternion' || !UP.includes(bone)) continue; const it = t.createInterpolant(), a = []; for (let i = 0; i <= n; i++) a.push(...Array.from(it.evaluate(a0 + i / 20)).map((v) => Math.round(v * 1000) / 1000)); bones[bone] = a; }
      return { dur, fps: 20, bones };
    }, [b64, UP, t0, t1]);
    console.log(name, res[name].dur.toFixed(2), 's', Object.keys(res[name].bones).length, 'kostí');
  }
  await b.close();
  fs.writeFileSync(path.join(__dirname, '..', 'models', 'clips.json'), JSON.stringify(res));
  console.log('models/clips.json', fs.statSync(path.join(__dirname, '..', 'models', 'clips.json')).size, 'B');
})();

// ---------- pády a vstávání: celé tělo + pánev (models/falls.json) ----------
// Použití: node tools/bake_moves.js <složka s .glb> falls
// F = pád dopředu (konec „fall on face“, dopad na břicho) + vstávání z břicha, B = uklouznutí na záda + vstávání ze zad.
// Pád začíná čelem v klidovém postoji na místě, vstávání navazuje na polohu po pádu a končí zase v klidovém postoji.
if (process.argv[3] === 'falls') (async () => {
  // … falls uthana: pád dopředu z klipu Uthana (hráč v podřepu dostane bodyček, padne na bok a břicho a vstane), pád na záda zůstane
  const UT = process.argv[4] === 'uthana', FPS = 30, SRC = UT ? { F: { fall: ['uthana-fall', 8, 28, 0], up: ['uthana-fall', 43, 82] } } : {
    F: { fall: ['90_16-fall-on-face', 82, 104, 1], up: ['140_02-get-up-face-down', 44, 134] },   // snímky 24 fps; 1 = pánev max. ve výšce stoje (výskok ze skoku)
    B: { fall: ['90_17-bannanapeelslip', 66, 96, 0], up: ['140_08-get-up-from-ground-laying-on-back', 30, 128] },
  };
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto('http://127.0.0.1:47098/index.html?mute=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForFunction(() => window.GLTFLoader && window.THREE && (typeof G3 !== 'undefined' && G3.base), null, { timeout: 120000 });
  const res = {};
  for (const [kind, S] of Object.entries(SRC)) {
    const files = [S.fall[0], S.up[0]].map((id) => fs.readFileSync(path.join(dir, id + '.glb')).toString('base64'));
    res[kind] = await p.evaluate(async ([files, S, FPS, UT]) => {
      const load = async (b64) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const L = new GLTFLoader(); if (window.MeshoptDecoder) L.setMeshoptDecoder(MeshoptDecoder); return new Promise((ok, no) => L.parse(u.buffer, '', ok, no)); };
      // vzorky: lokální rotace všech animovaných kostí, poloha pánve v prostoru kosti root (z nahoru) včetně posunu rootu
      // Uthana (UE5 Manny) má kosti jinak natočené než herní kostra (CMU): přenese se změna natočení každé kosti proti základní póze ve světě
      const T = UT && G3.base.scene, tb = {}; if (T) { T.updateMatrixWorld(true); T.traverse((o) => { if (o.isBone) tb[o.name] = o; }); }
      const wq = (o) => o.getWorldQuaternion(new THREE.Quaternion()), wp = (o) => o.getWorldPosition(new THREE.Vector3());
      const sample = async (b64, a, e) => {
        const gl = await load(b64), sc = gl.scene, clip = gl.animations[0];
        const bo = {}; sc.traverse((o) => { if (o.isBone) bo[o.name] = o; });
        if (!bo.root) {
          sc.updateMatrixWorld(true); const sb = (n) => bo[n] || bo[n.toLowerCase()];
          const names = Object.keys(tb).filter((n) => n !== 'root' && sb(n)), Wsr = {}, Wtr = {};
          for (const n of names) { Wsr[n] = wq(sb(n)); Wtr[n] = wq(tb[n]); }
          const yaw = (o) => { const l = wp(o.thigh_l || o.thigh_L).sub(wp(o.thigh_r || o.thigh_R)); return Math.atan2(-l.z, l.x); };
          const R = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw(tb) - yaw(bo)), Ri = R.clone().invert();
          const Mri = tb.root.matrixWorld.clone().invert(), Wroot = wq(tb.root);
          const mix = new THREE.AnimationMixer(sc); mix.clipAction(clip).play();
          const order = []; tb.root.traverse((o) => { if (o.isBone && names.includes(o.name)) order.push(o.name); });
          const fr = [];
          for (let t = a / 24; t <= e / 24 + 1e-6; t += 1 / FPS) {
            mix.setTime(t); sc.updateMatrixWorld(true); const Wt = {}, q = {};
            for (const n of order) {
              const D = wq(sb(n)).multiply(Wsr[n].clone().invert()); Wt[n] = R.clone().multiply(D).multiply(Ri).multiply(Wtr[n]);
              const pn = tb[n].parent.name, Pw = Wt[pn] || (pn === 'root' ? Wroot : Wtr[pn] || wq(tb[n].parent));
              q[n] = Pw.clone().invert().multiply(Wt[n]);
            }
            fr.push({ q, pp: wp(bo.pelvis).applyQuaternion(R).applyMatrix4(Mri) });
          }
          return { fr, names: order, tl: tb.thigh_l.position.clone(), tr: tb.thigh_r.position.clone(), rest: tb.pelvis.position.clone(), restQ: tb.pelvis.quaternion.clone() };
        }
        const mix = new THREE.AnimationMixer(sc); mix.clipAction(clip).play();
        const names = [...new Set(clip.tracks.filter((t) => t.name.endsWith('.quaternion')).map((t) => t.name.split('.')[0]))];
        const rq = bo.root.quaternion.clone(), rqi = rq.clone().invert(); mix.setTime(0); const r0 = bo.root.position.clone();
        const fr = [];
        for (let t = a / 24; t <= e / 24 + 1e-6; t += 1 / FPS) {
          mix.setTime(t); const q = {}; for (const n of names) q[n] = bo[n].quaternion.clone();
          const pp = bo.pelvis.position.clone().add(bo.root.position.clone().sub(r0).applyQuaternion(rqi));
          fr.push({ q, pp });
        }
        return { fr, names, tl: bo.thigh_l.position.clone(), tr: bo.thigh_r.position.clone(), rest: bo.pelvis.position.clone() };
      };
      const F = await sample(files[0], S.fall[1], S.fall[2]), U = await sample(files[1], S.up[1], S.up[2]);
      const Z = new THREE.Vector3(0, 0, 1);
      const head = (f, C) => { const l = C.tl.clone().sub(C.tr).applyQuaternion(f.q.pelvis); return Math.atan2(l.y, l.x); };
      const rot = (f, ang, piv, to) => { const qz = new THREE.Quaternion().setFromAxisAngle(Z, ang); f.q.pelvis.premultiply(qz); const d = f.pp.clone().sub(piv); d.z = 0; d.applyQuaternion(qz); f.pp.set(to.x + d.x, to.y + d.y, f.pp.z); };
      const rest = F.rest, hRest = Math.atan2(F.tl.y - F.tr.y, F.tl.x - F.tr.x);   // klid: pánev bez rotace v klidovém postoji
      { const gl0 = await load(files[0]); const bo = {}; gl0.scene.traverse((o) => { if (o.isBone) bo[o.name] = o; }); var hR = head({ q: { pelvis: F.restQ || bo.pelvis.quaternion } }, F); }
      // pád: na začátku čelem jako v klidu a na místě
      const d0 = hR - head(F.fr[0], F), p0 = F.fr[0].pp.clone();
      for (const f of F.fr) { rot(f, d0, p0, rest); if (S.fall[3]) f.pp.z = Math.min(f.pp.z, rest.z); }
      // vstávání: konec v klidovém postoji na místě hráče; rozdíl mezi koncem pádu a začátkem vstávání hra dorovná během ležení (hráč dojede po ledě)
      function angWrap(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
      const ul = U.fr[U.fr.length - 1], d2 = angWrap(hR - head(ul, U)), pe = ul.pp.clone();
      for (const f of U.fr) rot(f, d2, pe, rest);
      const fl = F.fr[F.fr.length - 1], gap = [Math.hypot(U.fr[0].pp.x - fl.pp.x, U.fr[0].pp.y - fl.pp.y), angWrap(head(U.fr[0], U) - head(fl, F))];
      const names = F.names.filter((n) => U.names.includes(n)), fr = F.fr.concat(U.fr), r4 = (x) => Math.round(x * 1e4) / 1e4;
      const bones = {}; for (const n of names) bones[n] = fr.flatMap((f) => f.q[n].toArray().map(r4));
      return { fps: FPS, nf: F.fr.length, nu: U.fr.length, bones, pp: fr.flatMap((f) => f.pp.toArray().map(r4)), gap: gap.map(r4) };
    }, [files, S, FPS, UT]);
    console.log(kind, 'pád', res[kind].nf, 'vstávání', res[kind].nu, 'snímků, kostí', Object.keys(res[kind].bones).length, 'ležení: posun a pootočení', res[kind].gap);
  }
  await b.close();
  const ff = path.join(__dirname, '..', 'models', 'falls.json');
  if (UT) { const old = JSON.parse(fs.readFileSync(ff, 'utf8')), keep = Object.keys(old.B.bones); for (const r of Object.values(res)) r.bones = Object.fromEntries(Object.entries(r.bones).filter(([n]) => keep.includes(n))); Object.assign(old, res); Object.assign(res, old); }   // jen kosti, které hra u pádů používá
  fs.writeFileSync(ff, JSON.stringify(res));
  console.log('models/falls.json', fs.statSync(path.join(__dirname, '..', 'models', 'falls.json')).size, 'B');
})();

// ---------- švihy (střela, přihrávka, bodyček, smyk): křivky trupu z klipů Uthana (models/moves.json → shot, pass) ----------
// Použití: node tools/bake_moves.js <složka s uthana-shot.glb a uthana-pass.glb> swing
// Ukládá natočení boků (hy), přetočení ramen proti bokům (tw), předklon (ln) a výšku pánve (pz) v 32 vzorcích;
// uw = vrchol nápřahu, ui = úder (ruka nejníž), s = znaménko, aby dohmat mířil vždy kladně (hra ho otočí podle držení hole).
if (process.argv[3] === 'swing') (async () => {
  const SW = { shot: ['uthana-shot', 0.4, 3.4, 1.6, 2.1, -1], pass: ['uthana-pass', 0.4, 2.6, 0.8, 1.0, 1], check: ['uthana-check', 0.8, 2.6, 1.3, 1.8, 1], stop: ['uthana-stop', 0.6, 2.0, 1.0, 1.5, -1] };   // bodyček: uw = podřep, ui = výbuch; smyk: ui = držení
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage(); await p.goto('http://127.0.0.1:47098/index.html?mute=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForFunction(() => window.GLTFLoader && window.THREE, null, { timeout: 120000 });
  const mvf = path.join(__dirname, '..', 'models', 'moves.json'), res = JSON.parse(fs.readFileSync(mvf, 'utf8'));
  for (const [name, [id, a, e, tw, ti, s]] of Object.entries(SW)) {
    const c = await p.evaluate(async ([b64, a, e]) => {
      const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const gl = await new Promise((ok, no) => new GLTFLoader().parse(u.buffer, '', ok, no)), sc = gl.scene, clip = gl.animations[0], mix = new THREE.AnimationMixer(sc); mix.clipAction(clip).play();
      const bo = {}; sc.traverse((o) => { if (o.isBone) bo[o.name] = o; }); const W = (k) => new THREE.Vector3().setFromMatrixPosition(bo[k].matrixWorld);
      const d = (x) => Math.atan2(Math.sin(x), Math.cos(x)), o = { hy: [], tw: [], ln: [], pz: [] }; let h0, F0, pz0, ln0;
      for (let i = 0; i < 32; i++) {
        mix.setTime(a + (e - a) * i / 31); sc.updateMatrixWorld(true);
        const tl = W('thigh_l'), tr = W('thigh_r'), sl = W('upperarm_l'), sr = W('upperarm_r'), pv = W('pelvis'), nk = W('neck_01');
        const hy = Math.atan2(tl.z - tr.z, tl.x - tr.x), sy = Math.atan2(sl.z - sr.z, sl.x - sr.x);
        if (h0 == null) { h0 = hy; F0 = [Math.sin(hy), -Math.cos(hy)]; pz0 = pv.y; }
        const ln = -Math.atan2((nk.x - pv.x) * F0[0] + (nk.z - pv.z) * F0[1], nk.y - pv.y); if (ln0 == null) ln0 = ln;
        o.hy.push(d(hy - h0)); o.tw.push(d(sy - hy)); o.ln.push(ln - ln0); o.pz.push(pv.y / pz0);
      }
      return o;
    }, [fs.readFileSync(path.join(dir, id + '.glb')).toString('base64'), a, e]);
    const r3 = (x) => Math.round(x * 1000) / 1000;
    res[name] = { n: 32, uw: r3((tw - a) / (e - a)), ui: r3((ti - a) / (e - a)) };
    for (const k of ['hy', 'tw', 'ln', 'pz']) res[name][k] = c[k].map((v) => r3(k === 'pz' || k === 'ln' ? v : v * s));   // předklon se neotáčí
    console.log(name, JSON.stringify({ uw: res[name].uw, ui: res[name].ui, hyMin: Math.min(...res[name].hy), hyMax: Math.max(...res[name].hy) }));
  }
  await b.close();
  fs.writeFileSync(mvf, JSON.stringify(res)); console.log('models/moves.json', fs.statSync(mvf).size, 'B');
})();

// ---------- bruslení ze skutečného videa (Cartwheel Video to Motion přes Scenario) → models/skate.json ----------
// Použití: node tools/bake_moves.js <složka s cartwheel-skate.glb> skatecap
// Jeden cyklus (levý + pravý odraz) celého těla: rotace kostí přenesené na herní kostru (rozdíl od základní pózy) a výchylka pánve.
// … skatecap cruise: ustálená jízda (cartwheel-cruise.glb) se uloží do téhož souboru pod klíč cruise
if (process.argv[3] === 'skatecap') (async () => {
  const CR = process.argv[4] === 'cruise';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto('http://127.0.0.1:47098/index.html?mute=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForFunction(() => window.GLTFLoader && window.THREE && typeof G3 !== 'undefined' && G3.base, null, { timeout: 120000 });
  const KEEP = Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'models', 'falls.json'), 'utf8')).B.bones);
  const res = await p.evaluate(async ([b64, KEEP]) => {
    const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const gl = await new Promise((ok, no) => new GLTFLoader().parse(u.buffer, '', ok, no)), sc = gl.scene, clip = gl.animations[0];
    const bo = {}; sc.traverse((o) => { if (o.isBone || o.name) bo[o.name] = bo[o.name] || o; });
    const T = G3.base.scene, tb = {}; T.updateMatrixWorld(true); T.traverse((o) => { if (o.isBone) tb[o.name] = o; });
    const wq = (o) => o.getWorldQuaternion(new THREE.Quaternion()), wp = (o) => o.getWorldPosition(new THREE.Vector3());
    const sb = (n) => bo[n] || bo[n.toLowerCase()];
    sc.updateMatrixWorld(true);
    const names = KEEP.filter((n) => tb[n] && sb(n)), Wsr = {}, Wtr = {}; for (const n of names) { Wsr[n] = wq(sb(n)); Wtr[n] = wq(tb[n]); }
    const yaw = (g) => { const l = wp(g('thigh_l')).sub(wp(g('thigh_r'))); return Math.atan2(-l.z, l.x); };
    const R = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw((n) => tb[n]) - yaw(sb)), Ri = R.clone().invert();
    const Mri = tb.root.matrixWorld.clone().invert(), Wroot = wq(tb.root), k = wp(tb.pelvis).y / wp(sb('pelvis')).y;   // měřítko podle výšky pánve
    const order = []; tb.root.traverse((o) => { if (o.isBone && names.includes(o.name)) order.push(o.name); });
    const mix = new THREE.AnimationMixer(sc); mix.clipAction(clip).play();
    const N = Math.floor(clip.duration * 30), fr = [];
    for (let i = 0; i <= N; i++) {
      mix.setTime(i / 30); sc.updateMatrixWorld(true); const Wt = {}, q = {};
      for (const n of order) { const D = wq(sb(n)).multiply(Wsr[n].clone().invert()); Wt[n] = R.clone().multiply(D).multiply(Ri).multiply(Wtr[n]); const pn = tb[n].parent.name, Pw = Wt[pn] || (pn === 'root' ? Wroot : wq(tb[n].parent)); q[n] = Pw.clone().invert().multiply(Wt[n]); }
      const pw = wp(sb('pelvis')).multiplyScalar(k).applyQuaternion(R), ft = ['foot_l', 'foot_r', 'hand_l', 'hand_r'].map((n) => wp(sb(n)).multiplyScalar(k).applyQuaternion(R).sub(pw));
      fr.push({ q, pp: pw.clone().applyMatrix4(Mri), ft });
    }
    // jeden cyklus: dvojice snímků s nejpodobnějším postojem (0,9–1,9 s), mimo úvodní základní pózu
    let best = 1e9, a = 0, e = 0; const dist = (i, j) => fr[i].ft.reduce((s, v, c) => s + v.distanceTo(fr[j].ft[c]), 0);
    for (let i = 12; i < N - 28; i++) for (let j = i + 28; j <= Math.min(N, i + 56); j++) { const d = dist(i, j); if (d < best) { best = d; a = i; e = j; } }
    // směr jízdy = posun pánve za cyklus (v prostoru kosti root, z nahoru) → natočit na směr „dopředu“ základní pózy
    const Z = new THREE.Vector3(0, 0, 1), tl = tb.thigh_l.position.clone(), tr = tb.thigh_r.position.clone(), rest = tb.pelvis.position.clone();
    const hRest = Math.atan2(tl.clone().sub(tr).applyQuaternion(tb.pelvis.quaternion).y, tl.clone().sub(tr).applyQuaternion(tb.pelvis.quaternion).x);
    const dv = fr[e].pp.clone().sub(fr[a].pp), trav = Math.atan2(dv.y, dv.x), fwdRest = hRest - Math.PI / 2;   // dopředu = 90° vpravo od osy levá–pravá kyčel
    // natočení: průměrná osa kyčlí za cyklus se srovná s osou kyčlí základní pózy (hráč pak jede rovně dopředu)
    const lat0 = (f) => { const l = tl.clone().sub(tr).applyQuaternion(f.q.pelvis); return Math.atan2(l.y, l.x); };
    let sx = 0, sy = 0; for (let i = a; i < e; i++) { sx += Math.cos(lat0(fr[i])); sy += Math.sin(lat0(fr[i])); }
    const ang = hRest - Math.atan2(sy, sx);
    const qz = new THREE.Quaternion().setFromAxisAngle(Z, ang), M = 32, out = { n: M, secs: (e - a) / 30, bones: {}, pp: [] };
    const r4 = (x) => Math.round(x * 1e4) / 1e4, spd = dv.length() / ((e - a) / 30);
    for (const n of order) out.bones[n] = [];
    for (let s = 0; s < M; s++) {
      const x = a + (e - a) * s / M, i0 = Math.floor(x), i1 = Math.min(e, i0 + 1), t = x - i0, cl = s / M > 0.85 ? (s / M - 0.85) / 0.15 : 0;   // konec cyklu se prolne do začátku
      for (const n of order) { const q = fr[i0].q[n].clone().slerp(fr[i1].q[n], t); if (cl > 0) q.slerp(fr[a].q[n], cl * 0.999); if (n === 'pelvis') q.premultiply(qz); out.bones[n].push(...q.toArray().map(r4)); }
      const pp = fr[i0].pp.clone().lerp(fr[i1].pp, t).sub(fr[a].pp).addScaledVector(dv, -s / M).applyQuaternion(qz);   // bez posunu vpřed: zůstane kolébání a výška
      const z = fr[i0].pp.z + (fr[i1].pp.z - fr[i0].pp.z) * t - (fr[e].pp.z - fr[a].pp.z) * s / M; out.pp.push(r4(pp.x), r4(pp.y), r4(z - rest.z));
    }
    return { out, info: { a, e, best: r4(best), spd: r4(spd), names: order.length, rest: rest.toArray().map(r4) } };
  }, [fs.readFileSync(path.join(dir, CR ? 'cartwheel-cruise.glb' : 'cartwheel-skate.glb')).toString('base64'), KEEP]);
  await b.close();
  const f = path.join(__dirname, '..', 'models', 'skate.json'); fs.writeFileSync(f, JSON.stringify(CR ? { ...JSON.parse(fs.readFileSync(f, 'utf8')), cruise: res.out } : { ...res.out, cruise: fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).cruise : undefined }));
  console.log(JSON.stringify(res.info), 'cyklus', res.out.secs.toFixed(2), 's →', f, fs.statSync(f).size, 'B');
})();

// ---------- ostrá zatáčka ze skutečného videa (Cartwheel) → models/skate.json, klíč turn ----------
// Použití: node tools/bake_moves.js <složka s cartwheel-turn.glb> skateturn
// Jedna držená póza z nejhlubšího místa oblouku (celé tělo) + její zrcadlový obraz pro druhý směr; s = směr nasnímané zatáčky (+1 vlevo).
if (process.argv[3] === 'skateturn') (async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto('http://127.0.0.1:47098/index.html?mute=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForFunction(() => window.GLTFLoader && window.THREE && typeof G3 !== 'undefined' && G3.base, null, { timeout: 120000 });
  const f = path.join(__dirname, '..', 'models', 'skate.json'), all = JSON.parse(fs.readFileSync(f, 'utf8')), KEEP = Object.keys(all.bones);
  const res = await p.evaluate(async ([b64, KEEP]) => {
    const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const gl = await new Promise((ok, no) => new GLTFLoader().parse(u.buffer, '', ok, no)), sc = gl.scene, clip = gl.animations[0];
    const bo = {}; sc.traverse((o) => { if (o.name) bo[o.name] = bo[o.name] || o; });
    const T = G3.base.scene, tb = {}; T.updateMatrixWorld(true); T.traverse((o) => { if (o.isBone) tb[o.name] = o; });
    const wq = (o) => o.getWorldQuaternion(new THREE.Quaternion()), wp = (o) => o.getWorldPosition(new THREE.Vector3()), sb = (n) => bo[n] || bo[n.toLowerCase()];
    sc.updateMatrixWorld(true);
    const names = KEEP.filter((n) => tb[n] && sb(n)), Wsr = {}, Wtr = {}; for (const n of names) { Wsr[n] = wq(sb(n)); Wtr[n] = wq(tb[n]); }
    const yawOf = (g) => { const l = wp(g('thigh_l')).sub(wp(g('thigh_r'))); return Math.atan2(-l.z, l.x); };
    const R = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawOf((n) => tb[n]) - yawOf(sb)), Ri = R.clone().invert();
    const Wroot = wq(tb.root), k = wp(tb.pelvis).y / wp(sb('pelvis')).y, order = []; tb.root.traverse((o) => { if (o.isBone && names.includes(o.name)) order.push(o.name); });
    const mix = new THREE.AnimationMixer(sc); mix.clipAction(clip).play();
    // nejhlubší místo oblouku (pánev nejníž) ve střední části klipu; směr zatáčky = změna natočení boků za klip
    const N = Math.floor(clip.duration * 30); let bi = 0, lo = 1e9, yaw0 = null, acc = 0, py = null;
    for (let i = 1; i <= N; i++) { mix.setTime(i / 30); sc.updateMatrixWorld(true); const y = yawOf(sb); if (py != null) acc += Math.atan2(Math.sin(y - py), Math.cos(y - py)); py = y; const h = wp(sb('pelvis')).y; if (i > N * 0.3 && i < N * 0.75 && h < lo) { lo = h; bi = i; } }
    mix.setTime(bi / 30); sc.updateMatrixWorld(true);
    const nx = wp(tb.thigh_l).sub(wp(tb.thigh_r)).setY(0).normalize();   // osa levá–pravá herní kostry: zrcadlí se podle roviny kolmé na ni
    const mir = (q) => { const v = new THREE.Vector3(q.x, q.y, q.z), d = v.dot(nx); v.multiplyScalar(-1).addScaledVector(nx, 2 * d); return new THREE.Quaternion(v.x, v.y, v.z, q.w); };
    const sw = (n) => (/_l$/.test(n) ? n.replace(/_l$/, '_r') : /_r$/.test(n) ? n.replace(/_r$/, '_l') : n);
    const Dt = {}; for (const n of order) Dt[n] = R.clone().multiply(wq(sb(n)).multiply(Wsr[n].clone().invert())).multiply(Ri);
    const tl = tb.thigh_l.position.clone(), tr = tb.thigh_r.position.clone(), restQ = tb.pelvis.quaternion, hx = (q) => { const l = tl.clone().sub(tr).applyQuaternion(q); return Math.atan2(l.y, l.x); }, hRest = hx(restQ);
    const r4 = (x) => Math.round(x * 1e4) / 1e4;
    const build = (m) => { const Wt = {}, out = {};
      for (const n of order) { Wt[n] = (m ? mir(Dt[sw(n)] || Dt[n]) : Dt[n].clone()).multiply(Wtr[n]); const pn = tb[n].parent.name, Pw = Wt[pn] || (pn === 'root' ? Wroot : wq(tb[n].parent)); const q = Pw.clone().invert().multiply(Wt[n]);
        if (n === 'pelvis') q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), hRest - hx(q)));   // čelem dopředu jako základní póza, náklon zůstane
        out[n] = q.toArray().map(r4); }
      return out; };
    return { bones: build(false), bonesM: build(true), dz: r4(lo * k - wp(tb.pelvis).y), s: acc > 0 ? 1 : -1, info: { frame: bi, of: N, yaw: r4(acc) } };
  }, [fs.readFileSync(path.join(dir, 'cartwheel-turn.glb')).toString('base64'), KEEP]);
  await b.close();
  console.log(JSON.stringify(res.info), 'směr', res.s, 'pokles pánve', res.dz); delete res.info;
  all.turn = res; fs.writeFileSync(f, JSON.stringify(all)); console.log(f, fs.statSync(f).size, 'B');
})();

// ---------- oslava „pumpování pěstí“ z klipu Uthana → models/clips.json, klíč pump ----------
// Použití: node tools/bake_moves.js <složka s uthana-pump.glb> pump
// Horní polovina těla přenesená na herní kostru (rozdíl od základní pózy), úsek 0,2–2,1 s; hra ho při oslavě opakuje.
if (process.argv[3] === 'pump') (async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto('http://127.0.0.1:47098/index.html?mute=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForFunction(() => window.GLTFLoader && window.THREE && typeof G3 !== 'undefined' && G3.base, null, { timeout: 120000 });
  const f = path.join(__dirname, '..', 'models', 'clips.json'), all = JSON.parse(fs.readFileSync(f, 'utf8')), UP = Object.keys(all.joy.bones);
  const res = await p.evaluate(async ([b64, UP, t0, t1]) => {
    const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const gl = await new Promise((ok, no) => new GLTFLoader().parse(u.buffer, '', ok, no)), sc = gl.scene, clip = gl.animations[0];
    const bo = {}; sc.traverse((o) => { if (o.name) bo[o.name] = bo[o.name] || o; });
    const T = G3.base.scene, tb = {}; T.updateMatrixWorld(true); T.traverse((o) => { if (o.isBone) tb[o.name] = o; });
    const wq = (o) => o.getWorldQuaternion(new THREE.Quaternion()), wp = (o) => o.getWorldPosition(new THREE.Vector3()), sb = (n) => bo[n] || bo[n.toLowerCase()];
    sc.updateMatrixWorld(true);
    const order = []; tb.root.traverse((o) => { if (o.isBone && sb(o.name)) order.push(o.name); });
    const Wsr = {}, Wtr = {}; for (const n of order) { Wsr[n] = wq(sb(n)); Wtr[n] = wq(tb[n]); }
    const yawOf = (g) => { const l = wp(g('thigh_l')).sub(wp(g('thigh_r'))); return Math.atan2(-l.z, l.x); };
    const R = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawOf((n) => tb[n]) - yawOf(sb)), Ri = R.clone().invert(), Wroot = wq(tb.root);
    // klidová póza zdroje má paže šikmo dolů, herní kostra vodorovně: u paží se dorovná rozdíl směru kosti v klidu (jinak by zůstaly rozpažené)
    const Cq = {}, ch = { upperarm: 'lowerarm', lowerarm: 'hand' };
    for (const sd of ['_l', '_r']) for (const k in ch) { const a = k + sd, c = ch[k] + sd, dS = wp(sb(c)).sub(wp(sb(a))).normalize().applyQuaternion(R), dT = wp(tb[c]).sub(wp(tb[a])).normalize(); Cq[a] = new THREE.Quaternion().setFromUnitVectors(dT, dS); }
    for (const sd of ['_l', '_r']) Cq['hand' + sd] = Cq['lowerarm' + sd];
    const mix = new THREE.AnimationMixer(sc); mix.clipAction(clip).play();
    const n = Math.floor((t1 - t0) * 20), bones = {}; for (const k of UP) if (order.includes(k)) bones[k] = [];
    for (let i = 0; i <= n; i++) {
      mix.setTime(t0 + i / 20); sc.updateMatrixWorld(true); const Wt = {};
      for (const k of order) { Wt[k] = R.clone().multiply(wq(sb(k)).multiply(Wsr[k].clone().invert())).multiply(Ri); if (Cq[k]) Wt[k].multiply(Cq[k]); Wt[k].multiply(Wtr[k]); if (!bones[k]) continue; const pn = tb[k].parent.name, Pw = Wt[pn] || (pn === 'root' ? Wroot : wq(tb[k].parent)); bones[k].push(...Pw.clone().invert().multiply(Wt[k]).toArray().map((v) => Math.round(v * 1000) / 1000)); }
    }
    return { dur: t1 - t0, fps: 20, bones };
  }, [fs.readFileSync(path.join(dir, 'uthana-pump.glb')).toString('base64'), UP, 0.2, 2.1]);
  await b.close();
  all.pump = res; fs.writeFileSync(f, JSON.stringify(all)); console.log('pump', res.dur.toFixed(2), 's', Object.keys(res.bones).length, 'kostí →', f, fs.statSync(f).size, 'B');
})();
