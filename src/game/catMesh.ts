/**
 * Procedural low-poly cats whose bodies cover exactly their polyomino cells.
 * Each cell is a soft rounded body segment; adjacent cells are bridged so the cat reads as one
 * continuous animal; a head with ears sits on the head cell and a curled tail on the tail cell.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { TYPE_BY_ID, orient, pivotOf, type Cell } from './rules';

export interface Coat { base: string; accent: string; belly: string; nose: string; pattern: 'stripes' | 'patches' | 'tips' | 'tuxedo' }
export const COATS: Record<string, Coat> = {
  kit: { base: '#f4ece0', accent: '#a7a3a0', belly: '#fffaf2', nose: '#f2a0a6', pattern: 'patches' },
  tab: { base: '#eba45e', accent: '#c06c33', belly: '#fbe2c2', nose: '#e88a8a', pattern: 'stripes' },
  long: { base: '#9fabb8', accent: '#eef0f2', belly: '#e9edf1', nose: '#ef9aa5', pattern: 'tips' },
  loaf: { base: '#514a4f', accent: '#f3eee6', belly: '#f3eee6', nose: '#f0a3ab', pattern: 'tuxedo' },
};

/** Head / tail cell indices for each pose, in the pose's ORIGINAL cell order. */
const MARKS: Record<string, [number, number][]> = {
  kit: [[1, 0]],
  tab: [[2, 0], [1, 2]],
  long: [[3, 0], [2, 3]],
  loaf: [[1, 2], [1, 3]],
};

const geo = {
  seg: new RoundedBoxGeometry(0.84, 0.46, 0.84, 3, 0.2),
  bridge: new RoundedBoxGeometry(0.5, 0.42, 0.66, 2, 0.16),
  head: new THREE.SphereGeometry(0.33, 18, 14),
  ear: new THREE.ConeGeometry(0.12, 0.22, 4),
  eye: new THREE.CapsuleGeometry(0.022, 0.09, 2, 6),
  nose: new THREE.SphereGeometry(0.045, 8, 6),
  cheek: new THREE.CircleGeometry(0.06, 10),
  stripe: new THREE.BoxGeometry(0.1, 0.05, 0.6),
  patch: new THREE.SphereGeometry(0.22, 10, 8),
  paw: new THREE.SphereGeometry(0.1, 8, 6),
};
const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string): THREE.MeshStandardMaterial {
  let m = matCache.get(color);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0 }); matCache.set(color, m); }
  return m;
}
const dark = new THREE.MeshBasicMaterial({ color: '#3a2a22' });
const blush = new THREE.MeshBasicMaterial({ color: '#f4a3a0', transparent: true, opacity: 0.55, depthWrite: false });

/** Rotate keeping the original order, normalised the same way as rules.orient. */
function rotateKeep(cells: readonly Cell[], rot: number): Cell[] {
  let out = cells.map(([x, y]) => [x, y] as [number, number]);
  for (let i = 0; i < ((rot % 4) + 4) % 4; i++) out = out.map(([x, y]) => [-y, x]);
  const mx = Math.min(...out.map((c) => c[0])), my = Math.min(...out.map((c) => c[1]));
  return out.map(([x, y]) => [x - mx, y - my] as const);
}

export interface CatParts { group: THREE.Group; head: THREE.Group; body: THREE.Group; tail: THREE.Object3D; eyes: THREE.Object3D[]; headWorldOffset: THREE.Vector3 }

/**
 * Build a cat for (type, pose, rot). Local origin = pivot cell centre; +x = column, +z = row,
 * so the group can be placed directly at the anchor cell's world position (cell size 1).
 */
