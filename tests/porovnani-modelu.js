#!/usr/bin/env node
'use strict';
// Skutečný render HModel z herního WebGL enginu, nikoli generovaná ilustrace.
// node tests/porovnani-modelu.js <složka před> <složka po> [výstup]
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const roots = process.argv.slice(2, 4).map(x => path.resolve(x));
if (roots.length !== 2) throw Error('Zadej složky obou verzí.');
const out = path.resolve(process.argv[4] || 'porovnani-modelu');
fs.mkdirSync(out, { recursive: true });
(async () => {
  console.log('Launching Chromium');
  const watchdog = setTimeout(() => { console.error('Render watchdog expired'); process.exit(1); }, 540000); watchdog.unref();
  const b = await chromium.launch({ timeout: 30000, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  console.log('Chromium launched');
  const errors = [];
  try {
    for (let i = 0; i < roots.length; i++) {
      if (process.env.HOKEJ_CAPTURE && process.env.HOKEJ_CAPTURE !== (i ? 'po' : 'pred')) continue;
      const port = 47300 + i, label = i ? 'po' : 'pred';
      const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: roots[i], stdio: 'ignore' });
      try {
        console.log(label, 'opening page');
        const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
        p.on('pageerror', e => { console.error(label, e.message); errors.push(label + ': ' + e.message); });
        p.setDefaultTimeout(30000);
        p.on('console', m => { if (m.type() === 'error' && /shader|WebGLProgram/i.test(m.text())) errors.push(label + ': ' + m.text()); });
        await p.addInitScript(() => { if (location.protocol === 'http:') { window.requestAnimationFrame = () => 0; window.cancelAnimationFrame = () => {}; try { localStorage.setItem('hokej98', JSON.stringify({ gfx: 'medium', autoUpdate: false })); } catch (e) { console.warn(e.message); } } });
        p.on('requestfailed', r => console.error(label, 'request failed', r.url(), r.failure()?.errorText));
        p.on('response', r => { if (r.status() >= 400) console.error(label, 'HTTP', r.status(), r.url()); });
        p.on('console', m => { if (m.type() === 'error' || m.text().startsWith('assets ')) console.log(label, m.text()); });
        const url = 'http://127.0.0.1:' + port + '/index.html?mute=1';
        for (let j = 0; j < 40; j++) { try { const response = await p.goto(url, {waitUntil:'domcontentloaded', timeout:5000}); if (!response || !response.ok()) throw Error('HTTP '+response?.status()); break; } catch (e) { if (j === 39) throw e; await new Promise(r => setTimeout(r, 250)); } }
        console.log(label, 'waiting for engine');
        await p.waitForFunction(() => window.__app && typeof G3 !== 'undefined' && G3.r, null, { timeout: 240000, polling: 500 });
        console.log(label, 'engine initialized');
        // Poll from Node; avoid competing with the game's continuous render loop.
        let ready = false;
        for (let attempt = 0; attempt < 120; attempt++) {
          const assets = await p.evaluate(() => { const h = G3.hgeo || {}; return {base: !!G3.base, skate: !!G3.skcap, boot: !!h.skBoot, heads: !!G3.pheads, helmet: !!h.kit_helmet, stick: !!h.kit_pstick}; });
          console.log(label, 'assets', JSON.stringify(assets));
          if (Object.values(assets).every(Boolean)) { ready = true; break; }
          await new Promise(r => setTimeout(r, 1000));
        }
        if (!ready) throw Error(label + ': required model assets unavailable');
        for (const [name, speed] of [['postoj',0], ['jizda',16], ['sprint',26]]) {
          console.log(label, name, 'render start');
          const result = await p.evaluate(({speed}) => {
            Math.random = mulberry32(1234);
            const g = new Game({home: 3, away: 8, humans: [], silent: true});
            G3.setSport('hockey'); G3.buildModels(g);
            const player = g.teams[0].skaters[0];
            Object.assign(player, {x: 0, y: 0, dir: 0, vx: speed, vy: 0, spdN: speed, downT: 0, carry: false, foTake: false, foReady: false, windT: 0, winding: false, pokeA: 0, turbo: speed > 20, sprint: speed > 20, stride: 0});
            G3.pkNow = {x: 60, y: 20, z: 0};
            const m = G3.modelFor(player);
            if (!(m instanceof HModel)) throw Error('Použit náhradní model místo HModel');
            m.phase = 0.4; m.setVisible(true);
            for (let k = 0; k <= 60; k++) { player.x = (k - 60) * speed / 60; player.stride = k * speed / 200; m.pose(player, k / 60); }
            const cam = new THREE.PerspectiveCamera(33, 1280/800, 0.2, 1500);
            cam.position.set(12, 6, 14); cam.lookAt(0.35, 2.8, 0);
            G3.r.setPixelRatio(1); G3.r.setSize(1280,800,false);
            G3.r.render(G3.scene, cam);
            const data = G3.r.domElement.toDataURL('image/png');
            if (!data.startsWith('data:image/png;base64,')) throw Error('WebGL nevrátil PNG');
            return {png: data.split(',')[1], name: player.name, speed, mocap: m.sCap || 0};
          }, {speed});
          if (speed && result.mocap <= 0.02) throw Error('Pohyb z videa se nepoužil: '+name);
          fs.writeFileSync(path.join(out, label+'-'+name+'.png'), Buffer.from(result.png,'base64'));
          console.log(label, name, result.name, 'mocap', result.mocap);
        }
        await p.close();
      } finally { srv.kill(); }
    }
    if (errors.length) throw Error(errors.join('\n'));
  } finally { await b.close(); clearTimeout(watchdog); }
})().catch(e => { console.error(e); process.exitCode = 1; });
