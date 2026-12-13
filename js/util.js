'use strict';
// ---------- Pomocné funkce a geometrie kluziště ----------
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const sgn = (v) => (v < 0 ? -1 : 1);
function angDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) / 0.5; }

// ---------- Bruslařský cyklus: společný pro fyziku, animaci a záznam ----------
// Čas kroku je v radiánech, pravá a levá brusle mají fáze posunuté o půl cyklu.
// Odraz po ledě → krátké dokončení → návrat nad ledem → klouzání na nové hraně.
function skateFoot(phase, left) {
  const u = ((phase / TAU + (left ? 0.5 : 0)) % 1 + 1) % 1;
  const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  if (u < 0.34) return { ext: smooth(u / 0.34), lift: 0 };
  if (u < 0.42) return { ext: 1, lift: 0 };
  if (u < 0.72) { const k = (u - 0.42) / 0.30; return { ext: 1 - smooth(k), lift: Math.pow(Math.sin(Math.PI * k), 2) }; }
  return { ext: 0, lift: 0 };
}
// Pouze údaje pro animaci; nemění rychlost, skóre, AI ani ovládání.
// Simulace má pevný krok, takže výsledek není závislý na FPS monitoru.
function skateMotion(p, h, time) {
  const speed = Math.hypot(p.vx, p.vy), angle = speed > 1 ? Math.atan2(p.vy, p.vx) : p.dir;
  let m = p.skMotion;
  if (!m || time - m.time > 0.12 || time < m.time) m = p.skMotion = { phase: (p.stride || 0) % TAU, speed, angle, acc: 0, turn: 0, push: 0.25, back: 0, side: 0, brake: 0, drive: 0, time };
  const k = (r) => 1 - Math.exp(-h * r);
  const a = clamp((speed - m.speed) / h, -100, 100);
  const face = angDiff(p.dir, angle), input = Math.min(1, Math.hypot(p.inX || 0, p.inY || 0));
  const moving = p.downT <= 0 && speed > 0.3;
  m.acc = lerp(m.acc, moving ? a : 0, k(9));
  m.turn = lerp(m.turn, moving && speed > 4 && m.speed > 4 ? clamp(angDiff(m.angle, angle) / h, -6, 6) : 0, k(8));
  m.back = lerp(m.back, moving ? clamp((-Math.cos(face) - 0.1) / 0.55, 0, 1) : 0, k(8));
  m.side = lerp(m.side, moving && speed > 2 ? Math.sin(face) : 0, k(8));
  m.brake = lerp(m.brake, moving ? Math.max(p.braking ? 0.9 : 0, clamp((-m.acc - 25) / 40, 0, 1)) : 0, k(p.braking ? 18 : 8));
  const drive = moving ? clamp(input * 0.72 + Math.max(0, m.acc) / 55 + (p.sprint ? 0.3 : 0), 0, 1) : 0;
  m.drive = lerp(m.drive, drive, k(7));
  m.push = lerp(m.push, clamp(0.18 + 0.55 * m.drive + m.acc / 40 + (p.sprint ? 0.25 : 0), 0.12, 1.08), k(6));
  const rate = (1.7 + 0.24 * speed) * (0.32 + 0.68 * m.drive) * (1 - 0.75 * m.brake);
  if (moving) m.phase = (m.phase + h * rate * clamp(speed / 4, 0, 1)) % TAU;
  if (!Number.isFinite(m.mocapPhase)) m.mocapPhase = m.phase;
  if (moving) m.mocapPhase = (m.mocapPhase + h * mocapSkateRate(speed, m.push, m.brake)) % TAU;
  m.speed = speed; m.angle = angle; m.time = time;
  return m;
}

