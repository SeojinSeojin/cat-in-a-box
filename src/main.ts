import '@fontsource/fredoka/400.css';
import '@fontsource/fredoka/600.css';
import './engine/styles.css';
import './game/game.css';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Stage } from './engine/stage';
import { Shell } from './engine/ui';
import { Tweens, ease } from './engine/tween';
import { Particles } from './engine/particles';
import { runLoop, exposeTestHook, urlSeed } from './engine/loop';
import { randomSeed } from './engine/rng';
import { audio } from './engine/audio';
import { modelInstance, assetUrl } from './engine/models';
import { Game, TYPE_BY_ID, cellsAt, type GameEvent, type Piece } from './game/rules';
import { buildCat, zSprite, type CatParts } from './game/catMesh';
import { heuristicMove } from './game/bots';

// ------------------------------------------------------------------ setup
const shell = new Shell({ title: 'Cat in a Box', ns: 'cat-in-a-box' });
const controls = document.createElement('div');
controls.className = 'controls';
controls.innerHTML = `
  <button class="btn ctl" id="btn-rotate" aria-label="Rotate cat (Q/E, right-click)"><svg viewBox="0 0 24 24"><path d="M19 12a7 7 0 1 1-2.1-5" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M20 3.5v5h-5" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>Rotate</button>
  <button class="btn ctl" id="btn-pose" aria-label="Change pose (Space)"><svg viewBox="0 0 24 24"><path d="M4 16c2-6 6-9 12-9m0 0l-3-3m3 3l-3 3" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Pose</span></button>`;
shell.root.appendChild(controls);
const rotateBtn = controls.querySelector('#btn-rotate') as HTMLButtonElement;
const poseBtn = controls.querySelector('#btn-pose') as HTMLButtonElement;

shell.stat('score', 'Score', 0);
shell.stat('box', 'Box', 1);
shell.stat('best', 'Best', shell.store.get('best', 0));

const stage = new Stage(document.getElementById('app')!, { background: '#f2e4cf', pitch: 60, sunIntensity: 2.0, hemiIntensity: 1.6, shadowSize: 11 });
stage.insets.bottom = window.innerWidth < 620 ? 120 : 84;
const tweens = new Tweens();
const fx = new Particles(stage.scene);
const applyMotion = (r: boolean) => { tweens.reduced = r; fx.reduced = r; };
applyMotion(shell.reducedMotion);
shell.onMotionChange = applyMotion;

// ------------------------------------------------------------------ static scene
const wood = new THREE.MeshStandardMaterial({ color: '#c69467', roughness: 0.9 });
const woodDark = new THREE.MeshStandardMaterial({ color: '#a97850', roughness: 0.9 });
const table = new THREE.Mesh(new RoundedBoxGeometry(40, 1, 30, 2, 0.3), wood);
table.position.y = -0.55; table.receiveShadow = true;
stage.scene.add(table);
for (let i = -7; i <= 7; i++) {
  const plank = new THREE.Mesh(new THREE.BoxGeometry(40, 0.02, 0.04), woodDark);
  plank.position.set(0, -0.045, i * 2.1);
  stage.scene.add(plank);
}
// a soft rug under the box
const rug = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 0.04, 48), new THREE.MeshStandardMaterial({ color: '#e7c9b5', roughness: 1 }));
rug.scale.z = 0.92; rug.position.y = -0.03; rug.receiveShadow = true;
stage.scene.add(rug);

const kraft = new THREE.MeshStandardMaterial({ color: '#cfa673', roughness: 0.95 });
const kraftIn = new THREE.MeshStandardMaterial({ color: '#b98c58', roughness: 0.95 });
const tapeM = new THREE.MeshStandardMaterial({ color: '#e9d9b8', roughness: 0.6 });

interface BoxView { root: THREE.Group; w: number; h: number; flaps: THREE.Object3D[]; cats: THREE.Group }
let boxView: BoxView | null = null;

