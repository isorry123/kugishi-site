/* Golden Dragon (金龍): the Rising Dragon premium board from Kugishi, for the parlor on kugishi.com.
   Plain canvas 2D, no libraries.

   A faithful port of the game's own glass (isorry123/pachinko-game: GlassBoard, GlassBoard.Gimmicks,
   GlassLayout.RisingDragon, JackpotDrum and the premium rules in FloorGlass). Same board, same numbers,
   same physics; only the drawing and the sounds are redone for the browser.

   How it plays:
     - Hold to shoot (press and hold on the machine, or Space). Balls fly five a second.
     - Drag up or down (or the wheel, or the arrow keys / A and D) to turn the handle. A soft shot drops in
       on the left, the middle feeds the dragon's jaws, a firm one reaches the right tulip. Past the red
       line the ball goes all the way round into the right chute.
     - The hand sways a little and the firing coil warms up the longer you shoot, so keep feathering it.
     - Linked tulips: catch one and the other two open. Land in an open one within 5 seconds and the chain
       grows, each link paying more. Five links is full bloom: every tulip open for 7 seconds.
     - The dragon's jaws snap open every 4.5 seconds. A ball through them spins the drum (up to 4 wait).
     - The roving lamp walks the paying pockets. The pocket under it pays three times over.
     - Jackpot: 40 balls, the attacker opens for 12 seconds (shoot right to feed it), and the drum runs
       hot for 6 spins. Hit again while it's hot and the count starts over.
     - Lit means live: every lamp on the board is on only while that part is paying.

   The machine logic (createMachine) touches no DOM, so it runs in Node for tests.
   openPachinko() wraps it in a full-screen canvas.

   Usage: openPachinko({ host, sound, onJackpot, onFeverEnd, onClose }) -> close(). */

/* ================= The board (the game's GlassBoard, in its own pixels: 460 x 600, y down) ================= */

export const GW = 460, GH = 600;
const POCKET_TOP = GH - 92;
const ARCH = { x: GW * 0.5, y: GW * 0.5 }, ARCH_R = GW * 0.5 - 8;
const BALL_R = 6.5, PIN_R = 3.5, GRAVITY = 820, RESTITUTION = 0.45;
const DEG = Math.PI / 180;
const RAIL_R = ARCH_R - BALL_R, RAIL_SPEED = 7, RAIL_START = 165 * DEG;
const EXIT_WEAK = 205 * DEG, EXIT_STRONG = 320 * DEG, EXIT_SPEED = 240, BLADE_R = 2, HUB_R = 5;
export const RIGHT_LINE = 0.88;
const CHUTE_W = 26, CHUTE_WALL = GW - 8 - CHUTE_W, RIGHT_EXIT = 352 * DEG;
const MAX_DRIFT = 0.08, HEAT_PER_BALL = 1 / 50, COOL_SECONDS = 7, SWAY = 0.035;
const TULIP_OPEN_HALF = 20, TULIP_SHUT_HALF = 9.4, JAW_REACH = 21, POST_GAP = 13;
const PETAL_R = 2.2, JAW_LENGTH = 26, JAW_SWING = 52 * DEG, JAW_SHUT = 24.5 * DEG;
const GLINT_IMPACT = 110, TICK_IMPACT = 45;

// The premium parts.
export const CHAIN_MAX = 5;
const CHAIN_SECONDS = 5, FULL_BLOOM_SECONDS = 7, JAW_CYCLE = 4.5, JAW_OPEN_FOR = 0.6, LAMP_SECONDS = 6;
export const HOT_SPINS = 6;
const FEVER_SECONDS = 12;

// The drum (JackpotDrum), with the premium board's odds.
const MAX_RESERVE = 4, REACH_CHANCE = 0.3, JACKPOT_FROM_REACH = 0.08, HOT_REACH = 0.6, HOT_JACKPOT = 0.14, HOT_PACE = 1.4;
const SPIN_ALL = 0.9, STOP_RIGHT = 1.3, STOP_MIDDLE = 1.7, REACH_MIDDLE = 3.8, GAP = 0.6, REACH_GAP = 1.8;
export const DRUM = { x: (GW - 132) / 2, y: 84, w: 132, h: 50 };

// What it pays (FloorGlass, premium): balls back into the tray.
export const PAY = { side: 2, tulipPocket: 2, tulipShut: 2, tulipOpen: 3, bloom: 4, lampX: 3, jackpot: 40 };
export const BALLS_PER_SECOND = 5;

/* The Rising Dragon layout: a start pocket with jaws dead centre, three linked tulips (one on each wing, one
   under the start pocket), two windmills sweeping balls in towards the low tulip. */
function risingDragon() {
  const l = {
    chuckers: [{ x: 230, y: 300 }],
    tulips: [{ x: 104, y: 262 }, { x: 356, y: 262 }, { x: 230, y: 398 }],
    windmills: [{ x: 158, y: 356, length: 20, spin: 2.6 }, { x: 302, y: 356, length: 20, spin: -2.6 }],
    pins: [],
  };
  const insideArch = (x, y, m) => !(x < 8 + m || x > GW - 8 - m) && (y >= ARCH.y || Math.hypot(x - ARCH.x, y - ARCH.y) < ARCH_R - m);
  const clear = (x, y) => {
    if (!insideArch(x, y, 16)) return false;
    if (y >= ARCH.y - 10 ? x > CHUTE_WALL - 10 : x > CHUTE_WALL + 4) return false;
    for (const w of l.windmills) if (Math.hypot(x - w.x, y - w.y) < w.length + 14) return false;
    for (const c of l.chuckers) {
      if (Math.abs(x - c.x) < POST_GAP + 14 && y > c.y - 34 && y < c.y + 20) return false;
      if (Math.abs(x - c.x) < POST_GAP + JAW_REACH + 22 && y > c.y - 46 && y < c.y + 20) return false;
    }
    for (const t of l.tulips) if (Math.abs(x - t.x) < TULIP_OPEN_HALF + 12 && y > t.y - 52 && y < t.y + 18) return false;
    return true;
  };
  for (let row = 0, y = 150; y < 480; y += 36, row++) {
    const off = row % 2 === 0 ? 0 : 21;
    for (let x = 26 + off; x < GW - 22; x += 42) if (clear(x, y)) l.pins.push({ x, y });
  }
  // Guard nails: one over each mouth, so a shut tulip or closed jaws only take a ball that glances in.
  for (const t of l.tulips) l.pins.push({ x: t.x, y: t.y - 44 });
  for (const c of l.chuckers) l.pins.push({ x: c.x, y: c.y - 40 });
  return l;
}

/* Pockets along the bottom: OUT | +2 | OUT | TULIP +2 (the attacker) | OUT | +2 | OUT. */
function makePockets() {
  const COLOR = { out: '#383842', side: '#338c52', attacker: '#d92e26' };   // the game's OutGrey, SideGreen, TulipRed
  const P = (kind, label, width, openBonus = 0) => ({ kind, label, width, openBonus, color: COLOR[kind], lamp: kind !== 'out', x0: 0, x1: 0, flash: 0 });
  return [P('out', 'OUT', 1), P('side', `+${PAY.side}`, 0.45), P('out', 'OUT', 1), P('attacker', `+${PAY.tulipPocket}`, 0.4, 0.5),
    P('out', 'OUT', 1), P('side', `+${PAY.side}`, 0.45), P('out', 'OUT', 1)];
}

const swayAt = t => 0.72 * Math.sin(t * 2 * Math.PI / 1.7) + 0.28 * Math.sin(t * 2 * Math.PI / 0.62 + 1);
const clamp01 = v => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const toward = (v, target, step) => (Math.abs(target - v) <= step ? target : v + Math.sign(target - v) * step);
const onRail = a => ({ x: ARCH.x + RAIL_R * Math.cos(a), y: ARCH.y + RAIL_R * Math.sin(a) });
const exitAngle = p => (p >= RIGHT_LINE ? RIGHT_EXIT : lerp(EXIT_WEAK, EXIT_STRONG, clamp01(p / RIGHT_LINE)));

