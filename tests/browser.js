#!/usr/bin/env node
'use strict';
// ---------- Test v prohlížeči: node tests/browser.js ----------
// Potřebuje Playwright s Chromiem (není součástí repa; když chybí, test se přeskočí).
// Spustí server.py, načte hru, projde obrazovky menu a odehraje zápas s náhodným ovládáním.
const { spawn } = require('child_process');
const { ROOT } = require('./lib');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { console.log('Playwright není nainstalovaný – test v prohlížeči přeskočen.'); process.exit(0); }

(async () => {
  const port = 47100 + Math.floor(Math.random() * 400);
  const saves = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'hokej-test-'));
  const srv = spawn('python3', ['server.py', String(port)], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, HOKEJ_SAVES: saves } });   // zálohy z testu nesmí přepsat skutečné
  await new Promise((r) => setTimeout(r, 1200));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = []; let fail = 0;
  const step = (name, good, info = '') => { console.log((good ? '  OK    ' : '  CHYBA ') + name + (info ? '  ' + info : '')); if (!good) fail++; };
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
    await p.addInitScript(() => {
      localStorage.setItem('hokej98', JSON.stringify({ gfx: 'low' }));
      const pad = { index: 0, id: 'Testovací ovladač', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
      window.__pad = pad; navigator.getGamepads = () => [pad];
    });
    await p.goto('http://127.0.0.1:' + port + '/index.html?mute=1');
    await p.waitForFunction(() => window.__app && G3.base, null, { timeout: 120000 });
    step('hra se načetla', true);
    // obrazovky menu se vykreslí bez chyby
    for (const scr of ['title', 'setup', 'roster', 'ctrl', 'settings', 'help', 'practice', 'ach']) {
      await p.evaluate((s) => { __app.rosterTeam = 0; __app.helpFrom = 'title'; __app.go(s); }, scr); await p.waitForTimeout(350);
    }
    const tabs = await p.evaluate(() => __app.settingsCats().length);
    for (let i = 0; i < tabs; i++) { await p.evaluate((k) => { __app.go('settings'); __app.setCat = k; }, i); await p.waitForTimeout(250); }
    await p.evaluate(() => { __app.go('career'); Career.newCareer(4); });
    for (const v of ['hub', 'table', 'cup', 'roster', 'contracts', 'market', 'stats', 'news', 'office', 'club', 'cplayers', 'cteam', 'cfin']) { await p.evaluate((q) => { Career.role = 0; Career.go(q); }, v); await p.waitForTimeout(250); }
    step('menu a kariéra se vykreslí', errs.length === 0, errs[0] || '');
    // dotyk: klepnutí na řádek menu ho vybere a potvrdí, půlka řádku mění hodnotu, krátké ťuknutí se neztratí
    const tp = await p.evaluate(async () => {
      const wait = () => new Promise((r) => setTimeout(r, 450)), out = [], z = (i) => R.zones.filter((q) => q.i === i).pop();
      const tap = (x, y) => { const d = R.cv.width / R.vw, o = { identifier: 1, clientX: (x * R.s + R.ox) / d, clientY: (y * R.s + R.oy) / d }; for (const t of ['touchstart', 'touchend']) { const e = new Event(t, { bubbles: true, cancelable: true }); e.changedTouches = [o]; R.cv.dispatchEvent(e); } };
      const s0 = Settings.data.home; __app.go('title'); await wait(); let q = z(0); tap(q.x + q.w / 2, q.y + q.h / 2); await wait(); out.push(__app.screen);
      q = z(0); tap(q.x + q.w * 0.9, q.y + q.h / 2); await wait(); out.push(Settings.data.home !== s0);
      Touch.visible = true; const b = Touch.buttons().find((k) => k.id === 'b'); tap(b.x, b.y); await wait(); out.push(__app.screen); Settings.data.home = s0; Touch.visible = false;
      __app.go('career'); Career.go('hub'); await wait(); out.push(R.zones.length > 5); return out.join(' ');
    });
    step('klepání v menu', tp === 'setup true title true' && errs.length === 0, tp + (errs[0] ? '  ' + errs[0] : ''));
    // smazaný profil prohlížeče: kariéra se vrátí ze zálohy na disku, cizí stránka do zálohy zapsat nesmí
    await p.evaluate(() => { Career.newCareer(6); Career.save(); }); await p.waitForTimeout(700);
    { const c2 = await b.newContext(), q = await c2.newPage(); await q.goto('http://127.0.0.1:' + port + '/index.html?mute=1', { timeout: 60000 }); await q.waitForFunction(() => window.__app, null, { timeout: 60000 });
      const user = await q.evaluate(() => Career.load() && Career.c.user); await c2.close();
      const evil = await fetch('http://127.0.0.1:' + port + '/api/save?key=hokej98', { method: 'POST', body: '{}', headers: { Origin: 'http://example.com' } }), junk = await (await fetch('http://127.0.0.1:' + port + '/api/save?key=hokej98-career2', { method: 'POST', body: '{"teams":[' })).json(), path = await fetch('http://127.0.0.1:' + port + '/api/save?key=../x', { method: 'POST', body: '{}' });
      step('záloha uložených dat', user === 6 && evil.status === 400 && !junk.ok && path.status === 400, [user, evil.status, junk.ok, path.status].join(' ')); }
    // zápas s náhodným ovládáním (zrychleně, mimo vykreslování)
    const res = await p.evaluate(() => {
      Input.poll(1 / 60); const d = Input.pads[0];
      __app.game = new Game({ home: 3, away: 8, humans: [{ dev: d, team: 0, assist: 0 }], ...__app.ruleCfg(), periodLen: 60 }); __app.screen = 'game';
      const g = __app.game;
      for (let i = 0; i < 60 * 1000 && g.state !== 'final'; i++) {
        if (i % 30 === 0) { for (const a of [0, 1, 2, 3]) __pad.axes[a] = Math.random() * 2 - 1; for (const k of [0, 1, 2, 3, 6]) { const on = Math.random() < 0.2; __pad.buttons[k].pressed = on; __pad.buttons[k].value = on ? 1 : 0; } }
        Input.poll(1 / 60); g.update(1 / 60); if (g.state === 'periodEnd') g.nextPeriod(); if (g.state === 'replay') g.endReplay();
      }
      return g.state + ' ' + g.teams.map((t) => t.score).join(':');
    });
    await p.waitForTimeout(800);
    step('zápas s náhodným ovládáním doběhl', res.startsWith('final') && errs.length === 0, res + (errs[0] ? '  ' + errs[0] : ''));
    // curling: zápas s náhodným ovládáním
    const cu = await p.evaluate(() => {
      const d = Input.pads[0];
      __app.sport = 'curling'; __app.game = new Curling({ home: 3, away: 8, humans: [{ dev: d, team: 0, assist: 0 }], diff: 2, ends: 2 }); __app.screen = 'game';
      const g = __app.game;
      for (let i = 0; i < 60 * 1500 && g.state !== 'final'; i++) {
        if (i % 20 === 0) { for (const a of [0, 1, 2, 3]) __pad.axes[a] = Math.random() * 2 - 1; for (const k of [0, 2, 3]) { const on = Math.random() < 0.4; __pad.buttons[k].pressed = on; __pad.buttons[k].value = on ? 1 : 0; } }
        Input.poll(1 / 60); g.update(1 / 60);
      }
      return g.state + ' ' + g.teams.map((t) => t.score).join(':');
    });
    await p.waitForTimeout(1200);
    step('curling doběhl a vykreslil se', cu.startsWith('final') && errs.length === 0, cu + (errs[0] ? '  ' + errs[0] : ''));
    await p.evaluate(() => { __app.screen = 'pause'; __app.sel = 0; }); await p.waitForTimeout(500);
    await p.evaluate(() => { __app.helpFrom = 'pause'; __app.screen = 'help'; }); await p.waitForTimeout(500);
    step('pauza a nápověda curlingu se vykreslí', errs.length === 0, errs[0] || '');
    await p.evaluate(() => { const d = Input.pads[0]; __app.sport = 'hockey'; __app.game = new Game({ home: 3, away: 8, humans: [{ dev: d, team: 0, assist: 0 }], ...__app.ruleCfg() }); __app.screen = 'game'; }); await p.waitForTimeout(600);
    await p.evaluate(() => { __app.helpFrom = 'pause'; __app.screen = 'help'; }); await p.waitForTimeout(400); await p.evaluate(() => { __app.screen = 'game'; });
    // nastavení z pauzy: vrátí se do zápasu a pravidla platí hned
    const sb = await p.evaluate(async () => { const g = __app.game; g.paused = true; __app.setFrom = 'pause'; __app.go('settings'); await new Promise((r) => setTimeout(r, 400));
      const S = Settings.data, o = S.offside; S.offside = false; __app.setBack(); const r = [__app.screen, g.cfg.offside, __app.setFrom]; S.offside = o; g.cfg.offside = o !== false; Settings.save(); g.paused = false; return r; });
    if (sb[0] !== 'game' || sb[1] !== false || sb[2]) throw new Error('nastavení z pauzy se nevrátilo do zápasu: ' + sb);
    await p.evaluate(() => { __app.statView = true; __app.statTeam = 0; }); await p.waitForTimeout(500);
    step('statistiky zápasu se vykreslí', errs.length === 0, errs[0] || '');
    // rovnováha bruslaře: těžiště nad bruslemi, nůž na ledě (ne v něm), v ostrém oblouku obě brusle na ledě
    await p.waitForFunction(() => G3.falls && G3.pheads && G3.hgeo.kit_helmet, null, { timeout: 60000 });
    const bal = await p.evaluate(() => {
      const g = __app.game = new Game({ home: 0, away: 7, humans: [], silent: true }), up = g.update.bind(g), A = g.teams[0].skaters[0], W = (q) => q.getWorldPosition(new THREE.Vector3()), res = {};
      for (let i = 0; i < 900 && g.state !== 'play'; i++) up(1 / 60);
      g.state = 'play'; g.update = () => {}; g.thinkAll = () => {}; g.checkOffside = g.checkIcing = () => {}; G3.buildModels(g);
      for (const o of g.all) if (o !== A) { o.x = -85; o.y = 30; }
      const m = G3.modelFor(A), B = m.b;
      for (const sc of ['cruise', 'turn']) {
        Object.assign(g.puck, { owner: null, held: null, x: -70, y: 35, vx: 0, vy: 0 }); Object.assign(A, { x: -60, y: 0, dir: 0, vx: 10, vy: 0, downT: 0 });
        let fwd = 0, n = 0, lo = 9, hi = 0;
        for (let i = 0; i < 150; i++) {
          const a = sc === 'turn' ? i / 60 * 2.2 : 0; A.inX = Math.cos(a); A.inY = Math.sin(a); up(1 / 60); G3.motionTime = g.time; m.pose(A, g.time); if (i < 75) continue;
          m.root.updateMatrixWorld(true); const L = W(B.LeftFoot), R = W(B.RightFoot), mn = Math.min(L.y, R.y), wl = Math.exp((mn - L.y) / 0.12), wr = Math.exp((mn - R.y) / 0.12), H = W(B.Hips), S = W(B.Spine2);
          fwd += ((H.x + S.x) / 2 - (L.x * wl + R.x * wr) / (wl + wr)) * Math.cos(A.dir) - ((H.z + S.z) / 2 - (L.z * wl + R.z * wr) / (wl + wr)) * Math.sin(A.dir); n++; lo = Math.min(lo, mn); hi = Math.max(hi, Math.abs(L.y - R.y));
        }
        res[sc] = [fwd / n, lo, hi];
      }
      return res;
    });
    step('bruslař jede v rovnováze a s bruslemi na ledě', Math.abs(bal.cruise[0]) < 0.3 && Math.abs(bal.turn[0]) < 0.4 && Math.min(bal.cruise[1], bal.turn[1]) > 0.4 && bal.turn[2] < 0.4 /* překládání: jedna noha jde těsně nad ledem */ && bal.cruise[2] < 0.7, JSON.stringify(bal));
    // hokejové zastavení: brusle rovnoběžně napříč směru jízdy, před tělem, obě na ledě
    const hs = await p.evaluate(() => {
      const g = __app.game, up = Object.getPrototypeOf(g).update.bind(g), A = g.teams[0].skaters[0], m = G3.modelFor(A), B = m.b, W = (q) => q.getWorldPosition(new THREE.Vector3()); let r = null;
      Object.assign(g.puck, { owner: null, x: -70, y: 35, vx: 0, vy: 0 }); Object.assign(A, { x: -30, y: 0, dir: 0, vx: 26, vy: 0, inY: 0, downT: 0 });
      for (let i = 0; i < 39; i++) { A.inX = i < 30 ? 1 : -1; up(1 / 60); G3.motionTime = g.time; m.pose(A, g.time); m.root.updateMatrixWorld(true); }
      const L = W(B.LeftFoot), R = W(B.RightFoot), H = W(B.Hips), across = (f, t) => { const a = W(f), b = W(t); return Math.abs(b.z - a.z) / Math.hypot(b.x - a.x, b.z - a.z); };
      return [A.braking, across(B.LeftFoot, B.LeftToeBase), across(B.RightFoot, B.RightToeBase), (L.x + R.x) / 2 - H.x, Math.abs(L.y - R.y)];
    });
    step('hokejové zastavení: brusle napříč a před tělem', hs[0] && hs[1] > 0.9 && hs[2] > 0.9 && hs[3] > 0.6 && hs[4] < 0.1, JSON.stringify(hs));
    // hlava sleduje puk (do stran nejvýš asi 70°), oči zhruba vodorovně
    const lk = await p.evaluate(() => {
      const g = __app.game, up = Object.getPrototypeOf(g).update.bind(g), A = g.teams[0].skaters[0], m = G3.modelFor(A), r = [];
      for (const [px, py] of [[0, 30], [0, -30], [40, 0]]) {
        Object.assign(A, { x: 0, y: 0, dir: 0, vx: 20, vy: 0, inX: 1, inY: 0, downT: 0 });
        for (let i = 0; i < 60; i++) { up(1 / 60); Object.assign(g.puck, { owner: null, x: A.x + px, y: py, vx: 0, vy: 0 }); G3.pkNow = g.puck; G3.motionTime = g.time; m.pose(A, g.time); m.root.updateMatrixWorld(true); }
        const v = m.hdF.clone().applyQuaternion(m.b.Head.getWorldQuaternion(new THREE.Quaternion())); r.push(Math.atan2(-v.z, v.x), Math.asin(v.y));
      }
      return r;
    });
    step('hlava se otáčí za pukem', lk[0] > 0.7 && lk[2] < -0.7 && Math.abs(lk[4]) < 0.35 && [1, 3, 5].every((i) => lk[i] > -0.6 && lk[i] < 0.3), JSON.stringify(lk.map((x) => +x.toFixed(2))));
    // golfák: ramena se natočí dozadu a protočí dopředu bez skoku, čepel vyletí k rameni a hokejka drží délku
    const sl = await p.evaluate(() => {
      const g = __app.game, up = Object.getPrototypeOf(g).update.bind(g), A = g.teams[0].skaters[0], m = G3.modelFor(A), B = m.b, W = (q) => q.getWorldPosition(new THREE.Vector3());
      Object.assign(A, { x: 20, y: -6, dir: 0, vx: 8, vy: 0, inX: 0.3, inY: 0, downT: 0 }); g.puck.owner = A; let lo = 9, hi = -9, jump = 0, top = 0, Lmin = 99, Lmax = 0, last = null;
      for (let i = 0; i < 80; i++) {
        if (i === 5) { A.winding = true; A.windT = 0; } if (A.winding && A.windT > 0.95) g.releaseShot(A);
        up(1 / 60); G3.motionTime = g.time; m.pose(A, g.time); m.root.updateMatrixWorld(true); if (i < 25) continue;
        const a = W(B.RightArm), b = W(B.LeftArm), y = angDiff(A.dir, Math.atan2(a.x - b.x, a.z - b.z)), e = m.full.matrix.elements, L = Math.hypot(e[4], e[5], e[6]) * 5; if (!isFinite(y)) return 'NaN';
        if (last != null) jump = Math.max(jump, Math.abs(y - last)); last = y; lo = Math.min(lo, y); hi = Math.max(hi, y); if (A.winding) { top = Math.max(top, e[13]); Lmin = Math.min(Lmin, L); Lmax = Math.max(Lmax, L); }
      }
      return { lo, hi, jump, top, Lmin, Lmax };
    });
    step('golfák má nápřah, protočení a stálou délku hokejky', sl.hi - sl.lo > 1.8 && sl.jump < 0.6 && sl.top > 3.5 && sl.Lmin > 4.6 && sl.Lmax < 6.2, JSON.stringify(sl));
    // držení hole a bruslení: hůl má stálou délku, obě rukavice ji svírají, čepel i brusle jsou na ledě, obě nohy se odrážejí do napnutí; při pádu hůl leží
    const gr = await p.evaluate(() => {
      const g = new Game({ home: 0, away: 1, humans: [], silent: true }), W = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), up = g.update.bind(g); for (let i = 0; i < 900 && g.state !== 'play'; i++) up(1 / 60);
      const o = { Lmin: 9, Lmax: 0, hand: 0, n: 0, air: 0, blade: 0, knL: 180, knR: 180 };
      for (const hand of [1, -1]) {
        const A = g.teams[0].skaters[0], m = G3.modelFor(A); g.state = 'play'; g.thinkAll = () => {}; g.checkIcing = g.checkOffside = () => {}; for (const q of g.all) if (q !== A) { q.x = -80; q.y = 30; }
        Object.assign(A, { hand, x: -40, y: 0, dir: 0, vx: 14, vy: 0, downT: 0 }); Object.assign(g.puck, { x: 70, y: 6, vx: 0, vy: 0, owner: null });
        for (let i = 0; i < 170; i++) {
          A.inX = 1; A.inY = 0; A.stamina = 1; up(1 / 60); G3.motionTime = g.time; G3.pkNow = g.puck; m.pose(A, g.time); m.root.updateMatrixWorld(true); if (i < 70) continue;
          const B = m.b, M = m.full.matrix, h = new THREE.Vector3().setFromMatrixPosition(M), Y = new THREE.Vector3().setFromMatrixColumn(M, 1), L = Y.length() * 5, k = m.fsc * m.hScale; Y.normalize();
          const off = (sd) => { const H = B[sd > 0 ? 'LeftHand' : 'RightHand'], v = new THREE.Vector3(sd * GRIP[0], GRIP[1], GRIP[2]).multiplyScalar(FT * k).applyQuaternion(H.getWorldQuaternion(new THREE.Quaternion()).multiply(m.hq[sd].clone().invert())).add(W(H)).sub(h); return v.addScaledVector(Y, -v.dot(Y)).length(); };
          const kn = (s) => 180 - W(B[s + 'UpLeg']).sub(W(B[s + 'Leg'])).angleTo(W(B[s + 'Foot']).sub(W(B[s + 'Leg']))) * 57.3;
          o.Lmin = Math.min(o.Lmin, L / k); o.Lmax = Math.max(o.Lmax, L / k); if (!(m.sFree > 0.02)) { o.hand += off(1) + off(-1); o.n += 2; }   /* v prudkém rozjezdu jen jednou rukou */ o.blade = Math.max(o.blade, Math.abs(h.y)); o.air = Math.max(o.air, Math.min(W(B.LeftFoot).y, W(B.RightFoot).y) / k); o.knL = Math.min(o.knL, kn('Left')); o.knR = Math.min(o.knR, kn('Right'));
        }
      }
      o.hand /= o.n; const A = g.teams[0].skaters[0], m = G3.modelFor(A); A.downT = 1.6; A.lie = 0.3; for (let i = 0; i < 40; i++) { A.downT -= 1 / 60; g.time += 1 / 60; m.pose(A, g.time); } o.lie = Math.abs(m.full.matrix.elements[5]);
      return o;
    });
    step('hráč drží hůl oběma rukama a bruslí po ledě', gr.Lmin > 4.3 && gr.Lmax < 5.3 && gr.n > 80 && gr.hand < 0.25 && gr.blade < 0.4 && gr.air < 0.62 && gr.knL < 40 && gr.knR < 40 && gr.lie < 0.15, JSON.stringify(gr));
    // kamera drží ovládaného hráče i puk v obraze, na hráče mimo záběr ukazuje šipka
    const cam = await p.evaluate(() => {
      const g = new Game({ home: 0, away: 1, humans: [{ dev: { st: {}, pressed: () => false }, team: 0, assist: 0 }], silent: true }), h = g.humans[0], q = { x: 0, y: 0, vx: 0, vy: 0 }; g.state = 'play'; h.player = g.teams[0].skaters[0];
      const see = (x, y) => { const c = G3.toScreen(x, y, 0); return !!c && c[0] > 0 && c[0] < R.W && c[1] > 0 && c[1] < R.H; };
      const at = (x, y) => { h.player.x = x; h.player.y = y; const [lx, ly, w] = R.camAim(g, q); G3.camZ = w; for (let i = 0; i < 300; i++) G3.follow(q.x + lx, q.y + ly, 1 / 60, i === 0, 0); G3.cam.updateMatrixWorld(); return [see(x, y), see(0, 0), R.edgeArrow(x, y, '#fff', 'X')]; };
      const o = { near: at(-34, 0), side: at(0, 34), far: at(-85, 0), solo: R.camAim({ state: 'play', humans: [] }, q) }; G3.camZ = null; return o;
    });
    step('kamera drží hráče i puk, šipka na hráče mimo obraz', '' + cam.near === 'true,true,false' && '' + cam.side === 'true,true,false' && '' + cam.far === 'false,true,true' && '' + cam.solo === '0,0,1', JSON.stringify(cam));
    // výkon: postavy mimo záběr se nekreslí, v záběru ano (i s tělem) a kosti prstů po vykreslení sedí na ruce
    const cul = await p.evaluate(() => {
      const g = new Game({ home: 0, away: 1, humans: [], silent: true }), sk = g.teams[0].skaters, pk = g.puck; for (let i = 0; i < 400; i++) g.update(1 / 60); g.state = 'play';
      for (const q of g.all) { q.x = -80; q.y = 20; } Object.assign(sk[0], { x: 60, y: 0, vx: 0, vy: 0 }); Object.assign(pk, { x: 62, y: 0, vx: 0, vy: 0, owner: null, held: null }); g.camSnap = true;
      for (let i = 0; i < 4; i++) R.drawGame(g, i / 60, 1 / 60);
      const a = G3.modelFor(sk[0]), b = G3.modelFor(sk[1]); let body = 0; a.root.traverse((o) => { if (o.isSkinnedMesh && o.visible) body++; });
      const w = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), tip = a.ue.index_03_l || a.ue.middle_02_l; return { on: a.root.visible, off: b.root.visible, body, hand: tip ? w(tip).distanceTo(w(a.b.LeftHand)) : -1 };
    });
    step('postavy mimo záběr se nekreslí, v záběru jsou celé', cul.on && !cul.off && cul.body > 0 && cul.hand > 0.05 && cul.hand < 1.2, JSON.stringify(cul));
    // model: stín leží mezi bruslemi i v rychlé jízdě, krk má barvu tváře a maják za brankou nestojí mezi kamerou a ledem
    const mod = await p.evaluate(() => {
      const g = new Game({ home: 0, away: 1, humans: [], silent: true }); for (let i = 0; i < 700; i++) g.update(1 / 60); g.camSnap = true; let off = 0, n = 0, bad = 0; const v = new THREE.Vector3(), w = new THREE.Vector3();
      for (let i = 0; i < 60; i++) { g.update(1 / 60); G3.camSnap = true; R.drawGame(g, i / 60, 1 / 60);
        for (const q of g.all) { const m = G3.modelFor(q); if (q.isGoalie || q.downT > 0 || !m.root.visible || !m.blob || !m.blob.visible) continue; m.root.updateMatrixWorld(true);
          v.setFromMatrixPosition(m.b.LeftFoot.matrixWorld).add(w.setFromMatrixPosition(m.b.RightFoot.matrixWorld)).multiplyScalar(0.5); w.setFromMatrixPosition(m.blob.matrixWorld); off += Math.hypot(v.x - w.x, v.z - w.z); n++; }
        for (const L of G3.gLights) if (L.box.visible && G3.cam.position.x * L.sN > RINK.HL) bad++; }
      const err = G3.r.info.programs.filter((q) => q.diagnostics && !q.diagnostics.runnable).length; return { n, off: +(off / n).toFixed(2), bad, err, skin: G3.pheads.every((h) => HEAD_SKIN[h.name]) };
    });
    // plynulost a vedení puku: brusle, ruce ani čepel mezi snímky neskáčou, hůl leží šikmo (ne svisle u boku), ruce jsou od sebe a paže nejsou složené
    const fl = await p.evaluate(() => {
      const g = new Game({ home: 0, away: 1, humans: [], silent: true }), A = g.teams[0].skaters[0], m = new HModel(G3, A), pk = g.puck, r = {}; for (let i = 0; i < 300; i++) g.update(1 / 60); g.thinkAll = () => {}; g.checkOffside = g.checkIcing = () => {}; g.state = 'play'; g.clock = 600;
      for (const [k, own] of [['skate', 0], ['carry', 1], ['turn', 0], ['carryR', 1]]) {
        A.hand = k === 'carryR' ? -1 : 1;
        for (const o of g.all) Object.assign(o, { x: -75, y: 30, vx: 0, vy: 0, inX: 0, inY: 0 }); Object.assign(A, { x: -50, y: 0, dir: 0, vx: 10, vy: 0, downT: 0 }); Object.assign(pk, { x: 60, y: 30, vx: 0, vy: 0, held: null, owner: null });
        let last = null, jump = 0, ang = 0, gap = 9, n = 0;
        for (let i = 0; i < 130; i++) {
          const a = k === 'turn' ? i / 60 * 1.6 : 0; A.inX = Math.cos(a); A.inY = Math.sin(a); if (own) pk.owner = A; g.update(1 / 60); G3.pkNow = pk; m.pose(A, g.time); m.root.updateMatrixWorld(true); if (i < 60) continue;
          const c = Math.cos(A.dir), s = Math.sin(A.dir), M = m.full.matrix.elements, q = ['LeftFoot', 'RightFoot', 'LeftHand', 'RightHand', 'Hips'].map((b) => wpos(m.b[b])).concat(new THREE.Vector3(M[12], M[13], M[14])).map((v) => [(v.x - A.x) * c - (v.z + A.y) * s, (v.x - A.x) * s + (v.z + A.y) * c, v.y]);
          if (last) q.forEach((v, j) => { jump = Math.max(jump, Math.hypot(v[0] - last[j][0], v[1] - last[j][1], v[2] - last[j][2])); }); last = q;
          ang += Math.acos(M[5] / Math.hypot(M[4], M[5], M[6])) * 57.3; n++; if (!(m.sFree > 0.02)) gap = Math.min(gap, wpos(m.b.LeftHand).distanceTo(wpos(m.b.RightHand)));
        }
        r[k] = [+jump.toFixed(2), Math.round(ang / n), +gap.toFixed(2)];
      }
      m.dispose(); return r;
    });
    step('pohyb je plynulý a hůl leží šikmo před tělem', ['skate', 'carry', 'turn', 'carryR'].every((k) => fl[k][0] < 0.45 && fl[k][1] > 38 && fl[k][1] < 66 && fl[k][2] > 0.75), JSON.stringify(fl));
    step('stín pod bruslemi, barva krku, maják nestíní led, shadery', mod.n > 50 && mod.off < 0.9 && !mod.bad && !mod.err && mod.skin, JSON.stringify(mod));
    // úchop: horní ruka před tělem (ne za zády), zápěstí ani jedné ruky není zlomené, oblečení a rukavice z tools/wear.py se nasadily
    await p.waitForFunction(() => G3.cloth && G3.grip && G3.pheads, null, { timeout: 30000, polling: 200 });
    const ws = await p.evaluate(() => {
      const g = new Game({ home: 0, away: 1, humans: [], silent: true }), q = g.teams[0].skaters[0], pk = g.puck, m = new HModel(G3, q), D = 180 / Math.PI, r = {}; for (let i = 0; i < 400; i++) g.update(1 / 60); g.thinkAll = () => {}; g.checkOffside = g.checkIcing = () => {}; g.state = 'play'; g.clock = 600;
      for (const [k, v, ix, own] of [['idle', 0, 0, 0], ['cruise', 14, 0.6, 0], ['carry', 14, 1, 1]]) {
        for (const o of g.all) Object.assign(o, { x: -75, y: 30, vx: 0, vy: 0, inX: 0, inY: 0 }); Object.assign(q, { x: -60, y: 0, dir: 0, vx: v }); Object.assign(pk, { x: 60, y: 30, vx: 0, vy: 0, held: null, owner: own ? q : null });
        const W = [], F = [];
        for (let i = 0; i < 180; i++) { q.inX = ix; g.update(1 / 60); G3.pkNow = pk; G3.motionTime = g.time; m.pose(q, g.time); if (i < 60) continue; const f = new THREE.Vector3(Math.cos(q.dir), 0, -Math.sin(q.dir));
          for (const sd of [1, -1]) { const S = sd > 0 ? 'Left' : 'Right', H = wpos(m.b[S + 'Hand']), X = new THREE.Vector3(sd, 0, 0).applyQuaternion(m.b[S + 'Hand'].getWorldQuaternion(new THREE.Quaternion()).multiply(m.hq[sd].clone().invert())); W.push(H.clone().sub(wpos(m.b[S + 'ForeArm'])).angleTo(X) * D); F.push(H.sub(wpos(m.b.Spine1)).dot(f)); } }
        W.sort((a, b) => a - b); r[k] = [+W[Math.floor(W.length * 0.9)].toFixed(0), +Math.min(...F).toFixed(2)];
      }
      m.dispose(); r.wear = m.mat.userData.uniforms.uWear.value; return r;
    });
    step('zápěstí jsou rovná a ruce před tělem', ws.wear === 1 && ['idle', 'cruise', 'carry'].every((k) => ws[k][0] < 42 && ws[k][1] > 0.2), JSON.stringify(ws));
  } catch (e) { step('test v prohlížeči', false, e.message.split('\n')[0]); }
  await b.close(); srv.kill(); require('fs').rmSync(saves, { recursive: true, force: true });
  console.log(fail ? fail + ' kroků selhalo' : 'Test v prohlížeči prošel');
  process.exit(fail ? 1 : 0);
})();