function makeBox(w: number, h: number): BoxView {
  const root = new THREE.Group();
  const wallH = 0.62, t = 0.1;
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.08, h + 0.1), kraftIn);
  floor.position.y = 0.0; floor.receiveShadow = true;
  root.add(floor);
  const lineM = new THREE.MeshBasicMaterial({ color: '#a47b4b', transparent: true, opacity: 0.55 });
  for (let x = 1; x < w; x++) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.01, h), lineM); l.position.set(x - w / 2, 0.045, 0); root.add(l); }
  for (let y = 1; y < h; y++) { const l = new THREE.Mesh(new THREE.BoxGeometry(w, 0.01, 0.025), lineM); l.position.set(0, 0.045, y - h / 2); root.add(l); }
  const walls: [number, number, number, number][] = [[0, -(h / 2 + t / 2), w + 2 * t, t], [0, h / 2 + t / 2, w + 2 * t, t], [-(w / 2 + t / 2), 0, t, h], [w / 2 + t / 2, 0, t, h]];
  for (const [x, z, sx, sz] of walls) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, wallH, sz), kraft);
    m.position.set(x, wallH / 2 - 0.04, z); m.castShadow = true; m.receiveShadow = true;
    root.add(m);
  }
  // flaps hinge on the top edge of each wall and lie open outward
  const flaps: THREE.Object3D[] = [];
  const flapDefs: { pos: THREE.Vector3; len: number; depth: number; axis: 'x' | 'z'; sign: number }[] = [
    { pos: new THREE.Vector3(0, wallH - 0.04, -(h / 2 + t)), len: w + 2 * t, depth: h / 2, axis: 'x', sign: -1 },
    { pos: new THREE.Vector3(0, wallH - 0.04, h / 2 + t), len: w + 2 * t, depth: h / 2, axis: 'x', sign: 1 },
    { pos: new THREE.Vector3(-(w / 2 + t), wallH + 0.02, 0), len: h, depth: w / 2, axis: 'z', sign: -1 },
    { pos: new THREE.Vector3(w / 2 + t, wallH + 0.02, 0), len: h, depth: w / 2, axis: 'z', sign: 1 },
  ];
  for (const d of flapDefs) {
    const hinge = new THREE.Group();
    hinge.position.copy(d.pos);
    const flap = new THREE.Mesh(d.axis === 'x' ? new THREE.BoxGeometry(d.len, 0.05, d.depth) : new THREE.BoxGeometry(d.depth, 0.05, d.len), kraft);
    flap.castShadow = true; flap.receiveShadow = true;
    if (d.axis === 'x') flap.position.z = d.sign * d.depth / 2; else flap.position.x = d.sign * d.depth / 2;
    hinge.add(flap);
    hinge.userData = { axis: d.axis, sign: d.sign };
    setFlap(hinge, 0);
    root.add(hinge);
    flaps.push(hinge);
  }
  const cats = new THREE.Group();
  root.add(cats);
  return { root, w, h, flaps, cats };
}
/** k = 0 open (lying outward, tilted down a little), k = 1 closed over the box. */
function setFlap(hinge: THREE.Object3D, k: number): void {
  const { axis, sign } = hinge.userData as { axis: 'x' | 'z'; sign: number };
  const a = -0.35 + (Math.PI + 0.35) * k; // -0.35: resting open, tilted down outside; PI: folded over the box
  if (axis === 'x') hinge.rotation.x = sign < 0 ? a : -a;
  else hinge.rotation.z = sign < 0 ? -a : a;
}

const cellWorld = (x: number, y: number, w: number, h: number) => new THREE.Vector3(x - w / 2 + 0.5, 0, y - h / 2 + 0.5);

// ------------------------------------------------------------------ layout (tray, mascot)
interface Layout { portrait: boolean; tray: THREE.Vector3[]; trayScale: number; mascot: THREE.Vector3; mascotYaw: number }
let layout: Layout;
const trayGroup = new THREE.Group();
stage.scene.add(trayGroup);
const cushionM = ['#c9b6e4', '#a9d1c3', '#f3c1a6'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1 }));
const cushions: THREE.Mesh[] = [];
for (let i = 0; i < 3; i++) {
  const c = new THREE.Mesh(new RoundedBoxGeometry(3.1, 0.24, 3.1, 4, 0.12), cushionM[i]);
  c.receiveShadow = true; c.castShadow = true;
  cushions.push(c);
  trayGroup.add(c);
}
const selRing = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.07, 8, 48), new THREE.MeshBasicMaterial({ color: '#fff6dc' }));
selRing.rotation.x = Math.PI / 2;
trayGroup.add(selRing);