export function createMachine({ rand = Math.random, credits = 250 } = {}) {
  const layout = risingDragon();
  const m = {
    layout, pockets: makePockets(), balls: [], events: [], shots: [],
    credits, bought: credits, fired: 0, won: 0, jackpots: 0,
    power: 0.5, firing: false, fireClock: 1 / BALLS_PER_SECOND,
    coilHeat: 0, clock: 0,
    attackerUntil: -1,
    tulips: layout.tulips.map(c => ({ x: c.x, y: c.y, open: false, spread: 0, snap: 0, flash: 0 })),
    chain: 0, chainUntil: -1, bloomUntil: -1, bloomWas: false, bloomed: false,
    jawOpen: 0, jawWanted: false,
    lampOrder: [], lampStep: 0, lampClock: 0,
    hotSpins: 0, renchan: 0,
    drum: { reserve: 0, t: -1, wait: 0, reach: false, jackpot: false, announced: false, final: [7, 7, 7], shown: [3, 8, 5], locked: [true, true, true], rigged: false, hot: false },
    slowLeft: 0,
    lastTrail: null,
  };
  const emit = ev => m.events.push(ev);

  m.lampOrder = m.pockets.map((p, i) => (p.lamp ? i : -1)).filter(i => i >= 0);
  m.lampStep = Math.floor(m.lampOrder.length / 2);

  /* ---- what the board is doing ---- */
  m.attackerOpen = () => m.clock < m.attackerUntil;
  m.fever = () => m.attackerOpen();
  m.fullBloom = () => m.clock < m.bloomUntil;
  m.chainNow = () => (m.fullBloom() ? CHAIN_MAX : m.chain);
  m.chainLeft = () => (m.chain > 0 && !m.fullBloom() ? Math.max(0, m.chainUntil - m.clock) : 0);
  m.hot = () => m.hotSpins > 0;
  m.litPocket = () => (m.lampOrder.length ? m.lampOrder[m.lampStep % m.lampOrder.length] : -1);
  m.isLit = i => {
    const p = m.pockets[i];
    if (!p || !p.lamp) return false;
    if (p.openBonus > 0 && m.attackerOpen()) return false; // a fever pays enough on its own
    return m.fullBloom() || i === m.litPocket();
  };
  m.shotPower = () => clamp01(m.power + MAX_DRIFT * m.coilHeat + SWAY * swayAt(m.clock));

  let pocketsOpen = null;
  function layoutPockets() {
    pocketsOpen = m.attackerOpen();
    const width = p => Math.max(0.05, p.width) + (pocketsOpen ? p.openBonus : 0);
    const total = m.pockets.reduce((s, p) => s + width(p), 0), span = CHUTE_WALL - 8;
    let x = 8;
    for (const p of m.pockets) { p.x0 = x; x += span * width(p) / total; p.x1 = x; }
  }
  layoutPockets();
  const laneAt = x => m.pockets.find(p => x >= p.x0 && x < p.x1) || (x < m.pockets[0].x0 ? m.pockets[0] : m.pockets[m.pockets.length - 1]);

  /* ---- shooting ---- */
  function fire() {
    if (m.credits <= 0) return false;
    m.credits--; m.fired++;
    const power = clamp01(m.shotPower() + (rand() - 0.5) * 0.024);
    m.coilHeat = Math.min(1, m.coilHeat + HEAT_PER_BALL);
    const p = onRail(RAIL_START);
    const shot = { power, color: 'rgba(255,255,255,0.5)' };
    m.shots.push(shot); if (m.shots.length > 10) m.shots.shift();
    m.balls.push({ shot, x: p.x, y: p.y, vx: 0, vy: 0, onRail: true, angle: RAIL_START, exit: exitAngle(power), chute: false, slow: 0, lastTick: -1, trail: [], trailClock: 0, done: false });
    emit({ type: 'launch' });
    return true;
  }

  function pay(n, ev) {
    m.credits += n; m.won += n;
    emit({ ...ev, pay: n });
  }

  /* ---- collisions ---- */
  function hitPin(b, px, py, r) {
    const dx = b.x - px, dy = b.y - py, min = BALL_R + r, sq = dx * dx + dy * dy;
    if (sq >= min * min || sq < 0.0001) return;
    const d = Math.sqrt(sq), nx = dx / d, ny = dy / d;
    b.x = px + nx * min; b.y = py + ny * min;
    const vn = b.vx * nx + b.vy * ny;
    if (vn >= 0) return;
    b.vx -= (1 + RESTITUTION) * vn * nx; b.vy -= (1 + RESTITUTION) * vn * ny;
    if (-vn >= TICK_IMPACT && m.clock - b.lastTick >= 0.045) { b.lastTick = m.clock; emit({ type: 'pin', v: -vn }); }
    if (-vn >= GLINT_IMPACT) emit({ type: 'glint', x: px, y: py, r });
    // Brass pins grip a little: a glancing ball loses some of its sideways run.
    const tx = -ny, ty = nx, vt = b.vx * tx + b.vy * ty;
    b.vx -= 0.45 * vt * tx; b.vy -= 0.45 * vt * ty;
    b.vx += (rand() - 0.5) * 12;
    if (ny < -0.85 && Math.abs(b.vx) < 40) b.vx += (nx !== 0 ? Math.sign(nx) : (rand() < 0.5 ? -1 : 1)) * 70;
  }

  function hitCapsule(b, ax, ay, bx, by, r, bounce) {
    const ex = bx - ax, ey = by - ay, len = ex * ex + ey * ey;
    const s = len > 0.0001 ? clamp01(((b.x - ax) * ex + (b.y - ay) * ey) / len) : 0;
    const qx = ax + ex * s, qy = ay + ey * s, dx = b.x - qx, dy = b.y - qy, min = BALL_R + r, sq = dx * dx + dy * dy;
    if (sq >= min * min || sq < 0.0001) return;
    const d = Math.sqrt(sq), nx = dx / d, ny = dy / d;
    b.x = qx + nx * min; b.y = qy + ny * min;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) { b.vx -= (1 + bounce) * vn * nx; b.vy -= (1 + bounce) * vn * ny; }
  }

  function hitWindmill(b, w) {
    hitPin(b, w.x, w.y, HUB_R);
    const a0 = w.spin * m.clock;
    for (let k = 0; k < 4; k++) {
      const a = a0 + k * Math.PI * 0.5, cx = Math.cos(a), cy = Math.sin(a);
      const s = Math.max(0, Math.min(w.length, (b.x - w.x) * cx + (b.y - w.y) * cy));
      const qx = w.x + cx * s, qy = w.y + cy * s, dx = b.x - qx, dy = b.y - qy, min = BALL_R + BLADE_R, sq = dx * dx + dy * dy;
      if (sq >= min * min || sq < 0.0001) continue;
      const d = Math.sqrt(sq), nx = dx / d, ny = dy / d;
      b.x = qx + nx * min; b.y = qy + ny * min;
      const rx = qx - w.x, ry = qy - w.y, ux = -w.spin * ry, uy = w.spin * rx;
      let relx = b.vx - ux, rely = b.vy - uy;
      const vn = relx * nx + rely * ny;
      if (vn >= 0) continue;
      relx -= 1.5 * vn * nx; rely -= 1.5 * vn * ny;
      b.vx = relx + ux; b.vy = rely + uy;
      if (-vn >= GLINT_IMPACT) emit({ type: 'glint', x: qx, y: qy, r: BLADE_R + 1 });
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 420) { b.vx *= 420 / sp; b.vy *= 420 / sp; }
    }
  }

  m.jawTip = (c, side) => {
    const a = lerp(-JAW_SHUT, JAW_SWING, m.jawOpen);
    return { x: c.x + side * POST_GAP + JAW_LENGTH * side * Math.sin(a), y: c.y - JAW_LENGTH * Math.cos(a) };
  };
  function hitJaws(b, c) {
    if (Math.abs(b.x - c.x) > 60 || Math.abs(b.y - c.y) > 50) return;
    for (const side of [-1, 1]) {
      const tip = m.jawTip(c, side);
      hitCapsule(b, c.x + side * POST_GAP, c.y, tip.x, tip.y, PETAL_R, 0.3);
    }
  }

  m.tulipHalf = t => lerp(TULIP_SHUT_HALF, TULIP_OPEN_HALF, t.spread);
  function hitTulips(b) {
    for (let i = 0; i < m.tulips.length; i++) {
      const t = m.tulips[i];
      if (Math.abs(b.x - t.x) > 44 || Math.abs(b.y - t.y) > 40) continue;
      const half = m.tulipHalf(t);
      hitCapsule(b, t.x - 8, t.y + 6, t.x - half, t.y - 16, PETAL_R, 0.25);
      hitCapsule(b, t.x + 8, t.y + 6, t.x + half, t.y - 16, PETAL_R, 0.25);
      if (b.y > t.y - 10 && b.y < t.y + 6 && Math.abs(b.x - t.x) < 6) { catchInTulip(i, b); return true; }
    }
    return false;
  }

  function catchInTulip(i, b) {
    const t = m.tulips[i];
    b.done = true; m.lastTrail = b.trail; b.shot.color = '#ff5c80';
    const bloom = m.fullBloom(), wasOpen = bloom || t.open;
    if (!bloom) {
      // A shut tulip starts the chain; only an open one adds to it and winds the clock back up.
      if (wasOpen || m.chain === 0) m.chainUntil = m.clock + CHAIN_SECONDS;
      m.chain = wasOpen ? Math.min(m.chain + 1, CHAIN_MAX) : Math.max(m.chain, 1);
      m.tulips.forEach((u, j) => { u.open = j !== i; });
      if (m.chain >= CHAIN_MAX) m.bloomUntil = m.clock + FULL_BLOOM_SECONDS;
    }
    t.snap = t.flash = 1;
    const chain = m.chainNow();
    // Building the chain pays more each step; once everything is open it is a flat rate.
    const n = !wasOpen ? PAY.tulipShut : m.bloomed ? PAY.bloom : PAY.tulipOpen + Math.max(0, chain - 1);
    pay(n, { type: 'tulip', index: i, x: t.x, y: t.y, wasOpen, chain });
    if (!bloom && m.fullBloom()) { m.bloomed = true; emit({ type: 'bloom' }); }
  }

  function endChain() {
    m.chain = 0;
    for (const t of m.tulips) t.open = false;
    emit({ type: m.bloomed ? 'bloomEnd' : 'chainLost' });
    m.bloomed = false;
  }

  /* ---- a ball ---- */
  function land(b, pocketIndex, viaChute) {
    b.done = true; m.lastTrail = b.trail;
    const p = m.pockets[pocketIndex];
    p.flash = 1; b.shot.color = p.color;
    let n = p.kind === 'side' ? PAY.side : p.kind === 'attacker' ? PAY.tulipPocket : 0;
    if (n <= 0) { emit({ type: 'out', x: (p.x0 + p.x1) / 2, index: pocketIndex }); return; }
    const lit = m.isLit(pocketIndex);
    if (lit) n *= PAY.lampX;
    pay(n, { type: 'pocket', index: pocketIndex, x: viaChute ? (p.x0 + p.x1) / 2 : b.x, y: POCKET_TOP + 14, lit, chute: viaChute });
  }

  function move(b, h) {
    if (b.onRail) {
      b.angle += RAIL_SPEED * h;
      if (b.angle >= b.exit) {
        b.angle = b.exit; b.onRail = false;
        b.vx = EXIT_SPEED * -Math.sin(b.exit); b.vy = EXIT_SPEED * Math.cos(b.exit);
      }
      const p = onRail(b.angle); b.x = p.x; b.y = p.y;
      return;
    }
    const prevY = b.y;
    b.vy = Math.min(b.vy + GRAVITY * h, 420);
    b.vx = Math.max(-160, Math.min(160, b.vx * Math.exp(-4 * h)));
    b.x += b.vx * h; b.y += b.vy * h;
    // Safety net: a ball that has hardly moved for a moment gets knocked loose.
    b.slow = b.vx * b.vx + b.vy * b.vy < 900 ? b.slow + h : 0;
    if (b.slow > 0.25) { b.vx += (rand() < 0.5 ? -1 : 1) * 80; b.vy += 60; b.slow = 0; }

    // The arch and the side walls.
    if (b.y < ARCH.y) {
      const dx = b.x - ARCH.x, dy = b.y - ARCH.y, d = Math.hypot(dx, dy);
      if (d > RAIL_R) {
        const nx = -dx / d, ny = -dy / d;
        b.x = ARCH.x - nx * RAIL_R; b.y = ARCH.y - ny * RAIL_R;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) { b.vx -= (1 + RESTITUTION) * vn * nx; b.vy -= (1 + RESTITUTION) * vn * ny; }
      }
    }
    if (b.x < BALL_R + 8) { b.x = BALL_R + 8; b.vx = Math.abs(b.vx) * RESTITUTION; }
    if (b.x > GW - BALL_R - 8) { b.x = GW - BALL_R - 8; b.vx = -Math.abs(b.vx) * RESTITUTION; }

    // The right chute: a ball that comes down past the arch on the far side of its wall stays in it.
    if (prevY < ARCH.y && b.y >= ARCH.y) b.chute = b.x > CHUTE_WALL;
    if (b.y >= ARCH.y) {
      if (b.chute && b.x < CHUTE_WALL + BALL_R) { b.x = CHUTE_WALL + BALL_R; b.vx = Math.abs(b.vx) * RESTITUTION; }
      if (!b.chute && b.x > CHUTE_WALL - BALL_R) { b.x = CHUTE_WALL - BALL_R; b.vx = -Math.abs(b.vx) * RESTITUTION; }
    }
    b.trailClock += h;
    if (b.trailClock > 0.03) { b.trailClock = 0; b.trail.push({ x: b.x, y: b.y }); if (b.trail.length > 90) b.trail.shift(); }
    if (b.chute) {
      if (b.y <= POCKET_TOP + 26) return;
      const at = m.attackerOpen() ? m.pockets.findIndex(p => p.openBonus > 0) : -1;
      if (at >= 0) land(b, at, true);
      else { b.done = true; m.lastTrail = b.trail; b.shot.color = '#591a1a'; emit({ type: 'wasted' }); }
      return;
    }

    for (const pin of layout.pins) hitPin(b, pin.x, pin.y, PIN_R);
    for (const c of layout.chuckers) {
      hitPin(b, c.x - POST_GAP, c.y, PIN_R + 1);
      hitPin(b, c.x + POST_GAP, c.y, PIN_R + 1);
      hitJaws(b, c);
      // Through the mouth: banks a drum spin (on a board that runs hot, only a jackpot opens the attacker).
      if (prevY < c.y && b.y >= c.y && Math.abs(b.x - c.x) < POST_GAP - PIN_R - 1) {
        const banked = queueSpin();
        emit({ type: 'start', x: c.x, y: c.y, banked });
      }
    }
    for (const w of layout.windmills) hitWindmill(b, w);
    if (hitTulips(b)) return;

    // Pocket dividers: once below the pocket top, a ball stays in its lane.
    if (b.y > POCKET_TOP) {
      const lane = laneAt(b.x);
      if (b.x < lane.x0 + BALL_R) { b.x = lane.x0 + BALL_R; b.vx = Math.abs(b.vx) * RESTITUTION; }
      if (b.x > lane.x1 - BALL_R) { b.x = lane.x1 - BALL_R; b.vx = -Math.abs(b.vx) * RESTITUTION; }
    }
    if (b.y > POCKET_TOP + 26) land(b, m.pockets.indexOf(laneAt(b.x)), false);
  }

  /* ---- the drum ---- */
  function queueSpin() {
    const d = m.drum;
    if (d.reserve >= MAX_RESERVE) return false;
    d.reserve++;
    return true;
  }
  function startSpin() {
    const d = m.drum;
    d.reserve--; d.t = 0; d.locked = [false, false, false]; d.announced = false;
    d.reach = rand() < (d.hot ? HOT_REACH : REACH_CHANCE);
    d.jackpot = d.reach && rand() < (d.hot ? HOT_JACKPOT : JACKPOT_FROM_REACH);
    if (d.rigged) { d.reach = d.jackpot = true; d.rigged = false; }
    const n = 1 + Math.floor(rand() * 9);
    d.final = [n, n, n];
    if (!d.jackpot && d.reach) d.final[1] = 1 + (n + (rand() < 0.5 ? 0 : 7)) % 9; // one either side: a near miss
    else if (!d.jackpot) {
      d.final[1] = 1 + Math.floor(rand() * 9);
      do d.final[2] = 1 + Math.floor(rand() * 9); while (d.final[2] === d.final[0]);
    }
    emit({ type: 'spin' });
  }
  function stepDrum(dt) {
    const d = m.drum;
    if (d.t < 0) {
      d.wait -= dt;
      if (d.reserve > 0 && d.wait <= 0) startSpin(); else return;
    }
    d.t += d.hot ? dt * HOT_PACE : dt;
    const middleStop = d.reach ? REACH_MIDDLE : STOP_MIDDLE;
    for (let i = 0; i < 3; i++) {
      const stopAt = i === 0 ? SPIN_ALL : i === 2 ? STOP_RIGHT : middleStop;
      if (d.t >= stopAt) {
        d.shown[i] = d.final[i];
        if (!d.locked[i]) { d.locked[i] = true; emit({ type: 'reelstop', reel: i }); }
        continue;
      }
      const speed = i === 1 && d.reach && d.t > STOP_RIGHT ? lerp(14, 3, (d.t - STOP_RIGHT) / (REACH_MIDDLE - STOP_RIGHT)) : 16;
      d.shown[i] = 1 + Math.floor((m.clock + i * 0.37) * speed) % 9;
    }
    if (d.reach && d.t >= STOP_RIGHT && !d.announced) { d.announced = true; emit({ type: 'reach' }); }
    if (d.t >= middleStop) {
      d.t = -1; d.wait = d.reach ? REACH_GAP : GAP;
      spinDone(d.jackpot, d.reach);
    }
  }
  m.drumSpinning = () => m.drum.t >= 0;
  m.inReach = () => m.drum.t >= 0 && m.drum.reach && m.drum.t >= STOP_RIGHT;

  function spinDone(hit, reach) {
    // Kakuhen: start, renew or count down the hot spins.
    if (hit) {
      m.renchan = m.hot() ? m.renchan + 1 : 1;
      m.hotSpins = HOT_SPINS; m.drum.hot = true;
      m.attackerUntil = m.clock + FEVER_SECONDS;
      m.jackpots++;
      m.slowLeft = 0.35; // the held breath: balls hang in the air for a beat before the flood
      m.credits += PAY.jackpot; m.won += PAY.jackpot;
      emit({ type: 'jackpot', symbol: m.drum.final[0], renchan: m.renchan, pay: PAY.jackpot });
    } else {
      emit({ type: reach ? 'soClose' : 'miss' });
      if (m.hotSpins > 0 && --m.hotSpins === 0) { m.drum.hot = false; m.renchan = 0; emit({ type: 'hotEnd' }); }
    }
  }

  /* ---- the moving parts ---- */
  function stepGimmicks(dt) {
    const bloom = m.fullBloom();
    if (m.bloomWas && !bloom) endChain();
    else if (!bloom && m.chain > 0 && m.clock >= m.chainUntil) endChain();
    m.bloomWas = bloom;
    for (const t of m.tulips) {
      t.spread = toward(t.spread, bloom || t.open ? 1 : 0, dt * 7);
      t.snap = Math.max(0, t.snap - dt * 4); t.flash = Math.max(0, t.flash - dt * 2.5);
    }
    const want = m.hot() || bloom || ((m.clock % JAW_CYCLE) + JAW_CYCLE) % JAW_CYCLE < JAW_OPEN_FOR;
    if (want && !m.jawWanted) emit({ type: 'jaws' });
    m.jawWanted = want;
    m.jawOpen = toward(m.jawOpen, want ? 1 : 0, dt * 6);
    if (m.lampOrder.length > 1 && !bloom) {
      m.lampClock += dt;
      if (m.lampClock >= LAMP_SECONDS) { m.lampClock = 0; m.lampStep = (m.lampStep + 1) % m.lampOrder.length; emit({ type: 'lamp', index: m.litPocket() }); }
    }
    for (const p of m.pockets) p.flash = Math.max(0, p.flash - dt * 2.5);
  }

  const STEP = 1 / 360;
  function step(h) {
    m.clock += h;
    m.coilHeat *= Math.exp(-h / COOL_SECONDS);
    if (m.firing) {
      m.fireClock += h;
      if (m.fireClock >= 1 / BALLS_PER_SECOND && fire()) m.fireClock = 0;
    } else m.fireClock = Math.min(m.fireClock + h, 1 / BALLS_PER_SECOND);
    for (const b of m.balls) if (!b.done) move(b, h);
    m.balls = m.balls.filter(b => !b.done);
    stepGimmicks(h);
    stepDrum(h);
    const wasOpen = pocketsOpen;
    if (wasOpen !== m.attackerOpen()) { layoutPockets(); if (wasOpen) emit({ type: 'feverEnd' }); }
  }

  /* dt is real seconds; the physics runs slow for a beat after a jackpot (the effects keep real time). */
  m.update = dt => {
    dt = Math.min(dt, 0.1);
    let play = dt;
    if (m.slowLeft > 0) { m.slowLeft -= dt; play = dt * 0.3; }
    m.acc = (m.acc || 0) + play;
    while (m.acc >= STEP) { step(STEP); m.acc -= STEP; }
  };
  m.buy = (n = 250) => { m.credits += n; m.bought += n; };
  m.fire = fire;
  m.exitAngle = exitAngle;
  m.rigJackpot = () => { m.drum.rigged = true; if (m.drum.reserve === 0 && m.drum.t < 0) queueSpin(); };
  m.rigFullBloom = () => {
    if (m.fullBloom()) return;
    m.chain = CHAIN_MAX; m.bloomUntil = m.clock + FULL_BLOOM_SECONDS; m.bloomed = true;
    emit({ type: 'bloom' });
  };
  return m;
}

