/* Checks for the board data and the rules engine.
   Run:  node tools/test_engine.js docs/boards/[0-9]*.js [more board files]
   Exit code 0 means that all checks passed. */
'use strict';
const path = require('path');
const assert = require('assert');
const E = require(path.resolve(__dirname, '..', 'docs', 'engine.js'));

const files = process.argv.slice(2);
if (!files.length) { console.error('Give one or more board files.'); process.exit(2); }
files.forEach(f => require(path.resolve(f)));
const boards = globalThis.COUNTY_LINES_BOARDS;

let checks = 0;
function ok(cond, msg) { checks++; assert.ok(cond, msg); }

function invariants(state, board, where) {
  const n = board.territories.length;
  for (let i = 0; i < n; i++) {
    ok(Number.isInteger(state.owner[i]) && state.owner[i] >= 0 && state.owner[i] < state.players.length, where + ': owner of ' + i);
    ok(Number.isInteger(state.armies[i]) && state.armies[i] >= 1, where + ': armies of ' + i + ' = ' + state.armies[i]);
  }
  state.players.forEach((p, k) => ok(p.alive === state.owner.includes(k), where + ': alive flag of player ' + k));
}

function total(state) { return state.armies.reduce((a, b) => a + b, 0); }

function checkBoard(board) {
  const n = board.territories.length;
  const T = E.topo(board);
  const seen = new Set();
  board.links.forEach(l => {
    ok(l[0] >= 0 && l[0] < n && l[1] >= 0 && l[1] < n && l[0] !== l[1], 'link indexes');
    ok(['land', 'water', 'sea'].includes(l[2]), 'link kind');
    const key = Math.min(l[0], l[1]) + '-' + Math.max(l[0], l[1]);
    ok(!seen.has(key), 'link ' + key + ' occurs one time');
    seen.add(key);
  });
  // The map is one connected piece.
  const reach = new Set([0]);
  const stack = [0];
  while (stack.length) { const u = stack.pop(); T.nbrs[u].forEach(v => { if (!reach.has(v)) { reach.add(v); stack.push(v); } }); }
  ok(reach.size === n, 'all ' + n + ' territories connect (reached ' + reach.size + ')');
  // Each region is one connected piece, and each territory is in one region.
  let sum = 0;
  T.members.forEach((mem, r) => {
    sum += mem.length;
    ok(mem.length >= 1, 'region ' + r + ' has territories');
    ok(board.regions[r].bonus >= 1, 'region ' + r + ' bonus');
    const inR = new Set(mem);
    const got = new Set([mem[0]]);
    const st = [mem[0]];
    while (st.length) { const u = st.pop(); T.nbrs[u].forEach(v => { if (inR.has(v) && !got.has(v)) { got.add(v); st.push(v); } }); }
    ok(got.size === mem.length, 'region ' + board.regions[r].name + ' is connected');
  });
  ok(sum === n, 'regions cover all territories');
  ok(new Set(board.regions.map(r => r.name)).size === board.regions.length, 'region names are different');
  board.territories.forEach(t => ok(t.r > 0 && t.x >= 0 && t.x <= board.width && t.y >= 0 && t.y <= board.height, 'label point of ' + t.name));
}

