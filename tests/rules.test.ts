import { describe, expect, it } from 'vitest';
import { CAT_TYPES, Box, Game, cellsAt, orient, orientations, pivotOf, rotateCells, tilingTypes, fitsAnywhere, TYPE_BY_ID } from '../src/game/rules';
import { playOut } from '../src/game/bots';

describe('cat shapes', () => {
  it('every pose of a cat has the same cell count (2–4) and is connected', () => {
    for (const t of CAT_TYPES) {
      const n = t.poses[0].length;
      expect(n).toBeGreaterThanOrEqual(2); expect(n).toBeLessThanOrEqual(4);
      expect(t.poses.length).toBeLessThanOrEqual(2);
      for (const p of t.poses) {
        expect(p.length).toBe(n);
        const seen = new Set([p[0].join()]); const stack = [p[0]];
        while (stack.length) { const [x, y] = stack.pop()!; for (const c of p) if (Math.abs(c[0] - x) + Math.abs(c[1] - y) === 1 && !seen.has(c.join())) { seen.add(c.join()); stack.push(c); } }
        expect(seen.size).toBe(n);
      }
    }
  });
  it('rotation preserves area and four rotations return to start', () => {
    for (const t of CAT_TYPES) for (const p of t.poses) {
      const r0 = rotateCells(p, 0);
      expect(rotateCells(p, 4)).toEqual(r0);
      for (let r = 0; r < 4; r++) expect(rotateCells(p, r).length).toBe(p.length);
    }
  });
  it('rotating the L tromino 90° clockwise gives the expected cells', () => {
    // (0,0)(1,0)(0,1) → clockwise with y down → (0,0)(1,0)(1,1)
    expect(orient('tab', 1, 1)).toEqual([[0, 0], [1, 0], [1, 1]]);
  });
  it('distinct orientation counts match symmetry', () => {
    expect(orientations('kit').length).toBe(2);
    expect(orientations('tab').length).toBe(2 + 4);
    expect(orientations('long').length).toBe(2 + 4);
    expect(orientations('loaf').length).toBe(1 + 4);
  });
  it('pivot is a cell of the shape and cellsAt puts the pivot on the anchor', () => {
    for (const t of CAT_TYPES) for (const o of orientations(t.id)) {
      const pv = pivotOf(o.cells);
      expect(o.cells.some((c) => c[0] === pv[0] && c[1] === pv[1])).toBe(true);
      const at = cellsAt({ type: t.id, pose: o.pose, rot: o.rot }, 5, 7);
      expect(at.some((c) => c[0] === 5 && c[1] === 7)).toBe(true);
    }
  });
});

describe('placement', () => {
  it('rejects out-of-box and overlapping placements', () => {
    const g = new Game(1);
    const p = g.queue[0]!; p.type = 'long'; p.pose = 0; p.rot = 0;
    expect(g.canPlace(0, 0, 0)).toBe(false); // pivot is the 2nd cell → x = -1
    expect(g.canPlace(0, 1, 0)).toBe(true);
    g.place(0, 1, 0);
    const q = g.queue[1]!; q.type = 'kit'; q.pose = 0; q.rot = 0;
    expect(g.canPlace(1, 0, 0)).toBe(false);
    expect(g.canPlace(1, 0, 1)).toBe(true);
  });
  it('pose toggle keeps area; single-pose kittens cannot toggle', () => {
    const g = new Game(2);
    const p = g.queue[0]!; p.type = 'kit';
    expect(g.togglePose(0)).toBe(false);
    p.type = 'loaf'; p.pose = 0;
    expect(g.togglePose(0)).toBe(true); expect(p.pose).toBe(1);
    expect(orient('loaf', 1, 0).length).toBe(orient('loaf', 0, 0).length);
  });
  it('an exactly full box clears, scores a bonus and brings a bigger box', () => {
    const g = new Game(3);
    const kinds: string[] = [];
    for (let row = 0; row < 4; row++) {
      const slot = g.queue.findIndex((q) => q);
      const p = g.queue[slot]!; p.type = 'long'; p.pose = 0; p.rot = 0;
      const ev = g.place(slot, 1, row);
      expect(ev).not.toBeNull();
      kinds.push(...ev!.map((e) => e.kind));
    }
    expect(kinds).toContain('boxDone');
    expect(g.boxesDone).toBe(1);
    expect([g.box.w, g.box.h]).toEqual([5, 4]);
    expect(g.box.emptyCount).toBe(20);
    expect(g.score).toBe(16 * 10 + 16 * 10);
  });
  it('the used queue slot refills immediately with a new cat', () => {
    const g = new Game(4);
    const m = g.legalMoves()[0];
    const p = g.queue[m.slot]!; p.pose = m.pose; p.rot = m.rot;
    const uid = p.uid;
    const ev = g.place(m.slot, m.ax, m.ay)!;
    expect(ev.some((e) => e.kind === 'refill' && e.slot === m.slot)).toBe(true);
    expect(g.queue.filter((q) => q).length).toBe(3);
    expect(g.queue[m.slot]!.uid).not.toBe(uid);
  });
  it('detects game over when no queued cat fits', () => {
    const g = new Game(5);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) g.box.grid[y * 4 + x] = (x + y) % 2 === 0 ? 1 : -1;
    for (const q of g.queue) expect(fitsAnywhere(g.box, q!.type)).toBe(false);
    g.box.grid[0] = -1; // (0,0)+(1,0) now form one free domino slot
    g.queue[0] = { type: 'kit', pose: 0, rot: 0, uid: 89 };
    g.queue[1] = { type: 'long', pose: 0, rot: 0, uid: 90 };
    g.queue[2] = { type: 'long', pose: 0, rot: 0, uid: 91 };
    g.cfg = { ...g.cfg, fairBias: () => 0 };
    const ev = g.place(0, 0, 0)!;
    // refill draws a random cat; only a 1x1 could fit the remaining isolated cells
    expect(ev.map((e) => e.kind)).toContain('over');
    expect(g.over).toBe(true);
    expect(g.place(1, 0, 0)).toBeNull();
  });
});

describe('exact cover probe', () => {
  it('finds tilings of an empty box and rejects boxes with isolated cells', () => {
    const b = new Box(4, 4);
    expect(tilingTypes(b)).not.toBeNull();
    b.grid.fill(1); b.grid[0] = -1;
    expect(tilingTypes(b)).toBeNull();
  });
  it('offers only cats that can be part of an exact fill', () => {
    expect([...tilingTypes(new Box(3, 1))!]).toEqual(['tab']);
  });
});

describe('seeded starts and balance', () => {
  it('same seed gives the same queue', () => {
    const a = new Game(77), b = new Game(77);
    expect(a.queue.map((q) => q!.type)).toEqual(b.queue.map((q) => q!.type));
  });
  it('the first box of every tested seed is exactly fillable', () => {
    for (let s = 1; s <= 50; s++) expect(tilingTypes(new Game(s).box)).not.toBeNull();
  });
  it('heuristic play clearly beats random play and both runs end', () => {
    let r = 0, h = 0;
    for (let s = 1; s <= 4; s++) {
      const a = playOut(s, 'random'); const b = playOut(s, 'heuristic', 40);
      expect(a.over).toBe(true);
      r += a.score; h += b.score;
    }
    expect(h).toBeGreaterThan(r * 1.5);
  }, 120000);
  it('every pose has a display name', () => {
    for (const t of CAT_TYPES) expect(TYPE_BY_ID[t.id].poseNames.length).toBe(t.poses.length);
  });
});
