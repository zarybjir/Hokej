'use strict';
// ---------- Dotykové ovládání (mobil / tablet): virtuální páčka + tlačítka ----------
// Objeví se po prvním dotyku, zmizí po stisku gamepadu nebo klávesy.
const Touch = {
  visible: false, touches: new Map(), stick: null, lx: 0, ly: 0, held: new Set(),
  pulse: null, tapS: null,
  inMenu() { return App.screen !== 'game' || !App.game || App.game.paused; },
  // popisky podle toho, co tlačítko právě dělá; null = teď k ničemu není a neukáže se
  labels() {
    if (App.screen === 'press') return {};
    if (this.inMenu()) return { a: 'POTVRDIT', b: 'ZPĚT', x: App.screen === 'career' || App.screen === 'roster' ? '' : null, y: ['career', 'setup', 'roster'].includes(App.screen) ? (App.screen === 'setup' ? 'SOUPISKA' : '') : null, lb: ['settings', 'roster', 'career'].includes(App.screen) ? '' : null, rb: ['settings', 'roster', 'career'].includes(App.screen) ? '' : null, rt: null, start: null, back: null };
    const g = App.game;
    if (g.curl) {
      const hum = g.T.humans.length > 0, aim = hum && g.state === 'aim', pw = hum && g.state === 'power';
      return { a: aim ? 'SÍLA' : pw ? 'ODHODIT' : hum ? 'DÁL' : 'RYCHLEJI', b: pw ? 'ZPĚT' : null, x: hum && !aim && !pw ? 'ZAMETAT' : null, y: aim ? 'SMĚR' : null, lb: aim ? 'ROTACE −' : null, rb: aim ? 'ROTACE +' : null, rt: null, start: '', back: null };
    }
    const h = g.humans.find((q) => q.dev === Input.touchDev || q.dev === Input.merged), o = g.puck.owner, mine = !h || !h.player || (o ? o.team === h.team : true);
    if (g.state === 'replay' || g.state === 'intro' || g.state === 'periodEnd') return { a: 'PŘESKOČIT', b: null, x: null, y: null, lb: null, rb: null, rt: null, start: '', back: null };
    return { a: g.state === 'faceoff' ? 'BULY' : mine ? 'PŘIHR.' : 'PŘEPNI', b: mine ? 'KLIČKA' : 'ŠŤOUCH', x: mine ? 'STŘELA' : 'BODYČEK', y: mine ? 'LOB' : '', rt: 'SPRINT', lb: 'STŘÍDÁNÍ', rb: null, start: '', back: 'ZOOM' };
  },
  // tlačítka v logických souřadnicích (W se mění podle šířky displeje)
  buttons() {
    const W = R.W, H = R.H, L = this.labels(), cu = !this.inMenu() && App.game.curl;
    return [
      { id: 'a', x: W - 175, y: H - 92, r: 46, label: 'A', col: '#2fbf4a' },
      { id: 'b', x: W - 85, y: H - 172, r: 46, label: 'B', col: '#e03a3a' },
      { id: 'x', x: W - 265, y: H - 172, r: 46, label: 'X', col: '#2f7de0' },
      { id: 'y', x: W - 175, y: H - 252, r: 40, label: 'Y', col: '#e0b52f' },
      { id: 'rt', x: W - 370, y: H - 80, r: 44, label: '»', col: '#8a8f9c' },
      { id: 'lb', x: L.rb != null ? W - 160 : W - 70, y: H - 345, r: 34, label: L.rb != null ? 'LB' : '⇄', col: '#6a7080' },
      { id: 'rb', x: W - 70, y: H - 345, r: 34, label: 'RB', col: '#6a7080' },
      { id: 'start', x: W - 48, y: cu ? 310 : 150, r: 30, label: 'II', col: '#6a7080' },   // v curlingu pod výřezem domu
      { id: 'back', x: W - 118, y: 150, r: 30, label: '◎', col: '#6a7080' },
    ].filter((b) => L[b.id] != null).map((b) => ({ ...b, sub: L[b.id] }));
  },
  zoneAt(x, y) { if (!this.inMenu()) return null; for (let i = R.zones.length - 1; i >= 0; i--) { const z = R.zones[i]; if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) return z; } return null; },
  // klepnutí na řádek menu: vybere ho a potvrdí (nebo změní hodnotu podle poloviny řádku)
  doTap(x, y) {
    const z = this.zoneAt(x, y), o = App.screen === 'career' ? Career : App;
    if (!z) { if (['press', 'help', 'ach'].includes(App.screen)) this.pulse = 'a'; return; }
    if (typeof z.i === 'function') { z.i(); Sfx.stick(0.4); return; }
    o.sel = z.i; this.pulse = z.lr ? (x < z.x + z.w / 2 ? 'l' : 'r') : 'a';
  },
  init(el) {
    const opt = { passive: false };
    const toLogical = (t) => {
      const dpr = R.cv.width / R.vw;
      // v otočeném režimu: obsah je otočený o -90°, takže osy prohodíme
      const cx = R.rot ? window.innerHeight - t.clientY : t.clientX, cy = R.rot ? t.clientX : t.clientY;
      return [(cx * dpr - R.ox) / R.s, (cy * dpr - R.oy) / R.s];
    };
    const update = (e) => {
      e.preventDefault();
      this.visible = true;
      for (const t of e.changedTouches) this.touches.set(t.identifier, toLogical(t));
    };
    const start = (e) => {
      update(e);
      if (typeof Sfx !== 'undefined') { Sfx.init(); Sfx.resume(); }
      if (!this.fsTried) {
        this.fsTried = true;
        try {
          const d = document.documentElement;
          if (d.requestFullscreen && !document.fullscreenElement) d.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {});
        } catch (err) {}
      }
      for (const t of e.changedTouches) {
        const [x, y] = this.touches.get(t.identifier), hb = this.hitButton(x, y);
        if (hb) this.pulse = hb.id;   // i ťuknutí kratší než jeden snímek se započítá
        if (hb && navigator.vibrate && Settings.data.rumble !== false) { try { navigator.vibrate(8); } catch (err) {} }
        this.tapS = this.inMenu() && !hb ? { id: t.identifier, x, y, t: performance.now() } : null;
        if (!hb && x < R.W * 0.5 && !this.stick) this.stick = { id: t.identifier, ox: x, oy: y };
      }
      this.refresh();
    };
    el.addEventListener('touchstart', start, opt);
    el.addEventListener('touchmove', (e) => { update(e); this.refresh(); }, opt);
    const end = (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        const q = this.tapS, at = this.touches.get(t.identifier); if (q && at && q.id === t.identifier) { this.tapS = null; if (e.type !== 'touchcancel' && Math.hypot(at[0] - q.x, at[1] - q.y) < 24 && performance.now() - q.t < 600 && this.inMenu()) this.doTap(q.x, q.y); }
        this.touches.delete(t.identifier);
        if (this.stick && this.stick.id === t.identifier) this.stick = null;
      }
      this.refresh();
    };
    el.addEventListener('touchend', end, opt);
    el.addEventListener('touchcancel', end, opt);
    // myš (a dotyk, který systém posílá jako myš – např. Steam s šablonou „Webový prohlížeč“) = jeden prst
    let mdown = false;
    const fake = (e) => ({ changedTouches: [{ identifier: 'mouse', clientX: e.clientX, clientY: e.clientY }], preventDefault() { e.preventDefault(); } });
    el.addEventListener('mousedown', (e) => { mdown = true; start(fake(e)); });
    window.addEventListener('mousemove', (e) => { if (mdown) { update(fake(e)); this.refresh(); } });
    window.addEventListener('mouseup', (e) => { if (mdown) { mdown = false; end(fake(e)); } });
  },
  hitButton(x, y) { return this.buttons().find((b) => Math.hypot(x - b.x, y - b.y) < b.r * 1.25) || null; },
  refresh() {
    this.held.clear();
    for (const [id, [x, y]] of this.touches) {
      if (this.stick && id === this.stick.id) continue;
      const b = this.hitButton(x, y);
      if (b) this.held.add(b.id);
    }
    this.lx = 0; this.ly = 0;
    if (this.stick && this.touches.has(this.stick.id)) {
      const [x, y] = this.touches.get(this.stick.id);
      let dx = x - this.stick.ox, dy = y - this.stick.oy;
      const d = Math.hypot(dx, dy), max = 70;
      // palec vytažený daleko za okraj páčky = sprint; ještě dál se páčka posune za prstem
      const far = max * 1.75; if (d > max * 1.4 && !this.inMenu() && !App.game.curl) this.held.add('rt');
      if (d > far) { this.stick.ox = x - (dx / d) * far; this.stick.oy = y - (dy / d) * far; }
      if (d > max) { dx = (dx / d) * max; dy = (dy / d) * max; }
      const m = Math.hypot(dx, dy) / max;
      if (m > 0.15) { this.lx = (dx / max); this.ly = (dy / max); }
    }
  },
  read(s) {
    s.lx = this.lx; s.ly = this.ly;
    for (const id of this.held) s[id] = true;
    const q = this.pulse; this.pulse = null; if (q === 'l') s.lx = -1; else if (q === 'r') s.lx = 1; else if (q) s[q] = true;
    return s;
  },
  draw() {
    const ctx = R.ctx;

    ctx.save();
    // páčka
    const bx = this.stick ? this.stick.ox : 170, by = this.stick ? this.stick.oy : R.H - 190;
    ctx.globalAlpha = this.stick ? 0.55 : 0.28;
    ctx.fillStyle = '#0b1020'; ctx.strokeStyle = '#cfd8ea'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(bx, by, 78, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = this.stick ? 0.85 : 0.4;
    ctx.fillStyle = '#e8eefc';
    ctx.beginPath(); ctx.arc(bx + this.lx * 70, by + this.ly * 70, 34, 0, TAU); ctx.fill();
    if (this.held.has('rt')) { ctx.strokeStyle = '#ffd21f'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(bx, by, 86, 0, TAU); ctx.stroke(); }
    // tlačítka
    for (const b of this.buttons()) {
      const on = this.held.has(b.id);
      ctx.globalAlpha = on ? 1 : 0.72;
      ctx.fillStyle = b.col; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (on ? 0.94 : 1), 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = font(b.r > 40 ? 28 : 20);
      ctx.fillText(b.label, b.x, b.y - (b.sub && b.r > 36 ? 7 : 0));
      if (b.sub) { ctx.font = font(b.r > 40 ? 11 : 10, 'bold'); const sy = b.r > 36 ? b.y + 20 : b.y + b.r + 11; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(8,12,24,0.75)'; ctx.lineJoin = 'round'; ctx.strokeText(b.sub, b.x, sy); ctx.fillText(b.sub, b.x, sy); }
    }
    ctx.restore();
  },
};
