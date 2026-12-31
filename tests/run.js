#!/usr/bin/env node
'use strict';
// ---------- Testy herní logiky: node tests/run.js [filtr] ----------
// Běží bez prohlížeče a bez npm. Každý test dostane čerstvě načtenou hru (G) se stejnou náhodou.
const { load, playGame, idleDev } = require('./lib');
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
const between = (v, lo, hi, what) => ok(v >= lo && v <= hi, `${what}: ${typeof v === 'number' ? v.toFixed(2) : v} není v rozmezí ${lo}–${hi}`);

test('moduly: metody ze všech souborů game-*.js jsou na třídě Game', (G) => {
  for (const m of ['update', 'handleHumans', 'lineup', 'startPull', 'foul', 'setupFaceoff', 'checkIcing', 'checkOffside', 'passTo', 'shoot', 'pokeResolve', 'movePlayers', 'goalieSaves', 'updatePuck', 'teamThink', 'aiCarrier', 'goal', 'startShootout', 'finish'])
    ok(typeof G.Game.prototype[m] === 'function', 'chybí metoda ' + m);
});

test('zápasy počítač × počítač: doběhnou a čísla dávají smysl', (G) => {
  const N = 8; let goals = 0, shots = 0, pens = 0, offFo = 0, refFar = 0, fo = 0, bad = '';
  const w = G.Game.prototype.whistle; G.Game.prototype.whistle = function (r, s) { if (r === 'OFSAJD' && this.stateT < 1.5) offFo++; return w.call(this, r, s); };
  const rf = G.Game.prototype.resolveFaceoff; G.Game.prototype.resolveFaceoff = function () { fo++; const r = this.dropRef; if (Math.hypot(r.x - this.foSpot[0], r.y - this.foSpot[1]) > 5) refFar++; return rf.call(this); };
  for (let n = 0; n < N; n++) {
    const g = playGame(G, { home: n * 3, away: n * 3 + 1 }, (g) => {
      for (const t of g.teams) { if (t.skaters.length > 6) bad = 'víc než 6 hráčů v poli'; if (g.state === 'play' && t.pulled && t.players.includes(t.goalie)) bad = 'odvolaný brankář je na ledě'; }
      const pk = g.puck; if (!isFinite(pk.x + pk.y + pk.z)) bad = 'puk má neplatnou polohu';
      for (const p of g.all) if (!isFinite(p.x + p.y)) bad = 'hráč má neplatnou polohu';
    });
    ok(g.state === 'final', 'zápas ' + n + ' nedoběhl (stav ' + g.state + ')');
    ok(g.winner, 'zápas ' + n + ' nemá vítěze (prodloužení a nájezdy mají rozhodnout)');
    goals += g.teams[0].score + g.teams[1].score; shots += g.teams[0].shots + g.teams[1].shots; pens += g.teams[0].pim + g.teams[1].pim;
  }
  ok(!bad, bad);
  between(goals / N, 2.5, 11, 'góly na zápas');
  between(shots / N, 15, 60, 'střely na zápas');
  between(pens / N, 0, 7, 'vyloučení na zápas');
  ok(offFo === 0, 'ofsajd těsně po vhazování: ' + offFo + '×');
  ok(refFar === 0, 'rozhodčí daleko od vhazování: ' + refFar + '× z ' + fo);
});

test('počítač: při úniku nebo přečíslení unavený útok nestřídá a puk nenahodí', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true });
  for (let i = 0; i < 600 && g.state !== 'play'; i++) g.update(1 / 60);
  const t = g.teams[0], opp = g.teams[1], s = t.dir, p = t.skaters[0], pk = g.puck;
  const setup = (ahead) => {
    t.change = null; for (const q of t.skaters) { q.stamina = 0.3; q.goBench = false; q.downT = 0; }
    Object.assign(p, { x: s * 30, y: 0, vx: s * 22, vy: 0 }); pk.owner = p; pk.held = null; pk.passTarget = null;
    opp.skaters.forEach((o, i) => Object.assign(o, { x: s * (ahead ? 45 + i * 4 : 5 - i * 4), y: (i - 2) * 6, downT: 0 }));
    t.skaters.slice(1).forEach((q, i) => Object.assign(q, { x: s * (10 - i * 5), y: (i - 1.5) * 8 }));
  };
  setup(false); ok(g.rushOn(p), 'únik nepoznán'); g.teamThink(t); ok(!t.change, 'tým chce střídat, i když jeho hráč ujíždí sám na bránu');
  let dumps = 0; const d = g.dump; g.dump = () => { dumps++; }; t.change = { to: 1, t: 0 };
  for (let i = 0; i < 200; i++) { setup(false); t.change = { to: 1, t: 0 }; p.ai.t = 0; g.aiCarrier && g.aiCarrier(p, 1 / 60); }
  g.dump = d; ok(dumps === 0, 'při úniku puk nahodil ' + dumps + '×');
  setup(true); ok(!g.rushOn(p), 'obránci před hráčem, a přesto „únik“'); g.teamThink(t); ok(t.change, 'bez úniku se unavená formace střídá');
});
test('počítač: hráči necukají (směr se nepřeklápí mezi snímky) a při vlastní přihrávce tým nepřepíná na obranu', (G) => {
  let flips = 0, wob = 0, T = 0; const last = new Map();
  playGame(G, { home: 2, away: 11, periodLen: 120 }, (g) => {
    if (g.state !== 'play') return; T += 1 / 60;
    for (const p of g.all) {
      if (p.isGoalie) continue; const l = last.get(p), m = Math.hypot(p.inX, p.inY), dd = l ? Math.atan2(Math.sin(p.dir - l.dir), Math.cos(p.dir - l.dir)) : 0, sg = Math.abs(dd) > 0.04 ? Math.sign(dd) : 0;
      if (l && m > 0.2 && l.m > 0.2 && p.inX * l.x + p.inY * l.y < 0) flips++;
      if (sg && l.sg && sg !== l.sg && g.time - l.st < 0.35) wob++;
      last.set(p, { x: p.inX, y: p.inY, m, dir: p.dir, sg: sg || (l ? l.sg : 0), st: sg ? g.time : l ? l.st : 0 });
    }
  });
  ok(flips / T < 0.6, 'směr vstupu se překlopil ' + (flips / T).toFixed(2) + '× za sekundu');   // dřív asi 5,6
  ok(wob / T < 6, 'tělo se viklá ' + (wob / T).toFixed(2) + '× za sekundu');   // dřív asi 11
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }), t = g.teams[0], pk = g.puck;
  pk.owner = pk.held = null; pk.x = -t.dir * 40; pk.passTarget = t.skaters[1]; ok(g.attacking(t) && !g.attacking(g.teams[1]), 'přihrávka ve vlastním pásmu se nebere jako útok');
});
test('přihrávky počítače: příjemce jede puku naproti a riziko počítá s rozjetým obráncem', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }), t = g.teams[0], [p, q] = t.skaters, pk = g.puck, os = g.teams[1].skaters; while (g.state !== 'play') g.update(1 / 60);
  for (const o of g.all) if (o !== p && o !== q) Object.assign(o, { x: -70, y: 30, vx: 0, vy: 0 });
  Object.assign(p, { x: -25, y: 0, vx: 0, vy: 0, downT: 0 }); Object.assign(q, { x: 15, y: 0, vx: 0, vy: 0, downT: 0 }); q.ai.ix = q.ai.iy = 0;
  ok(g.laneRisk(p, q) < 0.1, 'volná dráha má riziko'); os[0].x = 0; os[0].y = 14; const r0 = g.laneRisk(p, q); os[0].vy = -28; ok(g.laneRisk(p, q) > r0 + 0.3, 'obránce, který do dráhy najíždí, se nepočítá');
  Object.assign(pk, { owner: null, held: null, x: -15, y: 6, vx: 50, vy: 0, passTarget: q }); for (let i = 0; i < 10; i++) g.aiSkater(q, 1 / 60); ok(q.inY > 0.5, 'příjemce nejede k dráze puku: ' + q.inY.toFixed(2));
});
test('obránci počítače ustupují čelem ke hře (couvají) a předjížděni se otočí', (G) => {
  let T = 0, face = 0; playGame(G, { home: 1, away: 12, periodLen: 120 }, (g) => {
    const o = g.puck.owner; if (g.state !== 'play' || !o || o.isGoalie) return; const t = g.other(o.team), s = t.dir;
    for (const p of t.skaters) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (p.downT > 0 || p.goBench || d > 35 || d < 4 || s * (o.x - p.x) < 2 || s * p.vx > -6) continue; T++; if (Math.cos(Math.atan2(o.y - p.y, o.x - p.x) - p.dir) > 0.5) face++; }
  });
  ok(face / T > 0.3, 'ústup čelem k puku jen ' + (100 * face / T).toFixed(0) + ' %');   // dřív 3 %
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }), t = g.teams[0], s = t.dir, p = t.skaters[0], o = g.teams[1].skaters[0]; g.puck.owner = o; g.time = 50;
  Object.assign(p, { x: 0, y: 0, vx: -s * 15, vy: 0, inX: -s, inY: 0 }); Object.assign(o, { x: s * 18, y: 0, vx: -s * 16, vy: 0 }); ok(g.backpedal(p, 8), 'obránce s odstupem necouvá');
  g.time += 1; Object.assign(o, { x: s * 5, vx: -s * 30 }); ok(!g.backpedal(p, 8), 'předjížděný obránce se neotočil');
});
test('bodyčeky: k zemi pošle jen tvrdý náraz, ostatní hráč ustojí nebo ho jen odstrčí', (G) => {
  let n = 0, down = 0, lie = 0; const h = G.Game.prototype.hit;
  G.Game.prototype.hit = function (a, b, ...r) { n++; const d0 = b.downT; h.call(this, a, b, ...r); if (b.downT > d0 + 0.3) { down++; lie += b.downT; } };
  try { for (let i = 0; i < 3; i++) playGame(G, { home: i * 2, away: i * 2 + 1, periodLen: 300 }); } finally { G.Game.prototype.hit = h; }
  ok(n > 10, 'málo bodyčeků: ' + n);
  { const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }), a = g.teams[0].skaters[0], b = g.teams[1].skaters[0]; a.checkT = 0.3; a.vx = 25; a.hitFT = 0; g.hit(a, b, 25, 1, 0); ok(a.checkT === 0 && a.hitFT > 0.2, 'po nárazu se bodyček utne místo dojetí (hitFT)'); }
  between(down / n, 0.15, 0.65, 'podíl bodyčeků, po kterých hráč spadne');
  ok(lie / Math.max(1, down) < 1.85, 'sražený hráč leží moc dlouho: ' + (lie / down).toFixed(2) + ' s');
});
test('setrvačnost na ledě: zapnutá zpomalí rozjezd a prodlouží dojezd, vypnutá vrátí původní ovládání', (G) => {
  const run = (inertia) => { const g = new G.Game({ home: 0, away: 1, humans: [], silent: true, tempo: 0, inertia }); return { acc: G.PH.ACC, grip: G.PH.GRIP, glide: G.PH.GLIDE }; };
  const on = run(true), off = run(false), def = run(undefined);
  ok(on.acc < off.acc && on.grip < off.grip && on.glide < off.glide, 'setrvačnost nemění fyziku');
  ok(off.acc === 40 && off.grip === 112, 'vypnutá setrvačnost nemá původní hodnoty'); ok(def.acc === on.acc, 'výchozí stav není se setrvačností');
});
test('bruslení z videa: models/skate.json má uzavřený cyklus celého těla', () => {
  const D = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'models', 'skate.json'), 'utf8'));
  ok(D.n >= 16 && D.pp.length === D.n * 3 && D.bones.pelvis && D.bones.thigh_l && D.bones.calf_r, 'chybí pánev nebo nohy');
  for (const [b, a] of Object.entries(D.bones)) { ok(a.length === D.n * 4, b + ': špatný počet vzorků'); for (let i = 0; i < a.length; i += 4) between(Math.hypot(a[i], a[i + 1], a[i + 2], a[i + 3]), 0.98, 1.02, b + ' kvaternion'); }
  for (let i = 0; i < D.n; i++) between(D.pp[i * 3 + 2], -0.6, 0.1, 'výška pánve vůči stoji');
  ok(D.cruise && D.cruise.bones.pelvis && D.cruise.pp.length === D.cruise.n * 3, 'chybí cyklus běžné jízdy');
  ok(D.turn && D.turn.bones.pelvis && D.turn.bonesM.thigh_l && Math.abs(D.turn.s) === 1, 'chybí póza zatáčky nebo její zrcadlo');
  for (const B of [D.turn.bones, D.turn.bonesM]) for (const [b, q] of Object.entries(B)) between(Math.hypot(...q), 0.98, 1.02, 'zatáčka ' + b);
});
test('počítač: při 2 na 1 jede spoluhráč na vzdálenou tyčku před branku, ne za ni; v úniku nestřílí z dálky', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true, offside: false });
  for (let i = 0; i < 600 && g.state !== 'play'; i++) g.update(1 / 60);
  const t = g.teams[0], opp = g.teams[1], s = t.dir, c = t.skaters.find((q) => q.role === 'C'), w = t.skaters.find((q) => q.role === 'LW'), pk = g.puck;
  for (const q of t.skaters) Object.assign(q, { x: s * -40, y: 0, vx: 0, vy: 0, downT: 0 });
  opp.skaters.forEach((o, i) => Object.assign(o, { x: s * (i ? -50 : 62), y: i ? i * 5 : 0, downT: 0 }));   // jediný obránce před nimi
  Object.assign(c, { x: s * 45, y: s * 10, vx: s * 20, vy: 0 }); Object.assign(w, { x: s * 40, y: s * -6, vx: s * 20, vy: 0 }); pk.owner = c; pk.held = null;
  ok(g.rushOn(c), 'přečíslení nepoznáno');
  w.ai.spotT = 0; const [x, y] = g.spotFor(w), u = s * x, v = s * y;
  ok(u < 80 && u > 40, 'spoluhráč míří za branku nebo zůstal vzadu: ' + u.toFixed(0)); ok(v < -1, 'spoluhráč nejede na vzdálenou stranu: ' + v.toFixed(0));
  // únik: před nosičem nikdo → z dálky nevystřelí
  opp.skaters.forEach((o) => { o.x = s * -50; }); Object.assign(c, { x: s * 50, y: 0 }); let shots = 0; const sh = g.shoot; g.shoot = () => { shots++; };
  for (let i = 0; i < 300; i++) { c.ai.t = 0; c.winding = false; pk.owner = c; g.aiCarrier(c, 1 / 60); }
  g.shoot = sh; ok(shots === 0 && !c.winding, 'v úniku střílí z dálky (' + shots + '×)');
});
test('oslava pumpováním pěstí: klip v models/clips.json má paže a platné rotace', () => {
  const C = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'models', 'clips.json'), 'utf8')).pump;
  ok(C && C.dur > 1 && C.fps > 0 && C.bones.upperarm_r && C.bones.lowerarm_r && C.bones.spine_02, 'chybí klip nebo paže');
  const n = Math.floor(C.dur * C.fps) + 1; for (const [b, a] of Object.entries(C.bones)) { ok(a.length === n * 4, b + ': špatný počet snímků'); for (let i = 0; i < a.length; i += 4) between(Math.hypot(a[i], a[i + 1], a[i + 2], a[i + 3]), 0.98, 1.02, b + ' kvaternion'); }
});
test('kariéra – klub: fanoušci, akce, vylepšení, sponzor, událost a vytížení po hráčích; starší uložená pozice se doplní', (G) => {
  const C = G.Career; C.newCareer(0); const c = C.c, u = c.user; delete c.club; for (const p of c.teams[u].players) { delete p.mor; delete p.fat; delete p.lead; }
  const K = C.club(); ok(K.fans === 60 && K.offers.length === 3 && c.teams[u].players.every((p) => p.mor === 60 && p.lead >= 20), 'výchozí hodnoty klubu chybí');
  C.clubAct('sp:1'); ok(K.sponsor && !K.offers, 'sponzor se nepodepsal');
  const b0 = c.budget[u], f0 = K.fans; C.clubRound({ h: u, a: 1 }, { hg: 4, ag: 1 });
  ok(K.fans > f0 && C.teamAvg('mor') > 60 && C.teamAvg('fat') > 0 && c.budget[u] > b0 && K.last.att > 3000, 'výhra doma nezvedla náladu, morálku nebo peníze');
  const fa = C.teamAvg('fat'); K.act = 1; C.clubAct('rest'); ok(C.teamAvg('fat') < fa && K.act === 0, 'regenerace nesnížila únavu'); C.clubAct('train'); ok(K.act === 0, 'druhá akce v kole prošla');
  c.budget[u] = 10; C.clubAct('up:arena'); ok(K.up.arena === 1 && c.budget[u] === 7 && C.capacity() === 11500, 'vylepšení stadionu');
  const p = c.teams[u].players.find((q) => q.line === 0 && q.role === 'C'); p.mor = 100; p.fat = 0; const hi = C.rosterFor(u).lines[0].find((q) => q.id === p.id).at.PRE; p.mor = 20; p.fat = 90; const lo = C.rosterFor(u).lines[0].find((q) => q.id === p.id).at.PRE;
  ok(hi > lo && C.byId(u, p.id).at.PRE <= hi, 'morálka a únava nemění výkon v sestavě');
  G.Input.merged = G.Input.merged || { nav: () => false, pressed: () => false }; K.ev = 2; C.view = 'cevent'; C.sel = 0; const b1 = c.budget[u]; C.updCEvent(true, false, 0); ok(K.ev == null && c.budget[u] > b1 && C.view === 'hub', 'událost se nevyhodnotila');
  // po hráčích: volno vynechá zápas, přesun formací, vytížení mění únavu a rozehranost, zařazení mění morálku
  const st = c.teams[u].players.find((q) => q.line === 0 && q.role === 'LW'); st.plan = 0; ok(!C.rosterFor(u).lines.flat().some((q) => q.id === st.id), 'hráč s volnem je v sestavě'); st.plan = 1;
  ok(C.moveLine(st, 1) && st.line === 1 && c.teams[u].players.some((q) => q.role === 'LW' && q.line === 0), 'přesun o formaci níž'); C.moveLine(st, -1);
  for (const q of c.teams[u].players) { q.fat = 30; q.shp = 60; q.mor = 60; }
  const far = c.teams[u].players.find((q) => q.role === 'LW' && q.line === 2); while (C.moveLine(st, 1)); for (let i = 0; i < 8; i++) for (const q of c.teams[u].players) C.playerRound(q, true, i % 2 === 0, false);
  const top = c.teams[u].players.find((q) => q.role === 'C' && q.line === 0);
  ok(st.line >= 3 && st.shp < 55 && st.mor < 58 && st.fat < 10, 'hvězda na farmě neztrácí rozehranost a náladu: ' + [st.line, st.shp | 0, st.mor | 0, st.fat | 0]); ok(top.fat > 50 && top.shp > 85, 'první formace se neunaví nebo nerozehraje: ' + [top.fat | 0, top.shp | 0]);
  ok(C.formOf(top) !== C.formOf(st), 'forma se neliší'); while (C.moveLine(st, -1));
  for (let i = 0; i < 40 && c.phase !== 'offseason'; i++) C.advance(null); ok(isFinite(K.fans) && isFinite(c.budget[u]) && c.teams[u].players.every((q) => q.fat >= 0 && q.fat <= 100), 'po sezóně jsou hodnoty klubu rozbité');
});
test('prodloužení 3 na 3: nejvýš 4 hráči v poli', (G) => {
  const ep = G.Game.prototype.endPeriod; G.Game.prototype.endPeriod = function () { if (this.period === 3) this.teams[1].score = this.teams[0].score; return ep.call(this); };
  let max = 0, ot = 0;
  for (let n = 0; n < 3; n++) { const g = playGame(G, { home: n, away: n + 5, periodLen: 60 }, (g) => { if (g.period === 4 && g.state === 'play') { ot++; max = Math.max(max, g.teams[0].skaters.length, g.teams[1].skaters.length); } }); ok(g.state === 'final', 'nedoběhl'); }
  ok(ot > 0, 'prodloužení se nehrálo'); ok(max <= 4, 'v prodloužení bylo ' + max + ' hráčů v poli');
});

