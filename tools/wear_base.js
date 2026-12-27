// Síť základní postavy (po prepBase) pro simulaci oblečení: node tools/wear_base.js <pracovní složka>   (běží server.py na 47098, Playwright)
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage();
  await p.goto('http://127.0.0.1:47098/index.html?mute=1', { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => window.__app && G3.base, null, { timeout: 60000 });
  const d = await p.evaluate(() => { const sc = G3.base.scene, o = { meshes: [] }; prepBase(sc); sc.updateMatrixWorld(true);
    sc.traverse((m) => { if (!m.isSkinnedMesh) return; const a = m.geometry.attributes, B = m.skeleton.bones; o.meshes.push({ name: m.name, pos: [...a.position.array], si: [...a.skinIndex.array], sw: Array.from({ length: a.skinWeight.count * 4 }, (_, i) => a.skinWeight.getComponent(i >> 2, i & 3)), idx: [...m.geometry.index.array], bones: B.map((x) => x.name), parent: B.map((x) => x.parent && x.parent.name), jw: B.map((x) => x.matrixWorld.toArray()) }); });
    return o; });
  fs.writeFileSync(path.join(process.argv[2], 'base.json'), JSON.stringify(d)); await b.close();
})();