function computeLayout(): void {
  const portrait = window.innerWidth / window.innerHeight < 1.05;
  if (portrait) {
    layout = { portrait, tray: [-3.35, 0, 3.35].map((x) => new THREE.Vector3(x, 0.1, 5.5)), trayScale: 0.7, mascot: new THREE.Vector3(3.2, 0, -4.3), mascotYaw: -0.5 };
    stage.focus.set(new THREE.Vector3(-4.95, 0, -5.0), new THREE.Vector3(4.95, 0.8, 7.1));
  } else {
    layout = { portrait, tray: [-3.3, 0, 3.3].map((z) => new THREE.Vector3(7.0, 0.1, z)), trayScale: 0.68, mascot: new THREE.Vector3(-5.6, 0, -0.6), mascotYaw: 0.9 };
    stage.focus.set(new THREE.Vector3(-6.8, 0, -4.9), new THREE.Vector3(8.8, 0.8, 4.9));
  }
  cushions.forEach((c, i) => c.position.copy(layout.tray[i]));
  if (mascot) { mascot.position.copy(layout.mascot); mascot.rotation.y = layout.mascotYaw; }
}
stage.onResize(() => { stage.insets.bottom = window.innerWidth < 620 ? 120 : 84; computeLayout(); });

// ------------------------------------------------------------------ mascot
let mascot: THREE.Group | null = null;
const mascotState = { hop: 0, tilt: 0, sad: 0, look: 0 };
modelInstance(assetUrl('cute-kitten.glb'), 1.7, 'y').then((m) => {
  mascot = new THREE.Group();
  mascot.add(m);
  stage.scene.add(mascot);
  computeLayout();
});
function mascotHop(big = false): void {
  tweens.add(big ? 0.7 : 0.4, (k) => { mascotState.hop = Math.sin(k * Math.PI) * (big ? 1.0 : 0.35); }, { ease: ease.linear });
  if (big && mascot) { const r0 = mascot.rotation.y; tweens.add(0.7, (k) => { if (mascot) mascot.rotation.y = r0 + k * Math.PI * 2; }); }
}
function mascotTilt(): void { tweens.add(0.5, (k) => { mascotState.tilt = Math.sin(k * Math.PI * 2) * 0.25; }, { ease: ease.linear }); }

// ------------------------------------------------------------------ game state & views
let game: Game;
let selected = 0;
let busy = false;
let hover: { x: number; y: number } | null = null;
let touchPreviewAt: { x: number; y: number } | null = null;
const trayCats: (CatParts | null)[] = [null, null, null];
const ghostGroup = new THREE.Group();
stage.scene.add(ghostGroup);
let ghostCat: CatParts | null = null;
const ghostTileGeo = new RoundedBoxGeometry(0.92, 0.04, 0.92, 2, 0.02);
const ghostOk = new THREE.MeshBasicMaterial({ color: '#7cc99a', transparent: true, opacity: 0.55, depthWrite: false });
const ghostBad = new THREE.MeshBasicMaterial({ color: '#e98b7c', transparent: true, opacity: 0.55, depthWrite: false });
const ghostTiles: THREE.Mesh[] = [];
const sleepers: { cat: CatParts; phase: number; next: number }[] = [];
let seedForRetry = 0;

function newGame(seed = urlSeed() ?? randomSeed()): void {
  seedForRetry = seed;
  game = new Game(seed);
  selected = 0;
  busy = false;
  hover = null; touchPreviewAt = null;
  sleepers.length = 0;
  if (boxView) stage.scene.remove(boxView.root);
  boxView = makeBox(game.box.w, game.box.h);
  stage.scene.add(boxView.root);
  for (let i = 0; i < 3; i++) setTrayCat(i, game.queue[i]!, false);
  mascotState.sad = 0;
  updateHud();
  updateGhost();
}