test('nájezdy: doběhnou, úspěšnost 10–50 %', (G) => {
  let att = 0, gl = 0;
  for (let n = 0; n < 15; n++) {
    const g = new G.Game({ home: n, away: n + 3, periodLen: 60, humans: [], silent: true });
    g.state = 'play'; g.period = 3; g.teams[0].score = g.teams[1].score = 2; g.startShootout();
    for (let t = 0; g.state !== 'final' && t < 300; t += 1 / 60) g.update(1 / 60);
    ok(g.state === 'final' && g.soWinner, 'nájezdy ' + n + ' neskončily');
    for (const a of g.shootout.att) { att += a.length; gl += a.filter(Boolean).length; }
  }
  between(gl / att, 0.1, 0.5, 'úspěšnost nájezdů');
});

test('odvolání brankáře: šest hráčů v poli a brankář mimo led', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [{ dev: idleDev(), team: 0, assist: 0 }], silent: true, periodLen: 120 });
  const T = g.teams[0]; let six = false;
  for (let t = 0; t < 40; t += 1 / 60) { g.update(1 / 60); if (g.state === 'replay') g.endReplay(); if (t > 4) T.wantPull = true; if (T.pulled && T.skaters.length === 6 && !T.players.includes(T.goalie)) six = true; }
  ok(six, 'tým nehrál v šesti bez brankáře');
  T.wantPull = false; for (let t = 0; t < 12; t += 1 / 60) { g.update(1 / 60); if (g.state === 'replay') g.endReplay(); }
  ok(!T.pulled && T.players.includes(T.goalie), 'brankář se nevrátil');
});

test('trestné střílení: faul zezadu v úniku', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true });
  while (g.state !== 'play') g.update(1 / 60);
  const T = g.teams[0], v = T.skaters[0], o = g.teams[1].skaters[0];
  g.puck.owner = v; v.x = T.dir * 60; v.y = 0; for (const q of g.teams[1].skaters) q.x = T.dir * 10;
  g.foul(o, v, 'back');
  ok(g.psPending, 'trestné střílení nebylo nařízeno');
  let was = false; for (let t = 0; t < 30; t += 1 / 60) { g.update(1 / 60); if (g.state === 'shootout') was = true; if (g.state === 'replay') g.endReplay(); }
  ok(was, 'nájezd neproběhl'); ok(!g.shootout && g.state !== 'shootout', 'hra se po trestném střílení nevrátila');
});

test('počítač: stojícímu hráči u mantinelu nebo za brankou puk do chvíle vezme', (G) => {
  for (const diff of [2, 4]) { const g = new G.Game({ home: 3, away: 7, humans: [{ dev: idleDev(), team: 0 }], silent: true, diff, periodLen: 300, penalties: false, injuries: false }); let run = 0, mx = 0;
    for (let i = 0; i < 60 * 120; i++) { g.update(1 / 60); const o = g.puck.owner; run = g.state === 'play' && o && o.ctrl >= 0 ? run + 1 / 60 : 0; mx = Math.max(mx, run); }
    ok(mx < 25, 'obtížnost ' + diff + ': nehybný hráč držel puk ' + mx.toFixed(0) + ' s'); }
});
test('trénink: buly měří reakci a počítá výhry, bránění počítá jen ubráněné pokusy, gól soupeře v přesilovce se nepočítá', (G) => {
  const mk = (practice) => new G.Game({ home: 2, away: 5, humans: [{ dev: idleDev(), team: 0, assist: 0 }], silent: true, practice, penalties: false, offside: false, icing: false });
  let g = mk('fo'); for (let t = 0; t < 40; t += 1 / 60) { g.update(1 / 60); const h = g.humans[0]; if (g.state === 'faceoff' && g.puck.drop && h.foPress < 0 && g.time - g.foDrop > 0.2) h.foPress = 0.2; }
  ok(g.practice.shots >= 7 && g.practice.goals > g.practice.shots * 0.5 && Math.abs(g.practice.sum / g.practice.cnt - 0.2) < 0.01, 'buly: ' + JSON.stringify(g.practice));
  g = mk('def'); ok(g.teams[0].skaters.length === 4 && g.teams[1].skaters.length === 5, 'bránění není 4 na 5');
  for (let i = 0; i < 1200 && g.state !== 'play'; i++) g.update(1 / 60); Object.assign(g.puck, { x: 0, y: 0, z: 0, vx: 0, vy: 0, owner: null }); g.update(1 / 60); ok(g.practice.goals === 1 && g.practice.shots === 1 && g.state === 'stop', 'vyhození se nepočítá jako ubráněné');
  g.state = 'play'; g.puck.history = []; g.goal(-g.teams[0].dir); ok(g.practice.goals === 1 && g.practice.shots === 2, 'inkasovaný gól se započítal jako ubráněný');
  g = mk('pp'); g.state = 'play'; g.puck.history = []; g.goal(-g.teams[0].dir); ok(g.practice.goals === 0, 'gól soupeře v přesilovce se počítá hráči');
});
test('trénink: všechny druhy běží bez chyby', (G) => {
  for (const kind of ['shoot', 'pp', 'def', 'fo', 'so', 'sog']) {
    const g = new G.Game({ home: 2, away: 5, humans: [{ dev: idleDev(), team: 0, assist: 0 }], silent: true, practice: kind, penalties: false, offside: false, icing: false });
    for (let t = 0; t < 60; t += 1 / 60) { g.update(1 / 60); if (g.state === 'replay') g.endReplay(); }
    ok(g.state !== 'final', kind + ': trénink skončil sám');
  }
});

test('icing: odložený čeká na dotyk, okamžitý píská hned', (G) => {
  for (const mode of ['touch', 'instant']) {
    const g = new G.Game({ home: 0, away: 1, humans: [], silent: true, icingMode: mode });
    while (g.state !== 'play') g.update(1 / 60);
    const T = g.teams[0], s = T.dir, p = T.skaters[0], pk = g.puck;
    for (const q of g.all) if (!q.isGoalie) { q.x = -s * 40; q.y = 30; }
    Object.assign(pk, { owner: null, held: null, x: s * 87, y: 20, z: 0, vx: s * 60, vy: 0, vz: 0, lastTouch: p, touchTeam: T, touchX: -s * 30, shot: null, passTarget: null });
    g.icePrev = pk.x; g.thinkAll = () => {};
    for (let i = 0; i < 20 && g.state === 'play' && !g.icing; i++) g.update(1 / 60);
    if (mode === 'touch') ok(g.icing && g.state === 'play', 'odložený icing nezačal čekat na dotyk');
    else ok(g.state === 'stop', 'okamžitý icing nepřerušil hru');
  }
});

test('vhazování v útočném pásmu není ofsajd', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true });
  while (g.state !== 'play') g.update(1 / 60);
  g.puck.x = 0; g.offPrev = 0; g.setupFaceoff(69, 22);
  for (let t = 0; t < 2.5; t += 1 / 60) g.update(1 / 60);
  ok(!g.offsides, 'po vhazování se pískal ofsajd');
});

test('šťouchnutí: zasáhne puk před hráčem, ne za zády', (G) => {
  const mk = (ahead) => {
    const g = new G.Game({ home: 0, away: 1, humans: [], silent: true });
    while (g.state !== 'play') g.update(1 / 60);
    const p = g.teams[0].skaters[0], pk = g.puck; g.thinkAll = () => {}; g.pickups = () => {};
    for (const q of g.all) if (q !== p && !q.isGoalie) { q.x = 60; q.y = 30; }
    Object.assign(p, { x: 0, y: 0, dir: 0, vx: 0, vy: 0, pokeCD: 0 });
    Object.assign(pk, { owner: null, held: null, x: ahead ? 5 : -5, y: 0, z: 0, vx: 0, vy: 0 });
    g.poke(p); for (let i = 0; i < 30; i++) g.update(1 / 60);
    return Math.hypot(pk.vx, pk.vy) > 1 || Math.abs(pk.x - (ahead ? 5 : -5)) > 1;
  };
  ok(mk(true), 'puk před hráčem zůstal ležet'); ok(!mk(false), 'hůl zasáhla puk za zády');
});

test('ovladač: vlastní mapování tlačítek se opravdu použije', (G) => {
  const pad = { index: 0, id: 'Testovací ovladač', connected: true, mapping: '', axes: [0, 0, -1, 0, 0, -1, 0, 0], buttons: Array.from({ length: 12 }, () => ({ pressed: false, value: 0 })) };
  global.navigator.getGamepads = () => [pad];
  G.Input.init(); G.Input.poll(1 / 60);
  const d = G.Input.pads[0];
  pad.buttons[5].pressed = true; G.Input.poll(1 / 60);
  ok(!d.st.a && d.st.rb, 'výchozí rozložení: tlačítko 5 má být RB');
  G.Settings.data.padMaps = { [pad.id]: { a: 5, up: 'h7:-1.00' } }; G.Input.poll(1 / 60);
  ok(d.st.a, 'přemapované tlačítko 5 se nečte jako A');
  pad.axes[7] = -1; G.Input.poll(1 / 60); ok(d.st.up, 'kříž jako osa se nečte');
  ok(!d.st.lt && !d.st.rt, 'spouště v klidu na −1 se čtou jako stisknuté');
  // obecný ovladač se spouštěmi na osách 3/4 (v klidu −1): nesmí se číst jako trvale vychýlená pravá páčka
  const p2 = { index: 1, id: 'Obecný ovladač', connected: true, mapping: '', axes: [0.9, 0, 0, -1, -1, 0], buttons: Array.from({ length: 12 }, () => ({ pressed: false, value: 0 })) };
  global.navigator.getGamepads = () => [pad, p2]; G.Input.poll(1 / 60); G.Input.poll(1 / 60);
  const d2 = G.Input.pads[1]; ok(d2.st.lx > 0.5, 'levá páčka obecného ovladače se nečte');
  ok(!d2.st.rx && !d2.st.ry, 'spouště v klidu se čtou jako pravá páčka: ' + d2.st.rx + ' ' + d2.st.ry);
  p2.axes[4] = 0.2; p2.axes[2] = 0.8; G.Input.poll(1 / 60); ok(d2.st.rx > 0.5 && Math.abs(d2.st.ry) < 0.1, 'pravá páčka na osách 2/5 se nečte');
  pad.axes[3] = 0.7; G.Input.poll(1 / 60); ok(d.st.rx > 0.5, 'pravá páčka linuxového rozložení (osy 3/4) se nečte'); pad.axes[3] = 0;
  global.navigator.getGamepads = () => [pad];
  G.Settings.data.kbMaps = [{}, { a: ['KeyP'] }]; G.Input.applyKb();
  ok(G.Input.kb[1].map.a[0] === 'KeyP', 'vlastní klávesa hráče 2 se nepoužila');
});

test('curling: síla rotace a vlastnosti kamene (váha, vyvážení, tření) mění dráhu, nárazy a přesnost', (G) => {
  const C = G.CURL, [kl, tezky, lehky, presny, drsny] = G.STONES, run = (spin, st, pts) => G.curlPath(C.HOG1, 0, G.curlV0(G.curlW(C.TEE - C.HOG1, st.m), st.m), 0, spin, false, null, pts, st.grip);
  ok(run(1.5, kl).y > run(1, kl).y + 1 && run(1, kl).y > run(0.5, kl).y + 1, 'víc rotace nedává ostřejší oblouk');
  ok(Math.abs(run(1, kl).x - C.TEE) < 1.5 && Math.abs(run(1, tezky).x - C.TEE) < 1.5 && Math.abs(run(1, lehky).x - C.TEE) < 1.5, 'síla „do domu“ nesedí pro různě těžké kameny');
  // tření: drsný kámen zatočí víc a dřív, přesný (hladký) méně
  const half = (st) => { const pts = []; const r = run(1, st, pts); return pts[Math.floor(pts.length / 2)][1] / r.y; };
  ok(run(1, drsny).y > run(1, presny).y + 0.5 && half(drsny) > half(presny) + 0.04, 'tření nemění tvar dráhy');
  // váha: těžší kámen má nižší nejvyšší rychlost a při nárazu odhodí stojící kámen dál
  ok(G.curlV0(1, tezky.m) < G.curlV0(1, kl.m) - 1 && G.curlV0(1, lehky.m) > G.curlV0(1, kl.m) + 1, 'váha nemění nejvyšší rychlost');
  const hit = (m) => { const g = new G.Curling({ home: 0, away: 1, humans: [], silent: true }), A = g.teams[0], B = g.teams[1];
    g.stones = [{ team: A, x: 40, y: 0, vx: 10, vy: 0, spin: 0, m, grip: 1, moving: true, out: false }, { team: B, x: 42, y: 0, vx: 0, vy: 0, spin: 0, m: 1, grip: 1, moving: false, out: false }]; g.cur = g.stones[0];
    for (let i = 0; i < 600; i++) g.stepStones(1 / 120); return g.stones.map((s) => s.x); };
  const hh = hit(tezky.m), hl = hit(lehky.m);
  ok(hh[1] > hl[1] + 2 && hh[0] > hl[0] + 1, 'těžký kámen neodhodil stojící dál než lehký: ' + hh.map((v) => v.toFixed(1)) + ' × ' + hl.map((v) => v.toFixed(1)));
  // vyvážení: přesný kámen má menší rozptyl odhodu
  const scat = (i) => { const g = new G.Curling({ home: 0, away: 1, humans: [{ dev: idleDev(), team: 0 }, { dev: idleDev(), team: 1 }], silent: true, stone: i }); let s = 0; const T = g.teams[0];
    for (let k = 0; k < 60; k++) { g.T = T; g.aim = { y: 0, spin: 1, w: g.wDraw }; g.stones = []; g.release(); const a0 = (() => { let lo = -0.35, hi = 0.35; for (let q = 0; q < 22; q++) { const a = (lo + hi) / 2; if (G.curlPath(C.HOG1, 0, Math.cos(a) * g.v0, Math.sin(a) * g.v0, 1, false, C.TEE, null, T.stone.grip).yAt < 0) lo = a; else hi = a; } return (lo + hi) / 2; })(); s += (g.ang - a0) ** 2; }
    return Math.sqrt(s / 60); };
  const sp = scat(3), sd = scat(4); ok(sp < sd * 0.6, 'přesný kámen není přesnější: ' + sp.toFixed(4) + ' × ' + sd.toFixed(4));
  // ovládání: RB přidává rotaci jen do stropu podle tření, Y otáčí směr, počítač hraje klasickým kamenem
  const keys = new Set(), dev = { st: { lx: 0, ly: 0 }, pressed: (b) => keys.has(b) };
  const g = new G.Curling({ home: 0, away: 1, humans: [{ dev, team: 0 }], silent: true, stone: 3 }); g.hammer = 1; g.nextThrow(); g.update(3);
  ok(g.T === g.teams[0] && g.T.stone === presny && g.teams[1].stone === kl, 'kámen se nepřiřadil hráči (nebo ho dostal i počítač)');
  const press = (b) => { keys.add(b); g.update(1 / 60); keys.clear(); };
  for (let i = 0; i < 6; i++) press('rb'); ok(g.aim.spin === 1, 'hladký kámen dostal víc rotace, než dovolí tření: ' + g.aim.spin);
  press('lb'); ok(g.aim.spin === 0.5, 'LB neubralo rotaci'); press('lb'); ok(g.aim.spin === 0.5, 'rotace klesla pod nejnižší stupeň'); press('y'); ok(g.aim.spin === -0.5, 'Y neotočilo směr rotace');
});

