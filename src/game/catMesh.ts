/**
 * Procedural low-poly cats whose bodies cover exactly their polyomino cells.
 * Each cell is a soft rounded body segment; adjacent cells are bridged so the cat reads as one
 * continuous animal; a head with ears sits on the head cell and a curled tail on the tail cell.
 */
import * as THREE from 'three';
import { TYPE_BY_ID, orient, pivotOf, type Cell } from './rules';

export interface Coat { base: string; accent: string; belly: string; nose: string; pattern: 'stripes' | 'patches' | 'tips' | 'tuxedo' }
export const COATS: Record<string, Coat> = {
  kit: { base: '#f4ece0', accent: '#a7a3a0', belly: '#fffaf2', nose: '#f2a0a6', pattern: 'patches' },
  tab: { base: '#eba45e', accent: '#c06c33', belly: '#fbe2c2', nose: '#e88a8a', pattern: 'stripes' },
  long: { base: '#9fabb8', accent: '#eef0f2', belly: '#e9edf1', nose: '#ef9aa5', pattern: 'tips' },
  loaf: { base: '#a88a7c', accent: '#f6ede2', belly: '#f6ede2', nose: '#ee98a2', pattern: 'tuxedo' },
};

/** Head / tail cell indices for each pose, in the pose's ORIGINAL cell order. */
const MARKS: Record<string, [number, number][]> = {
  kit: [[1, 0]],
  tab: [[2, 0], [1, 2]],
  long: [[3, 0], [2, 3]],
  loaf: [[1, 2], [1, 3]],
};

const geo = {
  head: new THREE.SphereGeometry(0.43, 28, 18),
  ear: new THREE.ConeGeometry(0.17, 0.3, 3),
  earIn: new THREE.ConeGeometry(0.09, 0.18, 3),
  face: new THREE.PlaneGeometry(0.8, 0.8),
  stripe: new THREE.PlaneGeometry(0.1, 0.5),
  patch: new THREE.CircleGeometry(0.24, 20),
  paw: new THREE.SphereGeometry(0.1, 12, 8),
};
const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, decal = false): THREE.MeshStandardMaterial {
  const key = color + (decal ? ':d' : '');
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...(decal ? { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } : {}) });
    matCache.set(key, m);
  }
  return m;
}

