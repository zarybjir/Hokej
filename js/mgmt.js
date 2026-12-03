'use strict';
// ---------- Kariéra: vedení klubu (cíl, důvěra, nabídky), trofeje a historie, skauting draftu, sehranost formací, styl hry, rivalové ----------
// Rozšiřuje objekt Career. Data: c.job (cíl, důvěra, pověst), c.rec (rekordy), c.streak, c.aw (ocenění minulé sezóny),
// u hráčů chem/cw (sehranost a s kým hrál), u hráčů v draftu sq/sc/bio (mlha, úroveň skautingu, zpráva skauta); chybějící se doplní.
const GOALS = ['SKONČIT DO 12. MÍSTA', 'POSTUP DO PLAY-OFF', 'SEMIFINÁLE', 'FINÁLE', 'TITUL'];
const LV_NAMES = ['bez play-off', 'čtvrtfinále', 'semifinále', 'finále', 'titul'];
const PLAY_STYLES = [['', 'VYVÁŽENÝ', 'bez výkyvů'], ['gun', 'ÚTOK', 'víc střel a gólů, slabší obrana'], ['trap', 'OBRANA A BREJKY', 'pevná obrana, méně šancí vpředu'],
  ['pass', 'KOMBINACE', 'čím sehranější formace, tím silnější útok'], ['heavy', 'TVRDÁ HRA', 'víc bodyčeků i vyloučení, hráče víc unaví']];
