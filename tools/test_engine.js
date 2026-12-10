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
console.log('PASS: ' + checks + ' checks');