/* ================= The screen =================
   Painted the way the game paints it (GlassCabinet, GlassBoard.Visuals, GlassBoard.GimmickArt, JackpotDrum and
   the Kin'un board art the Golden Dragon wears): black lacquer and gold trim, a neon marquee, a ring of
   chasing bulbs, red lacquer with a gold sunburst behind the nails, enamel tulips on brass cups, and every
   glow faked the sign painter's way, wide and faint under narrow and bright. Same colours, same sizes. */

// The cabinet, in logical units (the canvas scales to fit). The glass sits inside it at (GX, GY).
const BEZEL = 14, MARQUEE_H = 44, TRAY_H = 50;
export const W = GW + 2 * BEZEL, CAB_H = MARQUEE_H + BEZEL + GH + TRAY_H + 10, H = CAB_H + 126;
const GX = BEZEL, GY = MARQUEE_H + BEZEL;

// Colours, as the game has them (0..1 floats), with the few helpers Unity's Color gives.
const rgb = (c, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hsv = (h, s, v) => { const f = n => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return [f(5), f(3), f(1)]; };
const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
const WHITE = [1, 1, 1], BLACK = [0, 0, 0];
const LACQUER = [0.11, 0.07, 0.055], GOLD = [0.88, 0.67, 0.28], GOLD_DARK = [0.66, 0.47, 0.16], WARM = [1, 0.86, 0.55];
const LAMP = [1, 0.85, 0.3], RED = [1, 0.25, 0.2], NEON_PINK = [1, 0.36, 0.66], TULIP_PINK = [1, 0.36, 0.5], HOT_RED = [1, 0.2, 0.16];
const STEEL = [0.88, 0.9, 0.95], DULL_BRASS = [0.58, 0.46, 0.24], TULIP_DULL = [0.56, 0.3, 0.34];
const DRUM_FRAME = [0.86, 0.72, 0.38], DRUM_FACE = [0.96, 0.93, 0.85], DRUM_RED = [0.85, 0.15, 0.12];
const CHAIN_COLORS = [[0.4, 0.92, 0.5], [0.78, 0.95, 0.35], [1, 0.85, 0.3], [1, 0.56, 0.2], [1, 0.3, 0.4]];
// Kin'un, the Golden Dragon's board art: red lacquer with gold clouds and rays.
const ART = { skyTop: [0.5, 0.04, 0.04], skyBottom: [0.75, 0.12, 0.08], motif: [1, 0.82, 0.3], frame: [0.32, 0.02, 0.02], pin: [0.95, 0.82, 0.45], seed: 8 };
// The site's own fonts (the game's display face is Dela Gothic One too).
const DISPLAY = '"Dela Gothic One", "Hiragino Sans", "Yu Gothic", sans-serif';
const TEXT = '"Zen Kaku Gothic New", system-ui, -apple-system, "Segoe UI", sans-serif';

const css = `
.pk { font-family: "Zen Kaku Gothic New", system-ui, sans-serif; position: absolute; inset: 0; z-index: 8; background: radial-gradient(ellipse at 50% 30%, #2a0d22 0%, #0c0610 70%); touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; overflow: hidden; }
.pk canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
.pk-top { position: absolute; top: max(0.75rem, env(safe-area-inset-top)); left: max(0.75rem, env(safe-area-inset-left)); right: max(0.75rem, env(safe-area-inset-right)); display: flex; justify-content: space-between; gap: 0.5rem; pointer-events: none; z-index: 2; flex-wrap: wrap; }
.pk-top > div { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.pk-top button { pointer-events: auto; }
.pk .btn { transition: transform 0.12s, filter 0.12s, box-shadow 0.12s; }
.pk .btn:hover, .pk .btn:focus-visible { transform: scale(1.05); }
.pk .btn:active { transform: scale(0.95); }
.pk .btn.ghost:not([aria-pressed="true"]) { background: rgba(18, 10, 20, 0.6); }
.pk-help { position: absolute; left: 50%; bottom: max(0.8rem, env(safe-area-inset-bottom)); transform: translateX(-50%); width: max-content; max-width: calc(100vw - 2rem); text-align: center; font-size: 0.8rem; color: #f6ecd8; background: rgba(30, 8, 20, 0.74); border: 1px solid rgba(255, 140, 120, 0.45); border-radius: 8px; padding: 0.45rem 0.85rem; pointer-events: none; transition: opacity 0.8s; z-index: 2; }
.pk-help.fade { opacity: 0; }
.pk-buy, .pk-rules { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); display: grid; gap: 0.6rem; justify-items: center; text-align: center; padding: 1.1rem 1.4rem; background: rgba(30, 8, 20, 0.94); border: 1px solid #ff8a7a; border-radius: 10px; color: #ffe2b8; z-index: 3; animation: pk-pop 0.22s ease-out; }
.pk-rules { width: min(26rem, calc(100vw - 2rem)); max-height: calc(100vh - 6rem); overflow: auto; text-align: left; justify-items: stretch; line-height: 1.45; font-size: 0.95rem; }
.pk-rules h3 { margin: 0; font-family: "Dela Gothic One", sans-serif; font-weight: 400; font-size: 1.15rem; color: #f2c45a; text-align: center; }
.pk-rules p { margin: 0; }
.pk-rules b.t { color: #ff7a94; } .pk-rules b.g { color: #ffd94d; } .pk-rules b.r { color: #ff5a4a; }
.pk-rules .btn { justify-self: center; }
.pk-buy[hidden], .pk-toast[hidden], .pk-rules[hidden] { display: none; }
.pk-buy p { margin: 0; }
.pk-toast { position: absolute; left: 50%; top: max(4rem, calc(env(safe-area-inset-top) + 3.2rem)); transform: translateX(-50%); display: grid; gap: 0.15rem; text-align: center; padding: 0.7rem 1.2rem; min-width: 14rem; max-width: calc(100vw - 2rem); background: linear-gradient(180deg, rgba(60, 40, 8, 0.95), rgba(30, 18, 4, 0.95)); border: 1px solid #f2c45a; border-radius: 10px; color: #fff3cf; z-index: 3; box-shadow: 0 0 24px rgba(242, 196, 90, 0.45); animation: pk-in 0.4s ease-out; pointer-events: none; }
.pk-toast b { font-size: 0.72rem; letter-spacing: 0.2em; text-transform: uppercase; color: #f2c45a; }
.pk-toast span { font-size: 1.05rem; }
.pk-toast small { color: #f2c45a; }
@keyframes pk-in { from { opacity: 0; transform: translate(-50%, -8px); } }
@keyframes pk-pop { from { opacity: 0; transform: translate(-50%, -50%) scale(0.92); } }
`;

function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }

/* ---- The game's little painting kit (GlassBoard.Visuals / GimmickArt), on a canvas ---- */
function circle(c, x, y, r) { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, Math.PI * 2); c.fill(); }
function line(c, ax, ay, bx, by, color, width, cap = 'butt') {
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = cap;
  c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); c.lineCap = 'butt';
}
/* A chrome ball: drop shadow, dark rim, steel body, a bright window highlight and a warm lamp bounce underneath. */
function chromeBall(c, x, y, r, a = 1) {
  c.fillStyle = `rgba(0,0,0,${0.35 * a})`; circle(c, x + 1.4, y + 2, r);
  c.fillStyle = rgb([0.32, 0.34, 0.4], a); circle(c, x, y, r);
  c.fillStyle = rgb([0.66, 0.68, 0.75], a); circle(c, x - 0.5, y - 0.6, r * 0.86);
  c.fillStyle = rgb([0.88, 0.9, 0.96], a); circle(c, x - 1.3, y - 1.5, r * 0.55);
  c.fillStyle = rgb([1, 0.82, 0.45], 0.55 * a); circle(c, x + 1.2, y + r * 0.5, r * 0.28);
  c.fillStyle = rgb(WHITE, a); circle(c, x - r * 0.36, y - r * 0.4, r * 0.24);
}
/* A brass nail head: shadow, dark rim, body, and a glint. */
function brassPin(c, x, y, r, brass) {
  c.fillStyle = 'rgba(0,0,0,0.38)'; circle(c, x + 1.1, y + 1.5, r);
  c.fillStyle = rgb(mix(brass, BLACK, 0.5)); circle(c, x, y, r);
  c.fillStyle = rgb(brass); circle(c, x - 0.3, y - 0.3, r - 0.8);
  c.fillStyle = rgb(mix(brass, WHITE, 0.7)); circle(c, x - 0.9, y - 1, r * 0.42);
}
/* An incandescent bulb in a dark socket: dull glass when off, a hot core and a soft halo when lit. */
function bulb(c, x, y, r, col, lit, glow = 1) {
  c.fillStyle = rgb([0.2, 0.14, 0.08]); circle(c, x, y, r + 1.4);
  if (lit) {
    c.fillStyle = rgb(col, 0.14 * glow); circle(c, x, y, r * 3.1);
    c.fillStyle = rgb(col, 0.28 * glow); circle(c, x, y, r * 1.9);
    c.fillStyle = rgb(mix(col, WHITE, 0.25)); circle(c, x, y, r);
    c.fillStyle = 'rgba(255,255,255,0.85)'; circle(c, x - r * 0.3, y - r * 0.3, r * 0.38);
  } else {
    c.fillStyle = rgb(mix(col, BLACK, 0.74)); circle(c, x, y, r);
    c.fillStyle = 'rgba(255,255,255,0.16)'; circle(c, x - r * 0.3, y - r * 0.3, r * 0.3);
  }
}
function neonLine(c, ax, ay, bx, by, col, strength) {
  line(c, ax, ay, bx, by, rgb(col, Math.min(1, 0.1 * strength)), 10);
  line(c, ax, ay, bx, by, rgb(col, Math.min(1, 0.35 * strength)), 5);
  line(c, ax, ay, bx, by, rgb(mix(col, WHITE, 0.5)), 2);
}
/* A petal: two curves meeting at the tip. */
function petal(c, a, c1, tip, c2, b) {
  c.beginPath(); c.moveTo(a[0], a[1]); c.quadraticCurveTo(c1[0], c1[1], tip[0], tip[1]); c.quadraticCurveTo(c2[0], c2[1], b[0], b[1]); c.closePath(); c.fill();
}

/* All the sounds, synthesized: steel on brass, the clack of a tulip, a bell that climbs with the chain. */
class ParlorAudio {
  constructor() { this.ctx = null; this.on = false; this.lastPing = 0; this.lastBell = 0; }
  enable() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination);
    }
    this.ctx.resume?.()?.catch(() => {}); this.on = true; return true;
  }
  disable() { this.on = false; }
  get live() { return this.on && this.ctx; }
  tone(f, dur, { type = 'sine', vol = 0.2, at = 0, slide = 0, attack = 0.005 } = {}) {
    if (!this.live) return;
    f *= 1 + (Math.random() - 0.5) * 0.04; // never quite the same twice
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  noise(dur, vol, at = 0, freq = 2000) {
    if (!this.live) return;
    const c = this.ctx, n = Math.ceil(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(this.master); s.start(c.currentTime + at);
  }
  // A bell: a struck note with two inharmonic partials.
  strike(f, vol, at = 0, len = 0.7) {
    this.tone(f, len, { type: 'sine', vol, at });
    this.tone(f * 2.76, len * 0.4, { type: 'sine', vol: vol * 0.35, at });
    this.tone(f * 5.4, len * 0.2, { type: 'sine', vol: vol * 0.15, at });
  }
  ping(strength) {
    if (!this.live) return;
    const now = this.ctx.currentTime; if (now - this.lastPing < 0.02) return; this.lastPing = now;
    this.tone(2400 + Math.random() * 1800, 0.05, { type: 'triangle', vol: Math.min(0.045, strength / 7000) });
  }
  launch() { this.tone(180, 0.06, { type: 'square', vol: 0.025, slide: 2.5 }); }
  payout(n, lit) {
    [0, 0.05, 0.1].forEach((at, i) => this.tone(880 * Math.pow(1.26, i), 0.1, { type: 'square', vol: 0.035, at }));
    if (lit) { this.strike(1568, 0.08); this.strike(2349, 0.08, 0.085); }
  }
  bell(step) {
    if (!this.live) return;
    const now = this.ctx.currentTime; if (step <= 0 && now - this.lastBell < 0.11) return; this.lastBell = now;
    const scale = [1, 9 / 8, 4 / 3, 3 / 2, 27 / 16, 2];
    this.strike(1174.7 * scale[Math.max(0, Math.min(5, step))], step > 0 ? 0.09 : 0.06);
  }
  clack() { this.tone(820, 0.12, { type: 'triangle', vol: 0.08 }); this.tone(2140, 0.06, { type: 'square', vol: 0.02 }); this.noise(0.03, 0.12, 0, 2500); }
  jaws() { this.tone(520, 0.08, { type: 'square', vol: 0.05 }); this.noise(0.04, 0.2, 0, 3200); this.tone(1800, 0.05, { type: 'triangle', vol: 0.03, at: 0.01 }); }
  relay() { this.tone(310, 0.08, { type: 'triangle', vol: 0.05 }); this.noise(0.02, 0.06, 0, 1200); }
  start() { this.tone(660, 0.1, { type: 'square', vol: 0.05 }); this.tone(990, 0.12, { type: 'square', vol: 0.05, at: 0.06 }); }
  tick() { this.tone(1300, 0.025, { type: 'square', vol: 0.022 }); }
  drain() { this.tone(160, 0.12, { type: 'triangle', vol: 0.04, slide: 0.6 }); }
  chainLost() { this.tone(392, 0.4, { type: 'triangle', vol: 0.07 }); this.tone(294, 0.45, { type: 'triangle', vol: 0.07, at: 0.14 }); }
  bloom() { [0, 2, 4, 5, 7, 9, 11, 12].forEach((s, i) => this.strike(880 * Math.pow(2, s / 12), 0.07, i * 0.07, 0.6)); }
  reach() { [0, 0.15, 0.3, 0.45].forEach((at, i) => this.tone(i % 2 ? 660 : 880, 0.13, { type: 'sawtooth', vol: 0.045, at })); }
  jackpot() { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.22, { type: 'square', vol: 0.055, at: i * 0.11 })); }
  hotStart() { this.tone(98, 1.4, { type: 'sine', vol: 0.12 }); [523, 659, 784, 1046].forEach((f, i) => this.strike(f, 0.08, 0.1 + i * 0.12, 0.8)); }
  hotEnd() { this.strike(784, 0.06, 0, 0.6); this.strike(587, 0.06, 0.18, 0.7); }
  close() { try { this.ctx?.close()?.catch(() => {}); } catch (e) { /* already closed */ } }
}