/** Sleepy happy face, seen from above: closed eyes, pink nose, little mouth and blush. */
const faceTex = new Map<string, THREE.CanvasTexture>();
function faceMaterial(nose: string, ink: string): THREE.MeshBasicMaterial {
  const key = nose + ink;
  let t = faceTex.get(key);
  if (!t) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(244,150,150,0.5)';
    for (const x of [62, 194]) { g.beginPath(); g.ellipse(x, 150, 26, 15, 0, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = ink; g.lineWidth = 11; g.lineCap = 'round';
    for (const x of [86, 170]) { g.beginPath(); g.arc(x, 112, 22, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
    g.fillStyle = nose;
    g.beginPath(); g.moveTo(114, 140); g.lineTo(142, 140); g.lineTo(128, 156); g.closePath(); g.fill();
    g.lineWidth = 7;
    g.beginPath(); g.arc(116, 160, 12, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
    g.beginPath(); g.arc(140, 160, 12, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
    t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    faceTex.set(key, t);
  }
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
}

/** Rotate keeping the original order, normalised the same way as rules.orient. */
function rotateKeep(cells: readonly Cell[], rot: number): Cell[] {
  let out = cells.map(([x, y]) => [x, y] as [number, number]);
  for (let i = 0; i < ((rot % 4) + 4) % 4; i++) out = out.map(([x, y]) => [-y, x]);
  const mx = Math.min(...out.map((c) => c[0])), my = Math.min(...out.map((c) => c[1]));
  return out.map(([x, y]) => [x - mx, y - my] as const);
}

/** Outline of a set of unit cells (centred on integer coords) as one loop of corner points. */
function outline(cells: THREE.Vector2[]): THREE.Vector2[] {
  const set = new Set(cells.map((c) => `${c.x},${c.y}`));
  const edges = new Map<string, [number, number]>(); // start corner -> end corner (counter-clockwise in x/y)
  const add = (ax: number, ay: number, bx: number, by: number) => edges.set(`${ax},${ay}`, [bx, by]);
  for (const c of cells) {
    const x0 = c.x - 0.5, x1 = c.x + 0.5, y0 = c.y - 0.5, y1 = c.y + 0.5;
    if (!set.has(`${c.x},${c.y - 1}`)) add(x1, y0, x0, y0);
    if (!set.has(`${c.x - 1},${c.y}`)) add(x0, y0, x0, y1);
    if (!set.has(`${c.x},${c.y + 1}`)) add(x0, y1, x1, y1);
    if (!set.has(`${c.x + 1},${c.y}`)) add(x1, y1, x1, y0);
  }
  const [k0] = edges.keys();
  const pts: THREE.Vector2[] = [];
  let k = k0;
  for (let n = 0; n < 64; n++) {
    const [x, y] = k.split(',').map(Number);
    pts.push(new THREE.Vector2(x, y));
    const nx = edges.get(k)!; k = `${nx[0]},${nx[1]}`;
    if (k === k0) break;
  }
  // drop collinear points
  return pts.filter((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
    return (p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x) !== 0;
  });
}

/** Soft pillow body covering exactly the cells (slightly inset), rounded at every corner. */
function bodyGeometry(cells: THREE.Vector2[], height: number): THREE.ExtrudeGeometry {
  const pts = outline(cells);
  const shape = new THREE.Shape();
  const R = 0.3;
  pts.forEach((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
    const pa = p.clone().add(a.clone().sub(p).normalize().multiplyScalar(R));
    const pb = p.clone().add(b.clone().sub(p).normalize().multiplyScalar(R));
    // shape y = -cell y so that rotating by -90° about x lays it on the floor with +z = rows
    if (i === 0) shape.moveTo(pa.x, -pa.y); else shape.lineTo(pa.x, -pa.y);
    shape.quadraticCurveTo(p.x, -p.y, pb.x, -pb.y);
  });
  shape.closePath();
  const bev = 0.16;
  const g = new THREE.ExtrudeGeometry(shape, { depth: height - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev - 0.07, bevelSegments: 5, curveSegments: 8 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bev, 0);
  g.computeVertexNormals();
  return g;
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

  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const baseM = mat(coat.base), accD = mat(coat.accent, true), bellyM = mat(coat.belly), bellyD = mat(coat.belly, true);
  const H = 0.42;
  const pillow = new THREE.Mesh(bodyGeometry(cells, H), baseM);
  pillow.castShadow = true; pillow.receiveShadow = true;
  body.add(pillow);
  const top = H + 0.002;

  const neighbour = (cell: THREE.Vector2) => cells.find((c) => Math.abs(c.x - cell.x) + Math.abs(c.y - cell.y) === 1) ?? new THREE.Vector2(cell.x, cell.y - 1);
  const hn = neighbour(headCell);
  const hdir = new THREE.Vector2(headCell.x - hn.x, headCell.y - hn.y);

  // coat markings on the flat top of the pillow (not on the head cell, which the head covers)
  cells.forEach((c, i) => {
    if (c.equals(headCell)) return;
    if (coat.pattern === 'stripes') {
      for (const off of [-0.2, 0.05, 0.28]) {
        const s = new THREE.Mesh(geo.stripe, accD);
        s.rotation.x = -Math.PI / 2;
        // stripes run across the cat's length
        s.rotation.z = hdir.x !== 0 ? 0 : Math.PI / 2;
        s.position.set(c.x + (hdir.x !== 0 ? off : 0), top, c.y + (hdir.x !== 0 ? 0 : off));
        body.add(s);
      }
    } else if (coat.pattern === 'patches' && i % 2 === 1) {
      const s = new THREE.Mesh(geo.patch, accD);
      s.rotation.x = -Math.PI / 2; s.scale.set(1.15, 0.9, 1);
      s.position.set(c.x + 0.06, top, c.y - 0.04);
      body.add(s);
    }
  });

  // head: a round, slightly flattened ball resting on the head cell; the face is painted on top
  const head = new THREE.Group();
  head.position.set(headCell.x + hdir.x * 0.04, H + 0.12, headCell.y + hdir.y * 0.04);
  head.rotation.y = Math.atan2(hdir.x, hdir.y);
  head.userData.y0 = head.position.y;
  group.add(head);
  const skull = new THREE.Mesh(geo.head, baseM);
  skull.scale.set(1.15, 0.62, 1.05);
  skull.castShadow = true;
  head.add(skull);
  const skullTop = 0.43 * 0.62;
  if (coat.pattern === 'tuxedo' || coat.pattern === 'tips') {
    const muzzle = new THREE.Mesh(geo.patch, bellyD);
    muzzle.rotation.x = -Math.PI / 2; muzzle.scale.set(0.75, 0.55, 1);
    muzzle.position.set(0, skullTop - 0.005, 0.12);
    head.add(muzzle);
  }
  const face = new THREE.Mesh(geo.face, faceMaterial(coat.nose, '#4a342a'));
  face.rotation.x = -Math.PI / 2; // texture top points to -z (toward the body), nose toward +z (the head direction)
  face.position.set(0, skullTop + 0.004, 0.06);
  if (coat.pattern === 'tuxedo') {
    // dark face: draw features in a light ink but keep the nose pink on a small cream muzzle
    const muzzle = new THREE.Mesh(geo.patch, bellyD);
    muzzle.rotation.x = -Math.PI / 2; muzzle.scale.set(0.55, 0.4, 1);
    muzzle.position.set(0, skullTop + 0.002, 0.13);
    head.add(muzzle);
  }
  head.add(face);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(geo.ear, coat.pattern === 'tips' ? mat(coat.accent) : baseM);
    ear.position.set(s * 0.27, 0.16, -0.22);
    ear.rotation.set(-0.95, 0, s * -0.55);
    ear.castShadow = true;
    head.add(ear);
    const inner = new THREE.Mesh(geo.earIn, mat('#f2b3b0'));
    inner.position.set(s * 0.27, 0.19, -0.2);
    inner.rotation.copy(ear.rotation);
    head.add(inner);
  }
  // front paws tucked in front of the head
  for (const s of [-1, 1]) {
    const paw = new THREE.Mesh(geo.paw, bellyM);
    paw.scale.set(1, 0.6, 1.25);
    const side = new THREE.Vector2(-hdir.y, hdir.x).multiplyScalar(s * 0.16);
    paw.position.set(headCell.x + hdir.x * 0.42 + side.x, 0.07, headCell.y + hdir.y * 0.42 + side.y);
    paw.castShadow = true;
    group.add(paw);
  }

  // tail: a thick soft curl wrapping around the tail end of the body
  const tn = cells.length > 1 ? neighbour(tailCell) : new THREE.Vector2(tailCell.x, tailCell.y + 1);
  const tdir = tailCell.equals(headCell) ? hdir.clone().negate() : new THREE.Vector2(tailCell.x - tn.x, tailCell.y - tn.y);
  const perp = new THREE.Vector2(-tdir.y, tdir.x);
  const base = new THREE.Vector3(tailCell.x + tdir.x * 0.36, 0.14, tailCell.y + tdir.y * 0.36);
  const curve = new THREE.CatmullRomCurve3([
    base,
    base.clone().add(new THREE.Vector3(tdir.x * 0.06 + perp.x * 0.18, 0.02, tdir.y * 0.06 + perp.y * 0.18)),
    base.clone().add(new THREE.Vector3(-tdir.x * 0.1 + perp.x * 0.36, 0.04, -tdir.y * 0.1 + perp.y * 0.36)),
    base.clone().add(new THREE.Vector3(-tdir.x * 0.34 + perp.x * 0.42, 0.06, -tdir.y * 0.34 + perp.y * 0.42)),
  ]);
  const tail = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.085, 10, false), coat.pattern === 'stripes' || coat.pattern === 'tips' ? mat(coat.accent) : baseM);
  tail.castShadow = true;
  group.add(tail);
  const tip = new THREE.Mesh(geo.paw, tail.material as THREE.Material);
  tip.scale.setScalar(0.85); tip.position.copy(curve.getPoint(1));
  group.add(tip);

  const headWorldOffset = head.position.clone().add(new THREE.Vector3(0, 0.3, 0));
  return { group, head, body, tail, eyes: [face], headWorldOffset };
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