// Takt skutečného mocapu: vzdálenost za celý cyklus roste s rychlostí.
// Nezamykat opěrnou brusli k bodu na ledě – po hraně smí klouzat.
function mocapSkateRate(speed, push, brake) {
  const v = Math.max(0, speed || 0);
  return TAU * v / (9 + 1.15 * v) * (1 + 0.30 * clamp(push || 0, 0, 1)) * (1 - 0.7 * clamp(brake || 0, 0, 1));
}
// Omez jen příčnou složku prokluzu opěrné brusle; podélná zůstává beze změny.
// dx,dz = posun kotníku mezi snímky, fx,fz = směr nože v rovině ledu.
function skateEdgeCorrection(dx, dz, fx, fz, weight, limit) {
  const n = Math.hypot(fx, fz);
  if (n < 1e-6 || weight <= 0) return [0, 0];
  const nx = -fz / n, nz = fx / n;
  const slip = clamp(dx * nx + dz * nz, -limit, limit) * clamp(weight, 0, 1);
  return [-nx * slip, -nz * slip];
}

// Obálka zákroku brankáře: rychlý zásah, krátká výdrž a návrat do postoje.
// Čas vychází z herního záznamu, nikoli z frekvence vykreslení.
function goaliePoseWeights(saveT, kind, held) {
  const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const elapsed = clamp(0.5 - (saveT || 0), 0, 0.5);
  const k = saveT > 0 && kind ? smooth(elapsed / 0.055) * (1 - smooth((elapsed - 0.18) / 0.32)) : 0;
  return { k, butterfly: kind === 1 ? k : kind === 4 ? k * 0.8 : k * 0.22, kick: kind === 4 ? k : 0, catch: kind === 2 ? k : 0, blocker: kind === 3 ? k : 0, cover: held ? 1 : 0 };
}

// Směry kamery na ledě (vodorovně): r = doprava na obrazovce, f = nahoru/dál
const VIEW = { rx: 0, ry: -1, fx: 1, fy: 0 };

// Rozměry ve stopách (NHL): 200 x 85, rohy r=28
const RINK = {
  HL: 100, HW: 42.5, R: 28, GOAL_X: 89, BLUE_X: 25,
  NET_W: 3, NET_H: 4, NET_D: 3.4, BOARD_H: 3.5, GLASS_H: 8.5,
};

// Kontakt s mantinelem: vrací normálu (ven) a průnik, nebo null
function rinkContact(x, y, r) {
  const ax = Math.abs(x), ay = Math.abs(y);
  const cx = RINK.HL - RINK.R, cy = RINK.HW - RINK.R;
  if (ax > cx && ay > cy) {
    const dx = ax - cx, dy = ay - cy, d = Math.hypot(dx, dy);
    const lim = RINK.R - r;
    if (d > lim) return { nx: (dx / d) * sgn(x), ny: (dy / d) * sgn(y), pen: d - lim };
    return null;
  }
  let pen = 0, nx = 0, ny = 0;
  if (ax > RINK.HL - r) { pen = ax - (RINK.HL - r); nx = sgn(x); }
  if (ay > RINK.HW - r) { const p = ay - (RINK.HW - r); if (p > pen) { pen = p; nx = 0; ny = sgn(y); } }
  return pen > 0 ? { nx, ny, pen } : null;
}
function rinkHalfWidthAt(x) {
  const ax = Math.abs(x), cx = RINK.HL - RINK.R;
  if (ax <= cx) return RINK.HW;
  const d = Math.min(RINK.R, ax - cx);
  return RINK.HW - RINK.R + Math.sqrt(RINK.R * RINK.R - d * d);
}
function rinkOutline(n) {
  const pts = [], cx = RINK.HL - RINK.R, cy = RINK.HW - RINK.R, R = RINK.R;
  const corners = [[cx, cy, 0], [-cx, cy, 90], [-cx, -cy, 180], [cx, -cy, 270]];
  for (const [ox, oy, a0] of corners)
    for (let i = 0; i <= n; i++) {
      const a = ((a0 + (90 * i) / n) * Math.PI) / 180;
      pts.push([ox + R * Math.cos(a), oy + R * Math.sin(a)]);
    }
  return pts;
}