function setTrayCat(slot: number, piece: Piece, animate = true): void {
  const old = trayCats[slot];
  if (old) trayGroup.remove(old.group);
  const cat = buildCat(piece.type, piece.pose, piece.rot);
  cat.group.userData.slot = slot;
  trayGroup.add(cat.group);
  trayCats[slot] = cat;
  placeTrayCat(slot);
  if (animate) {
    const g = cat.group, s = layout.trayScale;
    tweens.add(0.35, (k) => g.scale.setScalar(s * k), { ease: ease.outBack });
  }
}
function placeTrayCat(slot: number): void {
  const cat = trayCats[slot]; if (!cat) return;
  const piece = game.queue[slot]!;
  // centre the cat's cell bounding box on the cushion
  const cells = cellsAt(piece, 0, 0);
  const cx = (Math.min(...cells.map((c) => c[0])) + Math.max(...cells.map((c) => c[0]))) / 2;
  const cy = (Math.min(...cells.map((c) => c[1])) + Math.max(...cells.map((c) => c[1]))) / 2;
  const s = layout.trayScale;
  cat.group.scale.setScalar(s);
  cat.group.position.set(layout.tray[slot].x - cx * s, 0.24, layout.tray[slot].z - cy * s);
}

function updateHud(): void {
  shell.stat('score', 'Score', game.score);
  shell.stat('box', 'Box', game.boxIndex + 1);
  const p = game.queue[selected];
  if (p) {
    const t = TYPE_BY_ID[p.type];
    const label = t.poses.length > 1 ? `${t.poseNames[(p.pose + 1) % 2]}` : 'Pose';
    (poseBtn.querySelector('span') as HTMLElement).textContent = label;
    poseBtn.disabled = t.poses.length < 2;
  }
  const n = game.box.emptyCount;
  shell.setHint(game.over ? '' : selected < 0 ? `Pick a cat · ${n} spaces left` : `${n} spaces left · fill the box to ship it`);
  rotateBtn.disabled = selected < 0;
  if (selected < 0) poseBtn.disabled = true;
}

function rebuildGhost(): void {
  if (ghostCat) ghostGroup.remove(ghostCat.group);
  const p = game.queue[selected];
  ghostCat = p ? buildCat(p.type, p.pose, p.rot) : null;
  if (ghostCat) ghostGroup.add(ghostCat.group);
}

function updateGhost(): void {
  const p = game.queue[selected];
  const at = hover ?? touchPreviewAt;
  ghostGroup.visible = !!(p && at && !busy && !game.over && boxView);
  if (!ghostGroup.visible || !p || !at || !boxView) return;
  const cells = cellsAt(p, at.x, at.y);
  const ok = game.canPlace(selected, at.x, at.y);
  while (ghostTiles.length < 4) { const m = new THREE.Mesh(ghostTileGeo, ghostOk); ghostTiles.push(m); ghostGroup.add(m); }
  ghostTiles.forEach((m, i) => {
    m.visible = i < cells.length;
    if (!m.visible) return;
    const [x, y] = cells[i];
    m.material = ok ? ghostOk : ghostBad;
    m.position.copy(cellWorld(x, y, boxView!.w, boxView!.h)).setY(0.07);
  });
  if (ghostCat) {
    ghostCat.group.position.copy(cellWorld(at.x, at.y, boxView.w, boxView.h)).setY(0.28);
    ghostCat.group.visible = true;
  }
}

function select(slot: number): void {
  if (!game.queue[slot] || game.over) return;
  if (selected !== slot) { selected = slot; audio.tap(1.2); rebuildGhost(); }
  touchPreviewAt = null;
  updateHud(); updateGhost();
}
function rotateSel(dir = 1): void {
  if (selected < 0) { audio.invalid(); shell.toast('Pick a cat from a cushion first'); return; }
  if (busy || game.over || !game.rotate(selected, dir)) return;
  audio.swish();
  setTrayCat(selected, game.queue[selected]!, false);
  const g = trayCats[selected]!.group;
  const r0 = dir * -0.6;
  tweens.add(0.18, (k) => { g.rotation.y = r0 * (1 - k); });
  rebuildGhost(); updateGhost(); updateHud();
}
function poseSel(): void {
  if (busy || game.over) return;
  if (selected < 0) { audio.invalid(); shell.toast('Pick a cat from a cushion first'); return; }
  if (!game.togglePose(selected)) { audio.invalid(); shell.toast('Kittens only have one pose'); return; }
  audio.chirp(1.1);
  setTrayCat(selected, game.queue[selected]!, false);
  const g = trayCats[selected]!.group, s = layout.trayScale;
  tweens.add(0.3, (k) => g.scale.set(s * (1 + 0.15 * Math.sin(k * Math.PI)), s * (1 - 0.2 * Math.sin(k * Math.PI)), s * (1 + 0.15 * Math.sin(k * Math.PI))));
  rebuildGhost(); updateGhost(); updateHud();
}

