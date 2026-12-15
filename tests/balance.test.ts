/** Balance report: random vs heuristic over fixed seeds. Prints a table (see docs/BALANCE.md). */
import { it } from 'vitest';
import { playOut } from '../src/game/bots';

it.skipIf(!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.BALANCE)('balance report', () => {
  const rows: string[] = [];
  const agg = { random: [0, 0, 0], heuristic: [0, 0, 0] } as Record<string, number[]>;
  for (let s = 101; s <= 120; s++) {
    for (const strat of ['random', 'heuristic'] as const) {
      const r = playOut(s, strat, 600);
      agg[strat][0] += r.score; agg[strat][1] += r.boxes; agg[strat][2] += r.moves;
      rows.push(`${s}\t${strat}\tscore=${r.score}\tboxes=${r.boxes}\tcats=${r.cats}\tover=${r.over}`);
    }
  }
  if ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.BALANCE) {
    console.log(rows.join('\n'));
    for (const k of Object.keys(agg)) console.log(`${k}: mean score ${(agg[k][0] / 20).toFixed(0)}, mean boxes ${(agg[k][1] / 20).toFixed(2)}, mean cats ${(agg[k][2] / 20).toFixed(1)}`);
  }
}, 900000);
