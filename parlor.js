// The 3D parlor floor (three.js). Everything is procedural: no models or image files to load.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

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
    const faceX = 1.25 * sx, cx = faceX + 0.6 * sx, len = 16, cz = -5;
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
  const moonTex = canvasTex(256, 300, (c) => {
    c.fillStyle = '#1a1014'; c.fillRect(0, 0, 256, 300);
    c.save(); c.beginPath(); c.arc(128, 150, 124, 0, 7); c.clip();
    const g = c.createRadialGradient(128, 110, 10, 128, 150, 170); g.addColorStop(0, '#22336e'); g.addColorStop(1, '#060a1f');
    c.fillStyle = g; c.fillRect(0, 0, 256, 300);
    for (let i = 0; i < 60; i++) { c.fillStyle = 'rgba(255,250,220,.6)'; c.fillRect((i * 97) % 256, (i * 53) % 300, 1.5, 1.5); }
    c.shadowColor = '#ffe9a0'; c.shadowBlur = 24; c.fillStyle = '#f6dd8f'; c.beginPath(); c.arc(128, 112, 36, 0, 7); c.fill(); c.shadowBlur = 0;
    c.fillStyle = 'rgba(10,14,30,.9)'; c.fillRect(98, 100, 60, 26); c.fillStyle = '#fff36b'; c.font = `20px ${JP}`; c.textAlign = 'center'; c.fillText('7 7 7', 128, 121);
    c.fillStyle = '#e8c45a';
    for (let y = 40; y < 280; y += 14) for (let x = 20 + ((y / 14) % 2) * 7; x < 240; x += 15) {
      if (Math.hypot(x - 128, y - 150) > 116 || Math.hypot(x - 128, y - 112) < 46) continue;
      c.beginPath(); c.arc(x, y, 1.8, 0, 7); c.fill();
    }
    c.restore();
    c.strokeStyle = '#d6d8de'; c.lineWidth = 5; c.beginPath(); c.arc(128, 150, 124, 0, 7); c.stroke();
    c.fillStyle = '#fff3d0'; c.font = `22px ${JP}`; c.textAlign = 'center'; c.fillText('月影', 128, 26);
  });

  let tsukikage = null, tsukiFrameMat = null;
  function buildMachine(board, special, tuning) {
    const g = new THREE.Group();
    const cab = box(0.66, 0.98, 0.1, mat(special ? 0x7a4423 : 0x5b3a26, { roughness: 0.5 })); cab.position.set(0, 1.32, 0.05);
    const bezel = box(0.56, 0.62, 0.02, chrome); bezel.position.set(0, 1.42, 0.105);
    const tex = special ? moonTex : boardTexture(board);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.58), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: special ? 0.9 : 0.3, roughness: 0.3 }));
    face.position.set(0, 1.42, 0.118);
    const lampMat = glow(special ? 0xff4fa3 : [0xffb347, 0x59f0ff, 0xff6a3d, 0x9dff6a][Math.floor(Math.random() * 4)], special ? 3 : 1.6);
    const lamp = box(0.5, 0.07, 0.05, lampMat); lamp.position.set(0, 1.76, 0.12);
    const tray = box(0.52, 0.09, 0.14, chrome); tray.position.set(0, 0.98, 0.14);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 16), chrome); handle.rotation.x = Math.PI / 2; handle.position.set(0.21, 0.89, 0.12);
    g.add(cab, bezel, face, lamp, tray, handle);
    if (!special) {
      const ph = Math.random() * 6;
      animated.push((t) => { lampMat.emissiveIntensity = 1.2 + 0.8 * Math.max(0, Math.sin(t * 2 + ph)); });
      if (tuning) {
        const card = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.11), new THREE.MeshStandardMaterial({ map: tuningTex, roughness: 0.9 }));
        card.position.set(0, 1.25, 0.125); card.rotation.z = 0.08; g.add(card);
      }
      g.traverse(o => { if (o.isMesh) o.userData.kind = 'other'; });
      pickables.push(g);
    } else {
      tsukiFrameMat = glow(0xff4fa3, 2.5);
      const fw = 0.72, fh = 1.04, th = 0.025;
      for (const [w, h, x, y] of [[fw, th, 0, fh / 2], [fw, th, 0, -fh / 2], [th, fh, fw / 2, 0], [th, fh, -fw / 2, 0]]) {
        const f = box(w, h, 0.02, tsukiFrameMat); f.position.set(x, 1.32 + y, 0.11); g.add(f);
      }
      const pl = new THREE.PointLight(0xff4fa3, 0.5, 1.6, 2); pl.position.set(0, 1.4, 0.5); g.add(pl);
      animated.push((t) => { tsukiFrameMat.emissiveIntensity = (hover === 'tsukikage' ? 3.5 : 1.6) + Math.sin(t * 3) * 0.6; lampMat.emissiveIntensity = 2.5 + Math.sin(t * 6) * 1.2; });
      g.traverse(o => { if (o.isMesh) o.userData.kind = 'tsukikage'; });
      pickables.push(g);
      tsukikage = g;
    }
    return g;
  }

  for (const side of [1, -1]) buildIsland(side);

  // ---------- the old CRT TV (dev vlog) ----------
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
      c.font = `24px ${JP}`; c.fillText('開発日誌', 128, 70);
      c.font = `16px ${JP}`; c.fillText('DEV VLOG', 128, 94);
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

  // ---------- patrons: a few regulars at their machines ----------
  const UP = new THREE.Vector3(0, 1, 0);
  function limb(parent, a, b, r, m) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, len - r * 2 * 0.2), 4, 10), m);
    mesh.position.copy(A).add(B).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(UP, d.normalize());
    parent.add(mesh); return mesh;
  }
  function ball(parent, r, pos, m, scale) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), m);
    mesh.position.set(...pos); if (scale) mesh.scale.set(...scale); parent.add(mesh); return mesh;
  }
  const shirtTex = canvasTex(128, 128, (c) => {   // a loud 70s print
    c.fillStyle = '#c8742c'; c.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 32) for (let x = 0; x < 128; x += 32) {
      c.fillStyle = '#f2d08a'; c.beginPath(); c.arc(x + 16, y + 16, 11, 0, 7); c.fill();
      c.fillStyle = '#6b3a1c'; c.beginPath(); c.arc(x + 16, y + 16, 5, 0, 7); c.fill();
      c.fillStyle = '#8f4a1f'; c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill();
    }
  });
  shirtTex.wrapS = shirtTex.wrapT = THREE.RepeatWrapping; shirtTex.repeat.set(2, 2);
  const paperTex = labelTex('競馬', '#2a2a2a', '#ece4cf', 128, 96, 44, 'RACING FORM');

  function makePatron(style) {
    const P = new THREE.Group();
    const skin = mat(style === 'elder' ? 0xd9a882 : 0xe2b48c, { roughness: 0.6 });
    const S = {
      salaryman: { top: mat(0x2b2f3a, { roughness: 0.6 }), legs: mat(0x2b2f3a, { roughness: 0.6 }), shirt: mat(0xf2f0ea), hair: mat(0x111014, { roughness: 0.25 }), shoes: mat(0x111111, { roughness: 0.3 }) },
      casual: { top: mat(0xffffff, { map: shirtTex }), legs: mat(0xb08a5a), shirt: mat(0xffffff, { map: shirtTex }), hair: mat(0x2a1a12, { roughness: 0.7 }), shoes: mat(0x4a2a18, { roughness: 0.4 }) },
      elder: { top: mat(0xb8923a, { roughness: 0.9 }), legs: mat(0x6b6b70), shirt: mat(0xdfe6ee), hair: mat(0x9a9aa0, { roughness: 0.9 }), shoes: mat(0x2a1e16, { roughness: 0.5 }) },
    }[style];
    const flare = style === 'casual' ? 0.085 : 0.06;
    // legs: thighs forward along +z, shins down; flared slacks for the 70s guy
    for (const sx of [-0.1, 0.1]) {
      limb(P, [sx, 0.72, -0.02], [sx * 1.1, 0.7, 0.4], 0.075, S.legs);
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.06, flare, 0.62, 12), S.legs);
      shin.position.set(sx * 1.1, 0.38, 0.44); P.add(shin);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.24), S.shoes); shoe.position.set(sx * 1.1, 0.04, 0.5); P.add(shoe);
    }
    // torso, leaning in toward the machine
    const torso = new THREE.Group(); torso.position.set(0, 0.74, 0); torso.rotation.x = 0.16; P.add(torso);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.28, 6, 14), S.top); body.scale.set(1.3, 1, 0.82); body.position.y = 0.27; torso.add(body);
    if (style === 'salaryman') {
      const shirtV = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, 0.02), S.shirt); shirtV.position.set(0, 0.43, 0.13); shirtV.rotation.x = -0.08; torso.add(shirtV);
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.26, 0.015), mat(0x7a1420, { roughness: 0.4 })); tie.position.set(0, 0.4, 0.145); tie.rotation.x = -0.08; torso.add(tie);
      for (const s2 of [-1, 1]) { const lap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.02), S.top); lap.position.set(s2 * 0.075, 0.45, 0.14); lap.rotation.set(-0.08, 0, s2 * 0.35); torso.add(lap); }
    }
    if (style === 'casual') {   // the big 70s collar
      for (const s2 of [-1, 1]) { const col = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.16), S.shirt); col.position.set(s2 * 0.1, 0.56, 0.08); col.rotation.set(0.5, s2 * 0.5, s2 * 0.5); torso.add(col); }
      const chest = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.02), skin); chest.position.set(0, 0.5, 0.13); torso.add(chest);
    }
    if (style === 'elder') {
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.02), S.shirt); collar.position.set(0, 0.54, 0.12); torso.add(collar);
      for (let k = 0; k < 4; k++) ball(torso, 0.012, [0, 0.46 - k * 0.07, 0.14], mat(0x5a4020));
    }
    // neck + head
    limb(torso, [0, 0.56, 0.02], [0, 0.66, 0.04], 0.045, skin);
    const head = new THREE.Group(); head.position.set(0, 0.76, 0.05); torso.add(head);
    ball(head, 0.1, [0, 0, 0], skin, [0.92, 1.08, 1]);
    ball(head, 0.022, [0, -0.01, 0.1], skin);                      // nose
    for (const s2 of [-1, 1]) ball(head, 0.025, [s2 * 0.095, 0, -0.005], skin, [0.5, 1, 0.8]); // ears
    if (style === 'salaryman') {                                     // slicked side part + glasses
      ball(head, 0.104, [0, 0.025, -0.008], S.hair, [0.95, 0.95, 1.02]).scale.y = 0.9;
      const gl = mat(0x1a1a1a, { roughness: 0.3 });
      for (const s2 of [-1, 1]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.005, 6, 16), gl); ring.position.set(s2 * 0.038, 0.01, 0.094); head.add(ring);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 0.1), gl); arm.position.set(s2 * 0.088, 0.015, 0.045); head.add(arm); }
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.004, 0.004), gl); br.position.set(0, 0.015, 0.098); head.add(br);
    }
    if (style === 'casual') {                                        // shaggy hair, sideburns, flat cap
      ball(head, 0.108, [0, 0.01, -0.02], S.hair, [1, 0.95, 1.05]);
      for (const s2 of [-1, 1]) { const sb = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.07, 0.04), S.hair); sb.position.set(s2 * 0.09, -0.03, 0.03); head.add(sb); }
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.112, 0.05, 18), mat(0x5a4632, { roughness: 0.95 })); cap.position.set(0, 0.075, 0.0); cap.rotation.x = -0.15; head.add(cap);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.012, 0.07), mat(0x5a4632, { roughness: 0.95 })); brim.position.set(0, 0.06, 0.11); brim.rotation.x = 0.15; head.add(brim);
    }
    if (style === 'elder') {                                         // bald on top, grey at the sides
      ball(head, 0.103, [0, -0.02, -0.02], S.hair, [1.02, 0.7, 1.02]);
      ball(head, 0.096, [0, 0.008, 0.004], skin, [0.95, 1.05, 0.98]);
    }
    // arms: right hand on the handle, left on the tray or holding the paper
    const shoulderY = 0.52;
    limb(torso, [0.2, shoulderY, 0], [0.22, 0.3, 0.16], 0.055, S.top);
    const fore = new THREE.Group(); fore.position.set(0.22, 0.3, 0.16); torso.add(fore);
    limb(fore, [0, 0, 0], [0.02, 0.04, 0.3], 0.045, S.top);
    const hand = ball(fore, 0.04, [0.02, 0.05, 0.33], skin);
    limb(torso, [-0.2, shoulderY, 0], [-0.2, 0.3, 0.14], 0.055, S.top);
    limb(torso, [-0.2, 0.3, 0.14], [-0.1, 0.2, 0.36], 0.045, S.top);
    ball(torso, 0.04, [-0.09, 0.2, 0.39], skin);
    if (style === 'elder') {
      const paper = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.012, 0.16), mat(0xffffff, { map: paperTex })); paper.position.set(-0.05, 0.84, 0.22); paper.rotation.set(0.1, 0.3, 0); P.add(paper);
    }
    P.userData = { head, fore, hand, torso, ph: Math.random() * 6 };
    return P;
  }
  const patrons = [
    ['salaryman', 1, 0.8],
    ['casual', -1, 1.6],
    ['elder', 1, -1.6],
  ].map(([style, sx, z]) => {
    const p = makePatron(style);
    p.position.set(sx * 0.7, 0, z);
    p.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    scene.add(p);
    return p;
  });
  animated.push((t) => {
    for (const p of patrons) {
      const u = p.userData;
      u.head.rotation.x = Math.sin(t * 1.7 + u.ph) * 0.06 + (Math.sin(t * 0.23 + u.ph) > 0.92 ? 0.25 : 0);  // nods, the odd look down at the tray
      u.head.rotation.y = Math.sin(t * 0.4 + u.ph) * 0.12;
      u.fore.rotation.z = Math.sin(t * 2.6 + u.ph) * 0.05;                                             // working the handle
      u.torso.rotation.x = 0.16 + Math.sin(t * 0.5 + u.ph) * 0.025;
    }
  });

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
    if (a >= 1.2) { camera.fov = 55; HOME.pos.set(-0.45, 1.62, 4.7); HOME.look.set(0.6, 1.4, -0.6); }
    else if (a >= 0.8) { camera.fov = 64; HOME.pos.set(-0.35, 1.62, 5.2); HOME.look.set(0.25, 1.55, 0); }
    else { camera.fov = 72; HOME.pos.set(-0.3, 1.55, 4.4); HOME.look.set(1.0, 1.0, 1.4); }
    camera.updateProjectionMatrix();
  }
  const look = new THREE.Vector3();
  let camMode = 'home', fly = null;

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloom.resolution.set(w / 2, h / 2);
    camera.aspect = w / h;
    frameHome();
    if (camMode === 'home' && !fly) { camera.position.copy(HOME.pos); look.copy(HOME.look); }
    tv.lookAt(HOME.pos.x, tv.position.y - 0.25, HOME.pos.z);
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
    const k = pick(ev);
    if (k === 'tsukikage') hooks.onMachine && hooks.onMachine();
    else if (k === 'tv') hooks.onTV && hooks.onTV();
    else if (k === 'other') hooks.onOtherMachine && hooks.onOtherMachine();
  });

  // ---------- floating labels ----------
  const labels = [
    { el: hooks.labelMachine, anchor: () => tsukikage.localToWorld(new THREE.Vector3(0, 1.95, 0.1)) },
    { el: hooks.labelTV, anchor: () => tv.localToWorld(new THREE.Vector3(0, -0.3, 0.2)) },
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
      camera.position.set(HOME.pos.x + mouse.x * 0.18, HOME.pos.y - mouse.y * 0.08, HOME.pos.z);
      look.copy(HOME.look);
    }
    camera.lookAt(look);
    composer.render();
    placeLabels();
  }
  loop();

  return {
    async sitDown() { camMode = 'seat'; await flyTo(SEAT, 850); },
    async standUp() { camMode = 'home'; await flyTo(HOME, 700); },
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