async function tryPlace(x: number, y: number): Promise<void> {
  if (busy || game.over) return;
  const slot = selected;
  const piece = game.queue[slot];
  if (!piece) { audio.invalid(); shell.toast('Pick a cat from a cushion first'); return; }
  const events = game.place(slot, x, y);
  if (!events) {
    audio.invalid(); mascotTilt();
    if (ghostCat) { const g = ghostCat.group; const x0 = g.position.x; tweens.add(0.3, (k) => { g.position.x = x0 + Math.sin(k * Math.PI * 6) * 0.08 * (1 - k); }, { ease: ease.linear }); }
    return;
  }
  busy = true;
  hover = null; touchPreviewAt = null;
  updateGhost();
  await playEvents(events, piece, slot);
  busy = false;
  selected = -1; // the drop is done: nothing is selected until the player picks the next cat
  updateHud();
  rebuildGhost();
  updateGhost();
  if (game.over) endGame();
}

async function playEvents(events: GameEvent[], piece: Piece, slot: number): Promise<void> {
  const bv = boxView!;
  for (const e of events) {
    if (e.kind === 'place') {
      // the tray cat jumps into the box
      const tc = trayCats[slot]!;
      trayGroup.remove(tc.group);
      trayCats[slot] = null;
      const cat = buildCat(piece.type, piece.pose, piece.rot);
      const [ax, ay] = anchorOf(piece, e.placed.cells);
      const target = cellWorld(ax, ay, bv.w, bv.h).setY(0.05);
      bv.cats.add(cat.group);
      const from = tc.group.position.clone();
      const fromScale = tc.group.scale.x;
      cat.group.position.copy(from);
      audio.swish();
      await tweens.add(0.32, (k) => {
        cat.group.position.lerpVectors(from, target, k);
        cat.group.position.y = THREE.MathUtils.lerp(from.y, target.y, k) + Math.sin(k * Math.PI) * 1.6;
        cat.group.scale.setScalar(THREE.MathUtils.lerp(fromScale, 1, k));
      }, { ease: ease.inOutSine });
      audio.thud(e.placed.cells.length / 2);
      audio.chirp(0.9 + Math.random() * 0.2, 2);
      fx.burst(target.clone().setY(0.3), { count: 8, colors: ['#f6e7cf', '#e8d2b0'], speed: 1.6, up: 1.2, size: 0.12, gravity: 4, life: 0.5 });
      tweens.add(0.35, (k) => cat.group.scale.set(1 + 0.12 * (1 - k), 1 - 0.25 * (1 - k), 1 + 0.12 * (1 - k)), { ease: ease.outElastic });
      sleepers.push({ cat, phase: Math.random() * 6, next: 1 + Math.random() * 3 });
      popScore(target, `+${e.points}`);
      mascotHop(false);
      shell.stat('score', 'Score', game.score - events.filter((x) => x.kind === 'boxDone').reduce((s, x) => s + (x as { bonus: number }).bonus, 0));
    } else if (e.kind === 'boxDone') {
      await tweens.wait(0.2);
      audio.chime(6, e.boxIndex);
      // every cat falls asleep: a puff of z's
      for (const s of sleepers) { const z = zSprite(); z.position.copy(s.cat.group.position).add(s.cat.headWorldOffset); stage.scene.add(z); floatZ(z); }
      await tweens.wait(0.35);
      await Promise.all(bv.flaps.map((f, i) => tweens.add(0.45, (k) => setFlap(f, k), { delay: i * 0.12, ease: ease.inOutSine })));
      audio.thud(2);
      const tape = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, bv.h + 0.4), tapeM);
      tape.position.y = 0.62 + 0.11;
      bv.root.add(tape);
      tweens.add(0.25, (k) => tape.scale.set(1, 1, Math.max(0.01, k)));
      fx.burst(new THREE.Vector3(0, 1.2, 0), { count: 26, colors: ['#f6b8a8', '#ffd88a', '#b8dcc6', '#c9b6e4'], speed: 4, up: 5, size: 0.16, shape: 'quad', life: 1.1 });
      shell.toast(`Box packed! +${e.bonus}`);
      mascotHop(true);
      shell.stat('score', 'Score', game.score);
      await tweens.wait(0.45);
      // ship it
      const root = bv.root;
      audio.swish();
      await tweens.add(0.6, (k) => { root.position.x = -k * 22; root.rotation.y = k * 0.1; }, { ease: ease.inCubic });
      stage.scene.remove(root);
      sleepers.length = 0;
    } else if (e.kind === 'newBox') {
      const nb = makeBox(e.w, e.h);
      boxView = nb;
      stage.scene.add(nb.root);
      nb.root.position.x = 22;
      audio.swish();
      await tweens.add(0.55, (k) => { nb.root.position.x = 22 * (1 - k); }, { ease: ease.outBack });
      shell.stat('box', 'Box', game.boxIndex + 1);
    } else if (e.kind === 'refill') {
      setTrayCat(e.slot, e.piece, true);
      audio.pop(1.3);
    }
  }
}