function checkRules(board) {
  const T = E.topo(board);
  const n = T.n;
  const mk = (P, seed, share) => E.newGame(board, { players: Array.from({ length: P }, (_, i) => ({ name: 'P' + i, ai: true })), seed, goalShare: share });

  // Deal: each player gets a fair share, each territory starts with one or more armies.
  for (let P = 2; P <= 5; P++) {
    const s = mk(P, 100 + P, 1);
    invariants(s, board, 'deal ' + P);
    const c = E.counts(s).map(x => x.territories);
    ok(Math.max(...c) - Math.min(...c) <= 1, 'deal is fair for ' + P + ' players: ' + c);
    ok(s.turn === 0 && s.phase === 'reinforce' && s.toPlace === Math.max(3, Math.floor(c[0] / 3)) + E.income(s, board, 0).bonus, 'first income');
  }

  // Same seed gives the same game.
  ok(JSON.stringify(mk(3, 7, 1)) === JSON.stringify(mk(3, 7, 1)), 'a seed repeats');
  ok(JSON.stringify(mk(3, 7, 1)) !== JSON.stringify(mk(3, 8, 1)), 'seeds differ');

  // Income: a complete region adds its bonus.
  {
    const s = mk(2, 5, 1);
    T.members[0].forEach(i => { s.owner[i] = 0; });
    const inc = E.income(s, board, 0);
    ok(inc.regions.includes(0) && inc.bonus >= board.regions[0].bonus, 'region bonus counts');
    ok(inc.total === inc.base + inc.bonus && inc.base === Math.max(3, Math.floor(inc.owned / 3)), 'income sum');
  }

  // Illegal actions are refused.
  {
    const s = mk(2, 11, 1);
    const mine = s.owner.indexOf(0);
    const theirs = s.owner.indexOf(1);
    assert.throws(() => E.apply(s, board, { type: 'place', t: theirs, n: 1 })); checks++;
    assert.throws(() => E.apply(s, board, { type: 'place', t: mine, n: s.toPlace + 1 })); checks++;
    assert.throws(() => E.apply(s, board, { type: 'attack', from: mine, to: theirs })); checks++;      // wrong phase
    assert.throws(() => E.apply(s, board, { type: 'endTurn' })); checks++;                             // armies left
    E.apply(s, board, { type: 'place', t: mine, n: s.toPlace });
    ok(s.phase === 'attack', 'attack phase starts when all armies are placed');
    const far = s.owner.findIndex((o, i) => o === 1 && !T.nbrs[mine].includes(i));
    if (far >= 0) { assert.throws(() => E.apply(s, board, { type: 'attack', from: mine, to: far })); checks++; }
    const own2 = s.owner.findIndex((o, i) => o === 0 && i !== mine);
    assert.throws(() => E.apply(s, board, { type: 'attack', from: mine, to: own2 })); checks++;
    assert.throws(() => E.apply(s, board, { type: 'fortify', from: mine, to: own2, n: 1 })); checks++;  // wrong phase
  }

  // Attack: armies leave the board only as dice losses, and a conquest moves the owner.
  {
    const s = mk(2, 21, 1);
    E.apply(s, board, E.ai(s, board));
    while (s.phase === 'reinforce') E.apply(s, board, E.ai(s, board));
    let rolls = 0, wins = 0;
    for (let guard = 0; guard < 500 && s.phase === 'attack'; guard++) {
      const act = E.ai(s, board);
      const before = total(s);
      const ev = E.apply(s, board, act);
      if (ev.type === 'attack') {
        rolls++;
        ok(ev.aLoss + ev.dLoss === Math.min(ev.a.length, ev.d.length), 'one loss for each pair of dice');
        ok(before - total(s) === ev.aLoss + ev.dLoss, 'army count changes by the losses only');
        ok(ev.a.every(d => d >= 1 && d <= 6) && ev.d.every(d => d >= 1 && d <= 6), 'dice range');
        if (ev.conquered) { wins++; ok(s.owner[ev.to] === ev.player && s.armies[ev.to] >= 1 && s.armies[ev.from] >= 1, 'conquest'); }
      } else {
        ok(before === total(s), 'no army change outside an attack');
      }
      invariants(s, board, 'attack step');
    }
    ok(rolls > 0, 'the computer player attacked (' + rolls + ' rolls, ' + wins + ' conquests)');
  }

  // Fortify: only along a path of own territories, one time in a turn.
  {
    const s = mk(2, 31, 1);
    while (s.phase === 'reinforce') E.apply(s, board, E.ai(s, board));
    E.apply(s, board, { type: 'endAttack' });
    const src = s.owner.findIndex((o, i) => o === 0 && s.armies[i] >= 2 && E.fortifyTargets(s, board, i).length > 0);
    if (src >= 0) {
      const reach = E.fortifyTargets(s, board, src);
      ok(reach.every(i => s.owner[i] === 0), 'fortify targets are own territories');
      const island = s.owner.findIndex((o, i) => o === 0 && i !== src && !reach.includes(i));
      if (island >= 0) { assert.throws(() => E.apply(s, board, { type: 'fortify', from: src, to: island, n: 1 })); checks++; }
      const before = total(s);
      E.apply(s, board, { type: 'fortify', from: src, to: reach[0], n: 1 });
      ok(before === total(s), 'fortify keeps the army count');
      assert.throws(() => E.apply(s, board, { type: 'fortify', from: reach[0], to: src, n: 1 })); checks++;
    }
    E.apply(s, board, { type: 'endTurn' });
    ok(s.turn === 1 && s.phase === 'reinforce' && s.toPlace === E.income(s, board, 1).total, 'next player starts');
  }

  // Dice are fair: each face comes up near one time in six.
  {
    const s = mk(2, 41, 1);
    const face = [0, 0, 0, 0, 0, 0, 0];
    let dice = 0;
    for (let g = 0; g < 4000; g++) {
      if (s.phase === 'over') break;
      const ev = E.apply(s, board, E.ai(s, board));
      if (ev.type === 'attack') ev.a.concat(ev.d).forEach(d => { face[d]++; dice++; });
    }
    if (dice >= 600) for (let d = 1; d <= 6; d++) ok(Math.abs(face[d] / dice - 1 / 6) < 0.04, 'die face ' + d + ' share ' + (face[d] / dice).toFixed(3));
  }

  // Full games between computer players end with one winner.
  const stats = [];
  for (const share of [0.75, 1]) {
    for (let P = 2; P <= 5; P++) {
      const rounds = [];
      for (let seed = 1; seed <= 25; seed++) {
        const s = mk(P, seed * 1000 + P, share);
        let steps = 0;
        while (s.phase !== 'over') {
          const act = E.ai(s, board);
          E.apply(s, board, act);
          steps++;
          if (steps % 50 === 0) invariants(s, board, 'game ' + P + '/' + seed);
          if (steps > 400000) assert.fail('game did not end: ' + P + ' players, seed ' + seed + ', share ' + share + ', round ' + s.round);
        }
        invariants(s, board, 'game end ' + P + '/' + seed);
        const own = E.counts(s)[s.winner].territories;
        ok(own >= s.goal || s.players.filter(p => p.alive).length === 1, 'winner meets the goal');
        rounds.push(s.round);
      }
      rounds.sort((a, b) => a - b);
      stats.push({ goal: share === 1 ? 'all' : '75%', players: P, games: rounds.length, medianRounds: rounds[12], maxRounds: rounds[24] });
    }
  }
  return stats;
}

