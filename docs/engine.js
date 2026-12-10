/* County Lines: rules engine.
   Pure functions on a plain JSON state. No DOM. Runs in the browser and in Node.
   A board comes from tools/build_board.py: territories, links, regions. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CountyLinesEngine = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var topoCache = new WeakMap();

  // Neighbor lists and region member lists for a board.
  function topo(board) {
    var t = topoCache.get(board);
    if (t) return t;
    var n = board.territories.length;
    var nbrs = [];
    var kind = {};
    for (var i = 0; i < n; i++) nbrs.push([]);
    board.links.forEach(function (l) {
      nbrs[l[0]].push(l[1]);
      nbrs[l[1]].push(l[0]);
      kind[l[0] + '-' + l[1]] = l[2];
      kind[l[1] + '-' + l[0]] = l[2];
    });
    var members = board.regions.map(function () { return []; });
    board.territories.forEach(function (ter, i) { members[ter.region].push(i); });
    t = { n: n, nbrs: nbrs, kind: kind, members: members };
    topoCache.set(board, t);
    return t;
  }

  // Seeded random numbers (mulberry32). The seed is part of the state.
  function rnd(state) {
    var t = (state.seed = (state.seed + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function die(state) { return 1 + Math.floor(rnd(state) * 6); }

  function fail(msg) { throw new Error(msg); }

  // ------------------------------------------------------------ realistic game

  /* The realistic game uses real facts about each county. A board file gives them:
       pop    people who live in the county
       inc    median household income, in dollars
       res    output of farms, forests, fisheries, mines, and oil and gas wells, in thousands of dollars
              (farm and mine give the two parts)
       water  water area inside the county line, in square miles
       sqmi   land area, in square miles
       lc     land cover from satellite data, percent of the land: [forest, wetland, farm, city, open]
     A fact that the source does not give is null.
     Each scale compares a county with the median county of the same board, and each scale
     has a maximum. Thus one very large county cannot decide a game. */
  var REAL = {
    peopleStep: 2,       // each 2 doublings of population add 1 people point
    peopleMin: 1,
    peopleMax: 4,
    wealthLow: 0.9,      // income below 0.9 x the median: 0 wealth points
    wealthHigh: 1.1,     // income of 1.1 x the median or more: 2 wealth points. Between them: 1.
    outputOne: 2,        // resource output of 2 x the median or more: 1 resource point
    outputTwo: 8,        // resource output of 8 x the median or more: 2 resource points
    waterShare: 1 / 3,   // water is 1/3 or more of the county area: 1 resource point
    resourceMax: 2,
    largeRatio: 1.5,     // land area of 1.5 x the median or more: a large county
    roughPercent: 67,    // forest plus wetland on 67% or more of the land (2/3): rough terrain
    hardDice: 2,         // the maximum number of dice for an attack on a large county or on rough terrain
    valuePerArmy: 10,    // 1 army in each turn for each 10 value points that a player holds
    startPerCounty: 1.5  // as in the classic game: 1.5 more armies for each county at the start
  };

  var statsCache = new WeakMap();

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }

  function median(list) {
    var a = list.filter(function (v) { return v != null && v > 0; }).sort(function (x, y) { return x - y; });
    if (!a.length) return null;
    var h = a.length >> 1;
    return a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2;
  }

  /* The game values of each county for the realistic game:
       people (1 to 4), wealth (0 to 2), resources (0 to 2), value = the sum of the three,
       garrison = the armies at the start, large = true for a large county, rough = true for
       rough terrain, hard = large or rough, land = the land type with the largest share
       (0 forest and wetland, 1 farm, 2 city, 3 open land, -1 no data). */
  function stats(board) {
    var S = statsCache.get(board);
    if (S) return S;
    var ts = board.territories;
    var pop = ts.map(function (t) { return num(t.pop); });
    var inc = ts.map(function (t) { return num(t.inc); });
    var res = ts.map(function (t) { return num(t.res); });
    var land = ts.map(function (t) { return num(t.sqmi); });
    var med = { pop: median(pop), inc: median(inc), res: median(res), sqmi: median(land) };
    S = {
      ok: !!board.data && med.pop != null && med.inc != null,
      med: med, people: [], wealth: [], resources: [], output: [], wet: [], value: [], garrison: [], large: [],
      rough: [], hard: [], land: [],
      total: 0, mean: 0, max: 0
    };
    ts.forEach(function (t, i) {
      // A county with no value for a fact gets the level of the median county.
      var people = 2;
      if (pop[i] > 0 && med.pop) {
        people = Math.round(2 + Math.log2(pop[i] / med.pop) / REAL.peopleStep);
        people = Math.max(REAL.peopleMin, Math.min(REAL.peopleMax, people));
      }
      var wealth = 1;
      if (inc[i] > 0 && med.inc) wealth = inc[i] < REAL.wealthLow * med.inc ? 0 : inc[i] >= REAL.wealthHigh * med.inc ? 2 : 1;
      var output = 0;
      if (res[i] > 0 && med.res) output = res[i] >= REAL.outputTwo * med.res ? 2 : res[i] >= REAL.outputOne * med.res ? 1 : 0;
      var water = num(t.water) || 0;
      var wet = land[i] != null && water > 0 && water >= REAL.waterShare * (water + land[i]) ? 1 : 0;
      var resources = Math.min(REAL.resourceMax, output + wet);
      var value = people + wealth + resources;
      S.people.push(people);
      S.wealth.push(wealth);
      S.output.push(output);
      S.wet.push(wet);
      S.resources.push(resources);
      S.value.push(value);
      S.garrison.push(people);
      var large = !!(land[i] > 0 && med.sqmi && land[i] >= REAL.largeRatio * med.sqmi);
      var lc = Array.isArray(t.lc) && t.lc.length === 5 ? t.lc : null;
      var rough = !!lc && lc[0] + lc[1] >= REAL.roughPercent;
      var top = -1;
      if (lc) {
        var types = [lc[0] + lc[1], lc[2], lc[3], lc[4]];
        for (var k = 0; k < 4; k++) if (top < 0 || types[k] > types[top]) top = k;
      }
      S.large.push(large);
      S.rough.push(rough);
      S.hard.push(large || rough);
      S.land.push(top);
      S.total += value;
      if (value > S.max) S.max = value;
    });
    S.mean = S.total / ts.length;
    statsCache.set(board, S);
    return S;
  }

  function realistic(state) { return state.mode === 'realistic'; }

  function shuffle(list, state) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(rnd(state) * (i + 1));
      var tmp = list[i]; list[i] = list[j]; list[j] = tmp;
    }
    return list;
  }

  /* The deal of the realistic game. The counties are put in order of value, then cut into
     bands of one county for each player. Each player gets one county of each band, thus all
     players start with almost the same total value. Each county starts with its garrison.
     Then each player gets armies up to the same total. */
  function dealRealistic(state, board, T) {
    var S = stats(board);
    var n = T.n;
    var P = state.players.length;
    var i, k, p;
    var order = [];
    for (i = 0; i < n; i++) order.push(i);
    shuffle(order, state);
    var rank = {};
    order.forEach(function (t, r) { rank[t] = r; });
    order.sort(function (a, b) { return (S.value[b] - S.value[a]) || (rank[a] - rank[b]); });
    for (k = 0; k < n; k += P) {
      var seats = [];
      // A band that is not full goes to the players who move later.
      for (i = 0; i < Math.min(P, n - k); i++) seats.push(n - k < P ? P - 1 - i : i);
      shuffle(seats, state);
      for (i = 0; i < seats.length; i++) state.owner[order[k + i]] = seats[i];
    }
    var own = [];
    var sum = [];
    var target = 0;
    for (p = 0; p < P; p++) { own.push([]); sum.push(0); }
    for (i = 0; i < n; i++) {
      state.armies[i] = S.garrison[i];
      own[state.owner[i]].push(i);
      sum[state.owner[i]] += S.garrison[i];
    }
    for (p = 0; p < P; p++) {
      target = Math.max(target, sum[p], own[p].length + Math.round(own[p].length * REAL.startPerCounty));
    }
    for (p = 0; p < P; p++) {
      for (i = sum[p]; i < target; i++) state.armies[own[p][Math.floor(rnd(state) * own[p].length)]]++;
    }
  }

  function income(state, board, p) {
    var T = topo(board);
    var owned = 0;
    for (var i = 0; i < T.n; i++) if (state.owner[i] === p) owned++;
    var regions = [];
    var bonus = 0;
    T.members.forEach(function (mem, r) {
      if (mem.length && mem.every(function (i) { return state.owner[i] === p; })) {
        regions.push(r);
        bonus += board.regions[r].bonus;
      }
    });
    if (realistic(state)) {
      // Reinforcements follow the value of the counties, not their number.
      var S = stats(board);
      var value = 0;
      for (var k = 0; k < T.n; k++) if (state.owner[k] === p) value += S.value[k];
      var rbase = Math.max(3, Math.floor(value / REAL.valuePerArmy));
      return { owned: owned, value: value, base: rbase, bonus: bonus, regions: regions, total: rbase + bonus };
    }
    var base = Math.max(3, Math.floor(owned / 3));
    return { owned: owned, base: base, bonus: bonus, regions: regions, total: base + bonus };
  }

  function counts(state) {
    var out = state.players.map(function () { return { territories: 0, armies: 0 }; });
    for (var i = 0; i < state.owner.length; i++) {
      out[state.owner[i]].territories++;
      out[state.owner[i]].armies += state.armies[i];
    }
    return out;
  }

  function startTurn(state, board) {
    state.phase = 'reinforce';
    state.pending = null;
    state.fortified = false;
    state.income = income(state, board, state.turn).total;
    state.toPlace = state.income;
  }

  /* opts: { players: [{ name, ai }], seed, goalShare, mode }
     goalShare is the share of territories that wins the game (1 = all of them).
     mode is 'classic' (all counties are equal) or 'realistic' (the real county data changes
     the game). A state with no mode is a classic game: that is a game saved by an older page. */
  function newGame(board, opts) {
    var T = topo(board);
    var n = T.n;
    var P = opts.players.length;
    if (P < 2) fail('A game needs two or more players.');
    if (P > n) fail('This board has fewer territories than players.');
    var mode = opts.mode === 'realistic' ? 'realistic' : 'classic';
    if (opts.mode != null && opts.mode !== mode) fail('Unknown game mode: ' + opts.mode);
    if (mode === 'realistic' && !stats(board).ok) fail('This board has no county data for the realistic game.');
    var state = {
      v: 1,
      boardId: board.id,
      mode: mode,
      seed: (opts.seed >>> 0) || 1,
      players: opts.players.map(function (p, i) { return { name: p.name, ai: !!p.ai, alive: true, slot: p.slot == null ? i : p.slot }; }),
      owner: new Array(n),
      armies: new Array(n),
      turn: 0,
      phase: 'reinforce',
      toPlace: 0,
      income: 0,
      round: 1,
      pending: null,
      fortified: false,
      goal: Math.max(1, Math.min(n, Math.ceil(n * (opts.goalShare || 1)))),
      winner: null
    };
    if (mode === 'realistic') {
      dealRealistic(state, board, T);
      startTurn(state, board);
      return state;
    }
    var order = [];
    var i, j, tmp;
    for (i = 0; i < n; i++) { order.push(i); state.armies[i] = 1; }
    for (i = n - 1; i > 0; i--) {
      j = Math.floor(rnd(state) * (i + 1));
      tmp = order[i]; order[i] = order[j]; order[j] = tmp;
    }
    // The deal starts with the last player, so a player who moves later gets the spare territory.
    order.forEach(function (t, k) { state.owner[t] = P - 1 - (k % P); });
    for (var p = 0; p < P; p++) {
      var own = [];
      for (i = 0; i < n; i++) if (state.owner[i] === p) own.push(i);
      var extra = Math.round(own.length * 1.5);
      for (i = 0; i < extra; i++) state.armies[own[Math.floor(rnd(state) * own.length)]]++;
    }
    startTurn(state, board);
    return state;
  }

  // The maximum number of dice for an attack on territory `to`.
  function attackDice(state, board, to) {
    return realistic(state) && stats(board).hard[to] ? REAL.hardDice : 3;
  }

  function attackTargets(state, board, from) {
    var T = topo(board);
    if (state.owner[from] !== state.turn || state.armies[from] < 2) return [];
    return T.nbrs[from].filter(function (u) { return state.owner[u] !== state.turn; });
  }

  // Own territories that a path through own territories reaches.
  function fortifyTargets(state, board, from) {
    var T = topo(board);
    var me = state.owner[from];
    if (me !== state.turn || state.armies[from] < 2) return [];
    var seen = {};
    seen[from] = true;
    var stack = [from];
    var out = [];
    while (stack.length) {
      var u = stack.pop();
      T.nbrs[u].forEach(function (v) {
        if (!seen[v] && state.owner[v] === me) { seen[v] = true; out.push(v); stack.push(v); }
      });
    }
    return out;
  }

  function checkWin(state) {
    var p = state.turn;
    var owned = 0;
    for (var i = 0; i < state.owner.length; i++) if (state.owner[i] === p) owned++;
    var alive = state.players.filter(function (pl) { return pl.alive; }).length;
    if (owned >= state.goal || alive === 1) {
      state.winner = p;
      state.phase = 'over';
      state.pending = null;
      return true;
    }
    return false;
  }

  /* Apply one action. Returns an event that says what happened. Throws on an action
     that the rules do not permit.
       { type: 'place', t, n }
       { type: 'attack', from, to }
       { type: 'move', n }              more armies into the territory just taken
       { type: 'endAttack' }
       { type: 'fortify', from, to, n }
       { type: 'endTurn' } */
  function apply(state, board, action) {
    var T = topo(board);
    var me = state.turn;
    var A = state.armies;
    var O = state.owner;
    if (state.phase === 'over') fail('The game is over.');

    if (action.type === 'place') {
      if (state.phase !== 'reinforce') fail('You can place armies only in the reinforce phase.');
      if (O[action.t] !== me) fail('You can place armies only on your territories.');
      if (!(action.n >= 1 && action.n <= state.toPlace) || action.n !== Math.floor(action.n)) fail('Wrong number of armies.');
      A[action.t] += action.n;
      state.toPlace -= action.n;
      if (state.toPlace === 0) state.phase = 'attack';
      return { type: 'place', player: me, t: action.t, n: action.n };
    }

    if (action.type === 'attack') {
      if (state.phase !== 'attack') fail('You can attack only in the attack phase.');
      var from = action.from;
      var to = action.to;
      if (O[from] !== me) fail('You can attack only from your territory.');
      if (O[to] === me) fail('You cannot attack your territory.');
      if (T.nbrs[from].indexOf(to) < 0) fail('These territories are not neighbors.');
      if (A[from] < 2) fail('An attack needs two or more armies.');
      state.pending = null;
      var defender = O[to];
      var aDice = [];
      var dDice = [];
      var i;
      var limit = attackDice(state, board, to);
      for (i = Math.min(limit, A[from] - 1); i > 0; i--) aDice.push(die(state));
      for (i = Math.min(2, A[to]); i > 0; i--) dDice.push(die(state));
      aDice.sort(function (x, y) { return y - x; });
      dDice.sort(function (x, y) { return y - x; });
      var aLoss = 0;
      var dLoss = 0;
      for (i = 0; i < Math.min(aDice.length, dDice.length); i++) {
        if (aDice[i] > dDice[i]) dLoss++; else aLoss++;   // a tie goes to the defender
      }
      A[from] -= aLoss;
      A[to] -= dLoss;
      var ev = { type: 'attack', player: me, defender: defender, from: from, to: to, a: aDice, d: dDice,
                 aLoss: aLoss, dLoss: dLoss, conquered: false, eliminated: null, won: false };
      if (limit < 3) ev.limit = limit;   // the target is a large county or rough terrain (realistic game only)
      if (A[to] === 0) {
        // The armies that attacked go in. The player can then move more.
        var moved = Math.min(aDice.length, A[from] - 1);
        O[to] = me;
        A[to] = moved;
        A[from] -= moved;
        ev.conquered = true;
        ev.moved = moved;
        if (A[from] > 1) state.pending = { from: from, to: to, max: A[from] - 1 };
        if (O.indexOf(defender) < 0) {
          state.players[defender].alive = false;
          ev.eliminated = defender;
        }
        ev.won = checkWin(state);
      }
      return ev;
    }

    if (action.type === 'move') {
      if (!state.pending) fail('There is no move to complete.');
      var pm = state.pending;
      if (!(action.n >= 0 && action.n <= pm.max) || action.n !== Math.floor(action.n)) fail('Wrong number of armies.');
      A[pm.from] -= action.n;
      A[pm.to] += action.n;
      state.pending = null;
      return { type: 'move', player: me, from: pm.from, to: pm.to, n: action.n };
    }

    if (action.type === 'endAttack') {
      if (state.phase !== 'attack') fail('The attack phase is not active.');
      state.pending = null;
      state.phase = 'fortify';
      return { type: 'endAttack', player: me };
    }

    if (action.type === 'fortify') {
      if (state.phase !== 'fortify') fail('You can fortify only in the fortify phase.');
      if (state.fortified) fail('You can fortify one time in each turn.');
      if (O[action.from] !== me || O[action.to] !== me || action.from === action.to) fail('Select two of your territories.');
      if (!(action.n >= 1 && action.n <= A[action.from] - 1) || action.n !== Math.floor(action.n)) fail('Wrong number of armies.');
      if (fortifyTargets(state, board, action.from).indexOf(action.to) < 0) fail('No path through your territories connects these two.');
      A[action.from] -= action.n;
      A[action.to] += action.n;
      state.fortified = true;
      return { type: 'fortify', player: me, from: action.from, to: action.to, n: action.n };
    }

    if (action.type === 'endTurn') {
      if (state.phase === 'reinforce' && state.toPlace > 0) fail('Place all your armies first.');
      var P = state.players.length;
      var next = me;
      do {
        next = (next + 1) % P;
        if (next === 0) state.round++;
      } while (!state.players[next].alive);
      state.turn = next;
      startTurn(state, board);
      return { type: 'endTurn', player: me, next: next, income: state.income };
    }

    fail('Unknown action: ' + action.type);
  }

  // ------------------------------------------------------------ computer player

  function pairScore(state, board, T, me, from, to) {
    var O = state.owner;
    var A = state.armies;
    var r = board.territories[to].region;
    var mem = T.members[r];
    var mine = 0;
    var theirs = 0;
    var enemy = O[to];
    var enemyTotal = 0;
    var i;
    for (i = 0; i < mem.length; i++) {
      if (O[mem[i]] === me) mine++;
      else if (O[mem[i]] === enemy) theirs++;
    }
    for (i = 0; i < T.n; i++) if (O[i] === enemy) enemyTotal++;
    var s = 6 * mine / mem.length + 2 * board.regions[r].bonus / mem.length;
    if (theirs === mem.length) s += 1.5 * board.regions[r].bonus;   // break a region that a rival holds
    if (enemyTotal <= 2) s += 3;                                    // remove a weak rival
    s -= 0.8 * A[to];
    s += 0.4 * A[from];
    if (realistic(state)) {
      // A county of high value gives more armies in each turn: prefer it as a target.
      var S = stats(board);
      s += AI_REAL.value * (S.value[to] - S.mean) / S.mean;
    }
    return s;
  }

  /* How the computer player sees the realistic game. The weight comes from test games against
     a computer player that ignores the county data. A larger weight won more games in total
     and lost games on some boards. More care before an attack on a large county was tested
     too: it lost more games, thus the computer player does not use it. */
  var AI_REAL = {
    value: 2   // weight of the county value when the computer player selects a target
  };

  function bestPair(state, board, T, me, needAdvantage) {
    var O = state.owner;
    var A = state.armies;
    var best = null;
    for (var from = 0; from < T.n; from++) {
      if (O[from] !== me) continue;
      if (needAdvantage && A[from] < 2) continue;
      var nb = T.nbrs[from];
      for (var k = 0; k < nb.length; k++) {
        var to = nb[k];
        if (O[to] === me) continue;
        // Attack with a clear advantage. Large armies need a smaller ratio, or two
        // large armies face each other and neither attacks.
        if (needAdvantage && A[from] < Math.min(1.5 * A[to] + 1.5, 1.15 * A[to] + 3)) continue;
        var s = pairScore(state, board, T, me, from, to);
        if (!best || s > best.s) best = { s: s, from: from, to: to };
      }
    }
    return best;
  }

  function hasEnemyNeighbor(state, T, t, me) {
    return T.nbrs[t].some(function (u) { return state.owner[u] !== me; });
  }

  // An estimate of the armies that territory t needs to take all its rival neighbors.
  function armiesNeeded(state, T, t, me) {
    var s = 0;
    T.nbrs[t].forEach(function (u) { if (state.owner[u] !== me) s += 1.5 * state.armies[u] + 2; });
    return s;
  }

  // The next action for the player whose turn it is. The function does not change the state.
  function ai(state, board) {
    var T = topo(board);
    var me = state.turn;
    var O = state.owner;
    var A = state.armies;
    var t;

    if (state.phase === 'reinforce') {
      if (state.toPlace === state.income) {
        // First, hold a region that is complete and has a weak border.
        var weak = null;
        income(state, board, me).regions.forEach(function (r) {
          T.members[r].forEach(function (m) {
            var threat = 0;
            T.nbrs[m].forEach(function (u) { if (O[u] !== me) threat = Math.max(threat, A[u]); });
            var deficit = threat - A[m] + 1;
            if (threat > 0 && deficit > 0 && (!weak || deficit > weak.deficit)) weak = { t: m, deficit: deficit };
          });
        });
        var cap = Math.floor(state.toPlace / 2);
        if (weak && cap >= 1) return { type: 'place', t: weak.t, n: Math.min(weak.deficit, cap) };
      }
      var bp = bestPair(state, board, T, me, false);
      if (bp) return { type: 'place', t: bp.from, n: state.toPlace };
      return { type: 'place', t: O.indexOf(me), n: state.toPlace };
    }

    if (state.phase === 'attack') {
      if (state.pending) {
        // Keep the armies that the old territory needs for its other rival neighbors.
        // Send the remainder forward. Thus one large army spreads out, and does not
        // move in a line that the rival takes back.
        var pm = state.pending;
        var needFrom = armiesNeeded(state, T, pm.from, me);
        var needTo = armiesNeeded(state, T, pm.to, me);
        var n;
        if (needTo === 0) n = 0;
        else if (needFrom === 0) n = pm.max;
        else if (pm.max >= needFrom + needTo) n = pm.max - Math.ceil(needFrom);
        else n = Math.floor(pm.max * needTo / (needFrom + needTo));
        return { type: 'move', n: n };
      }
      var ap = bestPair(state, board, T, me, true);
      if (ap) return { type: 'attack', from: ap.from, to: ap.to };
      return { type: 'endAttack' };
    }

    if (state.phase === 'fortify') {
      if (!state.fortified) {
        var src = -1;
        for (t = 0; t < T.n; t++) {
          if (O[t] === me && A[t] > 1 && !hasEnemyNeighbor(state, T, t, me) && (src < 0 || A[t] > A[src])) src = t;
        }
        if (src >= 0) {
          var bestTo = -1;
          var bestNeed = -Infinity;
          fortifyTargets(state, board, src).forEach(function (u) {
            var threat = 0;
            T.nbrs[u].forEach(function (w) { if (O[w] !== me) threat += A[w]; });
            if (threat > 0 && threat - A[u] > bestNeed) { bestNeed = threat - A[u]; bestTo = u; }
          });
          if (bestTo >= 0) return { type: 'fortify', from: src, to: bestTo, n: A[src] - 1 };
        }
      }
      return { type: 'endTurn' };
    }

    return null;
  }

  return {
    REAL: REAL,
    AI_REAL: AI_REAL,
    topo: topo,
    stats: stats,
    attackDice: attackDice,
    newGame: newGame,
    income: income,
    counts: counts,
    attackTargets: attackTargets,
    fortifyTargets: fortifyTargets,
    apply: apply,
    ai: ai
  };
});