export function buildCat(type: string, pose: number, rot: number): CatParts {
  const coat = COATS[type];
  const t = TYPE_BY_ID[type];
  const p = Math.min(pose, t.poses.length - 1);
  const sorted = orient(type, p, rot);
  const [px, py] = pivotOf(sorted);
  const kept = rotateKeep(t.poses[p], rot);
  const [hi, ti] = MARKS[type][p];
  const cells = kept.map(([x, y]) => new THREE.Vector2(x - px, y - py));
  const headCell = cells[hi], tailCell = cells[ti];
  const set = new Set(cells.map((c) => `${c.x},${c.y}`));

  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const baseM = mat(coat.base), accM = mat(coat.accent), bellyM = mat(coat.belly);
  const Y = 0.25;
  cells.forEach((c, i) => {
    const seg = new THREE.Mesh(geo.seg, baseM);
    seg.position.set(c.x, Y, c.y);
    seg.castShadow = true; seg.receiveShadow = true;
    body.add(seg);
    // patterns on the top surface
    if (coat.pattern === 'stripes') {
      for (const off of [-0.22, 0.02, 0.26]) {
        const s = new THREE.Mesh(geo.stripe, accM);
        s.position.set(c.x + off, Y + 0.215, c.y);
        s.rotation.y = 0.25;
        body.add(s);
      }
    } else if (coat.pattern === 'patches' && i % 2 === 0) {
      const s = new THREE.Mesh(geo.patch, accM);
      s.scale.set(1.2, 0.25, 1);
      s.position.set(c.x + 0.12, Y + 0.2, c.y - 0.1);
      body.add(s);
    } else if (coat.pattern === 'tuxedo' && c.equals(headCell)) {
      const s = new THREE.Mesh(geo.patch, bellyM);
      s.scale.set(1.5, 0.3, 1.5);
      s.position.set(c.x, Y + 0.17, c.y);
      body.add(s);
    }
    // fill the middle of 2x2 blocks so chonky loafs have no hole
    if (set.has(`${c.x + 1},${c.y}`) && set.has(`${c.x},${c.y + 1}`) && set.has(`${c.x + 1},${c.y + 1}`)) {
      const f = new THREE.Mesh(geo.bridge, baseM);
      f.scale.set(1.4, 0.98, 1);
      f.position.set(c.x + 0.5, Y - 0.01, c.y + 0.5);
      body.add(f);
    }
    // bridges to right / down neighbours
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      if (!set.has(`${c.x + dx},${c.y + dy}`)) continue;
      const b = new THREE.Mesh(geo.bridge, baseM);
      b.position.set(c.x + dx * 0.5, Y - 0.01, c.y + dy * 0.5);
      if (dy) b.rotation.y = Math.PI / 2;
      b.castShadow = true;
      body.add(b);
    }
  });

  // facing: from the head cell's neighbour toward the head cell (or +z for single-direction loafs)
  const neighbour = (cell: THREE.Vector2) => cells.find((c) => Math.abs(c.x - cell.x) + Math.abs(c.y - cell.y) === 1) ?? new THREE.Vector2(cell.x, cell.y - 1);
  const hn = neighbour(headCell);
  const hdir = new THREE.Vector2(headCell.x - hn.x, headCell.y - hn.y);
  const head = new THREE.Group();
  head.position.set(headCell.x + hdir.x * 0.08, Y + 0.33, headCell.y + hdir.y * 0.08);
  head.rotation.y = Math.atan2(hdir.x, hdir.y);
  group.add(head);
  const skull = new THREE.Mesh(geo.head, baseM);
  skull.scale.set(1.12, 0.88, 1);
  skull.castShadow = true;
  head.add(skull);
  if (coat.pattern === 'tuxedo' || coat.pattern === 'tips') {
    const muzzle = new THREE.Mesh(geo.patch, bellyM);
    muzzle.scale.set(0.95, 0.6, 0.7);
    muzzle.position.set(0, -0.08, 0.17);
    head.add(muzzle);
  }
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(geo.ear, coat.pattern === 'tips' ? accM : baseM);
    ear.position.set(s * 0.19, 0.27, -0.04);
    ear.rotation.set(-0.15, Math.PI / 4, s * -0.35);
    ear.castShadow = true;
    head.add(ear);
    const eye = new THREE.Mesh(geo.eye, dark);
    eye.position.set(s * 0.13, 0.04, 0.3);
    eye.rotation.z = Math.PI / 2 + s * 0.25;
    head.add(eye);
    const ch = new THREE.Mesh(geo.cheek, blush);
    ch.position.set(s * 0.22, -0.06, 0.27);
    ch.rotation.y = s * 0.5;
    head.add(ch);
  }
  const nose = new THREE.Mesh(geo.nose, mat(coat.nose));
  nose.position.set(0, -0.03, 0.33);
  head.add(nose);
  // front paws peeking out beside the head
  for (const s of [-1, 1]) {
    const paw = new THREE.Mesh(geo.paw, bellyM);
    paw.scale.set(1, 0.7, 1.3);
    const side = new THREE.Vector2(-hdir.y, hdir.x).multiplyScalar(s * 0.22);
    paw.position.set(headCell.x + hdir.x * 0.36 + side.x, 0.06, headCell.y + hdir.y * 0.36 + side.y);
    group.add(paw);
  }

  // tail: curls out of the tail cell, away from the body
  const tn = cells.length > 1 ? neighbour(tailCell) : new THREE.Vector2(tailCell.x, tailCell.y + 1);
  const tdir = tailCell.equals(headCell) ? hdir.clone().negate() : new THREE.Vector2(tailCell.x - tn.x, tailCell.y - tn.y);
  const perp = new THREE.Vector2(-tdir.y, tdir.x);
  const base = new THREE.Vector3(tailCell.x + tdir.x * 0.3, Y + 0.05, tailCell.y + tdir.y * 0.3);
  const curve = new THREE.CatmullRomCurve3([
    base,
    base.clone().add(new THREE.Vector3(tdir.x * 0.14 + perp.x * 0.1, 0.06, tdir.y * 0.14 + perp.y * 0.1)),
    base.clone().add(new THREE.Vector3(tdir.x * 0.08 + perp.x * 0.32, 0.1, tdir.y * 0.08 + perp.y * 0.32)),
    base.clone().add(new THREE.Vector3(-tdir.x * 0.18 + perp.x * 0.4, 0.14, -tdir.y * 0.18 + perp.y * 0.4)),
  ]);
  const tail = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.07, 6, false), coat.pattern === 'tips' ? accM : coat.pattern === 'stripes' ? accM : baseM);
  tail.castShadow = true;
  group.add(tail);

  const headWorldOffset = head.position.clone().add(new THREE.Vector3(0, 0.35, 0));
  return { group, head, body, tail, eyes: head.children.filter((c) => (c as THREE.Mesh).geometry === geo.eye), headWorldOffset };
}

/** A soft "z" sprite for sleeping cats. */
let zTex: THREE.CanvasTexture | null = null;
export function zSprite(): THREE.Sprite {
  if (!zTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.font = '600 48px Fredoka, system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 8; g.strokeStyle = '#fffaf0'; g.strokeText('z', 32, 34);
    g.fillStyle = '#7b6aa8'; g.fillText('z', 32, 34);
    zTex = new THREE.CanvasTexture(c);
    zTex.colorSpace = THREE.SRGBColorSpace;
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: zTex, transparent: true, depthWrite: false }));
  s.scale.setScalar(0.35);
  return s;
}