for (const id of Object.keys(boards)) {
  const board = boards[id];
  checkBoard(board);
  const stats = checkRules(board);
  console.log(board.name + ': ' + board.territories.length + ' territories, ' + board.links.length + ' links, ' + board.regions.length + ' regions');
  console.table(stats);
}

/* ---------------------------------------------------------------------------------------
   Checks for the Realistic setting. They were added on 2026-12-10. No check above this
   line was changed. */
const classicChecks = checks;
const D = require(path.resolve(__dirname, 'classic_digest.js'));
const baseline = require(path.resolve(__dirname, 'classic_baseline.json'));
const REAL = E.REAL;

function mkGame(board, P, seed, share, mode) {
  const opts = { players: Array.from({ length: P }, (_, i) => ({ name: 'P' + i, ai: true })), seed, goalShare: share };
  if (mode) opts.mode = mode;
  return E.newGame(board, opts);
}
function median(list) {
  const a = list.slice().sort((x, y) => x - y);
  return a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2;
}
function isCount(v) { return v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0); }

// The classic game is the same game as before the Realistic setting.
function checkClassicSame(board) {
  ok(baseline.boards[board.id] !== undefined, 'the classic baseline has board ' + board.id);
  ok(JSON.stringify(D.digest(E, board)) === JSON.stringify(baseline.boards[board.id]), board.name + ': the classic game is the same as the baseline');
  const a = mkGame(board, 3, 7, 1);
  ok(a.mode === 'classic', 'a game with no mode is a classic game');
  ok(JSON.stringify(a) === JSON.stringify(mkGame(board, 3, 7, 1, 'classic')), 'mode classic is the default');
  assert.throws(() => mkGame(board, 3, 7, 1, 'other')); checks++;
  // A game that an older page saved has no mode. It continues as a classic game.
  const old = JSON.parse(JSON.stringify(mkGame(board, 3, 9, 1)));
  const now = JSON.parse(JSON.stringify(old));
  delete old.mode;
  for (let k = 0; k < 400 && now.phase !== 'over'; k++) {
    const actOld = E.ai(old, board);
    ok(JSON.stringify(actOld) === JSON.stringify(E.ai(now, board)), 'a saved game with no mode gets the classic move');
    ok(JSON.stringify(E.apply(old, board, actOld)) === JSON.stringify(E.apply(now, board, actOld)), 'a saved game with no mode gets the classic result');
  }
  ok(E.income(old, board, 0).value === undefined && E.income(old, board, 0).base === Math.max(3, Math.floor(E.income(old, board, 0).owned / 3)), 'a saved game with no mode has the classic income');
}