test('přenos: záznam má druhý pomalejší průchod z jiné kamery, při přerušení se ukáže srovnání týmů', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true });
  for (let i = 0; i < 400; i++) g.update(1 / 60);
  while (g.rec.length < 200) g.update(1 / 60);
  g.startReplay(); ok(g.state === 'replay' && g.replay.pass === 0 && ['net', 'low'].includes(g.replay.cam), 'záznam nezačal');
  let passes = 0, f1 = 0, n = 0; for (; g.state === 'replay' && n < 5000; n++) { const p0 = g.replay.pass; g.update(1 / 60); if (g.replay && g.replay.pass && !p0) { passes++; f1 = g.replay.f; } }
  ok(passes === 1 && f1 > 50 && g.state !== 'replay', 'druhý průchod záznamu: ' + passes + ', stav ' + g.state);
  const h = new G.Game({ home: 0, away: 1, humans: [], silent: true }); while (h.state !== 'play') h.update(1 / 60);
  const r = Math.random; Math.random = () => 0.1; h.time = 100; h.whistle('test', [0, 0]); Math.random = r;
  ok(h.tv && ['shots', 'hits', 'fo'].includes(h.tv.k), 'srovnání týmů se neukázalo'); h.tv.t = 0; h.whistle('test', [0, 0]); ok(h.tvT === 100, 'srovnání se opakuje hned znovu');
});

test('počítač: v přesilovce hraje 1-3-1, v oslabení čtverec, obranu posouvá podle střel člověka', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }); while (g.state !== 'play') g.update(1 / 60);
  const A = g.teams[0], B = g.teams[1], s = A.dir, by = (r) => A.skaters.find((p) => p.role === r);
  B.skaters.pop();   // soupeř hraje ve čtyřech
  const c = by('C'); g.puck.owner = c; c.x = s * 60; c.y = 0; g.puck.x = c.x; g.puck.y = 0;
  const sp = (p) => { p.ai.spotT = 0; const q = g.spotFor(p); return [s * q[0], s * q[1]]; };
  const ld = sp(by('LD')), rw = sp(by('RW')), lw = sp(by('LW')), rd = sp(by('RD'));
  ok(ld[0] < 45 && Math.abs(ld[1]) < 9, 'obránce v přesilovce není uprostřed na modré: ' + ld.map((v) => v.toFixed(0)));
  ok(rw[0] > 74 && Math.abs(rw[1]) < 9, 'nikdo necloní před brankou: ' + rw.map((v) => v.toFixed(0)));
  ok(lw[1] > 14 && rd[1] < -14, 'hráči nejsou na hrazení: ' + lw[1].toFixed(0) + ' ' + rd[1].toFixed(0));
  const box = B.skaters.map((p) => { const q = g.spotFor(p); return [B.dir * q[0], B.dir * q[1]]; });
  ok(box.every((q) => q[0] < -52 && Math.abs(q[1]) < 22), 'oslabení nebrání ve čtverci před brankou: ' + JSON.stringify(box.map((q) => q.map(Math.round))));
  // učení: člověk střílí pořád z jedné strany
  const h = new G.Game({ home: 0, away: 1, humans: [{ dev: idleDev(), team: 0, assist: 0 }], silent: true });
  ok(h.shotSide(h.teams[0]) === 0, 'bez střel není co se učit');
  for (let i = 0; i < 6; i++) h.shotLog.push({ team: h.teams[0], u: 60, v: 15, res: 'save' });
  ok(h.shotSide(h.teams[0]) * h.teams[0].dir > 3 && h.shotSide(h.teams[1]) === 0, 'počítač se nenaučil stranu střel (nebo se „učí“ i proti počítači)');
});

test('dresy: tým se střihem podle předlohy hraje doma v druhé barvě, soupeř zůstává rozlišitelný', (G) => {
  const fla = G.TEAMS.findIndex((t) => t.abbr === 'FLA'), g = new G.Game({ home: fla, away: 0, humans: [], silent: true }), [h, a] = g.teams;
  ok(h.jersey === h.def.c2 && h.stripe === h.def.c1, 'Florida nehraje doma v námořnické modré');
  ok(a.jersey !== h.jersey && h.numCol && h.trim && h.helmet, 'barvy dresů nejsou úplné nebo se shodují');
  const g2 = new G.Game({ home: 0, away: fla, humans: [], silent: true }); ok(g2.teams[0].jersey === g2.teams[0].def.c1, 'tým bez výměny barev změnil dres');
});

test('brankář: puk často udrží, vyráží do rohů, střelu čte předem a netočí se za pukem', (G) => {
  let saves = 0, held = 0, slot = 0; const P = G.Game.prototype, o = P.save;
  P.save = function (g, sp, on, c) { o.call(this, g, sp, on, c); if (!on) return; saves++; const pk = this.puck; if (pk.held === g) held++; else if (Math.abs(pk.vy) < Math.abs(pk.vx) * 0.8) slot++; };
  try { for (let i = 0; i < 4; i++) playGame(G, { home: i, away: i + 7, periodLen: 180 }); } finally { P.save = o; }
  between(held / saves, 0.15, 0.55, 'podíl udržených puků'); between(slot / saves, 0.05, 0.45, 'podíl dorážek před bránu');   // dřív 0,05 udržených
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }), k = g.teams[1].goalie, s = Math.sign(k.x), pk = g.puck; while (g.state !== 'play') g.update(1 / 60);
  for (const p of g.all) if (!p.isGoalie) { p.x = -s * 60; p.y = 30; }
  const d0 = s > 0 ? Math.PI : 0; k.dir = d0; g.goalieSaves = () => {}; Object.assign(pk, { owner: null, held: null, x: k.x - s * 25, y: 0, z: 0.1, vx: s * 80, vy: 5, vz: 0, shot: { by: g.teams[0].skaters[0], team: g.teams[0], flat: true, dist: 25 } });
  let ant = 0, turn = 0; for (let i = 0; i < 24; i++) { g.goalieMove(k, 1 / 60); pk.x += pk.vx / 60; pk.y += pk.vy / 60; if (s * (k.x - pk.x) > 0) ant = Math.max(ant, k.ant); turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(k.dir - d0), Math.cos(k.dir - d0)))); }
  ok(ant > 0.5, 'brankář střelu nečte předem: ' + ant.toFixed(2)); ok(turn < 0.6, 'brankář se protočil za pukem: ' + turn.toFixed(2));
});
test('brankář: druh zákroku odpovídá střele (rozklek, beton, lapačka, vyrážečka) a sleduje puk', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }); while (g.state !== 'play') g.update(1 / 60);
  const gk = g.teams[0].goalie, pk = g.puck, lx = -Math.sin(gk.dir), ly = Math.cos(gk.dir);
  const sv = (side, z) => { pk.owner = null; pk.held = null; pk.x = gk.x + lx * side; pk.y = gk.y + ly * side; pk.z = z; pk.vx = 0; pk.vy = 0; pk.shot = null; g.save(gk, 30, false); return gk.saveKind; };
  ok(sv(0.3, 0.2) === 1, 'nízká střela doprostřed není rozklek'); ok(sv(2.2, 0.2) === 4 && gk.saveL > 1.5, 'nízká střela stranou není vykopnutý beton');
  ok(sv(1.5, 2.5) === 2 && Math.abs(gk.saveZ - 2.5) < 0.01, 'vysoká střela vlevo není lapačka'); ok(sv(-1.5, 2.5) === 3 && gk.saveL < 0, 'vysoká střela vpravo není vyrážečka');
  pk.x = gk.x + lx * 30 - Math.cos(gk.dir) * -20; pk.y = gk.y + ly * 30; g.state = 'play'; g.goalieMove(gk, 1 / 60);
  ok(gk.trk > 0.3 && gk.near > 0 && gk.near <= 1, 'brankář nesleduje puk: ' + gk.trk + ' ' + gk.near);
});

test('nástup a hvězdy zápasu: hráči dojedou na svá místa, po zápase tři hvězdy a pak tabulka', (G) => {
  const sf = G.Game.prototype.sfx, sy = G.Game.prototype.say; G.Game.prototype.sfx = () => {}; G.Game.prototype.say = () => {};
  try {
    const g = new G.Game({ home: 0, away: 1, humans: [], periodLen: 20 }); const sk = g.all.filter((p) => !p.isGoalie), tgt = sk.map((p) => [p.x, p.y]);
    for (let i = 0; i < 60 * 8; i++) g.update(1 / 60);   // 7 s záběrů na stadion, pak nástup
    ok(g.state === 'intro' && g.lineupShow && sk.some((p, i) => Math.hypot(p.x - tgt[i][0], p.y - tgt[i][1]) > 10), 'hráči při nástupu nevyjíždějí');
    for (let i = 0; i < 60 * 6 && g.state === 'intro'; i++) g.update(1 / 60);
    ok(g.state === 'faceoff' && !g.lineupShow && sk.every((p, i) => Math.hypot(p.x - tgt[i][0], p.y - tgt[i][1]) < 0.01), 'po nástupu nejsou hráči na buly');
    const h = new G.Game({ home: 0, away: 1, humans: [], periodLen: 20 }); for (let i = 0; i < 45; i++) h.update(1 / 60); h.confirm(); for (let i = 0; i < 60 && h.state === 'intro'; i++) h.update(1 / 60); ok(h.state === 'faceoff', 'nástup nejde přeskočit');
    g.teams[0].score = 2; const n = g.all.length; g.finish();
    ok(g.state === 'final' && g.starShow && g.all.length === 3 && g.all.every((p) => p.celebT > 0), 'tři hvězdy nevyjely');
    g.confirm(); ok(g.starShow, 'hvězdy jdou odkliknout hned'); for (let i = 0; i < 70; i++) g.update(1 / 60); g.confirm();
    ok(!g.starShow && g.all.length === n && !g.over, 'po hvězdách není závěrečná tabulka'); for (let i = 0; i < 100; i++) g.update(1 / 60); g.confirm(); ok(g.over, 'zápas nejde ukončit');
  } finally { G.Game.prototype.sfx = sf; G.Game.prototype.say = sy; }
});

test('souboj u mantinelu: přetlačování trvá, silnější a mačkající hráč vyhrává častěji, vždy skončí', (G) => {
  const run = (pa) => { const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }); while (g.state !== 'play') g.update(1 / 60); g.thinkAll = () => {};
    const a = g.teams[0].skaters[0], b = g.teams[1].skaters[0], pk = g.puck; for (const q of g.all) if (q !== a && q !== b && !q.isGoalie) { q.x = 0; q.y = 0; }
    a.x = 60; a.y = 40; b.x = 61; b.y = 40.5; pk.owner = null; pk.x = 60.5; pk.y = 41; pk.vx = pk.vy = 0; a.chk = b.chk = 1; a.mass = b.mass = 1;
    g.battle = { a, b, t: 0, pa, pb: 0 }; let n = 0, lean = false; for (; g.battle && n < 400; n++) { g.updateBattle(1 / 60); if (a.battleT > 0 && b.battleT > 0) lean = true; }
    return { n, lean, win: g.puck.owner === a }; };
  let wa = 0, wp = 0, tmin = 999, tmax = 0; for (let i = 0; i < 60; i++) { const r = run(0), q = run(4); ok(r.lean, 'hráči se v souboji neopírají'); ok(r.n < 400 && q.n < 400, 'souboj neskončil'); tmin = Math.min(tmin, r.n); tmax = Math.max(tmax, r.n); if (r.win) wa++; if (q.win) wp++; }
  ok(tmin >= 30 && tmax <= 100, 'délka souboje mimo rozsah: ' + tmin + '–' + tmax + ' snímků');
  between(wa, 18, 42, 'vyrovnaný souboj není vyrovnaný'); ok(wp > wa + 6, 'mačkání tlačítka nepomáhá: ' + wp + ' × ' + wa);
});

test('spolukomentátor: po gólu a na konci třetiny vybere postřeh, který existuje v nahrávkách', (G) => {
  const fs = require('fs'), man = JSON.parse(fs.readFileSync(require('path').join(__dirname, '..', 'sounds', 'voice-en2', 'manifest.json'), 'utf8'));
  ok(Object.keys(man).length >= 20 && Object.values(man).every((f) => fs.existsSync(require('path').join(__dirname, '..', 'sounds', 'voice-en2', f))), 'chybí nahrávky druhého hlasu');
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }); while (g.state !== 'play') g.update(1 / 60);
  const seen = new Set(); for (let i = 0; i < 6; i++) { g.state = 'play'; g.puck.lastTouch = g.teams[i % 2].skaters[0]; g.goal(i % 2 ? -1 : 1); seen.add(g.lastColor); g.state = 'play'; }
  g.teams[0].shots = 12; g.teams[1].shots = 2; g.period = 1; g.endPeriod(); seen.add(g.lastColor);
  ok(seen.size >= 3 && [...seen].every((t) => man[t]), 'postřeh bez nahrávky: ' + [...seen].filter((t) => !man[t]).join(' | '));
});

test('útok: počítač nenahazuje bez důvodu, spoluhráči člověka najíždějí dopředu a sprintují', (G) => {
  // nahození v zápasech počítač × počítač je vzácné
  let dumps = 0; const d0 = G.Game.prototype.dump; G.Game.prototype.dump = function (p) { dumps++; return d0.call(this, p); };
  try { for (let n = 0; n < 3; n++) { const g = new G.Game({ home: n * 3, away: n * 3 + 1, humans: [], silent: true, periodLen: 120 }); for (let t = 0; g.state !== 'final' && t < 3000; t += 1 / 60) { g.update(1 / 60); if (g.state === 'periodEnd') g.nextPeriod(); if (g.state === 'replay') g.endReplay(); } } } finally { G.Game.prototype.dump = d0; }
  ok(dumps / 3 < 14, 'počítač nahazuje moc často: ' + (dumps / 3).toFixed(1) + ' za zápas');
  // člověk veze puk středním pásmem: křídla jsou před ním a jedou naplno
  const g = new G.Game({ home: 0, away: 1, humans: [{ dev: idleDev(), team: 0, assist: 0 }], silent: true, offside: false }); while (g.state !== 'play') g.update(1 / 60);
  const A = g.teams[0], s = A.dir, me = g.humans[0].player, lw = A.skaters.find((p) => p.role === 'LW' && p !== me) || A.skaters.find((p) => p.role === 'RW');
  for (const q of g.teams[1].skaters) { q.x = -s * 60; q.y = 0; } me.x = 0; me.y = 0; g.puck.owner = me; g.puck.x = 0; g.puck.y = 0; lw.x = -s * 10; lw.y = 15; lw.stamina = 1; lw.ai.spotT = 0;
  const sp = g.spotFor(lw); ok(s * sp[0] > 28, 'křídlo nenajíždí před hráče s pukem: ' + (s * sp[0]).toFixed(0));
  for (let i = 0; i < 12; i++) g.aiSkater(lw, 1 / 60); ok(lw.turbo && Math.hypot(lw.inX, lw.inY) > 0.9, 'křídlo se do útoku neloudá: turbo ' + lw.turbo);
});

test('vyloučený hráč nezmizí: z místa faulu odjede na trestnou lavici', (G) => {
  const sf = G.Game.prototype.sfx, sy = G.Game.prototype.say, sc = G.Game.prototype.color; G.Game.prototype.sfx = () => {}; G.Game.prototype.say = () => {}; G.Game.prototype.color = () => {};
  try {
    const g = new G.Game({ home: 0, away: 1, humans: [], periodLen: 300 }); for (let i = 0; i < 60 * 16 && g.state !== 'play'; i++) g.update(1 / 60);
    const p = g.teams[1].skaters[0]; p.x = 30; p.y = 0; g.assess({ team: p.team, player: p, type: 'hook' });
    const pn = g.penalties[0]; ok(Math.hypot(p.x - 30, p.y) < 0.1 && g.boxPlayers().includes(p), 'vyloučený hráč se přenesl na lavici naráz');
    g.update(1 / 60); for (let i = 0; i < 80; i++) g.update(1 / 60); const mid = Math.hypot(p.x - pn.bx, p.y - pn.by);
    ok(mid > 2 && mid < Math.hypot(30 - pn.bx, pn.by) - 2 && p.spdN > 1, 'hráč na lavici neodjíždí');
    for (let i = 0; i < 120; i++) g.update(1 / 60); ok(Math.hypot(p.x - pn.bx, p.y - pn.by) < 0.01, 'hráč na trestnou lavici nedojel');
  } finally { G.Game.prototype.sfx = sf; G.Game.prototype.say = sy; G.Game.prototype.color = sc; }
});

