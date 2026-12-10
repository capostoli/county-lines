/* Balance numbers for the Realistic setting. The script plays games between computer players
   and prints tables. It makes no check: tools/test_engine.js has the checks.
   Run:  node tools/balance_report.js [games for each board, default 60] docs/boards/[0-9]*.js */
'use strict';
const path = require('path');
const E = require(path.resolve(__dirname, '..', 'docs', 'engine.js'));

let args = process.argv.slice(2);
let GAMES = 60;
if (/^\d+$/.test(args[0])) { GAMES = Number(args[0]); args = args.slice(1); }
if (!args.length) { console.error('Give one or more board files.'); process.exit(2); }
args.forEach(f => require(path.resolve(f)));
const boards = globalThis.COUNTY_LINES_BOARDS;
const ids = Object.keys(boards).sort();

function game(board, P, seed, share, mode) {
  return E.newGame(board, { players: Array.from({ length: P }, (_, i) => ({ name: 'P' + i, ai: true })), seed, goalShare: share, mode });
}
// brains[p] is 'real' (the computer player as it is) or 'plain' (it sees the game as a classic game).
function play(board, s, brains) {
  let steps = 0;
  while (s.phase !== 'over') {
    const view = brains && brains[s.turn] === 'plain' ? Object.assign({}, s, { mode: 'classic' }) : s;
    E.apply(s, board, E.ai(view, board));
    if (++steps > 400000) throw new Error('game did not end on board ' + board.id);
  }
  return s;
}
const pct = (a, b) => (b ? (100 * a / b).toFixed(1) + '%' : 'no games');
const median = list => { const a = list.slice().sort((x, y) => x - y); return a[a.length >> 1]; };

// 1. County values on each board.
{
  const rows = [];
  const hist = {};
  let n = 0, total = 0;
  for (const id of ids) {
    const b = boards[id], S = E.stats(b);
    S.value.forEach(v => { hist[v] = (hist[v] || 0) + 1; });
    n += b.territories.length; total += S.total;
    const top = S.value.indexOf(S.max);
    rows.push({ board: b.abbr, counties: b.territories.length, meanValue: Number(S.mean.toFixed(2)), bestValue: S.max, bestCounty: b.territories[top].name,
      bestAsAverageCounties: Number((S.max / S.mean).toFixed(2)), bestShareOfBoard: pct(S.max, S.total),
      bestShareOfPeople: pct(Math.max(...b.territories.map(t => t.pop)), b.territories.reduce((a, t) => a + t.pop, 0)),
      largeCounties: S.large.filter(Boolean).length });
  }
  console.log('1. County values. bestShareOfPeople is the real share of the state population (on the board) in its largest county.');
  console.table(rows);
  console.log('All boards: ' + n + ' counties, mean value ' + (total / n).toFixed(2) + ', counties with each value: ' + JSON.stringify(hist));
}

// 2. The deal: difference in start value and in first income between the players.
{
  const rows = [];
  for (let P = 2; P <= 5; P++) {
    let deals = 0, worst = 0, sum = 0, worstShare = 0, incomeDiff = 0, incomeSame = 0;
    for (const id of ids) {
      const b = boards[id];
      for (let seed = 1; seed <= GAMES; seed++) {
        const s = game(b, P, seed * 77 + P, 0.75, 'realistic');
        const inc = s.players.map((_, p) => E.income(s, b, p));
        const v = inc.map(x => x.value);
        const spread = Math.max(...v) - Math.min(...v);
        const t = inc.map(x => x.base);
        deals++; sum += spread; worst = Math.max(worst, spread);
        worstShare = Math.max(worstShare, spread / Math.min(...v));
        incomeDiff = Math.max(incomeDiff, Math.max(...t) - Math.min(...t));
        if (Math.max(...t) === Math.min(...t)) incomeSame++;
      }
    }
    rows.push({ players: P, deals, meanValueDifference: Number((sum / deals).toFixed(2)), largestValueDifference: worst,
      largestDifferenceAsShare: (100 * worstShare).toFixed(1) + '%', sameIncomeFromValue: pct(incomeSame, deals), largestDifferenceInArmies: incomeDiff });
  }
  console.log('2. The realistic deal: value points of the player with the most, minus the player with the least. Armies: the income from value in the first turn.');
  console.table(rows);
}

// 3. Who wins: by seat, and the player who was dealt the best county. 3 players, goal 75%.
{
  const rows = [];
  for (const mode of ['classic', 'realistic']) {
    const seat = [0, 0, 0];
    let games = 0, bestWins = 0, bestGames = 0;
    const rounds = [];
    for (const id of ids) {
      const b = boards[id], S = E.stats(b);
      const top = S.value.indexOf(S.max);
      for (let seed = 1; seed <= GAMES; seed++) {
        const s = game(b, 3, seed * 131 + 3, 0.75, mode);
        const holder = s.owner[top];
        play(b, s);
        games++; seat[s.winner]++; rounds.push(s.round);
        bestGames++; if (s.winner === holder) bestWins++;
      }
    }
    rows.push({ rules: mode, games, seat1: pct(seat[0], games), seat2: pct(seat[1], games), seat3: pct(seat[2], games),
      holderOfBestCountyWins: pct(bestWins, bestGames), medianRounds: median(rounds), longestGame: Math.max(...rounds) });
  }
  console.log('3. Wins by seat and wins of the player who got the best county at the deal (an even game gives 33.3%).');
  console.table(rows);
}

// 4. The computer player in the realistic game against a computer player that sees a classic game.
{
  let games = 0, wins = 0;
  const byBoard = [];
  for (const id of ids) {
    const b = boards[id];
    let g = 0, w = 0;
    for (let seed = 1; seed <= GAMES; seed++) {
      for (const realSeat of [0, 1]) {
        const s = game(b, 2, 900000 + seed * 59, 0.75, 'realistic');
        play(b, s, realSeat === 0 ? ['real', 'plain'] : ['plain', 'real']);
        g++; if (s.winner === realSeat) w++;
      }
    }
    games += g; wins += w;
    byBoard.push(b.abbr + ' ' + pct(w, g));
  }
  console.log('4. Realistic game, 2 players, each seat played by both. The computer player that uses the county data wins ' + pct(wins, games) + ' of ' + games + ' games.');
  console.log('   Each board: ' + byBoard.join(', '));
}