// The county data in the board file, and the game values that the engine makes from it.
function checkCountyData(board) {
  const n = board.territories.length;
  const S = E.stats(board);
  ok(S.ok, board.name + ' has county data');
  ok(board.data && typeof board.data.source === 'string' && board.data.source.length > 0, 'the board names the source of the county data');
  const miss = { pop: 0, inc: 0, res: 0 };
  board.territories.forEach(t => {
    ok(/^[0-9]{5}$/.test(t.id), 'county id of ' + t.name);
    for (const k of ['pop', 'inc', 'res', 'farm', 'mine', 'water']) ok(k in t && isCount(t[k]), k + ' of ' + t.name + ' is a number or null');
    if (t.res !== null && t.farm !== null && t.mine !== null) ok(Math.abs(t.res - t.farm - t.mine) <= 1, 'resource output of ' + t.name + ' is the farm part plus the mine part');
    ok(t.sqmi > 0, 'land area of ' + t.name);
    for (const k of ['pop', 'inc', 'res']) if (t[k] === null) miss[k]++;
    if (t.pop !== null) ok(Number.isInteger(t.pop) && t.pop > 0 && t.pop < 2e7, 'population of ' + t.name + ' is plausible: ' + t.pop);
    if (t.inc !== null) ok(Number.isInteger(t.inc) && t.inc > 10000 && t.inc < 400000, 'income of ' + t.name + ' is plausible: ' + t.inc);
  });
  const medPop = median(board.territories.map(t => t.pop).filter(v => v > 0));
  const medInc = median(board.territories.map(t => t.inc).filter(v => v > 0));
  const medLand = median(board.territories.map(t => t.sqmi));
  const medRes = median(board.territories.map(t => t.res).filter(v => v > 0));
  ok(S.med.pop === medPop && S.med.inc === medInc && S.med.sqmi === medLand && S.med.res === medRes, 'the medians of the board');
  let total = 0;
  board.territories.forEach((t, i) => {
    ok(Number.isInteger(S.people[i]) && S.people[i] >= REAL.peopleMin && S.people[i] <= REAL.peopleMax, 'people points of ' + t.name);
    ok([0, 1, 2].includes(S.wealth[i]), 'wealth points of ' + t.name);
    ok(Number.isInteger(S.resources[i]) && S.resources[i] >= 0 && S.resources[i] <= REAL.resourceMax, 'resource points of ' + t.name);
    ok(S.value[i] === S.people[i] + S.wealth[i] + S.resources[i], 'value of ' + t.name + ' is the sum of its parts');
    ok(S.garrison[i] === S.people[i], 'garrison of ' + t.name);
    ok(S.large[i] === (t.sqmi >= REAL.largeRatio * medLand), 'large mark of ' + t.name);
    // Land cover from satellite data: 5 shares in percent of the land. Rough terrain: forest plus wetland.
    ok(Array.isArray(t.lc) && t.lc.length === 5 && t.lc.every(v => Number.isInteger(v) && v >= 0 && v <= 100), 'land cover of ' + t.name);
    const lcSum = t.lc.reduce((a, v) => a + v, 0);
    ok(lcSum >= 97 && lcSum <= 103, 'the land cover shares of ' + t.name + ' add up to 100: ' + lcSum);
    ok(S.rough[i] === (t.lc[0] + t.lc[1] >= REAL.roughPercent), 'rough terrain mark of ' + t.name);
    ok(S.hard[i] === (S.large[i] || S.rough[i]), 'an attack on ' + t.name + ' uses fewer dice when the county is large or rough');
    const types = [t.lc[0] + t.lc[1], t.lc[2], t.lc[3], t.lc[4]];
    ok(S.land[i] >= 0 && S.land[i] <= 3 && types[S.land[i]] === Math.max(...types), 'land type of ' + t.name);
    if (t.pop !== null) {
      // The people scale is a logarithm: a county with more people never has fewer points.
      const want = Math.max(REAL.peopleMin, Math.min(REAL.peopleMax, Math.round(2 + Math.log2(t.pop / medPop) / REAL.peopleStep)));
      ok(S.people[i] === want, 'people points of ' + t.name + ' follow the population');
    } else ok(S.people[i] === 2, 'a county with no population value gets the middle level');
    if (t.inc !== null) ok(S.wealth[i] === (t.inc < REAL.wealthLow * medInc ? 0 : t.inc >= REAL.wealthHigh * medInc ? 2 : 1), 'wealth points of ' + t.name + ' follow the income');
    else ok(S.wealth[i] === 1, 'a county with no income value gets the middle level');
    const output = t.res > 0 ? (t.res >= REAL.outputTwo * medRes ? 2 : t.res >= REAL.outputOne * medRes ? 1 : 0) : 0;
    const wet = t.water > 0 && t.water >= REAL.waterShare * (t.water + t.sqmi) ? 1 : 0;
    ok(S.output[i] === output && S.wet[i] === wet && S.resources[i] === Math.min(REAL.resourceMax, output + wet), 'resource points of ' + t.name + ' follow the output and the water share');
    total += S.value[i];
  });
  ok(S.total === total && Math.abs(S.mean - total / n) < 1e-9, 'value total');
  // The cap: no county is worth more than 8 points, and the best county is a small part of the board.
  const cap = REAL.peopleMax + 2 + REAL.resourceMax;
  ok(S.max <= cap, 'no county is above the value cap');
  ok(S.max <= 3 * S.mean, board.name + ': the best county (' + S.max + ' points) is worth 3 average counties or less (mean ' + S.mean.toFixed(2) + ')');
  // More people never give fewer people points, and more income never gives fewer wealth points.
  const byPop = board.territories.map((t, i) => i).filter(i => board.territories[i].pop !== null).sort((a, b) => board.territories[a].pop - board.territories[b].pop);
  for (let k = 1; k < byPop.length; k++) ok(S.people[byPop[k]] >= S.people[byPop[k - 1]], 'people points rise with the population');
  const byInc = board.territories.map((t, i) => i).filter(i => board.territories[i].inc !== null).sort((a, b) => board.territories[a].inc - board.territories[b].inc);
  for (let k = 1; k < byInc.length; k++) ok(S.wealth[byInc[k]] >= S.wealth[byInc[k - 1]], 'wealth points rise with the income');
  // A county with no value in the data gets the middle level of each part.
  {
    const copy = JSON.parse(JSON.stringify(board));
    Object.assign(copy.territories[0], { pop: null, inc: null, res: null, farm: null, mine: null, water: 0, lc: null });
    const C = E.stats(copy);
    ok(C.ok && C.people[0] === 2 && C.wealth[0] === 1 && C.resources[0] === 0 && C.value[0] === 3 && C.garrison[0] === 2, 'a county with no data gets 2 people points, 1 wealth point and no resource point');
    ok(C.rough[0] === false && C.land[0] === -1 && C.hard[0] === C.large[0], 'a county with no land cover is not rough terrain');
    const s = E.newGame(copy, { players: [{ name: 'a', ai: true }, { name: 'b', ai: true }], seed: 3, mode: 'realistic' });
    ok(s.mode === 'realistic' && s.armies[0] >= 2, 'a realistic game starts on a board that has a county with no data');
  }
  // A board file with no county data: the classic game works, and the realistic game is refused.
  {
    const bare = JSON.parse(JSON.stringify(board));
    delete bare.data;
    bare.territories.forEach(t => { for (const k of ['pop', 'inc', 'res', 'farm', 'mine', 'water', 'lc']) delete t[k]; });
    ok(!E.stats(bare).ok, 'a board with no county data is not ready for the realistic game');
    assert.throws(() => E.newGame(bare, { players: [{ name: 'a', ai: true }, { name: 'b', ai: true }], seed: 3, mode: 'realistic' })); checks++;
    ok(E.newGame(bare, { players: [{ name: 'a', ai: true }, { name: 'b', ai: true }], seed: 3 }).mode === 'classic', 'the classic game starts on a board with no county data');
  }
  return { missing: miss, mean: S.mean, max: S.max, large: S.large.filter(Boolean).length, rough: S.rough.filter(Boolean).length,
    hard: S.hard.filter(Boolean).length, topShare: S.max / total };
}

