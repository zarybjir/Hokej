'use strict';
// ---------- Kariéra: klub mezi zápasy – fanoušci, morálka a únava, akce, vylepšení, vstupné, sponzoři, události ----------
// Rozšiřuje objekt Career (career.js). Data jsou v c.club a u hráčů (mor = morálka, fat = únava, lead = vedení); chybějící se doplní (starší uložené pozice).
const CLUB_UP = [['arena', 'STADION', 'větší kapacita = víc peněz ze vstupného'], ['gym', 'TRÉNINKOVÉ CENTRUM', 'extra trénink zlepší víc hráčů'],
  ['med', 'ZDRAVOTNÍ STŘEDISKO', 'kratší zranění, účinnější regenerace'], ['mkt', 'MARKETING', 'lepší sponzoři, fanoušci se vracejí rychleji']];
const CLUB_COST = [3, 6, 10], TICKET = [['NÍZKÉ', 180], ['BĚŽNÉ', 260], ['VYSOKÉ', 360]];
const r2 = (v) => Math.round(v * 100) / 100, kc = (v) => (Math.abs(v) < 1 ? Math.round(v * 1000) + ' tis. Kč' : money(v));   // malé částky v tisících
const CLUB_GFX = ['club', 'fans', 'media', 'sponsor', 'training', 'medical'];   // obrázky v gfx/career/<název>.jpg, které jsou v repu (club, fans, media, sponsor, training, medical); bez nich se kreslí jen panely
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
      if (p.mor == null) p.mor = 60; if (p.fat == null) p.fat = 0; if (p.shp == null) p.shp = p.line <= 2 ? 70 : 45; if (p.plan == null) p.plan = 1;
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
  // forma hráče (násobí atributy v sestavě pro zápas i simulaci): morálka ±2,5 %, rozehranost ±2,5 %, únava až −9 %, sehranost formace až +4 %
  formOf(p) { return 1 + ((p.mor == null ? 60 : p.mor) - 60) / 100 * 0.06 + ((p.shp == null ? 60 : p.shp) - 60) / 100 * 0.06 - (p.fat || 0) / 100 * 0.09 + (p.chem || 0) / 100 * 0.04; },
  // kolik hráč hraje: 1. formace nejvíc, farma nic; brankář jednička / náhradník
  iceW(p) { return p.inj > 0 || p.plan === 0 ? 0 : p.role === 'G' ? [1, 0.12][p.line] || 0 : [1, 0.75, 0.5][p.line] || 0; },
  // jakou formaci si hráč podle kvality zaslouží (pořadí mezi hráči stejného postu)
  expLine(p) { const g = this.c.teams[this.c.user].players.filter((q) => q.role === p.role).sort((a, b) => plOvr(b) - plOvr(a)); return g.indexOf(p); },
  // přesun o formaci výš / níž: prohodí se s hráčem stejného postu; z poslední formace jde na farmu (ostatní se posunou výš, díru v sestavě zaplní junior)
  moveLine(p, d) {
    const ps = this.c.teams[this.c.user].players.filter((q) => q.role === p.role), to = p.line + d, o = ps.find((q) => q.line === to), farm = p.role === 'G' ? 2 : 3;
    if (to < 0) return false;
    if (o) { o.line = p.line; p.line = to; return true; }
    if (d < 0) { p.line = to; return true; }
    if (p.line >= farm) return false;
    for (const q of ps) if (q.line > p.line) q.line--;
    p.line = Math.max(farm, ...ps.filter((q) => q !== p).map((q) => q.line + 1)); return true;
  },
  capacity() { return 9000 + 2500 * this.club().up.arena; },
  attendance(derby) { const K = this.club(); return Math.round(this.capacity() * clamp(0.42 + K.fans / 100 * 0.62 + [0.1, 0, -0.13][K.ticket] + (derby ? 0.15 : 0), 0.25, 1)); },   // na derby chodí víc lidí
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
      for (const p of ps) this.playerRound(p, true, won, tight);
      K.fans = clamp(K.fans + (won ? 2.5 : -2) + (home ? [1, 0, -1][K.ticket] : 0) + (55 - K.fans) * (0.02 + 0.01 * K.up.mkt), 0, 100);
      let inc = 0, att = 0;
      if (home) { att = this.attendance(this.rivalOf(u) === um.a); if (this.isOut(um)) { att = Math.round(att * 2.5); c.out = false; K.fans = clamp(K.fans + 3, 0, 100); this.news(`Zápas pod otevřeným nebem vidělo ${att.toLocaleString('cs-CZ')} diváků.`); } if (att >= this.capacity()) this.ach('crowd'); inc = att * TICKET[K.ticket][1] / 1e6 * 0.12 - 0.3; }   // základní příjem z domácího zápasu (0,35) už připsal record()
      const S = K.sponsor; let sp = 0;
      if (S) { sp = S.base + (won ? S.win : 0); if (--S.left <= 0) { this.news(`Smlouva se sponzorem ${S.name} skončila. V klubu čekají nové nabídky.`); K.sponsor = null; K.offers = this.sponsorOffers(); } }
      c.budget[u] = r2(c.budget[u] + inc + sp);
      K.last = { home, won, att, inc: r2(inc + (home ? 0.35 : 0)), sp: r2(sp) };
    } else for (const p of ps) this.playerRound(p, false);
    K.ev = Math.random() < 0.3 ? Math.floor(Math.random() * CLUB_EV.length) : null;
  },
  // jedno kolo jednoho hráče: vytížení → únava a rozehranost, zařazení → morálka, plán → volno / trénink navíc
  playerRound(p, match, won, tight) {
    const w = match ? this.iceW(p) : 0, K = this.c.club, far = p.line > (p.role === 'G' ? 1 : 2);
    p.fat = clamp(p.fat + (match ? w * 16 - 4 : -8) + (p.plan === 2 ? 5 : 0) - (p.plan === 0 ? 12 : 0), 0, 100);
    if (match) p.shp = clamp(p.shp + ((w > 0 ? 55 + w * 45 : far ? 45 : 30) - p.shp) * 0.2, 0, 100);
    // spokojenost se zařazením: hraje výš, než si zaslouží = spokojený, níž = nespokojený (mladíkovi do 21 let farma nevadí)
    const want = this.expLine(p), tgt = clamp(60 + (want - p.line) * 13 + (far && p.age <= 21 ? 12 : 0) + (p.fat > 75 ? -10 : 0), 15, 90);
    p.mor = clamp(p.mor + (tgt - p.mor) * 0.12 + (match && w > 0 ? (won ? (tight ? 1.5 : 2.5) : (tight ? -0.5 : -2)) : 0), 0, 100);
    if (p.plan === 2 && p.age <= 27 && plOvr(p) < p.pot && Math.random() < 0.2 + 0.07 * K.up.gym) { const k = pick(Object.keys(p.at)); p.at[k] = Math.min(99, p.at[k] + 1); this.news(`Trénink navíc se vyplatil: ${p.first} ${p.name} se zlepšil.`); }
    if (p.plan === 0) p.plan = 1;   // volno platí na jeden zápas
  },
  // podmenu klubu: club = rozcestník, cteam = týmové akce, cfac = zázemí, cfin = finance a sponzoři (cplayers má vlastní tabulku)
  clubItems(v = this.view) {
    const K = this.club();
    if (v === 'cteam') return [['style', 'STYL HRY'], ['rest', 'REGENERACE'], ['train', 'EXTRA TRÉNINK'], ['talk', 'PORADA S KAPITÁNEM'], ['fanday', 'DEN PRO FANOUŠKY'], ['back', 'ZPĚT']];
    if (v === 'cfac') return [...CLUB_UP.map(([k]) => ['up:' + k]), ['back', 'ZPĚT']];
    if (v === 'cfin') return [['ticket', 'VSTUPNÉ'], ...(K.offers ? K.offers.map((o, i) => ['sp:' + i]) : []), ['back', 'ZPĚT']];
    return [['cplayers', 'HRÁČI A VYTÍŽENÍ'], ['cteam', 'TÝMOVÉ AKCE'], ['cfac', 'ZÁZEMÍ KLUBU'], ['cfin', 'FINANCE A SPONZOŘI'], ['back', 'ZPĚT']];
  },
  clubRows() { return this.c.teams[this.c.user].players.slice().sort((a, b) => (a.role === 'G') - (b.role === 'G') || a.line - b.line || POS_ORDER.indexOf(a.role) - POS_ORDER.indexOf(b.role)); },
  clubAct(k) {
    const c = this.c, u = c.user, K = this.club();
    const use = (cost) => { if (K.act <= 0) { this.flash('V tomto kole už jsi akci využil. Další bude po zápase.'); return false; } if (cost > c.budget[u]) { this.flash('Na to nemáš peníze.'); return false; } K.act--; c.budget[u] = r1(c.budget[u] - cost); return true; };
    if (k === 'rest') { if (use(0)) { this.clubFx({ fat: -(12 + 5 * K.up.med), mor: 1 }); this.flash('Regenerace: únava týmu klesla.'); } }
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
    const K = this.club(), M = Input.merged, d = M.nav('left', dt) ? -1 : M.nav('right', dt) ? 1 : 0, home = this.view === 'club';
    if (this.view === 'cplayers') {
      // ◄► plán hráče, X o formaci výš, Y o formaci níž (až na farmu)
      const rows = this.clubRows(); this.navN(rows.length, dt); const p = rows[this.sel];
      if (d) { p.plan = clamp(p.plan + d, 0, 2); Sfx.stick(0.4); this.save(); }
      const mv = M.pressed('x') ? -1 : M.pressed('y') ? 1 : 0;
      if (mv) { if (this.moveLine(p, mv)) { this.sel = this.clubRows().indexOf(p); Sfx.stick(0.6); this.save(); } else this.flash(mv < 0 ? 'Výš už to nejde.' : 'Níž už není s kým ho prohodit.'); }
      if (back || ok) this.go('club', 0);
      return;
    }
    const it = this.clubItems(); this.navN(it.length, dt); const k = it[this.sel][0];
    if (k === 'ticket' && (d || ok)) { K.ticket = (K.ticket + (d || 1) + 3) % 3; Sfx.stick(0.4); this.save(); }
    else if (k === 'style' && (d || ok)) { const i = PLAY_STYLES.findIndex((q) => q[0] === (K.style || '')); K.style = PLAY_STYLES[(i + (d || 1) + PLAY_STYLES.length) % PLAY_STYLES.length][0]; Sfx.stick(0.4); this.save(); }
    else if (ok) { if (k === 'back') this.go(home ? 'hub' : 'club'); else if (home) this.go(k); else this.clubAct(k); }
    if (back) this.go(home ? 'hub' : 'club');
  },
  updCEvent(ok, back, dt) {
    const K = this.club(), E = CLUB_EV[K.ev]; if (!E) return this.go('hub');
    this.navN(E.o.length, dt);
    if (ok) { const [t, fx] = E.o[this.sel], r = this.clubFx(fx); K.ev = null; this.save(); this.go('hub'); this.flash(r || t.replace(/ \(.*/, '') + '.'); }
  },
  cimg(k) { if (!CLUB_GFX.includes(k)) return null; const C = this.cimgs || (this.cimgs = {}); if (!C[k]) { C[k] = new Image(); C[k].src = 'gfx/career/' + k + '.jpg'; } return C[k].complete && C[k].naturalWidth ? C[k] : null; },
  // obrázek oříznutý na střed, ať se nedeformuje
  cdraw(im, x, y, w, h) { const sh = Math.min(im.naturalHeight, im.naturalWidth * h / w); R.ctx.drawImage(im, 0, (im.naturalHeight - sh) / 2, im.naturalWidth, sh, x, y, w, h); },
  cbar(x, y, w, v, col, label) {
    const ctx = R.ctx; this.T(label, x, y, 14, '#cfd8ea'); this.T(Math.round(v) + ' %', x + w, y, 14, '#fff', 'right');
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x, y + 12, w, 10); ctx.fillStyle = col; ctx.fillRect(x, y + 12, w * clamp(v / 100, 0, 1), 10);
  },
  drawClub() {
    const c = this.c, u = c.user, K = this.club(), ctx = R.ctx, x0 = R.W / 2 - 610, x1 = R.W / 2 + 20, v = this.view;
    const title = { club: 'KLUB', cplayers: 'HRÁČI A VYTÍŽENÍ', cteam: 'TÝMOVÉ AKCE', cfac: 'ZÁZEMÍ KLUBU', cfin: 'FINANCE A SPONZOŘI' }[v];
    R.chromeText(title, R.W / 2, 40, 36);
    this.T(`ROZPOČET ${money(c.budget[u])}   •   TÝMOVÉ AKCE V TOMTO KOLE: ${K.act}`, R.W / 2, 80, 15, '#8fa6c8', 'center');
    if (v === 'cplayers') return this.drawCPlayers();
    // vlevo přehled (podle podmenu), vpravo položky
    R.panel(x0, 104, 600, 656, 0.9);
    const im = this.cimg({ club: 'club', cteam: 'training', cfac: 'club', cfin: 'sponsor' }[v]); let y = 126;
    if (im) { this.cdraw(im, x0 + 16, 118, 568, 220); y = 362; }
    const mo = this.teamAvg('mor'), fa = this.teamAvg('fat'), cp = this.capOf(), col3 = (q, hi, lo) => (q > hi ? '#4fd67a' : q > lo ? ACC : '#ff7a5a');
    let L = [];
    if (v === 'cfin') {
      this.cbar(x0 + 28, y, 544, K.fans, col3(K.fans, 65, 40), 'NÁLADA FANOUŠKŮ');
      L = [`Stadion: ${this.capacity().toLocaleString('cs-CZ')} míst, očekávaná návštěva ${this.attendance().toLocaleString('cs-CZ')}`,
        `Vstupné ${TICKET[K.ticket][1]} Kč  →  asi ${kc(r2(this.attendance() * TICKET[K.ticket][1] / 1e6 * 0.12 + 0.05))} za domácí zápas`,
        K.sponsor ? `Sponzor: ${K.sponsor.name}` : 'Sponzor: žádný – vyber si z nabídek vpravo', K.sponsor ? `${kc(K.sponsor.base)} za zápas, ${kc(K.sponsor.win)} za výhru, ještě ${K.sponsor.left} zápasů` : '',
        K.last ? `Poslední zápas: ${K.last.home ? `návštěva ${K.last.att.toLocaleString('cs-CZ')}, vstupné ${kc(K.last.inc)}` : 'venku'}${K.last.sp ? ', sponzor ' + kc(K.last.sp) : ''}` : '',
        `Výplaty hráčů: ${money(this.payroll(u))} za sezónu`, `Na konci sezóny zaplatíš ${money(this.yearCost().sum)} (provoz zázemí ${money(this.yearCost().up)}, platy nad 24 mil. ${money(this.yearCost().pay)})`];
      y += 60;
    } else {
      this.cbar(x0 + 28, y, 544, K.fans, col3(K.fans, 65, 40), 'NÁLADA FANOUŠKŮ');
      this.cbar(x0 + 28, y + 44, 544, mo, col3(mo, 65, 45), 'MORÁLKA TÝMU');
      this.cbar(x0 + 28, y + 88, 544, fa, fa < 35 ? '#4fd67a' : fa < 60 ? '#ffd21f' : '#ff7a5a', 'ÚNAVA TÝMU');
      const ps = c.teams[u].players, sad = ps.filter((p) => p.mor < 40).length, tired = ps.filter((p) => p.fat > 65 && p.line <= 2).length;
      L = [`Kapitán: ${cp ? cp.first + ' ' + cp.name + ' – vedení ' + cp.lead : 'není'}`, `Nespokojení hráči: ${sad}     Přetažení hráči v sestavě: ${tired}`,
        K.sponsor ? `Sponzor: ${K.sponsor.name}, ještě ${K.sponsor.left} zápasů` : 'Sponzor: žádný – nabídky čekají ve Financích',
        `Sehranost formací: ${[0, 1, 2].map((q) => `${q + 1}. ${Math.round(this.lineChem(q))} %`).join('   ')}`, `Cíl vedení: ${GOALS[this.job().goal].toLowerCase()}, důvěra ${Math.round(this.job().trust)} %`];
      y += 150;
    }
    L.forEach((t, i) => this.T(t, x0 + 28, y + i * 28, 14, /žádný/.test(t) ? '#ffd21f' : '#cfd8ea'));
    R.panel(x1, 104, 590, 656, 0.9);
    const it = this.clubItems(), txt = (k) => {
      if (k === 'cplayers') return ['HRÁČI A VYTÍŽENÍ', 'forma, morálka a únava každého hráče, formace, farma, volno a trénink navíc'];
      if (k === 'cteam') return ['TÝMOVÉ AKCE', 'regenerace, extra trénink, porada, den pro fanoušky'];
      if (k === 'cfac') return ['ZÁZEMÍ KLUBU', 'stadion, tréninkové centrum, zdravotní středisko, marketing'];
      if (k === 'cfin') return ['FINANCE A SPONZOŘI' + (K.offers ? '   ●' : ''), 'vstupné, sponzorské smlouvy, příjmy'];
      if (k === 'ticket') return [`VSTUPNÉ   ◄ ${TICKET[K.ticket][0]} ►`, 'vyšší cena = víc peněz, ale méně lidí a horší nálada'];
      if (k === 'style') { const P = PLAY_STYLES.find((q) => q[0] === (K.style || '')); return [`STYL HRY   ◄ ${P[1]} ►`, P[2] + ' (taktiku formací měníš v pauze zápasu)']; }
      if (k === 'rest') return ['REGENERACE', 'sníží únavu celého týmu'];
      if (k === 'train') return ['EXTRA TRÉNINK', 'mladí se mohou zlepšit, únava stoupne'];
      if (k === 'talk') return ['PORADA S KAPITÁNEM', 'zvedne morálku podle vedení kapitána'];
      if (k === 'fanday') return ['DEN PRO FANOUŠKY', 'za ' + kc(0.3) + ': zvedne náladu fanoušků'];
      if (k.startsWith('up:')) { const U = CLUB_UP.find((q) => q[0] === k.slice(3)), lv = K.up[U[0]]; return [`${U[1]}   ${'●'.repeat(lv)}${'○'.repeat(3 - lv)}`, lv >= 3 ? 'nejvyšší úroveň' : `vylepšit za ${money(CLUB_COST[lv])}: ${U[2]}`]; }
      if (k.startsWith('sp:')) { const o = K.offers[+k.slice(3)]; return [`NABÍDKA: ${o.name.toUpperCase()}`, `${kc(o.base)} za zápas + ${kc(o.win)} za výhru, ${o.left} zápasů`]; }
      return [it.find((q) => q[0] === k)[1], ''];
    };
    it.forEach(([k], i) => { const yy = 124 + i * 64, [a, b] = txt(k); if (i === this.sel) this.hl(x1 + 10, yy - 6, 570, 56); this.T(a, x1 + 26, yy + 14, 18, k.startsWith('sp:') ? '#ffd21f' : '#fff'); if (b) this.T(b, x1 + 26, yy + 36, 13, '#8fa6c8'); });
    this.footer(v === 'cfin' ? '↑↓ výběr   A potvrdit   ◄► vstupné   B zpět' : v === 'cteam' ? '↑↓ výběr   A potvrdit   ◄► styl hry   B zpět' : '↑↓ výběr   A potvrdit   B zpět');
  },
  // tabulka hráčů: forma = výsledný vliv na výkon; rozehranost roste hraním, únava taky; morálka podle zařazení a výsledků
  drawCPlayers() {
    const rows = this.clubRows(), x = R.W / 2 - 610, w = 1220, n = 14, top = clamp(this.sel - 6, 0, Math.max(0, rows.length - n));
    R.panel(x, 104, w, 656, 0.9);
    const C = [[24, 'HRÁČ'], [270, 'POST'], [325, 'FORMACE'], [435, 'CELK'], [490, 'FORMA'], [565, 'MORÁLKA'], [685, 'ÚNAVA'], [805, 'ROZEHR.'], [925, 'SEHR.'], [1045, 'PLÁN']];
    for (const [cx, t] of C) this.T(t, x + cx, 126, 13, '#8fa6c8');
    const bar = (bx, y, v, col) => { const ctx = R.ctx; ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(bx, y - 5, 72, 9); ctx.fillStyle = col; ctx.fillRect(bx, y - 5, 72 * clamp(v / 100, 0, 1), 9); this.T(String(Math.round(v)), bx + 80, y, 13, '#cfd8ea'); };
    rows.slice(top, top + n).forEach((p, i) => {
      const y = 162 + i * 40, me = top + i === this.sel, far = p.line > (p.role === 'G' ? 1 : 2), f = Math.round(this.formOf(p) * 100);
      if (me) this.hl(x + 10, y - 18, w - 20, 36);
      this.T(`${p.first} ${p.name}`, x + 24, y, 15, p.inj > 0 ? '#ff9a7a' : '#fff'); this.T(`${p.age} let`, x + 205, y, 12, '#8fa6c8');
      this.T(p.role, x + 270, y, 14, '#cfd8ea');
      this.T(p.inj > 0 ? `zraněn (${p.inj})` : far ? 'farma' : p.role === 'G' ? ['jednička', 'náhradník'][p.line] : (p.line + 1) + '. formace', x + 325, y, 14, far ? '#8fa6c8' : '#fff');
      this.T(String(plOvr(p)), x + 435, y, 15, '#fff');
      this.T((f >= 100 ? '+' : '−') + Math.abs(f - 100) + ' %', x + 490, y, 15, f >= 101 ? '#4fd67a' : f >= 97 ? '#cfd8ea' : '#ff7a5a');
      bar(x + 565, y, p.mor, p.mor > 65 ? '#4fd67a' : p.mor > 40 ? ACC : '#ff7a5a'); bar(x + 685, y, p.fat, p.fat < 35 ? '#4fd67a' : p.fat < 65 ? '#ffd21f' : '#ff7a5a'); bar(x + 805, y, p.shp, p.shp > 65 ? '#4fd67a' : p.shp > 45 ? ACC : '#ff7a5a'); if (p.role !== 'G') bar(x + 925, y, p.chem || 0, '#3ec8ff');
      this.T((me ? '◄ ' : '') + ['VOLNO', 'NORMÁLNĚ', 'TRÉNINK NAVÍC'][p.plan] + (me ? ' ►' : ''), x + 1045, y, 14, p.plan === 1 ? '#cfd8ea' : '#ffd21f');
    });
    this.footer('↑↓ hráč   ◄► plán   X o formaci výš   Y o formaci níž / na farmu   B zpět');
  },
  drawCEvent() {
    const K = this.club(), E = CLUB_EV[K.ev]; if (!E) return;
    const ctx = R.ctx, x = R.W / 2 - 420, im = this.cimg(E.k);
    R.chromeText('UDÁLOST V KLUBU', R.W / 2, 60, 34);
    R.panel(x, 110, 840, 600, 0.93);
    if (im) this.cdraw(im, x + 20, 126, 800, 300);
    const y = im ? 460 : 200;
    this.T(E.t, R.W / 2, y, 26, ACC, 'center', '800'); this.T(E.d, R.W / 2, y + 44, 17, '#cfd8ea', 'center');
    E.o.forEach(([t], i) => { const yy = y + 100 + i * 56; if (i === this.sel) this.hl(x + 40, yy - 20, 760, 44); this.T(t, R.W / 2, yy, 17, '#fff', 'center'); });
    this.footer('↑↓ výběr   A rozhodnout');
  },
});