test('arkádový režim: rozdíly mezi hráči jsou zhruba trojnásobné, běžný režim se nemění', (G) => {
  const mk = (arcade) => new G.Game({ home: 0, away: 1, humans: [], silent: true, arcade }), a = mk(false), b = mk(true);
  const sp = (g, k) => { const v = g.teams[0].roster.filter((p) => !p.isGoalie).map((p) => p[k]); return Math.max(...v) - Math.min(...v); };
  for (const k of ['spd', 'pow', 'acc']) between(sp(b, k) / sp(a, k), 2.7, 3.3, 'rozpětí ' + k);
  between(sp(b, 'chk') / sp(a, 'chk'), 2, 3.3, 'rozpětí chk');   // sílu v soubojích dál upravují povahy hráčů
  ok(a.teams[0].roster.every((p) => p.spd > 0.9 && p.spd < 1.09), 'běžný režim má jiné rozpětí rychlosti');
  ok(b.teams[0].roster.concat(b.teams[1].roster).every((p) => p.spd > 0.7 && p.spd < 1.25 && p.gk == null || (p.gk > 0.92 && p.gk <= 1.036)), 'arkádové hodnoty mimo rozumné meze');
  const g = b; for (let t = 0; g.state !== 'final' && t < 3000; t += 1 / 60) { g.update(1 / 60); if (g.state === 'periodEnd') g.nextPeriod(); if (g.state === 'replay') g.endReplay(); }
  ok(g.state === 'final' && g.all.every((p) => isFinite(p.x + p.y)), 'arkádový zápas nedoběhl');
});

test('couvání: držené LT nebo LB dá obranný postoj, pravá páčka ne; ťuknutí LB střídá', (G) => {
  ok(G.Input.padMap({ id: 'x', mapping: 'standard' }).bk === 4, 'couvání není ve výchozím mapování na LB');
  const st = { lx: 0, ly: 0, rx: 0, ry: 0 }, dev = { st, pressed: () => false };
  const g = new G.Game({ home: 0, away: 1, humans: [{ dev, team: 0, assist: 0 }], silent: true, autoChange: false }); while (g.state !== 'play') g.update(1 / 60);
  const p = g.humans[0].player; g.puck.owner = g.teams[1].skaters[0]; let n = 0; g.requestChange = () => { n++; };
  st.rx = 1; g.handleHumans(1 / 60); ok(p.stance == null, 'pravá páčka pořád zapíná obranný postoj'); st.rx = 0;
  st.lt = true; g.handleHumans(1 / 60); ok(p.stance != null, 'LT nedává obranný postoj'); st.lt = false;
  st.bk = st.lb = true; for (let i = 0; i < 40; i++) g.handleHumans(1 / 60); ok(p.stance != null, 'držené LB nedává couvání'); st.bk = st.lb = false; g.handleHumans(1 / 60);
  ok(n === 0 && p.stance == null, 'držení LB vystřídalo formaci'); st.lb = true; for (let i = 0; i < 5; i++) g.handleHumans(1 / 60); st.lb = false; g.handleHumans(1 / 60); ok(n === 1, 'ťuknutí LB nestřídá');
});

test('tempo akcí: zpomalí zatáčení, švih a reakce, nejvyšší rychlost bruslení nechá', (G) => {
  const fast = new G.Game({ home: 0, away: 1, humans: [], silent: true, tempo: 0 }), f = { grip: G.PH.GRIP, maxv: G.PH.MAXV, sw: fast.swT };
  const calm = new G.Game({ home: 0, away: 1, humans: [], silent: true, tempo: 2 });
  ok(G.PH.GRIP < f.grip * 0.75 && calm.swT > f.sw * 1.3 && calm.ak < 0.7, 'klidné tempo nezpomalilo zatáčení a švih');
  ok(G.PH.MAXV === f.maxv, 'tempo změnilo nejvyšší rychlost bruslení');
  const def = new G.Game({ home: 0, away: 1, humans: [], silent: true }); ok(def.ak === 0.8, 'výchozí tempo není střední');
});

test('ofsajd a tělo: spoluhráč před modrou brzdí a z pásma se vrací, nosič kryje puk, hláška se zapíše k hráči', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [{ dev: idleDev(), team: 0, assist: 0 }], silent: true }); while (g.state !== 'play') g.update(1 / 60);
  const A = g.teams[0], s = A.dir, me = g.humans[0].player, w = A.skaters.find((p) => p !== me && p.role[1] !== 'D');
  for (const q of g.teams[1].skaters) { q.x = -s * 70; q.y = 0; } me.x = 0; me.y = 0; g.puck.owner = me; g.puck.x = 0; g.puck.y = 0;
  w.x = s * (G.RINK.BLUE_X - 3); w.y = 15; w.vx = s * 22; w.vy = 0; g.aiSkater(w, 1 / 60);
  ok(s * w.inX < 0, 'křídlo před modrou nebrzdí, i když puk je ještě ve středním pásmu');
  w.x = s * (G.RINK.BLUE_X + 4); w.vx = 0; for (let i = 0; i < 12; i++) g.aiSkater(w, 1 / 60); ok(s * w.inX < -0.5, 'hráč v ofsajdu se nevrací');
  // krytí puku: soupeř zleva → puk na pravou stranu
  const c = g.teams[1].skaters[0], o = A.skaters.find((p) => p !== me); c.x = 0; c.y = 20; c.dir = 0; c.vx = c.vy = 0; g.puck.owner = c; o.x = 0; o.y = 24; o.downT = 0;
  for (let i = 0; i < 30; i++) g.aiCarrier(c, 1 / 60); ok(c.stk && c.stk[0] < -0.5, 'nosič nekryje puk tělem: ' + JSON.stringify(c.stk));
  g.pop('TEST', me.x, me.y); ok(me.note === 'TEST' && me.noteT === g.time, 'hláška se nezapsala k ovládanému hráči');
});

test('stahovačka: rychlé přehození pravé páčky s pukem udělá úkrok, pomalé ne', (G) => {
  const run = (gap) => { const st = { lx: 0, ly: 0, rx: 0, ry: 0 }, dev = { st, pressed: () => false };
    const g = new G.Game({ home: 0, away: 1, humans: [{ dev, team: 0, assist: 0 }], silent: true }); while (g.state !== 'play') g.update(1 / 60); g.thinkAll = () => {};
    const p = g.humans[0].player; g.puck.owner = p; p.dir = 0; p.vx = p.vy = 0; let pops = 0; const po = g.pop.bind(g); g.pop = (t, ...a) => { if (t === 'STAHOVAČKA') pops++; po(t, ...a); };
    const side = (v, n) => { for (let i = 0; i < n; i++) { st.rx = v; g.puck.owner = p; g.time += 1 / 60; g.handleHumans(1 / 60); } };
    side(1, 6); side(0, gap); side(-1, 6); return pops; };
  ok(run(3) === 1, 'rychlé přehození páčky neudělalo stahovačku'); ok(run(40) === 0, 'pomalé přehození udělalo stahovačku');
});

test('sprint se rozjíždí postupně a po siréně hra chvíli dojíždí', (G) => {
  const g = new G.Game({ home: 0, away: 1, silent: true }); while (g.state !== 'play') g.update(1 / 60); g.thinkAll = () => {};
  const p = g.all.find((o) => !o.goalie); p.x = -60; p.y = 0; g.puck.owner = null; g.puck.x = 80; g.puck.y = 30; g.puck.vx = g.puck.vy = 0;
  const run = (n, turbo) => { for (let i = 0; i < n; i++) { p.inX = 1; p.inY = 0; p.turbo = turbo; p.boost = 1; p.stamina = 1; p.ctrl = 0; g.movePlayers(1 / 60); } return Math.hypot(p.vx, p.vy); };
  const v0 = run(240, false); p.x = -60; const v1 = run(12, true); const v2 = run(120, true);
  ok(v2 > v0 * 1.18, 'sprint nepřidal rychlost: ' + v0.toFixed(1) + ' → ' + v2.toFixed(1));
  ok(v1 - v0 < (v2 - v0) * 0.35, 'sprint zrychlil skokem: po 0,2 s ' + (v1 - v0).toFixed(1) + ' z ' + (v2 - v0).toFixed(1));
  p.ctrl = -1; g.clock = 0.01; g.update(1 / 30); ok(g.state === 'horn', 'po vypršení času není stav siréna: ' + g.state);
  for (let i = 0; i < 60; i++) g.update(1 / 60); ok(g.state === 'horn', 'přestávka přišla hned po siréně');
  for (let i = 0; i < 120; i++) g.update(1 / 60); ok(g.state === 'periodEnd', 'po siréně nepřišla přestávka: ' + g.state);
});

test('kariéra: mladík na farmě roste rychleji než ve třetí formaci; střela je i na RT/RB, sprint na LT', (G) => {
  const C = G.Career; C.newCareer(0); const t = C.c.teams[C.c.user], grow = (line) => { let sum = 0; for (let k = 0; k < 60; k++) { const p = t.players.find((q) => q.role !== 'G'); const at = { ...p.at }, age = p.age, pot = p.pot, ln = p.line; p.age = 19; p.pot = 99; for (const a in p.at) p.at[a] = 60; p.line = line; C.develop(); for (const a in p.at) sum += p.at[a] - 60; p.at = at; p.age = age; p.pot = pot; p.line = ln; } return sum; };
  const f = grow(3), l3 = grow(2); ok(f > l3 * 1.4, 'farma nepřidává víc než třetí formace: ' + f + ' × ' + l3);
  const m = G.Input.padMap({ id: 'x', mapping: 'standard' }); ok(m.sh === 7 && m.rt === 6 && m.lb === 4, 'výchozí mapování: střela RT, sprint LT, střídání LB');
  const st = { lx: 0, ly: 0, rx: 0, ry: 0 }, down = new Set(), dev = { st, pressed: (b) => down.has(b) };
  const g = new G.Game({ home: 0, away: 1, humans: [{ dev, team: 0, assist: 0 }], silent: true }); while (g.state !== 'play') g.update(1 / 60);
  const p = g.humans[0].player; for (const b of ['sh', 'rb']) { g.puck.owner = p; p.winding = false; down.add(b); st[b] = true; g.handleHumans(1 / 60); ok(p.winding, 'tlačítko ' + b + ' nezačalo střelu'); down.clear(); st[b] = false; g.handleHumans(1 / 60); ok(!p.winding, 'puštění ' + b + ' nevystřelilo'); }
});

test('strkanice jsou vypnuté: po odpískání žádná nevznikne', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true });
  for (let i = 0; i < 600 && g.state !== 'play'; i++) g.update(1 / 60);
  const rnd = Math.random; Math.random = () => 0; g.whistle('ZAKRYTÝ PUK', [60, 10]); Math.random = rnd;
  ok(!g.scrum, 'strkanice vznikla');
});

test('buly: vhození v náhodnou chvíli, mačkání dokola nepomáhá, včasný stisk ano', (G) => {
  const d = idleDev(), g = new G.Game({ home: 2, away: 2, humans: [{ dev: d, team: 0 }], diff: 2, silent: true }); d.prev = {}; d.pressed = (k) => !!d.st[k] && !d.prev[k]; const waits = [];
  const run = (press) => { let w = 0; for (let i = 0; i < 200; i++) { g.setupFaceoff(0, 0); let t = 0, seen = null; while (g.state === 'faceoff' && t < 6) { d.prev = { ...d.st }; if (g.puck.drop && seen == null) { seen = t; waits.push(t); } d.st.a = press(t, seen); g.update(1 / 60); t += 1 / 60; } if (g.puck.lastTouch && g.puck.lastTouch.team === g.teams[0]) w++; } d.st.a = false; return w / 200; };
  const mash = run((t) => Math.floor(t * 10) % 2 === 0), good = run((t, s) => s != null && t - s > 0.2), none = run(() => false);
  ok(good > none + 0.15 && mash < none + 0.05, 'včas ' + good + ', nic ' + none + ', mačkání ' + mash); ok(Math.max(...waits) - Math.min(...waits) > 0.8, 'vhození je pořád stejně načasované');
});
test('buly v obranném pásmu: vyhrané stažení dojede k vlastnímu obránci, soupeř ho hned nesebere', (G) => {
  let wins = 0, toD = 0, lost = 0;
  for (let k = 0; k < 160; k++) {
    const dev = { st: { lx: 0, ly: 0, rx: 0, ry: 0 }, pressed: () => false };
    const g = new G.Game({ home: k % 8, away: 8 + k % 8, humans: [{ dev, team: 0, assist: 0 }], silent: true }); while (g.state !== 'play') g.update(1 / 60);
    const s = g.teams[0].dir; g.whistle('X', [-s * 69, 22 * (k % 2 ? 1 : -1)]); while (g.state !== 'faceoff') g.update(1 / 60);
    let won = false;   // 1,1 s od vhození (čekání na vhození je pokaždé jiné)
    for (let i = 0; i < 66; i++) { const st0 = g.state; g.update(1 / 60); if (g.state === 'faceoff') i = 0;
      if (st0 === 'faceoff' && g.state === 'play') { won = g.puck.lastTouch && g.puck.lastTouch.team === g.teams[0]; if (won) wins++; else break; }
      const o = g.puck.owner; if (won && o) { if (o.team === g.teams[0] && o.role[1] === 'D') toD++; else if (o.team !== g.teams[0]) lost++; else continue; break; } }
  }
  ok(wins > 40 && toD / wins > 0.6, 'stažený puk nedojede k obránci: ' + toD + ' z ' + wins);
  ok(lost / wins < 0.25, 'soupeř po vyhraném buly hned bere puk: ' + lost + ' z ' + wins);
});

test('plexisklo: náraz hráče do mantinelu rozkmitá sklo', (G) => {
  const g = new G.Game({ home: 0, away: 1, silent: true }); while (g.state !== 'play') g.update(1 / 60); g.thinkAll = () => {};
  const p = g.teams[0].skaters[0]; p.x = 0; p.y = G.RINK.HW - 2; p.vx = 0; p.vy = 25; p.inX = 0; p.inY = 1;
  for (let i = 0; i < 20; i++) g.movePlayers(1 / 60);
  ok(g.gHits && g.gHits.length && g.gHits[0].a > 0.1, 'náraz nezaznamenán');
});

test('pády z motion capture: models/falls.json má celé snímky pro pád i vstávání', () => {
  const F = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'models', 'falls.json'), 'utf8'));
  for (const k of ['F', 'B']) {
    const D = F[k], n = D.nf + D.nu; ok(D && D.nf > 10 && D.nu > 40 && D.fps > 0, 'chybí klip ' + k);
    ok(D.pp.length === n * 3 && D.bones.pelvis && D.bones.thigh_l, 'klip ' + k + ': chybí pánev nebo nohy');
    for (const [b, a] of Object.entries(D.bones)) { ok(a.length === n * 4, k + ' ' + b + ': špatný počet snímků'); for (let i = 0; i < a.length; i += 4) between(Math.hypot(a[i], a[i + 1], a[i + 2], a[i + 3]), 0.98, 1.02, k + ' ' + b + ' kvaternion'); }
    between(D.pp[D.nf * 3 - 1], 0, 0.4, k + ': po pádu pánev není u ledu'); between(D.pp[n * 3 - 1], 0.8, 1.0, k + ': po vstávání hráč nestojí');
  }
});

test('vyloučení: hráč jede na lavici dvířky a po trestu se na led vrátí on sám', (G) => {
  const g = new G.Game({ home: 0, away: 1 }); g.silent = false; while (g.state !== 'play') g.update(1 / 60); g.silent = true;
  const t = g.teams[0], p = t.skaters.find((q) => !q.isGoalie); p.x = 20; p.y = 10;
  g.assess({ player: p, team: t, type: 'hook' });
  const pn = g.penalties[0]; ok(pn && pn.player === p, 'trest se nezapsal');
  g.silent = false; let through = false;
  for (let i = 0; i < 200; i++) { g.update(1 / 60); if (Math.abs(p.y) > G.RINK.HW - 0.5 && Math.abs(p.x - pn.bx) > 1.5) through = true; }
  g.silent = true; ok(!through, 'hráč jel přes mantinel mimo dvířka');
  ok(Math.abs(p.x - pn.bx) < 0.1 && Math.abs(p.y - pn.by) < 0.1, 'hráč nedojel na lavici');
  g.endPenalty(pn, true); ok(t.skaters.includes(p) && p.onIce && !p.inBox, 'na led se nevrátil vyloučený hráč');
  ok(t.skaters.filter((q) => q.role === p.role).length === 1, 'na stejném postu jsou dva hráči');
});

