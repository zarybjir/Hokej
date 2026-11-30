// Krátké video animace pro kontrolu pohybu (vývojový nástroj, do hry se nepřibaluje).
// Hra se krokuje po 1/30 s, každý snímek se vyfotí a ffmpeg je složí do MP4 (a volitelně GIF).
// Použití: node tools/video.js <scéna> [výstup.mp4] [sekund]   (běží server.py na 47098, Playwright, ffmpeg)
// Scény: fall (pády dopředu/dozadu), check (bodyček), scrum (strkanice), shot (střela), skate (bruslení)
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process'), { chromium } = require('playwright');
const scene = process.argv[2] || 'fall', out = process.argv[3] || scene + '.mp4', secs = +process.argv[4] || 3, FPS = 30;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 640, height: 400 } });
  p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.addInitScript(() => { localStorage.setItem('hokej98', JSON.stringify({ gfx: 'high', zoom: 0, cam: 'top', comm: false })); });
  await p.goto('http://127.0.0.1:47098/index.html?mute=1', { timeout: 120000, waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__app && G3.base && G3.falls, null, { timeout: 120000 });
  // příprava scény: dva až čtyři hráči uprostřed pásma, ostatní daleko; kamera pevně na místo akce
  await p.evaluate((scene) => {
    const g = __app.game = new Game({ home: 0, away: 7, humans: [], silent: true }); __app.screen = 'game';
    for (let i = 0; i < 480; i++) g.update(1 / 60);
    const A = g.teams[0].skaters, B = g.teams[1].skaters, act = [A[0], B[0], A[1], B[1]];
    for (const o of g.all) if (!act.includes(o) && !o.isGoalie) { o.x = -75; o.y = 30; o.vx = o.vy = 0; }
    g.thinkAll = () => {}; g.checkOffside = () => {}; g.checkIcing = () => {}; g.clock = 600; g.refs.forEach((r) => { r.x = -60; r.y = -35; });
    const pk = g.puck; pk.owner = null; pk.held = null; pk.x = 60; pk.y = 30; pk.vx = pk.vy = 0;
    const put = (o, x, y, dir, v = 0) => Object.assign(o, { x, y, dir, vx: Math.cos(dir) * v, vy: Math.sin(dir) * v, inX: 0, inY: 0, downT: 0 });
    let cam = [30, 0], drive = () => {};
    if (scene === 'fall') { put(A[0], 26, 3, 0, 14); put(B[0], 33, -4, Math.PI / 2, 10); put(A[1], -75, 0, 0); put(B[1], -75, 5, 0); A[0].downT = 1.9; A[0].lie = 0.2; B[0].downT = 2.3; B[0].lie = -Math.PI / 2; }
    if (scene === 'check') { put(B[0], 24, 0, 0, 16); pk.owner = B[0]; put(A[0], 36, 1, Math.PI, 12); put(A[1], -75, 0, 0); put(B[1], -75, 5, 0);
      drive = (t) => { B[0].inX = 1; B[0].inY = 0; A[0].inX = (B[0].x - A[0].x); A[0].inY = (B[0].y - A[0].y); const d = Math.hypot(A[0].inX, A[0].inY) || 1; A[0].inX /= d; A[0].inY /= d; A[0].turbo = true; if (d < 6.5 && !A[0].done) { A[0].done = 1; g.startCheck(A[0]); } }; }
    if (scene === 'shot') { put(A[0], 22, -6, 0.2, 12); pk.owner = A[0]; put(B[0], -75, 0, 0); put(A[1], -75, 0, 0); put(B[1], -75, 5, 0); cam = [30, -4];
      drive = (t) => { A[0].inX = 1; A[0].inY = 0.2; if (t > 0.4 && !A[0].done) { A[0].done = 1; A[0].winding = true; A[0].windT = 0; } if (A[0].winding && A[0].windT > 0.5) g.releaseShot(A[0]); }; }
    if (scene === 'skate') { put(A[0], 10, 0, 0, 5); put(B[0], -75, 0, 0); put(A[1], -75, 0, 0); put(B[1], -75, 5, 0); drive = (t) => { A[0].inX = 1; A[0].inY = Math.sin(t * 1.5) * 0.6; A[0].turbo = t > 1; cam = [A[0].x, A[0].y]; }; }
    if (scene === 'scrum') { put(A[0], 28, 0, 0); put(B[0], 31.5, 1, Math.PI); put(A[1], 27, -5, 0); put(B[1], 31, -5.5, Math.PI); pk.x = 29.5; pk.y = -2;
      g.state = 'play'; const r = Math.random; Math.random = () => 0.99; g.whistle('ZAKRYTÝ PUK', [69, -22]); Math.random = r; g.startScrum(); g.scrum.dur = 99; }
    const mid = () => [(act[0].x + act[1].x) / 2, (act[0].y + act[1].y) / 2];   // kamera sleduje dvojici v akci (scéna skate si ji řídí sama)
    window.__v = { g, drive, cam: () => (scene === 'check' || scene === 'shot' ? (scene === 'shot' ? [Math.min(A[0].x + 4, 70), A[0].y] : mid()) : cam), t: 0, up: g.update.bind(g) }; g.update = () => {};   // hlavní smyčka hry stojí, krokuje se jen tady
    G3.zoomMul = 0.3; G3.follow = function () { const c = __v.cam(); this.cam.position.set(c[0] - 2, 12, -c[1] + 13); this.cam.lookAt(c[0], 0, -c[1]); };
  }, scene);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hokej-video-')), n = Math.round(secs * FPS);
  await p.evaluate(() => new Promise((r) => setTimeout(r, 1500)));
  for (let i = 0; i < n; i++) {
    await p.evaluate(async (FPS) => { const V = __v, g = V.g; V.drive(V.t); V.up(1 / FPS / 2); V.drive(V.t); V.up(1 / FPS / 2); V.t += 1 / FPS; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }, FPS);
    await p.screenshot({ path: path.join(dir, String(i).padStart(4, '0') + '.png') });
  }
  await b.close();
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%04d.png'), '-pix_fmt', 'yuv420p', '-vf', 'scale=640:-2', out]);
  if (process.argv[5] === 'gif') execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', out, '-vf', 'fps=15,scale=480:-1', out.replace(/\.mp4$/, '.gif')]);
  // kontaktní arch: každý 6. snímek (pro rychlou kontrolu bez přehrávače)
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', out, '-vf', `select=not(mod(n\\,6)),scale=320:-1,tile=5x${Math.ceil(n / 30)}`, '-frames:v', '1', out.replace(/\.mp4$/, '-arch.png')]);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(out, fs.statSync(out).size, 'B');
})();