const SCOUT_COST = 0.1, FOG = [7, 3, 0], FOG_POT = [5, 2, 0];   // šířka odhadu atributů a potenciálu podle úrovně skautingu 0–2
const BIO = {
  hi: ['V juniorce se každý rok výrazně zlepšil a trenéři chválí jeho pracovitost.', 'Vyspěl pozdě: loni se z okraje sestavy vypracoval mezi opory.', 'Na mistrovství světa do 18 let patřil k tahounům svého týmu.', 'Hraje o rok výš mezi staršími a neztratí se.'],
  mid: ['Podává stabilní výkony bez velkých výkyvů.', 'Kapitán dorostu, spolehlivý směrem dopředu i dozadu.', 'Dva roky drží podobná čísla, skauti se v názoru na něj rozcházejí.'],
  lo: ['Fyzicky vyspěl dřív než vrstevníci a od té doby se moc neposunul.', 'V dorostu dominoval, mezi dospělými se zatím ztrácí.', 'Po loňském zranění hledá formu.', 'Talent má, ale trenéři si stěžují na jeho přístup k tréninku.'],
  at: { SIL: 'Vyniká v osobních soubojích.', RYC: 'Patří k nejrychlejším bruslařům ročníku.', PRE: 'Má přesnou střelu i přihrávku.', STA: 'Vydrží dlouhá střídání ve vysokém tempu.', REF: 'Má bleskovou lapačku.' },
};
Object.assign(Career, {
  // ---------- vedení klubu ----------
  powers() { return TEAMS.map((_, i) => { const S = this.strength(i); return (S.att + S.def + S.gk) / 3; }); },
  // prestiž klubů: 0 = nejslabší … 1 = nejsilnější
  prestiges(P = this.powers()) { return P.map((v) => P.filter((q) => q < v).length / (P.length - 1)); },
  // kariéra začíná v jednom z osmi nejslabších klubů
  startTeams() { return TEAMS.map((_, i) => i).sort((a, b) => teamRatings(a).OVR - teamRatings(b).OVR || a - b).slice(0, 8).sort((a, b) => a - b); },
  goalFor(ti) { const P = this.powers(), e = this.c.league.filter((i) => P[i] > P[ti]).length; return e <= 1 ? 3 : e <= 4 ? 2 : e <= 9 ? 1 : 0; },
  job() {
    const c = this.c; if (!c.job) c.job = { trust: 55, rep: Math.round(10 + this.prestiges()[c.user] * 60) };   // starší uložená kariéra: pověst podle klubu
    if (c.job.goal == null) c.job.goal = this.goalFor(c.user);
    return c.job;
  },
  jobStart() {
    const c = this.c, J = this.job(); J.goal = this.goalFor(c.user); J.eval = null; J.offers = null; J.done = false; J.warn = false; c.streak = 0;
    for (const p of c.teams[c.user].players) if (p.chem) p.chem = Math.round(p.chem * 0.6);   // přes léto část sehranosti vyprchá
    this.news(`Vedení klubu určilo cíl sezóny: ${GOALS[J.goal].toLowerCase()}.`);
  },
  // kam až tým došel: 0 bez play-off, 1 čtvrtfinále, 2 semifinále, 3 finále, 4 titul
  poLevel(ti) { const po = this.c.po; if (!po) return 0; if (po.champion === ti) return 4; let lv = 0; po.rounds.forEach((rd, i) => { if (rd.some((s) => s.a === ti || s.b === ti)) lv = i + 1; }); return lv; },
  awards() {
    const c = this.c, st = this.standings(), sk = c.league.flatMap((t) => c.teams[t].players.map((p) => ({ p, t }))).filter((o) => o.p.role !== 'G' && o.p.st.gp > 0);
    const pts = (o) => o.p.st.g + o.p.st.a, best = (L, f) => L.reduce((a, b) => (a && f(a) >= f(b) ? a : b), null);
    const mk = (k, o, txt) => o && { k, name: o.p.first + ' ' + o.p.name, t: o.t, id: o.p.id, txt: txt(o) }, ga = (o) => `${o.p.st.g}+${o.p.st.a}`;
    return [mk('Nejužitečnější hráč', best(sk, (o) => pts(o) + (16 - st.indexOf(o.t)) * 0.8), ga), mk('Nejlepší střelec', best(sk, (o) => o.p.st.g), (o) => o.p.st.g + ' gólů'),
      mk('Nejlepší obránce', best(sk.filter((o) => o.p.role[1] === 'D'), pts), ga), mk('Nováček roku', best(sk.filter((o) => o.p.age <= 21), pts), ga)].filter(Boolean);
  },
  // konec sezóny (volá seasonEnd): vyhodnocení cíle, důvěra a pověst, nabídky jiných klubů, ocenění, rekordy
  jobEnd() {
    const c = this.c, u = c.user, J = this.job(), S = c.summary, lv = this.poLevel(u), g = J.goal, K = this.club();
    const diff = g === 0 ? (S.rank <= 12 ? (lv >= 1 ? 1 : 0) : -1) : lv - g, dT = diff >= 1 ? 22 : diff === 0 ? 12 : diff === -1 ? -14 : -26;
    J.trust = clamp(J.trust + dT, 0, 100);
    J.rep = clamp(J.rep + (diff >= 0 ? 6 + 3 * diff : -4) + (S.champ === u ? 10 : 0) + (S.cup === u ? 5 : 0), 0, 100);
    J.yrs = (J.yrs || 0) + 1;
    const fired = J.trust < 20 && J.yrs >= 2; if (fired) J.rep = clamp(J.rep - 8, 0, 100);   // první sezónu v klubu vedení neodvolává
    const Pw = this.powers(), P = this.prestiges(Pw), cand = TEAMS.map((_, i) => i).filter((i) => i !== u), can = (i) => P[i] * 85 <= J.rep + 5;
    let off = [];   // po odvolání se ozvou jen slabší kluby, po splněném cíli silnější (podle pověsti)
    if (fired) { off = cand.filter((i) => can(i) && P[i] < P[u]).sort((a, b) => P[b] - P[a]).slice(0, 3); for (const i of cand.slice().sort((a, b) => P[a] - P[b])) if (off.length < 2 && !off.includes(i)) off.push(i); }
    else if (diff >= 0) off = shuffle(cand.filter((i) => P[i] > P[u] + 0.05 && can(i))).slice(0, 2).sort((a, b) => P[b] - P[a]);
    J.offers = off.map((ti) => ({ ti, pw: Math.round(Pw[ti]) }));
    J.eval = { goal: g, lv, diff, dT, fired, rank: S.rank, pw: Math.round(Pw[u]) }; J.done = false;
    // ocenění ligy
    const aw = c.aw = S.aw = this.awards(), mine = aw.filter((a) => a.t === u);
    for (const a of mine) { const p = this.byId(u, a.id); if (p) p.aw = (p.aw || 0) + 1; K.fans = clamp(K.fans + 2, 0, 100); this.news(`Ocenění: ${a.k.toLowerCase()} ligy je náš ${a.name} (${a.txt}).`); }
    const H = c.history[c.history.length - 1]; if (H) { H.team = u; H.lv = lv; H.ok = diff >= 0; H.aw = mine.map((a) => a.k + ' ' + a.name); }
    // klubové rekordy za tvého působení
    const Rc = c.rec = c.rec || {}, up = (k, v, n) => { if (v > 0 && (!Rc[k] || v > Rc[k].v)) Rc[k] = { v, n, s: this.seasonStr() }; };
    for (const p of c.teams[u].players) { up('pts', p.st.g + p.st.a, p.first + ' ' + p.name); up('g', p.st.g, p.first + ' ' + p.name); }
    up('tpts', c.table[u].pts, TEAMS[u].abbr);
    const cost = this.yearCost(); c.budget[u] = r1(c.budget[u] - cost.sum); S.cost = cost.sum;
    this.news(`Roční náklady klubu: provoz zázemí ${money(cost.up)}, platy nad základ ${money(cost.pay)}.`);
    this.news(fired ? 'Vedení klubu tě po nesplněném cíli odvolalo.' : `Vedení hodnotí sezónu: cíl ${diff >= 0 ? 'splněn' : 'nesplněn'}, důvěra ${Math.round(J.trust)} %.`);
  },
  // roční náklady, které se na konci sezóny strhnou z rozpočtu: provoz vylepšeného zázemí a platy nad 24 mil.
  yearCost() { const K = this.club(), up = r1(0.6 * CLUB_UP.reduce((a, [k]) => a + K.up[k], 0)), pay = r1(Math.max(0, this.payroll(this.c.user) - 24) * 0.35); return { up, pay, sum: r1(up + pay) }; },
  // přestup manažera: nový klub, jeho konference jako liga, zázemí podle prestiže klubu
  changeClub(ti) {
    const c = this.c, J = this.job(), lv = Math.round(this.prestiges()[ti] * 2);
    c.user = ti; c.league = TEAMS.map((t, i) => i).filter((i) => TEAMS[i].conf === TEAMS[ti].conf);
    c.club = { fans: 55, up: { arena: lv, gym: lv, med: Math.max(0, lv - 1), mkt: Math.max(0, lv - 1) } };
    for (const p of c.teams[ti].players) if ((p.yrs || 0) <= 1) p.yrs = 2;   // nikdo ti neodejde hned první léto
    this.normLines(ti); this.club(); J.trust = 55; J.yrs = 0; J.goal = this.goalFor(ti);
    this.news(`Nové angažmá: přebíráš klub ${this.teamName(ti)}.`);
  },
  jobItems() { const J = this.job(), E = J.eval || {}; return [...(E.fired ? [] : [['stay']]), ...(J.offers || []).map((o, i) => ['o' + i, o])]; },
  // po souhrnu sezóny: nejdřív hodnocení vedení, pak draft a nová sezóna
  afterSummary() {
    const c = this.c, J = this.job();
    if (J.eval && !J.done) return this.go('job');
    if (!c.drafted) { this.draftSetup(); this.go('draft'); } else { this.nextSeason(); this.go('hub'); }
  },
  updJob(ok, back, dt) {
    const J = this.job(), it = this.jobItems(); this.navN(it.length, dt);
    if (ok) { const [k, o] = it[this.sel]; if (o) this.changeClub(o.ti); J.done = true; this.save(); this.afterSummary(); if (o) this.flash('Vítej v novém klubu!'); }
    else if (back && !(J.eval && J.eval.fired)) this.go('summary');
  },
  // ---------- rivalové, série, sehranost (volá advance po každém kole) ----------
  rivalOf(i) { const D = TEAMS.map((t, k) => k).filter((k) => TEAMS[k].div === TEAMS[i].div), n = D.indexOf(i), j = D[n % 2 ? n - 1 : n + 1]; return j != null ? j : D[n - 1]; },
  mgmtRound(um, res) {
    if (!um || !res) return;
    const c = this.c, u = c.user, J = this.job(), K = this.club(), ps = c.teams[u].players;
    // sehranost: roste, když formace hraje ve stejném složení; změna ji srazí podle toho, kolik spoluhráčů zůstalo
    for (let L = 0; L < 3; L++) {
      const m = ps.filter((p) => p.role !== 'G' && p.line === L && !(p.inj > 0) && p.plan !== 0), ids = m.map((p) => p.id), full = Math.max(1, ids.length - 1);
      for (const p of m) { const s = (p.cw || []).filter((id) => id !== p.id && ids.includes(id)).length; p.chem = clamp(s >= full ? (p.chem || 0) + 3 : (p.chem || 0) * s / full + 1, 0, 100); p.cw = ids; p.cp = 1; }
    }
    for (const p of ps) { if (!p.cp) p.chem = Math.max(0, (p.chem || 0) - 4); delete p.cp; }
    if (K.style === 'heavy') for (const p of ps) if (p.line <= 2) p.fat = clamp(p.fat + 2, 0, 100);
    const home = um.h === u, o = home ? um.a : um.h, won = home ? res.hg > res.ag : res.ag > res.hg, derby = this.rivalOf(u) === o;
    J.trust = clamp(J.trust + (won ? 0.6 : -0.4) * (derby ? 2 : 1), 0, 100);
    if (derby) {
      K.fans = clamp(K.fans + (won ? 4 : -4), 0, 100); for (const p of ps) p.mor = clamp(p.mor + (won ? 3 : -3), 0, 100);
      this.news(won ? `DERBY je naše! Fanoušci slaví výhru nad rivalem ${this.teamName(o)}.` : `Prohra v derby s rivalem ${this.teamName(o)} fanoušky bolí.`);
    }
    const s = c.streak = won ? Math.max(1, (c.streak || 0) + 1) : Math.min(-1, (c.streak || 0) - 1);
    if (s === 3 || s === 5 || s === 8) { K.fans = clamp(K.fans + 2, 0, 100); this.news(`Série: ${s} ${s < 5 ? 'výhry' : 'výher'} v řadě!`); }
    if (s === -3 || s === -5 || s === -8) { J.trust = clamp(J.trust - 2, 0, 100); this.news(`Krize: ${-s} ${s > -5 ? 'prohry' : 'proher'} v řadě, vedení je nervózní.`); }
    const Rc = c.rec = c.rec || {}; if (s > 0 && (!Rc.streak || s > Rc.streak.v)) Rc.streak = { v: s, n: TEAMS[u].abbr, s: this.seasonStr() };
    if (J.trust < 25 && !J.warn) { J.warn = true; this.news('Vedení klubu ztrácí trpělivost. Bez splnění cíle sezóny hrozí odvolání.'); } else if (J.trust >= 35) J.warn = false;
  },
  lineChem(L) { const m = this.c.teams[this.c.user].players.filter((p) => p.role !== 'G' && p.line === L); return m.reduce((a, p) => a + (p.chem || 0), 0) / Math.max(1, m.length); },
  // styl hry tvého týmu v simulaci (v hraném zápase se podle něj chová počítač za tvé spoluhráče)
  styleFx(ti, S) {
    if (ti !== this.c.user) return S; const st = this.club().style;
    if (st === 'gun') { S.att += 2; S.def -= 2; } else if (st === 'trap') { S.att -= 2; S.def += 2.5; } else if (st === 'heavy') S.def += 1;
    else if (st === 'pass') S.att += (this.lineChem(0) + this.lineChem(1)) / 200 * 4 - 1;
    return S;
  },
  // ---------- skauting draftu ----------
  bioOf(p) {
    const g = p.pot - plOvr(p), k = Math.random() < 0.2 ? 'mid' : g >= 19 ? 'hi' : g >= 12 ? 'mid' : 'lo', top = Object.keys(p.at).reduce((a, b) => (p.at[b] > p.at[a] ? b : a));
    return pick(BIO[k]) + ' ' + BIO.at[top];
  },
  fogInit(p) { p.sq = { pot: Math.random() * 2 - 1, ai: Math.random() * 2 - 1 }; for (const k in p.at) p.sq[k] = Math.random() * 2 - 1; p.sc = 0; p.bio = this.bioOf(p); },
  // rozsah, ve kterém skaut hodnotu vidí (vždy obsahuje skutečnou); po plném skautingu přesná hodnota
  fogR(p, k) { const w = (k === 'pot' ? FOG_POT : FOG)[p.sc == null ? 2 : p.sc], v = k === 'pot' ? p.pot : p.at[k]; if (!w) return [v, v]; const m = v + Math.round(p.sq[k] * w * 0.7); return [m - w, m + w]; },
  fogT(p, k) { const [a, b] = this.fogR(p, k); return a === b ? String(a) : a + '–' + Math.min(99, b); },
  potT(p) { const [a, b] = this.fogR(p, 'pot'), x = potName(a), y = potName(b); return x === y ? y : y + '–' + x; },
  ovrT(p) { if (p.sc == null || p.sc >= 2) return String(plOvr(p)); const at = {}; for (const k in p.at) { const [a, b] = this.fogR(p, k); at[k] = (a + b) / 2; } return '~' + plOvr({ ...p, at }); },
  draftVal(p) { return p.pot + (p.sq ? p.sq.ai * 5 : 0) + plOvr(p) * 0.3; },   // počítač se v odhadu talentu taky plete
  draftList() { const D = this.c.draft, est = (p) => { const [a, b] = this.fogR(p, 'pot'); return a + b; }; return D ? D.pool.slice().sort((a, b) => est(b) - est(a) || a.id - b.id).slice(0, 14) : []; },
  scout(p) {
    const c = this.c, u = c.user;
    if (p.sc == null || p.sc >= 2) return 'Tohohle hráče už skauti znají dokonale.';
    if (c.budget[u] < SCOUT_COST) return 'Na skauta nemáš peníze.';
    c.budget[u] = r1(c.budget[u] - SCOUT_COST); p.sc++; this.save(); return '';
  },
  // ---------- obrazovky ----------
  wrap(s, x, y, w, size = 14, col = '#cfd8ea', lh = 20) {
    const ctx = R.ctx; ctx.font = font(size, 'bold'); let line = '';
    for (const wd of String(s).split(' ')) { if (line && ctx.measureText(line + ' ' + wd).width > w) { this.T(line, x, y, size, col); y += lh; line = wd; } else line = line ? line + ' ' + wd : wd; }
    if (line) { this.T(line, x, y, size, col); y += lh; } return y;
  },
  trustCol(v) { return v > 60 ? '#4fd67a' : v >= 30 ? ACC : '#ff7a5a'; },
  drawOffice() {
    const c = this.c, u = c.user, J = this.job(), Rc = c.rec || {}, x0 = R.W / 2 - 610, x1 = R.W / 2 + 20, s = c.streak || 0;
    R.chromeText('VEDENÍ A HISTORIE', R.W / 2, 40, 36);
    this.T(`${this.teamName(u).toUpperCase()}   •   SEZÓNA ${this.seasonStr()}`, R.W / 2, 80, 15, '#8fa6c8', 'center');
    R.panel(x0, 104, 600, 656, 0.9);
    this.T('CÍL SEZÓNY', x0 + 28, 130, 13, '#8fa6c8'); this.T(GOALS[J.goal], x0 + 28, 158, 24, ACC, 'left', '800');
    this.cbar(x0 + 28, 200, 544, J.trust, this.trustCol(J.trust), 'DŮVĚRA VEDENÍ'); this.cbar(x0 + 28, 246, 544, J.rep, '#3ec8ff', 'POVĚST MANAŽERA');
    const mine = c.history, my = (h) => (h.team == null ? u : h.team);
    const L = [`Rival: ${this.teamName(this.rivalOf(u))}`, s ? `Série: ${Math.abs(s)}× ${s > 0 ? 'výhra' : 'prohra'} v řadě` : 'Série: žádná',
      J.trust < 20 ? 'Když důvěra na konci sezóny zůstane pod 20 %, vedení tě odvolá (první sezónu v klubu ne).' : 'S vyšší pověstí přijdou nabídky od lepších klubů.'];
    L.forEach((t, i) => this.T(t, x0 + 28, 304 + i * 26, 14, i === 2 ? '#8fa6c8' : '#cfd8ea'));
    this.T('TROFEJE', x0 + 28, 400, 13, '#8fa6c8');
    this.T(`Tituly: ${mine.filter((h) => h.champ === my(h)).length}     Poháry: ${mine.filter((h) => h.cup === my(h)).length}     Sezón: ${mine.length}`, x0 + 28, 428, 17, '#fff');
    this.T('REKORDY ZA TVÉHO PŮSOBENÍ', x0 + 28, 480, 13, '#8fa6c8');
    [['pts', 'Nejvíc bodů hráče v sezóně'], ['g', 'Nejvíc gólů hráče v sezóně'], ['tpts', 'Nejvíc bodů týmu v základní části'], ['streak', 'Nejdelší série výher']].forEach(([k, t], i) => {
      const r = Rc[k], y = 508 + i * 28; this.T(t, x0 + 28, y, 14, '#cfd8ea'); this.T(r ? `${r.v}  –  ${r.n}, ${r.s}` : '–', x0 + 572, y, 14, r ? '#fff' : '#8fa6c8', 'right');
    });
    if (c.aw && c.aw.length) { this.T('OCENĚNÍ MINULÉ SEZÓNY', x0 + 28, 636, 13, '#8fa6c8'); c.aw.slice(0, 4).forEach((a, i) => this.T(`${a.k}: ${a.name} (${TEAMS[a.t].abbr}) ${a.txt}`, x0 + 28, 660 + i * 23, 13, a.t === u ? ACC : '#cfd8ea')); }
    R.panel(x1, 104, 590, 656, 0.9);
    this.T('HISTORIE SEZÓN', x1 + 24, 130, 13, '#8fa6c8');
    ['SEZÓNA', 'KLUB', 'MÍSTO', 'PLAY-OFF', 'CÍL', 'MISTR'].forEach((t, k) => this.T(t, x1 + [24, 130, 210, 290, 420, 500][k], 160, 12, '#8fa6c8'));
    c.history.slice(-18).reverse().forEach((h, i) => {
      const y = 190 + i * 31, t = my(h);
      this.T(h.season, x1 + 24, y, 14, '#fff'); this.T(TEAMS[t].abbr, x1 + 130, y, 14, '#cfd8ea'); this.T(h.rank + '.', x1 + 210, y, 14, '#fff');
      this.T(h.lv == null ? '' : LV_NAMES[h.lv], x1 + 290, y, 14, h.lv === 4 ? ACC : '#cfd8ea'); if (h.ok != null) this.T(h.ok ? 'splněn' : 'nesplněn', x1 + 420, y, 14, h.ok ? '#4fd67a' : '#ff7a5a');
      this.T(TEAMS[h.champ].abbr, x1 + 500, y, 14, h.champ === t ? ACC : '#cfd8ea');
    });
    if (!c.history.length) this.T('První sezóna ještě neskončila.', x1 + 24, 190, 14, '#cfd8ea');
    this.footer('A / B zpět');
  },
  drawJob() {
    const c = this.c, J = this.job(), E = J.eval, x = R.W / 2 - 480, it = this.jobItems();
    R.chromeText('HODNOCENÍ VEDENÍ', R.W / 2, 60, 40);
    R.panel(x, 104, 960, 620, 0.93);
    this.T(`Cíl sezóny: ${GOALS[E.goal].toLowerCase()}`, R.W / 2, 144, 18, '#cfd8ea', 'center');
    this.T(E.diff >= 1 ? 'CÍL PŘEKONÁN' : E.diff === 0 ? 'CÍL SPLNĚN' : 'CÍL NESPLNĚN', R.W / 2, 186, 30, E.diff >= 0 ? '#4fd67a' : '#ff7a5a', 'center', '800');
    this.T(`${E.rank}. místo v základní části, ${LV_NAMES[E.lv]}`, R.W / 2, 226, 16, '#cfd8ea', 'center');
    this.cbar(x + 180, 262, 600, J.trust, this.trustCol(J.trust), `DŮVĚRA VEDENÍ (${E.dT > 0 ? '+' : '−'}${Math.abs(E.dT)})`);
    this.T(E.fired ? 'Vedení tě odvolalo. Vyber si nové angažmá:' : J.offers.length ? 'O tvoje služby mají zájem i jiné kluby:' : 'Nabídky od lepších klubů zatím nepřišly. Zvyšuj pověst plněním cílů.', R.W / 2, 330, 17, E.fired ? '#ff9a7a' : ACC, 'center');
    it.forEach(([k, o], i) => {
      const y = 384 + i * 76; if (i === this.sel) this.hl(x + 60, y - 28, 840, 64);
      if (!o) { this.T('ZŮSTAT V KLUBU ' + this.teamName(c.user).toUpperCase(), x + 90, y - 4, 19, '#fff'); this.T(`síla týmu ${E.pw}, rozpočet ${money(c.budget[c.user])}`, x + 90, y + 20, 13, '#8fa6c8'); return; }
      App.teamLogo(TEAMS[o.ti], x + 110, y + 4, 0.22);
      this.T('NABÍDKA: ' + this.teamName(o.ti).toUpperCase(), x + 160, y - 4, 19, '#ffd21f'); this.T(`síla týmu ${o.pw}, rozpočet ${money(c.budget[o.ti])}, ${TEAMS[o.ti].conf ? 'Západní' : 'Východní'} konference`, x + 160, y + 20, 13, '#8fa6c8');
    });
    this.footer(E.fired ? '↑↓ výběr   A potvrdit' : '↑↓ výběr   A potvrdit   B zpět na souhrn');
  },
});
