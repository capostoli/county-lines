/* A fingerprint of the classic game.
   For each board, two complete games between computer players are played with fixed seeds.
   The fingerprint is a hash of the deal and of each event of the game. If the classic rules,
   the dice, the deal or the computer player change, the fingerprint changes.

   Write the baseline (do this only with an engine that is known to be correct):
     node tools/classic_digest.js "<note>" docs/boards/[0-9]*.js > tools/classic_baseline.json
   tools/test_engine.js compares the engine with the baseline. */
'use strict';
const path = require('path');

const GAMES = [
  { players: 3, seed: 11, goal: 0.75 },
  { players: 4, seed: 22, goal: 1 }
];

function fnv(h, str) {
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function digest(E, board) {
  return GAMES.map(g => {
    const s = E.newGame(board, {
      players: Array.from({ length: g.players }, (_, i) => ({ name: 'P' + i, ai: true })),
      seed: g.seed,
      goalShare: g.goal
    });
    let h = fnv(2166136261, JSON.stringify([s.owner, s.armies, s.toPlace, s.goal]));
    let steps = 0;
    while (s.phase !== 'over') {
      h = fnv(h, JSON.stringify(E.apply(s, board, E.ai(s, board))));
      steps++;
      if (steps > 400000) throw new Error('game did not end on board ' + board.id);
    }
    return { players: g.players, seed: g.seed, goal: g.goal, winner: s.winner, round: s.round, steps: steps, hash: h };
  });
}

module.exports = { digest: digest };

if (require.main === module) {
  const note = process.argv[2];
  const files = process.argv.slice(3);
  if (!note || !files.length) { console.error('Give a note and one or more board files.'); process.exit(2); }
  const E = require(path.resolve(__dirname, '..', 'docs', 'engine.js'));
  files.forEach(f => require(path.resolve(f)));
  const boards = globalThis.COUNTY_LINES_BOARDS;
  const out = { note: note, boards: {} };
  Object.keys(boards).sort().forEach(id => { out.boards[id] = digest(E, boards[id]); });
  process.stdout.write(JSON.stringify(out, null, 1) + '\n');
}