test('kariéra – vedení: start ve slabém klubu, cíl a důvěra, ocenění, nabídky, odvolání a změna klubu', (G) => {
  const C = G.Career, L = C.startTeams(), ovr = (i) => G.teamRatings(i).OVR, rest = G.TEAMS.map((_, i) => i).filter((i) => !L.includes(i));
  ok(L.length === 8 && Math.max(...L.map(ovr)) <= Math.min(...rest.map(ovr)), 'startovní kluby nejsou osm nejslabších');
  C.newCareer(L[0]); const c = C.c, J = C.job(), u0 = c.user;
  ok(J.goal >= 0 && J.goal <= 4 && J.trust === 55 && J.rep <= 30, 'cíl / důvěra / pověst na začátku: ' + JSON.stringify(J));
  const rv = C.rivalOf(u0); ok(rv !== u0 && G.TEAMS[rv].div === G.TEAMS[u0].div && C.rivalOf(rv) === u0, 'rival není ze stejné divize');
  C.simToEnd(); const E = J.eval, H = c.history[c.history.length - 1];
  ok(E && E.goal === J.goal && E.dT !== 0 && H.team === u0 && H.lv >= 0 && typeof H.ok === 'boolean', 'sezóna se nevyhodnotila');
  ok(c.summary.aw.length >= 3 && c.summary.aw.every((a) => a.name && a.txt) && c.rec.pts.v > 0 && c.rec.tpts.v > 0, 'chybí ocenění nebo rekordy');
  // dobrá pověst a splněný cíl → nabídka od silnějšího klubu; přestup změní klub i ligu
  J.rep = 100; J.trust = 60; J.goal = 0; c.summary.rank = 1; C.jobEnd();
  const P = C.prestiges(); ok(!J.eval.fired && J.offers.length >= 1 && J.offers.every((o) => P[o.ti] > P[u0]), 'nepřišla nabídka od lepšího klubu');
  const nt = J.offers[0].ti; C.changeClub(nt);
  ok(c.user === nt && c.league.includes(nt) && c.league.length === 16 && c.teams[nt].players.every((p) => p.yrs >= 2 && p.mor != null) && J.trust === 55, 'změna klubu');
  C.draftSetup(); C.draftFinish(null); C.nextSeason();
  ok(c.schedule.every((rd) => rd.some(([h, a]) => h === nt || a === nt)) && C.userMatch(), 'nový klub nemá rozpis zápasů');
  // nízká důvěra → odvolání, nabídky existují a zůstat nejde
  C.simToEnd(); J.trust = 5; J.goal = 4; C.jobEnd();
  ok(J.eval.fired && J.offers.length >= 2 && C.jobItems().every((q) => q[1]), 'odvolání bez nabídek nebo s možností zůstat');
  J.rep = 100; J.trust = 5; C.jobEnd(); const P2 = C.prestiges(); ok(J.offers.some((o) => P2[o.ti] < P2[c.user]), 'po odvolání chybí nabídka slabšího klubu');
  // starší uložená kariéra bez vedení
  delete c.job; delete c.rec; const J2 = C.job(); ok(J2.trust === 55 && J2.goal != null && J2.rep >= 10, 'vedení se do starší kariéry nedoplnilo');
});
test('kariéra – skauting draftu, sehranost formací, styl hry a derby', (G) => {
  const C = G.Career; C.newCareer(3); const c = C.c, u = c.user, K = C.club(), ps = c.teams[u].players;
  // skauting: odhad vždy obsahuje skutečnou hodnotu, skaut ho za peníze zpřesní
  C.draftSetup(); const D = c.draft;
  for (const p of D.pool) { ok(p.bio && p.sc === 0, 'chybí zpráva skauta'); for (const k of [...Object.keys(p.at), 'pot']) { const [a, b] = C.fogR(p, k), v = k === 'pot' ? p.pot : p.at[k]; ok(a <= v && v <= b && b - a >= 10, 'odhad ' + k + ' neobsahuje skutečnost'); } }
  const p0 = C.draftList()[0], b0 = c.budget[u]; ok(!C.scout(p0) && !C.scout(p0) && C.scout(p0), 'skaut jde poslat právě dvakrát');
  ok(Math.abs(c.budget[u] - (b0 - 0.2)) < 0.01 && C.fogT(p0, 'pot') === String(p0.pot) && C.ovrT(p0) === String(G.plOvr(p0)), 'plný skauting neukáže přesné hodnoty');
  C.draftFinish(p0);
  // sehranost: stejné složení ji zvedá, výměna hráče ji srazí; zvedá formu
  const m = { h: u, a: (u + 9) % 32 }, w = { hg: 3, ag: 1 }; for (let i = 0; i < 5; i++) C.mgmtRound(m, w);
  const a = ps.find((p) => p.role === 'C' && p.line === 0), b = ps.find((p) => p.role === 'C' && p.line === 1), ch = a.chem;
  ok(ch >= 12 && C.lineChem(0) >= 12 && C.formOf({ ...a, chem: 100 }) > C.formOf({ ...a, chem: 0 }) + 0.03, 'sehranost neroste: ' + ch);
  a.line = 1; b.line = 0; C.mgmtRound(m, w); ok(a.chem < ch * 0.5 && ps.find((p) => p.role === 'LW' && p.line === 0).chem < ch, 'výměna centra sehranost nesrazila');
  ok(c.streak === 6 && c.rec.streak.v === 6, 'série výher: ' + c.streak);
  // styl hry: v simulaci mění útok a obranu, do zápasu se předá
  const S0 = C.strength(u), at = (st) => { K.style = st; return C.styleFx(u, C.strength(u)); };
  ok(at('gun').att > S0.att + 1 && at('gun').def < S0.def - 1 && at('trap').def > S0.def + 2 && C.styleFx(5, C.strength(5)).att === C.strength(5).att, 'styl hry nemění sílu');
  const g = new G.Game({ home: u, away: 5, humans: [], silent: true, styles: ['trap', null], rosters: [C.rosterFor(u), C.rosterFor(5)] });
  ok(g.teams[0].style === 'trap' && g.teams[1].style === G.teamStyle(5), 'styl se do zápasu nepředal');
  // derby: výhra nad rivalem zvedne fanoušky i důvěru víc, na stadion přijde víc lidí
  const rv = C.rivalOf(u), J = C.job(), run = (o) => { K.fans = 50; J.trust = 50; c.streak = 0; C.mgmtRound({ h: u, a: o }, w); return [K.fans, J.trust]; };
  const d1 = run(rv), d0 = run((u + 9) % 32); ok(d1[0] > d0[0] + 3 && d1[1] > d0[1] && C.attendance(true) > C.attendance(false), 'derby nemá větší váhu');
  // zápas pod otevřeným nebem: jen první domácí zápas ligy, 2,5× víc diváků, pak se příznak smaže; starší uložená pozice (bez c.out) hraje v hale
  const o = (u + 9) % 32, hm = { h: u, a: o, comp: 'L' }; c.out = true;
  ok(C.isOut(hm) && !C.isOut({ h: o, a: u, comp: 'L' }) && !C.isOut({ h: u, a: o, comp: 'C' }), 'venku se hraje jen domácí zápas ligy');
  const g2 = new G.Game({ home: u, away: o, humans: [], silent: true, outdoor: C.isOut(hm) }); ok(g2.cfg.outdoor === true, 'venkovní stadion se do zápasu nepředal');
  K.fans = 50; const base = C.attendance(false); C.clubRound(hm, w);
  ok(K.last.att > base * 2.2 && c.out === false && c.news[0].includes('otevřeným nebem'), 'venkovní zápas nemá víc diváků: ' + K.last.att + ' / ' + base);
  delete c.out; ok(!C.isOut(hm), 'stará pozice bez příznaku');
  // výzvy kariéry: výhra v derby, vyprodaný stadion (venku), každá výzva má odznak v atlasu
  ok(G.Ach.got.derby && G.Ach.got.crowd, 'výzvy kariéry se neodemkly');
  ok(G.ACH.length === 36 && new Set(G.ACH.map((a) => a[0])).size === 36, 'výzev má být 36 a bez duplicit');
});
test('kariéra – úkol vedení, výměna za výběr v draftu, série play-off podle nastavení', (G) => {
  const C = G.Career; C.newCareer(3); const c = C.c, u = c.user, J = C.job();
  // úkol na zápas: splnění přidá důvěru nebo peníze, nesplnění důvěru ubere
  c.day = 5; J.task = { day: 5, k: 'w2', cash: false }; J.trust = 50; C.mgmtRound({ h: u, a: 9 }, { hg: 4, ag: 1 });
  ok(J.taskRes.ok && J.trust > 53 && c.day === 6, 'splněný úkol nepřidal důvěru: ' + J.trust);
  J.task = { day: 6, k: 'ga1', cash: true }; const b0 = c.budget[u]; J.trust = 50; C.mgmtRound({ h: u, a: 9 }, { hg: 3, ag: 2 });
  ok(!J.taskRes.ok && c.budget[u] === b0 && J.trust < 50.6, 'nesplněný úkol: ' + J.trust);
  ok(C.task() === null || G.TEAMS[0] && C.task().day === c.day, 'úkol na další zápas');
  // prodej hráče za výběr: hráč odejde, přibude výběr soupeře a peníze, v draftu vybírám dvakrát
  const p = c.teams[u].players.find((q) => q.role === 'C' && q.line === 0), n0 = c.teams[u].players.length, b1 = c.budget[u];
  c.trade = { k: 'sell', ti: 10, id: p.id, cash: 1.5 }; ok(C.tradeAccept() === '', 'výměna neprošla');
  ok(!c.teams[u].players.includes(p) && c.teams[10].players.includes(p) && C.pickOwner(10) === u && Math.abs(c.budget[u] - b1 - 1.5) < 0.01 && !c.trade, 'prodej za výběr');
  ok(c.teams[u].players.filter((q) => q.role === 'C').length >= 3 && C.rosterFor(u).lines.every((l) => l.length === 5), 'po výměně chybí centr');
  C.simToEnd(); C.draftSetup(); const D = c.draft; ok(D.order.filter((i) => i === u).length === 2, 'v draftu nemám dva výběry');
  const n1 = c.teams[u].players.length; ok(C.draftFinish(C.draftList()[0]) === false && c.draft, 'po prvním výběru draft skončil');
  ok(C.draftFinish(C.draftList()[0]) === true && !c.draft && !c.pk && c.teams[u].players.length >= n1 + 1, 'druhý výběr');
  // koupě za můj výběr: v dalším draftu nevybírám
  C.nextSeason(); const q = c.teams[20].players.filter((x) => x.role !== 'G').sort((a, b) => G.plOvr(b) - G.plOvr(a))[0]; c.budget[u] = 20;
  c.trade = { k: 'buy', ti: 20, id: q.id, cash: 1 }; const e = C.tradeAccept(); ok(e === '' ? c.teams[u].players.includes(q) && C.pickOwner(u) === 20 : /strop/.test(e), 'koupě za výběr: ' + e);
  // série play-off na 3 vítězství
  G.Settings.data.poWins = 3; C.simToEnd(); ok(c.po.rounds.every((rd) => rd.every((s) => Math.max(s.wa, s.wb) === 3)), 'série se nehrála na 3 vítězství'); G.Settings.data.poWins = 2;
});
test('mistrovství světa: sestavy podle národnosti, pavouk, zápas s vlastními týmy; brankář s pomocí hráče', (G) => {
  const C = G.Career; C.newCareer(3); const c = C.c; C.simToEnd(); C.job().done = true; c.season = 2;
  ok(C.natDue(), 'turnaj se má hrát po každé druhé sezóně'); C.natSetup(); const N = c.nat;
  ok(N.teams.length === 7 && !C.natDue(), 'sedm zemí');
  for (const k of N.teams) { const R = C.natRoster(k), all = [...R.lines.flat(), ...R.goalies]; ok(R.lines.every((l) => l.length === 5) && R.goalies.length === 2 && new Set(all.map((p) => p.num)).size === 17, k + ': sestava nebo čísla');
    ok(all.filter((p) => !p.junior).every((p) => G.natOf(p) === k), k + ': cizinec v sestavě'); }
  C.natStart('CZE'); ok(N.rounds[0].filter((m) => m.w).length === 1 && C.natMatch(), 'pavouk');
  const m = C.natMatch(), g = new G.Game({ home: 0, away: 1, humans: [], silent: true, periodLen: 20, defs: [C.natDef(m.a), C.natDef(m.b)], rosters: [C.natRoster(m.a), C.natRoster(m.b)] });
  for (let t = 0; t < 15; t += 1 / 60) g.update(1 / 60);
  ok(g.teams[0].def.abbr === m.a && g.teams[1].def.nat === m.b, 'zápas nemá národní týmy');
  const r0 = C.job().rep; C.natAdvance(m.a === 'CZE' ? { a: 5, b: 0 } : { a: 0, b: 5 }); ok(N.round === 1 && C.natMatch(), 'postup do semifinále');
  C.natAdvance(C.natMatch().a === 'CZE' ? { a: 3, b: 1 } : { a: 1, b: 3 }); C.natAdvance(C.natMatch().a === 'CZE' ? { a: 2, b: 1 } : { a: 1, b: 2 });
  ok(N.champ === 'CZE' && C.job().rep === Math.min(100, r0 + 6) && C.natItems()[0] === 'done', 'vítězství v turnaji');
  // brankář: s volbou gkManual pravá páčka posune cíl brankáře, bez ní ne
  const run = (man) => { const q = new G.Game({ home: 3, away: 8, humans: [], silent: true, gkManual: man }); for (let t = 0; t < 4; t += 1 / 60) q.update(1 / 60); q.state = 'play'; const gk = q.teams[0].goalie; q.puck.owner = null; Object.assign(q.puck, { x: 0, y: 0, vx: 0, vy: 0 });
    gk.hIn = { x: 0, y: 1 }; for (let i = 0; i < 30; i++) q.updateGoalies ? q.updateGoalies(1 / 60) : q.update(1 / 60); return gk.ai.ty; };
  ok(run(true) > run(false) + 1, 'ruční brankář se neposunul');
});
test('kariéra: dvě sezóny s draftem a smlouvami', (G) => {
  const C = G.Career; C.newCareer(4); const c = C.c;
  for (let s = 0; s < 2; s++) {
    C.simToEnd(); ok(c.phase === 'offseason', 'sezóna neskončila');
    C.draftSetup(); C.draftFinish(c.draft.pool[0]);
    for (const p of c.teams[c.user].players) if (p.yrs <= 1) C.extend(p, 2);
    C.nextSeason();
    const t = c.teams[c.user];
    for (const r of G.ROLES) ok(t.players.filter((p) => p.role === r).length >= 3, 'na postu ' + r + ' chybí hráči');
    ok(t.players.filter((p) => p.role === 'G').length >= 2, 'chybí brankáři');
    ok(t.players.some((p) => p.id === t.cap), 'tým nemá kapitána');
    ok(isFinite(C.payroll(c.user)), 'výplaty nejsou číslo');
  }
  const R = C.rosterFor(c.user);
  ok(R.lines.length === 3 && R.lines.every((l) => l.length === 5) && R.goalies.length === 2, 'sestava pro zápas není 3×5 + 2');
  const g = new G.Game({ home: c.user, away: (c.user + 1) % 32, humans: [], silent: true, periodLen: 30, rosters: [R, C.rosterFor((c.user + 1) % 32)] });
  for (let t = 0; t < 20; t += 1 / 60) g.update(1 / 60);
});

test('uložená kariéra ze starší verze se doplní (smlouvy, potenciál, kapitán)', (G) => {
  const C = G.Career; C.newCareer(7);
  for (const t of C.c.teams) { delete t.cap; for (const p of t.players) { delete p.sal; delete p.yrs; delete p.pot; } }
  C.save(); C.c = null; ok(C.load(), 'kariéra se nenačetla');
  const t = C.c.teams[7];
  ok(t.cap != null && t.players.every((p) => p.sal > 0 && p.yrs >= 1 && p.pot > 0), 'chybějící údaje se nedoplnily');
});

// hráč řízený „člověkem“ s nastavitelným ovladačem
function humanGame(G, cfg = {}) {
  const dev = { st: { lx: 0, ly: 0, rx: 0, ry: 0 }, down: new Set(), pressed(b) { return this.down.has(b); } };
  const g = new G.Game({ home: 0, away: 1, humans: [{ dev, team: 0, assist: 0 }], silent: true, ...cfg });
  while (g.state !== 'play') g.update(1 / 60);
  return { g, dev, h: g.humans[0] };
}

test('po střele se X nepočítá jako bodyček (žádný faul z mačkání)', (G) => {
  const { g, dev, h } = humanGame(G), p = h.player;
  g.puck.owner = p; g.shoot(p, 0, false, null, false);
  dev.down.add('x'); g.handleHumans(1 / 60); dev.down.clear();
  ok(!(p.checkT > 0), 'hned po střele začal bodyček');
  for (let i = 0; i < 50; i++) g.update(1 / 60);
  p.checkCD = 0; dev.down.add('x'); g.handleHumans(1 / 60);
  ok(p.checkT > 0 || g.puck.owner === h.player, 'bodyček nefunguje ani později');
});

test('zlomená hůl: hráč je chvíli bez hole a nesebere puk', (G) => {
  const { g, h } = humanGame(G), p = h.player, pk = g.puck;
  pk.owner = p; g.breakStick(p, 0, 100);
  ok(p.noStick > 0 && pk.owner === null, 'hůl se nezlomila');
  g.thinkAll = () => {}; for (const q of g.all) if (q !== p && !q.isGoalie) { q.x = -60; q.y = 30; }
  Object.assign(p, { x: 0, y: 0, vx: 0, vy: 0 }); Object.assign(pk, { x: 1, y: 0, vx: 0, vy: 0, z: 0 });
  for (let i = 0; i < 60; i++) { p.pickCD = 0; g.update(1 / 60); }
  ok(pk.owner !== p, 'hráč bez hole sebral puk');
  for (let i = 0; i < 60 * 7; i++) g.update(1 / 60);
  ok(!(p.noStick > 0), 'hráč nedostal novou hůl');
});

test('střídání: hráč s pukem zůstává řízený, dokud nepřihraje', (G) => {
  const { g, h } = humanGame(G, { autoChange: false }), T = g.teams[0], p = h.player, pk = g.puck;
  pk.owner = p; g.requestChange(T, true);
  for (let i = 0; i < 60 * 12 && g.state === 'play'; i++) { pk.owner = p; for (const q of g.teams[1].skaters) { q.x = -T.dir * 70; q.y = -30; } g.update(1 / 60); }   // spoluhráči mezitím vystřídají, soupeř je daleko
  ok(h.player === p && p.onIce, 'řízení přeskočilo na jiného hráče, i když měl puk');
  pk.owner = null; pk.x = 80; pk.y = 0; pk.passTarget = null;
  for (let i = 0; i < 60 && g.state === 'play'; i++) g.update(1 / 60);
  ok(h.player !== p, 'po ztrátě puku se řízení nepřepnulo na čerstvého hráče');
});