/** Recover the pivot anchor from the placed cells (pivot cell of the oriented shape). */
function anchorOf(piece: Piece, cells: readonly (readonly [number, number])[]): [number, number] {
  const rel = cellsAt(piece, 0, 0);
  // the anchor is the offset that maps rel → cells (same order: both are sorted)
  const minA = rel.reduce((m, c) => (c[1] < m[1] || (c[1] === m[1] && c[0] < m[0]) ? c : m));
  const minB = cells.reduce((m, c) => (c[1] < m[1] || (c[1] === m[1] && c[0] < m[0]) ? c : m));
  return [minB[0] - minA[0], minB[1] - minA[1]];
}

function floatZ(z: THREE.Sprite): void {
  const y0 = z.position.y, x0 = z.position.x;
  tweens.add(1.6, (k) => {
    z.position.y = y0 + k * 1.2; z.position.x = x0 + Math.sin(k * 6) * 0.12;
    (z.material as THREE.SpriteMaterial).opacity = Math.min(1, (1 - k) * 2);
    z.scale.setScalar(0.25 + k * 0.25);
  }, { ease: ease.linear, done: () => stage.scene.remove(z) });
}

const popLayer = document.createElement('div');
popLayer.className = 'pops';
shell.root.appendChild(popLayer);
function popScore(at: THREE.Vector3, text: string): void {
  const p = stage.toScreen(at.clone().setY(1));
  const el = document.createElement('div');
  el.className = 'pop'; el.textContent = text;
  el.style.left = `${p.x}px`; el.style.top = `${p.y}px`;
  popLayer.appendChild(el);
  setTimeout(() => el.remove(), 900);
}

function endGame(): void {
  const best = shell.store.get('best', 0);
  const record = game.score > best;
  if (record) shell.store.set('best', game.score);
  shell.stat('best', 'Best', Math.max(best, game.score));
  mascotState.sad = 1;
  audio.lose();
  shell.setHint('');
  setTimeout(() => {
    shell.card(`<h2>No room for these cats</h2>
      <div class="big" id="final-score">${game.score}</div>
      <p>${game.boxesDone} box${game.boxesDone === 1 ? '' : 'es'} shipped · ${game.catsPacked} cats packed</p>
      ${record ? '<p class="record">New best!</p>' : `<p>Best: ${best}</p>`}
      <p class="seed">Seed ${game.seed}</p>`, [
      { label: 'Play again', primary: true, id: 'btn-again', onClick: () => newGame(randomSeed()) },
      { label: 'Same cats', id: 'btn-retry', onClick: () => newGame(seedForRetry) },
    ]);
  }, tweens.reduced ? 100 : 900);
}

function showRules(first: boolean): void {
  shell.card(`<h2>Cat in a Box</h2>
    <p>Fit the sleepy cats into the box. A completely full box ships, and a bigger one arrives.</p>
    <ul>
      <li>Pick a cat on the cushions, then tap a spot in the box.</li>
      <li><b>Rotate</b> (Q/E, right-click) and change <b>pose</b> (Space) to make it fit.</li>
      <li>Single empty squares can never be filled. The game ends when no cat fits.</li>
    </ul>`, [{ label: first ? 'Play' : 'Back to the box', primary: true, id: 'play', onClick: () => {} }]);
}
shell.onHelp = () => showRules(false);
shell.onRestart = () => newGame(randomSeed());

