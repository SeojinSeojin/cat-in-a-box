/** Simple strategies for balance simulation (random vs. deliberate heuristic). */
import { Rng } from '../engine/rng';
import { Box, Game, tilingTypes } from './rules';

export function randomMove(g: Game, rng: Rng) {
  const moves = g.legalMoves();
  return moves.length ? moves[rng.int(moves.length)] : null;
}

/** Count empty cells with no empty neighbour: they can never be filled. */
function deadCells(box: Box): number {
  let dead = 0;
  for (let y = 0; y < box.h; y++) for (let x = 0; x < box.w; x++) {
    if (box.at(x, y) !== -1) continue;
    const n = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => box.inside(x + dx, y + dy) && box.at(x + dx, y + dy) === -1).length;
    if (n === 0) dead++;
  }
  return dead;
}

export function heuristicMove(g: Game) {
  const moves = g.legalMoves();
  let best = null, bestScore = -Infinity;
  for (const m of moves) {
    const trial = new Box(g.box.w, g.box.h);
    trial.grid = g.box.grid.slice();
    for (const [x, y] of m.cells) trial.grid[y * trial.w + x] = 99;
    let s = 0;
    if (trial.full) s += 1000;
    else {
      s -= deadCells(trial) * 200;
      if (!tilingTypes(trial, 1500)) s -= 120;
      for (const [x, y] of m.cells) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (!trial.inside(nx, ny) || trial.at(nx, ny) !== -1) s += 3;
      }
      s += m.cells.length * 2;
    }
    if (s > bestScore) { bestScore = s; best = m; }
  }
  return best;
}

export function playOut(seed: number, strategy: 'random' | 'heuristic', maxMoves = 400) {
  const g = new Game(seed);
  const rng = new Rng(seed ^ 0x9e3779b9);
  let moves = 0;
  while (!g.over && moves < maxMoves) {
    const m = strategy === 'random' ? randomMove(g, rng) : heuristicMove(g);
    if (!m) break;
    const p = g.queue[m.slot]!; p.pose = m.pose; p.rot = m.rot;
    g.place(m.slot, m.ax, m.ay);
    moves++;
  }
  return { seed, strategy, score: g.score, boxes: g.boxesDone, cats: g.catsPacked, moves, over: g.over };
}