test('obranný postoj: LT otočí hráče čelem k puku a zpomalí ho', (G) => {
  const { g, dev, h } = humanGame(G), p = h.player, pk = g.puck, o = g.teams[1].skaters[0];
  g.thinkAll = () => {}; pk.owner = o; Object.assign(o, { x: 20, y: 0, vx: 0, vy: 0 }); Object.assign(p, { x: 0, y: 0, vx: 0, vy: 0, dir: Math.PI });
  dev.st.lt = true; dev.st.lx = 0; dev.st.ly = 1;   // jede pryč od puku (couvá)
  for (let i = 0; i < 90; i++) { pk.owner = o; o.x = 20; o.y = 0; g.update(1 / 60); }
  const face = Math.atan2(o.y - p.y, o.x - p.x), d = Math.abs(((p.dir - face + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  ok(p.stance != null && d < 0.5, 'hráč není čelem k puku (odchylka ' + d.toFixed(2) + ')');
  ok(Math.hypot(p.vx, p.vy) > 3, 'hráč při couvání stojí');
});

test('obtížnosti: každá další je ve všem těžší a Legenda má od Těžké znatelný odstup', (G) => {
  const D = G.DIFF, up = ['cpuSpd', 'cpuAcc', 'cpuGk', 'aggr', 'fo'], dn = ['react', 'myGk', 'think'];
  for (let i = 1; i < D.length; i++) { for (const k of up) ok(D[i][k] > D[i - 1][k], D[i].name + ': ' + k); for (const k of dn) ok(D[i][k] < D[i - 1][k], D[i].name + ': ' + k); }
  ok(D[4].cpuGk - D[3].cpuGk >= 0.06 && D[4].cpuSpd - D[3].cpuSpd >= 0.06 && D[4].think <= D[3].think / 2, 'Legenda je jen o málo těžší než Těžká');
});
test('odebírání puku: člověk má proti počítači větší dosah hole, na Legendu ne', (G) => {
  const hit = (diff) => {
    let n = 0;
    for (let k = 0; k < 40; k++) {
      const { g, h } = humanGame(G, { diff }), p = h.player, o = g.teams[1].skaters[0], pk = g.puck;
      g.thinkAll = () => {}; for (const q of g.all) if (q !== p && q !== o && !q.isGoalie) { q.x = -70; q.y = 30; }
      const far = 2.4, px = 5.7 * p.reach + far;   // puk 2,4 stopy za čepelí: mimo základní dosah (2,0), v dosahu s pomocí
      Object.assign(p, { x: 0, y: 0, dir: 0, vx: 0, vy: 0, pokeCD: 0 }); Object.assign(o, { x: px + 2, y: 3.2, dir: Math.PI / 2, vx: 0, vy: 0, dekeT: 0 });
      pk.owner = o; pk.x = px; pk.y = 0; pk.z = 0;
      g.poke(p); p.pokeHit = true; g.pokeResolve(p);
      if (pk.owner !== o) n++;
    }
    return n;
  };
  ok(hit(2) >= 12, 'na Normální člověk puk na okraji dosahu nezíská'); ok(hit(4) === 0, 'na Legendu má dosah zůstat základní');
});

test('sprint je zásoba: vyčerpá se, zamkne a zase dobije', (G) => {
  const { g, dev, h } = humanGame(G), p = h.player; g.thinkAll = () => {};
  for (const q of g.all) if (q !== p && !q.isGoalie) { q.x = -70; q.y = 30; }
  dev.st.rt = true; let ang = 0;
  for (let i = 0; i < 60 * 4; i++) { ang += 0.02; dev.st.lx = Math.cos(ang); dev.st.ly = Math.sin(ang); g.update(1 / 60); }
  ok(p.boostLock && p.boost < 0.4 && !p.sprint, 'sprint se po 4 s nevyčerpal');
  dev.st.rt = false; for (let i = 0; i < 60 * 6; i++) g.update(1 / 60);
  ok(p.boost > 0.95 && !p.boostLock, 'sprint se nedobil');
});

test('načasování: stisk těsně před puknem dá přesnou střelu z první', (G) => {
  const { g, h } = humanGame(G), p = h.player, pk = g.puck; let perfect = null;
  const sh = g.shoot.bind(g); g.shoot = (q, pw, slap, aim, ot, opt) => { perfect = !!(opt && opt.perfect); return sh(q, pw, slap, aim, ot, opt); };
  pk.owner = null; pk.wasPass = true; p.oneTimerQ = true; p.otAt = g.time - 0.1; g.gain(p);
  ok(perfect === true, 'včasný stisk nebyl vyhodnocen jako přesný');
  pk.owner = null; p.oneTimerQ = true; p.otAt = g.time - 0.6; g.gain(p);
  ok(perfect === false, 'pozdní stisk byl vyhodnocen jako přesný');
});

test('nálada zápasu: gól dá momentum, počítač při prohře v závěru riskuje', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true, periodLen: 120 });
  while (g.state !== 'play') g.update(1 / 60);
  const [A, B] = g.teams;
  g.addMom(A, 0.6); ok(A.mom > 0.5 && B.mom === 0, 'momentum se nepřičetlo');
  g.period = 3; g.clock = 20; B.score = 1; g.updateMood(1 / 120);
  ok(g.tacOf(A) === 2, 'prohrávající tým v závěru nepřešel do útoku'); ok(g.tacOf(B) === 0, 'vedoucí tým v závěru nebrání');
  for (let i = 0; i < 60 * 70; i++) g.updateMood(1 / 60);
  ok(A.mom === 0, 'momentum nevyprchalo');
  ok(['heavy', 'pass', 'trap', 'gun'].includes(A.style), 'tým nemá herní styl');
});


test('odpojený ovladač: hráče převezme jiné aktivní zařízení', (G) => {
  const a = idleDev(), b = idleDev(), old = G.Input.devices; a.connected = true; a.active = true; b.connected = true; b.active = true;
  const g = new G.Game({ home: 0, away: 1, humans: [{ dev: a, team: 0, assist: 0 }], silent: true, periodLen: 120 });
  try {
    G.Input.devices = [a, b]; g.handleHumans(1 / 60); ok(g.humans[0].dev === a, 'připojený ovladač si hráče nechá');
    a.connected = false; g.handleHumans(1 / 60); ok(g.humans[0].dev === b, 'po odpojení hráče převezme druhé zařízení');
  } finally { G.Input.devices = old; }
});
test('obtížnost změněná v rozehraném zápase platí hned', (G) => {
  const g = new G.Game({ home: 0, away: 1, diff: 4, humans: [{ dev: idleDev(), team: 0, assist: 0 }], silent: true, periodLen: 120 });
  g.setDiff(1); ok(g.diff === G.DIFF[1] && g.cfg.diff === 1, 'obtížnost se přepne'); ok(g.teams[1].spdMod === G.DIFF[1].cpuSpd, 'rychlost soupeře podle nové obtížnosti');
  g.setDiff(4); ok(g.diff === G.DIFF[4] && g.teams[1].spdMod === G.DIFF[4].cpuSpd, 'a zpátky nahoru'); ok(g.diffMin === 1, 'pro úspěchy platí nejnižší obtížnost, na které se hrálo');
});
test('bodyček: výpad se stočí po ujíždějícím soupeři, do zad ne; puk zůstane u místa nárazu', (G) => {
  const go = (dir) => { const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }); while (g.state !== 'play') g.update(1 / 60); const a = g.teams[0].skaters[0], b = g.teams[1].skaters[0]; for (const q of g.all) { q.x = -80; q.y = 0; }
    Object.assign(a, { x: 0, y: 0, vx: 20, vy: 0, dir: 0, checkCD: 0, spdN: 20 }); Object.assign(b, { x: 6, y: 1, vx: 14 * Math.cos(dir), vy: 14 * Math.sin(dir), dir, spdN: 14 }); Object.assign(g.puck, { owner: b, x: 6, y: 1 }); g.startCheck(a); return { g, a, b }; };
  const s = go(Math.PI / 2); ok(s.a.vy > 4, 'výpad se za soupeřem nestočil: ' + s.a.vy.toFixed(1)); ok(Math.abs(go(0).a.vy) < 0.5, 'výpad se navádí do zad');
  let far = 0; for (let i = 0; i < 30; i++) { const { g, a, b } = go(Math.PI / 2); g.foul = () => {}; b.vy = 20; g.hit(a, b, 45, 1, 0); if (b.downT > 0 && (g.puck.owner || Math.hypot(g.puck.vx, g.puck.vy) > 22)) far++; ok(!(b.downT > 0) || (b.downT > 1 && b.downT < 2.1), 'ležení ' + b.downT); } ok(far === 0, 'puk po bodyčeku odletí pryč: ' + far);
});
test('střídání: počítač nestřídá ve vlastním pásmu, počká až puk vyveze; vyčerpaná formace smí', (G) => {
  const go = (x, e) => { const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }); while (g.state !== 'play') g.update(1 / 60); const t = g.teams[0], p = t.skaters[0]; for (const q of g.teams[1].skaters) { q.x = -t.dir * 80; q.y = 30; }
    for (const q of t.skaters) q.stamina = e; Object.assign(p, { x: t.dir * x, y: 0 }); Object.assign(g.puck, { owner: p, held: null, x: t.dir * x, y: 0 }); g.rushOn = () => false; g.teamThink(t, 1 / 60); return !!t.change; };
  ok(!go(-60, 0.45), 'unavená formace střídá ve vlastním pásmu'); ok(go(10, 0.45), 'za modrou se nestřídá'); ok(go(-60, 0.2), 'vyčerpaná formace nestřídá'); ok(!go(10, 0.8), 'střídá odpočatá formace');
});
test('nájezd v brance: páčka na správnou stranu pomáhá, na špatnou škodí', (G) => {
  const run = (k) => { let sv = 0; for (let i = 0; i < 160; i++) { const g = new G.Game({ home: 3, away: 5, humans: [{ dev: idleDev(), team: 0 }], diff: 2, silent: true }); g.startShootout(); g.shootout.turn = 1; g.beginAttempt(); const gk = g.teams[0].goalie, s = g.teams[1].dir, pk = g.puck, y = i % 2 ? 1.6 : -1.6;
      Object.assign(gk, { y: 0, vx: 0, vy: 0, hIn: { x: 0, y: k * Math.sign(y) } }); Object.assign(pk, { owner: null, x: gk.x - s * 1.2, y, z: 0.5, vx: s * 75, vy: 0, vz: 0, shot: { by: g.shootout.shooter, team: g.teams[1], dist: 20, t: g.time } }); g.save = () => { sv++; }; g.goalieSaves(gk.x - s * 1.2, y, 0.5); pk.x = gk.x + s * 0.3; g.goalieSaves(gk.x - s * 1.2, y, 0.5); } return sv / 160; };
  const good = run(1), none = run(0), bad = run(-1); ok(good > none + 0.08 && bad < none - 0.05, 'zákroky: správně ' + good.toFixed(2) + ', nic ' + none.toFixed(2) + ', špatně ' + bad.toFixed(2));
});
test('po gólu se spoluhráči sjedou ke střelci a slaví s ním', (G) => {
  let n = 0, sum = 0, party = 0; const seen = new Set();
  for (let i = 0; i < 3; i++) playGame(G, { home: i, away: i + 9, periodLen: 120 }, (g) => { const s = g.state === 'goal' && g.goals.length && g.goals[g.goals.length - 1].scorer; if (!s || g.stateT < 3.8 || seen.has(g.goals.length + '/' + i) || !s.onIce) return; seen.add(g.goals.length + '/' + i);
    const T = g.goals[g.goals.length - 1].team.skaters.filter((p) => p !== s && !(p.downT > 0)); for (const p of T) { n++; sum += Math.hypot(p.x - s.x, p.y - s.y); if (p.celebT > 0) party++; } });
  ok(n >= 4 && sum / n < 14 && party / n > 0.5, 'gólová oslava: hráčů ' + n + ', průměrně ' + (sum / n).toFixed(1) + ' stop od střelce, slaví ' + party);
});
test('bodyček hru nezastaví (jen trhne kamerou)', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [{ dev: idleDev(), team: 0, assist: 0 }], periodLen: 120 }); g.sfx = g.say = g.pop = g.feel = () => {};
  const a = g.teams[0].skaters[0], b = g.teams[1].skaters[0]; g.state = 'play'; g.hitStop = 0; g.punch = 0;
  g.hit(a, b, 40, 1, 0); ok(!(g.hitStop > 0), 'po bodyčeku hra běží dál'); ok(g.punch > 0, 'kamera trhne');
});
test('střely: většinou nízko, puk letí plochou dráhou (ne obloukem)', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true, periodLen: 120 }), pk = g.puck, p = g.teams[0].skaters[0];
  let low = 0, top = 0; const N = 300;
  for (let i = 0; i < N; i++) {
    g.state = 'play'; p.x = p.team.dir * (G.RINK.GOAL_X - 55); p.y = 0; p.dir = p.team.dir > 0 ? 0 : Math.PI; pk.owner = p; pk.x = p.x; pk.y = 0; pk.z = 0; pk.inNet = false;
    g.cfg.sticks = false; g.shoot(p, 0.8, i % 2 === 0, null, false);
    const t = 55 / Math.hypot(pk.vx, pk.vy), gz = g.pkG(), zEnd = 0.1 + pk.vz * t - 0.5 * gz * t * t, apex = 0.1 + pk.vz * pk.vz / (2 * gz);
    ok(gz < G.PH.G, 'vystřelený puk padá pomaleji'); if (zEnd < 1.2) low++; top = Math.max(top, apex);
  }
  between(low / N, 0.45, 0.75, 'podíl nízkých střel'); ok(top < 4.6, 'střela z 55 stop nevyletí nad branku: ' + top.toFixed(1));
});
test('úvod: záběry na stadion jdou přeskočit rovnou na buly; příběh zápasu v kariéře', (G) => {
  const mk = (story) => { const g = new G.Game({ home: 0, away: 1, humans: [{ dev: idleDev(), team: 0, assist: 0 }], periodLen: 120, story }); g.sfx = g.say = () => {}; return g; };
  let g = mk(); for (let i = 0; i < 60; i++) g.update(1 / 60);
  ok(g.state === 'intro' && g.tourOn && !g.lineupShow, 'zápas začíná záběry na stadion');
  for (let i = 0; i < 60 * 7; i++) g.update(1 / 60); ok(g.state === 'intro' && !g.tourOn && g.lineupShow, 'po záběrech nástup se sestavami');
  for (let i = 0; i < 60 * 6; i++) g.update(1 / 60); ok(g.state !== 'intro', 'pak buly');
  g = mk(); for (let i = 0; i < 60; i++) g.update(1 / 60); g.confirm(); for (let i = 0; i < 50; i++) g.update(1 / 60);
  ok(g.state === 'faceoff', 'A při záběrech skočí rovnou na buly: ' + g.state);
  const C = G.Career; C.newCareer(4); const m = C.userMatch(), st = C.matchStory(m);
  ok(st.length >= 3 && st[0].side === 0 && st[1].side === 1 && st.every((l) => l.cs && l.en && l.sub && !/@/.test(l.cs + l.en)), 'příběh má řádek pro domácí, hosty a tlak vedení');
  const man = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../sounds/voice/manifest.json'), 'utf8')), man2 = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../sounds/voice-en2/manifest.json'), 'utf8'));
  for (const l of st) ok(man[l.cs] && man2[l.en], 'hláška má nahraný hlas: ' + l.cs);
  g = mk(st); for (let i = 0; i < 60 * 5; i++) g.update(1 / 60); ok(g.storyN >= 1 && g.lower && g.lower.sub === st[0].sub, 'komentátor v úvodu řekne, jak je na tom domácí tým');
});
test('curling: volná stráž se do 6. kamene nesmí vyrazit, počítač nehází do vlastní stráže a dva lidé v týmu se střídají', (G) => {
  const C = G.CURL, mk = (n) => { const g = new G.Curling({ home: 0, away: 1, humans: [], silent: true, diff: 4 }); g.state = 'run'; g.n = n; const T = g.T, O = g.other(T);
    const gd = { team: O, x: C.TEE - 10, y: 0, vx: 0, vy: 0, spin: 0, m: 1, grip: 1, moving: false, out: false }; g.stones = [gd]; g.aim = { y: 0, spin: 1, w: 0.9 }; g.ai = { kind: 'takeout', y: 0 }; g.release(C.TEE - 10);
    for (let i = 0; i < 4000 && g.state !== 'settle'; i++) g.update(1 / 60); return { g, gd }; };
  const a = mk(2), b = mk(6);
  ok(!a.gd.out && Math.abs(a.gd.x - (C.TEE - 10)) < 0.01 && a.g.cur.out, 'vyražená volná stráž se nevrátila');
  ok(b.gd.out || b.gd.x > C.TEE - 8, 'od 6. kamene už stráž vyrazit jde');
  // soupeř má kámen uprostřed domu a před ním stojí naše stráže: Legenda najde hod, který dům opravdu získá
  let win = 0; for (let k = 0; k < 6; k++) { const g = new G.Curling({ home: 0, away: 1, humans: [], silent: true, diff: 4 }); g.state = 'aim'; g.n = 15; g.T = g.curTeam(); const T = g.T, st = (team, x, y) => ({ team, x, y, vx: 0, vy: 0, spin: 0, m: 1, grip: 1, moving: false, out: false });
    g.stones = [st(g.other(T), C.TEE - 0.5, 1.3), st(T, C.TEE - 11, 1.3), st(T, C.TEE - 8, 0.6)]; for (let i = 0; i < 6000 && g.state !== 'settle'; i++) g.update(1 / 60); if (g.countEnd().team !== g.other(T)) win++; }
  ok(win >= 4, 'Legenda přes stráž neuspěla: ' + win + ' z 6');
  const D = [0, 1].map(() => ({ st: { lx: 0, ly: 0 }, on: false, pressed(q) { return q === 'a' && this.on; } })), g = new G.Curling({ home: 0, away: 1, humans: D.map((dev) => ({ dev, team: 0 })), silent: true });
  g.state = 'aim'; g.stateT = 1; g.T = g.teams[0]; g.n = 2; D[0].on = true; g.update(1 / 60); ok(g.state === 'aim', 'druhý hod týmu hodil první hráč'); D[0].on = false; D[1].on = true; g.update(1 / 60); ok(g.state === 'power', 'druhý hráč nemůže házet');
});
test('uložená data: poškozená kariéra hru neshodí a načte se záloha, poškozené nastavení se opraví', (G) => {
  const C = G.Career, K = 'hokej98-career2'; C.newCareer(4); C.save(); const good = localStorage.getItem(K);
  ok(C.load() && localStorage.getItem(K + '-bak') === good, 'po načtení nevznikla záloha');
  for (const bad of [good.slice(0, 5000), '{}', '5', 'null', '{"teams":[]}']) { localStorage.setItem(K, bad); C.c = null; ok(C.load() && C.c.user === 4, 'nenačetla se záloha místo: ' + bad.slice(0, 20)); }
  localStorage.setItem(K + '-bak', 'x'); localStorage.setItem(K, '{}'); ok(!C.load() && C.c === null, 'bez zálohy se má nabídnout nová kariéra');
  const o = JSON.parse(good); delete o.fa; delete o.news; localStorage.setItem(K, JSON.stringify(o)); ok(C.load() && Array.isArray(C.c.fa), 'chybějící seznamy se nedoplnily');
  const old = localStorage.setItem; localStorage.setItem = () => { throw new Error('plno'); }; C.msg = ''; C.save(); localStorage.setItem = old; ok(/NEDAŘÍ/.test(C.msg), 'neúspěšné uložení se neohlásilo');
  localStorage.setItem('hokej98', JSON.stringify({ home: 99, vol: 'x', periodLen: null, tags: false, diffV: 2 })); G.Settings.load(); const d = G.Settings.data; ok(d.home === 0 && d.vol === 8 && d.periodLen === 3 && d.tags === false, 'nastavení: ' + JSON.stringify([d.home, d.vol, d.periodLen, d.tags]));
});
test('curling: zápas doběhne, bodování endu, síla „do domu“ dojede do kruhů', (G) => {
  const C = G.CURL;
  const g = new G.Curling({ home: 0, away: 1, humans: [], silent: true, ends: 2 }); let bad = '', maxSt = 0, t = 0;
  for (; g.state !== 'final' && t < 3000; t += 1 / 60) {
    g.update(1 / 60); if (g.state === 'endScore' && g.stateT > 0.5) g.confirm();
    maxSt = Math.max(maxSt, g.stones.length);
    for (const s of g.stones) if (!isFinite(s.x + s.y)) bad = 'kámen má neplatnou polohu';
  }
  ok(g.state === 'final' && g.winner, 'zápas neskončil vítězem (stav ' + g.state + ', čas ' + Math.round(t) + ')'); ok(!bad, bad);
  ok(maxSt === 16, 'v endu nebylo 16 kamenů: ' + maxSt);
  for (const T of g.teams) ok(T.byEnd.length >= 2 && T.byEnd.reduce((a, b) => a + b, 0) === T.score, 'skóre nesedí se součtem endů');
  ok(g.teams[0].score !== g.teams[1].score, 'curling skončil remízou');
  // bodování: dva kameny blíž než nejlepší soupeřův = 2 body, kámen mimo kruhy se nepočítá
  const c = new G.Curling({ home: 0, away: 1, humans: [], silent: true, ends: 1 }), A = c.teams[0], B = c.teams[1];
  const st = (team, d) => ({ team, x: C.TEE + d, y: 0, vx: 0, vy: 0, moving: false, out: false });
  c.stones = [st(A, 0.5), st(A, -2), st(B, 3), st(A, 4), st(B, C.HOUSE + 2)];
  let r = c.countEnd(); ok(r.team === A && r.pts === 2, 'bodování endu: ' + (r.team && r.team.def.abbr) + ' ' + r.pts);
  c.stones = [st(B, C.HOUSE + 2)]; r = c.countEnd(); ok(!r.team && r.pts === 0, 'kámen mimo kruhy boduje');
  // odhod se silou „do domu“ bez zametání skončí v kruzích
  const d = new G.Curling({ home: 0, away: 1, humans: [], silent: true, ends: 1 }); d.stones = [];
  d.aim = { y: 0, spin: 1, w: d.wDraw }; d.teams.forEach((T) => { T.cpu = false; }); d.release(); d.state = 'slide'; d.stateT = 0;
  const s = d.cur; s.x = C.HOG1; s.vx = d.v0 * Math.cos(d.ang); s.vy = d.v0 * Math.sin(d.ang); s.moving = true;
  for (let i = 0; i < 4000 && s.moving; i++) d.stepStones(1 / 60);
  ok(!s.out && d.inHouse(s), 'kámen se silou do domu skončil mimo kruhy: x ' + s.x.toFixed(1) + ' y ' + s.y.toFixed(1));
});

