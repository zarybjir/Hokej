'use strict';
// ---------- Kariéra: klub mezi zápasy – fanoušci, morálka a únava, akce, vylepšení, vstupné, sponzoři, události ----------
// Rozšiřuje objekt Career (career.js). Data jsou v c.club a u hráčů (mor = morálka, fat = únava, lead = vedení); chybějící se doplní (starší uložené pozice).
const CLUB_UP = [['arena', 'STADION', 'větší kapacita = víc peněz ze vstupného'], ['gym', 'TRÉNINKOVÉ CENTRUM', 'extra trénink zlepší víc hráčů'],
  ['med', 'ZDRAVOTNÍ STŘEDISKO', 'kratší zranění, účinnější regenerace'], ['mkt', 'MARKETING', 'lepší sponzoři, fanoušci se vracejí rychleji']];
const CLUB_COST = [2, 4, 7], TICKET = [['NÍZKÉ', 180], ['BĚŽNÉ', 260], ['VYSOKÉ', 360]];
const r2 = (v) => Math.round(v * 100) / 100, kc = (v) => (Math.abs(v) < 1 ? Math.round(v * 1000) + ' tis. Kč' : money(v));   // malé částky v tisících
const CLUB_GFX = [];   // obrázky v gfx/career/<název>.jpg, které jsou v repu (club, fans, media, sponsor, training, medical); bez nich se kreslí jen panely
const SPONSORS = ['Pivovar Hradiště', 'Stavby Kovář', 'Autodoprava Šíp', 'Pekárny Klas', 'Banka Sever', 'Elektro Jiskra', 'Minerálka Pramen', 'Pojišťovna Štít'];
// události: k = obrázek, t = titulek, d = popis, o = volby [text, účinek]; účinek: cash (mil.), fans, mor, fat, dev (zlepšení mladých), lead (rozhodne vedení kapitána)
const CLUB_EV = [
  { k: 'fans', t: 'SETKÁNÍ S FANOUŠKY', d: 'Fanklub zve tým den před zápasem na autogramiádu.', o: [['Jít mezi lidi (fanoušci +8, únava +6)', { fans: 8, fat: 6 }], ['Odmítnout, hráči odpočívají (fanoušci −4, únava −8)', { fans: -4, fat: -8 }]] },
  { k: 'media', t: 'ROZHOVOR PRO TELEVIZI', d: 'Reportér se ptá na poslední výkony týmu.', o: [['Pochválit hráče (morálka +6)', { mor: 6 }], ['Veřejně je zkritizovat (morálka −6, fanoušci +4)', { mor: -6, fans: 4 }]] },
  { k: 'sponsor', t: 'MIMOŘÁDNÁ NABÍDKA', d: 'Místní firma chce jednorázovou reklamu přes celý mantinel.', o: [['Přijmout (+0,6 mil. Kč, fanoušci −3)', { cash: 0.6, fans: -3 }], ['Odmítnout (fanoušci +2)', { fans: 2 }]] },
  { k: 'training', t: 'HRÁČI ŽÁDAJÍ VOLNO', d: 'Kabina je po náročném programu unavená.', o: [['Dát den volna (morálka +7, únava −10)', { mor: 7, fat: -10 }], ['Trénovat dál (morálka −6, mladí se mohou zlepšit)', { mor: -6, dev: 1 }]] },
  { k: 'medical', t: 'VIRÓZA V KABINĚ', d: 'Několik hráčů kašle a má teplotu.', o: [['Zaplatit lékaře a léky (−0,3 mil. Kč)', { cash: -0.3 }], ['Nechat to být (únava +14)', { fat: 14 }]] },
  { k: 'fans', t: 'LEVNĚJŠÍ LÍSTKY?', d: 'Fanoušci sepsali petici za levnější vstupné.', o: [['Dát slevu na příští zápas (fanoušci +7, −0,2 mil. Kč)', { fans: 7, cash: -0.2 }], ['Odmítnout (fanoušci −5)', { fans: -5 }]] },
  { k: 'media', t: 'SPOR V KABINĚ', d: 'Dva hráči se po tréninku pohádali.', o: [['Nechat to vyřešit kapitána (záleží na jeho vedení)', { lead: 1 }], ['Oba pokutovat (+0,1 mil. Kč, morálka −5)', { cash: 0.1, mor: -5 }]] },
  { k: 'sponsor', t: 'CHARITATIVNÍ ZÁPAS', d: 'Město pořádá exhibici pro dětskou nemocnici.', o: [['Zúčastnit se (fanoušci +6, únava +5)', { fans: 6, fat: 5 }], ['Poslat jen šek (−0,2 mil. Kč, fanoušci +3)', { cash: -0.2, fans: 3 }]] },
];
Object.assign(Career, {
  // data klubu (vytvoří se při prvním použití – i ve starší uložené kariéře)
  club() {
    const c = this.c, K = c.club = c.club || {};
    if (K.fans == null) K.fans = 60; if (K.ticket == null) K.ticket = 1; if (K.act == null) K.act = 1;
    K.up = K.up || {}; for (const [k] of CLUB_UP) if (K.up[k] == null) K.up[k] = 0;
    if (!K.sponsor && !K.offers) K.offers = this.sponsorOffers();
    for (const p of c.teams[c.user].players) {
      if (p.mor == null) p.mor = 60; if (p.fat == null) p.fat = 0;
      if (p.lead == null) p.lead = clamp(Math.round(35 + (p.age - 19) * 2.2 + (plOvr(p) - 65) * 0.8 + Math.random() * 15), 20, 99);
    }
    return K;
  },
  sponsorOffers() {
    const K = this.c.club, m = 1 + 0.15 * ((K.up && K.up.mkt) || 0), n = shuffle(SPONSORS.slice()), f = clamp(0.7 + ((K.fans == null ? 60 : K.fans) - 50) / 100, 0.6, 1.25);
    return [[0.14, 0.03], [0.08, 0.14], [0.04, 0.24]].map(([b, w], i) => ({ name: n[i], base: r2(b * m * f), win: r2(w * m * f), left: 12 }));
  },
  capOf() { const t = this.c.teams[this.c.user]; return this.byId(this.c.user, t.cap); },
  teamAvg(k) { const ps = this.c.teams[this.c.user].players.filter((p) => p.line <= 2); return ps.reduce((a, p) => a + (p[k] == null ? (k === 'mor' ? 60 : 0) : p[k]), 0) / Math.max(1, ps.length); },
  // vliv morálky a únavy na výkon hráče (násobí atributy v sestavě pro zápas i simulaci): ±3 % morálka, až −8 % únava
  formOf(p) { return 1 + ((p.mor == null ? 60 : p.mor) - 60) / 100 * 0.075 - (p.fat || 0) / 100 * 0.08; },
  capacity() { return 9000 + 2500 * this.club().up.arena; },
  attendance() { const K = this.club(); return Math.round(this.capacity() * clamp(0.42 + K.fans / 100 * 0.62 + [0.1, 0, -0.13][K.ticket], 0.25, 1)); },
  clubFx(o) {
    const c = this.c, K = this.club(), ps = c.teams[c.user].players, out = [];
    if (o.cash) { c.budget[c.user] = r1(c.budget[c.user] + o.cash); }
    if (o.fans) K.fans = clamp(K.fans + o.fans, 0, 100);
    if (o.lead) { const cp = this.capOf(), good = cp && cp.lead + Math.random() * 30 > 70; o = { ...o, mor: good ? 6 : -4 }; out.push(cp ? `${cp.name} ${good ? 'spor urovnal, kabina táhne za jeden provaz.' : 'to nezvládl, napětí zůstává.'}` : 'Tým nemá kapitána.'); }
    if (o.mor) for (const p of ps) p.mor = clamp(p.mor + o.mor, 0, 100);
    if (o.fat) for (const p of ps) p.fat = clamp(p.fat + o.fat * (p.line <= 2 ? 1 : 0.4), 0, 100);
    if (o.dev) {
      const n = o.dev + K.up.gym, young = shuffle(ps.filter((p) => p.age <= 25 && plOvr(p) < p.pot)).slice(0, n), up = [];
      for (const p of young) if (Math.random() < 0.6) { const k = pick(Object.keys(p.at)); p.at[k] = Math.min(99, p.at[k] + 1); up.push(p.name); }
      out.push(up.length ? 'Zlepšili se: ' + up.join(', ') + '.' : 'Trénink tentokrát nikoho neposunul.');
    }
    return out.join(' ');
  },
  // po každém kole (volá advance): výsledek hýbe náladou fanoušků a morálkou, zápas unaví, domácí zápas vydělá na vstupném a sponzor zaplatí
  clubRound(um, res) {
    const c = this.c, u = c.user, K = this.club(), ps = c.teams[u].players; K.last = null; K.act = um ? 1 : 2;
    if (um && res) {
      const home = um.h === u, won = home ? res.hg > res.ag : res.ag > res.hg, tight = res.ot || res.so;
      for (const p of ps) { p.mor = clamp(p.mor + (won ? (tight ? 2 : 3) : (tight ? -1 : -3)) + (60 - p.mor) * 0.04, 0, 100); if (!(p.inj > 0)) p.fat = clamp(p.fat + ([8, 7, 4][p.line] || 0) - 4, 0, 100); }
      K.fans = clamp(K.fans + (won ? 2.5 : -2) + (home ? [1, 0, -1][K.ticket] : 0) + (55 - K.fans) * (0.02 + 0.01 * K.up.mkt), 0, 100);
      let inc = 0, att = 0;
      if (home) { att = this.attendance(); inc = att * TICKET[K.ticket][1] / 1e6 * 0.12 - 0.3; }   // základní příjem z domácího zápasu (0,35) už připsal record()
      const S = K.sponsor; let sp = 0;
      if (S) { sp = S.base + (won ? S.win : 0); if (--S.left <= 0) { this.news(`Smlouva se sponzorem ${S.name} skončila. V klubu čekají nové nabídky.`); K.sponsor = null; K.offers = this.sponsorOffers(); } }
      c.budget[u] = r2(c.budget[u] + inc + sp);
      K.last = { home, won, att, inc: r2(inc + (home ? 0.35 : 0)), sp: r2(sp) };
    } else for (const p of ps) p.fat = clamp(p.fat - 8, 0, 100);
    K.ev = Math.random() < 0.3 ? Math.floor(Math.random() * CLUB_EV.length) : null;
  },
  clubItems() {
    const K = this.club(), it = [['ticket', 'VSTUPNÉ'], ['rest', 'REGENERACE'], ['train', 'EXTRA TRÉNINK'], ['talk', 'PORADA S KAPITÁNEM'], ['fanday', 'DEN PRO FANOUŠKY']];
    for (const [k] of CLUB_UP) it.push(['up:' + k]);
    if (K.offers) K.offers.forEach((o, i) => it.push(['sp:' + i]));
    it.push(['roster', 'FARMA A SESTAVA'], ['back', 'ZPĚT']);
    return it;
  },
  clubAct(k) {
    const c = this.c, u = c.user, K = this.club();
    const use = (cost) => { if (K.act <= 0) { this.flash('V tomto kole už jsi akci využil. Další bude po zápase.'); return false; } if (cost > c.budget[u]) { this.flash('Na to nemáš peníze.'); return false; } K.act--; c.budget[u] = r1(c.budget[u] - cost); return true; };
    if (k === 'rest') { if (use(0)) { this.clubFx({ fat: -(22 + 8 * K.up.med), mor: 1 }); this.flash('Regenerace: únava týmu klesla.'); } }
    else if (k === 'train') { if (use(0)) this.flash('Extra trénink. ' + this.clubFx({ fat: 12, mor: -2, dev: 2 })); }
    else if (k === 'talk') { if (use(0)) { const cp = this.capOf(), g = cp ? Math.round(3 + cp.lead / 14) : 2; this.clubFx({ mor: g }); this.flash(cp ? `${cp.name} promluvil ke kabině: morálka +${g}.` : 'Tým nemá kapitána: morálka +2.'); } }
    else if (k === 'fanday') { if (use(0.3)) { this.clubFx({ fans: 9 + K.up.mkt, fat: 3 }); this.flash('Den pro fanoušky se povedl: nálada fanoušků stoupla.'); } }
    else if (k.startsWith('up:')) {
      const key = k.slice(3), lv = K.up[key];
      if (lv >= 3) this.flash('Tohle už je na nejvyšší úrovni.');
      else if (CLUB_COST[lv] > c.budget[u]) this.flash(`Vylepšení stojí ${money(CLUB_COST[lv])}, tolik v rozpočtu není.`);
      else { c.budget[u] = r1(c.budget[u] - CLUB_COST[lv]); K.up[key]++; this.flash('Vylepšeno na úroveň ' + K.up[key] + '.'); Sfx.stick(0.8); }
    } else if (k.startsWith('sp:')) { const o = K.offers[+k.slice(3)]; K.sponsor = o; K.offers = null; this.sel = 0; this.flash(`Podepsáno: ${o.name} na ${o.left} zápasů.`); this.news(`Nový sponzor klubu: ${o.name}.`); }
    this.save();
  },
  updClub(ok, back, dt) {
    const it = this.clubItems(), K = this.club(), M = Input.merged; this.navN(it.length, dt);
    const k = it[this.sel][0], d = M.nav('left', dt) ? -1 : M.nav('right', dt) ? 1 : 0;
    if (k === 'ticket' && (d || ok)) { K.ticket = (K.ticket + (d || 1) + 3) % 3; Sfx.stick(0.4); this.save(); }
    else if (ok) { if (k === 'back') this.go('hub'); else if (k === 'roster') this.go('roster'); else this.clubAct(k); }
    if (back) this.go('hub');
  },
  updCEvent(ok, back, dt) {
    const K = this.club(), E = CLUB_EV[K.ev]; if (!E) return this.go('hub');
    this.navN(E.o.length, dt);
    if (ok) { const [t, fx] = E.o[this.sel], r = this.clubFx(fx); K.ev = null; this.save(); this.go('hub'); this.flash(r || t.replace(/ \(.*/, '') + '.'); }
  },
  cimg(k) { if (!CLUB_GFX.includes(k)) return null; const C = this.cimgs || (this.cimgs = {}); if (!C[k]) { C[k] = new Image(); C[k].src = 'gfx/career/' + k + '.jpg'; } return C[k].complete && C[k].naturalWidth ? C[k] : null; },
  cbar(x, y, w, v, col, label) {
    const ctx = R.ctx; this.T(label, x, y, 14, '#cfd8ea'); this.T(Math.round(v) + ' %', x + w, y, 14, '#fff', 'right');
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x, y + 12, w, 10); ctx.fillStyle = col; ctx.fillRect(x, y + 12, w * clamp(v / 100, 0, 1), 10);
  },
  drawClub() {
    const c = this.c, u = c.user, K = this.club(), ctx = R.ctx, x0 = R.W / 2 - 610, x1 = R.W / 2 + 20, it = this.clubItems();
    R.chromeText('KLUB A FINANCE', R.W / 2, 40, 36);
    this.T(`ROZPOČET ${money(c.budget[u])}   •   AKCE V TOMTO KOLE: ${K.act}`, R.W / 2, 80, 15, '#8fa6c8', 'center');
    R.panel(x0, 104, 600, 656, 0.9);
    const im = this.cimg('club'); let y = 126;
    if (im) { ctx.drawImage(im, x0 + 16, 118, 568, 220); y = 362; }
    this.cbar(x0 + 28, y, 544, K.fans, K.fans > 65 ? '#4fd67a' : K.fans > 40 ? ACC : '#ff7a5a', 'NÁLADA FANOUŠKŮ');
    const mo = this.teamAvg('mor'), fa = this.teamAvg('fat'), cp = this.capOf();
    this.cbar(x0 + 28, y + 44, 544, mo, mo > 65 ? '#4fd67a' : mo > 45 ? ACC : '#ff7a5a', 'MORÁLKA TÝMU');
    this.cbar(x0 + 28, y + 88, 544, fa, fa < 35 ? '#4fd67a' : fa < 60 ? '#ffd21f' : '#ff7a5a', 'ÚNAVA TÝMU');
    const L = [`Kapitán: ${cp ? cp.first + ' ' + cp.name + ' – vedení ' + cp.lead : 'není'}`,
      `Stadion: ${this.capacity().toLocaleString('cs-CZ')} míst, očekávaná návštěva ${this.attendance().toLocaleString('cs-CZ')}`,
      `Vstupné ${TICKET[K.ticket][1]} Kč  →  asi ${kc(r2(this.attendance() * TICKET[K.ticket][1] / 1e6 * 0.12 + 0.05))} za domácí zápas`,
      K.sponsor ? `Sponzor: ${K.sponsor.name} – ${kc(K.sponsor.base)} za zápas, ${kc(K.sponsor.win)} za výhru, ještě ${K.sponsor.left} zápasů` : 'Sponzor: žádný – vyber si z nabídek vpravo',
      K.last ? `Poslední zápas: ${K.last.home ? `návštěva ${K.last.att.toLocaleString('cs-CZ')}, vstupné ${kc(K.last.inc)}` : 'venku'}${K.last.sp ? ', sponzor ' + kc(K.last.sp) : ''}` : ''];
    L.forEach((t, i) => this.T(t, x0 + 28, y + 150 + i * 28, 14, i === 3 && !K.sponsor ? '#ffd21f' : '#cfd8ea'));
    this.T('Morálka zlepšuje a únava zhoršuje výkon hráčů v zápase i v simulaci.', x0 + 28, 736, 12, 'rgba(255,255,255,0.55)');
    R.panel(x1, 104, 590, 656, 0.9);
    const txt = (k) => {
      if (k === 'ticket') return [`VSTUPNÉ   ◄ ${TICKET[K.ticket][0]} ►`, 'vyšší cena = víc peněz, ale méně lidí a horší nálada'];
      if (k === 'rest') return ['REGENERACE', 'akce: sníží únavu týmu'];
      if (k === 'train') return ['EXTRA TRÉNINK', 'akce: mladí se mohou zlepšit, únava stoupne'];
      if (k === 'talk') return ['PORADA S KAPITÁNEM', 'akce: zvedne morálku podle vedení kapitána'];
      if (k === 'fanday') return ['DEN PRO FANOUŠKY', 'akce za ' + kc(0.3) + ': zvedne náladu fanoušků'];
      if (k.startsWith('up:')) { const U = CLUB_UP.find((q) => q[0] === k.slice(3)), lv = K.up[U[0]]; return [`${U[1]}   ${'●'.repeat(lv)}${'○'.repeat(3 - lv)}`, lv >= 3 ? 'nejvyšší úroveň' : `vylepšit za ${money(CLUB_COST[lv])}: ${U[2]}`]; }
      if (k.startsWith('sp:')) { const o = K.offers[+k.slice(3)]; return [`SPONZOR: ${o.name.toUpperCase()}`, `${kc(o.base)} za zápas + ${kc(o.win)} za výhru, ${o.left} zápasů`]; }
      return [it.find((q) => q[0] === k)[1], ''];
    };
    const rh = Math.min(50, 620 / it.length);
    it.forEach(([k], i) => { const yy = 120 + i * rh, [a, b] = txt(k); if (i === this.sel) this.hl(x1 + 10, yy - 4, 570, rh - 4); this.T(a, x1 + 26, yy + rh * 0.3, 16, k.startsWith('sp:') ? '#ffd21f' : '#fff'); if (b) this.T(b, x1 + 26, yy + rh * 0.3 + 18, 12, '#8fa6c8'); });
    this.footer('↑↓ výběr   A potvrdit   ◄► vstupné   B zpět');
  },
  drawCEvent() {
    const K = this.club(), E = CLUB_EV[K.ev]; if (!E) return;
    const ctx = R.ctx, x = R.W / 2 - 420, im = this.cimg(E.k);
    R.chromeText('UDÁLOST V KLUBU', R.W / 2, 60, 34);
    R.panel(x, 110, 840, 600, 0.93);
    if (im) ctx.drawImage(im, x + 20, 126, 800, 300);
    const y = im ? 460 : 200;
    this.T(E.t, R.W / 2, y, 26, ACC, 'center', '800'); this.T(E.d, R.W / 2, y + 44, 17, '#cfd8ea', 'center');
    E.o.forEach(([t], i) => { const yy = y + 100 + i * 56; if (i === this.sel) this.hl(x + 40, yy - 20, 760, 44); this.T(t, R.W / 2, yy, 17, '#fff', 'center'); });
    this.footer('↑↓ výběr   A rozhodnout');
  },
});