function checkRealistic(board) {
  const T = E.topo(board);
  const n = T.n;
  const S = E.stats(board);

  // Deal: equal counties, equal armies, almost equal value.
  let worstSpread = 0;
  for (let P = 2; P <= 5; P++) {
    for (let seed = 1; seed <= 20; seed++) {
      const s = mkGame(board, P, 500 + 10 * seed + P, 1, 'realistic');
      ok(s.mode === 'realistic', 'the state keeps the mode');
      invariants(s, board, 'realistic deal ' + P);
      const c = E.counts(s);
      const terr = c.map(x => x.territories);
      ok(Math.max(...terr) - Math.min(...terr) <= 1, 'realistic deal is fair for ' + P + ' players: ' + terr);
      ok(new Set(c.map(x => x.armies)).size === 1, 'each player starts with the same number of armies: ' + c.map(x => x.armies));
      for (let i = 0; i < n; i++) ok(s.armies[i] >= S.garrison[i], 'a county starts with its garrison or more');
      const value = s.players.map((_, p) => E.income(s, board, p).value);
      const spread = Math.max(...value) - Math.min(...value);
      worstSpread = Math.max(worstSpread, spread);
      ok(spread <= S.max, 'start value differs by one county at most: ' + value);
      // The P best counties go to P different players.
      const best = board.territories.map((_, i) => i).sort((a, b) => S.value[b] - S.value[a]);
      if (S.value[best[P - 1]] > S.value[best[P]]) ok(new Set(best.slice(0, P).map(i => s.owner[i])).size === P, 'each player gets one of the ' + P + ' best counties');
      const inc = E.income(s, board, 0);
      ok(s.turn === 0 && s.phase === 'reinforce' && s.toPlace === inc.total, 'first income of the realistic game');
      ok(inc.base === Math.max(3, Math.floor(inc.value / REAL.valuePerArmy)) && inc.total === inc.base + inc.bonus, 'realistic income formula');
    }
  }
  ok(JSON.stringify(mkGame(board, 3, 7, 1, 'realistic')) === JSON.stringify(mkGame(board, 3, 7, 1, 'realistic')), 'a seed repeats in the realistic game');
  ok(JSON.stringify(mkGame(board, 3, 7, 1, 'realistic')) !== JSON.stringify(mkGame(board, 3, 8, 1, 'realistic')), 'seeds differ in the realistic game');

  // Income: the value of the counties counts, and a complete region adds its bonus.
  {
    const s = mkGame(board, 2, 5, 1, 'realistic');
    T.members[0].forEach(i => { s.owner[i] = 0; });
    const inc = E.income(s, board, 0);
    let value = 0;
    s.owner.forEach((o, i) => { if (o === 0) value += S.value[i]; });
    ok(inc.value === value, 'income counts the value of the counties that the player holds');
    ok(inc.regions.includes(0) && inc.bonus >= board.regions[0].bonus && inc.total === inc.base + inc.bonus, 'region bonus counts in the realistic game');
    // The classic game on the same position does not use the value.
    const classic = Object.assign({}, s, { mode: 'classic' });
    ok(E.income(classic, board, 0).base === Math.max(3, Math.floor(inc.owned / 3)), 'the classic income does not use the county data');
  }

  // Dice: an attack on a large county or on rough terrain uses 2 dice at most. All other attacks use 3 at most.
  {
    const s = mkGame(board, 2, 61, 1, 'realistic');
    while (s.phase === 'reinforce') E.apply(s, board, E.ai(s, board));
    let large = 0, normal = 0;
    for (let to = 0; to < n; to++) {
      const from = T.nbrs[to][0];
      s.owner[from] = 0; s.owner[to] = 1; s.armies[from] = 9; s.armies[to] = 9;
      s.pending = null;
      const before = total(s);
      const ev = E.apply(s, board, { type: 'attack', from, to });
      const want = S.large[to] || S.rough[to] ? REAL.hardDice : 3;
      ok(E.attackDice(s, board, to) === want && ev.a.length === want && ev.d.length === 2, 'attack dice on ' + board.territories[to].name);
      ok((ev.limit === REAL.hardDice) === S.hard[to], 'the event marks an attack on a large county or on rough terrain');
      ok(ev.aLoss + ev.dLoss === 2 && before - total(s) === 2, 'losses in the realistic game');
      if (S.hard[to]) large++; else normal++;
      // The same attack in a classic game always uses 3 dice.
      const c = Object.assign({}, s, { mode: 'classic', armies: s.armies.slice(), owner: s.owner.slice() });
      c.armies[from] = 9; c.armies[to] = 9; c.owner[to] = 1;
      ok(E.apply(c, board, { type: 'attack', from, to }).a.length === 3, 'a classic attack uses 3 dice on ' + board.territories[to].name);
    }
    ok(large === S.hard.filter(Boolean).length && large + normal === n, 'each county was attacked one time');
  }

  // Illegal actions are refused in the realistic game too.
  {
    const s = mkGame(board, 2, 11, 1, 'realistic');
    const mine = s.owner.indexOf(0);
    const theirs = s.owner.indexOf(1);
    assert.throws(() => E.apply(s, board, { type: 'place', t: theirs, n: 1 })); checks++;
    assert.throws(() => E.apply(s, board, { type: 'place', t: mine, n: s.toPlace + 1 })); checks++;
    assert.throws(() => E.apply(s, board, { type: 'attack', from: mine, to: theirs })); checks++;
    assert.throws(() => E.apply(s, board, { type: 'endTurn' })); checks++;
  }

  // A saved realistic game continues as the same realistic game.
  {
    const live = mkGame(board, 3, 77, 0.75, 'realistic');
    for (let k = 0; k < 60 && live.phase !== 'over'; k++) E.apply(live, board, E.ai(live, board));
    const saved = JSON.parse(JSON.stringify(live));
    ok(saved.mode === 'realistic', 'a saved game keeps the mode');
    for (let k = 0; k < 300 && live.phase !== 'over'; k++) {
      const act = E.ai(live, board);
      ok(JSON.stringify(act) === JSON.stringify(E.ai(saved, board)), 'a saved realistic game gets the same move');
      ok(JSON.stringify(E.apply(live, board, act)) === JSON.stringify(E.apply(saved, board, act)), 'a saved realistic game gets the same result');
    }
    ok(JSON.stringify(live) === JSON.stringify(saved), 'the saved game and the live game stay equal');
  }

  // Full realistic games between computer players end with one winner.
  const stats = [];
  for (const share of [0.75, 1]) {
    for (let P = 2; P <= 5; P++) {
      const rounds = [];
      for (let seed = 1; seed <= 25; seed++) {
        const s = mkGame(board, P, seed * 1000 + P, share, 'realistic');
        let steps = 0;
        while (s.phase !== 'over') {
          const act = E.ai(s, board);
          const before = total(s);
          const ev = E.apply(s, board, act);
          if (ev.type === 'attack') {
            ok(ev.a.length <= E.attackDice(s, board, ev.to), 'dice limit in a game');
            ok(before - total(s) === ev.aLoss + ev.dLoss, 'army count changes by the losses only');
          } else if (ev.type === 'endTurn') {
            ok(total(s) === before && s.toPlace === E.income(s, board, s.turn).total, 'income at the start of a turn');
          }
          steps++;
          if (steps % 50 === 0) invariants(s, board, 'realistic game ' + P + '/' + seed);
          if (steps > 400000) assert.fail('realistic game did not end: ' + P + ' players, seed ' + seed + ', share ' + share + ', round ' + s.round);
        }
        invariants(s, board, 'realistic game end ' + P + '/' + seed);
        const own = E.counts(s)[s.winner].territories;
        ok(own >= s.goal || s.players.filter(p => p.alive).length === 1, 'winner meets the goal in the realistic game');
        rounds.push(s.round);
      }
      rounds.sort((a, b) => a - b);
      stats.push({ goal: share === 1 ? 'all' : '75%', players: P, games: rounds.length, medianRounds: rounds[12], maxRounds: rounds[24] });
    }
  }
  return { stats, worstSpread };
}

