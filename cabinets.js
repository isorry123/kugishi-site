// The game's own 1970s cabinets (Cabinet_1972 and its dressings, from the Kugishi Blender files) for the
// parlor floor. Exported from the game's FBX files, thinned out for the web and meshopt-compressed: about
// 170 KB for all four models. Every machine on the floor is a GPU instance, so a whole row costs a few draw
// calls. Behind each glass a handful of steel balls rattle down through the nails.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const CABINET_SCALE = 0.64;         // the game's cabinet is 1.2 m wide; the parlor rows are tighter
export const CABINET_DEPTH_FRONT = 0.415;  // the glass side of the cabinet, in model units (+Z is the front)
const BOARD = { x0: -0.39, x1: 0.39, y0: 1.065, y1: 1.875, z: 0.145 };   // the board plane behind the glass

/**
 * slots: [{ matrix: THREE.Matrix4, dress: 'golden-dragon' | 'neon-tiger' | 'galaxy-ronin' | null,
 *           boardTex: THREE.Texture, special: bool, near: bool }]
 * Resolves with { update(t, dt), boardBox } once the models are on the floor; rejects if they can't load.
 */
export async function placeCabinets(scene, slots, { base = 'models/', envMap = null } = {}) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const load = (f) => loader.loadAsync(base + f);
  const dressIds = [...new Set(slots.map((s) => s.dress).filter(Boolean))];
  const [cab, ...dresses] = await Promise.all([load('cabinet.glb'), ...dressIds.map((d) => load(`dress_${d}.glb`))]);
  const dressById = Object.fromEntries(dressIds.map((d, i) => [d, dresses[i]]));

  const scale = new THREE.Matrix4().makeScale(CABINET_SCALE, CABINET_SCALE, CABINET_SCALE);
  const world = slots.map((s) => s.matrix.clone().multiply(scale));
  const parts = [];

  // One InstancedMesh per part, for the slots that have it.
  function instance(mesh, which) {
    if (!which.length) return null;
    mesh.updateWorldMatrix(true, false);
    // The files store positions as packed integers; unpack them to floats before moving the part into place,
    // or the move is clipped to the integer range.
    const geo = mesh.geometry.clone();
    for (const key of ['position', 'normal']) {
      const src = geo.getAttribute(key); if (!src) continue;
      const arr = new Float32Array(src.count * 3);
      for (let v = 0; v < src.count; v++) { arr[v * 3] = src.getX(v); arr[v * 3 + 1] = src.getY(v); arr[v * 3 + 2] = src.getZ(v); }
      geo.setAttribute(key, new THREE.BufferAttribute(arr, 3));
    }
    geo.applyMatrix4(mesh.matrixWorld);
    const mat = mesh.material;
    // The game's bulbs are tuned for its own camera; under this page's bloom they would wash the aisle out.
    if (mat.emissiveIntensity > 1.6) mat.emissiveIntensity = 1.6;
    // Brass, chrome and lacquer need something to reflect, or they render black.
    if (envMap && !mat.envMap) { mat.envMap = envMap; mat.envMapIntensity = 0.55; }
    const im = new THREE.InstancedMesh(geo, mat, which.length);
    which.forEach((i, k) => im.setMatrixAt(k, world[i]));
    im.frustumCulled = false;   // spread down the whole aisle
    scene.add(im); parts.push(im);
    return im;
  }
  const all = slots.map((_, i) => i);
  const plain = all.filter((i) => !slots[i].dress);
  cab.scene.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.name.replace(/[._]\d+$/, '');
    if (name === 'Board') return;   // each machine gets its own board art, below
    if (name === 'Glass') {
      o.material = new THREE.MeshStandardMaterial({ color: 0xdfeaff, transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0.1, depthWrite: false });
      instance(o, all); return;
    }
    if (name === 'FeverLamp') { instance(o, plain); return; }   // the dressings take the fever lamp's place
    instance(o, all);
  });
  for (const id of dressIds) {
    const which = all.filter((i) => slots[i].dress === id);
    dressById[id].scene.traverse((o) => { if (o.isMesh) instance(o, which); });
  }

  // Board art: one instanced plane per texture.
  const boardGeo = new THREE.PlaneGeometry(BOARD.x1 - BOARD.x0, BOARD.y1 - BOARD.y0);
  boardGeo.translate((BOARD.x0 + BOARD.x1) / 2, (BOARD.y0 + BOARD.y1) / 2, BOARD.z + 0.002);
  const byTex = new Map();
  all.forEach((i) => { const t = slots[i].boardTex; if (!byTex.has(t)) byTex.set(t, []); byTex.get(t).push(i); });
  for (const [tex, which] of byTex) {
    const special = slots[which[0]].special;
    const m = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: special ? 0.85 : 0.35, roughness: 0.35 });
    const im = new THREE.InstancedMesh(boardGeo, m, which.length);
    which.forEach((i, k) => im.setMatrixAt(k, world[i]));
    im.frustumCulled = false;
    scene.add(im); parts.push(im);
  }

  // Steel balls rattling down behind each glass: a zigzag through the nails, a little bounce, then out.
  const PER = 5;
  const ballGeo = new THREE.SphereGeometry(0.012 / CABINET_SCALE, 8, 6);
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xe8ecf2, metalness: 0.9, roughness: 0.18, emissive: 0x30343c, envMap, envMapIntensity: 1.2 });
  const balls = new THREE.InstancedMesh(ballGeo, ballMat, slots.length * PER);
  balls.frustumCulled = false;
  scene.add(balls);
  const state = [];
  const rnd = (a, b) => a + Math.random() * (b - a);
  const spawn = (b, first) => {
    b.x = rnd(BOARD.x0 + 0.08, BOARD.x1 - 0.08); b.y = BOARD.y1 - 0.04 - (first ? rnd(0, 0.7) : 0);
    b.vx = rnd(-0.08, 0.08); b.vy = 0; b.wait = first ? 0 : rnd(0, 1.2);
  };
  for (let i = 0; i < slots.length * PER; i++) { const b = { slot: Math.floor(i / PER) }; spawn(b, true); state.push(b); }
  const local = new THREE.Matrix4(), out = new THREE.Matrix4();
  const NAIL = 0.045;   // nail pitch on the board, in model units
  const onNail = []; // callbacks for the tinkle
  function update(dt) {
    dt = Math.min(dt, 0.05);
    let hits = 0;   // nails struck this frame on the machines by the door, for the tinkle
    state.forEach((b, i) => {
      if (b.wait > 0) { b.wait -= dt; local.makeTranslation(0, -10, 0); }
      else {
        const prevRow = Math.floor(b.y / NAIL);
        b.vy -= 2.2 * dt; b.vy = Math.max(b.vy, -0.55);
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (Math.floor(b.y / NAIL) !== prevRow) {   // passed a row of nails: a knock left or right, and a tick
          b.vx = (Math.random() < 0.5 ? -1 : 1) * rnd(0.05, 0.16); b.vy *= 0.45; if (slots[b.slot].near) hits++;
        }
        if (b.x < BOARD.x0 + 0.03 || b.x > BOARD.x1 - 0.03) b.vx = -b.vx;
        if (b.y < BOARD.y0 + 0.04) spawn(b, false);
        local.makeTranslation(b.x, b.y, BOARD.z + 0.03);
      }
      out.multiplyMatrices(world[b.slot], local);
      balls.setMatrixAt(i, out);
    });
    balls.instanceMatrix.needsUpdate = true;
    if (hits) for (const f of onNail) f(hits);
  }

  // Where the board sits on a machine, in the slot's own (unscaled) space: for glow frames and labels.
  const boardBox = {
    x0: BOARD.x0 * CABINET_SCALE, x1: BOARD.x1 * CABINET_SCALE, y0: BOARD.y0 * CABINET_SCALE, y1: BOARD.y1 * CABINET_SCALE,
    z: 0.24 * CABINET_SCALE, top: 2.35 * CABINET_SCALE, width: 1.22 * CABINET_SCALE, front: CABINET_DEPTH_FRONT * CABINET_SCALE,
  };
  return { update, boardBox, onNail, parts };
}
