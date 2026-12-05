'use strict';
// ---------- Kariéra: vedení klubu (cíl, důvěra, nabídky), trofeje a historie, skauting draftu, sehranost formací, styl hry, rivalové ----------
// Rozšiřuje objekt Career. Data: c.job (cíl, důvěra, pověst), c.rec (rekordy), c.streak, c.aw (ocenění minulé sezóny),
// u hráčů chem/cw (sehranost a s kým hrál), u hráčů v draftu sq/sc/bio (mlha, úroveň skautingu, zpráva skauta); chybějící se doplní.
// hlášky k příběhu zápasu: [česky, anglicky]; @ = Domácí/Hosté (The home team/The visitors). Hlasy generuje tools/gen_voice.py (STORY).
const STORY = {
  new: ['@ jsou na začátku sezóny, všechno je otevřené.', '@ are just getting their season started.'],
  top: ['@ vedou tabulku.', '@ sit on top of the standings.'],
  high: ['@ se drží v horní části tabulky.', '@ are near the top of the standings.'],
  mid: ['@ jsou uprostřed tabulky.', '@ are in the middle of the pack.'],
  low: ['@ jsou u dna tabulky a body nutně potřebují.', '@ are near the bottom and badly need points.'],
  po: ['Je tu play-off. Každá chyba může rozhodnout.', 'This is the playoffs. Every mistake can decide it.'],
  derby: ['Dnes je to derby, o emoce nebude nouze.', 'This is a rivalry game. Expect plenty of emotion.'],
  hot: ['@ mají skvělou formu, vyhráli několikrát v řadě.', '@ are on a winning streak.'],
  cold: ['@ se trápí, prohráli několikrát v řadě.', '@ are struggling. They have lost several in a row.'],
  press: ['@ jsou pod velkým tlakem, vedení klubu ztrácí trpělivost.', '@ are under huge pressure. The front office is losing patience.'],
  calm: ['@ mají klid na práci, vedení je spokojené.', '@ have the full confidence of the front office.'],
  goal: ['@ vědí, co od nich vedení v této sezóně čeká.', '@ know exactly what is expected of them this season.'],
};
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
  // zápas pod otevřeným nebem: v některých sezónách první domácí zápas ligy (velký stadion, 2,5× víc diváků)
  isOut(m) { return !!(this.c.out && m && m.comp === 'L' && m.h === this.c.user); },
  ach(id) { if (typeof Ach !== 'undefined') Ach.unlock(id); },
  jobStart() {
    const c = this.c, J = this.job(); J.goal = this.goalFor(c.user); J.eval = null; J.offers = null; J.done = false; J.warn = false; c.streak = 0;
    for (const p of c.teams[c.user].players) if (p.chem) p.chem = Math.round(p.chem * 0.6);   // přes léto část sehranosti vyprchá
    this.news(`Vedení klubu určilo cíl sezóny: ${GOALS[J.goal].toLowerCase()}.`);
    c.out = Math.random() < 0.5; if (c.out) this.news('První domácí zápas ligy se letos hraje pod otevřeným nebem na velkém stadionu.');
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
    J.yrs = (J.yrs || 0) + 1; if (J.yrs >= 5) this.ach('loyal'); if (diff >= 0) this.ach('goalS');
    const fired = J.trust < 20 && J.yrs >= 2; if (fired) J.rep = clamp(J.rep - 8, 0, 100);   // první sezónu v klubu vedení neodvolává
    const Pw = this.powers(), P = this.prestiges(Pw), cand = TEAMS.map((_, i) => i).filter((i) => i !== u), can = (i) => P[i] * 85 <= J.rep + 5;
    let off = [];   // po odvolání se ozvou jen slabší kluby, po splněném cíli silnější (podle pověsti)
    if (fired) { off = cand.filter((i) => can(i) && P[i] < P[u]).sort((a, b) => P[b] - P[a]).slice(0, 3); for (const i of cand.slice().sort((a, b) => P[a] - P[b])) if (off.length < 2 && !off.includes(i)) off.push(i); }
    else if (diff >= 0) off = shuffle(cand.filter((i) => P[i] > P[u] + 0.05 && can(i))).slice(0, 2).sort((a, b) => P[b] - P[a]);
    J.offers = off.map((ti) => ({ ti, pw: Math.round(Pw[ti]) }));
    J.eval = { goal: g, lv, diff, dT, fired, rank: S.rank, pw: Math.round(Pw[u]) }; J.done = false;
    // ocenění ligy
    const aw = c.aw = S.aw = this.awards(), mine = aw.filter((a) => a.t === u); if (mine.length) this.ach('award');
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
    const c = this.c, J = this.job(), Pr = this.prestiges(), lv = Math.round(Pr[ti] * 2); if (Pr[ti] > Pr[c.user]) this.ach('promo');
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
    if (this.natDue()) { this.natSetup(); this.pick = 0; return this.go('nat'); }
    if (!c.drafted) { this.draftSetup(); this.go('draft'); } else { this.nextSeason(); this.go('hub'); }
  },
  updJob(ok, back, dt) {
    const J = this.job(), it = this.jobItems(); this.navN(it.length, dt);
    if (ok) { const [k, o] = it[this.sel]; if (o) this.changeClub(o.ti); J.done = true; this.save(); this.afterSummary(); if (o) this.flash('Vítej v novém klubu!'); }
    else if (back && !(J.eval && J.eval.fired)) this.go('summary');
  },
  // ---------- rivalové, série, sehranost (volá advance po každém kole) ----------
  // ---------- příběh zápasu pro komentátora ----------
  // řádky {side, title, sub, cs, en}: první dva zazní v úvodu (domácí, hosté), další o přestávkách (forma, tlak vedení, derby, play-off)
  matchStory(m) {
    const c = this.c, u = c.user, J = this.job(), S = this.standings(), n = S.length, us = m.h === u ? 0 : 1, out = [];
    const L = (side, k, sub) => { const e = STORY[k]; out.push({ side, title: this.teamName(side ? m.a : m.h).toUpperCase(), sub, cs: e[0].replace('@', side ? 'Hosté' : 'Domácí'), en: e[1].replace('@', side ? 'The visitors' : 'The home team') }); };
    [m.h, m.a].forEach((t, side) => {
      const r = S.indexOf(t) + 1;
      if (c.table[t].gp < 3 || r < 1) L(side, 'new', 'SEZÓNA TEPRVE ZAČÍNÁ');
      else L(side, r === 1 ? 'top' : r <= n / 4 ? 'high' : r > n * 0.75 ? 'low' : 'mid', r + '. MÍSTO V TABULCE, ' + c.table[t].pts + ' B.');
    });
    const s = c.streak || 0;
    if (m.comp === 'P') L(us, 'po', 'PLAY-OFF');
    if (this.rivalOf(u) === (us ? m.h : m.a)) L(us, 'derby', 'DERBY S RIVALEM');
    if (s >= 3) L(us, 'hot', 'SÉRIE ' + s + ' VÝHER V ŘADĚ'); else if (s <= -3) L(us, 'cold', -s + ' PROHER V ŘADĚ');
    if (J.trust < 30) L(us, 'press', 'DŮVĚRA VEDENÍ ' + Math.round(J.trust) + ' %'); else if (J.trust > 70) L(us, 'calm', 'DŮVĚRA VEDENÍ ' + Math.round(J.trust) + ' %');
    L(us, 'goal', 'CÍL SEZÓNY: ' + GOALS[J.goal]);
    return out;
  },
  rivalOf(i) { const D = TEAMS.map((t, k) => k).filter((k) => TEAMS[k].div === TEAMS[i].div), n = D.indexOf(i), j = D[n % 2 ? n - 1 : n + 1]; return j != null ? j : D[n - 1]; },
  mgmtRound(um, res) {
    const c = this.c, u = c.user, J = this.job(), K = this.club(), ps = c.teams[u].players, day = c.day || 0; c.day = day + 1;
    if (!um || !res) { J.taskRes = null; return; }
    this.taskEnd(day, um.h === u ? res.hg : res.ag, um.h === u ? res.ag : res.hg, res); this.tradeOffer();
    // sehranost: roste, když formace hraje ve stejném složení; změna ji srazí podle toho, kolik spoluhráčů zůstalo
    for (let L = 0; L < 3; L++) {
      const m = ps.filter((p) => p.role !== 'G' && p.line === L && !(p.inj > 0) && p.plan !== 0), ids = m.map((p) => p.id), full = Math.max(1, ids.length - 1);
      for (const p of m) { const s = (p.cw || []).filter((id) => id !== p.id && ids.includes(id)).length; p.chem = clamp(s >= full ? (p.chem || 0) + 3 : (p.chem || 0) * s / full + 1, 0, 100); p.cw = ids; p.cp = 1; }
    }
    for (const p of ps) { if (!p.cp) p.chem = Math.max(0, (p.chem || 0) - 4); delete p.cp; if (p.chem >= 90) this.ach('chem'); }
    if (K.style === 'heavy') for (const p of ps) if (p.line <= 2) p.fat = clamp(p.fat + 2, 0, 100);
    const home = um.h === u, o = home ? um.a : um.h, won = home ? res.hg > res.ag : res.ag > res.hg, derby = this.rivalOf(u) === o;
    J.trust = clamp(J.trust + (won ? 0.6 : -0.4) * (derby ? 2 : 1), 0, 100);
    if (derby) {
      if (won) this.ach('derby');
      K.fans = clamp(K.fans + (won ? 4 : -4), 0, 100); for (const p of ps) p.mor = clamp(p.mor + (won ? 3 : -3), 0, 100);
      this.news(won ? `DERBY je naše! Fanoušci slaví výhru nad rivalem ${this.teamName(o)}.` : `Prohra v derby s rivalem ${this.teamName(o)} fanoušky bolí.`);
    }
    const s = c.streak = won ? Math.max(1, (c.streak || 0) + 1) : Math.min(-1, (c.streak || 0) - 1);
    if (s >= 5) this.ach('streak');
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
    c.budget[u] = r1(c.budget[u] - SCOUT_COST); p.sc++; if (p.sc >= 2) this.ach('scout'); this.save(); return '';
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

// ---------- úkoly na zápas, uzávěrka přestupů (výměny za výběr v draftu), mistrovství světa ----------
const TASKS = { win: 'vyhraj zápas', w2: 'vyhraj aspoň o dva góly', ga1: 'dostaň nejvýš jeden gól', gf4: 'dej aspoň čtyři góly', reg: 'neprohraj v základní hrací době' };
const NATIONS = { CZE: ['Česko', '#d7141a', '#ffffff', '#11457e'], SVK: ['Slovensko', '#0b4ea2', '#ffffff', '#ee1c25'], CAN: ['Kanada', '#d80621', '#ffffff', '#111111'], USA: ['USA', '#0a3161', '#ffffff', '#b31942'],
  SWE: ['Švédsko', '#fecc02', '#006aa7', '#006aa7'], FIN: ['Finsko', '#f4f4f4', '#003580', '#003580'], RUS: ['Rusko', '#d52b1e', '#ffffff', '#0039a6'] };
Object.assign(Career, {
  poWins() { return clamp(Settings.data.poWins || 2, 2, 4); },   // na kolik vítězství se hraje série play-off
  // úkol vedení na příští zápas (derby vždy, jinak občas); odměna důvěra nebo peníze
  task() {
    const c = this.c, J = this.job(), m = this.userMatch(); if (!m) return null;
    if (!J.task || J.task.day !== (c.day || 0)) {
      const derby = this.rivalOf(c.user) === (m.h === c.user ? m.a : m.h);
      J.task = { day: c.day || 0, k: derby ? 'win' : Math.random() < 0.4 ? pick(Object.keys(TASKS)) : null, cash: Math.random() < 0.5 };
    }
    return J.task.k ? J.task : null;
  },
  taskText(T) { return `ÚKOL VEDENÍ: ${TASKS[T.k]} (odměna ${T.cash ? kc(0.3) : 'důvěra +3'})`; },
  taskEnd(day, my, op, res) {
    const c = this.c, J = this.job(), T = J.task; J.taskRes = null;
    if (!T || !T.k || T.day !== day) return;
    const ok = { win: my > op, w2: my - op >= 2, ga1: op <= 1, gf4: my >= 4, reg: my > op || !!(res.ot || res.so) }[T.k];
    if (ok) { if (T.cash) c.budget[c.user] = r1(c.budget[c.user] + 0.3); else J.trust = clamp(J.trust + 3, 0, 100); } else J.trust = clamp(J.trust - 1, 0, 100);
    if (ok) this.ach('task');
    J.taskRes = { ok, txt: `Úkol vedení (${TASKS[T.k]}) ${ok ? 'splněn: ' + (T.cash ? '+' + kc(0.3) : 'důvěra +3') : 'nesplněn: důvěra −1'}` };
  },
  // ---------- uzávěrka přestupů ----------
  pickOwner(ti) { const k = this.c.pk; return k && k[ti] != null ? k[ti] : ti; },   // komu patří výběr týmu ti v příštím draftu
  // před uzávěrkou (17.–22. kolo) se občas ozve jiný klub: silný chce tvého zkušeného hráče za svůj výběr v draftu a peníze, slabý nabízí oporu za tvůj výběr
  tradeOffer() {
    const c = this.c, u = c.user, ev = this.event();
    if (c.trade || c.phase !== 'season' || ev.k !== 'L' || ev.r < 16 || ev.r >= TRANSFER_LAST_ROUND || Math.random() > 0.45) return;
    const st = this.standings().filter((i) => i !== u), val = (p) => r1(0.3 + Math.max(0, plOvr(p) - 68) * 0.12);
    if (Math.random() < 0.5) {
      const ti = pick(st.slice(0, 6)), mine = c.teams[u].players.filter((p) => p.role !== 'G' && p.age >= 27 && p.line <= 1).sort((a, b) => plOvr(b) - plOvr(a)).slice(0, 5);
      if (!mine.length || this.pickOwner(ti) !== ti) return;
      const p = pick(mine); c.trade = { k: 'sell', ti, id: p.id, cash: val(p) };
    } else {
      const ti = pick(st.slice(-5)), p = c.teams[ti].players.filter((q) => q.role !== 'G' && q.age >= 26).sort((a, b) => plOvr(b) - plOvr(a))[0];
      if (!p || this.pickOwner(u) !== u) return;
      c.trade = { k: 'buy', ti, id: p.id, cash: r1(val(p) * 0.5) };
    }
  },
  tradePlayer() { const T = this.c.trade; return T && this.byId(T.k === 'sell' ? this.c.user : T.ti, T.id); },
  tradeAccept() {
    const c = this.c, u = c.user, T = c.trade, p = this.tradePlayer(); if (!p) { c.trade = null; return 'Nabídka už neplatí.'; }
    const from = T.k === 'sell' ? u : T.ti, to = T.k === 'sell' ? T.ti : u;
    if (T.k === 'buy') { if (T.cash > c.budget[u]) return 'Na tuhle výměnu nemáš peníze.'; this.ensureContract(p); if (this.payroll(u) + p.sal > SAL_CAP) return `Výměna by překročila platový strop ${money(SAL_CAP)}.`; }
    c.teams[from].players.splice(c.teams[from].players.indexOf(p), 1); p.line = 9; delete p.cw; p.chem = 0; c.teams[to].players.push(p);
    c.pk = c.pk || {}; if (T.k === 'sell') c.pk[T.ti] = u; else c.pk[u] = T.ti;
    c.budget[u] = r1(c.budget[u] + (T.k === 'sell' ? T.cash : -T.cash));
    if (c.teams[from].cap === p.id) c.teams[from].cap = null;
    this.fillRoster(from); this.fixNumbers(to); if (T.k === 'sell') this.sortLines(to); else { this.sortLines(from); this.normLines(u); }
    this.migrate(); this.club();
    this.news(T.k === 'sell' ? `Výměna: ${p.first} ${p.name} odchází do ${this.teamName(T.ti)} za jejich výběr v draftu a ${money(T.cash)}.` : `Výměna: přichází ${p.first} ${p.name} z ${this.teamName(T.ti)} za náš výběr v draftu a ${money(T.cash)}.`);
    c.trade = null; this.save(); return '';
  },
  updTrade(ok, back, dt) {
    const c = this.c, next = () => this.go(this.club().ev != null ? 'cevent' : 'hub'); if (!c.trade) return next();
    this.navN(2, dt);
    if (ok) { if (this.sel === 0) { const err = this.tradeAccept(); if (!err) this.ach('trade'); next(); this.flash(err || 'Výměna je hotová.'); } else { c.trade = null; this.save(); next(); } }
  },
  drawTrade() {
    const c = this.c, T = c.trade, p = this.tradePlayer(), x = R.W / 2 - 420; if (!T || !p) return;
    const sell = T.k === 'sell', im = this.cimg('sponsor');
    R.chromeText('UZÁVĚRKA PŘESTUPŮ', R.W / 2, 60, 34);
    R.panel(x, 110, 840, 600, 0.93);
    if (im) this.cdraw(im, x + 20, 126, 800, 220);
    this.T(`NABÍDKA: ${this.teamName(T.ti).toUpperCase()}`, R.W / 2, 384, 24, ACC, 'center', '800');
    this.T(sell ? `Chtějí tvého hráče. Dají svůj výběr v draftu a ${money(T.cash)}.` : `Nabízejí svou oporu za tvůj výběr v příštím draftu a ${money(T.cash)}.`, R.W / 2, 422, 17, '#cfd8ea', 'center');
    this.T(`${p.first} ${p.name}  •  ${ROLE_NAMES[p.role]}, ${p.age} let  •  celkem ${plOvr(p)}, potenciál ${potName(p.pot || 0)}  •  plat ${money(p.sal || 0)}`, R.W / 2, 466, 17, '#fff', 'center');
    const rk = this.standings().indexOf(T.ti) + 1; this.T(`${this.teamName(T.ti)}: ${rk}. místo v tabulce${sell ? ' (výběr silného týmu přijde na řadu pozdě)' : ''}`, R.W / 2, 498, 14, '#8fa6c8', 'center');
    ['PŘIJMOUT VÝMĚNU', 'ODMÍTNOUT'].forEach((t, i) => { const yy = 560 + i * 56; if (i === this.sel) this.hl(x + 40, yy - 20, 760, 44); this.T(t, R.W / 2, yy, 18, '#fff', 'center'); });
    this.footer('↑↓ výběr   A rozhodnout');
  },
  // ---------- mistrovství světa (v létě po každé druhé sezóně) ----------
  natDef(k) { const N = NATIONS[k]; return { city: N[0], name: 'reprezentace', abbr: k, c1: N[1], c2: N[2], c3: N[3], pants: N[3], sym: 'star', conf: 0, div: '', off: 85, def: 85, gk: 85, spd: 85, nat: k }; },
  // sestava země: nejlepší zdraví hráči ligy podle národnosti, díry doplní mladíci
  natRoster(k) {
    const all = this.c.teams.flatMap((t) => t.players).filter((p) => natOf(p) === k && !(p.inj > 0)), used = new Set(), ni = Object.keys(NATIONS).indexOf(k), lines = [[], [], []];
    const num = (n) => { while (used.has(n)) n = 2 + ((n + 7) % 96); used.add(n); return n; };
    const fill = (role, n) => { const out = all.filter((p) => p.role === role).sort((a, b) => plOvr(b) - plOvr(a)).slice(0, n).map((p) => ({ ...p, num: num(p.num), cap: false, nat: k })); for (let j = 0; out.length < n; j++) out.push(this.junior(40 + ni, role, j, used)); return out; };
    for (const role of ROLES) fill(role, 3).forEach((p, i) => lines[i].push({ ...p, line: i }));
    return { lines, goalies: fill('G', 2).map((p, i) => ({ ...p, line: i })) };
  },
  natPower(k) { const R0 = this.natRoster(k), sk = R0.lines.flat(); return sk.reduce((a, p) => a + plOvr(p) * (LINE_W[p.line] || 0.5), 0) / sk.reduce((a, p) => a + (LINE_W[p.line] || 0.5), 0) * 0.75 + plOvr(R0.goalies[0]) * 0.25; },
  natDue() { const c = this.c; return c.season % 2 === 0 && c.natSeason !== c.season; },
  natSetup() { const c = this.c, pw = {}; for (const k in NATIONS) pw[k] = r1(this.natPower(k)); c.nat = { my: null, pw, teams: Object.keys(NATIONS).sort((a, b) => pw[b] - pw[a]), round: 0, rounds: null, champ: null }; c.natSeason = c.season; },
  // pavouk: nejsilnější cizí země má ve čtvrtfinále volný los, ostatní hrají silný se slabým
  natStart(my) {
    const N = this.c.nat; N.my = my;
    const bye = N.teams.find((k) => k !== my), r = N.teams.filter((k) => k !== bye), M = (a, b) => ({ a, b, w: null, s: '' });
    N.rounds = [[{ a: bye, b: null, w: bye, s: 'volný los' }, M(r[2], r[3]), M(r[0], r[5]), M(r[1], r[4])]]; N.round = 0; this.save();
  },
  natMatch() { const N = this.c.nat; return N && N.rounds && !N.champ ? N.rounds[N.round].find((m) => !m.w && (m.a === N.my || m.b === N.my)) || null : null; },
  natSim(m) { const N = this.c.nat, d = (N.pw[m.a] - N.pw[m.b]) * 0.09; let a = poisson(clamp(2.9 + d, 1, 5.5)), b = poisson(clamp(2.9 - d, 1, 5.5)), suf = ''; if (a === b) { suf = ' PP'; if (Math.random() < clamp(0.5 + d * 0.2, 0.2, 0.8)) a++; else b++; } return { a, b, suf }; },
  // dohraje kolo (tvůj zápas výsledkem res, ostatní simulací) a postaví další; po finále rozdá odměny
  natAdvance(res) {
    const c = this.c, N = c.nat, rd = N.rounds[N.round], mine = this.natMatch();
    for (const m of rd) { if (m.w) continue; const r = m === mine && res ? res : this.natSim(m); m.w = r.a > r.b ? m.a : m.b; m.s = `${r.a}:${r.b}${r.suf || ''}`; }
    if (N.round < 2) { N.rounds.push([0, 1].slice(0, rd.length / 2).map((i) => ({ a: rd[i * 2].w, b: rd[i * 2 + 1].w, w: null, s: '' }))); N.round++; }
    else {
      N.champ = rd[0].w; const J = this.job(), won = N.champ === N.my;
      if (won) { this.ach('world'); J.rep = clamp(J.rep + 6, 0, 100); for (const p of c.teams[c.user].players) if (natOf(p) === N.my) p.mor = clamp((p.mor == null ? 60 : p.mor) + 8, 0, 100); }
      this.news(`Mistrovství světa ${c.year + 1} vyhrálo ${NATIONS[N.champ][0]}${won ? ' pod tvým vedením! Pověst +6.' : '.'}`);
      const H = c.history[c.history.length - 1]; if (H) H.nat = N.champ;
    }
    this.save();
  },
  natFinish() { const N = this.c.nat; if (!N.rounds) this.natStart(null); let g = 0; while (!N.champ && g++ < 5) this.natAdvance(null); },
  natPlay() {
    const N = this.c.nat, m = this.natMatch(); if (!m) return;
    let devs = Input.activeDevices(); if (!devs.length) devs = [Input.merged];
    const side = m.a === N.my ? 0 : 1, humans = devs.slice(0, 4).map((d, i) => ({ dev: d, team: side, assist: App.assistFor(d, i) }));
    Sfx.init(); Sfx.resume();
    App.game = new Game({ home: 0, away: 1, humans, ...App.ruleCfg(), shootout: true, defs: [this.natDef(m.a), this.natDef(m.b)], rosters: [this.natRoster(m.a), this.natRoster(m.b)], career: true });
    App.careerMatch = { nat: true }; App.screen = 'game'; App.sel = 0;
  },
  natPlayed(g) {
    let a = g.teams[0].score, b = g.teams[1].score, suf = g.soWinner ? ' SN' : g.period > 3 ? ' PP' : '';
    if (a === b) { suf = ' SN'; if (Math.random() < 0.5) a++; else b++; }
    this.natAdvance({ a, b, suf }); App.careerMatch = null; this.go('nat');
  },
  natItems() { const N = this.c.nat; return !N.rounds ? ['pick', 'skip'] : N.champ ? ['done'] : this.natMatch() ? ['play', 'sim'] : ['rest']; },
  updNat(ok, back, dt) {
    const c = this.c, N = c.nat, it = this.natItems(); this.navN(it.length, dt);
    if (!N.rounds) { const d = App.lr(dt), L = N.teams; if (d) { this.pick = ((this.pick || 0) + d + L.length) % L.length; Sfx.stick(0.4); } }
    if (!ok) return; const k = it[this.sel];
    if (k === 'pick') { this.natStart(N.teams[(this.pick || 0) % N.teams.length]); this.sel = 0; }
    else if (k === 'skip' || k === 'rest') { this.natFinish(); this.sel = 0; }
    else if (k === 'play') this.natPlay();
    else if (k === 'sim') { this.natAdvance(null); this.sel = 0; }
    else if (k === 'done') this.afterSummary();
  },
  drawNat() {
    const c = this.c, N = c.nat, ctx = R.ctx, it = this.natItems(), x0 = R.W / 2 - 560; if (!N) return;
    R.chromeText('MISTROVSTVÍ SVĚTA ' + (c.year + 1), R.W / 2, 50, 40);
    R.panel(x0, 96, 1120, 560, 0.92);
    const flag = (k, x, y, w) => { drawFlag(ctx, k, x, y, w, w * 0.64); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.strokeRect(x, y, w, w * 0.64); };
    if (!N.rounds) {
      const k = N.teams[(this.pick || 0) % N.teams.length], mine = c.teams[c.user].players.filter((p) => natOf(p) === k).length;
      this.T('Po sezóně se hraje turnaj sedmi zemí. Vyber si, koho povedeš: hraje se čtvrtfinále, semifinále a finále.', R.W / 2, 130, 15, '#cfd8ea', 'center');
      N.teams.forEach((q, i) => { const x = x0 + 70 + i * 145, on = q === k; if (on) this.hl(x - 14, 176, 128, 150); flag(q, x + 10, 196, 80); this.T(NATIONS[q][0], x + 50, 274, 16, on ? ACC : '#fff', 'center'); this.T('síla ' + Math.round(N.pw[q]), x + 50, 300, 13, '#8fa6c8', 'center'); });
      this.T(`${NATIONS[k][0]}: ${mine} ${mine === 1 ? 'hráč' : mine >= 2 && mine <= 4 ? 'hráči' : 'hráčů'} z tvého klubu. Za titul roste tvoje pověst a morálka těchto hráčů.`, R.W / 2, 370, 15, '#cfd8ea', 'center');
      const R0 = this.natCache && this.natCache.k === k ? this.natCache.r : (this.natCache = { k, r: this.natRoster(k) }).r;
      this.T('1. formace: ' + R0.lines[0].map((p) => p.name + ' ' + plOvr(p)).join(',  ') + '   •   brankář ' + R0.goalies[0].name + ' ' + plOvr(R0.goalies[0]), R.W / 2, 410, 14, '#fff', 'center');
    } else {
      const xs = [x0 + 40, x0 + 410, x0 + 780];
      N.rounds.forEach((rd, r) => { this.T(ROUND_NAMES[r], xs[r] + 150, 124, 14, '#8fa6c8', 'center'); rd.forEach((m, i) => {
        const gap = 480 / rd.length, y = 150 + gap * i + gap / 2 - 40;
        R.panel(xs[r], y, 300, 80, 0.75);
        [m.a, m.b].forEach((k, j) => { const yy = y + 24 + j * 32; if (!k) { this.T('volný los', xs[r] + 16, yy, 14, '#8fa6c8'); return; } flag(k, xs[r] + 14, yy - 10, 30); this.T(NATIONS[k][0], xs[r] + 56, yy, 16, k === N.my ? ACC : m.w && m.w !== k ? '#8a93a6' : '#fff'); });
        if (m.b) this.T(m.s, xs[r] + 286, y + 40, 16, '#ffd21f', 'right');
      }); });
      if (N.champ) this.T(`VÍTĚZ: ${NATIONS[N.champ][0].toUpperCase()}${N.champ === N.my ? '  –  GRATULUJEME!' : ''}`, R.W / 2, 636, 22, ACC, 'center', '800');
    }
    const lab = { pick: 'VÉST TUHLE ZEMI', skip: 'PŘESKOČIT TURNAJ (NASIMULOVAT)', play: 'HRÁT ZÁPAS', sim: 'SIMULOVAT ZÁPAS', rest: 'DOHRÁT TURNAJ BEZ NÁS', done: 'POKRAČOVAT' };
    it.forEach((k, i) => { const y = 690 + i * 40; if (i === this.sel) this.hl(R.W / 2 - 280, y - 18, 560, 36); this.T(lab[k], R.W / 2, y, 18, i === this.sel ? ACC : '#fff', 'center', '800'); });
    this.footer(!N.rounds ? '◄► země   ↑↓ výběr   A potvrdit' : '↑↓ výběr   A potvrdit');
  },
});