const coverage = [];
for (const id of Object.keys(boards)) {
  const board = boards[id];
  checkClassicSame(board);
  const data = checkCountyData(board);
  const real = checkRealistic(board);
  coverage.push({ board: board.abbr, counties: board.territories.length, noPop: data.missing.pop, noIncome: data.missing.inc, noOutput: data.missing.res,
    meanValue: Number(data.mean.toFixed(2)), maxValue: data.max, bestCountyShare: (100 * data.topShare).toFixed(1) + '%', large: data.large, rough: data.rough,
    largeOrRough: data.hard, startValueSpread: real.worstSpread });
  console.log(board.name + ', realistic game');
  console.table(real.stats);
}
console.log('County data and game values, each board');
console.table(coverage);
const realisticChecks = checks - classicChecks;

/* ---------------------------------------------------------------------------------------
   Checks for the satellite map. They were added on 2026-12-10. No check above this line
   was changed. */
const fs = require('fs');
const G = require(path.resolve(__dirname, '..', 'docs', 'geo.js'));
const MAP_PAD = 46;            // board units around the board that the page shows (PAD in docs/ui.js)
const IMAGE_LIMIT = 1500000;   // bytes: the limit that the owner approved for one image file

// Width and height of a JPEG file, from its frame header.
function jpegSize(file) {
  const buf = fs.readFileSync(file);
  if (buf[0] !== 0xFF || buf[1] !== 0xD8) return null;
  let pos = 2;
  while (pos + 9 < buf.length) {
    if (buf[pos] !== 0xFF) return null;
    const marker = buf[pos + 1];
    if (marker === 0xC0 || marker === 0xC1 || marker === 0xC2) return { w: buf.readUInt16BE(pos + 7), h: buf.readUInt16BE(pos + 5), bytes: buf.length };
    pos += 2 + buf.readUInt16BE(pos + 2);
  }
  return null;
}