test('bruslení a hůl: po uvolnění páčky skončí smyk, čepel sleduje puk u mantinelu', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true });
  const p = g.teams[0].skaters[0], pk = g.puck, h = 1 / 120;
  g.state = 'play';
  Object.assign(p, { x: 0, y: 0, vx: 15, vy: 0, inX: 0, inY: 0, braking: true, downT: 0, winding: false, swingT: 0 });
  g.movePlayers(h);
  ok(!p.braking, 'po uvolnění páčky zůstal smyk aktivní');
  Object.assign(p, { x: G.RINK.HL - 2, y: 0, dir: 0, winding: false, swingT: 0, stk: null });
  Object.assign(pk, { owner: p, held: null, snapT: 0, inNet: 0 });
  g.updatePuck(h);
  ok(pk.x <= G.RINK.HL - G.PH.PR + 1e-6, 'puk prošel mantinelem');
  ok(Math.abs(p.pkOff[0] - (pk.x - p.x)) < 1e-6 && Math.abs(p.pkOff[1] - (pk.y - p.y)) < 1e-6, 'čepel neodpovídá poloze puku');
});

test('stav bruslení: dojezd bez páčky utlumí odrazy', (G) => {
  const h = 1 / 120, p = { vx: 0, vy: 0, dir: 0, stride: 0.3, downT: 0, inX: 1, inY: 0 };
  for (let i = 1; i <= 240; i++) { p.vx = Math.min(24, i / 6); G.skateMotion(p, h, i * h); }
  ok(p.skMotion.drive > 0.6 && p.skMotion.push > 0.5, 'rozjezd bez odrazů');
  p.inX = 0;
  for (let i = 241; i <= 480; i++) G.skateMotion(p, h, i * h);
  ok(p.skMotion.drive < 0.02, 'hráč při dojezdu stále šlape');
  p.vx = -15;
  for (let i = 481; i <= 600; i++) G.skateMotion(p, h, i * h);
  ok(p.skMotion.back > 0.95, 'couvání nebylo rozpoznáno');
  p.braking = true;
  for (let i = 601; i <= 660; i++) G.skateMotion(p, h, i * h);
  ok(p.skMotion.brake > 0.8, 'smyk nebyl rozpoznán');
  p.vx = 0; const ph = p.skMotion.phase;
  for (let i = 661; i <= 780; i++) G.skateMotion(p, h, i * h);
  ok(Math.abs(p.skMotion.phase - ph) < 1e-9, 'kroky pokračují v klidu');
});

test('kontakt hráčů: překryv se rozřeší, hybnost se zachová a mantinel hráče nepustí', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true });
  const a = g.teams[0].skaters[0], b = g.teams[0].skaters[1]; g.all = [a, b]; g.state = 'stop';
  Object.assign(a, { x: 0, y: 0, vx: 12, vy: 3, dir: 0 });
  Object.assign(b, { x: 0, y: 0, vx: -5, vy: 0, dir: Math.PI });
  const px = a.pMass * a.vx + b.pMass * b.vx, py = a.pMass * a.vy + b.pMass * b.vy;
  g.collidePlayers();
  ok(Math.hypot(a.x - b.x, a.y - b.y) >= 2 * G.PH.PLR - 1e-6, 'překryté postavy se nerozdělily');
  ok(Math.abs(px - a.pMass * a.vx - b.pMass * b.vx) < 1e-6 && Math.abs(py - a.pMass * a.vy - b.pMass * b.vy) < 1e-6, 'kontakt změnil celkovou hybnost');
  Object.assign(a, { x: G.RINK.HL - G.PH.PLR, y: 0, vx: 0, vy: 0 });
  Object.assign(b, { x: a.x - 0.3, y: 0, vx: 2, vy: 0 });
  g.collidePlayers();
  ok(!G.rinkContact(a.x, a.y, G.PH.PLR) && !G.rinkContact(b.x, b.y, G.PH.PLR), 'kontakt vytlačil hráče za mantinel');
});

test('replay: stav bruslení je uložen jako nezávislý snímek', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }), p = g.all.find(q => !q.isGoalie);
  p.vx = 12; G.skateMotion(p, 1 / 120, 1); const phase = p.skMotion.phase;
  g.recSkip = 1; g.record(); const snap = g.rec[g.rec.length - 1].pl.find(q => q.ref === p);
  p.skMotion.phase += 0.4;
  ok(snap.skMotion && snap.skMotion.phase === phase, 'replay změnil starý snímek animace');
});

test('brankář: zakrytí puku se uloží do replaye', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }), goal = g.teams[0].goalie;
  g.puck.held = goal; g.recSkip = 1; g.record(); const fr = g.rec[g.rec.length - 1];
  g.puck.held = null;
  ok(fr.held === goal, 'replay nezachoval zakrytí puku');
});

test('ovládání: přepnutí podle dojezdu, stisky u volného puku, starý stisk neplatí, nosič nebrzdí, nepřihrává se střídajícímu', (G) => {
  const dev = { st: { lx: 0, ly: 0, rx: 0, ry: 0 }, now: {}, connected: true, pressed(k) { return !!this.now[k]; } };
  const g = new G.Game({ home: 0, away: 1, humans: [{ dev, team: 0 }], silent: true }), h = g.humans[0], pk = g.puck, s = h.team.dir;
  let n = 0; while (g.state !== 'play' && n++ < 4000) { g.update(1 / 60); if (g.state === 'intro') g.confirm(); }
  const [a, b, c] = h.team.skaters, clear = () => { for (const q of g.all) { q.x = -s * 85; q.y = 30; q.vx = q.vy = 0; q.goBench = false; } Object.assign(pk, { owner: null, held: null, passTarget: null, x: 0, y: 0, z: 0, vx: 0, vy: 0 }); };
  const press = (k) => { dev.now = { [k]: true }; dev.st[k] = true; g.handleHumans(); dev.now = {}; dev.st[k] = false; };
  // b je blíž, ale odjíždí pryč; c je dál a jede k puku
  clear(); g.assign(h, a); Object.assign(b, { x: s * 14, y: 0, vx: s * 28 }); Object.assign(c, { x: -s * 19, y: 0, vx: s * 24 }); g.switchPlayer(h); ok(h.player === c, 'přepnulo se na hráče, který od puku odjíždí');
  // volný puk těsně před hráčem v útočném pásmu: X = střela, A = přihrávka, ne bodyček / přepnutí
  clear(); g.assign(h, a); Object.assign(a, { x: s * 50, y: 0, vx: s * 15, checkT: 0, checkCD: 0, relT: -9, oneTimerQ: false }); Object.assign(pk, { x: s * 55, y: 0 });
  press('x'); ok(a.oneTimerQ && !(a.checkT > 0), 'X u volného puku spustilo bodyček'); a.oneTimerQ = false;
  press('a'); ok(a.oneTouchQ && h.player === a, 'A u volného puku přepnulo hráče'); a.oneTouchQ = false;
  // starý stisk nevystřelí
  Object.assign(a, { oneTimerQ: true, otAt: g.time - 4 }); g.gain(a); ok(pk.owner === a, 'starý stisk vystřelil puk'); a.oneTimerQ = false;
  // puk sebere spoluhráč: páčka mířící dozadu ho hned nebrzdí, po změně směru už poslouchá
  pk.owner = null; pk.passTarget = null; Object.assign(b, { x: s * 10, y: 0, vx: s * 20, vy: 0, spdN: 20 }); dev.st.ly = s; g.gain(b); g.handleHumans();
  ok(h.player === b && b.inX * s > 0.5, 'nosič hned brzdí starou páčkou'); dev.st.ly = 0; dev.st.lx = 1; g.handleHumans(); ok(Math.abs(b.inY) > 0.9, 'nová páčka se ignoruje'); dev.st.lx = 0;
  // hráči, který jede střídat, se nepřihrává
  clear(); Object.assign(a, { x: 0, y: 0 }); Object.assign(b, { x: s * 20, y: 0, goBench: true }); Object.assign(c, { x: s * 20, y: 12 }); ok(g.choosePassTarget(a, s, 0) === c, 'přihrávka na střídajícího hráče');
});

test('puk ve vzduchu: výhoz neletí nad plexisklo, zvednutý puk se zastaví o tělo', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }), pk = g.puck, A = g.teams[0].skaters, B = g.teams[1].skaters; for (let i = 0; i < 400; i++) g.update(1 / 60);
  const far = () => { g.state = 'play'; g.all.forEach((p, i) => { p.x = -90 + i; p.y = -38; p.pickCD = 0; p.downT = 0; }); };
  far(); const p = A[0]; Object.assign(p, { x: -70, y: 10 }); Object.assign(pk, { owner: p, held: null, x: -69, y: 10 }); g.passTo(p, 93, 36, true, null);
  let top = 0, x1 = 0; for (let i = 0; i < 360; i++) { g.updatePuck(1 / 120); top = Math.max(top, pk.z); x1 = Math.max(x1, pk.x); } ok(top > 1.5 && top < 6 && x1 > 50, 'výhoz: výška ' + top.toFixed(1) + ', doletěl na ' + x1.toFixed(0));
  far(); Object.assign(pk, { x: 87, y: 8, z: 1, vx: 60, vy: 0, vz: 45, owner: null, held: null, passTarget: null, inNet: 0, lastTouch: p, shot: { team: p.team, by: p, flat: true } }); top = 0; for (let i = 0; i < 240; i++) { g.updatePuck(1 / 120); top = Math.max(top, pk.z); } ok(top < 8, 'minutá střela zblízka vyletěla na ' + top.toFixed(1));
  let stop = 0; for (let k = 0; k < 20; k++) { far(); Object.assign(B[0], { x: 20, y: 0, vx: 0, vy: 0 }); Object.assign(pk, { x: 5, y: 0, z: 3, vx: 80, vy: 0, vz: 2, owner: null, held: null, passTarget: null, inNet: 0, lastTouch: p, shot: { team: p.team, by: p, flat: true } });
    for (let i = 0; i < 40; i++) g.updatePuck(1 / 120); if (!pk.shot && Math.hypot(pk.vx, pk.vy) < 40) stop++; } ok(stop === 20, 'střela prolétla soupeřem: zastaveno ' + stop + '/20');
});
test('počítač: clona před brankou, v oslabení vyhazuje puk a nevyjíždí ze čtverce', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }), pk = g.puck, A = g.teams[0], B = g.teams[1], s = A.dir; let n = 0; while (g.state !== 'play' && n++ < 4000) g.update(1 / 60);
  const by = (t, r) => t.skaters.find((p) => p.role === r), put = (p, u, v) => Object.assign(p, { x: s * u, y: s * v, vx: 0, vy: 0, downT: 0 });
  // bek na modré má puk: křídlo z druhé strany má místo před brankou a nikam jinam se nenabízí
  Object.assign(pk, { owner: by(A, 'LD'), held: null, passTarget: null, x: s * 35, y: s * 15, vx: 0, vy: 0 }); put(by(A, 'LD'), 35, 15); g.battle = null;
  for (const p of B.skaters) put(p, 60, p.role[0] === 'L' ? 6 : -6);
  for (let i = 0; i < 20; i++) { g.time += 0.3; const [x, y] = g.spotFor(by(A, 'RW')); ok(s * x > 78 && s * x < 86 && Math.abs(y) < 6, 'křídlo nestojí před brankou: ' + (s * x).toFixed(0) + ', ' + y.toFixed(0)); }
  // oslabení: puk z vlastního pásma letí pryč
  A.skaters.pop(); g.setPlayers(A); g.rebuildAll(); const d = A.skaters[0]; let out = 0;
  for (let i = 0; i < 30; i++) { put(d, -70, 10); d.dir = s > 0 ? 0 : Math.PI; for (const p of B.skaters) put(p, -62, 14); Object.assign(pk, { owner: d, held: null, x: d.x, y: d.y }); g.puck.shot = null; d.ai.t = 0; d.winding = false; d.swingT = 0; g.aiCarrier(d, 1 / 60); if (!pk.owner && !pk.passTarget && s * pk.vx > 40) out++; }
  ok(out > 8, 'tým v oslabení puk nevyhazuje: ' + out + '/30');
  // napadající hráč v oslabení zůstává u čtverce, i když je puk na modré
  const o = B.skaters[0]; put(o, -30, 30); Object.assign(pk, { owner: o, x: o.x, y: o.y }); put(d, -66, 8); for (let i = 1; i < A.skaters.length; i++) put(A.skaters[i], -78, 0);
  for (let i = 0; i < 90; i++) { put(o, -30, 30); for (let k = 0; k < 2; k++) g.remember(o); A.presser = d; g.aiSkater(d, 1 / 60); d.x += d.inX * 20 / 60; d.y += d.inY * 20 / 60; }
  ok(Math.hypot(d.x - o.x, d.y - o.y) > 15, 'hráč v oslabení vyjel až k modré: ' + Math.hypot(d.x - o.x, d.y - o.y).toFixed(0));
});

