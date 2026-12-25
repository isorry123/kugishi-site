// The 3D parlor floor (three.js). The room is procedural; the machines are the game's own cabinet models
// (cabinets.js), with the old box machines as the fallback if the models can't load.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { placeCabinets } from './cabinets.js';

const JP = '"Dela Gothic One", "Hiragino Sans", "Yu Gothic", sans-serif';

export function createParlor(container, hooks = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0810);
  scene.fog = new THREE.Fog(0x241a22, 6, 19);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 60);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.45, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0, ...o });
  const glow = (color, intensity = 2.5) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity });
  const chrome = mat(0xc8ccd4, { metalness: 0.85, roughness: 0.28 });
  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const pickables = [];
  const animated = [];

  // ---------- lights ----------
  scene.add(new THREE.HemisphereLight(0xfff1dc, 0x3a2430, 0.5));
  for (const z of [3.2, -0.8, -4.8, -8.8]) {
    const l = new THREE.PointLight(0xfff0d0, 5, 8, 1.5);
    l.position.set(0, 2.75, z); scene.add(l);
  }

  // ---------- room ----------
  const floorTex = canvasTex(256, 256, (c) => {
    const s = 32;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      c.fillStyle = (x + y) % 2 ? '#e9dcc0' : '#9b2f2a';
      c.fillRect(x * s, y * s, s, s);
    }
    c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = 1;
    for (let i = 0; i <= 8; i++) { c.beginPath(); c.moveTo(i * s, 0); c.lineTo(i * s, 256); c.moveTo(0, i * s); c.lineTo(256, i * s); c.stroke(); }
  });
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(4, 12);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 24), mat(0xffffff, { map: floorTex, roughness: 0.35 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -6); scene.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 24), mat(0x8f887a, { roughness: 0.95 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 3.05, -6); scene.add(ceil);
  const tubeMat = glow(0xfff7e8, 1.3);
  for (let z = 4; z > -15; z -= 1.6) {
    const t = box(1.7, 0.05, 0.09, tubeMat); t.position.set(0, 3.0, z); scene.add(t);
    for (const sx of [-1, 1]) { const t2 = box(0.09, 0.05, 1.1, tubeMat); t2.position.set(sx * 1.85, 3.0, z); scene.add(t2); }
  }
  for (const sx of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(24, 3.1), mat(0x9fbfa8));
    wall.rotation.y = -sx * Math.PI / 2; wall.position.set(sx * 4.3, 1.55, -6); scene.add(wall);
  }
  const back = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 3.1), mat(0x9fbfa8)); back.position.set(0, 1.55, -14); scene.add(back);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 3.1), mat(0x3a2a2e)); front.rotation.y = Math.PI; front.position.set(0, 1.55, 6); scene.add(front);

  // back-wall neon sign
  const neonTex = canvasTex(1024, 256, (c) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, 1024, 256);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `150px ${JP}`; c.lineWidth = 6;
    c.shadowColor = '#ff4fa3'; c.shadowBlur = 24; c.fillStyle = '#ffd1ea'; c.fillText('釘師', 300, 130);
    c.font = `92px ${JP}`; c.shadowColor = '#59f0ff'; c.fillStyle = '#d8fcff'; c.fillText('KUGISHI', 720, 136);
  });
  const neonMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: neonTex, emissiveIntensity: 2.6, transparent: true, alphaMap: neonTex });
  const neon = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), neonMat); neon.position.set(0, 2.35, -13.95); scene.add(neon);
  animated.push((t) => { neonMat.emissiveIntensity = (Math.sin(t * 37) > 0.97 ? 0.6 : 2.6); });

  // prize counter at the far end (snacks, toys, household goods)
  const counter = box(4, 0.95, 0.7, mat(0x6b3b22)); counter.position.set(0, 0.475, -12.8); scene.add(counter);
  const counterTop = box(4.1, 0.05, 0.8, mat(0xe9dcc0)); counterTop.position.set(0, 0.97, -12.8); scene.add(counterTop);
  const shelfColors = [0xe0453a, 0xf2c14e, 0x3fa7d6, 0x59c27a, 0xffffff, 0xff7bbd];
  for (let row = 0; row < 3; row++) {
    const shelf = box(4, 0.04, 0.35, mat(0xe9dcc0)); shelf.position.set(0, 1.1 + row * 0.42, -13.7); scene.add(shelf);
    for (let i = 0; i < 16; i++) {
      const h = 0.14 + ((i * 7 + row * 3) % 5) * 0.04;
      const g = box(0.18, h, 0.18, mat(shelfColors[(i + row) % shelfColors.length]));
      g.position.set(-1.85 + i * 0.245, 1.12 + row * 0.42 + h / 2, -13.7); scene.add(g);
    }
  }
  const prizeTex = labelTex('景品  PRIZES', '#fff3d0', '#b3121c', 512, 96, 54);
  const prize = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.34), new THREE.MeshStandardMaterial({ map: prizeTex, emissive: 0xffffff, emissiveMap: prizeTex, emissiveIntensity: 0.6 }));
  prize.position.set(0, 1.0 + 0.37, -12.44); scene.add(prize);

  // ---------- machine islands ----------
  const BOARDS = [
    { name: '日の出', bg: ['#ffcf5a', '#e2501f'], motif: 'sun' },
    { name: '桜', bg: ['#ffd6e6', '#c2457a'], motif: 'flower' },
    { name: '金魚', bg: ['#6fd0ff', '#1d4f9c'], motif: 'fish' },
    { name: '銀河', bg: ['#7b5cff', '#1b1145'], motif: 'star' },
    { name: '富士', bg: ['#bfe4ff', '#2f6aa8'], motif: 'fuji' },
  ];
  const boardTexCache = {};
  const tuningTex = labelTex('調整中', '#c2121c', '#fbf6ea', 256, 128, 64, 'nails being tuned');
  const machinePositions = [];

  function buildIsland(sx) {
    const faceX = 1.25 * sx, cx = faceX + 0.6 * sx, len = 16, cz = -5;   // runs to z 3.0: the end panels face the entrance
    const base = box(1.2, 0.82, len, mat(0x5a3420)); base.position.set(cx, 0.41, cz); scene.add(base);
    const lip = box(1.26, 0.04, len, mat(0xe9dcc0)); lip.position.set(cx, 0.84, cz); scene.add(lip);
    const back = box(1.2, 1.0, len, mat(0x24161f)); back.position.set(cx, 1.34, cz); scene.add(back);
    const header = box(1.26, 0.36, len, mat(0x8e0f16)); header.position.set(cx, 2.02, cz); scene.add(header);
    // chasing bulb strip on the header
    const stripTex = canvasTex(512, 64, (c) => {
      c.fillStyle = '#000'; c.fillRect(0, 0, 512, 64);
      for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#ffd36b' : '#ff6a3d'; c.beginPath(); c.arc(16 + i * 32, 32, 9, 0, 7); c.fill(); }
    });
    stripTex.wrapS = THREE.RepeatWrapping; stripTex.repeat.set(len * 2, 1);
    const stripMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: stripTex, emissiveIntensity: 2.2 });
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.09), stripMat);
    strip.position.set(faceX - 0.012 * sx, 2.16, cz); strip.rotation.y = -sx * Math.PI / 2; scene.add(strip);
    animated.push((t) => { stripTex.offset.x = Math.floor(t * 6) * (1 / 16) * sx; });
    const signTex = labelTex('パチンコ  釘師  ·  大放出  ·  新台入替', '#fff3d0', '#8e0f16', 1024, 64, 40);
    signTex.wrapS = THREE.RepeatWrapping; signTex.repeat.set(4, 1);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.2), new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.55 }));
    sign.position.set(faceX - 0.012 * sx, 1.98, cz); sign.rotation.y = -sx * Math.PI / 2; scene.add(sign);

    let i = 0;
    for (let z = 2.4; z > -12.6; z -= 0.8, i++) {
      const special = sx === 1 && i === 1;
      const m = buildMachine(special ? null : BOARDS[(i * 2 + (sx > 0 ? 0 : 3)) % BOARDS.length], special, (i + (sx > 0 ? 0 : 1)) % 3 === 0);
      m.position.set(faceX, 0, z); m.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
      scene.add(m);
      m.userData.dress = special ? 'golden-dragon' : (sx < 0 && i === 2) ? 'neon-tiger' : (sx > 0 && i === 5) ? 'galaxy-ronin' : null;
      m.userData.special = special; m.userData.tex = special ? dragonTex : boardTexture(BOARDS[(i * 2 + (sx > 0 ? 0 : 3)) % BOARDS.length]);
      machinePositions.push(m);
      // stool
      const stool = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.58, 8), chrome); pole.position.y = 0.29;
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.08, 20), mat(0xb3121c, { roughness: 0.45 })); seat.position.y = 0.62;
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.03, 20), chrome); foot.position.y = 0.015;
      stool.add(pole, seat, foot); stool.position.set(faceX - 0.55 * sx, 0, z); scene.add(stool);
    }
  }

  function boardTexture(b) {
    if (boardTexCache[b.name]) return boardTexCache[b.name];
    return (boardTexCache[b.name] = canvasTex(256, 300, (c) => {
      const g = c.createRadialGradient(128, 120, 10, 128, 150, 170);
      g.addColorStop(0, b.bg[0]); g.addColorStop(1, b.bg[1]);
      c.fillStyle = '#1a1014'; c.fillRect(0, 0, 256, 300);
      c.save(); c.beginPath(); c.arc(128, 150, 124, 0, 7); c.clip(); c.fillStyle = g; c.fillRect(0, 0, 256, 300);
      c.fillStyle = 'rgba(255,255,255,.9)';
      drawMotif(c, b.motif);
      c.fillStyle = '#e8c45a';
      for (let y = 40; y < 280; y += 14) for (let x = 20 + ((y / 14) % 2) * 7; x < 240; x += 15) {
        if (Math.hypot(x - 128, y - 150) > 116 || Math.hypot(x - 128, y - 115) < 44) continue;
        c.beginPath(); c.arc(x, y, 1.8, 0, 7); c.fill();
      }
      c.restore();
      c.strokeStyle = '#d6d8de'; c.lineWidth = 5; c.beginPath(); c.arc(128, 150, 124, 0, 7); c.stroke();
      c.fillStyle = '#fff3d0'; c.font = `22px ${JP}`; c.textAlign = 'center'; c.fillText(b.name, 128, 26);
    }));
  }
  function drawMotif(c, motif) {
    c.save(); c.translate(128, 115);
    if (motif === 'sun') { c.fillStyle = '#fff4c0'; c.beginPath(); c.arc(0, 0, 36, 0, 7); c.fill(); for (let i = 0; i < 12; i++) { c.rotate(Math.PI / 6); c.fillRect(42, -3, 14, 6); } }
    if (motif === 'flower') { c.fillStyle = '#fff'; for (let i = 0; i < 5; i++) { c.rotate(Math.PI * 2 / 5); c.beginPath(); c.ellipse(0, -22, 14, 22, 0, 0, 7); c.fill(); } c.fillStyle = '#f2c14e'; c.beginPath(); c.arc(0, 0, 10, 0, 7); c.fill(); }
    if (motif === 'fish') { c.fillStyle = '#ff6a3d'; c.beginPath(); c.ellipse(0, 0, 34, 20, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(28, 0); c.lineTo(54, -18); c.lineTo(54, 18); c.fill(); c.fillStyle = '#000'; c.beginPath(); c.arc(-18, -5, 4, 0, 7); c.fill(); }
    if (motif === 'star') { c.fillStyle = '#fff36b'; c.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 16 : 40, a = i * Math.PI / 5 - Math.PI / 2; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.fill(); }
    if (motif === 'fuji') { c.fillStyle = '#3d5f8f'; c.beginPath(); c.moveTo(-60, 36); c.lineTo(-12, -30); c.lineTo(12, -30); c.lineTo(60, 36); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-26, -10); c.lineTo(-12, -30); c.lineTo(12, -30); c.lineTo(26, -10); c.fill(); }
    c.restore();
  }
  // The Golden Dragon's face: the Rising Dragon glass (arched, red lacquer, a gold dragon, the drum up top).
  const dragonTex = canvasTex(256, 300, (c) => {
    c.fillStyle = '#140806'; c.fillRect(0, 0, 256, 300);
    const arch = () => { c.beginPath(); c.moveTo(12, 292); c.lineTo(12, 132); c.arc(128, 132, 116, Math.PI, Math.PI * 2); c.lineTo(244, 292); c.closePath(); };
    c.save(); arch(); c.clip();
        c.fillStyle = '#a01a12'; c.fillRect(0, 0, 256, 300);
    // the board's own art: a gold sunburst on red lacquer
    c.fillStyle = 'rgba(255,209,77,.2)';
    for (let k = 0; k < 16; k++) { const a0 = k * Math.PI / 8; c.beginPath(); c.moveTo(128, 110); c.arc(128, 110, 300, a0, a0 + Math.PI / 16); c.closePath(); c.fill(); }
    // the dragon's coil up the left side
    for (let i = 0; i <= 80; i++) {
      const t = i / 80, x = 40 + 30 * Math.sin(t * 7) * (1 - t * 0.4) + t * 50, y = 280 - t * 200, r = 4 + 6 * Math.sin(Math.PI * t);
      c.fillStyle = 'rgba(255,214,120,.38)'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    }
    c.shadowColor = '#ffd94d'; c.shadowBlur = 16; c.fillStyle = '#e8b84a'; c.fillRect(90, 52, 76, 32); c.shadowBlur = 0;
    c.fillStyle = '#fffaf0'; c.fillRect(94, 56, 68, 24); c.fillStyle = '#e8303a'; c.font = `bold 20px ${JP}`; c.textAlign = 'center'; c.fillText('3 8 5', 128, 75);
    c.fillStyle = '#e8c45a';
    for (let y = 100; y < 250; y += 18) for (let x = 24 + ((y / 18) % 2) * 10; x < 222; x += 20) {
      if (Math.abs(x - 64) < 14 && Math.abs(y - 140) < 16 || Math.abs(x - 192) < 14 && Math.abs(y - 140) < 16) continue;
      c.beginPath(); c.arc(x, y, 1.6, 0, 7); c.fill();
    }
    // three tulips and the jaws
    for (const [x, y] of [[64, 140], [192, 140], [128, 210]]) { c.fillStyle = '#ff5c80'; c.beginPath(); c.moveTo(x - 9, y - 8); c.lineTo(x - 4, y + 4); c.lineTo(x + 4, y + 4); c.lineTo(x + 9, y - 8); c.fill(); }
    c.strokeStyle = '#ffd94d'; c.lineWidth = 3; c.beginPath(); c.moveTo(118, 168); c.lineTo(110, 152); c.moveTo(138, 168); c.lineTo(146, 152); c.stroke();
    c.fillStyle = '#0a0303'; c.fillRect(0, 252, 256, 48);
    for (const [x, col] of [[60, '#3fae6a'], [128, '#d22e26'], [196, '#3fae6a']]) { c.fillStyle = col; c.fillRect(x - 12, 256, 24, 30); }
    c.restore();
    c.strokeStyle = '#d6d8de'; c.lineWidth = 5; arch(); c.stroke();
    c.fillStyle = '#ffe6b0'; c.font = `22px ${JP}`; c.textAlign = 'center'; c.fillText('金龍', 128, 26);
  });

  let dragon = null, dragonFrameMat = null, labelAt = new THREE.Vector3(0, 1.95, 0.1);
  function glowFrame(g, fw, fh, cy, z) {
    const th = 0.025, parts = [];
    for (const [w, h, x, y] of [[fw, th, 0, fh / 2], [fw, th, 0, -fh / 2], [th, fh, fw / 2, 0], [th, fh, -fw / 2, 0]]) {
      const f = box(w, h, 0.02, dragonFrameMat); f.position.set(x, cy + y, z); f.userData.kind = 'dragon'; g.add(f); parts.push(f);
    }
    return parts;
  }
  function buildMachine(board, special, tuning) {
    const g = new THREE.Group();
    const cab = box(0.66, 0.98, 0.1, mat(special ? 0x2a0e0a : 0x5b3a26, { roughness: 0.5 })); cab.position.set(0, 1.32, 0.05);
    const bezel = box(0.56, 0.62, 0.02, chrome); bezel.position.set(0, 1.42, 0.105);
    const tex = special ? dragonTex : boardTexture(board);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.58), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: special ? 0.9 : 0.3, roughness: 0.3 }));
    face.position.set(0, 1.42, 0.118);
    const lampMat = glow(special ? 0xffc23a : [0xffb347, 0x59f0ff, 0xff6a3d, 0x9dff6a][Math.floor(Math.random() * 4)], special ? 3 : 1.6);
    const lamp = box(0.5, 0.07, 0.05, lampMat); lamp.position.set(0, 1.76, 0.12);
    const tray = box(0.52, 0.09, 0.14, chrome); tray.position.set(0, 0.98, 0.14);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 16), chrome); handle.rotation.x = Math.PI / 2; handle.position.set(0.21, 0.89, 0.12);
    g.add(cab, bezel, face, lamp, tray, handle);
    g.userData.old = [bezel, face, lamp, tray, handle]; g.userData.proxy = cab;
    if (!special) {
      const ph = Math.random() * 6;
      animated.push((t) => { lampMat.emissiveIntensity = 1.2 + 0.8 * Math.max(0, Math.sin(t * 2 + ph)); });
      if (tuning) {
        const card = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.11), new THREE.MeshStandardMaterial({ map: tuningTex, roughness: 0.9 }));
        card.position.set(0, 1.25, 0.125); card.rotation.z = 0.08; g.add(card); g.userData.card = card;
      }
      g.traverse(o => { if (o.isMesh) o.userData.kind = 'other'; });
      pickables.push(g);
    } else {
      dragonFrameMat = glow(0xffb02e, 2.5);
      g.userData.frame = glowFrame(g, 0.72, 1.04, 1.32, 0.11);
      const pl = new THREE.PointLight(0xffb02e, 0.5, 1.6, 2); pl.position.set(0, 1.4, 0.5); g.add(pl);
      animated.push((t) => { dragonFrameMat.emissiveIntensity = (hover === 'dragon' ? 3.5 : 1.6) + Math.sin(t * 3) * 0.6; lampMat.emissiveIntensity = 2.5 + Math.sin(t * 6) * 1.2; });
      g.traverse(o => { if (o.isMesh) o.userData.kind = 'dragon'; });
      pickables.push(g);
      dragon = g;
    }
    return g;
  }

  for (const side of [1, -1]) buildIsland(side);

  // The game's cabinets take the boxes' places once they've loaded. They stand on a low plinth so the glass
  // sits at a seated player's eye level, the way a real row does.
  const LIFT = 0.25;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const cabinetEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;   // reflections for the cabinets only
  pmrem.dispose();
  const lift = new THREE.Matrix4().makeTranslation(0, LIFT, 0);
  for (const m of machinePositions) m.updateMatrix();
  placeCabinets(scene, machinePositions.map((m) => ({
    matrix: m.matrix.clone().multiply(lift), dress: m.userData.dress, boardTex: m.userData.tex, special: m.userData.special, near: m.position.z > -1,
  })), { envMap: cabinetEnv }).then((cabs) => {
    const bb = cabs.boardBox, h = bb.top + LIFT;
    for (const m of machinePositions) {
      for (const o of m.userData.old) o.visible = false;
      // The old cabinet box stays on as an unseen click target the size of the new one.
      const p = m.userData.proxy; p.geometry.dispose(); p.geometry = new THREE.BoxGeometry(bb.width, h, bb.front); p.position.set(0, h / 2, bb.front / 2); p.visible = false;
      if (m.userData.card) m.userData.card.position.set(0.02, LIFT + bb.y0 + 0.17, bb.z + 0.012);
    }
    for (const f of dragon.userData.frame) dragon.remove(f);
    glowFrame(dragon, bb.width + 0.04, h + 0.04, h / 2, 0.012);
    labelAt.set(0, h + 0.36, 0.15);
    SEAT.pos.set(0.3, LIFT + (bb.y0 + bb.y1) / 2 + 0.05, 1.6); SEAT.look.set(1.25, LIFT + (bb.y0 + bb.y1) / 2, 1.6);
    for (const sx of [1, -1]) { const pl = box(0.3, LIFT, 16, mat(0x1c1210, { roughness: 0.6 })); pl.position.set(1.25 * sx - 0.14 * sx, LIFT / 2, -5); scene.add(pl); }
    let last = 0;
    animated.push((t) => { cabs.update(t - last); last = t; });
    if (hooks.onTinkle) cabs.onNail.push(hooks.onTinkle);
  }).catch((err) => console.warn('Cabinet models unavailable, keeping the simple machines:', err));

  // ---------- the old CRT TV (trailer or dev vlog) ----------
  const tvCanvas = document.createElement('canvas'); tvCanvas.width = 256; tvCanvas.height = 192;
  const tvTex = new THREE.CanvasTexture(tvCanvas); tvTex.colorSpace = THREE.SRGBColorSpace;
  const tv = new THREE.Group();
  const wood = mat(0x6b4423, { roughness: 0.45 });
  const tvBody = box(0.62, 0.48, 0.46, wood);
  const bezel = box(0.6, 0.46, 0.02, mat(0x1d1a17)); bezel.position.z = 0.23;
  const screenMat = new THREE.MeshStandardMaterial({ map: tvTex, emissive: 0xffffff, emissiveMap: tvTex, emissiveIntensity: 1.1, roughness: 0.2 });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.33), screenMat); screen.position.set(-0.06, 0.01, 0.242);
  tv.add(tvBody, bezel, screen);
  for (const y of [0.1, -0.04]) { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 16), chrome); k.rotation.x = Math.PI / 2; k.position.set(0.22, y, 0.25); tv.add(k); }
  const grille = box(0.08, 0.1, 0.005, mat(0x3a2f26)); grille.position.set(0.22, -0.16, 0.242); tv.add(grille);
  for (const s of [-1, 1]) {
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.5, 6), chrome);
    ant.position.set(s * 0.1, 0.45, -0.05); ant.rotation.z = -s * 0.45; tv.add(ant);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), chrome); tip.position.set(s * 0.21, 0.67, -0.05); tv.add(tip);
  }
  const antBase = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x1d1a17)); antBase.position.set(0, 0.24, -0.05); tv.add(antBase);
  for (const s of [-1, 1]) { const ft = box(0.06, 0.03, 0.06, mat(0x1d1a17)); ft.position.set(s * 0.24, -0.255, 0.15); tv.add(ft); }
  tv.position.set(-1.45, 2.54, 0.9); tv.scale.setScalar(1.25);
  tv.traverse(o => { if (o.isMesh) o.userData.kind = 'tv'; });
  pickables.push(tv);
  scene.add(tv);
  const tvLight = new THREE.PointLight(0x9fd8ff, 0.8, 2.5, 2); tvLight.position.set(-1.2, 2.4, 1.4); scene.add(tvLight);

  let tvMode = 'bars', tvT = 0;
  function drawTV(t) {
    const c = tvCanvas.getContext('2d');
    const phase = t % 7;
    tvMode = phase < 0.35 || (phase > 3.4 && phase < 3.6) ? 'static' : 'bars';
    if (tvMode === 'static') {
      const img = c.createImageData(256, 192);
      for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
      c.putImageData(img, 0, 0);
    } else {
      const bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
      bars.forEach((col, i) => { c.fillStyle = col; c.fillRect(i * 256 / 7, 0, 256 / 7 + 1, 128); });
      c.fillStyle = '#111'; c.fillRect(0, 128, 256, 64);
      ['#0000c0', '#111', '#c000c0', '#111', '#00c0c0', '#111', '#c0c0c0'].forEach((col, i) => { c.fillStyle = col; c.fillRect(i * 256 / 7, 128, 256 / 7 + 1, 14); });
      c.fillStyle = 'rgba(10,8,14,.88)'; c.fillRect(38, 38, 180, 98);
      c.strokeStyle = '#f2c14e'; c.lineWidth = 2; c.strokeRect(38, 38, 180, 98);
      c.textAlign = 'center'; c.fillStyle = '#fff3d0';
      c.font = `24px ${JP}`; c.fillText(hooks.tvTitle[0], 128, 70);
      c.font = `16px ${JP}`; c.fillText(hooks.tvTitle[1], 128, 94);
      c.fillStyle = Math.floor(t * 2) % 2 ? '#ff4fa3' : '#f2c14e';
      c.font = `13px ${JP}`; c.fillText(hooks.vlogReady ? '▶ CLICK TO WATCH' : 'COMING SOON', 128, 122);
      c.fillStyle = '#fff3d0'; c.font = `12px ${JP}`; c.fillText('CH 4  ·  KUGISHI TV', 128, 170);
    }
    // scanlines and a slow rolling bar
    c.fillStyle = 'rgba(0,0,0,.18)';
    for (let y = 0; y < 192; y += 3) c.fillRect(0, y, 256, 1);
    const ry = ((t * 40) % 260) - 40; c.fillStyle = 'rgba(255,255,255,.06)'; c.fillRect(0, ry, 256, 30);
    tvTex.needsUpdate = true;
  }

  // ---------- dengonban: the station-style chalkboard guestbook in the aisle ----------
  const chalkTex = canvasTex(256, 320, (c) => {
    c.fillStyle = '#1f3a2c'; c.fillRect(0, 0, 256, 320);
    for (let i = 0; i < 400; i++) { c.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; c.fillRect(Math.random() * 256, Math.random() * 320, 6, 2); }
    c.fillStyle = '#f4f1e6'; c.textAlign = 'center';
    c.font = `46px ${JP}`; c.fillText('伝言板', 128, 64);
    c.font = '22px "Zen Kaku Gothic New", sans-serif'; c.fillText('GUESTBOOK', 128, 98);
    c.strokeStyle = 'rgba(244,241,230,.6)'; c.lineWidth = 2; c.beginPath(); c.moveTo(40, 114); c.lineTo(216, 114); c.stroke();
    c.font = 'italic 19px "Zen Kaku Gothic New", sans-serif'; c.textAlign = 'left';
    ['Say hello,', 'share an idea,', 'report a bug.', 'Leave a message →'].forEach((l, i) => { c.fillStyle = i === 3 ? '#ffd36b' : 'rgba(244,241,230,.85)'; c.fillText(l, 30, 156 + i * 38); });
  });
  const board = new THREE.Group();
  const frameM = mat(0x8a5a32, { roughness: 0.6 });
  const slate = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.7, 0.025), new THREE.MeshStandardMaterial({ map: chalkTex, roughness: 0.95, emissive: 0xffffff, emissiveMap: chalkTex, emissiveIntensity: 0.12 }));
  slate.position.y = 1.0; board.add(slate);
  for (const [w, h, x, y] of [[0.62, 0.04, 0, 1.36], [0.62, 0.04, 0, 0.64], [0.04, 0.76, 0.3, 1.0], [0.04, 0.76, -0.3, 1.0]]) { const f = box(w, h, 0.04, frameM); f.position.set(x, y, 0); board.add(f); }
  const ledge = box(0.56, 0.02, 0.06, frameM); ledge.position.set(0, 0.63, 0.03); board.add(ledge);
  const chalk = box(0.06, 0.012, 0.012, mat(0xffffff)); chalk.position.set(0.12, 0.645, 0.04); board.add(chalk);
  board.position.set(1.85, 0.42, 3.025); board.scale.setScalar(0.95);   // hung on the end panel of the right-hand row, facing the entrance
  board.traverse(o => { if (o.isMesh) o.userData.kind = 'board'; });
  pickables.push(board); scene.add(board);

  // ---------- haze: slow drifting smoke under the lights ----------
  const smokeTex = canvasTex(128, 128, (c) => {
    for (let i = 0; i < 14; i++) {
      const x = 34 + Math.random() * 60, y = 34 + Math.random() * 60, r = 18 + Math.random() * 30;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    }
  });
  const puffs = [];
  for (let i = 0; i < 46; i++) {
    const m = new THREE.SpriteMaterial({ map: smokeTex, color: i % 3 ? 0xd9cfe0 : 0xffd9b8, transparent: true, opacity: 0.1 + Math.random() * 0.12, depthWrite: false, fog: true });
    m.rotation = Math.random() * Math.PI * 2;
    const sp = new THREE.Sprite(m);
    const sc = 1.6 + Math.random() * 2.4; sp.scale.set(sc, sc, 1);
    sp.position.set((Math.random() - 0.5) * 3.2, 1.7 + Math.random() * 1.2, 4 - Math.random() * 17);
    sp.userData = { vx: (Math.random() - 0.5) * 0.05, vz: (Math.random() - 0.5) * 0.04, spin: (Math.random() - 0.5) * 0.05, base: m.opacity, ph: Math.random() * 6 };
    scene.add(sp); puffs.push(sp);
  }
  let lastHaze = 0;
  animated.push((t) => {
    const dt = Math.min(0.1, t - lastHaze); lastHaze = t;
    for (const p of puffs) {
      const u = p.userData;
      p.position.x += u.vx * dt; p.position.z += u.vz * dt; p.position.y += Math.sin(t * 0.2 + u.ph) * 0.002;
      if (p.position.x > 1.7) u.vx = -Math.abs(u.vx); if (p.position.x < -1.7) u.vx = Math.abs(u.vx);
      if (p.position.z > 4.5) u.vz = -Math.abs(u.vz); if (p.position.z < -13) u.vz = Math.abs(u.vz);
      p.material.rotation += u.spin * dt;
      p.material.opacity = u.base * (0.75 + 0.25 * Math.sin(t * 0.3 + u.ph));
    }
  });

  // ---------- camera framing ----------
  const HOME = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const SEAT = { pos: new THREE.Vector3(0.38, 1.42, 1.6), look: new THREE.Vector3(1.25, 1.4, 1.6) };
  function frameHome() {
    const a = camera.aspect;
    if (a >= 1.2) { camera.fov = 55; HOME.pos.set(-0.25, 1.62, 5.6); HOME.look.set(0.45, 1.35, -0.6); }
    else if (a >= 0.8) { camera.fov = 64; HOME.pos.set(-0.35, 1.62, 5.2); HOME.look.set(0.25, 1.55, 0); }
    else { camera.fov = 72; HOME.pos.set(-0.3, 1.55, 4.4); HOME.look.set(1.0, 1.0, 1.4); }
    camera.updateProjectionMatrix();
  }
  const look = new THREE.Vector3();
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  let camMode = 'home', fly = null;
  // looking straight at the CRT, close enough that the screen fills most of the view
  const TVVIEW = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const SCREEN_W = 0.42, SCREEN_H = 0.33;
  function computeTVView() {
    tv.updateWorldMatrix(true, true);
    const c = screen.getWorldPosition(new THREE.Vector3());
    const n = new THREE.Vector3(0, 0, 1).transformDirection(screen.matrixWorld);
    const vh = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const H = SCREEN_H * tv.scale.y, W = SCREEN_W * tv.scale.x;
    const d = Math.max(H / (0.5 * vh), W / (0.86 * vh * camera.aspect));
    TVVIEW.pos.copy(c).addScaledVector(n, d); TVVIEW.look.copy(c);
  }
  function tvScreenRect() {
    const r = renderer.domElement.getBoundingClientRect();
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const v = screen.localToWorld(new THREE.Vector3(x * SCREEN_W / 2, y * SCREEN_H / 2, 0)).project(camera);
      const px = r.left + (v.x + 1) / 2 * r.width, py = r.top + (1 - v.y) / 2 * r.height;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    return { left: x0, top: y0, width: x1 - x0, height: y1 - y0 };
  }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloom.resolution.set(w / 2, h / 2);
    camera.aspect = w / h;
    frameHome();
    tv.lookAt(HOME.pos.x, tv.position.y - 0.25, HOME.pos.z);
    if (camMode === 'home' && !fly) { camera.position.copy(HOME.pos); look.copy(HOME.look); }
    if (camMode === 'tv' && !fly) { computeTVView(); camera.position.copy(TVVIEW.pos); look.copy(TVVIEW.look); }
    hooks.onResize && hooks.onResize();
  }
  window.addEventListener('resize', resize);
  resize();

  function flyTo(target, ms = 900) {
    return new Promise((res) => {
      fly = { from: camera.position.clone(), fromLook: look.clone(), to: target.pos.clone(), toLook: target.look.clone(), t0: performance.now(), ms, res };
    });
  }

  // ---------- picking ----------
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let hover = null, mouse = { x: 0, y: 0 };
  // Drag (or swipe on a phone) to look around from the entrance, so the TV and the guestbook are always in reach.
  const lookOff = { yaw: 0, pitch: 0, tYaw: 0, tPitch: 0 };
  const YAW_MIN = -0.9, YAW_MAX = 0.75, PITCH_MAX = 0.4;
  let drag = null, dragged = false;
  const cvs = renderer.domElement;
  cvs.addEventListener('pointerdown', (ev) => {
    if (!active || fly || camMode !== 'home' || ev.button > 0) return;
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, yaw: lookOff.tYaw, pitch: lookOff.tPitch };
    dragged = false;
  });
  cvs.addEventListener('pointermove', (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (!dragged && Math.hypot(dx, dy) < 8) return;
    if (!dragged) { dragged = true; try { cvs.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ } hooks.onLook && hooks.onLook(); }
    const k = 1.5 / Math.max(320, Math.min(window.innerWidth, 900));
    lookOff.tYaw = THREE.MathUtils.clamp(drag.yaw - dx * k, YAW_MIN, YAW_MAX);   // grab-and-drag, like a photo sphere
    lookOff.tPitch = THREE.MathUtils.clamp(drag.pitch - dy * k, -PITCH_MAX, PITCH_MAX);
  });
  const endDrag = (ev) => { if (drag && ev.pointerId === drag.id) drag = null; };
  cvs.addEventListener('pointerup', endDrag);
  cvs.addEventListener('pointercancel', endDrag);
  function aimAt(p) {   // turn the home view toward a point (used by the on-screen shortcuts)
    const base = HOME.look.clone().sub(HOME.pos), to = p.clone().sub(HOME.pos);
    const yb = Math.atan2(base.x, -base.z), yt = Math.atan2(to.x, -to.z);
    const pb = Math.atan2(base.y, Math.hypot(base.x, base.z)), pt = Math.atan2(to.y, Math.hypot(to.x, to.z));
    lookOff.tYaw = THREE.MathUtils.clamp(yt - yb, YAW_MIN, YAW_MAX);
    lookOff.tPitch = THREE.MathUtils.clamp(-(pt - pb), -PITCH_MAX, PITCH_MAX);
  }
  function homeLook(out) {   // HOME.look turned by the drag offset, around the camera
    const d = HOME.look.clone().sub(HOME.pos);
    const r = d.length(), yaw0 = Math.atan2(d.x, -d.z), pitch0 = Math.atan2(d.y, Math.hypot(d.x, d.z));
    const yaw = yaw0 + lookOff.yaw, pitch = THREE.MathUtils.clamp(pitch0 - lookOff.pitch, -1.2, 1.2);
    return out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(r).add(camera.position);
  }
  function pick(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(pickables, true)[0];
    return hit ? hit.object.userData.kind : null;
  }
  renderer.domElement.addEventListener('pointermove', (ev) => {
    mouse.x = ev.clientX / window.innerWidth - 0.5; mouse.y = ev.clientY / window.innerHeight - 0.5;
    if (ev.pointerType !== 'mouse') return;
    hover = active ? pick(ev) : null;
    renderer.domElement.style.cursor = hover ? 'pointer' : 'default';
  });
  renderer.domElement.addEventListener('click', (ev) => {
    if (!active || fly) return;
    if (dragged) { dragged = false; return; }   // that was a look-around drag, not a tap
    const k = pick(ev);
    if (k === 'dragon') hooks.onMachine && hooks.onMachine();
    else if (k === 'tv') hooks.onTV && hooks.onTV();
    else if (k === 'other') hooks.onOtherMachine && hooks.onOtherMachine();
    else if (k === 'board') hooks.onBoard && hooks.onBoard();
  });

  // ---------- floating labels ----------
  const labels = [
    { el: hooks.labelMachine, anchor: () => dragon.localToWorld(labelAt.clone()) },
    { el: hooks.labelTV, anchor: () => tv.localToWorld(new THREE.Vector3(0, -0.3, 0.2)) },
    { el: hooks.labelBoard, anchor: () => board.localToWorld(new THREE.Vector3(0, 1.42, 0)) },
  ];
  const tmp = new THREE.Vector3();
  function placeLabels() {
    for (const L of labels) {
      if (!L.el) continue;
      tmp.copy(L.anchor()).project(camera);
      const visible = active && !fly && camMode === 'home' && tmp.z < 1 && Math.abs(tmp.x) < 0.95 && Math.abs(tmp.y) < 0.95;
      L.el.style.opacity = visible ? '1' : '0';
      L.el.style.left = ((tmp.x + 1) / 2 * window.innerWidth) + 'px';
      L.el.style.top = ((1 - tmp.y) / 2 * window.innerHeight) + 'px';
    }
  }

  // ---------- loop ----------
  let active = true, raf = 0;
  const clock = new THREE.Clock();
  function loop() {
    raf = requestAnimationFrame(loop);
    if (!active && !fly) return;
    const t = clock.getElapsedTime();
    for (const f of animated) f(t);
    if (t - tvT > 1 / 15) { tvT = t; drawTV(t); }
    screenMat.emissiveIntensity = hover === 'tv' ? 1.8 : 1.1;
    if (fly) {
      const k = Math.min(1, (performance.now() - fly.t0) / fly.ms), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      camera.position.lerpVectors(fly.from, fly.to, e); look.lerpVectors(fly.fromLook, fly.toLook, e);
      if (k >= 1) { const r = fly.res; fly = null; r(); }
    } else if (camMode === 'home') {
      lookOff.yaw += (lookOff.tYaw - lookOff.yaw) * 0.18; lookOff.pitch += (lookOff.tPitch - lookOff.pitch) * 0.18;
      const sway = drag || coarse ? 0 : 1;   // no mouse sway on touch screens or mid-drag
      camera.position.set(HOME.pos.x + mouse.x * 0.18 * sway, HOME.pos.y - mouse.y * 0.08 * sway, HOME.pos.z);
      homeLook(look);
    }
    camera.lookAt(look);
    composer.render();
    placeLabels();
  }
  loop();

  return {
    async sitDown() { camMode = 'seat'; await flyTo(SEAT, 850); },
    async watchTV() { camMode = 'tv'; computeTVView(); await flyTo(TVVIEW, 1000); },
    tvScreenRect,
    async standUp() { camMode = 'home'; await flyTo({ pos: HOME.pos, look: homeLook(new THREE.Vector3()).sub(camera.position).add(HOME.pos) }, 700); },
    lookAtTV() { aimAt(tv.localToWorld(new THREE.Vector3(0, 0, 0.2))); },
    lookAtBoard() { aimAt(board.localToWorld(new THREE.Vector3(0, 1.0, 0))); },
    lookHome() { lookOff.tYaw = 0; lookOff.tPitch = 0; },
    snapHome() { camMode = 'home'; fly = null; camera.position.copy(HOME.pos); look.copy(HOME.look); },
    setActive(v) { active = v; if (!v) { hover = null; placeLabels(); } },
  };
}

// Textures with text get redrawn once late-loading Japanese font files arrive.
const texRegistry = [];
if (document.fonts) document.fonts.addEventListener('loadingdone', () => {
  for (const r of texRegistry) { const g = r.c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, r.c.width, r.c.height); r.draw(g); r.t.needsUpdate = true; }
});
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texRegistry.push({ c, draw, t });
  return t;
}
function labelTex(text, fg, bg, w, h, size, sub) {
  return canvasTex(w, h, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `${size}px ${JP}`; c.fillText(text, w / 2, sub ? h * 0.42 : h / 2);
    if (sub) { c.font = `${Math.round(size * 0.32)}px sans-serif`; c.fillText(sub, w / 2, h * 0.8); }
  });
}