// ------------------------------------------------------------------ input
const pickables = () => cushions;
function boardCellAt(cx: number, cy: number, offsetRows = 0): { x: number; y: number } | null {
  if (!boxView) return null;
  const p = stage.pointOnPlane(cx, cy, 0.3);
  if (!p) return null;
  const x = Math.floor(p.x + boxView.w / 2), y = Math.floor(p.z + boxView.h / 2 - offsetRows);
  if (x < -1 || y < -1 || x > boxView.w || y > boxView.h) return null;
  return { x: Math.max(0, Math.min(boxView.w - 1, x)), y: Math.max(0, Math.min(boxView.h - 1, y)) };
}
function traySlotAt(cx: number, cy: number): number {
  const ray = stage.rayFrom(cx, cy);
  const hit = ray.intersectObjects(pickables(), false)[0];
  if (hit) return cushions.indexOf(hit.object as THREE.Mesh);
  // also accept taps on the cats themselves
  const cats = trayCats.filter(Boolean).map((c) => c!.group);
  const h2 = ray.intersectObjects(cats, true)[0];
  if (h2) { let o: THREE.Object3D | null = h2.object; while (o && o.userData.slot === undefined) o = o.parent; return o ? o.userData.slot : -1; }
  return -1;
}

let drag: { slot: number; x0: number; y0: number; moved: boolean; touch: boolean } | null = null;
stage.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
stage.canvas.addEventListener('pointerdown', (e) => {
  if (shell.modalOpen || busy || game.over) return;
  if (e.button === 2) { rotateSel(1); return; }
  const slot = traySlotAt(e.clientX, e.clientY);
  if (slot >= 0) {
    if (slot === selected && game.queue[slot]) { drag = { slot, x0: e.clientX, y0: e.clientY, moved: false, touch: e.pointerType !== 'mouse' }; return; }
    select(slot);
    drag = { slot, x0: e.clientX, y0: e.clientY, moved: false, touch: e.pointerType !== 'mouse' };
    (drag as { fresh?: boolean }).fresh = true;
    return;
  }
  const cell = boardCellAt(e.clientX, e.clientY);
  if (!cell) return;
  if (e.pointerType === 'mouse') { void tryPlace(cell.x, cell.y); return; }
  // touch: first tap previews, second tap on the same spot places
  if (touchPreviewAt && touchPreviewAt.x === cell.x && touchPreviewAt.y === cell.y) { void tryPlace(cell.x, cell.y); return; }
  touchPreviewAt = cell;
  audio.tap(1.4);
  updateGhost();
  shell.setHint(game.canPlace(selected, cell.x, cell.y) ? 'Tap again to place' : "Doesn't fit there — rotate, change pose or move");
});
stage.canvas.addEventListener('pointermove', (e) => {
  if (drag) {
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 12) drag.moved = true;
    if (drag.moved) {
      // while dragging with a finger, show the cat a little above the finger so it stays visible
      hover = boardCellAt(e.clientX, e.clientY - (drag.touch ? 60 : 0));
      updateGhost();
    }
    return;
  }
  if (e.pointerType !== 'mouse' || shell.modalOpen) return;
  const c = boardCellAt(e.clientX, e.clientY);
  if (c?.x !== hover?.x || c?.y !== hover?.y) { hover = c; updateGhost(); }
});
window.addEventListener('pointerup', (e) => {
  if (!drag) return;
  const d = drag as typeof drag & { fresh?: boolean };
  drag = null;
  if (d.moved) {
    const c = boardCellAt(e.clientX, e.clientY - (d.touch ? 60 : 0));
    hover = e.pointerType === 'mouse' ? c : null;
    if (c) void tryPlace(c.x, c.y); else updateGhost();
  } else if (!d.fresh) {
    rotateSel(1); // tapping the already-selected cat rotates it
  }
});
stage.canvas.addEventListener('wheel', (e) => { if (!shell.modalOpen) rotateSel(e.deltaY > 0 ? 1 : -1); }, { passive: true });
rotateBtn.onclick = () => { audio.unlock(); rotateSel(1); };
poseBtn.onclick = () => { audio.unlock(); poseSel(); };
let kbCursor = { x: 1, y: 1 };
window.addEventListener('keydown', (e) => {
  if (shell.modalOpen) return;
  const k = e.key.toLowerCase();
  if (k === 'r') { newGame(randomSeed()); return; }
  if (busy || game.over) return;
  if (k === '1' || k === '2' || k === '3') select(Number(k) - 1);
  else if (k === 'e') rotateSel(1);
  else if (k === 'q') rotateSel(-1);
  else if (k === ' ' || k === 'f') { e.preventDefault(); poseSel(); }
  else if (k.startsWith('arrow')) {
    e.preventDefault();
    if (!hover) hover = { ...kbCursor };
    if (k === 'arrowleft') hover.x--; if (k === 'arrowright') hover.x++; if (k === 'arrowup') hover.y--; if (k === 'arrowdown') hover.y++;
    hover.x = Math.max(0, Math.min(game.box.w - 1, hover.x)); hover.y = Math.max(0, Math.min(game.box.h - 1, hover.y));
    kbCursor = { ...hover };
    updateGhost();
  } else if (k === 'enter' && hover) void tryPlace(hover.x, hover.y);
});

