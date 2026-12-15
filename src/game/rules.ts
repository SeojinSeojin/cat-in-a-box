/**
 * Cat in a Box — pure rules. No DOM / THREE imports.
 *
 * A cat is a polyomino with up to two poses (same cell count) and four rotations.
 * The player picks any of the three queued cats, chooses pose + rotation and drops it into
 * the box. A completely full box is closed and shipped; the next (larger) box arrives.
 * The round ends when no queued cat fits anywhere in any pose/rotation.
 */
import { Rng } from '../engine/rng';

export type Cell = readonly [number, number]; // [x (column), y (row)]

export interface CatType {
  id: string;
  name: string;
  poseNames: string[];
  poses: Cell[][];
  weight: number;
}

export const CAT_TYPES: CatType[] = [
  { id: 'kit', name: 'Kitten', poseNames: ['Loaf'], poses: [[[0, 0], [1, 0]]], weight: 0.2 },
  { id: 'tab', name: 'Tabby', poseNames: ['Stretch', 'Curl'], poses: [[[0, 0], [1, 0], [2, 0]], [[0, 0], [1, 0], [0, 1]]], weight: 0.3 },
  { id: 'long', name: 'Longcat', poseNames: ['Stretch', 'Curl'], poses: [[[0, 0], [1, 0], [2, 0], [3, 0]], [[0, 0], [1, 0], [2, 0], [0, 1]]], weight: 0.22 },
  { id: 'loaf', name: 'Chonk', poseNames: ['Loaf', 'Sprawl'], poses: [[[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [2, 0], [1, 1]]], weight: 0.28 },
];
export const TYPE_BY_ID = Object.fromEntries(CAT_TYPES.map((t) => [t.id, t])) as Record<string, CatType>;

export const BOX_SIZES: [number, number][] = [[4, 4], [5, 4], [5, 5], [6, 5], [6, 6]];
export const QUEUE_SIZE = 3;

export interface Piece { type: string; pose: number; rot: number; uid: number }
export interface Placed { id: number; type: string; pose: number; rot: number; cells: Cell[] }

export interface Config {
  /** Probability that a refill is drawn from the cats that can still complete the box exactly. */
  fairBias: (boxIndex: number) => number;
  nodeCap: number;
}
export const DEFAULT_CONFIG: Config = {
  fairBias: (b) => Math.max(0.45, 0.8 - b * 0.06),
  nodeCap: 4000,
};

/** Rotate a cell list `rot` quarter-turns clockwise (screen coords, y down) and normalise to min 0. */
export function rotateCells(cells: readonly Cell[], rot: number): Cell[] {
  let out = cells.map(([x, y]) => [x, y] as [number, number]);
  for (let i = 0; i < ((rot % 4) + 4) % 4; i++) out = out.map(([x, y]) => [-y, x]);
  const mx = Math.min(...out.map((c) => c[0])), my = Math.min(...out.map((c) => c[1]));
  return out.map(([x, y]) => [x - mx, y - my] as const).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

export function orient(type: string, pose: number, rot: number): Cell[] {
  const t = TYPE_BY_ID[type];
  return rotateCells(t.poses[Math.min(pose, t.poses.length - 1)], rot);
}

/** The cell nearest the centroid: the pointer grabs the cat here. */
export function pivotOf(cells: readonly Cell[]): Cell {
  const cx = cells.reduce((s, c) => s + c[0], 0) / cells.length;
  const cy = cells.reduce((s, c) => s + c[1], 0) / cells.length;
  let best = cells[0], bd = Infinity;
  for (const c of cells) {
    const d = (c[0] - cx) ** 2 + (c[1] - cy) ** 2;
    if (d < bd - 1e-9) { bd = d; best = c; }
  }
  return best;
}

export function cellsAt(piece: Pick<Piece, 'type' | 'pose' | 'rot'>, ax: number, ay: number): Cell[] {
  const cells = orient(piece.type, piece.pose, piece.rot);
  const [px, py] = pivotOf(cells);
  return cells.map(([x, y]) => [x - px + ax, y - py + ay] as const);
}

/** Distinct orientations (pose, rot) of a type — duplicates by symmetry removed. */
export function orientations(type: string): { pose: number; rot: number; cells: Cell[] }[] {
  const seen = new Set<string>();
  const out: { pose: number; rot: number; cells: Cell[] }[] = [];
  TYPE_BY_ID[type].poses.forEach((_, pose) => {
    for (let rot = 0; rot < 4; rot++) {
      const cells = orient(type, pose, rot);
      const key = cells.map((c) => c.join(',')).join(';');
      if (!seen.has(key)) { seen.add(key); out.push({ pose, rot, cells }); }
    }
  });
  return out;
}

export class Box {
  grid: number[];
  constructor(public w: number, public h: number) { this.grid = new Array(w * h).fill(-1); }
  inside(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  at(x: number, y: number): number { return this.grid[y * this.w + x]; }
  free(cells: readonly Cell[]): boolean { return cells.every(([x, y]) => this.inside(x, y) && this.at(x, y) === -1); }
  get full(): boolean { return this.grid.every((v) => v !== -1); }
  get emptyCount(): number { return this.grid.filter((v) => v === -1).length; }
}

export function fitsAnywhere(box: Box, type: string): boolean {
  for (const o of orientations(type)) {
    for (let y = 0; y < box.h; y++) for (let x = 0; x < box.w; x++) {
      if (box.free(o.cells.map(([cx, cy]) => [cx + x, cy + y] as const))) return true;
    }
  }
  return false;
}

/**
 * Exact-cover probe: which cat types can cover the first empty cell as part of SOME complete
 * tiling of the remaining space? Returns null when the remaining space cannot be tiled (or the
 * search budget ran out without finding a tiling).
 */
export function tilingTypes(box: Box, nodeCap = 4000): Set<string> | null {
  const grid = box.grid.slice();
  const w = box.w, h = box.h;
  let nodes = 0;
  const placements = CAT_TYPES.flatMap((t) => orientations(t.id).map((o) => ({ type: t.id, cells: o.cells })));
  const firstEmpty = () => grid.indexOf(-1);
  const solve = (): boolean => {
    if (++nodes > nodeCap) return false;
    const i = firstEmpty();
    if (i < 0) return true;
    const fx = i % w, fy = Math.floor(i / w);
    for (const p of placements) {
      // anchor so that the placement's first cell (row-major min) lands on the first empty cell
      const [ox, oy] = p.cells[0];
      const cells = p.cells.map(([x, y]) => [x - ox + fx, y - oy + fy] as const);
      if (!cells.every(([x, y]) => x >= 0 && y >= 0 && x < w && y < h && grid[y * w + x] === -1)) continue;
      for (const [x, y] of cells) grid[y * w + x] = 0;
      const ok = solve();
      for (const [x, y] of cells) grid[y * w + x] = -1;
      if (ok) return true;
    }
    return false;
  };
  const i0 = firstEmpty();
  if (i0 < 0) return new Set();
  const fx = i0 % w, fy = Math.floor(i0 / w);
  const found = new Set<string>();
  for (const p of placements) {
    if (found.has(p.type)) continue;
    const [ox, oy] = p.cells[0];
    const cells = p.cells.map(([x, y]) => [x - ox + fx, y - oy + fy] as const);
    if (!cells.every(([x, y]) => x >= 0 && y >= 0 && x < w && y < h && grid[y * w + x] === -1)) continue;
    for (const [x, y] of cells) grid[y * w + x] = 0;
    nodes = 0;
    if (solve()) found.add(p.type);
    for (const [x, y] of cells) grid[y * w + x] = -1;
  }
  return found.size ? found : null;
}

export type GameEvent =
  | { kind: 'place'; placed: Placed; points: number }
  | { kind: 'boxDone'; boxIndex: number; bonus: number; placed: Placed[] }
  | { kind: 'newBox'; w: number; h: number }
  | { kind: 'refill'; slot: number; piece: Piece }
  | { kind: 'over' };

export class Game {
  readonly rng: Rng;
  box: Box;
  boxIndex = 0;
  placed: Placed[] = [];
  queue: (Piece | null)[] = [];
  score = 0;
  catsPacked = 0;
  boxesDone = 0;
  over = false;
  private nextId = 1;

  constructor(public readonly seed: number, public cfg: Config = DEFAULT_CONFIG) {
    this.rng = new Rng(seed);
    const [w, h] = BOX_SIZES[0];
    this.box = new Box(w, h);
    for (let i = 0; i < QUEUE_SIZE; i++) this.queue.push(this.draw());
  }

  private draw(): Piece {
    let pool = CAT_TYPES;
    if (this.rng.float() < this.cfg.fairBias(this.boxIndex)) {
      const ok = tilingTypes(this.box, this.cfg.nodeCap);
      if (ok && ok.size) pool = CAT_TYPES.filter((t) => ok.has(t.id));
    }
    const total = pool.reduce((s, t) => s + t.weight, 0);
    let r = this.rng.float() * total;
    let type = pool[pool.length - 1].id;
    for (const t of pool) { r -= t.weight; if (r <= 0) { type = t.id; break; } }
    return { type, pose: 0, rot: this.rng.int(4), uid: this.nextId++ };
  }

  canPlace(slot: number, ax: number, ay: number, pose?: number, rot?: number): boolean {
    const p = this.queue[slot];
    if (!p || this.over) return false;
    return this.box.free(cellsAt({ type: p.type, pose: pose ?? p.pose, rot: rot ?? p.rot }, ax, ay));
  }

  rotate(slot: number, dir = 1): boolean {
    const p = this.queue[slot]; if (!p) return false;
    p.rot = (p.rot + dir + 4) % 4; return true;
  }

  togglePose(slot: number): boolean {
    const p = this.queue[slot]; if (!p) return false;
    const n = TYPE_BY_ID[p.type].poses.length;
    if (n < 2) return false;
    p.pose = (p.pose + 1) % n; return true;
  }

  /** Place the cat in `slot` with its pivot at (ax, ay). Returns events, or null if illegal. */
  place(slot: number, ax: number, ay: number): GameEvent[] | null {
    if (!this.canPlace(slot, ax, ay)) return null;
    const p = this.queue[slot]!;
    const cells = cellsAt(p, ax, ay);
    const placed: Placed = { id: this.nextId++, type: p.type, pose: p.pose, rot: p.rot, cells };
    for (const [x, y] of cells) this.box.grid[y * this.box.w + x] = placed.id;
    this.placed.push(placed);
    const points = cells.length * 10;
    this.score += points;
    this.catsPacked++;
    const ev: GameEvent[] = [{ kind: 'place', placed, points }];
    this.queue[slot] = null;
    if (this.box.full) {
      const bonus = this.box.w * this.box.h * 10 + this.boxesDone * 50;
      this.score += bonus;
      ev.push({ kind: 'boxDone', boxIndex: this.boxIndex, bonus, placed: this.placed });
      this.boxesDone++;
      this.boxIndex++;
      const [w, h] = BOX_SIZES[Math.min(this.boxIndex, BOX_SIZES.length - 1)];
      this.box = new Box(w, h);
      this.placed = [];
      ev.push({ kind: 'newBox', w, h });
    }
    // the used slot refills immediately, drawn against the box as it is now
    const piece = this.draw();
    this.queue[slot] = piece;
    ev.push({ kind: 'refill', slot, piece });
    if (!this.queue.some((q) => q && fitsAnywhere(this.box, q.type))) {
      this.over = true;
      ev.push({ kind: 'over' });
    }
    return ev;
  }

  /** All legal moves (slot, pose, rot, anchor). Used by bots and tests. */
  legalMoves(): { slot: number; pose: number; rot: number; ax: number; ay: number; cells: Cell[] }[] {
    const out: { slot: number; pose: number; rot: number; ax: number; ay: number; cells: Cell[] }[] = [];
    this.queue.forEach((p, slot) => {
      if (!p) return;
      for (const o of orientations(p.type)) {
        for (let ay = 0; ay < this.box.h; ay++) for (let ax = 0; ax < this.box.w; ax++) {
          const cells = cellsAt({ type: p.type, pose: o.pose, rot: o.rot }, ax, ay);
          if (this.box.free(cells)) out.push({ slot, pose: o.pose, rot: o.rot, ax, ay, cells });
        }
      }
    });
    return out;
  }
}