const RULES = `
  <h3>Golden Dragon &middot; how this board works</h3>
  <p>Hold to shoot (or hold Space). Drag up or down, or use the arrow keys, to turn the handle: soft for the left tulip, the middle for the dragon's jaws, firm for the right tulip. Past the red line the ball goes round into the right chute.</p>
  <p><b class="t">Tulips</b>: catch one and the other two open. Land in an open one before they fold and the chain grows, each link paying more. Five links is full bloom.</p>
  <p><b class="g">Start pocket</b>: the jaws snap open every few seconds. A ball through spins the drum.</p>
  <p><b class="g">Lamp</b>: the pocket under it pays ${PAY.lampX} times over.</p>
  <p><b class="r">Jackpot</b>: ${PAY.jackpot} balls, the attacker opens for right shots, and the drum runs hot for ${HOT_SPINS} spins.</p>
  <p><small>This is one machine from <b>Kugishi: Yakuza Tycoon</b>. In the full game you own the parlor, and you set the nails. Coming soon to Steam and itch.io.</small></p>
  <button type="button" class="btn small" data-pk="rules">Got it</button>`;

export function openPachinko({ host, sound = false, onJackpot = () => null, onFeverEnd = () => {}, onClose = () => {} }) {
  const ac = new AbortController();
  const on = (el, ev, fn, opt = {}) => el.addEventListener(ev, fn, { ...opt, signal: ac.signal });
  const touch = matchMedia('(pointer: coarse)').matches;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = document.createElement('div');
  el.className = 'pk';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Golden Dragon pachinko machine. Hold to shoot balls, slide up or down to turn the handle. Escape to leave.');
  el.innerHTML = `<style>${css}</style>
    <canvas aria-hidden="true"></canvas>
    <div class="pk-top">
      <div><button type="button" class="btn small" data-pk="close">&larr; Back to the floor</button></div>
      <div><button type="button" class="btn small ghost" data-pk="rules" aria-expanded="false">How this board works</button>
      <button type="button" class="btn small ghost" data-pk="sound" aria-pressed="false">&#128263; Sound off</button></div>
    </div>
    <div class="pk-help">${touch ? 'Hold to shoot &middot; slide up or down to turn the handle' : 'Hold the mouse or Space to shoot &middot; drag, wheel or &uarr;&darr; to turn the handle &middot; Esc to leave'}</div>
    <div class="pk-rules" hidden role="dialog" aria-label="How this board works">${RULES}</div>
    <div class="pk-buy" hidden><p>Out of balls.</p><p><small>The attendant tops up your tray. It&rsquo;s on the house.</small></p><button type="button" class="btn small" data-pk="buy">Another 250 balls</button></div>
    <div class="pk-toast" hidden role="status"></div>`;
  host.appendChild(el);
  const cv = el.querySelector('canvas'), g = cv.getContext('2d');
  const help = el.querySelector('.pk-help'), buyEl = el.querySelector('.pk-buy'), toastEl = el.querySelector('.pk-toast');
  const soundBtn = el.querySelector('[data-pk="sound"]'), rulesEl = el.querySelector('.pk-rules'), rulesBtn = el.querySelector('.pk-top [data-pk="rules"]');
  setTimeout(() => help.classList.add('fade'), 9000);

  const m = createMachine();
  try { const p = parseFloat(localStorage.getItem('dragon-power')); if (p >= 0 && p <= 1) m.power = p; } catch (e) { /* fine */ }
  const audio = new ParlorAudio();
  const setSound = v => {
    if (v) audio.enable(); else audio.disable();
    soundBtn.setAttribute('aria-pressed', String(audio.on));
    soundBtn.innerHTML = audio.on ? '&#128266; Sound on' : '&#128263; Sound off';
  };
  if (sound) setSound(true);
  const setRules = show => {
    rulesEl.hidden = !show; rulesBtn.setAttribute('aria-expanded', String(show));
    if (show) { holding = keyHold = false; sync(); }
  };

  /* ---- Layout ---- */
  let scale = 1, ox = 0, oy = 0, dpr = 1;
  const staticLayer = document.createElement('canvas'), sg = staticLayer.getContext('2d');
  const ballSprite = document.createElement('canvas');
  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    const w = el.clientWidth, h = el.clientHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const top = w < 560 ? 104 : 60, bottom = 16, side = 12;
    scale = Math.min((w - side * 2) / W, (h - top - bottom) / H);
    ox = (w - W * scale) / 2; oy = top + Math.max(0, (h - top - bottom - H * scale) / 2);
    paintStatic();
    paintBall();
    resetPile();
  }
  document.fonts?.ready.then(() => { if (!closed) paintStatic(); });

  function paintBall() {
    const s = Math.ceil((BALL_R * 2 + 6) * scale * dpr);
    ballSprite.width = ballSprite.height = s;
    const b = ballSprite.getContext('2d');
    b.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    chromeBall(b, BALL_R + 2, BALL_R + 2, BALL_R);
  }
  const drawBall = (c, x, y) => c.drawImage(ballSprite, x - BALL_R - 2, y - BALL_R - 2, BALL_R * 2 + 6, BALL_R * 2 + 6);

  /* The board's painting (the game's BoardPainter, for the Kin'un art): a sky gradient, a gold sunburst,
     ringed clouds and a soft vignette. Painted once into its own canvas. */
  const artLayer = document.createElement('canvas');
  function paintArt() {
    const S = 512; artLayer.width = artLayer.height = S;
    const c = artLayer.getContext('2d');
    const sky = c.createLinearGradient(0, 0, 0, S);
    sky.addColorStop(0, rgb(ART.skyTop)); sky.addColorStop(1, rgb(ART.skyBottom));
    c.fillStyle = sky; c.fillRect(0, 0, S, S);
    // Sunburst: sixteen rays from a point a third of the way down, fading with distance.
    const cx = 0.5 * S, cy = 0.34 * S;
    for (let k = 0; k < 16; k++) {
      const a0 = k * 22.5 * DEG, a1 = a0 + 11.25 * DEG, R = 1.2 * S;
      const gr = c.createRadialGradient(cx, cy, 0, cx, cy, R);
      gr.addColorStop(0, rgb(ART.motif, 0.22)); gr.addColorStop(1, rgb(ART.motif, 0));
      c.fillStyle = gr; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R, a0, a1); c.closePath(); c.fill();
    }
    // Clouds: three rings each with a curl, from the art's own seed.
    let seed = ART.seed; const R = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const ring = (u, v, r) => {
      c.strokeStyle = rgb(ART.motif, 0.55); c.lineWidth = 2.4; c.beginPath(); c.arc(u * S, v * S, r * S, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = rgb(ART.motif, 0.45); c.lineWidth = 2; c.beginPath(); c.arc(u * S, v * S, r * S * 0.45, Math.PI, Math.PI * 2); c.stroke();
    };
    for (let i = 0; i < 6; i++) {
      const u = 0.12 + R() * 0.76, v = 0.12 + R() * 0.45, s = 0.035 + R() * 0.02;
      ring(u, v, s); ring(u + s * 1.3, v + s * 0.25, s * 0.8); ring(u - s * 1.2, v + s * 0.35, s * 0.7);
    }
    const vg = c.createRadialGradient(S / 2, S / 2, 0.42 * S, S / 2, S / 2, 0.42 * S + S / 1.6);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,1)');
    c.fillStyle = vg; c.fillRect(0, 0, S, S);
  }
  paintArt();

  // The bulbs sit in the bezel, all the way round the glass (clockwise from the top left).
  const bulbs = (() => {
    const list = [], x0 = BEZEL * 0.5, x1 = W - BEZEL * 0.5, y0 = GY - BEZEL * 0.5, y1 = GY + GH + BEZEL * 0.25;
    const edge = (ax, ay, bx, by) => { const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 23)); for (let i = 0; i < n; i++) list.push([ax + (bx - ax) * i / n, ay + (by - ay) * i / n]); };
    edge(x0, y0, x1, y0); edge(x1, y0, x1, y1); edge(x1, y1, x0, y1); edge(x0, y1, x0, y0);
    return list;
  })();

  /* Everything that never moves, painted once per resize: the cabinet body, then the glass. */
  function paintStatic() {
    staticLayer.width = cv.width; staticLayer.height = cv.height;
    const c = sg;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, staticLayer.width, staticLayer.height);
    c.setTransform(scale * dpr, 0, 0, scale * dpr, ox * dpr, oy * dpr);
    const glassBottom = GY + GH;
    // Body: black lacquer, a gold line round it.
    c.save(); c.shadowColor = 'rgba(0,0,0,0.7)'; c.shadowBlur = 30; c.shadowOffsetY = 12;
    c.fillStyle = rgb(LACQUER); rr(c, 0, 0, W, H, 14); c.fill(); c.restore();
    c.strokeStyle = rgb(GOLD_DARK); c.lineWidth = 3; rr(c, 1.5, 1.5, W - 3, H - 3, 13); c.stroke();
    // Marquee plate.
    c.fillStyle = rgb([0.05, 0.02, 0.04]); rr(c, BEZEL, 4, W - 2 * BEZEL, MARQUEE_H - 6, 8); c.fill();
    c.strokeStyle = rgb(GOLD); c.lineWidth = 2; c.stroke();
    // Gold trim round the glass.
    rr(c, BEZEL - 3, GY - 3, GW + 6, GH + 6, 4); c.stroke();
    // The upper tray: a chrome lip over a dark trough.
    const ty0 = glassBottom + 8, ty1 = CAB_H - 10;
    c.fillStyle = rgb([0.55, 0.56, 0.62]); rr(c, BEZEL - 2, ty0, W - 2 * BEZEL + 4, ty1 - ty0, 12); c.fill();
    c.fillStyle = rgb([0.12, 0.12, 0.15]); rr(c, BEZEL + 3, ty0 + 5, W - 2 * BEZEL - 6, ty1 - ty0 - 9, 9); c.fill();
    c.fillStyle = rgb([0.2, 0.2, 0.25]); rr(c, BEZEL + 3, ty1 - 16, W - 2 * BEZEL - 6, 12, 6); c.fill();
    line(c, BEZEL + 10, ty0 + 1.5, W - BEZEL - 10, ty0 + 1.5, 'rgba(235,237,247,0.8)', 1.5);
    // The lower panel: a status plate, the ball counter, and the handle's plate.
    c.fillStyle = rgb([0.05, 0.02, 0.04]); rr(c, BEZEL, CAB_H + 2, 300, 40, 8); c.fill();
    c.strokeStyle = rgb(GOLD, 0.7); c.lineWidth = 1.5; c.stroke();
    rr(c, BEZEL, CAB_H + 52, 300, 62, 8); c.fillStyle = rgb([0.05, 0.02, 0.04]); c.fill(); c.stroke();
    c.fillStyle = rgb(mix(LACQUER, BLACK, 0.35)); circle(c, HANDLE.x, HANDLE.y, 56);
    c.strokeStyle = rgb(GOLD); c.lineWidth = 2; c.beginPath(); c.arc(HANDLE.x, HANDLE.y, 56, 0, Math.PI * 2); c.stroke();

    // ---- the glass ----
    c.save(); c.translate(GX, GY);
    c.save(); c.beginPath(); c.rect(0, 0, GW, GH); c.clip();
    c.drawImage(artLayer, 0, 0, GW, GH);
    // Glass over the painting: a light tint so balls and pins stay readable, darker towards the edges.
    c.fillStyle = 'rgba(0,0,0,0.16)'; c.fillRect(0, 0, GW, GH);
    for (let i = 0; i < 4; i++) {
      const e = 8 + i * 10;
      c.strokeStyle = 'rgba(0,0,0,0.07)'; c.lineWidth = 12;
      c.beginPath(); c.moveTo(e, ARCH.y); c.lineTo(e, GH - e); c.lineTo(GW - e, GH - e); c.lineTo(GW - e, ARCH.y); c.stroke();
    }
    // The cabinet's corners outside the arch: lacquer with a gold pinstripe and brass rivets.
    c.fillStyle = rgb(mix(ART.frame, LACQUER, 0.75));
    c.beginPath(); c.moveTo(0, 0); c.lineTo(0, ARCH.y); c.arc(ARCH.x, ARCH.y, ARCH_R, Math.PI, Math.PI * 1.5); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(GW, 0); c.lineTo(GW / 2, 0); c.arc(ARCH.x, ARCH.y, ARCH_R, Math.PI * 1.5, Math.PI * 2); c.lineTo(GW, ARCH.y); c.closePath(); c.fill();
    c.strokeStyle = rgb(GOLD, 0.8); c.lineWidth = 1.5; c.beginPath(); c.arc(ARCH.x, ARCH.y, ARCH_R + 5, Math.PI, Math.PI * 2); c.stroke();
    for (const [x, y] of [[14, 14], [GW - 14, 14], [14, 70], [GW - 14, 70], [70, 14], [GW - 70, 14]]) brassPin(c, x, y, 3, GOLD);
    // The nails.
    for (const p of m.layout.pins) brassPin(c, p.x, p.y, PIN_R, ART.pin);
    c.restore();
    c.restore();
  }
  const HANDLE = { x: W - BEZEL - 70, y: CAB_H + 60 };

  /* ---- Effects (show only: nothing here touches the physics or the pays) ---- */
  const pops = [], sparks = [], glints = [], flood = [];
  let flash = 0, flashColor = LAMP, shakeAmp = 0, shakeLeft = 0, shakeLen = 0, burst = 0, burstColor = LAMP, floodPending = 0, floodClock = 0;
  const doFlash = (color, a) => { flashColor = color; flash = Math.max(flash, a); };
  const doShake = (amp, seconds = 0.2) => { if (reduceMotion) return; amp *= 0.8; if (amp < shakeAmp * (shakeLen > 0 ? shakeLeft / shakeLen : 0)) return; shakeAmp = amp; shakeLeft = shakeLen = seconds; };
  const starburst = (color, s) => { burstColor = color; burst = Math.max(burst, s); };
  function pop(text, x, y, color, size = 20, life = 0.9, rise = 34) {
    if (pops.length >= 10) pops.shift();
    pops.push({ text, x, y, color, size, life, age: 0, rise });
  }
  function sparksAt(x, y, color, n, speed) {
    for (let i = 0; i < n && sparks.length < 400; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.35 + Math.random() * 0.65), life = 0.35 + Math.random() * 0.4;
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.25, life, max: life, color, g: 520, size: 1.6 + Math.random() * 1.2 });
    }
  }
  function confetti(x, y, n) {
    const cols = [LAMP, NEON_PINK, WHITE, RED, [0.4, 0.85, 1], [0.5, 0.95, 0.55]];
    for (let i = 0; i < n && sparks.length < 500; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, v = 140 + Math.random() * 320, life = 1.2 + Math.random();
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, color: cols[i % cols.length], g: 260, flake: true, spin: Math.random() * 6, size: 3 + Math.random() * 2.5 });
    }
  }
  const later = [];
  const after = (s, fn) => later.push({ t: s, fn });
  function aftershocks(color, count, still) {
    for (let k = 1; k <= count; k++) after(k * 0.45, () => { if (still()) { starburst(color, 0.6); doShake(3, 0.2); audio.ping(4000); } });
  }

  /* ---- Narration: one line on what just happened, and one on what the board is doing ---- */
  let line1 = '', lineAge = 0;
  const say = s => { line1 = s; lineAge = 0; };
  function modeLine() {
    if (m.fever()) return { text: `Attacker open  ·  shoot right  ·  ${Math.max(0, m.attackerUntil - m.clock).toFixed(1)}s`, color: rgb(LAMP) };
    if (m.fullBloom()) return { text: `Full bloom  ·  ${Math.max(0, m.bloomUntil - m.clock).toFixed(1)}s`, color: '#ff7a94' };
    const chain = m.chain > 0 ? `Chain ${m.chain} of ${CHAIN_MAX}  ·  ${m.chainLeft().toFixed(1)}s to land the next` : 'Tulips shut. Catch one to wake the others.';
    return m.hot() ? { text: `Hot drum  ·  ${m.hotSpins} spins left     ${chain}`, color: '#ff8a7a' } : { text: chain, color: '#f6ead0' };
  }

  /* ---- Drawing: the cabinet's lights ---- */
  let marqueeText = '', bannerPop = 0, party = 0;
  function drawCabinetLights(c, t) {
    const fever = m.fever(), reach = m.inReach(), open = m.attackerOpen();
    const bloom = !fever && !reach && m.fullBloom(), hot = !fever && !reach && !bloom && m.hot();
    // The glow behind the cabinet: wide faint strokes.
    const halo = fever ? hsv((t * 0.5) % 1, 0.7, 1) : reach || hot ? RED : open ? LAMP : NEON_PINK;
    const pulse = fever ? 1.6 : bloom ? 1.4 : hot ? 1.1 + 0.3 * Math.sin(t * 5) : 0.8 + 0.2 * Math.sin(t * 1.3);
    for (let i = 0; i < 4; i++) {
      const e = 6 + i * 9;
      c.strokeStyle = rgb(halo, (0.07 - i * 0.014) * pulse); c.lineWidth = 12;
      rr(c, -e, -e, W + 2 * e, H + 2 * e, 18 + e); c.stroke();
    }
    // Bulbs: how many are lit, how fast they run and what colour all say what the glass is doing.
    const n = bulbs.length, speed = fever ? 26 : bloom ? 22 : hot ? 16 : open ? 14 : 5, step = fever || bloom || hot ? 2 : 3;
    const head = Math.floor(t * speed), blinkOn = (t * 8) % 1 < 0.5;
    for (let i = 0; i < n; i++) {
      let lit, col;
      if (reach) { lit = true; col = ((i & 1) === 0) === blinkOn ? RED : LAMP; }
      else if (fever) { lit = (i + head) % step === 0 || blinkOn; col = hsv((i / n + t * 0.7) % 1, 0.75, 1); }
      else if (bloom) { lit = (i + head) % step === 0; col = (i & 1) === 0 ? NEON_PINK : WHITE; }
      else if (hot) { lit = (i + head) % step === 0; col = (i + head) % 4 === 0 ? LAMP : RED; }
      else { lit = (i + head) % step === 0; col = open ? LAMP : WARM; }
      const [x, y] = bulbs[i];
      c.fillStyle = rgb([0.25, 0.18, 0.1]); circle(c, x, y, 4.8);
      if (lit) {
        c.fillStyle = rgb(col, 0.22); circle(c, x, y, 9.4);
        c.fillStyle = rgb(col); circle(c, x, y, 3.6);
        c.fillStyle = 'rgba(255,255,255,0.85)'; circle(c, x - 1, y - 1, 1.44);
      } else { c.fillStyle = rgb([0.45, 0.36, 0.25]); circle(c, x, y, 3.06); }
    }
    // The marquee: the machine's name in neon, taken over by whatever the glass is doing.
    let text = 'GOLDEN DRAGON', col = open ? LAMP : NEON_PINK;
    if (fever) { text = (t * 2.5) % 1 < 0.5 ? '大当り' : 'FEVER'; col = hsv((t * 0.8) % 1, 0.8, 1); }
    else if (reach) { text = 'リーチ!'; col = (t * 6) % 1 < 0.5 ? RED : LAMP; }
    else if (bloom) { text = (t * 2.5) % 1 < 0.5 ? '満開' : 'FULL BLOOM'; col = mix(NEON_PINK, WHITE, 0.5 + 0.5 * Math.sin(t * 10)); }
    else if (hot) { text = (t * 0.8) % 1 < 0.5 ? '確変' : `HOT  ${m.hotSpins}`; col = mix(RED, LAMP, 0.3 + 0.3 * Math.sin(t * 5)); }
    marqueeText = text;
    c.save();
    c.font = `22px ${DISPLAY}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = rgb(col); c.shadowBlur = 8 * scale * dpr;
    c.fillStyle = rgb(mix(col, WHITE, 0.55));
    c.fillText(text, W / 2, MARQUEE_H / 2 + 2); c.fillText(text, W / 2, MARQUEE_H / 2 + 2);
    c.restore();
  }

  /* ---- Drawing: the glass ---- */
  function neonNow(t) {
    if (m.fever()) return hsv((m.clock * 0.6) % 1, 0.75, 1);
    if (m.inReach()) return (m.clock * 8) % 1 < 0.5 ? RED : LAMP;
    if (m.fullBloom()) return mix(TULIP_PINK, WHITE, 0.5 + 0.5 * Math.sin(m.clock * 10));
    if (m.hot()) return mix(HOT_RED, LAMP, 0.25 + 0.25 * Math.sin(m.clock * 5));
    return m.attackerOpen() ? LAMP : NEON_PINK;
  }

  function drawBurst(c) {
    if (burst <= 0.01) return;
    const oxb = GW / 2, oyb = DRUM.y + DRUM.h / 2, rot = performance.now() / 5000;
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 16; i++) {
      const a = rot + i * Math.PI / 8, w = 0.075;
      const gr = c.createRadialGradient(oxb, oyb, 20, oxb, oyb, 700);
      gr.addColorStop(0, rgb(burstColor, Math.min(0.5, burst * 0.3))); gr.addColorStop(1, rgb(burstColor, 0));
      c.fillStyle = gr;
      c.beginPath(); c.moveTo(oxb, oyb); c.lineTo(oxb + Math.cos(a - w) * 700, oyb + Math.sin(a - w) * 700); c.lineTo(oxb + Math.cos(a + w) * 700, oyb + Math.sin(a + w) * 700); c.fill();
    }
    c.restore();
  }

  let tulipOpen = 0;
  function drawPockets(c, t, open) {
    const bottom = GH - 6;
    for (const pk of m.pockets) {
      let col = hex(pk.color);
      const attacker = pk.openBonus > 0, lit = pk.kind !== 'out';
      if (attacker && open) col = mix(col, LAMP, 0.25 + 0.25 * Math.sin(m.clock * 14));
      // Glow rising off a paying pocket, flaring when a ball drops in.
      if (lit) {
        const glow = 0.55 + pk.flash * 1.6 + (attacker && open ? 0.6 : 0);
        for (let i = 0; i < 4; i++) { c.fillStyle = rgb(col, Math.min(1, 0.06 * glow)); c.fillRect(pk.x0 + 2, POCKET_TOP - 10 - i * 9, pk.x1 - pk.x0 - 4, 10 + i * 9); }
      }
      // The cup: a deep body and a bright lip, so it reads as a hole rather than a stripe.
      c.fillStyle = rgb(mix(col, BLACK, 0.45), 0.92); c.fillRect(pk.x0, POCKET_TOP, pk.x1 - pk.x0, bottom - POCKET_TOP);
      c.fillStyle = rgb(mix(col, WHITE, Math.min(1, pk.flash * 0.6)), 0.95); c.fillRect(pk.x0, POCKET_TOP, pk.x1 - pk.x0, 12);
      if (lit) neonLine(c, pk.x0 + 3, POCKET_TOP, pk.x1 - 3, POCKET_TOP, mix(col, WHITE, 0.2), 0.6 + pk.flash);
      if (attacker && open) { // the attacker's countdown: a bar along its top edge
        c.fillStyle = rgb(LAMP); c.fillRect(pk.x0, POCKET_TOP - 4, (pk.x1 - pk.x0) * Math.max(0, m.attackerUntil - m.clock) / FEVER_SECONDS, 4);
      }
      if (attacker) drawAttackerTulip(c, pk, col);
      // Chrome divider.
      line(c, pk.x0, POCKET_TOP - 6, pk.x0, bottom, rgb([0.3, 0.31, 0.36]), 4);
      line(c, pk.x0 - 0.8, POCKET_TOP - 6, pk.x0 - 0.8, bottom, rgb(STEEL), 1.4);
      c.fillStyle = pk.kind === 'out' ? 'rgba(255,255,255,0.75)' : '#fff'; c.font = `700 13px ${TEXT}`; c.textAlign = 'center'; c.textBaseline = 'top';
      c.fillText(pk.label, (pk.x0 + pk.x1) / 2, POCKET_TOP + 30);
    }
  }
  /* The tulip on the attacker: two petals on its edges that fold shut, and spread wide while it's open. */
  function drawAttackerTulip(c, pk, col) {
    const len = Math.max(12, Math.min(26, (pk.x1 - pk.x0) * 0.42)), lean = lerp(28, -38, tulipOpen) * DEG, pet = mix(col, WHITE, 0.15);
    for (const side of [-1, 1]) {
      const rx = side < 0 ? pk.x0 + 2 : pk.x1 - 2, ry = POCKET_TOP + 2;
      const dx = -side * Math.sin(lean), dy = -Math.cos(lean), axx = -dy, axy = dx;
      const P = (along, across) => [rx + dx * len * along + axx * across, ry + dy * len * along + axy * across];
      c.fillStyle = rgb(mix(pet, BLACK, 0.35)); petal(c, P(0, -3), P(0.55, -8), P(1, 0), P(0.55, 8), P(0, 3));
      c.fillStyle = rgb(pet); petal(c, P(0, -1.5), P(0.55, -5.5), P(1 - 2 / len, 0), P(0.55, 5.5), P(0, 1.5));
      c.fillStyle = 'rgba(255,255,255,0.6)'; const h = P(0.55 - 3 / len, -1.5); circle(c, h[0], h[1], 1.6);
    }
  }

  /* The roving lamp: a bulb in the face of each pocket it visits; the lit one floods its pocket with light. */
  function drawPocketLamps(c) {
    const bottom = GH - 6;
    m.pockets.forEach((pk, i) => {
      if (!pk.lamp) return;
      const lit = m.isLit(i), cx = (pk.x0 + pk.x1) / 2;
      if (lit) {
        const pulse = 0.5 + 0.5 * Math.sin(m.clock * 8);
        c.fillStyle = rgb(LAMP, 0.22 + 0.14 * pulse); c.fillRect(pk.x0 + 2, POCKET_TOP, pk.x1 - pk.x0 - 4, bottom - POCKET_TOP);
        for (let k = 0; k < 3; k++) { c.fillStyle = rgb(LAMP, 0.1 + 0.05 * pulse); c.fillRect(pk.x0 + 2, POCKET_TOP - 16 - k * 14, pk.x1 - pk.x0 - 4, 16 + k * 14); }
        neonLine(c, pk.x0 + 3, POCKET_TOP, pk.x1 - 3, POCKET_TOP, LAMP, 1.2);
        // The whole pocket is outlined in light, so the live one can't be missed.
        neonLine(c, pk.x0 + 2, POCKET_TOP, pk.x0 + 2, bottom, LAMP, 0.7 + 0.4 * pulse);
        neonLine(c, pk.x1 - 2, POCKET_TOP, pk.x1 - 2, bottom, LAMP, 0.7 + 0.4 * pulse);
        // Two chevrons bobbing over it, pointing in, and the tag that says what it's worth.
        const y = POCKET_TOP - 44 + 4 * Math.sin(m.clock * 6);
        c.strokeStyle = rgb(LAMP); c.lineWidth = 3;
        for (let k = 0; k < 2; k++) { c.beginPath(); c.moveTo(cx - 7, y + k * 8 - 6); c.lineTo(cx, y + k * 8); c.lineTo(cx + 7, y + k * 8 - 6); c.stroke(); }
        c.font = `16px ${DISPLAY}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineWidth = 4; c.strokeStyle = 'rgba(30,8,4,0.9)';
        c.strokeText(`×${PAY.lampX}`, cx, y - 12); c.fillStyle = rgb(LAMP); c.fillText(`×${PAY.lampX}`, cx, y - 12);
      }
      bulb(c, cx, GH - 18, 5.2, LAMP, lit, 1 + 0.4 * Math.sin(m.clock * 8));
    });
  }

  /* The chain: five jewels on a brass plate, and a bar under it running down to when the tulips fold. */
  const CHAIN_PLATE = { x: GW / 2, y: 208 };
  function drawChainPlate(c) {
    const o = CHAIN_PLATE, lit = m.chainNow(), bloom = m.fullBloom();
    line(c, o.x - 40, o.y, o.x + 40, o.y, rgb(mix(GOLD, BLACK, 0.45)), 20, 'round');
    line(c, o.x - 40, o.y, o.x + 40, o.y, rgb(LACQUER), 15, 'round');
    for (let i = 0; i < CHAIN_MAX; i++) {
      const onNow = i < lit && (!bloom || (((m.clock * 5 - i * 0.18) % 1) + 1) % 1 < 0.7);
      bulb(c, o.x + (i - 2) * 18, o.y, 4.6, CHAIN_COLORS[i], onNow, i === lit - 1 ? 1.5 : 1);
    }
    const frac = bloom ? (m.bloomUntil - m.clock) / FULL_BLOOM_SECONDS : m.chainLeft() / CHAIN_SECONDS;
    if (frac > 0) {
      line(c, o.x - 36, o.y + 15, o.x + 36, o.y + 15, 'rgba(0,0,0,0.55)', 5, 'round');
      // Running out: the bar goes red and blinks.
      const bar = bloom ? TULIP_PINK : frac > 0.3 ? LAMP : (m.clock * 6) % 1 < 0.5 ? HOT_RED : LAMP;
      line(c, o.x - 36, o.y + 15, o.x - 36 + 72 * frac, o.y + 15, rgb(bar), 3, 'round');
    }
  }

  /* Kakuhen: three red bulbs either side of the drum, one for each hot spin left. */
  function drawHotLamps(c) {
    const glow = 1 + 0.35 * Math.sin(m.clock * 8);
    for (let i = 0; i < HOT_SPINS; i++) bulb(c, GW / 2 + (i % 2 === 0 ? -1 : 1) * (DRUM.w / 2 + 16), 96 + Math.floor(i / 2) * 16, 4.2, HOT_RED, i < m.hotSpins, glow);
  }

  let startFlash = 0;
  function drawChuckers(c, open) {
    for (const ch of m.layout.chuckers) {
      const fl = startFlash > 0, col = fl ? WHITE : LAMP, glow = fl ? 1.6 : open ? 0.9 : 0.45 + 0.15 * Math.sin(m.clock * 3);
      const path = () => { c.beginPath(); c.moveTo(ch.x - POST_GAP, ch.y); c.lineTo(ch.x - 6, ch.y + 12); c.lineTo(ch.x + 6, ch.y + 12); c.lineTo(ch.x + POST_GAP, ch.y); c.stroke(); };
      for (const w of [12, 7]) { c.strokeStyle = rgb(LAMP, Math.min(1, (w > 10 ? 0.12 : 0.25) * glow)); c.lineWidth = w; path(); }
      c.strokeStyle = rgb(col); c.lineWidth = 3; path();
      brassPin(c, ch.x - POST_GAP, ch.y, PIN_R + 1, col); brassPin(c, ch.x + POST_GAP, ch.y, PIN_R + 1, col);
    }
  }

  /* The start pocket's jaws: brass wings, dull when shut, lit from inside when they swing open. */
  function drawJaws(c) {
    for (const ch of m.layout.chuckers) {
      const jo = m.jawOpen, brass = mix(DULL_BRASS, GOLD, jo), tipL = m.jawTip(ch, -1), tipR = m.jawTip(ch, 1);
      if (jo > 0.05) {
        // Lit means live: a halo round the mouth and lamplight pouring into the funnel.
        const glow = m.hot() ? HOT_RED : LAMP, beat = 0.8 + 0.2 * Math.sin(m.clock * 9);
        c.fillStyle = rgb(glow, 0.13 * beat * jo); circle(c, ch.x, ch.y - 8, 40);
        c.fillStyle = rgb(glow, 0.18 * beat * jo); circle(c, ch.x, ch.y - 6, 24);
        c.fillStyle = rgb(glow, (0.3 + 0.1 * Math.sin(m.clock * 9)) * jo);
        c.beginPath(); c.moveTo(tipL.x, tipL.y); c.lineTo(tipR.x, tipR.y); c.lineTo(ch.x + POST_GAP, ch.y); c.lineTo(ch.x - POST_GAP, ch.y); c.closePath(); c.fill();
      }
      for (const side of [-1, 1]) {
        const px = ch.x + side * POST_GAP, py = ch.y, tip = side < 0 ? tipL : tipR;
        line(c, px, py, tip.x, tip.y, rgb(mix(brass, BLACK, 0.55)), 6.4, 'round');
        line(c, px, py, tip.x, tip.y, rgb(brass), 4, 'round');
        line(c, lerp(px, tip.x, 0.2), lerp(py, tip.y, 0.2), lerp(px, tip.x, 0.8), lerp(py, tip.y, 0.8), rgb(mix(brass, WHITE, 0.2 + 0.5 * jo)), 1.2, 'round');
        // The tips: dark red glass when shut, burning when open.
        if (jo > 0.05) { c.fillStyle = rgb(LAMP, 0.3 * jo); circle(c, tip.x, tip.y, 7); }
        c.fillStyle = rgb(mix([0.42, 0.07, 0.07], mix(LAMP, WHITE, 0.5 + 0.5 * Math.sin(m.clock * 9)), jo)); circle(c, tip.x, tip.y, 3.2);
        c.fillStyle = `rgba(255,255,255,${0.25 + 0.55 * jo})`; circle(c, tip.x - 0.9, tip.y - 0.9, 1);
      }
    }
  }

  /* Field tulips: enamel petals on a brass cup. Shut, dull brass and dark enamel; open, it burns from inside. */
  function drawTulips(c) {
    const bloom = m.fullBloom();
    for (const tu of m.tulips) {
      const shiver = tu.snap > 0 ? Math.sin(tu.snap * Math.PI * 3) * tu.snap * 4 : 0;
      // Drawn with a bounce: the petals fling a little past open and settle.
      const s1 = tu.spread - 1, sprung = tu.spread <= 0 ? 0 : 1 + 3.4 * s1 * s1 * s1 + 2.4 * s1 * s1;
      const half = TULIP_SHUT_HALF + (TULIP_OPEN_HALF - TULIP_SHUT_HALF) * sprung + shiver;
      const live = clamp01(tu.spread), enamel = mix(mix(TULIP_DULL, TULIP_PINK, live), WHITE, Math.min(1, tu.flash * 0.7));
      const x = tu.x, y = tu.y;
      if (live > 0.05) {
        const pulse = (0.75 + 0.25 * Math.sin(m.clock * 7)) * live + tu.flash;
        c.fillStyle = rgb(TULIP_PINK, Math.min(1, 0.16 * pulse)); circle(c, x, y - 6, 34);
        c.fillStyle = rgb(LAMP, Math.min(1, 0.22 * pulse)); circle(c, x, y - 6, 21);
        c.fillStyle = rgb(mix(LAMP, TULIP_PINK, 0.3), Math.min(1, 0.18 * pulse)); circle(c, x, y - 6, 10);
        // The countdown: a ring that drains with the time left to land in it.
        const frac = bloom ? (m.bloomUntil - m.clock) / FULL_BLOOM_SECONDS : m.chainLeft() / CHAIN_SECONDS;
        if (frac > 0) {
          const late = !bloom && frac < 0.3;
          c.lineWidth = 3; c.strokeStyle = `rgba(0,0,0,${0.35 * live})`; c.beginPath(); c.arc(x, y - 6, 28, 0, Math.PI * 2); c.stroke();
          c.strokeStyle = rgb(late ? ((m.clock * 6) % 1 < 0.5 ? HOT_RED : LAMP) : bloom ? TULIP_PINK : LAMP, live); c.lineCap = 'round';
          c.beginPath(); c.arc(x, y - 6, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp01(frac)); c.stroke(); c.lineCap = 'butt';
        }
      }
      for (const side of [-1, 1]) {
        const rx = x + side * 8, ry = y + 6, tx = x + side * half, ty = y - 16;
        const len = Math.max(1, Math.hypot(tx - rx, ty - ry)), dx = (tx - rx) / len, dy = (ty - ry) / len, ax = -dy, ay = dx;
        const P = (along, across) => [rx + dx * along + ax * across, ry + dy * along + ay * across];
        c.fillStyle = rgb(mix(enamel, BLACK, 0.42)); petal(c, P(0, -2.2), P(len * 0.55, -4.8), P(len + 1.5, 0), P(len * 0.55, 4.8), P(0, 2.2));
        c.fillStyle = rgb(enamel); petal(c, P(0, -1), P(len * 0.55, -2.9), P(len - 1, 0), P(len * 0.55, 2.9), P(0, 1));
        // A hot seam down the petal while it's live.
        if (live > 0.05) { const a = P(3, 0), b = P(len - 3, 0); line(c, a[0], a[1], b[0], b[1], rgb(mix(LAMP, WHITE, 0.4), 0.85 * live), 1.6); }
        c.fillStyle = `rgba(255,255,255,${0.2 + 0.45 * live})`; const h = P(len * 0.55 + 2, 0); circle(c, h[0], h[1], 1.3);
      }
      // The brass cup the ball drops into.
      c.fillStyle = rgb(mix(GOLD, BLACK, 0.5));
      c.beginPath(); c.moveTo(x - 11, y); c.lineTo(x - 8, y + 11); c.lineTo(x + 8, y + 11); c.lineTo(x + 11, y); c.closePath(); c.fill();
      c.fillStyle = rgb(mix(mix(DULL_BRASS, GOLD, live), WHITE, Math.min(1, tu.flash * 0.6)));
      c.beginPath(); c.moveTo(x - 9, y + 1.5); c.lineTo(x - 6.6, y + 9.2); c.lineTo(x + 6.6, y + 9.2); c.lineTo(x + 9, y + 1.5); c.closePath(); c.fill();
      line(c, x - 11, y + 0.5, x + 11, y + 0.5, rgb(mix(DULL_BRASS, mix(GOLD, WHITE, 0.6), live)), 1.4);
      // A jewel on the cup: dark red glass, lit from behind while the tulip's open.
      const lit = tu.spread > 0.5;
      c.fillStyle = lit ? rgb(mix(LAMP, WHITE, Math.min(1, tu.flash))) : rgb([0.45, 0.08, 0.08]); circle(c, x, y + 5.4, 2.5);
      c.fillStyle = `rgba(255,255,255,${lit ? 0.9 : 0.35})`; circle(c, x - 0.8, y + 4.6, 0.9);
    }
  }

  function drawWindmills(c) {
    for (const w of m.layout.windmills) {
      const a0 = w.spin * m.clock;
      for (let pass = 0; pass < 2; pass++) {
        c.strokeStyle = rgb(pass === 0 ? mix(ART.frame, BLACK, 0.55) : mix(ART.frame, WHITE, 0.35)); c.lineWidth = pass === 0 ? BLADE_R * 2 + 2 : BLADE_R * 2 - 1;
        for (let k = 0; k < 4; k++) { const a = a0 + k * Math.PI / 2; c.beginPath(); c.moveTo(w.x, w.y); c.lineTo(w.x + w.length * Math.cos(a), w.y + w.length * Math.sin(a)); c.stroke(); }
      }
      // A red glass jewel on the hub.
      brassPin(c, w.x, w.y, HUB_R + 2, GOLD);
      c.fillStyle = rgb([0.85, 0.15, 0.12]); circle(c, w.x, w.y, HUB_R - 0.5);
      c.fillStyle = rgb([1, 0.7, 0.65]); circle(c, w.x - 1.2, w.y - 1.2, 1.5);
    }
  }

  function drawChute(c, open) {
    // The right chute: lit while the attacker is open (right shots pay), dark the rest of the time.
    c.fillStyle = open ? rgb(LAMP, 0.2 + 0.1 * Math.sin(m.clock * 10)) : 'rgba(0,0,0,0.45)';
    c.fillRect(CHUTE_WALL, ARCH.y, GW - 8 - CHUTE_WALL, GH - 6 - ARCH.y);
    if (open) {
      c.strokeStyle = rgb(LAMP); c.lineWidth = 3; const cx = CHUTE_WALL + CHUTE_W / 2;
      for (let y = ARCH.y + 30 + (m.clock * 60) % 40; y < GH - 20; y += 40) { c.beginPath(); c.moveTo(cx - 7, y - 6); c.lineTo(cx, y); c.lineTo(cx + 7, y - 6); c.stroke(); }
    }
    line(c, CHUTE_WALL, ARCH.y, CHUTE_WALL, GH - 6, rgb([0.3, 0.31, 0.36]), 4);
    line(c, CHUTE_WALL - 0.8, ARCH.y, CHUTE_WALL - 0.8, GH - 6, rgb(STEEL), 1.4);
  }

  function drawRail(c) {
    // The rail round the arch: a neon tube over a chrome guide.
    c.strokeStyle = rgb([0.3, 0.31, 0.36]); c.lineWidth = 5; c.beginPath(); c.arc(ARCH.x, ARCH.y, ARCH_R + 1, Math.PI, Math.PI * 2); c.stroke();
    const col = neonNow(), strength = m.fever() ? 1.5 : 1, widths = [15, 9, 5, 2], alphas = [0.07, 0.16, 0.5, 0.95];
    for (let i = 0; i < 4; i++) {
      c.strokeStyle = i === 3 ? rgb(mix(col, WHITE, 0.6)) : rgb(col, Math.min(1, alphas[i] * strength)); c.lineWidth = widths[i];
      c.beginPath(); c.arc(ARCH.x, ARCH.y, ARCH_R, Math.PI, Math.PI * 2); c.stroke();
    }
    const radial = (ang, r0, r1, color, w) => line(c, ARCH.x + Math.cos(ang) * r0, ARCH.y + Math.sin(ang) * r0, ARCH.x + Math.cos(ang) * r1, ARCH.y + Math.sin(ang) * r1, color, w);
    // Recent shots: a tick on the rail where each left it, coloured by the pocket it fell in.
    for (const s of m.shots) radial(m.exitAngle(s.power), ARCH_R - 14, ARCH_R - 4, s.color, 3);
    // The right-shot line: past this red tick on the rail, balls go round into the chute.
    radial((EXIT_STRONG + RIGHT_EXIT) / 2, ARCH_R - 18, ARCH_R + 2, rgb([0.95, 0.3, 0.25]), 4);
    // Where a ball fired now would leave the rail (sways with the hand, creeps with the coil), and the handle's own setting.
    const marker = (ang, color, size) => {
      const dx = Math.cos(ang), dy = Math.sin(ang), bx = ARCH.x + dx * (ARCH_R + 2), by = ARCH.y + dy * (ARCH_R + 2);
      c.fillStyle = color; c.beginPath(); c.moveTo(bx - dy * size, by + dx * size); c.lineTo(bx + dy * size, by - dx * size); c.lineTo(ARCH.x + dx * (ARCH_R - 16), ARCH.y + dy * (ARCH_R - 16)); c.closePath(); c.fill();
    };
    marker(m.exitAngle(m.power), 'rgba(255,255,255,0.35)', 6);
    marker(m.exitAngle(m.shotPower()), rgb(LAMP), 9);
  }

  function drawGlints(c, dt) {
    for (let i = glints.length - 1; i >= 0; i--) {
      const gl = glints[i]; gl.life -= dt * 4.5;
      if (gl.life <= 0) { glints.splice(i, 1); continue; }
      c.fillStyle = rgb(LAMP, 0.3 * gl.life); circle(c, gl.x, gl.y, gl.r + 2 + 5 * gl.life);
      c.fillStyle = `rgba(255,255,255,${0.85 * gl.life})`; circle(c, gl.x, gl.y, gl.r * 0.85);
    }
  }

  function drawBalls(c) {
    // A comet tail: steel white normally, red-gold while the drum's hot, gold through a jackpot.
    const tail = m.fever() ? LAMP : m.hot() ? mix(HOT_RED, LAMP, 0.45) : [0.88, 0.92, 1];
    for (const b of m.balls) {
      if (b.onRail) { const q = { x: ARCH.x + RAIL_R * Math.cos(b.angle - 0.2), y: ARCH.y + RAIL_R * Math.sin(b.angle - 0.2) }; line(c, b.x, b.y, q.x, q.y, rgb(tail, 0.24), BALL_R * 1.4, 'round'); }
      else {
        let px = b.x, py = b.y; const n = b.trail.length;
        for (let k = 0; k < 4 && n - 1 - k >= 0; k++) { const q = b.trail[n - 1 - k], f = 1 - k / 4; line(c, px, py, q.x, q.y, rgb(tail, 0.24 * f), BALL_R * 1.6 * f + 1, 'round'); px = q.x; py = q.y; }
      }
      drawBall(c, b.x, b.y);
    }
  }

  /* The drum, as the game builds it: a dark window in a brass frame, three cream reels with red numbers. */
  let bannerText = '', bannerFor = 0;
  const setBanner = (s, sec) => { bannerText = s; bannerFor = sec; bannerPop = 1; };
  function drawDrum(c, t) {
    const d = DRUM, dr = m.drum, hot = dr.hot;
    let edge;
    if (party > 0) edge = hsv((m.clock * 1.5) % 1, 0.7, 1);
    else if (m.inReach()) edge = (m.clock * 8) % 1 < 0.5 ? DRUM_RED : LAMP;
    else if (m.drumSpinning()) edge = mix(hot ? DRUM_RED : DRUM_FRAME, WHITE, 0.5 + 0.5 * Math.sin(m.clock * 20));
    else edge = hot ? mix(DRUM_RED, LAMP, 0.5 + 0.5 * Math.sin(m.clock * 5)) : DRUM_FRAME;
    c.fillStyle = 'rgba(0,0,0,0.4)'; rr(c, d.x + 2, d.y + 4, d.w, d.h, 8); c.fill();
    c.fillStyle = rgb(edge); rr(c, d.x, d.y, d.w, d.h, 8); c.fill();
    c.fillStyle = rgb([0.1, 0.06, 0.04]); rr(c, d.x + 4, d.y + 4, d.w - 8, d.h - 8, 4); c.fill();
    const rw = (d.w - 8) / 3 - 4;
    for (let i = 0; i < 3; i++) {
      const rx = d.x + 4 + 2 + i * (rw + 4), ry = d.y + 4 + 3, rh = d.h - 8 - 6;
      c.fillStyle = rgb(DRUM_FACE); rr(c, rx, ry, rw, rh, 3); c.fill();
      // Shaded like a cylinder.
      const sh = c.createLinearGradient(0, ry, 0, ry + rh);
      sh.addColorStop(0, 'rgba(60,40,20,0.35)'); sh.addColorStop(0.25, 'rgba(60,40,20,0)'); sh.addColorStop(0.75, 'rgba(60,40,20,0)'); sh.addColorStop(1, 'rgba(60,40,20,0.35)');
      c.fillStyle = sh; rr(c, rx, ry, rw, rh, 3); c.fill();
      c.fillStyle = rgb(DRUM_RED); c.font = `30px ${DISPLAY}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(String(dr.shown[i]), rx + rw / 2, ry + rh / 2 + 2);
    }
    // Spins waiting: a row of lamps under the window.
    for (let i = 0; i < MAX_RESERVE; i++) { c.fillStyle = i < dr.reserve ? rgb(LAMP) : rgb([0.25, 0.22, 0.2]); circle(c, d.x + d.w / 2 - 24 + i * 16, d.y + d.h + 8, 4); if (i < dr.reserve) { c.fillStyle = rgb(LAMP, 0.25); circle(c, d.x + d.w / 2 - 24 + i * 16, d.y + d.h + 8, 8); } }
    // The banner under it punches in big and settles.
    const banner = m.inReach() ? 'REACH!' : bannerText;
    if (banner) {
      const s = 1 + 0.7 * bannerPop * bannerPop;
      c.save(); c.translate(d.x + d.w / 2, d.y + d.h + 30); c.scale(s, s);
      c.font = `22px ${DISPLAY}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.shadowColor = rgb([0.55, 0.1, 0.05]); c.shadowBlur = 6 * scale * dpr; c.shadowOffsetY = 2 * scale * dpr;
      c.fillStyle = rgb(m.inReach() ? mix(LAMP, DRUM_RED, 0.5 + 0.5 * Math.sin(m.clock * 18)) : LAMP); c.fillText(banner, 0, 0);
      c.restore();
    }
  }

  function drawFx(c, dt) {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]; s.life -= dt;
      if (s.life <= 0) { sparks.splice(i, 1); continue; }
      s.vy += s.g * dt; s.x += s.vx * dt; s.y += s.vy * dt;
      const k = s.life / s.max;
      if (s.flake) { s.spin += dt * 7; s.vx *= Math.exp(-1.2 * dt); const w = s.size * Math.abs(Math.cos(s.spin)), h = s.size * 0.7; c.fillStyle = rgb(s.color, clamp01(k * 2)); c.fillRect(s.x - w, s.y - h, w * 2, h * 2); }
      else { const tx = s.x - s.vx * 0.035, ty = s.y - s.vy * 0.035; line(c, s.x, s.y, tx, ty, rgb(s.color, 0.35 * k), s.size * 2.6); line(c, s.x, s.y, tx, ty, rgb(mix(s.color, WHITE, 0.5), k), s.size); }
    }
    // A sheen across the glass.
    c.fillStyle = 'rgba(255,255,255,0.045)';
    c.beginPath(); c.moveTo(GW * 0.08, 0); c.lineTo(GW * 0.3, 0); c.lineTo(GW * 0.02, GH * 0.42); c.lineTo(0, GH * 0.42); c.lineTo(0, GH * 0.12); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.03)';
    c.beginPath(); c.moveTo(GW * 0.36, 0); c.lineTo(GW * 0.42, 0); c.lineTo(GW * 0.06, GH * 0.5); c.lineTo(0, GH * 0.5); c.closePath(); c.fill();
    // The whole glass flashes on a jackpot, and pulses gold through the fever.
    if (flash > 0.01) { c.fillStyle = rgb(flashColor, flash * 0.55); c.fillRect(0, 0, GW, GH); }
    if (m.fever()) { c.fillStyle = rgb(LAMP, 0.04 + 0.04 * Math.sin(m.clock * 9)); c.fillRect(0, 0, GW, GH); }
    // The frame: the board's lacquer with a highlight on its inner edge.
    c.strokeStyle = rgb(mix(ART.frame, BLACK, 0.35)); c.lineWidth = 8; c.strokeRect(0, 0, GW, GH);
    c.strokeStyle = rgb(mix(ART.frame, WHITE, 0.6), 0.7); c.lineWidth = 1.5; c.strokeRect(4, 4, GW - 8, GH - 8);
    // Pop-up numbers and words: punch in, drift up, fade.
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i]; p.age += dt;
      if (p.age >= p.life) { pops.splice(i, 1); continue; }
      const k = p.age / p.life, punch = k < 0.14 ? 1.5 - (k / 0.14) * 0.5 : 1;
      c.globalAlpha = clamp01((1 - k) * 2.5);
      c.font = `${Math.round(p.size * punch)}px ${DISPLAY}`; c.lineWidth = 5; c.lineJoin = 'round'; c.strokeStyle = 'rgba(40,10,4,0.92)';
      c.strokeText(p.text, p.x, p.y - p.rise * k); c.fillStyle = rgb(p.color); c.fillText(p.text, p.x, p.y - p.rise * k);
    }
    c.globalAlpha = 1;
  }

  /* The payout flood: won balls rattle down into the upper tray. */
  function drawFlood(c, dt) {
    if (floodPending >= 1) {
      floodClock += dt * 40;
      while (floodClock >= 1 && floodPending >= 1) { floodClock -= 1; floodPending -= 1; flood.push({ x: BEZEL + 30 + Math.random() * (GW - 60), y: GY + GH - 6, vx: (Math.random() - 0.5) * 60, vy: 40 + Math.random() * 60, life: 0.9 }); }
    }
    const floor = GY + GH + TRAY_H - 14;
    for (let i = flood.length - 1; i >= 0; i--) {
      const b = flood[i]; b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.y > floor) { b.y = floor; b.vy *= -0.3; b.vx *= 0.6; b.life -= dt * 2.4; }
      if (b.life <= 0) { flood.splice(i, 1); continue; }
      c.globalAlpha = clamp01(b.life / 0.4); drawBall(c, b.x, b.y);
    }
    c.globalAlpha = 1;
  }

  function drawPanel(c, t) {
    // Balls waiting in the upper tray, as many as fit.
    const floor = GY + GH + TRAY_H - 14, shown = Math.min(m.credits, 30);
    for (let i = 0; i < shown; i++) drawBall(c, BEZEL + 16 + i * 14.6, floor);
    // Status plate.
    const ml = modeLine();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `700 13px ${TEXT}`; c.fillStyle = ml.color; c.fillText(ml.text, BEZEL + 150, CAB_H + (line1 ? 14 : 22), 284);
    if (line1) { c.font = `12px ${TEXT}`; c.fillStyle = `rgba(246,234,208,${Math.max(0.5, 1 - lineAge / 6)})`; c.fillText(line1, BEZEL + 150, CAB_H + 31, 284); }
    // The ball counter: red LEDs, and the tally beside it.
    const y0 = CAB_H + 52;
    c.textAlign = 'left'; c.fillStyle = rgb(GOLD); c.font = `700 11px ${TEXT}`; c.fillText('玉  BALLS', BEZEL + 12, y0 + 14);
    c.fillStyle = '#1a0004'; rr(c, BEZEL + 10, y0 + 24, 98, 30, 4); c.fill();
    c.font = '700 24px ui-monospace, "SF Mono", Menlo, Consolas, monospace'; c.textAlign = 'right';
    c.fillStyle = 'rgba(255,40,40,0.15)'; c.fillText('8888', BEZEL + 100, y0 + 40);
    c.save(); c.shadowColor = '#ff2a2a'; c.shadowBlur = 8 * scale * dpr; c.fillStyle = '#ff4a3a'; c.fillText(String(Math.min(9999, m.credits)).padStart(4, ' '), BEZEL + 100, y0 + 40); c.restore();
    c.textAlign = 'left'; c.font = `12px ${TEXT}`; c.fillStyle = '#f6ead0';
    c.fillText(`Won  ${m.won}`, BEZEL + 124, y0 + 16); c.fillText(`Shot  ${m.fired}`, BEZEL + 124, y0 + 32); c.fillText(`大当り  ${m.jackpots}`, BEZEL + 124, y0 + 48);
    c.textAlign = 'right'; c.fillStyle = rgb(GOLD, 0.85); c.font = `11px ${TEXT}`;
    c.fillText(`Tulip chain +${PAY.tulipOpen} and up`, BEZEL + 290, y0 + 16); c.fillText(`Lamp ×${PAY.lampX}`, BEZEL + 290, y0 + 32); c.fillText(`Jackpot ${PAY.jackpot}`, BEZEL + 290, y0 + 48);
    // The handle: a chrome knob that turns with the power, the red line marked on its dial.
    const hx = HANDLE.x, hy = HANDLE.y, a0 = -Math.PI * 1.25, span = Math.PI * 1.5, shot = m.shotPower();
    c.lineCap = 'butt';
    c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 7; c.beginPath(); c.arc(hx, hy, 45, a0, a0 + span); c.stroke();
    c.strokeStyle = rgb(LAMP); c.beginPath(); c.arc(hx, hy, 45, a0, a0 + Math.min(m.power, RIGHT_LINE) * span); c.stroke();
    if (m.power > RIGHT_LINE) { c.strokeStyle = rgb(HOT_RED); c.beginPath(); c.arc(hx, hy, 45, a0 + RIGHT_LINE * span, a0 + m.power * span); c.stroke(); }
    const radial = (ang, r0, r1, color, w) => line(c, hx + Math.cos(ang) * r0, hy + Math.sin(ang) * r0, hx + Math.cos(ang) * r1, hy + Math.sin(ang) * r1, color, w);
    radial(a0 + RIGHT_LINE * span, 38, 54, rgb([0.95, 0.3, 0.25]), 3);
    radial(a0 + shot * span, 49, 55, 'rgba(255,255,255,0.85)', 2);   // where the shot will really go: the sway and the warm coil
    const kg = c.createRadialGradient(hx - 9, hy - 11, 3, hx, hy, 32);
    kg.addColorStop(0, '#ffffff'); kg.addColorStop(0.4, '#c8d0da'); kg.addColorStop(1, '#4a525e');
    c.fillStyle = 'rgba(0,0,0,0.4)'; circle(c, hx + 2, hy + 3, 31);
    c.fillStyle = kg; circle(c, hx, hy, 30);
    c.save(); c.translate(hx, hy); c.rotate(a0 + m.power * span + Math.PI / 2);
    c.fillStyle = '#2a2e36'; rr(c, -5, -29, 10, 25, 4); c.fill();
    c.fillStyle = m.firing && m.credits > 0 ? rgb(RED) : '#8a1018'; circle(c, 0, -23, 3.5);
    c.restore();
  }

  function draw(t, dt) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    let sx = 0, sy = 0;
    if (shakeLeft > 0) { const k = shakeAmp * (shakeLeft / shakeLen); sx = (Math.random() - 0.5) * 2 * k; sy = (Math.random() - 0.5) * 2 * k * 0.6; }
    const base = [scale * dpr, 0, 0, scale * dpr, (ox + sx * scale) * dpr, (oy + sy * scale) * dpr];
    g.setTransform(...base);
    // The halo sits behind the body, the bulbs in front of it.
    g.save(); g.beginPath(); g.rect(-60, -60, W + 120, H + 120); rr2(g, 0, 0, W, H, 14); g.clip('evenodd'); drawCabinetLights(g, t); g.restore();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(staticLayer, sx * dpr * scale, sy * dpr * scale);
    g.setTransform(...base);
    g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip(); drawCabinetLights(g, t); g.restore();

    const open = m.attackerOpen();
    tulipOpen = toward(tulipOpen, open ? 1 : 0, dt * 5);
    g.save(); g.translate(GX, GY);
    g.save(); g.beginPath(); g.rect(0, 0, GW, GH); g.clip();
    drawBurst(g);
    drawPockets(g, t, open);
    drawPocketLamps(g);
    drawChainPlate(g);
    drawHotLamps(g);
    // The last ball's path, faintly: what that shot did.
    if (m.lastTrail && m.lastTrail.length > 1) {
      g.strokeStyle = 'rgba(255,255,255,0.2)'; g.lineWidth = 2; g.beginPath(); g.moveTo(m.lastTrail[0].x, m.lastTrail[0].y);
      for (const q of m.lastTrail) g.lineTo(q.x, q.y); g.stroke();
    }
    drawChuckers(g, open);
    drawJaws(g);
    drawTulips(g);
    drawWindmills(g);
    drawChute(g, open);
    drawRail(g);
    drawGlints(g, dt);
    drawBalls(g);
    drawDrum(g, t);
    drawFx(g, dt);
    g.restore();
    g.restore();
    drawFlood(g, dt);
    drawPanel(g, t);
  }
  function rr2(c, x, y, w, h, r) { c.roundRect(x, y, w, h, r); }

  /* ---- Events from the machine ---- */
  let rewarded = false;
  function toast(html, ms = 4200) {
    toastEl.innerHTML = html; toastEl.hidden = false;
    clearTimeout(toast.timer); toast.timer = setTimeout(() => { toastEl.hidden = true; }, ms);
  }
  const DRUM_C = { x: GW / 2, y: DRUM.y + DRUM.h / 2 };
  function handle(ev) {
    switch (ev.type) {
      case 'launch': audio.launch(); break;
      case 'pin': audio.ping(ev.v * 40); break;
      case 'glint': if (glints.length < 36) glints.push({ x: ev.x, y: ev.y, r: ev.r, life: 1 }); break;
      case 'pocket': {
        const pk = m.pockets[ev.index], cx = (pk.x0 + pk.x1) / 2;
        audio.payout(ev.pay, ev.lit); floodPending = Math.min(floodPending + ev.pay, 120);
        sparksAt(ev.x, POCKET_TOP + 6, hex(pk.color).map(v => Math.min(1, v + 0.3)), 10, 200);
        pop(`+${ev.pay}`, cx, POCKET_TOP - 14, ev.lit ? LAMP : WHITE, ev.lit ? 26 : 18);
        if (ev.lit) { say('Under the lamp. That one counts three times.'); sparksAt(cx, POCKET_TOP, LAMP, 18, 260); starburst(LAMP, 0.5); doFlash(LAMP, 0.15); doShake(3, 0.2); }
        break;
      }
      case 'out': audio.drain(); break;
      case 'wasted':
        audio.drain(); sparksAt(CHUTE_WALL + CHUTE_W / 2, POCKET_TOP + 20, [0.5, 0.45, 0.45], 6, 90);
        if (!handle.wastedSaid) { handle.wastedSaid = true; say('Down the right chute with the attacker shut. A wasted ball.'); }
        break;
      case 'start':
        audio.start(); startFlash = 0.6; sparksAt(ev.x, ev.y + 6, LAMP, 18, 230); doFlash(LAMP, 0.12); doShake(2.5, 0.18);
        if (!m.hot()) say('Through the dragon’s jaws. The drum spins.');
        break;
      case 'jaws': audio.jaws(); sparksAt(m.layout.chuckers[0].x, m.layout.chuckers[0].y - 20, LAMP, 6, 140); break;
      case 'tulip': {
        const tu = m.tulips[ev.index];
        sparksAt(tu.x, tu.y - 8, ev.wasOpen ? LAMP : TULIP_PINK, ev.wasOpen ? 14 : 8, ev.wasOpen ? 260 : 190);
        doShake(ev.wasOpen ? 2.5 : 1.5, 0.15); floodPending = Math.min(floodPending + ev.pay, 120);
        audio.clack(); audio.bell(ev.wasOpen ? ev.chain : 0);
        pop(`+${ev.pay}`, tu.x, tu.y - 34, ev.wasOpen ? LAMP : WHITE, ev.wasOpen ? 20 + ev.chain * 2 : 18);
        if (ev.wasOpen && ev.chain >= 2 && !m.fullBloom()) {
          // Each link lands bigger than the last: the run-up should feel like it is going somewhere.
          const k = (ev.chain - 2) / 3;
          pop(`CHAIN ×${ev.chain}`, CHAIN_PLATE.x, CHAIN_PLATE.y - 30, mix(LAMP, HOT_RED, k), 22 + ev.chain * 5, 1.1, 16);
          starburst(mix(LAMP, TULIP_PINK, k), 0.3 + 0.15 * ev.chain); doFlash(LAMP, 0.07 * ev.chain); doShake(1.5 * ev.chain, 0.2);
        }
        if (!m.fullBloom()) say(ev.wasOpen ? `Chain of ${ev.chain}. The bell climbs a note.` : 'The tulip snaps shut on your ball. Across the board, the other two open.');
        break;
      }
      case 'bloom':
        doFlash(TULIP_PINK, 0.85); doShake(9, 0.7); m.slowLeft = Math.max(m.slowLeft, 0.25);
        confetti(CHAIN_PLATE.x, CHAIN_PLATE.y, 90);
        for (const tu of m.tulips) sparksAt(tu.x, tu.y - 8, TULIP_PINK, 22, 320);
        starburst(TULIP_PINK, 1.3); aftershocks(TULIP_PINK, 2, () => m.fullBloom());
        audio.bloom();
        pop('FULL BLOOM!', CHAIN_PLATE.x, CHAIN_PLATE.y - 30, WHITE, 40, 1.8, 14);
        say('Full bloom! Every tulip hangs open for 7 seconds. Pour it in.');
        break;
      case 'chainLost': audio.chainLost(); say('The tulips fold. Too slow.'); break;
      case 'bloomEnd': audio.chainLost(); say('The petals close. It was good while it lasted.'); break;
      case 'lamp': audio.relay(); break;
      case 'spin': bannerText = ''; break;
      case 'reelstop': audio.tick(); break;
      case 'reach': audio.reach(); bannerPop = 1; doFlash(RED, 0.18); doShake(2, 0.3); starburst(HOT_RED, 0.6); break;
      case 'soClose': setBanner('So close.', 1.8); break;
      case 'jackpot': {
        audio.jackpot(); setBanner('JACKPOT!', 3); party = 3;
        doFlash(LAMP, 1); doShake(12, 1); starburst(LAMP, 1.5);
        confetti(GW / 2, DRUM.y + DRUM.h + 24, 140);
        floodPending = Math.min(floodPending + 64, 120); spillQueue += PAY.jackpot;
        if (ev.renchan <= 1) {
          aftershocks(LAMP, 3, () => m.hot());
          after(1.3, () => { if (m.hot()) { audio.hotStart(); doFlash(HOT_RED, 0.35); pop('KAKUHEN!', DRUM_C.x, DRUM_C.y + 120, HOT_RED, 32, 1.7, 22); } });
          say(`Jackpot! ${PAY.jackpot} balls rattle into the tray. Crank it right while the attacker’s open.`);
        } else {
          aftershocks(HOT_RED, 3, () => m.hot());
          pop(`${ev.renchan} IN A ROW!`, DRUM_C.x, DRUM_C.y + 120, LAMP, 32, 1.7, 22);
          say(`Again! ${ev.renchan} in a row, another ${PAY.jackpot} balls. The whole row of seats has gone quiet.`);
        }
        const r = onJackpot();
        if (r) toast(`<b>Quest complete</b><span>${r.title}</span><small>+${r.xp} XP${r.rank ? ` &middot; promoted to ${r.rank}` : ''}</small>`, 5200);
        rewarded = rewarded || !!r;
        break;
      }
      case 'hotEnd': audio.hotEnd(); pop('Hot drum over', DRUM_C.x, DRUM_C.y + 120, [0.8, 0.8, 0.85], 20, 1.4, 18); say('The red lamps go dark. Back to honest odds.'); break;
      case 'feverEnd': onFeverEnd({ won: m.won, jackpots: m.jackpots }); break;
    }
  }

  /* ---- Input ---- */
  let holding = false, keyHold = false, dragY = null, keyTurn = 0;
  const setPower = p => { m.power = Math.max(0, Math.min(1, p)); try { localStorage.setItem('dragon-power', m.power.toFixed(3)); } catch (e) { /* fine */ } };
  const sync = () => { m.firing = (holding || keyHold) && rulesEl.hidden; };
  on(cv, 'pointerdown', e => {
    e.preventDefault();
    cv.setPointerCapture(e.pointerId);
    holding = true; dragY = e.clientY; sync();
    help.classList.add('fade');
    if (sound && !audio.ctx) setSound(true);
  });
  on(cv, 'pointermove', e => {
    if (dragY === null) return;
    setPower(m.power - (e.clientY - dragY) / (260 * Math.max(0.6, scale)));
    dragY = e.clientY;
  });
  const up = () => { holding = false; dragY = null; sync(); };
  on(cv, 'pointerup', up); on(cv, 'pointercancel', up); on(cv, 'lostpointercapture', up);
  on(cv, 'wheel', e => { e.preventDefault(); setPower(m.power - Math.sign(e.deltaY) * 0.02); }, { passive: false });
  on(cv, 'contextmenu', e => e.preventDefault());
  // Keys by position (e.code), so AZERTY and QWERTZ work the same; the arrows always work too.
  const turnKeys = { ArrowUp: 1, ArrowRight: 1, KeyD: 1, ArrowDown: -1, ArrowLeft: -1, KeyA: -1 };
  on(window, 'keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); if (!rulesEl.hidden) setRules(false); else close(); return; }
    if (e.target.closest?.('button') && e.key === 'Enter') return;   // Enter still presses a focused button
    // Space always shoots, even with a button focused, so it can never press Back by accident.
    if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); if (!e.repeat) { keyHold = true; sync(); help.classList.add('fade'); if (sound && !audio.ctx) setSound(true); } }
    else if (turnKeys[e.code]) { e.preventDefault(); keyTurn = turnKeys[e.code]; }
    else if (e.code === 'KeyM') setSound(!audio.on);
  }, { capture: true });
  on(window, 'keyup', e => {
    if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); keyHold = false; sync(); }
    if (turnKeys[e.code] && keyTurn === turnKeys[e.code]) keyTurn = 0;
  }, { capture: true });
  on(window, 'blur', () => { holding = keyHold = false; keyTurn = 0; sync(); });
  on(el, 'click', e => {
    const act = e.target.closest('[data-pk]')?.dataset.pk;
    if (act === 'close') close();
    else if (act === 'sound') setSound(!audio.on);
    else if (act === 'rules') setRules(rulesEl.hidden);
    else if (act === 'buy') { m.buy(250); buyEl.hidden = true; cv.focus?.(); }
  });
  on(window, 'resize', resize);

  /* ---- Overflow: during a jackpot the winnings spill out of the tray and heap up on the floor ---- */
  const spill = [], pile = document.createElement('canvas'), pg2 = pile.getContext('2d');
  let spillQueue = 0, spillT = 0, heap = null, lastCredits = m.credits;
  const HEAP_BIN = 4;
  function resetPile() {
    pile.width = cv.width; pile.height = cv.height;
    heap = new Float32Array(Math.ceil(el.clientWidth / HEAP_BIN) + 1);
    spill.length = 0;
  }
  function updateSpill(dt) {
    const gained = m.credits - lastCredits; lastCredits = m.credits;
    if (m.fever() && gained > 0 && gained < PAY.jackpot) spillQueue += gained;
    const r = BALL_R * scale, w = el.clientWidth, h = el.clientHeight, maxHeap = h * 0.3, sp = (BALL_R * 2 + 6) * scale;
    spillT -= dt;
    while (spillQueue > 0 && spillT <= 0 && spill.length < 400) {
      spillQueue--; spillT += 0.018;
      const lx = BEZEL + 20 + Math.random() * (GW - 40), ly = GY + GH + 20 + Math.random() * 16;
      spill.push({ x: ox + lx * scale, y: oy + ly * scale, vx: (Math.random() - 0.5) * 560, vy: -160 - Math.random() * 260 });
    }
    if (spillT < 0) spillT = 0;
    for (let i = spill.length - 1; i >= 0; i--) {
      const b = spill[i];
      b.vy += 1500 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x < r) { b.x = r; b.vx = Math.abs(b.vx) * 0.5; }
      if (b.x > w - r) { b.x = w - r; b.vx = -Math.abs(b.vx) * 0.5; }
      let k = Math.max(0, Math.min(heap.length - 1, Math.round(b.x / HEAP_BIN)));
      if (b.y + r < h - heap[k]) continue;
      for (let n = 0; n < 40; n++) {
        const lft = k > 0 ? heap[k - 1] : 1e9, rgt = k < heap.length - 1 ? heap[k + 1] : 1e9;
        if (lft < heap[k] - r * 0.45 && lft <= rgt) k--; else if (rgt < heap[k] - r * 0.45) k++; else break;
      }
      const x = k * HEAP_BIN + (Math.random() - 0.5) * 2, y = h - heap[k] - r;
      if (heap[k] < maxHeap) {
        for (let j = -2; j <= 2; j++) if (heap[k + j] !== undefined) heap[k + j] = Math.max(heap[k + j], heap[k] + (j === 0 ? r * 0.9 : r * 0.9 - Math.abs(j) * 1.5));
        pg2.setTransform(dpr, 0, 0, dpr, 0, 0);
        pg2.drawImage(ballSprite, x - r - 2 * scale, y - r - 2 * scale, sp, sp);
      }
      if (Math.random() < 0.25) audio.ping(300);
      spill.splice(i, 1);
    }
  }
  function drawSpill() {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(pile, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const r = BALL_R * scale, sp = (BALL_R * 2 + 6) * scale;
    for (const b of spill) g.drawImage(ballSprite, b.x - r - 2 * scale, b.y - r - 2 * scale, sp, sp);
  }

  /* ---- Loop ---- */
  let raf = 0, last = performance.now(), t = 0, closed = false;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    if (keyTurn) setPower(m.power + keyTurn * 0.6 * dt);
    m.update(dt);
    for (const ev of m.events) handle(ev);
    m.events.length = 0;
    for (let i = later.length - 1; i >= 0; i--) { later[i].t -= dt; if (later[i].t <= 0) { const f = later[i].fn; later.splice(i, 1); f(); } }
    shakeLeft = Math.max(0, shakeLeft - dt); flash = Math.max(0, flash - dt * 2.4); burst = Math.max(0, burst - dt * 0.9);
    bannerPop = Math.max(0, bannerPop - dt * 3); party = Math.max(0, party - dt); startFlash = Math.max(0, startFlash - dt);
    lineAge += dt;
    if (bannerFor > 0) { bannerFor -= dt; if (bannerFor <= 0) bannerText = ''; }
    buyEl.hidden = !(m.credits <= 0 && m.balls.length === 0 && !m.fever());
    draw(t, dt);
    updateSpill(dt);
    drawSpill();
  }
  on(document, 'visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; holding = keyHold = false; sync(); }
    else if (!raf && !closed) { last = performance.now(); raf = requestAnimationFrame(frame); }
  });
  resize();
  raf = requestAnimationFrame(frame);
  cv.tabIndex = -1; cv.style.outline = 'none'; cv.focus({ preventScroll: true });   // focus the machine, not the Back button

  function close() {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(raf);
    ac.abort();
    clearTimeout(toast.timer);
    audio.close();
    el.remove();
    onClose({ won: m.won, jackpots: m.jackpots, rewarded });
  }
  // ?debug: poke the machine from the console (window.__pachinko.rigJackpot(), .rigFullBloom()).
  if (new URLSearchParams(location.search).has('debug')) window.__pachinko = m;
  return close;
}
