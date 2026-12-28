// Snímky hráče z prohlížeče tools/hrac.html (vývojový nástroj): řádky = okamžiky, sloupce = úhly pohledu. Server si spustí sám.
// Použití: node tools/hrac.js <výstup.png> <scéna> [úhly 0,45,90] [snímky 75,90] [ruce|telo] [další nastavení jako JSON]
// Scény: idle idlerest idlebend skate carry idlecarry sprint turn shot check stop poke faceoff fall; snímky jsou po 1/60 s; vypíše i úhly zápěstí a loktů.
// Víc scén najednou: scény oddělené čárkou a místo výstupu předpona bez .png (carry → <předpona>carry.png).
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process'), { chromium } = require('playwright');
const [out, scs = 'idle', az = '0,45,90,180', f = '75', cil = 'telo', more = '{}'] = process.argv.slice(2);
(async () => {
  const saves = fs.mkdtempSync(path.join(os.tmpdir(), 'hrac-')), port = 47600 + Math.floor(Math.random() * 300), srv = spawn('python3', ['server.py', String(port)], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, HOKEJ_SAVES: saves } });   // skutečné uložené hry nechá být
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const p = await b.newPage({ viewport: { width: 300, height: 200 } }); p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log('CON', m.text().slice(0, 300)); });
    for (let i = 0; ; i++) try { await p.goto('http://127.0.0.1:' + port + '/tools/hrac.html?mute=1#list'); break; } catch (e) { if (i > 40) throw e; await new Promise((r) => setTimeout(r, 100)); }
    await p.waitForFunction(() => window.HRAC && HRAC.ready, null, { timeout: 60000, polling: 100 });
    for (const scena of scs.split(',')) {
      const r = await p.evaluate((o) => HRAC.sheet(o), { scena, azs: az.split(',').map(Number), fs: f.split(',').map(Number), cil, el: 10, d: cil === 'ruce' ? 5.5 : 16, ...JSON.parse(more) });
      const file = out.endsWith('.png') ? out : out + scena + '.png'; fs.writeFileSync(file, Buffer.from(r.url.split(',')[1], 'base64')); console.log(file); r.inf.forEach((x, i) => console.log(' ', f.split(',')[i], JSON.stringify(x)));
    }
  } finally { await b.close(); srv.kill(); fs.rmSync(saves, { recursive: true, force: true }); }
})().catch((e) => { console.error(e.message); process.exit(1); });