function checkSatellite(board) {
  const p = board.proj;
  ok(p && ['lon0', 'lat0', 'lat1', 'lat2', 'xMin', 'yMax', 'scale'].every(k => Number.isFinite(p[k])) && p.scale > 0, board.name + ' has the numbers of its projection');
  const P = G.projection(p);

  // The projection in the page gives the same points as the projection of the board tool.
  let worst = 0;
  board.territories.forEach(t => {
    ok(Number.isFinite(t.lon) && Number.isFinite(t.lat) && t.lon > -180 && t.lon < -60 && t.lat > 20 && t.lat < 55, 'longitude and latitude of ' + t.name);
    const xy = P.toBoard(t.lon, t.lat);
    const miss = Math.hypot(xy[0] - t.x, xy[1] - t.y);
    worst = Math.max(worst, miss);
    ok(miss < 0.08, 'label point of ' + t.name + ' from its longitude and latitude: ' + miss.toFixed(3) + ' board units');   // x and y have 1 decimal
    const g = P.toGeo(xy[0], xy[1]);
    ok(Math.abs(g[0] - t.lon) < 1e-9 && Math.abs(g[1] - t.lat) < 1e-9, 'the projection of ' + t.name + ' goes there and back');
  });
  ok(P.toGeo(0, 0)[1] > P.toGeo(0, board.height)[1], 'north is at the top');
  ok(P.toGeo(0, board.height / 2)[0] < P.toGeo(board.width, board.height / 2)[0], 'east is at the right');

  // The image: a plain grid of longitude and latitude that covers the board and its margin.
  const s = board.sat;
  ok(s && s.file === 'boards/sat/' + board.id + '.jpg' && typeof s.source === 'string' && s.source.length > 0, board.name + ' names its satellite image and the source');
  ok(Number.isInteger(s.w) && Number.isInteger(s.h) && Math.max(s.w, s.h) <= 2048 && Math.min(s.w, s.h) >= 256, 'image size ' + s.w + ' x ' + s.h);
  ok(s.west < s.east && s.south < s.north, 'image box');
  ok(Math.abs((s.east - s.west) / s.w - (s.north - s.south) / s.h) < 1e-9, 'a pixel has the same step in longitude and in latitude');
  for (let k = 0; k <= 40; k++) {
    const f = k / 40;
    const edge = [
      [-MAP_PAD + f * (board.width + 2 * MAP_PAD), -MAP_PAD], [-MAP_PAD + f * (board.width + 2 * MAP_PAD), board.height + MAP_PAD],
      [-MAP_PAD, -MAP_PAD + f * (board.height + 2 * MAP_PAD)], [board.width + MAP_PAD, -MAP_PAD + f * (board.height + 2 * MAP_PAD)]
    ];
    edge.forEach(pt => {
      const g = P.toGeo(pt[0], pt[1]);
      ok(g[0] >= s.west && g[0] <= s.east && g[1] >= s.south && g[1] <= s.north, 'the image covers the map edge at ' + pt);
    });
  }
  const file = path.resolve(__dirname, '..', 'docs', s.file);
  ok(fs.existsSync(file), 'the image file ' + s.file + ' is in the site folder');
  const jpg = jpegSize(file);
  ok(jpg !== null, s.file + ' is a JPEG file');
  ok(jpg.w === s.w && jpg.h === s.h, s.file + ' is ' + jpg.w + ' x ' + jpg.h + ' pixels, the board says ' + s.w + ' x ' + s.h);
  ok(jpg.bytes <= IMAGE_LIMIT, s.file + ' is ' + jpg.bytes + ' bytes');

  /* The fit of the image to the board. The test picture has red = column and green = row
     (each modulo 256), thus the color of a result pixel tells which image pixel it came from. */
  const src = { w: s.w, h: s.h, data: new Uint8ClampedArray(s.w * s.h * 4) };
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      const k = (y * s.w + x) * 4;
      src.data[k] = x & 255; src.data[k + 1] = y & 255; src.data[k + 2] = 128; src.data[k + 3] = 255;
    }
  }
  // Value 0 to 3 in all three colors means "no picture". Keep the test picture clear of that.
  for (let k = 0; k < src.data.length; k += 4) if (src.data[k] < 4 && src.data[k + 1] < 4) src.data[k + 2] = 129;
  const out = { x: -MAP_PAD, y: -MAP_PAD, scale: 1, w: Math.round(board.width + 2 * MAP_PAD), h: Math.round(board.height + 2 * MAP_PAD) };
  const res = G.warp(src, s, p, out);
  ok(res.length === out.w * out.h * 4, 'size of the fitted picture');
  let tested = 0;
  board.territories.forEach(t => {
    const i = Math.floor((t.x - out.x) * out.scale);
    const j = Math.floor((t.y - out.y) * out.scale);
    const g = P.toGeo(out.x + (i + 0.5) / out.scale, out.y + (j + 0.5) / out.scale);
    const sx = (g[0] - s.west) / (s.east - s.west) * s.w - 0.5;
    const sy = (s.north - g[1]) / (s.north - s.south) * s.h - 0.5;
    const k = (j * out.w + i) * 4;
    ok(res[k + 3] === 255, 'the fitted picture has a pixel at ' + t.name);
    const rx = sx % 256, ry = sy % 256;
    if (rx > 2 && rx < 253 && ry > 2 && ry < 253) {   // not at the place where the test pattern starts again
      tested++;
      ok(Math.abs(res[k] - rx) <= 1 && Math.abs(res[k + 1] - ry) <= 1, 'the image is in position at ' + t.name + ' to 1 pixel: ' + res[k] + ',' + res[k + 1] + ' and ' + rx.toFixed(2) + ',' + ry.toFixed(2));
    }
  });
  ok(tested >= board.territories.length * 0.8, 'the position was tested at ' + tested + ' of ' + board.territories.length + ' counties');
  // White and black in the image mean "no picture": the result is transparent there.
  for (const level of [255, 0]) {
    src.data.fill(level);
    const blank = G.warp(src, s, p, { x: 0, y: 0, scale: 0.25, w: Math.round(board.width / 4), h: Math.round(board.height / 4) });
    let solid = 0;
    for (let k = 3; k < blank.length; k += 4) if (blank[k] !== 0) solid++;
    ok(solid === 0, 'a place with no picture (level ' + level + ') is transparent');
  }
  return { worst, tested, bytes: jpg.bytes, size: jpg.w + ' x ' + jpg.h };
}

const beforeSatellite = checks;
const images = [];
for (const id of Object.keys(boards)) {
  const board = boards[id];
  const r = checkSatellite(board);
  images.push({ board: board.abbr, image: r.size, bytes: r.bytes, labelPointError: Number(r.worst.toFixed(3)), positionTestedAt: r.tested });
}
console.log('Satellite image and projection, each board');
console.table(images);
console.log('Image files: ' + images.length + ', ' + images.reduce((a, r) => a + r.bytes, 0) + ' bytes in total.');
console.log('Checks that existed before the Realistic setting: ' + classicChecks + '. Checks for the Realistic setting: ' + realisticChecks + '. Checks for the satellite map: ' + (checks - beforeSatellite) + '.');
console.log('PASS: ' + checks + ' checks');