// Poloha čepele hole vůči hráči (svět. souřadnice) — sdílí hra i vykreslování
function bladeOffset(dir, hand, carry, t, wind, poke, reach = 1, stk) {
  const fx = Math.cos(dir), fy = Math.sin(dir);
  const lx = -fy, ly = fx; // levá strana hráče
  let f = 3.3, s = hand * 0.9, z = 0;
  if (carry && stk) { const k = 1 - 0.7 * Math.min(1, Math.hypot(stk[0], stk[1])); s = stk[0] * 2.4 + Math.sin(t * 11) * 0.5 * k; f = 3.0 + stk[1] * 0.9 + Math.cos(t * 5.5) * 0.25 * k; }   // puk vedený pravou páčkou: do strany / před sebe / k tělu
  else if (carry) { s += Math.sin(t * 9) * 0.75; f = 3.0 + Math.cos(t * 4.5) * 0.35; }
  if (poke > 0) f += 2.4 * Math.sin(Math.min(1, poke) * Math.PI);
  if (wind > 0) {
    const w = Math.min(1, wind);
    f = f * (1 - w) - 1.0 * w;
    s = s + hand * 1.6 * w;
    z = 4.2 * w * w;
  }
  f *= reach;
  return [fx * f + lx * s, fy * f + ly * s, z];
}

// Čepel při šťouchnutí / zvednutí hole: míří směrem a, k = fáze 1 → 0 (nejdál při 0,5) — sdílí hra i vykreslování
function pokeBlade(a, k, reach = 1) { const f = (3.3 + 2.4 * Math.sin(Math.min(1, k) * Math.PI)) * reach; return [Math.cos(a) * f, Math.sin(a) * f]; }
// Nejmenší vzdálenost bodu (px,py) od úsečky (ax,ay)-(bx,by)
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

const IS_MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent || ''));
// chybová hláška na obrazovce (aby šlo nahlásit, co se pokazilo)
function showError(msg) {
  try {
    let el = document.getElementById('err');
    if (!el) {
      el = document.createElement('div'); el.id = 'err';
      el.style.cssText = 'position:fixed;left:8px;right:8px;top:8px;z-index:99;background:rgba(120,0,0,.9);color:#fff;font:13px/1.35 monospace;padding:8px 10px;border-radius:6px;white-space:pre-wrap;pointer-events:none';
      document.body.appendChild(el);
    }
    if (el.textContent.length < 1200) el.textContent += (el.textContent ? '\n' : '') + msg;
  } catch (e) {}
}
window.addEventListener('error', (e) => showError('Chyba: ' + e.message + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : '')));
window.addEventListener('unhandledrejection', (e) => showError('Chyba: ' + (e.reason && e.reason.message || e.reason)));

const Settings = {
  data: { cam: 'top', zoom: 1, gfx: 'high', autoChange: true, penalties: true, injuries: true, zamboni: 'auto', autoUpdate: true, rumble: true, camShake: true, offside: true, icing: true, icingMode: 'touch', ot: '3v3', shootout: true, cpuAggr: 1, tactics: [1, 1, 1], tags: true, vol: 8, comm: true, replay: true, periodLen: 3, diff: 2, diffV: 2, gameSpeed: 1, assist1: 0, assist2: 0, home: 0, away: 1, fps: false },
  load() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem('hokej98') || '{}'); Object.assign(this.data, s); } catch (e) {}
    // telefon/tablet: šetrnější grafika, pokud ji hráč sám nezměnil
    if (!s.gfx && IS_MOBILE) this.data.gfx = 'low';
    // v1.28 přibyla obtížnost „Dětská“ na začátek seznamu
    if (s.diff != null && s.diffV !== 2) { this.data.diff = s.diff + 1; this.data.diffV = 2; }
  },
  save() { try { localStorage.setItem('hokej98', JSON.stringify(this.data)); } catch (e) {} },
};
