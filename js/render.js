'use strict';
// ---------- 2D vrstva: HUD, menu a popisky nad 3D scénou ----------
const FONT = '"Barlow Condensed","Inter","Segoe UI","Noto Sans","DejaVu Sans",system-ui,sans-serif';
const ACC = '#2fd4ff';   // zvýrazňující barva menu (ledová modrá)
// zúžené sportovní písmo je užší, proto o něco větší; načte se předem (plátno si o písmo samo neřekne)
// drobné texty (pod 15) jsou zvětšené, ať se dají přečíst na osmipalcovém handheldu
const font = (sz, st = '800') => `${st} ${Math.round(sz >= 15 ? sz * 1.16 : 10 + sz * 0.5)}px ${FONT}`;
try { for (const w of [600, 700, 800]) document.fonts.load(w + ' 20px "Barlow Condensed"', 'Ač'); } catch (e) {}

const R = {
  W: 1280, H: 800, cx: 640,
  init(canvas) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());
  },
  resize() {
    if (!this.cv) return;
    // telefon na výšku: hru vykreslíme otočenou o 90°, stačí otočit telefon (i když se prohlížeč neotočí)
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    this.rot = mobile && window.innerHeight > window.innerWidth;
    this.vw = this.rot ? window.innerHeight : window.innerWidth; this.vh = this.rot ? window.innerWidth : window.innerHeight;
    for (const c of document.querySelectorAll('canvas')) {
      if (this.rot) Object.assign(c.style, { width: this.vw + 'px', height: this.vh + 'px', transformOrigin: '0 0', transform: `translateY(${this.vw}px) rotate(-90deg)` });
      else Object.assign(c.style, { width: '', height: '', transformOrigin: '', transform: '' });
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(320, Math.floor(this.vw * dpr)), h = Math.max(200, Math.floor(this.vh * dpr));
    this.cv.width = w; this.cv.height = h;
    let s = h / 800, W = w / s;
    if (W < 1280) { s = w / 1280; W = 1280; }
    this.s = s; this.W = W; this.ox = 0; this.oy = (h - 800 * s) / 2; this.cx = W / 2;
    if (typeof G3 !== 'undefined' && G3.r) G3.resize();
  },
  begin() {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    ctx.setTransform(this.s, 0, 0, this.s, this.ox, this.oy);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, this.W, this.H); ctx.clip();
  },
  end() { this.ctx.restore(); },
  // převod z pixelů WebGL plátna (0..1) do logických souřadnic HUD
  fromNdc(nx, ny) { return [((nx + 1) / 2 * this.cv.width - this.ox) / this.s, ((1 - ny) / 2 * this.cv.height - this.oy) / this.s]; },
  setPreset() { G3.setView(); },
  updateCam(tx, dt, snap, shake, ty = 0) { G3.follow(tx, ty, dt, snap, Settings.data.camShake === false ? 0 : shake); },
  drawWorld(g, players, pk, t, dt, opts = {}) {
    G3.punch = g ? g.punch || 0 : 0;
    G3.render(g, players, pk, t, dt, opts.refs);
    const ctx = this.ctx;
    // stopa za rychlým pukem
    const tr = this.trail || (this.trail = []), sp = Math.hypot(pk.vx || 0, pk.vy || 0);
    if (g && opts.rings && sp > 50 && !g.puck.owner) { const q = G3.toScreen(pk.x, pk.y, (pk.z || 0) + 0.1); if (q) tr.push([q[0], q[1], 1]); } else if (tr.length) tr.shift();
    if (tr.length > 14) tr.shift();
    for (let i = 1; i < tr.length; i++) { const a = i / tr.length; ctx.strokeStyle = `rgba(255,255,255,${0.5 * a})`; ctx.lineWidth = 1 + 3 * a; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(tr[i - 1][0], tr[i - 1][1]); ctx.lineTo(tr[i][0], tr[i][1]); ctx.stroke(); }
    // ukazatel síly střely nad hráčem, který napřahuje (plný = příklep naplno)
    if (g && opts.rings) for (const h of g.humans) {
      const p = h.player; if (!p || !p.winding || p.windT < 0.12) continue;
      const q = G3.toScreen(p.x, p.y, 9.5); if (!q) continue;
      const k = clamp((p.windT - 0.22) / 0.75, 0, 1), w = 64, full = k >= 1;
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(q[0] - w / 2 - 2, q[1] - 6, w + 4, 11);
      ctx.fillStyle = full ? (Math.floor(t * 12) % 2 ? '#fff' : '#ff5a3c') : k > 0.6 ? '#ffb02e' : '#7dff8a'; ctx.fillRect(q[0] - w / 2, q[1] - 4, w * (p.windT < 0.22 ? 0.06 : 0.06 + 0.94 * k), 7);
    }
    // tvůj hráč mimo obraz = šipka na okraji; s pukem na holi se označí spoluhráč, kterému by šla přihrávka
    if (g && opts.rings && g.state === 'play' && !g.practice) for (const h of g.humans) {
      const p = h.player; if (!p || p.inBox) continue;
      this.edgeArrow(p.x, p.y, h.color, p.name.toUpperCase());
      const m = g.puck.owner === p ? g.choosePassTarget(p, p.inX, p.inY) : null;
      if (m && !this.edgeArrow(m.x, m.y, '#ffffff', '#' + m.num)) {
        const c = G3.toScreen(m.x, m.y, 0), e = G3.toScreen(m.x + VIEW.rx * 2.6, m.y + VIEW.ry * 2.6, 0);
        if (c && e && Settings.data.tags !== false) { const r = Math.abs(e[0] - c[0]); ctx.beginPath(); ctx.ellipse(c[0], c[1], r, r * 0.62, 0, 0, TAU); ctx.lineWidth = 2.5; ctx.setLineDash([7, 6]); ctx.strokeStyle = h.color; ctx.globalAlpha = 0.75; ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; }
      }
    }
    // jmenovka nad hráčem s pukem
    // jméno ovládaného hráče pod jeho kolečkem
    if (g && opts.rings && Settings.data.tags !== false && g.humans) for (const h of g.humans) {
      const p = h.player; if (!p || p.inBox) continue;
      const k = g.sport === 'football' ? 0.66 : 1, q = G3.toScreen(p.x - VIEW.fx * 4.1 * k, p.y - VIEW.fy * 4.1 * k, 0); if (!q) continue;
      ctx.font = 'italic 800 15px "Barlow Condensed", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const txt = p.name.toUpperCase(); ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.strokeText(txt, q[0], q[1]); ctx.fillStyle = '#14171d'; ctx.fillText(txt, q[0], q[1]);
      // co se hráči právě povedlo nebo stalo (2,5 s)
      const na = p.note && p.noteT != null ? g.time - p.noteT : 9;
      if (na < 2.5) { ctx.globalAlpha = clamp(na / 0.15, 0, 1) * clamp((2.5 - na) / 0.4, 0, 1); ctx.font = 'italic 900 17px "Barlow Condensed", Arial, sans-serif'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,16,4,0.85)'; ctx.strokeText(p.note, q[0], q[1] + 17); ctx.fillStyle = '#ffb820'; ctx.fillText(p.note, q[0], q[1] + 17); ctx.globalAlpha = 1; }
    }
    const o = g && opts.rings && g.puck.owner && g.puck.owner.ctrl < 0 ? g.puck.owner : null;   // jmenovka nad hlavou jen u hráčů počítače
    if (o && Settings.data.tags !== false) {
      const sp = G3.toScreen(o.x, o.y, 7.8);
      if (sp) {
        const txt = '#' + o.num + ' ' + o.name, w = LED.width(txt, 2) + 30;
        LED.panel(ctx, sp[0] - w / 2, sp[1] - 26, w, 24, 2, 0.8);
        this.chip(o.team, sp[0] - w / 2 + 6, sp[1] - 21, 14);
        LED.text(ctx, txt, sp[0] - w / 2 + 22, sp[1] - 14, 2);
      }
    }
    if (g) for (const pp of g.pops) {
      const s = G3.toScreen(pp.x, pp.y, 8 + pp.t * 4);
      if (!s) continue;
      ctx.globalAlpha = clamp(1.6 - pp.t, 0, 1);
      const w = LED.width(pp.text, 3) + 20;
      LED.panel(ctx, s[0] - w / 2, s[1] - 17, w, 34, 3, 0.75);
      LED.text(ctx, pp.text, s[0], s[1] + 1, 3, { align: 'center', color: pp.color === '#fff' ? LED.WHITE : pp.color });
      ctx.globalAlpha = 1;
    }
    if (G3.toast && G3.toast.t > 0) {
      ctx.globalAlpha = clamp(G3.toast.t, 0, 1);
      const w = LED.width(G3.toast.text, 3) + 36;
      LED.panel(ctx, this.W / 2 - w / 2, 86, w, 42, 3);
      LED.text(ctx, G3.toast.text, this.W / 2, 108, 3, { align: 'center' });
      ctx.globalAlpha = 1;
      G3.toast.t -= dt;
    }
  },
  // ---------- curling: vlastní pohled a ukazatele ----------
  drawCurling(g, t, dt) {
    const ctx = this.ctx, C = CURL, [A, B] = g.teams, hum = g.T.humans.length > 0;
    this.updateCam(g.puck.x, dt, g.camSnap, g.shake, g.puck.y); g.camSnap = false; g.shake = Math.max(0, g.shake - dt * 2);
    this.drawWorld(g, g.all, g.puck, g.time, dt, { refs: [] });
    // míření: předpokládaná dráha a koště skipa
    if (g.state === 'aim' || g.state === 'power') {
      const pts = g.aimPath().map(([x, y]) => G3.toScreen(x, y, 0.05)).filter(Boolean);
      ctx.strokeStyle = 'rgba(255,210,31,0.8)'; ctx.lineWidth = 3; ctx.setLineDash([10, 8]); ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke(); ctx.setLineDash([]);
      const q = G3.toScreen(C.TEE, g.aim.y, 0.05);
      if (q) { ctx.strokeStyle = '#ffd21f'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(q[0], q[1], 13 + Math.sin(t * 6) * 2, 0, TAU); ctx.stroke(); }
    }
    if (g.state !== 'final' && g.state !== 'intro') this.houseMap(g, hum);
    // tabule: skóre po endech, kdo má poslední kámen (●), zbývající kameny
    const P = 3, x = 16, y = 12, n = Math.max(g.ends, A.byEnd.length + (g.state === 'final' ? 0 : 1)), cw = 30, w = 150 + n * cw + 70;
    LED.panel(ctx, x, y, w, 88, P);
    LED.text(ctx, g.state === 'final' ? 'KONEC' : 'END ' + g.end + '/' + Math.max(g.ends, g.end), x + 12, y + 14, 2, { color: '#9fe3ff' });
    for (let k = 0; k < n; k++) LED.text(ctx, String(k + 1), x + 150 + k * cw + cw / 2, y + 14, 2, { align: 'center', color: '#8a93a6' });
    g.teams.forEach((T, i) => {
      const yy = y + 40 + i * 28;
      this.chip(T, x + 10, yy - 9, 18); LED.text(ctx, T.def.abbr, x + 28, yy, P);
      if (g.teams[g.hammer] === T && g.state !== 'final') LED.text(ctx, '●', x + 122, yy, 2, { color: '#ffd21f' });
      for (let k = 0; k < T.byEnd.length; k++) LED.text(ctx, String(T.byEnd[k]), x + 150 + k * cw + cw / 2, yy, P, { align: 'center' });
      LED.text(ctx, String(T.score), x + w - 14, yy, P, { align: 'right', color: '#ffd21f' });
    });
    if (g.state !== 'final') g.teams.forEach((T, i) => {
      const used = g.stones.filter((s) => s.team === T).length, yy = y + 104 + i * 22;
      for (let k = 0; k < 8; k++) { ctx.beginPath(); ctx.arc(x + 14 + k * 20, yy, 7, 0, TAU); if (k < 8 - used) { ctx.fillStyle = T.jersey; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.5; ctx.stroke(); } else { ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1.5; ctx.stroke(); } }
    });
    if (g.state !== 'final' && g.state !== 'endScore') { const r = g.countEnd(), tx = r.team ? 'BODUJE ' + r.team.def.abbr + ' +' + r.pts : 'DŮM PRÁZDNÝ'; LED.panel(ctx, x, y + 142, LED.width(tx, 2.5) + 24, 30, 2.5); LED.text(ctx, tx, x + 12, y + 157, 2.5, { color: r.team ? '#ffd21f' : '#8a93a6' }); }
    // kdo hraje a co dělat
    const who = g.T.def.abbr + (hum ? '' : ' (POČÍTAČ)');
    let tip = '';
    if (g.state === 'aim') tip = hum ? (g.T.humans.length > 1 ? 'HÁZÍ HRÁČ ' + (g.T.humans[(g.n >> 1) % g.T.humans.length].idx + 1) + '   ' : '') + 'PÁČKA = MÍŘENÍ   Y = SMĚR ' + (g.aim.spin > 0 ? '◄' : '►') + '   LB/RB = ROTACE ' + Math.round(Math.abs(g.aim.spin) * 2) + '/' + stoneMaxSpin(g.T.stone) + '   A = SÍLA' : 'HRAJE ' + who + '   (DRŽ A = ZRYCHLIT)';
    else if (g.state === 'power') tip = 'A = ODHODIT   B = ZPĚT K MÍŘENÍ';
    else if (g.state === 'slide' || g.state === 'run') tip = hum ? (g.sweep ? 'ZAMETÁŠ!' : 'DRŽ X = ZAMETAT (AŽ K ZELENÉ TEČCE)') : 'HRAJE ' + who + '   (DRŽ A = ZRYCHLIT)';
    if (tip) { const tw = LED.width(tip, 2.5) + 30; LED.panel(ctx, this.W / 2 - tw / 2, this.H - 48, tw, 36, 2.5); LED.text(ctx, tip, this.W / 2, this.H - 30, 2.5, { align: 'center', color: g.sweep ? '#7dff8a' : '#ffd21f' }); }
    // ukazatel síly: stráž / do domu / vyražení
    if (g.state === 'power') {
      const mw = 420, mx = this.W / 2 - mw / 2, my = this.H - 110;
      LED.panel(ctx, mx - 12, my - 30, mw + 24, 62, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(mx, my, mw, 16);
      ctx.fillStyle = 'rgba(125,255,138,0.45)'; ctx.fillRect(mx + mw * (g.wDraw - 0.035), my, mw * 0.07, 16);
      ctx.fillStyle = '#ffd21f'; ctx.fillRect(mx + mw * g.meter - 3, my - 5, 6, 26);
      LED.text(ctx, 'STRÁŽ', mx + mw * 0.1, my - 16, 2, { align: 'center', color: '#aeb6c8' }); LED.text(ctx, 'DO DOMU', mx + mw * g.wDraw, my - 16, 2, { align: 'center', color: '#7dff8a' }); LED.text(ctx, 'VYRAŽENÍ', mx + mw * 0.75, my - 16, 2, { align: 'center', color: '#ff8a6a' });
    }
    const big = (title, sub, extra) => { const bw = 640; LED.panel(ctx, this.W / 2 - bw / 2, 250, bw, extra ? 190 : 130, 4, 0.94); LED.text(ctx, title, this.W / 2, 292, 5, { align: 'center' }); LED.text(ctx, sub, this.W / 2, 342, 3, { align: 'center', color: '#ffd21f' }); if (extra && Math.floor(t * 1.5) % 2 === 0) LED.text(ctx, extra, this.W / 2, 404, 2.5, { align: 'center', color: '#9fe3ff' }); };
    if (g.msg) big(g.msg.text, g.msg.sub);
    if (g.state === 'endScore') { const r = g.lastEnd; big('KONEC ' + g.end + '. ENDU', r.team ? r.team.def.city.toUpperCase() + ' +' + r.pts : 'BEZ BODU', 'A - POKRAČOVAT'); }
    if (g.state === 'final') big('KONEC ZÁPASU', 'VÍTĚZ: ' + g.winner.def.city.toUpperCase() + '  ' + A.score + ':' + B.score, 'A - ZPĚT DO MENU');
    if (Settings.data.fps) LED.text(ctx, Math.round(App.fps) + ' FPS', this.W - 12, 18, 2, { align: 'right', color: '#7dff8a' });
  },
  // výřez domu shora: kameny ve hře a u tvého kamene v pohybu místo, kde zastaví sám (bílý kruh) a kam ho nejdál dovede zametání (zelený)
  houseMap(g, hum) {
    const ctx = this.ctx, C = CURL, k = Touch.visible ? 9.5 : 11, w = C.HW * 2 * k, x0 = C.TEE - 16, h = (C.BACK - x0 + 1) * k, X = this.W - w - 22, Y = 16, at = (x, y) => [X + w / 2 - y * k, Y + (C.BACK + 0.5 - x) * k];
    const dot = (x, y, r, fill, line, lw) => { const q = at(x, y); ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, TAU); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (line) { ctx.strokeStyle = line; ctx.lineWidth = lw || 2; ctx.stroke(); } };
    LED.panel(ctx, X - 6, Y - 6, w + 12, h + 12, 3);
    ctx.save(); ctx.beginPath(); ctx.rect(X, Y, w, h); ctx.clip(); ctx.fillStyle = '#e6eef8'; ctx.fillRect(X, Y, w, h);
    dot(C.TEE, 0, C.HOUSE * k, '#2f6fc4'); dot(C.TEE, 0, 4 * k, '#f4f8fd'); dot(C.TEE, 0, 2 * k, '#d23a34'); dot(C.TEE, 0, 0.6 * k, '#f4f8fd');
    ctx.fillStyle = 'rgba(20,30,50,0.45)'; ctx.fillRect(X + w / 2 - 0.5, Y, 1, h); ctx.fillRect(X, at(C.TEE, 0)[1] - 0.5, w, 1); ctx.fillRect(X, at(C.BACK, 0)[1] - 0.5, w, 1);
    for (const s of g.stones) if (!s.out) { dot(s.x, s.y, 7, s.team.jersey, '#10141d', 3); dot(s.x, s.y, 7, null, '#fff', 1); }
    const c = g.cur;
    if (g.state === 'aim' || g.state === 'power') dot(C.TEE, g.aim.y, 8, null, '#ffb400', 3);
    else if (hum && c && !c.out && !c.hit && (g.state === 'run' ? c.moving : g.state === 'slide')) {
      const from = g.state === 'run' ? c : { x: C.HOG1, y: 0, vx: Math.cos(g.ang) * g.v0, vy: Math.sin(g.ang) * g.v0 }, end = (sw) => curlPath(from.x, from.y, from.vx, from.vy, c.spin, sw, null, null, c.grip), a = end(false), b = end(true);
      // místo dojezdu mimo výřez se přichytí k jeho okraji
      const px = (x) => clamp(x, x0 + 0.3, C.BACK), qa = at(px(a.x), a.y), qb = at(px(b.x), b.y);
      ctx.strokeStyle = '#14a04a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(...qa); ctx.lineTo(...qb); ctx.stroke(); dot(px(b.x), b.y, 6, '#14a04a', '#fff', 1.5);
      dot(px(a.x), a.y, 9, null, '#10141d', 6); dot(px(a.x), a.y, 9, null, '#fff', 3);
    }
    ctx.restore();
  },
  // kam kamera míří vůči puku: kousek dopředu po směru puku a k ovládanému hráči, aby zůstal v obraze (puk z obrazu nevyjede); wide = o kolik odjede, když je hráč daleko
  camAim(g, pk) {
    // bráníš nájezd: kamera drží střelce i tvého brankáře najednou, zblízka zase přijede
    const so = g.shootout; if (g.state === 'shootout' && so && so.phase === 'run' && so.def.humans.length && !so.shootTeam.humans.length) { const d = so.shootTeam.dir * RINK.GOAL_X - pk.x; const f = clamp((Math.abs(d) - 45) / 40, 0, 1); return [d * (0.5 - 0.3 * f), -pk.y * 0.5, 0.92 + clamp((Math.abs(d) - 25) / 65, 0, 1) * 0.5]; }
    if (g.state !== 'play') return [0, 0, 1];
    let lx = clamp(pk.vx || 0, -30, 30) * 0.3, ly = 0, far = 0, n = 0, sx = 0, sy = 0;
    for (const h of g.humans || []) { const p = h.player; if (!p || p.inBox) continue; const dx = p.x - pk.x, dy = p.y - pk.y; sx += dx; sy += dy; n++; far = Math.max(far, Math.hypot(dx, dy)); }
    if (n) { lx = clamp(lx + clamp(sx / n * 0.42, -16, 16), -16, 16); ly = clamp(sy / n * 0.42, -14, 14); }
    return [lx, ly, 1 + clamp((far - 24) / 70, 0, 0.32)];
  },
  // šipka na okraji obrazu k hráči, který je mimo záběr; vrací true, když ji nakreslila
  edgeArrow(x, y, color, txt) {
    const ctx = this.ctx, q = G3.toScreen(x, y, 3), m = 34, W = this.W, H = this.H;
    if (q && q[0] > 6 && q[0] < W - 6 && q[1] > 6 && q[1] < H - 6) return false;
    const cx = G3.camT.x, cy = G3.camT.y, dx = (x - cx) * VIEW.rx + (y - cy) * VIEW.ry, dy = -((x - cx) * VIEW.fx + (y - cy) * VIEW.fy), l = Math.hypot(dx, dy) || 1;
    const k = Math.min((W / 2 - m) / Math.max(1e-3, Math.abs(dx / l)), (H / 2 - m) / Math.max(1e-3, Math.abs(dy / l))), a = Math.atan2(dy, dx);
    // rohy s tabulí a energií se obejdou
    let ax = W / 2 + dx / l * k, ay = H / 2 + dy / l * k; if (ay < 150 && ax < 560) ay = 175; if (ay > H - 120 && ax < 360) ax = 380; if (ay > H - 70 && Math.abs(ax - W / 2) < 200) ay = H - 80;
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(a);
    ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-10, -14); ctx.lineTo(-4, 0); ctx.lineTo(-10, 14); ctx.closePath();
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(10,14,24,0.8)'; ctx.stroke(); ctx.fillStyle = color; ctx.fill(); ctx.restore();
    ctx.font = 'italic 800 15px "Barlow Condensed", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    const tx = clamp(ax - Math.cos(a) * 34, 50, W - 50), ty = ay - Math.sin(a) * 30; ctx.strokeText(txt, tx, ty); ctx.fillStyle = '#14171d'; ctx.fillText(txt, tx, ty);
    return true;
  },
  // záznam se přehrává zpomaleně: polohy mezi uloženými snímky se dopočítají, jinak by pohyb cukal (asi 20 poloh za sekundu)
  replayFrame(r) {
    const F = r.frames, i = Math.min(F.length - 1, Math.floor(r.f)), A = F[i], B = F[i + 1], k = r.f - i;
    if (!B || !(k > 0.01)) return A;
    const mix = (a, b) => {
      if (!b || b.ref !== a.ref || Math.hypot(b.x - a.x, b.y - a.y) > 4) return a;
      const o = { ...a };
      for (const q of ['x', 'y', 'spdN', 'vx', 'vy', 'antL', 'antZ', 'ant', 'saveL', 'saveZ', 'trk', 'near', 'reach']) if (typeof a[q] === 'number' && typeof b[q] === 'number') o[q] = lerp(a[q], b[q], k);
      for (const q of ['stride', 'windT', 'shotFT', 'hitFT', 'passFT', 'celebT', 'downT', 'saveT', 'foSwipe', 'pokeA', 'checkT', 'blockT']) if (typeof a[q] === 'number' && Math.abs(b[q] - a[q]) < 0.3) o[q] = lerp(a[q], b[q], k);   // skok = nový děj, ten se neprolíná
      o.dir = a.dir + angDiff(a.dir, b.dir) * k;
      if (a.pkOff && b.pkOff) o.pkOff = [lerp(a.pkOff[0], b.pkOff[0], k), lerp(a.pkOff[1], b.pkOff[1], k)];
      if (a.skMotion && b.skMotion) { const m = o.skMotion = { ...a.skMotion }; for (const q in m) m[q] = q === 'phase' || q === 'angle' ? m[q] + angDiff(m[q], b.skMotion[q]) * k : lerp(m[q], b.skMotion[q], k); }
      return o;
    };
    const near = Math.hypot(B.px - A.px, B.py - A.py) < 6 && A.held === B.held, c = near ? k : 0;
    return { px: lerp(A.px, B.px, c), py: lerp(A.py, B.py, c), pz: lerp(A.pz, B.pz, c), held: A.held, pl: A.pl.map((p, j) => mix(p, B.pl[j] && B.pl[j].ref === p.ref ? B.pl[j] : B.pl.find((q) => q.ref === p.ref))), refs: (A.refs || []).map((p, j) => mix(p, (B.refs || [])[j])) };
  },
  drawGame(g, t, dt) {
    if (g.curl) return this.drawCurling(g, t, dt);
    let players = g.penalties.length ? g.all.concat(g.boxPlayers()) : g.all, pk = g.puck, refs = g.refs;
    if (g.state === 'replay' && g.replay) {
      const fr = this.replayFrame(g.replay);
      players = fr.pl; pk = { x: fr.px, y: fr.py, z: fr.pz, vx: 0, vy: 0, held: fr.held || null };
      refs = fr.refs || [];
      const last = g.replay.frames[g.replay.frames.length - 1];
      G3.rcam = g.replay.pass ? { kind: g.replay.cam, s: last.px >= 0 ? 1 : -1 } : null;
    } else G3.rcam = null;
    const [lead, ly, wide] = this.camAim(g, pk);
    G3.tour = null;
    if (g.state === 'zamboni' && g.zam) { players = []; refs = []; this.updateCam(g.zam.x + Math.cos(g.zam.dir) * 6, dt, false, 0, g.zam.y); }
    else {
      // dynamická kamera (hokej): při buly a přerušení blízko, v pásmu u branky blíž, ve středním pásmu a při brejku dál
      G3.camZ = g.sport !== 'hockey' || Settings.data.dynCam === false ? null : g.state === 'faceoff' || g.state === 'stop' || g.state === 'intro' ? 0.74 : g.state === 'goal' ? 0.8 : g.state === 'play' ? (Math.abs(pk.x) > RINK.BLUE_X ? 0.86 : 1.0) * wide : g.state === 'shootout' && wide !== 1 ? wide : 0.92;
      G3.tour = (g.tourOn && g.state === 'intro') || g.state === 'periodEnd' ? g.stateT + (g.state === 'periodEnd' ? 9 * g.period : 0) : null;
      // po gólu kamera přejede z puku v síti na slavícího střelce
      const gs = g.state === 'goal' && g.stateT > 0.9 && g.goals.length ? g.goals[g.goals.length - 1].scorer : null;
      if (gs) this.updateCam(gs.x, dt, false, g.shake, gs.y); else this.updateCam(pk.x + lead, dt, g.camSnap, g.shake, pk.y + ly);
    }
    g.camSnap = false;
    if (g.sport === 'polo') refs = [];   // rozhodčí vodního póla stojí na břehu
    this.drawWorld(g, players, pk, g.time, dt, { rings: g.state !== 'replay', refs });
    this.drawHUD(g, t);
  },

  // ---------- menu prvky (chrom) ----------
  clockStr(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); },
  panel(x, y, w, h, a = 0.78) {
    // plochá zaoblená karta s jemným okrajem
    // skleněná karta: tmavý základ, světlejší horní hrana
    const ctx = this.ctx, r = Math.min(12, h / 4), g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, `rgba(34,48,84,${a * 0.78})`); g.addColorStop(1, `rgba(12,18,36,${a * 0.82})`);
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(150,190,255,0.16)'; ctx.lineWidth = 1; ctx.stroke();
  },
  // pozadí menu: tmavá aréna s reflektory, obrysem kluziště a poletujícími krystalky ledu
  menuBg(t) {
    const ctx = this.ctx, W = this.W, H = this.H;
    let g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0b1730'); g.addColorStop(0.55, '#081022'); g.addColorStop(1, '#04070f');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const glow = (x, y, r, col) => { const q = ctx.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, col); q.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = q; ctx.fillRect(x - r, y - r, r * 2, r * 2); };
    glow(W * 0.78 + Math.sin(t * 0.13) * 60, H * 0.42 + Math.cos(t * 0.11) * 30, 620, 'rgba(40,120,255,0.30)');
    glow(W * 0.12 + Math.cos(t * 0.09) * 50, H * 0.05, 520, 'rgba(47,212,255,0.16)');
    glow(W * 0.55, H * 1.1, 560, 'rgba(255,60,90,0.10)');
    // obrys kluziště v perspektivě (jen náznak)
    ctx.save(); ctx.translate(W * 0.74, H * 0.62); ctx.transform(1, 0, -0.35, 0.42, 0, 0); ctx.rotate(-0.12 + Math.sin(t * 0.05) * 0.02);
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(140,190,255,0.10)';
    ctx.beginPath(); ctx.roundRect(-620, -300, 1240, 600, 170); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 105, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,70,90,0.13)'; ctx.beginPath(); ctx.moveTo(0, -300); ctx.lineTo(0, 300); ctx.stroke();
    ctx.strokeStyle = 'rgba(60,140,255,0.16)'; for (const x of [-170, 170]) { ctx.beginPath(); ctx.moveTo(x, -300); ctx.lineTo(x, 300); ctx.stroke(); }
    ctx.restore();
    // fotografie haly jako podklad (gfx/menu-bg.jpg); vlevo ztmavená, ať je text menu čitelný. Bez ní zůstane kreslené pozadí.
    if (!this.bgImg) { this.bgImg = new Image(); this.bgImg.src = 'gfx/menu-bg.jpg'; }
    if (this.bgImg.complete && this.bgImg.naturalWidth) {
      const im = this.bgImg, k = Math.max(W / im.naturalWidth, H / im.naturalHeight) * 1.04, dw = im.naturalWidth * k, dh = im.naturalHeight * k;
      ctx.drawImage(im, (W - dw) / 2 + Math.sin(t * 0.07) * 12, (H - dh) / 2 + Math.cos(t * 0.05) * 6, dw, dh);
      const sh = ctx.createLinearGradient(0, 0, W, 0); sh.addColorStop(0, 'rgba(3,7,16,0.78)'); sh.addColorStop(0.5, 'rgba(3,7,16,0.4)'); sh.addColorStop(1, 'rgba(3,7,16,0.2)');
      ctx.fillStyle = sh; ctx.fillRect(0, 0, W, H);
    }
    // kužely reflektorů
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const x = W * (0.18 + i * 0.24), sw = Math.sin(t * 0.21 + i * 1.7) * 0.16, q = ctx.createLinearGradient(x, -40, x + sw * 600, H * 0.9);
      q.addColorStop(0, 'rgba(150,200,255,0.11)'); q.addColorStop(1, 'rgba(150,200,255,0)');
      ctx.fillStyle = q; ctx.beginPath(); ctx.moveTo(x - 14, -40); ctx.lineTo(x + 14, -40); ctx.lineTo(x + sw * 700 + 170, H); ctx.lineTo(x + sw * 700 - 170, H); ctx.fill();
    }
    // krystalky ledu
    for (let i = 0; i < 46; i++) {
      const a = i * 127.1, sp = 6 + (i % 7) * 3, x = ((a * 7.3 + t * sp) % (W + 40)) - 20, y = H - ((a * 3.7 + t * sp * 0.6) % (H + 40)) + 20;
      const tw = 0.25 + 0.75 * Math.abs(Math.sin(t * (0.6 + (i % 5) * 0.2) + i));
      ctx.fillStyle = `rgba(190,225,255,${0.10 + 0.30 * tw})`; ctx.beginPath(); ctx.arc(x, y, 0.8 + (i % 3) * 0.7, 0, TAU); ctx.fill();
    }
    ctx.restore();
    g = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.55)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  },
  // zvýraznění vybrané položky: světlejší výplň a barevný proužek vlevo
  // místa v menu, na která jde klepnout: i = číslo položky (nebo funkce), lr = levá/pravá půlka mění hodnotu
  zones: [],
  tap(i, x, y, w, h, lr) { this.zones.push({ i, x, y, w, h, lr }); },
  sel(x, y, w, h) {
    const ctx = this.ctx, r = Math.min(12, h / 4);
    const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, 'rgba(47,212,255,0.34)'); g.addColorStop(1, 'rgba(47,212,255,0.04)');
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(47,212,255,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.roundRect(x + 5, y + 6, 4, h - 12, 2); ctx.fillStyle = ACC; ctx.fill();
  },
  chromeText(txt, x, y, size, col1 = '#ffffff', col2 = '#9fb4d8', align = 'center') {
    const ctx = this.ctx;
    // plochý nadpis: bílá, nebo zvýrazňující barva (col2, když není výchozí šedomodrá), měkký stín
    ctx.save(); ctx.font = font(size); ctx.textAlign = align; ctx.textBaseline = 'middle';
    try { ctx.letterSpacing = size >= 28 ? (size * 0.03).toFixed(1) + 'px' : '0px'; } catch (e) {}
    ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = size / 3; ctx.shadowOffsetY = 2;
    ctx.fillStyle = ['#9fb4d8', '#8fa4c8', '#9fc4ff'].includes(col2) ? col1 : col2;
    if (size >= 30) { ctx.translate(x, y); ctx.transform(1, 0, -0.1, 1, 0, 0); ctx.fillText(txt, 0, 0); }   // nadpisy lehce skloněné
    else ctx.fillText(txt, x, y);
    ctx.restore();
  },

  // ---------- HUD: bílý LED displej ----------
  chip(T, x, y, h) {
    const ctx = this.ctx;
    ctx.fillStyle = T.jersey; ctx.fillRect(x, y, 7, h);
    ctx.fillStyle = T.stripe; ctx.fillRect(x + 7, y, 3, h);
  },
  drawHUD(g, t) {
    const ctx = this.ctx, [A, B] = g.teams, p = 3;
    if (g.state === 'replay') return this.drawReplayHUD(g, t);
    // výsledková tabule (rozměry podle LED textu)
    const P = 3.5, x = 16, y = 12, H = 50, cy = y + H / 2, W2 = LED.width('00', P);
    const pos = []; let cx = x + 12;
    for (const T of [A, B]) { pos.push([T, cx]); cx += 16 + LED.width(T.def.abbr, P) + 14 + W2 + 34; }
    const sep = cx - 8, perX = cx + 6, clockR = perX + LED.width('PP', P) + 22 + LED.width('00:00', P);
    LED.panel(ctx, x, y, clockR + 14 - x, H, P);
    for (const [T, px] of pos) {
      this.chip(T, px, y + 11, H - 22);
      if (T.mom > 0.05) { ctx.fillStyle = T.mom >= 0.7 ? '#ff7a3c' : '#2fd4ff'; ctx.fillRect(px + 16, y + H - 8, 74 * T.mom, 3); }   // momentum
      const ax = px + 16; LED.text(ctx, T.def.abbr, ax, cy, P);
      LED.text(ctx, T.score, ax + LED.width(T.def.abbr, P) + 14 + W2, cy, P, { align: 'right', color: '#ffd21f' });
    }
    ctx.fillStyle = 'rgba(150,155,170,0.4)'; ctx.fillRect(sep, y + 9, 2, H - 18);
    LED.text(ctx, g.perLabel || (g.period > 3 ? 'PP' : g.period + '.'), perX, cy, P);
    const low = g.clock < 30 && g.state === 'play';
    LED.text(ctx, this.clockStr(g.clock), clockR, cy, P, { align: 'right', color: low ? '#ff5a46' : LED.WHITE });
    const st = `STŘELY ${A.shots}-${B.shots}` + (g.sc != null && g.state === 'play' ? '   ÚTOK ' + Math.max(0, Math.ceil(g.sc)) : '');
    LED.panel(ctx, x, y + H + 5, LED.width(st, 2.5) + 24, 30, 2.5);
    LED.text(ctx, st, x + 12, y + H + 20, 2.5);
    // vyloučení a přesilovka
    let py = y + H + 40;
    const nA = g.penalties.filter((pn) => pn.team === A).length, nB = g.penalties.filter((pn) => pn.team === B).length;
    if (nA !== nB) {
      const pp = nA > nB ? B : A, txt = `PŘESILOVKA ${pp.def.abbr} ${5 - Math.min(nA, nB) === 5 ? 5 : 5 - Math.min(nA, nB)} NA ${5 - Math.max(nA, nB)}`;
      LED.panel(ctx, x, py, LED.width(txt, 2.5) + 24, 30, 2.5); LED.text(ctx, txt, x + 12, py + 15, 2.5, { color: '#ffd21f' }); py += 34;
    }
    for (const pn of g.penalties) {
      const txt = `${pn.team.def.abbr} #${pn.player.num} ${pn.player.name}  ${pn.left > 1e6 ? 'ČERVENÁ KARTA' : this.clockStr(pn.left)}`;
      LED.panel(ctx, x, py, LED.width(txt, 2.5) + 40, 30, 2.5);
      this.chip(pn.team, x + 8, py + 7, 16);
      LED.text(ctx, txt, x + 26, py + 15, 2.5, { color: '#ff7a5a' }); py += 34;
    }
    if (!g.shootout) for (const T of g.teams) if (T.pulled || T.goalie.leaving) {
      const txt = 'PRÁZDNÁ BRANKA ' + T.def.abbr;
      LED.panel(ctx, x, py, LED.width(txt, 2.5) + 40, 30, 2.5); this.chip(T, x + 8, py + 7, 16);
      LED.text(ctx, txt, x + 26, py + 15, 2.5, { color: '#ffe066' }); py += 34;
    }
    if (g.pending && Math.floor(t * 3) % 2 === 0) {
      const txt = 'ODLOŽENÉ VYLOUČENÍ ' + g.pending.team.def.abbr;
      LED.panel(ctx, x, py, LED.width(txt, 2.5) + 24, 30, 2.5); LED.text(ctx, txt, x + 12, py + 15, 2.5, { color: '#ff5a46' });
    }
    if (g.practice) {
      const P = g.practice, sh = P.kind === 'so' || P.kind === 'sog' ? P.shots : A.shots;
      const txt = (P.kind === 'fo' || P.kind === 'def' ? '' : 'TRÉNINK  ') + (P.kind === 'sog' ? 'ZÁKROKY ' + (P.shots - P.goals) + ' / ' + P.shots : P.kind === 'def' ? 'UBRÁNĚNO ' + P.goals + ' / ' + P.shots : P.kind === 'fo' ? 'BULY ' + P.goals + ' / ' + P.shots + (P.cnt ? '  REAKCE ' + (P.sum / P.cnt).toFixed(2) + ' S' : '') : 'GÓLY ' + P.goals + ' / STŘELY ' + sh)
        + (P.shots > 4 && P.kind !== 'shoot' && P.kind !== 'pp' ? '  ' + Math.round(100 * (P.kind === 'sog' ? P.shots - P.goals : P.goals) / P.shots) + ' %' : '');
      const w = LED.width(txt, 3) + 30; LED.panel(ctx, this.W / 2 - w / 2, this.H - 100, w, 38, 3); LED.text(ctx, txt, this.W / 2, this.H - 81, 3, { align: 'center', color: '#7dff8a' });
    }
    if (g.shootout && !g.practice) this.drawShootoutHUD(g, t);
    // lidští hráči: energie + formace
    if (!g.shootout) g.humans.forEach((h, i) => {
      const pl = h.player; if (!pl) return;
      const T = h.team, w = 320, hx = i % 2 === 0 ? 16 : this.W - 16 - w, hy = this.H - 92 - Math.floor(i / 2) * 96;
      LED.panel(ctx, hx, hy, w, 82, 3);
      LED.text(ctx, (i + 1) + 'P', hx + 12, hy + 18, 3, { color: h.color });
      LED.text(ctx, '#' + pl.num + ' ' + pl.name, hx + 56, hy + 18, 3);
      LED.bar(ctx, hx + 12, hy + 34, Math.floor((w - 24) / 8) - 1, 4, pl.stamina, pl.stamina > 0.35 ? LED.WHITE : '#ff5a46', 2);
      LED.bar(ctx, hx + 12 + (w - 24) / 2 + 4, hy + 34, Math.floor((w - 24) / 8) - 1, 4, pl.boost == null ? 1 : pl.boost, pl.boostLock ? '#ff5a46' : '#2fd4ff', 2);   // zásoba sprintu
      for (let L = 0; L < 3; L++) {
        const x0 = hx + 12 + L * 102, e = g.lineEnergy(T, L), cur = T.line === L, next = T.change && T.change.to === L;
        LED.text(ctx, 'F' + (L + 1), x0, hy + 63, 2.5, { color: cur ? '#ffd21f' : next ? '#7dff8a' : '#8a93a6' });
        LED.bar(ctx, x0 + 26, hy + 59, 15, 4, e, e > 0.6 ? '#7dff8a' : e > 0.35 ? '#ffd21f' : '#ff5a46', 2);
      }
    });
    if (g.toast) {
      const w = LED.width(g.toast.text, 3) + 36;
      LED.panel(ctx, this.W / 2 - w / 2, 132, w, 42, 3);
      LED.text(ctx, g.toast.text, this.W / 2, 154, 3, { align: 'center', color: '#7dff8a' });
    }
    // držitel puku
    const o = g.puck.owner;
    if (o && g.state === 'play') {
      const txt = '#' + o.num + ' ' + o.name, w = LED.width(txt, 3) + 46, bx = this.W / 2 - w / 2, by = this.H - 50;
      LED.panel(ctx, bx, by, w, 40, 3);
      this.chip(o.team, bx + 10, by + 9, 22);
      LED.text(ctx, txt, bx + 30, by + 20, 3);
    }
    // velký nápis (GÓL, třetina…) — LED pás přes celou šířku
    if (g.banner) {
      const b = g.banner, cols = LED.cols(String(b.text).toUpperCase());
      const bp = clamp(Math.floor(860 / Math.max(1, cols)), 4, 10), bh = 9 * bp + (b.sub ? 64 : 34), by = 250 - 4.5 * bp - 18;
      ctx.save(); ctx.globalAlpha = clamp((b.dur - b.t) / 0.4, 0, 1);
      LED.panel(ctx, 0, by, this.W, bh, bp, 0.82);
      if (b.color) { ctx.fillStyle = b.color; ctx.fillRect(0, by, this.W, 5); ctx.fillRect(0, by + bh - 5, this.W, 5); }
      // odkrývání po sloupcích + blikání u gólu
      const reveal = clamp(b.t / 0.35, 0, 1), tw = cols * bp;
      const blink = b.color && b.t < 1.4 && Math.floor(b.t * 6) % 2 === 1;
      if (!blink) {
        ctx.save(); ctx.beginPath(); ctx.rect(this.W / 2 - tw / 2 - 20, by, (tw + 40) * reveal, bh); ctx.clip();
        LED.text(ctx, b.text, this.W / 2, by + 18 + 4.5 * bp, bp, { align: 'center' });
        ctx.restore();
      }
      if (b.sub && reveal >= 1) LED.text(ctx, b.sub, this.W / 2, by + bh - 26, 3, { align: 'center' });
      ctx.restore();
    }
    if (g.tv && g.teams[0].roster) {
      // srovnání týmů jako v televizním přenosu
      const [A, B] = g.teams, sum = (T, f) => T.roster.reduce((a, p) => a + (p.stats[f] || 0), 0), fo = (T) => { const w = sum(T, 'fw'), l = sum(T, 'fl'); return w + l ? Math.round(100 * w / (w + l)) : 50; };
      const K = { shots: ['STŘELY NA BRANKU', A.shots, B.shots], hits: ['HITY', A.hits, B.hits], fo: ['VYHRANÁ VHAZOVÁNÍ %', fo(A), fo(B)], corners: ['ROHOVÉ KOPY', A.corners || 0, B.corners || 0], fouls: ['FAULY', A.pim, B.pim] }[g.tv.k];
      const T = g.tv, sl = clamp(T.t / 0.3, 0, 1) * clamp((T.dur - T.t) / 0.3, 0, 1), w = 520, x = this.W / 2 - w / 2, y = this.H - 150 + (1 - sl) * 120, tot = Math.max(1, K[1] + K[2]);
      ctx.globalAlpha = sl; LED.panel(ctx, x, y, w, 84, 4, 0.92);
      LED.text(ctx, K[0], this.W / 2, y + 18, 2.5, { align: 'center', color: '#9fe3ff' });
      this.chip(A, x + 14, y + 36, 34); this.chip(B, x + w - 20, y + 36, 34);
      LED.text(ctx, A.def.abbr + '  ' + K[1], x + 32, y + 52, 4); LED.text(ctx, K[2] + '  ' + B.def.abbr, x + w - 32, y + 52, 4, { align: 'right' });
      const bx = x + 170, bw = w - 340; ctx.fillStyle = A.jersey; ctx.fillRect(bx, y + 46, bw * K[1] / tot, 12); ctx.fillStyle = B.jersey; ctx.fillRect(bx + bw * K[1] / tot, y + 46, bw * K[2] / tot, 12);
      ctx.fillStyle = '#000'; ctx.fillRect(bx + bw * K[1] / tot - 1, y + 44, 2, 16); ctx.globalAlpha = 1;
    }
    if (g.battle && g.state === 'play') {
      // souboj u mantinelu: přetahovaná nad pukem
      const B = g.battle, q = G3.toScreen(g.puck.x, g.puck.y, 6);
      if (q) { const w = 120, x = q[0] - w / 2, y = q[1]; ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - 2, y - 2, w + 4, 12); ctx.fillStyle = B.b.team.jersey; ctx.fillRect(x, y, w, 8); ctx.fillStyle = B.a.team.jersey; ctx.fillRect(x, y, w * (0.5 + 0.5 * (B.m || 0)), 8); ctx.fillStyle = '#fff'; ctx.fillRect(x + w * (0.5 + 0.5 * (B.m || 0)) - 1, y - 3, 3, 14);
        if (B.a.ctrl >= 0 || B.b.ctrl >= 0) LED.text(ctx, 'MAČKEJ X', q[0], y + 22, 2, { align: 'center', color: '#ffd21f' }); }
    }
    if (g.lower) {
      const L = g.lower, slide = clamp(L.t / 0.3, 0, 1) * clamp((L.dur - L.t) / 0.3, 0, 1);
      const w = Math.max(LED.width(L.title, 4), LED.width(L.sub, 2.5)) + 60;
      const lx = -w - 10 + (w + 30) * slide, ly = this.H - 180;
      LED.panel(ctx, lx, ly, w, 78, 4);
      this.chip(L.team, lx + 12, ly + 12, 54);
      LED.text(ctx, L.title, lx + 36, ly + 28, 4);
      LED.text(ctx, L.sub, lx + 36, ly + 58, 2.5, { color: '#cfd6e6' });
    }
    if (g.state === 'periodEnd') this.drawPeriodEnd(g, t);
    if (g.state === 'zamboni') this.drawZamboniHUD(g, t);
    if (g.state === 'final' && g.starShow) this.drawStars(g, t); else if (g.state === 'final') this.drawFinal(g, t);
    if (g.lineupShow) this.drawLineups(g);
    if (g.tourOn && g.state === 'intro') { LED.panel(ctx, this.W / 2 - 170, this.H - 46, 340, 34, 2, 0.8); LED.text(ctx, 'A = PŘESKOČIT NA BULY', this.W / 2, this.H - 29, 2, { align: 'center', color: '#ffe066' }); }
    if (Settings.data.fps) LED.text(ctx, Math.round(App.fps) + ' FPS', this.W - 12, 18, 2, { align: 'right', color: '#7dff8a' });
  },
  // nájezdy: kolečka za každý pokus (zelené = gól, červené = neproměnil)
  drawShootoutHUD(g, t) {
    const ctx = this.ctx, so = g.shootout, n = Math.max(3, so.att[0].length, so.att[1].length), w = 150 + n * 34, x = this.W / 2 - w / 2, y = 12;
    LED.panel(ctx, x, y, w, 92, 3);
    LED.text(ctx, 'NÁJEZDY', this.W / 2, y + 14, 2, { align: 'center', color: '#9fe3ff' });
    g.teams.forEach((T, i) => {
      const yy = y + 42 + i * 30;
      this.chip(T, x + 12, yy - 10, 20); LED.text(ctx, T.def.abbr, x + 30, yy, 3);
      for (let k = 0; k < n; k++) {
        const r = so.att[i][k], cx = x + 120 + k * 34;
        ctx.beginPath(); ctx.arc(cx, yy, 10, 0, TAU);
        if (r == null) { ctx.strokeStyle = 'rgba(200,210,230,0.6)'; ctx.lineWidth = 2; ctx.stroke(); }
        else { ctx.fillStyle = r ? '#4cff7a' : '#ff4a3a'; ctx.fill(); }
        if (so.phase === 'run' && so.shootTeam === T && k === so.att[i].length && Math.floor(t * 3) % 2 === 0) { ctx.strokeStyle = '#ffd21f'; ctx.lineWidth = 3; ctx.stroke(); }
      }
    });
    if (so.phase === 'run' && so.def.humans.length && so.t < 3) this.soHint('BRÁNÍŠ: PÁČKA NA STRANU, KAM VYSTŘELÍ   X = VYPÍCHNOUT PUK');
    if (so.phase === 'run' && so.shootTeam.humans.length && so.t < 3) this.soHint('NÁJEZD: X = STŘELA   B = KLIČKA');
  },
  // nápověda na tmavém pruhu (žlutá přímo na ledu nejde přečíst)
  soHint(txt) { const w = LED.width(txt, 2.5) + 28; LED.panel(this.ctx, (this.W - w) / 2, this.H - 48, w, 36); LED.text(this.ctx, txt, this.W / 2, this.H - 30, 2.5, { align: 'center', color: '#ffd21f' }); },
  drawReplayHUD(g, t) {
    const ctx = this.ctx;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, this.W, 46); ctx.fillRect(0, this.H - 46, this.W, 46);
    LED.panel(ctx, this.W - 236, 6, 222, 36, 3);
    if (Math.floor(t * 2) % 2 === 0) LED.text(ctx, '●', this.W - 222, 24, 3, { color: '#ff3a28' });
    LED.text(ctx, 'ZÁZNAM', this.W - 24, 24, 3, { align: 'right' });
    if (g.replay && g.replay.what) LED.text(ctx, g.replay.what, this.W / 2, 24, 3, { align: 'center', color: '#ffd21f' });
    // kdo dal gól, kdo nahrával a jaký je stav
    const G = !(g.replay && g.replay.what) && g.goals[g.goals.length - 1], nm = (p) => '#' + p.num + ' ' + p.name.toUpperCase();
    if (G) { LED.text(ctx, 'GÓL ' + G.team.def.abbr + ': ' + (G.scorer ? nm(G.scorer) : 'VLASTNÍ') + (G.assists.length ? '  (' + G.assists.map((p) => p.name.toUpperCase()).join(', ') + ')' : ''), 24, 24, 3, { color: '#ffd21f' });
      LED.text(ctx, g.teams.map((q) => q.def.abbr + ' ' + q.score).join(' : '), 24, this.H - 22, 3, {}); }
    LED.text(ctx, 'A = PŘESKOČIT', this.W / 2, this.H - 22, 2, { align: 'center', color: '#bfc6d6' });
  },
  statsTable(g, x, y) {
    const ctx = this.ctx, [A, B] = g.teams;
    const rows = g.fb ? [['GÓLY', A.score, B.score], ['STŘELY NA BRANKU', A.shots, B.shots], ['ROHY', A.corners || 0, B.corners || 0], ['FAULY', A.pim, B.pim]] : [['GÓLY', A.score, B.score], ['STŘELY', A.shots, B.shots], ['HITY', A.hits, B.hits], ['VYLOUČENÍ', A.pim, B.pim], ['PŘESILOVKY', A.ppg + '/' + A.ppOpp, B.ppg + '/' + B.ppOpp]];
    this.chip(A, x - 160, y - 12, 24); LED.text(ctx, A.def.abbr, x - 90, y, 3, { align: 'right' });
    this.chip(B, x + 150, y - 12, 24); LED.text(ctx, B.def.abbr, x + 90, y, 3);
    rows.forEach((r, i) => {
      const yy = y + 42 + i * 34;
      LED.text(ctx, r[0], x, yy, 2.5, { align: 'center', color: '#aeb6c8' });
      LED.text(ctx, r[1], x - 90, yy, 3, { align: 'right' });
      LED.text(ctx, r[2], x + 90, yy, 3);
    });
  },
  drawPeriodEnd(g, t) {
    const ctx = this.ctx, w = 600, h = 390, x = this.W / 2 - w / 2, y = 160;
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 0, this.W, this.H);   // za tabulkou běží záběry na stadion
    LED.panel(ctx, x, y, w, h, 4, 0.94);
    LED.text(ctx, g.fb ? (g.period === 1 ? 'POLOČAS' : g.period === 3 ? 'KONEC ZÁKLADNÍ DOBY' : 'KONEC PRODLOUŽENÍ') : 'KONEC ' + (g.period > 3 ? 'PRODLOUŽENÍ' : g.period + '. TŘETINY'), this.W / 2, y + 44, 4, { align: 'center' });
    this.statsTable(g, this.W / 2, y + 110);
    if (!g.fb) { const q = Math.round(g.iceQuality()); LED.text(ctx, 'STAV LEDU ' + q + ' %', this.W / 2, y + h - 62, 2.5, { align: 'center', color: q > 70 ? '#7dff8a' : q > 45 ? '#ffd21f' : '#ff8a6a' }); }
    if (Math.floor(t * 1.5) % 2 === 0) LED.text(ctx, 'A - POKRAČOVAT', this.W / 2, y + h - 28, 2.5, { align: 'center', color: '#ffd21f' });
    if (g.humans.length && g.cfg.zamboni !== 'off') LED.panel(ctx, this.W / 2 - 190, y + h + 8, 380, 36, 3, 0.9);
    if (g.humans.length && g.cfg.zamboni !== 'off') LED.text(ctx, g.fb ? (g.cfg.zamboni === 'manual' ? 'SEKAČKA VYJÍŽDÍ...' : 'Y - POSEKAT TRÁVNÍK') : g.cfg.zamboni === 'manual' ? 'ROLBA VYJÍŽDÍ...' : 'Y - ŘÍDIT ROLBU', this.W / 2, y + h + 26, 2.5, { align: 'center', color: '#9fe3ff' });
  },
  drawZamboniHUD(g, t) {
    const ctx = this.ctx, w = 430, x = this.W / 2 - w / 2, y = this.H - 104;
    LED.panel(ctx, x, y, w, 86, 4, 0.92);
    const pc = Math.round(g.zamPct());
    LED.text(ctx, g.fb ? 'SEKAČKA' : 'ROLBA', x + 20, y + 24, 3, { color: '#9fe3ff' });
    LED.text(ctx, (g.fb ? 'POSEKÁNO ' : 'UKLIZENO ') + pc + ' %', x + w - 20, y + 24, 3, { align: 'right', color: pc >= 90 ? '#7dff8a' : '#ffd21f' });
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x + 20, y + 44, w - 40, 8);
    ctx.fillStyle = pc >= 90 ? '#7dff8a' : '#ffd21f'; ctx.fillRect(x + 20, y + 44, (w - 40) * pc / 100, 8);
    LED.text(ctx, 'PÁČKA = ŘÍZENÍ   B = HOTOVO', this.W / 2, y + 70, 2, { align: 'center', color: '#bfc6d6' });
  },
  // nástup: základní sestavy obou týmů
  drawLineups(g) {
    const ctx = this.ctx, k = clamp(g.introT / 0.5, 0, 1) * clamp((4.4 - g.introT) / 0.5, 0, 1), w = 470, h = 214;
    g.teams.forEach((T, i) => {
      const x = i ? this.W - 20 - w + (1 - k) * 380 : 20 - (1 - k) * 380, y = this.H - h - 70;
      LED.panel(ctx, x, y, w, h, 3, 0.9); this.chip(T, x + 12, y + 10, 24);
      LED.text(ctx, T.def.city.toUpperCase(), x + 30, y + 22, 3, { color: '#ffd21f' });
      T.skaters.slice(0, 5).concat(T.goalie ? [T.goalie] : []).forEach((p, j) => { LED.text(ctx, ROLES[p.role] || p.role, x + 14, y + 54 + j * 26, 2, { color: '#9fe3ff' }); LED.text(ctx, '#' + p.num + ' ' + p.name.toUpperCase(), x + 62, y + 54 + j * 26, 2.5); if (p.cm) LED.text(ctx, p.cm + ' CM  ' + p.kg + ' KG', x + w - 12, y + 54 + j * 26, 2, { align: 'right', color: '#aeb6c8' }); });
    });
  },
  // tři hvězdy zápasu: jmenovky pod hráči na středu ledu
  drawStars(g, t) {
    const ctx = this.ctx, w = 760, x = this.W / 2 - w / 2, y = this.H - 150;
    LED.panel(ctx, x, y, w, 124, 4, 0.92); LED.text(ctx, 'HVĚZDY ZÁPASU', this.W / 2, y + 20, 3, { align: 'center', color: '#ffd21f' });
    g.stars.forEach((p, i) => { const cx = x + w * (i + 0.5) / 3; LED.text(ctx, '★'.repeat(3 - i), cx, y + 50, 2.5, { align: 'center', color: '#ffd21f' }); LED.text(ctx, '#' + p.num + ' ' + p.name.toUpperCase(), cx, y + 76, 2.5, { align: 'center' }); LED.text(ctx, p.isGoalie ? p.stats.sv + '/' + p.stats.sa + ' ZÁKR.' : p.stats.g + ' G  ' + p.stats.a + ' A', cx, y + 102, 2, { align: 'center', color: '#aeb6c8' }); });
  },
  drawFinal(g, t) {
    const ctx = this.ctx, w = 680, h = 520, x = this.W / 2 - w / 2, y = 96;
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, this.W, this.H);
    LED.panel(ctx, x, y, w, h, 4, 0.95);
    LED.text(ctx, 'KONEC ZÁPASU', this.W / 2, y + 42, 5, { align: 'center' });
    const win = g.winner ? 'VÍTĚZ: ' + g.winner.def.city + ' ' + g.winner.def.name + (g.soWinner ? (g.fb ? ' (PENALTY)' : ' (NÁJEZDY)') : g.period > 3 ? ' (PRODL.)' : '') : 'REMÍZA';
    LED.text(ctx, win, this.W / 2, y + 88, 3, { align: 'center', color: '#ffd21f' });
    this.statsTable(g, this.W / 2, y + 136);
    LED.text(ctx, 'HVĚZDY ZÁPASU', this.W / 2, y + 338, 3, { align: 'center' });
    (g.stars || []).forEach((p, i) => {
      const yy = y + 372 + i * 30;
      LED.text(ctx, '★'.repeat(3 - i), x + 40, yy, 2.5, { color: '#ffd21f' });
      this.chip(p.team, x + 120, yy - 10, 20);
      LED.text(ctx, `#${p.num} ${p.first} ${p.name} (${p.team.def.abbr})`, x + 140, yy, 2.5);
      LED.text(ctx, p.isGoalie ? `${p.stats.sv}/${p.stats.sa} ZÁKR.` : `${p.stats.g} G ${p.stats.a} A`, x + w - 30, yy, 2.5, { align: 'right', color: '#aeb6c8' });
    });
    if (g.injuries && g.injuries.length) LED.text(ctx, 'ZRANĚNÍ: ' + g.injuries.map((q) => `#${q.player.num} ${q.player.name} (${q.team.def.abbr})`).join(', ').toUpperCase(), this.W / 2, y + 466, 2, { align: 'center', color: '#ff8a6a' });
    if (Math.floor(t * 1.5) % 2 === 0) LED.text(ctx, 'A - ZPĚT DO MENU   Y - STATISTIKY', this.W / 2, y + h - 24, 2.5, { align: 'center', color: '#ffd21f' });
  },
};
