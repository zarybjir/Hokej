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
    // modely a pohyb podle 2.38: bruslení hraje nasnímaný cyklus z videa a nikde nevznikne neplatná poloha
    await p.waitForFunction(() => G3.falls && G3.pheads && G3.hgeo.kit_helmet && G3.skcap && G3.grip, null, { timeout: 60000 });
    const sk = await p.evaluate(() => {
      const g = new Game({ home: 0, away: 1, humans: [], silent: true }), A = g.teams[0].skaters[0], m = new HModel(G3, A); for (let i = 0; i < 300; i++) g.update(1 / 60);
      g.state = 'play'; g.thinkAll = () => {}; g.checkOffside = g.checkIcing = () => {}; for (const o of g.all) if (o !== A) { o.x = -80; o.y = 30; } Object.assign(A, { x: -50, y: 0, dir: 0, vx: 14, vy: 0, downT: 0 }); Object.assign(g.puck, { x: 60, y: 30, vx: 0, vy: 0, owner: null, held: null });
      let bad = 0; for (let i = 0; i < 120; i++) { A.inX = 1; A.inY = 0; g.update(1 / 60); G3.pkNow = g.puck; m.pose(A, g.time); for (const k of ['LeftFoot', 'RightFoot', 'LeftHand', 'RightHand', 'Head']) if (!isFinite(wpos(m.b[k]).lengthSq())) bad++; }
      const r = { cap: +(m.sCap || 0).toFixed(2), bad }; m.dispose(); return r;
    });
    step('bruslení hraje nasnímaný cyklus', sk.cap > 0.5 && !sk.bad, JSON.stringify(sk));
    // hůl a brusle: hůl drží délku, obě dlaně jsou na násadě (na její skutečné délce, ne jen v jejím směru) a natočené podél ní, čepel neskáče, brusle neklesnou pod led (ani v zatáčce, s pukem, při střele a brzdění); při střele hráč vykročí (step) a nadloktí je delší než předloktí jako u člověka (arm)
    const hs = await p.evaluate(() => {
      const g = new Game({ home: 0, away: 1, humans: [], silent: true }), A = g.teams[0].skaters[0], pk = g.puck, r = {}; for (let i = 0; i < 300; i++) g.update(1 / 60);
      g.thinkAll = () => {}; g.checkOffside = g.checkIcing = () => {}; g.state = 'play'; g.clock = 600;
      for (const k of ['idle', 'skate', 'carry', 'carryR', 'turn', 'shot', 'stop', 'check']) {
        A.hand = k === 'carryR' ? -1 : 1; const m = new HModel(G3, A); if (k === 'idle') m.rest = 0; const L = [9, 0], ft = [9, 0], hd = []; let last = null, jump = 0, ax = [], hip = -9, gap = 9, cross = 0, step = 0, free = 0, lw = null, wj = 0, wb = 0, over = -1, mz = [];
        for (const o of g.all) Object.assign(o, { x: -75, y: 30, vx: 0, vy: 0, inX: 0, inY: 0 }); Object.assign(A, { x: -50, y: 0, dir: 0, vx: k === 'idle' ? 0 : 14, vy: 0, downT: 0, winding: false }); Object.assign(pk, { x: 60, y: 30, vx: 0, vy: 0, held: null, owner: null });
        for (let i = 0; i < 130; i++) {
          const a = k === 'turn' ? i / 60 * 1.6 : 0; A.inX = k === 'idle' ? 0 : k === 'stop' && i > 70 ? -1 : Math.cos(a); A.inY = k === 'idle' ? 0 : Math.sin(a); if (/carry/.test(k) || (k === 'shot' && i < 50)) pk.owner = A;
          if (k === 'shot' && i === 45) { A.winding = true; A.windT = 0; } if (k === 'shot' && A.winding && A.windT > 0.5) g.releaseShot(A);
          if (k === 'check' && i >= 60) A.checkT = Math.max(0, 0.4 - (i - 60) / 60);
          g.update(1 / 60); G3.pkNow = pk; m.pose(A, g.time); if (i < 40) continue; m.root.updateMatrixWorld(true);
          const M = m.full.matrix.elements, h = new THREE.Vector3(0, 0, 0.13).applyMatrix4(m.full.matrix), Y = new THREE.Vector3(0.065, 4.5, 0.13).applyMatrix4(m.full.matrix).sub(h).divideScalar(4.5), M4 = Y.length(), l = M4 * 5 / m.fsc; Y.normalize(); L[0] = Math.min(L[0], l); L[1] = Math.max(L[1], l);
          const W = ['Left', 'Right'].map((b) => { const w = wpos(m.b[b + 'Hand']); wb = Math.max(wb, w.clone().sub(wpos(m.b[b + 'ForeArm'])).angleTo(wpos(m.b[b + 'HandMiddle1']).sub(w))); return w.sub(new THREE.Vector3(A.x, 0, -A.y)); }); mz.push(W[0].distanceTo(W[1]) / m.fsc); if (lw) W.forEach((w, j) => { wj = Math.max(wj, w.distanceTo(lw[j])); }); lw = W;
          const y = Math.min(wpos(m.b.LeftFoot).y, wpos(m.b.RightFoot).y) / m.fsc; ft[0] = Math.min(ft[0], y); ft[1] = Math.max(ft[1], y);
          for (const s of [1, -1]) if (!(m.sFree > 0.02) || s === -A.hand) {
            const H = m.b[s > 0 ? 'LeftHand' : 'RightHand'], q = H.getWorldQuaternion(new THREE.Quaternion()).multiply(m.hq[s].clone().invert()), d = new THREE.Vector3(s * GRIP[0], GRIP[1], GRIP[2]).multiplyScalar(m.root.scale.x).applyQuaternion(q).add(wpos(H)).sub(h);
            if (s === A.hand && k !== 'shot') over = Math.max(over, new THREE.Vector3(s, 0, 0).applyQuaternion(q).y);   // spodní ruka drží hůl seshora: prsty míří dolů
            hd.push(d.addScaledVector(Y, -clamp(d.dot(Y), 0, M4 * 5)).length()); ax.push(Math.acos(Math.min(1, Math.abs(new THREE.Vector3(0, 0, 1).applyQuaternion(q).dot(Y)))));
          }
          if (/idle|carry|turn/.test(k)) {   // horní ruka před tělem, ne venku u boku („hip lock“); hip = jak daleko je do strany od středu boků, gap = jak daleko před nimi
            const d = wpos(m.b[A.hand > 0 ? 'RightHand' : 'LeftHand']).sub(wpos(m.b.Hips)), c = Math.cos(A.dir), n = Math.sin(A.dir); hip = Math.max(hip, (d.x * n + d.z * c) * A.hand); gap = Math.min(gap, d.x * c - d.z * n);
          }
          const q = h.clone().sub(new THREE.Vector3(A.x, 0, -A.y)); if (last) jump = Math.max(jump, q.distanceTo(last)); last = q;
          step = Math.max(step, Math.hypot(wpos(m.b.LeftFoot).x - wpos(m.b.RightFoot).x, wpos(m.b.LeftFoot).z - wpos(m.b.RightFoot).z) / m.fsc);
          if (/skate|check/.test(k) && i === 72) free = m.sFree || 0;
          if (A.braking) cross = Math.max(cross, (m.sStop || 0));
        }
        // při běžné jízdě a bodyčeku drží hůl obě ruce (jednou rukou jen ve sprintu) a otevřená ruka postavy pod rukavicí není vidět
        const both = !/skate|check/.test(k) || free < 0.05, bare = m.mat.userData.uniforms.uGrip.value;
        hd.sort((x, y) => x - y); ax.sort((x, y) => x - y); r[k] = { over: +over.toFixed(2), both, bare, step: +step.toFixed(2), arm: +(m.L.upper / m.L.fore).toFixed(2), hip: +hip.toFixed(2), gap: +gap.toFixed(2), grip: Math.round(ax[Math.floor(ax.length * 0.9)] * 57.3), L: L.map((x) => +x.toFixed(2)), ft: ft.map((x) => +x.toFixed(2)), hand: hd.length ? +hd[Math.floor(hd.length * 0.9)].toFixed(2) : 0, jump: +jump.toFixed(2), stop: +cross.toFixed(2), wrist: Math.round(wb * 57.3), hj: +wj.toFixed(2), mez: +mz.sort((x, y) => x - y)[mz.length >> 1].toFixed(2) }; m.dispose();
      }
      return r;
    });
    // mez = rozestup rukou na holi (stopy): na fotkách asi 28 % výšky postavy; s pukem smí být horní ruka víc do strany (jako na fotce), ale před tělem (gap)
    for (const k in hs) step('hůl a brusle: ' + k, hs[k].L[1] - hs[k].L[0] < 0.8 && hs[k].ft[1] - hs[k].ft[0] < 0.06 && hs[k].hand < 0.15 && hs[k].grip < 35 && hs[k].hip < (/carry/.test(k) ? 1.4 : 1) && hs[k].mez > 1.4 && hs[k].gap > 0.7 && hs[k].jump < 1.3 && hs[k].wrist < (k === 'shot' ? 60 : 45) && hs[k].hj < 0.45 && (k !== 'stop' || hs[k].stop > 0.8) && (k !== 'shot' || hs[k].step > 2) && hs[k].arm > 1.1 && hs[k].both && hs[k].bare === 1 && hs[k].over < -0.4, JSON.stringify(hs[k]));
    // stojící hráč: narovnaný, čepel nad ledem, spodní paže natažená; občas hůl napříč na stehnech (1) nebo opřená o nohy v předklonu (2); při rozjezdu nic necukne a hůl se vrátí na led
    const sd = await p.evaluate(() => {
      const r = [], pk = { x: 90, y: 30, z: 0 };
      for (const hand of [1, -1]) for (const rest of [0, 1, 2]) {
        const g = new Game({ home: 0, away: 1, humans: [], silent: true }); for (let i = 0; i < 300; i++) g.update(1 / 60);
        const A = g.teams[0].skaters[0]; A.hand = hand; const m = new HModel(G3, A); m.rest = rest; let last = null, jump = 0, o = null, t = g.time;
        for (let i = 0; i < 260; i++) {
          const v = i < 150 ? 0 : Math.min(16, (i - 150) / 4); Object.assign(A, { x: (A.x0 = i ? A.x0 + v / 60 : 0), y: 0, dir: 0, vx: v, vy: 0, spdN: v, carry: false, downT: 0, braking: false, foReady: false, foTake: false, winding: false, windT: 0, pokeA: 0, shotFT: 0, passFT: 0, checkT: 0, battleT: 0, stagT: 0, scrum: null, foSwipe: 0 }); G3.pkNow = pk; m.pose(A, t += 1 / 60); m.root.updateMatrixWorld(true);
          const h = new THREE.Vector3(0, 0, 0.13).applyMatrix4(m.full.matrix), c = new THREE.Vector3(A.x, 0, -A.y), Q = [h, wpos(m.b.LeftHand), wpos(m.b.RightHand)].map((x) => x.sub(c)); if (last && i > 100) Q.forEach((q, j) => { jump = Math.max(jump, q.distanceTo(last[j])); }); last = Q;
          if (i === 149) { const S = hand > 0 ? 'Left' : 'Right', a = wpos(m.b[S + 'Arm']), e = wpos(m.b[S + 'ForeArm']), w = wpos(m.b[S + 'Hand']), n = wpos(m.b.Neck).sub(wpos(m.b.Hips)); o = { hand, rest, loket: Math.round(a.sub(e).angleTo(w.sub(e)) * 57.3), trup: Math.round(n.angleTo(new THREE.Vector3(0, 1, 0)) * 57.3), cepel: +h.y.toFixed(2) }; }
        }
        o.jump = +jump.toFixed(2); o.led = +last[0].y.toFixed(2); r.push(o); m.dispose();
      }
      return r;
    });
    step('stojící hráč', sd.every((o) => (o.rest === 2 ? o.trup > 25 && o.trup < 60 && o.loket > 95 : o.trup < 15 && o.loket > 155) && o.cepel > 0.7 && o.jump < 0.7 && o.led < 0.4), JSON.stringify(sd));
    // před vhozením stojí obránce narovnaný s holí nad ledem, centr je skloněný; po vhození se sehne i obránce
    const fo = await p.evaluate(() => {
      const g = new Game({ home: 0, away: 1, humans: [], silent: true }); for (let i = 0; i < 4000 && g.state !== 'faceoff'; i++) g.update(1 / 60);
      const o = {}, Q = ['C', 'LD'].map((r) => { const A = g.teams[0].skaters.find((q) => q.role === r), m = new HModel(G3, A); m.rest = 0; return [r, A, m]; }), tr = (m) => Math.round(wpos(m.b.Neck).sub(wpos(m.b.Hips)).angleTo(new THREE.Vector3(0, 1, 0)) * 57.3);
      const pk = { x: g.puck.x, y: g.puck.y, z: 4.5, drop: false }; for (const [r, A, m] of Q) { A.spdN = 0; pk.drop = false; for (let i = 0; i < 120; i++) { if (i === 60) pk.drop = true; G3.pkNow = pk; m.pose(A, g.time + i / 60); m.root.updateMatrixWorld(true); if (i === 59 || i === 119) (o[r] = o[r] || []).push(tr(m)); } m.dispose(); }
      return [g.state, o];
    });
    step('postoj při čekání na buly', fo[0] === 'faceoff' && fo[1].LD[0] < 15 && fo[1].LD[1] > fo[1].LD[0] + 8 && fo[1].C[0] > 25, JSON.stringify(fo));
    // hlava se otáčí za pukem do obou stran
    const lk = await p.evaluate(() => { const g = new Game({ home: 0, away: 1, humans: [], silent: true }), A = g.teams[0].skaters[0], m = new HModel(G3, A), r = []; for (let i = 0; i < 300; i++) g.update(1 / 60);
      for (const y of [15, -15]) { for (let i = 0; i < 60; i++) { Object.assign(A, { x: 0, y: 0, dir: 0, vx: 0, vy: 0, spdN: 0, carry: false, downT: 0 }); G3.pkNow = { x: 5, y, z: 0 }; m.pose(A, g.time + i / 60); } const v = m.hdF.clone().applyQuaternion(m.b.Head.getWorldQuaternion(new THREE.Quaternion())); r.push(+Math.atan2(-v.z, v.x).toFixed(2)); } m.dispose(); return r; });
    step('hlava se otáčí za pukem', lk[0] > 0.7 && lk[1] < -0.7, JSON.stringify(lk));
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
      const g = new Game({ home: 0, away: 1, humans: [], silent: true }), pk = g.puck; for (let i = 0; i < 400; i++) g.update(1 / 60); g.state = 'play';
      const sk = g.teams[0].skaters;   // až po rozehrání: mezitím se mohlo střídat
      for (const q of g.all) { q.x = -80; q.y = 20; } Object.assign(sk[0], { x: 60, y: 0, vx: 0, vy: 0 }); Object.assign(pk, { x: 62, y: 0, vx: 0, vy: 0, owner: null, held: null }); g.camSnap = true;
      for (let i = 0; i < 4; i++) R.drawGame(g, i / 60, 1 / 60);
      const a = G3.modelFor(sk[0]), b = G3.modelFor(sk[1]); let body = 0; a.root.traverse((o) => { if (o.isSkinnedMesh && o.visible) body++; });
      const w = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), tip = a.ue.index_03_l || a.ue.middle_02_l; return { on: a.root.visible, off: b.root.visible, body, hand: tip ? w(tip).distanceTo(w(a.b.LeftHand)) : -1 };
    });
    step('postavy mimo záběr se nekreslí, v záběru jsou celé', cul.on && !cul.off && cul.body > 0 && cul.hand > 0.05 && cul.hand < 1.2, JSON.stringify(cul));
    // maják za brankou nestojí mezi kamerou a ledem
    const mod = await p.evaluate(() => {
      const g = new Game({ home: 0, away: 1, humans: [], silent: true }); for (let i = 0; i < 700; i++) g.update(1 / 60); g.camSnap = true; let bad = 0;
      for (let i = 0; i < 60; i++) { g.update(1 / 60); G3.camSnap = true; R.drawGame(g, i / 60, 1 / 60);
        for (const L of G3.gLights) if (L.box.visible && G3.cam.position.x * L.sN > RINK.HL) bad++; }
      const err = G3.r.info.programs.filter((q) => q.diagnostics && !q.diagnostics.runnable).length; return { bad, err };
    });
    step('maják nestíní led, shadery', !mod.bad && !mod.err, JSON.stringify(mod));
  } catch (e) { step('test v prohlížeči', false, e.message.split('\n')[0]); }
  await b.close(); srv.kill(); require('fs').rmSync(saves, { recursive: true, force: true });
  console.log(fail ? fail + ' kroků selhalo' : 'Test v prohlížeči prošel');
  process.exit(fail ? 1 : 0);
})();