// ------------------------------------------------------------------ test hook (only with ?test)
exposeTestHook({
  state: () => ({
    score: game.score, box: game.boxIndex + 1, boxW: game.box.w, boxH: game.box.h, empty: game.box.emptyCount,
    boxesDone: game.boxesDone, cats: game.catsPacked, over: game.over, busy, selected, seed: game.seed,
    queue: game.queue.map((q) => q && { type: q.type, pose: q.pose, rot: q.rot }), modal: shell.modalOpen,
  }),
  cellToScreen: (x: number, y: number) => { const b = boxView!; return stage.toScreen(cellWorld(x, y, b.w, b.h).setY(0.3)); },
  slotToScreen: (i: number) => stage.toScreen(layout.tray[i].clone().setY(0.3)),
  legalMoves: () => game.legalMoves().map(({ slot, pose, rot, ax, ay }) => ({ slot, pose, rot, ax, ay })),
  suggest: () => { const m = heuristicMove(game); return m && { slot: m.slot, pose: m.pose, rot: m.rot, ax: m.ax, ay: m.ay }; },
});

// ------------------------------------------------------------------ loop
computeLayout();
stage.resize(); // re-fit the camera now that the layout's focus box is known
newGame();
rebuildGhost();
showRules(true);
let zTimer = 0;
runLoop((dt, time) => {
  tweens.update(dt);
  fx.update(dt);
  // breathing sleepers + occasional z
  for (const s of sleepers) {
    const b = 1 + Math.sin(time * 1.6 + s.phase) * (tweens.reduced ? 0 : 0.03);
    s.cat.body.scale.y = b;
    s.cat.head.position.y = (s.cat.head.userData.y0 as number) + (b - 1) * 0.5;
  }
  zTimer -= dt;
  if (zTimer <= 0 && sleepers.length && !tweens.reduced) {
    zTimer = 1.2 + Math.random() * 1.5;
    const s = sleepers[Math.floor(Math.random() * sleepers.length)];
    const z = zSprite();
    const wp = new THREE.Vector3();
    s.cat.head.getWorldPosition(wp);
    z.position.copy(wp).add(new THREE.Vector3(0.2, 0.35, 0));
    stage.scene.add(z);
    floatZ(z);
  }
  // selected tray cat is awake and bobbing
  trayCats.forEach((c, i) => {
    if (!c) return;
    const sel = i === selected && !game.over;
    c.group.position.y = 0.24 + (sel && !tweens.reduced ? 0.12 + Math.sin(time * 3) * 0.05 : 0);
  });
  selRing.visible = selected >= 0 && !!game.queue[selected] && !game.over;
  if (selRing.visible) selRing.position.copy(layout.tray[selected]).setY(0.08);
  selRing.scale.setScalar(1 + Math.sin(time * 3) * 0.02);
  if (ghostCat && ghostGroup.visible && !tweens.reduced) ghostCat.group.position.y = 0.28 + Math.sin(time * 5) * 0.04;
  if (mascot) {
    const m = mascot.children[0];
    m.position.y = mascotState.hop;
    m.rotation.z = mascotState.tilt;
    m.rotation.x = mascotState.sad * 0.35;
    m.scale.y = 1 + (tweens.reduced ? 0 : Math.sin(time * 2.2) * 0.015);
  }
  stage.render();
});