test('odložený ofsajd: nahozený puk se nepíská, útočníci vyjedou, dotyk předtím ano, gól neplatí', (G) => {
  const mk = () => { const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }), A = g.teams[0], s = A.dir, pk = g.puck; let n = 0; while (g.state !== 'play' && n++ < 4000) g.update(1 / 60);
    A.skaters.forEach((p, i) => Object.assign(p, { x: i ? 0 : s * 40, y: i * 6 - 10, vx: 0, vy: 0, downT: 0 })); g.teams[1].skaters.forEach((p, i) => Object.assign(p, { x: s * 80, y: i * 5 - 38, vx: 0, vy: 0 }));
    Object.assign(pk, { owner: null, held: null, passTarget: null, lastTouch: A.skaters[1], x: s * 24, y: 10, z: 0, vx: s * 60, vy: 0 }); g.battle = null; g.delOff = null; g.checkOffside(); pk.x = s * 27; g.checkOffside(); return { g, A, s, pk }; };
  let { g, A, s, pk } = mk(); ok(g.state === 'play' && g.delOff, 'nahozený puk se odpískal hned');
  const w = A.skaters[0]; for (let i = 0; i < 15; i++) g.aiSkater(w, 1 / 60); ok(s * w.inX < -0.5, 'hráč v odloženém ofsajdu nevyjíždí z pásma');
  w.x = s * 20; g.checkOffside(); ok(!g.delOff && g.state === 'play' && !g.offsides, 'po vyjetí se nehraje dál');
  ({ g, A, s, pk } = mk()); pk.owner = A.skaters[0]; g.checkOffside(); ok(g.state === 'stop' && g.offsides === 1, 'dotyk v ofsajdu se nepískl');
  ({ g, A, s, pk } = mk()); Object.assign(pk, { x: s * 89.5, y: 0, z: 0.5, vx: s * 60 }); g.checkNets(s * 88.5, 0, 0.5); ok(A.score === 0 && g.state === 'stop', 'gól při odloženém ofsajdu platil');
});

test('kariéra: po letech se soupeřům nehromadí peníze, liga zůstane vyrovnaná a uložení nenabobtná', (G) => {
  const C = G.Career; C.newCareer(4); const c = C.c, avg = (a) => a.reduce((x, y) => x + y, 0) / a.length, L = C.standings().filter((i) => i !== c.user), ovr = () => avg(L.map((i) => avg(C.rosterFor(i).lines.flat().map((p) => G.plOvr(p))))), o0 = ovr();
  let size = 0; for (let y = 0; y < 6; y++) { C.simToEnd(); if (y === 0) { size = JSON.stringify(c).length; const n = C.expiring().length; ok(n === c.teams[c.user].players.filter((p) => p.yrs <= 1).length && n > 0, 'končící smlouvy'); } C.draftSetup(); while (!C.draftFinish(null)); C.nextSeason(); }
  const b = avg(L.map((i) => c.budget[i])); ok(b > 5 && b < 35, 'rozpočty soupeřů po 6 letech: ' + b.toFixed(0)); ok(Math.abs(ovr() - o0) < 4, 'síla ligy se rozjela: ' + o0.toFixed(1) + ' → ' + ovr().toFixed(1));
  ok(JSON.stringify(c).length < size * 1.8 && JSON.stringify(c).length < 1.5e6, 'uložená kariéra bobtná: ' + size + ' → ' + JSON.stringify(c).length);
});

test('publikum: gól domácích siréna a jásot, gól hostů jen zahučení', (G) => {
  const run = (i, hum) => { const g = new G.Game({ home: 0, away: 1, humans: hum ? [{ dev: idleDev(), team: 1 }] : [], silent: true }), l = {}; g.state = 'play'; g.sfx = (n, v) => { l[n] = v == null ? 1 : v; }; g.puck.lastTouch = g.teams[i].skaters[0]; g.goal(g.teams[i].dir); return l; };
  const h = run(0), a = run(1), u = run(1, true); ok(h.horn && h.cheer === 1, 'domácí gól bez sirény'); ok(!a.horn && a.cheer < 0.4 && a.ooh, 'hala slaví gól hostů'); ok(u.horn && u.cheer > 0.5 && u.cheer < 1, 'gól člověka venku');
});
test('komentář: jmenuje hráče s pukem, neopakuje stejnou hlášku a mezi hláškami není dlouhé ticho', (G) => {
  const V = G.Voice, man = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../sounds/voice/manifest.json'), 'utf8')), now0 = performance.now; let T = 0; const log = [], S0 = { comm: G.Settings.data.comm, commLang: G.Settings.data.commLang };
  G.Settings.data.comm = true; G.Settings.data.commLang = 'cs'; V.manifest = man; V.lang = V.dir(); V.stop = () => { V.busyUntil = 0; }; V.gain = {}; V.buf = () => new Promise(() => {});
  for (const k of Object.getOwnPropertyNames(G.Sfx)) if (typeof G.Sfx[k] === 'function') G.Sfx[k] = () => {};
  const say = V.say; V.say = function (p, ...a) { const b = this.busyUntil; say.call(this, p, ...a); if (this.busyUntil !== b && this.busyUntil > T) log.push([T, Array.isArray(p) ? p.filter(Boolean) : [p]]); };
  G.Sfx.ctx = { get currentTime() { return T; } }; performance.now = () => T * 1000;
  try { const g = new G.Game({ home: 0, away: 9, humans: [], periodLen: 180 }); while (g.state !== 'final' && T < 1500) { T += 1 / 60; g.update(1 / 60); if (g.state === 'periodEnd') g.nextPeriod(); if (g.state === 'replay') g.endReplay(); } } finally { performance.now = now0; Object.assign(G.Settings.data, S0); G.Sfx.ctx = null; }
  const names = log.filter((l) => l[1].length === 1 && /^[^ .!]+$/.test(l[1][0])).length, gaps = log.slice(1).map((l, i) => l[0] - log[i][0]).sort((a, b) => a - b), rep = log.filter((l, i) => i && l[1][0] === log[i - 1][1][0]).length;
  if (process.env.VOX) console.log('hlášek', log.length, 'z toho jmen', names, 'ticho medián', gaps[gaps.length >> 1].toFixed(1), 'max', gaps[gaps.length - 1].toFixed(1), 'za sebou stejné', rep, log.slice(20, 45).map((l) => l[0].toFixed(0) + ' ' + l[1].join(' ')).join(' | '));
  between(names, 25, 140, 'počet jmen za zápas'); ok(gaps[gaps.length - 1] < 40, 'dlouhé ticho: ' + gaps[gaps.length - 1].toFixed(0) + ' s'); ok(log.every((l) => l[1].every((t) => man[t])), 'hláška bez nahrávky: ' + log.filter((l) => l[1].some((t) => !man[t])).map((l) => l[1].join(' ')).slice(0, 5));
});

test('bruslení počítače: cíl za zády objede obloukem, nebrzdí a nezastavuje pořád dokola', (G) => {
  let n = 0, stop = 0; const br = new Map();
  for (let i = 0; i < 2; i++) playGame(G, { home: i, away: i + 5, periodLen: 120 }, (g) => { if (g.state !== 'play') return; for (const p of g.all) { if (p.isGoalie) continue; n++; if (p.braking && !br.get(p)) stop++; br.set(p, p.braking); } });
  const r = stop / (n / 3600); between(r, 0.5, 12, 'brzdění hráče za minutu');   // dřív asi 24
});

test('kombinace: přihrál jsem a X = příjemce střílí z první tam, kam míří páčka', (G) => {
  const { g, dev, h } = humanGame(G), p = h.player, t = p.team, s = t.dir, pk = g.puck, q = t.skaters.find((o) => o !== p); g.thinkAll = () => {}; g.checkOffside = () => {};
  for (const o of g.all) if (o !== p && o !== q && !o.isGoalie) { o.x = -s * 60; o.y = 0; o.vx = o.vy = 0; }
  Object.assign(p, { x: s * 65, y: 16, vx: 0, vy: 0 }); Object.assign(q, { x: s * 72, y: -12, vx: 0, vy: 0, downT: 0 }); pk.owner = p; pk.x = p.x; pk.y = p.y;
  let shot = null; const sh = g.shoot.bind(g); g.shoot = (a, pw, sl, aim, ot, opt) => { const r = sh(a, pw, sl, aim, ot, opt); shot = { by: a, ot, aim, pre: g.puck.shot && g.puck.shot.pre }; return r; };
  g.pass(p, q, false); const press = dev.pressed; let once = true; dev.pressed = (k) => k === 'x' && once && !(once = false); dev.st.lx = 0.8;
  for (let i = 0; i < 60 && !shot; i++) g.update(1 / 60); dev.pressed = press;
  ok(shot && shot.by === q && shot.ot, 'příjemce nevystřelil z první'); ok(shot.aim != null, 'střela z první nejde mířit páčkou'); ok(shot.pre > 0.4, 'přihrávka napříč brankáře nerozhodila: ' + shot.pre);
});

test('brankář: samotnou střelu z jízdy většinou má, přihrávku napříč hůř', (G) => {
  const run = (cross) => {
    const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }); while (g.state !== 'play') g.update(1 / 60);
    const t = g.teams[0], s = t.dir, p = t.skaters[0], q = t.skaters[1], pk = g.puck; let goals = 0; const real = g.goal; g.goal = (sN) => { goals++; pk.inNet = 0; pk.x = 0; pk.vx = 0; pk.shot = null; };
    g.thinkAll = () => {}; g.aiSkater = () => {}; g.whistle = () => {};
    for (let n = 0; n < 150; n++) {
      for (const o of g.all) if (!o.isGoalie) Object.assign(o, { x: -s * 50, y: 0, vx: 0, vy: 0, downT: 0 });
      Object.assign(p, { x: s * 66, y: 9, dir: s > 0 ? 0 : Math.PI, pickCD: 0 }); Object.assign(pk, { owner: null, held: null, x: p.x, y: p.y, z: 0, vx: 0, vy: 0, shot: null, reboundT: 0, deflT: 0, wasPass: cross, lastTouch: cross ? q : null, history: cross ? [q] : [], from: cross ? [s * 66, -16] : null });
      for (let i = 0; i < 60; i++) for (const e of g.teams) g.goalieMove(e.goalie, 1 / 60); pk.ignore.clear(); const k = goals; pk.snapT = 0; Object.assign(pk, { owner: p }); pk.gotT = g.time; if (!cross) pk.from = null; g.shoot(p, 0, false, null, false);
      for (let i = 0; i < 50 && goals === k; i++) { g.updatePuck(1 / 60); if (pk.held || pk.reboundT > 0) break; } pk.held = null;
    }
    return goals / 150;
  };
  const a = run(false), b = run(true); ok(a < 0.15, 'samotná střela z 23 stop padá moc často: ' + a.toFixed(2)); ok(b > a + 0.05, 'přihrávka napříč se nevyplatí: ' + a.toFixed(2) + ' → ' + b.toFixed(2));
});

test('obrana: kdo jede rovně na branku, narazí na obránce, ne na doprovod', (G) => {
  const { g, dev, h } = humanGame(G), t = h.player.team, o = g.other(t), s = t.dir, pk = g.puck; g.checkOffside = () => {}; g.whistle = () => {}; g.foul = () => {}; let free = 0; const N = 24;
  for (let n = 0; n < N; n++) {
    const p = h.player; for (const q of g.all) if (!q.isGoalie) Object.assign(q, { x: -s * 60, y: 20, vx: 0, vy: 0, downT: 0, stamina: 1, pokeCD: 0, recoverT: 0 });
    Object.assign(p, { x: -s * 10, y: 0, vx: s * 20, vy: 0, boost: 1, boostLock: false }); o.skaters.forEach((q, i) => Object.assign(q, { x: s * [25, 30, -5, -5, 0][i % 5], y: [6, -6, 14, -14, 4][i % 5], vx: s * 10 })); Object.assign(pk, { owner: p, held: null, passTarget: null, shot: null, x: p.x + s * 2, y: 0 }); g.battle = null; g.state = 'play';
    for (let i = 0; i < 60 * 6 && pk.owner === p && g.state === 'play'; i++) { const a = Math.atan2(-p.y, s * 89 - p.x); dev.st.lx = -Math.sin(a); dev.st.ly = -Math.cos(a); dev.st.rt = true; g.update(1 / 60); if (Math.hypot(s * 89 - p.x, p.y) < 25) { free++; break; } }
  }
  ok(free / N < 0.6, 'přímá jízda projde až k brance v ' + free + ' z ' + N + ' případů');
});

test('brankář: bez tlaku puk rozehraje, soupeři u brankoviště na hůl nenahraje', (G) => {
  const run = (near) => {
    const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }); while (g.state !== 'play') g.update(1 / 60);
    let wh = 0; g.whistle = () => { wh++; g.puck.held = null; }; const t = g.teams[0], gk = t.goalie, o = g.other(t); g.thinkAll = () => {};
    for (let n = 0; n < 20; n++) {
      for (const q of g.all) if (!q.isGoalie) Object.assign(q, { x: t.dir * 40, y: rnd(n) * 30, vx: 0, vy: 0, downT: 0 }); t.skaters[0].x = gk.x + t.dir * 25; t.skaters[0].y = 25; t.skaters[1].x = gk.x + t.dir * 25; t.skaters[1].y = -25;
      if (near) Object.assign(o.skaters[0], { x: gk.x + t.dir * 4, y: gk.y }); g.goalieCover(gk);
      for (let i = 0; i < 150 && g.puck.held === gk; i++) g.goalieMove(gk, 1 / 60);
    }
    return wh;
  }, rnd = (n) => ((n * 7919) % 100) / 50 - 1;
  const a = run(false), b = run(true); ok(a <= 2, 'brankář bez tlaku přikryl puk ' + a + '× z 20'); ok(b >= 18, 'brankář pod tlakem rozehrál soupeři na hůl: přikryl jen ' + b + '× z 20');
});

test('klička: nejde mačkat pořád dokola a obránce po ní chvíli dohání', (G) => {
  const { g, h } = humanGame(G), p = h.player, o = g.other(p.team).skaters[0], pk = g.puck; g.deke(p); const at = p.dekeAt; p.dekeT = 0; g.time += 0.6; g.deke(p); ok(p.dekeAt === at, 'klička šla hned znovu'); g.time += 1.2; g.deke(p); ok(p.dekeAt > at, 'další klička po chvíli nejde');
  let beat = 0; for (let i = 0; i < 40; i++) { Object.assign(p, { x: 0, y: 0, vx: 0, vy: 0, dir: 0, dekeT: 0.4 }); Object.assign(o, { x: 5, y: 0, dir: Math.PI, pokeCD: 0, downT: 0, recoverT: 0, noStick: 0 }); Object.assign(pk, { owner: p, x: 2.5, y: 0, z: 0 }); o.pokeDir = Math.PI; o.pokeLift = false; g.pokeResolve(o); if (pk.owner === p && o.recoverT > 0) beat++; }
  ok(beat > 20, 'klička obránce nenachytá: ' + beat + '/40');
});

test('hůl: puk těsně před tělem jde vypíchnout, čistý zákrok ho nechá na holi', (G) => {
  const g = new G.Game({ home: 0, away: 1, humans: [], silent: true }); while (g.state !== 'play') g.update(1 / 60);
  const o = g.teams[0].skaters[0], p = g.teams[1].skaters[0], pk = g.puck; let won = 0, clean = 0;
  for (let i = 0; i < 100; i++) { Object.assign(o, { x: 0, y: 0, vx: 0, vy: 0, dir: 0, dekeT: 0, downT: 0 }); Object.assign(p, { x: 2.6, y: 0, dir: Math.PI, downT: 0, noStick: 0, pickCD: 0 }); Object.assign(pk, { owner: o, held: null, x: 1.6, y: 0.4, z: 0 }); p.pokeDir = Math.PI; p.pokeLift = false; g.pokeResolve(p); if (pk.owner !== o) won++; if (pk.owner === p) clean++; }
  ok(won > 25, 'v kontaktu hůl puk nezasáhne: ' + won + '/100'); ok(clean > won * 0.35, 'vypíchnutý puk skoro vždy odletí: ' + clean + '/' + won);
});

// ---------- spuštění ----------
const filter = process.argv[2];
let fail = 0; const t0 = Date.now();
for (const t of tests) {
  if (filter && !t.name.includes(filter)) continue;
  const s = Date.now();
  try { t.fn(load()); console.log('  OK    ' + t.name + '  (' + ((Date.now() - s) / 1000).toFixed(1) + ' s)'); }
  catch (e) { fail++; console.log('  CHYBA ' + t.name + '\n        ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n        ')); }
}
console.log((fail ? fail + ' testů selhalo' : 'Všechny testy prošly') + '  (' + ((Date.now() - t0) / 1000).toFixed(0) + ' s)');
process.exit(fail ? 1 : 0);
