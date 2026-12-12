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
  const P = (kind, label, width, openBonus = 0) => ({ kind, label, width, openBonus, lamp: kind !== 'out', x0: 0, x1: 0, flash: 0 });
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
    layout, pockets: makePockets(), balls: [], events: [],
    credits, bought: credits, fired: 0, won: 0, jackpots: 0,
    power: 0.5, firing: false, fireClock: 1 / BALLS_PER_SECOND,
    coilHeat: 0, clock: 0,
    attackerUntil: -1,
    tulips: layout.tulips.map(c => ({ x: c.x, y: c.y, open: false, spread: 0, snap: 0, flash: 0 })),
    chain: 0, chainUntil: -1, bloomUntil: -1, bloomWas: false, bloomed: false,
    jawOpen: 0, jawWanted: false,
    lampOrder: [], lampStep: 0, lampClock: 0,
    hotSpins: 0, renchan: 0,
    drum: { reserve: 0, t: -1, wait: 0, reach: false, jackpot: false, announced: false, final: [7, 7, 7], shown: [7, 7, 7], locked: [true, true, true], rigged: false, hot: false },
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
    m.balls.push({ x: p.x, y: p.y, vx: 0, vy: 0, onRail: true, angle: RAIL_START, exit: exitAngle(power), chute: false, slow: 0, lastTick: -1, trail: [], trailClock: 0, done: false });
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
    b.done = true; m.lastTrail = b.trail;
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
    p.flash = 1;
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
      else { b.done = true; m.lastTrail = b.trail; emit({ type: 'wasted' }); }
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
  m.rigJackpot = () => { m.drum.rigged = true; if (m.drum.reserve === 0 && m.drum.t < 0) queueSpin(); };
  m.rigFullBloom = () => {
    if (m.fullBloom()) return;
    m.chain = CHAIN_MAX; m.bloomUntil = m.clock + FULL_BLOOM_SECONDS; m.bloomed = true;
    emit({ type: 'bloom' });
  };
  return m;
}

/* ================= The screen ================= */

// The cabinet, in logical units (the canvas scales to fit). The glass sits inside it at (GX, GY).
export const W = 500, H = 880;
const GX = 20, GY = 74;
const GOLD = '#e8b84a', LAMP = '#ffd94d', TULIP_PINK = '#ff5c80', HOT_RED = '#ff3328', SIDE_GREEN = '#3fae6a';

const css = `
.pk { position: absolute; inset: 0; z-index: 8; background: radial-gradient(ellipse at 50% 30%, #2a0d16 0%, #0c0608 70%); touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; overflow: hidden; }
.pk canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
.pk-top { position: absolute; top: max(0.75rem, env(safe-area-inset-top)); left: max(0.75rem, env(safe-area-inset-left)); right: max(0.75rem, env(safe-area-inset-right)); display: flex; justify-content: space-between; gap: 0.5rem; pointer-events: none; z-index: 2; flex-wrap: wrap; }
.pk-top > div { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.pk-top button { pointer-events: auto; }
.pk-btn { font-family: var(--font-mono, ui-monospace, monospace); font-size: 0.88rem; color: #ffe2b8; background: rgba(30, 8, 14, 0.72); border: 1px solid rgba(232, 184, 74, 0.75); border-radius: 8px; padding: 0.55rem 0.85rem; cursor: pointer; backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); transition: transform 0.12s, border-color 0.12s, box-shadow 0.12s; }
.pk-btn:hover, .pk-btn:focus-visible { border-color: #ffe2b8; box-shadow: 0 0 12px rgba(232, 184, 74, 0.5); outline: none; transform: scale(1.05); }
.pk-btn:active { transform: scale(0.95); }
.pk-btn[aria-pressed="true"] { color: #b8e8ff; border-color: #b8e8ff; }
.pk-help { position: absolute; left: 50%; bottom: max(0.8rem, env(safe-area-inset-bottom)); transform: translateX(-50%); width: max-content; max-width: calc(100vw - 2rem); text-align: center; font-family: var(--font-mono, ui-monospace, monospace); font-size: 0.8rem; color: #f6ecd8; background: rgba(30, 8, 14, 0.78); border: 1px solid rgba(232, 184, 74, 0.45); border-radius: 8px; padding: 0.45rem 0.85rem; pointer-events: none; transition: opacity 0.8s; z-index: 2; }
.pk-help.fade { opacity: 0; }
.pk-buy, .pk-rules { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); display: grid; gap: 0.6rem; justify-items: center; text-align: center; padding: 1.1rem 1.4rem; background: rgba(30, 8, 14, 0.94); border: 1px solid ${GOLD}; border-radius: 10px; font-family: Georgia, serif; color: #ffe2b8; z-index: 3; animation: pk-pop 0.22s ease-out; }
.pk-rules { width: min(26rem, calc(100vw - 2rem)); max-height: calc(100vh - 6rem); overflow: auto; text-align: left; justify-items: stretch; line-height: 1.45; font-size: 0.95rem; }
.pk-rules h3 { margin: 0; font-size: 1.15rem; color: ${GOLD}; text-align: center; }
.pk-rules p { margin: 0; }
.pk-rules b.t { color: #ff7a94; } .pk-rules b.g { color: ${LAMP}; } .pk-rules b.r { color: #ff5a4a; }
.pk-rules .pk-btn { justify-self: center; }
.pk-buy[hidden], .pk-toast[hidden], .pk-rules[hidden] { display: none; }
.pk-buy p { margin: 0; }
.pk-toast { position: absolute; left: 50%; top: max(4rem, calc(env(safe-area-inset-top) + 3.2rem)); transform: translateX(-50%); display: grid; gap: 0.15rem; text-align: center; padding: 0.7rem 1.2rem; min-width: 14rem; max-width: calc(100vw - 2rem); background: linear-gradient(180deg, rgba(60, 40, 8, 0.95), rgba(30, 18, 4, 0.95)); border: 1px solid #f2c45a; border-radius: 10px; color: #fff3cf; font-family: var(--font-mono, ui-monospace, monospace); z-index: 3; box-shadow: 0 0 24px rgba(242, 196, 90, 0.45); animation: pk-in 0.4s ease-out; pointer-events: none; }
.pk-toast b { font-size: 0.72rem; letter-spacing: 0.2em; text-transform: uppercase; color: #f2c45a; }
.pk-toast span { font-family: Georgia, serif; font-size: 1.05rem; }
.pk-toast small { color: #f2c45a; }
@keyframes pk-in { from { opacity: 0; transform: translate(-50%, -8px); } }
@keyframes pk-pop { from { opacity: 0; transform: translate(-50%, -50%) scale(0.92); } }
`;

function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function archPath(c, inset = 0) {
  const r = ARCH_R - inset;
  c.beginPath();
  c.moveTo(8 + inset, GH);
  c.lineTo(8 + inset, ARCH.y);
  c.arc(ARCH.x, ARCH.y, r, Math.PI, Math.PI * 2);
  c.lineTo(GW - 8 - inset, GH);
  c.closePath();
}
const JP = '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", Georgia, serif';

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
  <h3>金龍 Golden Dragon · how the Rising Dragon board works</h3>
  <p>Hold to shoot. Drag up or down to turn the handle: soft for the left tulip, the middle for the dragon's jaws, firm for the right tulip. Past the red line the ball goes round into the right chute.</p>
  <p><b class="t">Tulips</b>: catch one and the other two open. Land in an open one before they fold and the chain grows, each link paying more. Five links is full bloom.</p>
  <p><b class="g">Start pocket</b>: the jaws snap open every few seconds. A ball through spins the drum.</p>
  <p><b class="g">Lamp</b>: the pocket under it pays ${PAY.lampX} times over.</p>
  <p><b class="r">Jackpot</b>: ${PAY.jackpot} balls, the attacker opens for right shots, and the drum runs hot for ${HOT_SPINS} spins.</p>
  <p><small>The hand sways a little and the coil warms up the longer you shoot, so keep feathering the handle. Every lamp on the glass means that part is paying right now.</small></p>
  <button type="button" class="pk-btn" data-pk="rules">Got it</button>`;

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
      <div><button type="button" class="pk-btn" data-pk="close">&larr; Back to the hall</button></div>
      <div><button type="button" class="pk-btn" data-pk="rules" aria-expanded="false">How this board works</button>
      <button type="button" class="pk-btn" data-pk="sound" aria-pressed="false">&#128263; Sound off</button></div>
    </div>
    <div class="pk-help">${touch ? 'Hold to shoot &middot; slide up or down to turn the handle' : 'Hold the mouse or Space to shoot &middot; drag, wheel or &uarr;&darr; to turn the handle &middot; Esc to leave'}</div>
    <div class="pk-rules" hidden role="dialog" aria-label="How this board works">${RULES}</div>
    <div class="pk-buy" hidden><p>Out of balls.</p><p><small>The attendant tops up your tray. It&rsquo;s on the house.</small></p><button type="button" class="pk-btn" data-pk="buy">Another 250 balls</button></div>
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
    const top = w < 560 ? 92 : 56, bottom = 30;
    scale = Math.min(w / W, (h - top - bottom) / H);
    ox = (w - W * scale) / 2; oy = top + Math.max(0, (h - top - bottom - H * scale) / 2);
    paintStatic();
    paintBall();
    resetPile();
  }

  function paintBall() {
    const s = Math.ceil(BALL_R * 2 * scale * dpr) + 2;
    ballSprite.width = ballSprite.height = s;
    const b = ballSprite.getContext('2d'), r = s / 2 - 1;
    const gr = b.createRadialGradient(s * 0.38, s * 0.34, r * 0.05, s / 2, s / 2, r);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.25, '#e6ecf2'); gr.addColorStop(0.6, '#8a96a6'); gr.addColorStop(0.85, '#3a4250'); gr.addColorStop(1, '#a8b4c4');
    b.fillStyle = gr; b.beginPath(); b.arc(s / 2, s / 2, r, 0, Math.PI * 2); b.fill();
  }

  /* Everything that never moves, painted once per resize. */
  function paintStatic() {
    staticLayer.width = cv.width; staticLayer.height = cv.height;
    const c = sg;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, staticLayer.width, staticLayer.height);
    c.setTransform(scale * dpr, 0, 0, scale * dpr, ox * dpr, oy * dpr);
    // Cabinet: black lacquer with gold trim.
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.7)'; c.shadowBlur = 30; c.shadowOffsetY = 12;
    const body = c.createLinearGradient(0, 0, W, 0);
    body.addColorStop(0, '#1a0a08'); body.addColorStop(0.5, '#3a1610'); body.addColorStop(1, '#160806');
    c.fillStyle = body; rr(c, 0, 0, W, H, 18); c.fill();
    c.restore();
    c.strokeStyle = GOLD; c.lineWidth = 3; rr(c, 4, 4, W - 8, H - 8, 15); c.stroke();
    c.strokeStyle = 'rgba(232,184,74,0.4)'; c.lineWidth = 1; rr(c, 10, 10, W - 20, H - 20, 12); c.stroke();
    // Marquee.
    const mq = c.createLinearGradient(0, 14, 0, 62);
    mq.addColorStop(0, '#2a0806'); mq.addColorStop(1, '#5a120c');
    c.fillStyle = mq; rr(c, 24, 14, W - 48, 48, 10); c.fill();
    c.strokeStyle = GOLD; c.lineWidth = 1.5; c.stroke();

    c.save(); c.translate(GX, GY);
    // Chrome frame round the glass.
    const bez = c.createLinearGradient(0, 0, GW, GH);
    bez.addColorStop(0, '#f4f6fa'); bez.addColorStop(0.3, '#8a929e'); bez.addColorStop(0.55, '#e8ecf2'); bez.addColorStop(0.8, '#5a626e'); bez.addColorStop(1, '#c8d0da');
    c.fillStyle = bez; archPath(c, -10); c.fill();
    // The board: red lacquer, a gold dragon coiled round it, clouds.
    c.save(); archPath(c, 0); c.clip();
    const bg = c.createRadialGradient(ARCH.x, 220, 30, ARCH.x, 300, 420);
    bg.addColorStop(0, '#7a1410'); bg.addColorStop(0.55, '#3c0a08'); bg.addColorStop(1, '#160404');
    c.fillStyle = bg; c.fillRect(0, 0, GW, GH);
    paintClouds(c);
    paintDragon(c);
    // The pocket rack along the bottom.
    const rack = c.createLinearGradient(0, POCKET_TOP - 4, 0, GH);
    rack.addColorStop(0, '#1a0806'); rack.addColorStop(1, '#0a0303');
    c.fillStyle = rack; c.fillRect(0, POCKET_TOP - 2, GW, GH - POCKET_TOP + 2);
    c.restore();
    // Brass rail round the arch, and the chute wall.
    const brass = c.createLinearGradient(0, 0, 0, GH);
    brass.addColorStop(0, '#fff0b8'); brass.addColorStop(0.5, '#c8962e'); brass.addColorStop(1, '#f0d27a');
    c.strokeStyle = brass; c.lineWidth = 3;
    archPath(c, 1.5); c.stroke();
    c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(CHUTE_WALL, ARCH.y - 12); c.lineTo(CHUTE_WALL, GH); c.stroke();
    c.fillStyle = 'rgba(255,90,70,0.12)'; c.fillRect(CHUTE_WALL + 1, ARCH.y, CHUTE_W, GH - ARCH.y);
    c.save(); c.translate(CHUTE_WALL + CHUTE_W / 2 + 1, 380); c.rotate(Math.PI / 2);
    c.fillStyle = 'rgba(255,190,150,0.55)'; c.font = '700 10px Georgia, serif'; c.textAlign = 'center'; c.fillText('RIGHT CHUTE ▼', 0, 3.5);
    c.restore();
    // The pins, each with its shadow on the board.
    for (const p of m.layout.pins) pin(c, p.x, p.y, PIN_R);
    for (const ch of m.layout.chuckers) { pin(c, ch.x - POST_GAP, ch.y, PIN_R + 1); pin(c, ch.x + POST_GAP, ch.y, PIN_R + 1); }
    // The start pocket's cup.
    for (const ch of m.layout.chuckers) {
      c.fillStyle = '#05060c'; rr(c, ch.x - 9, ch.y - 1, 18, 9, 3); c.fill();
      c.fillStyle = GOLD; c.font = '700 7px Georgia, serif'; c.textAlign = 'center'; c.fillText('START', ch.x, ch.y + 17);
    }
    // The drum's housing up in the arch.
    const d = DRUM;
    c.save(); c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 10; c.shadowOffsetY = 3;
    const fr = c.createLinearGradient(d.x, d.y, d.x + d.w, d.y + d.h);
    fr.addColorStop(0, '#fff0b8'); fr.addColorStop(0.4, '#b8862a'); fr.addColorStop(0.7, '#f4d47a'); fr.addColorStop(1, '#8a5e18');
    c.fillStyle = fr; rr(c, d.x - 6, d.y - 6, d.w + 12, d.h + 12, 8); c.fill();
    c.restore();
    c.restore();

    // Lower panel: the status plate, the tray, the counter, the handle plate.
    c.fillStyle = '#0c0406'; rr(c, 24, 688, W - 48, 40, 8); c.fill();
    c.strokeStyle = 'rgba(232,184,74,0.5)'; c.lineWidth = 1; c.stroke();
    const tray = c.createLinearGradient(0, 740, 0, 850);
    tray.addColorStop(0, '#f2f4f8'); tray.addColorStop(0.45, '#a8b0bc'); tray.addColorStop(1, '#5a626e');
    c.fillStyle = tray; rr(c, 24, 740, 300, 64, 18); c.fill();
    c.fillStyle = '#20242c'; rr(c, 34, 748, 280, 48, 12); c.fill();
    c.fillStyle = '#0c0406'; rr(c, 24, 812, 300, 54, 10); c.fill();
    c.strokeStyle = GOLD; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = GOLD; c.font = '700 10px Georgia, serif'; c.textAlign = 'left';
    c.fillText('玉  BALLS', 36, 830);
    const hp = c.createRadialGradient(410, 800, 10, 410, 800, 64);
    hp.addColorStop(0, '#3a0a10'); hp.addColorStop(1, '#1a0408');
    c.fillStyle = hp; c.beginPath(); c.arc(410, 800, 62, 0, Math.PI * 2); c.fill();
    c.strokeStyle = GOLD; c.lineWidth = 1.5; c.stroke();
  }
  function pin(c, x, y, r) {
    c.fillStyle = 'rgba(0,0,0,0.45)'; c.beginPath(); c.arc(x + 1.4, y + 1.8, r + 0.3, 0, Math.PI * 2); c.fill();
    const ng = c.createRadialGradient(x - 0.9, y - 0.9, 0.2, x, y, r + 0.4);
    ng.addColorStop(0, '#fff6d0'); ng.addColorStop(0.5, '#d4a440'); ng.addColorStop(1, '#6a4a12');
    c.fillStyle = ng; c.beginPath(); c.arc(x, y, r + 0.4, 0, Math.PI * 2); c.fill();
  }
  function paintClouds(c) {
    c.lineWidth = 1.4;
    const cloud = (x, y, s) => {
      c.strokeStyle = 'rgba(232,184,74,0.18)';
      for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(x + k * 12 * s, y - (k === 1 ? 6 * s : 0), 9 * s, Math.PI * 0.9, Math.PI * 2.1); c.stroke(); }
      c.beginPath(); c.arc(x + 12 * s, y + 2 * s, 4 * s, 0, Math.PI * 2); c.stroke();
    };
    [[40, 200, 1], [360, 180, 0.9], [70, 330, 0.8], [330, 300, 0.8], [200, 470, 1.1], [30, 440, 0.7], [380, 450, 0.7]].forEach(p => cloud(...p));
  }
  // A gold dragon coiled round the glass: a body of scales along a curve, a head by the drum, the pearl in its claws.
  function paintDragon(c) {
    const pts = [[60, 560], [24, 420], [70, 300], [40, 200], [110, 110], [170, 150]];
    const pt = t => { // Catmull-Rom through pts
      const n = pts.length - 1, f = Math.min(n - 1e-6, t * n), i = Math.floor(f), u = f - i;
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n, i + 2)];
      const k = (a, b, cc, dd) => 0.5 * ((2 * b) + (-a + cc) * u + (2 * a - 5 * b + 4 * cc - dd) * u * u + (-a + 3 * b - 3 * cc + dd) * u * u * u);
      return [k(p0[0], p1[0], p2[0], p3[0]), k(p0[1], p1[1], p2[1], p3[1])];
    };
    c.save();
    for (let i = 0; i <= 220; i++) {
      const t = i / 220, [x, y] = pt(t), r = 4 + 6 * Math.sin(Math.PI * Math.min(1, t * 1.15));
      const sg2 = c.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
      sg2.addColorStop(0, 'rgba(255,226,140,0.16)'); sg2.addColorStop(1, 'rgba(140,90,20,0.07)');
      c.fillStyle = sg2; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
      if (i % 6 === 0) { c.strokeStyle = 'rgba(255,214,120,0.16)'; c.lineWidth = 1; c.beginPath(); c.arc(x, y, r * 0.7, Math.PI * 0.15, Math.PI * 0.85); c.stroke(); }
    }
    // Spines along the back.
    for (let i = 8; i < 200; i += 10) {
      const [x, y] = pt(i / 220), [x2, y2] = pt((i + 2) / 220), a = Math.atan2(y2 - y, x2 - x) - Math.PI / 2;
      c.fillStyle = 'rgba(220,60,40,0.2)'; c.beginPath(); c.moveTo(x + Math.cos(a) * 10, y + Math.sin(a) * 10); c.lineTo(x + Math.cos(a) * 20, y + Math.sin(a) * 20); c.lineTo(x2 + Math.cos(a) * 10, y2 + Math.sin(a) * 10); c.fill();
    }
    // The head, looking at the drum.
    c.translate(176, 150); c.rotate(-0.25);
    c.fillStyle = 'rgba(255,214,120,0.34)'; c.beginPath(); c.ellipse(0, 0, 20, 12, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.moveTo(14, -4); c.lineTo(34, -2); c.lineTo(16, 6); c.fill();
    c.strokeStyle = 'rgba(255,214,120,0.4)'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(-6, -10); c.quadraticCurveTo(-20, -30, -34, -26); c.stroke();
    c.beginPath(); c.moveTo(10, 4); c.quadraticCurveTo(30, 20, 46, 12); c.stroke();
    c.fillStyle = 'rgba(255,60,40,0.6)'; c.beginPath(); c.arc(6, -3, 2.2, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  /* ---- Effects (show only: nothing here touches the physics or the pays) ---- */
  const pops = [], sparks = [], glints = [];
  let flash = 0, flashColor = '#fff', shake = 0, burst = 0, burstColor = LAMP;
  const doFlash = (color, a) => { if (a > flash) { flash = Math.min(1, a); flashColor = color; } };
  const doShake = s => { if (!reduceMotion) shake = Math.max(shake, s); };
  const starburst = (color, s) => { burst = Math.max(burst, Math.min(1.5, s)); burstColor = color; };
  function pop(text, x, y, color, size = 20, life = 0.9, rise = 34) {
    if (pops.length > 14) pops.shift();
    pops.push({ text, x, y, color, size, life, age: 0, rise });
  }
  function sparksAt(x, y, color, n, speed) {
    for (let i = 0; i < n && sparks.length < 400; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, life: 0.5 + Math.random() * 0.5, color, g: 400 });
    }
  }
  function confetti(x, y, n) {
    const cols = [LAMP, TULIP_PINK, '#fff3cf', HOT_RED, '#7ad0ff'];
    for (let i = 0; i < n && sparks.length < 400; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, v = 140 + Math.random() * 320;
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1.2 + Math.random(), color: cols[i % cols.length], g: 260, flake: true, spin: Math.random() * 6 });
    }
  }
  const later = [];
  const after = (s, fn) => later.push({ t: s, fn });
  function aftershocks(color, count, still) {
    for (let k = 1; k <= count; k++) after(k * 0.45, () => { if (still()) { starburst(color, 0.6); doShake(3); audio.ping(4000); } });
  }

  /* ---- Narration: one line on what just happened, and one on what the board is doing ---- */
  let line = 'Tulips shut. Catch one to wake the others.', lineAge = 0;
  const say = s => { line = s; lineAge = 0; };
  function modeLine() {
    if (m.fever()) return { text: `ATTACKER OPEN · shoot right · ${Math.max(0, m.attackerUntil - m.clock).toFixed(1)}s`, color: LAMP };
    if (m.fullBloom()) return { text: `FULL BLOOM · ${Math.max(0, m.bloomUntil - m.clock).toFixed(1)}s`, color: '#ff7a94' };
    const hot = m.hot() ? `HOT DRUM · ${m.hotSpins} spins left   ` : '';
    const chain = m.chain > 0 ? `Chain ${m.chain} of ${CHAIN_MAX} · ${m.chainLeft().toFixed(1)}s to land the next` : 'Tulips shut · catch one to wake the others';
    return { text: hot + chain, color: m.hot() ? '#ff7a6a' : '#f6ecd8' };
  }

  /* ---- Drawing ---- */
  function drawMarquee(c, t) {
    const fever = m.fever(), hot = m.hot(), speed = fever ? 18 : m.inReach() ? 12 : 3;
    for (let i = 0; i < 26; i++) {
      const x = 32 + i * ((W - 64) / 25);
      for (const y of [19, 57]) {
        const lit = fever ? Math.sin(t * 16 + i * 0.7) > 0 : ((i + Math.floor(t * speed * 2)) % 3) === 0;
        c.fillStyle = lit ? (fever ? `hsl(${(i * 20 + t * 300) % 360},100%,65%)` : hot ? '#ff6a4a' : '#ffd77a') : '#3a1a14';
        c.beginPath(); c.arc(x, y, 1.7, 0, Math.PI * 2); c.fill();
      }
    }
    c.save();
    c.shadowColor = fever ? `hsl(${(t * 300) % 360},100%,60%)` : hot ? HOT_RED : '#ffb04a'; c.shadowBlur = 12 + 6 * Math.sin(t * 3);
    c.fillStyle = '#ffe6b0'; c.font = `900 24px ${JP}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('金龍  GOLDEN DRAGON', W / 2, 38);
    c.restore();
  }

  function drawBurst(c) {
    if (burst <= 0.01) return;
    const o = { x: DRUM.x + DRUM.w / 2, y: DRUM.y + DRUM.h / 2 }, rot = performance.now() / 4000;
    c.save(); archPath(c, 0); c.clip();
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 16; i++) {
      const a = rot + i * Math.PI * 2 / 16, w = 0.07;
      c.fillStyle = burstColor; c.globalAlpha = Math.min(0.35, burst * 0.25);
      c.beginPath(); c.moveTo(o.x, o.y); c.lineTo(o.x + Math.cos(a - w) * 700, o.y + Math.sin(a - w) * 700); c.lineTo(o.x + Math.cos(a + w) * 700, o.y + Math.sin(a + w) * 700); c.fill();
    }
    c.restore();
  }

  function drawPockets(c, t) {
    const lit = m.litPocket();
    m.pockets.forEach((p, i) => {
      const w = p.x1 - p.x0;
      const base = p.kind === 'out' ? '#2a2a2e' : p.kind === 'side' ? SIDE_GREEN : '#d22e26';
      const g2 = c.createLinearGradient(0, POCKET_TOP, 0, GH);
      g2.addColorStop(0, base); g2.addColorStop(1, '#050304');
      c.fillStyle = g2; c.globalAlpha = p.kind === 'out' ? 0.6 : 0.85;
      c.fillRect(p.x0 + 1, POCKET_TOP, w - 2, GH - POCKET_TOP); c.globalAlpha = 1;
      if (p.flash > 0) { c.fillStyle = `rgba(255,240,180,${p.flash * 0.45})`; c.fillRect(p.x0 + 1, POCKET_TOP, w - 2, GH - POCKET_TOP); }
      // The roving lamp (lit means live).
      if (m.isLit(i)) {
        const pulse = 0.6 + 0.4 * Math.sin(t * 8);
        c.save(); c.globalCompositeOperation = 'lighter';
        const lg = c.createRadialGradient((p.x0 + p.x1) / 2, POCKET_TOP + 10, 2, (p.x0 + p.x1) / 2, POCKET_TOP + 10, 60);
        lg.addColorStop(0, `rgba(255,217,77,${0.55 * pulse})`); lg.addColorStop(1, 'rgba(255,217,77,0)');
        c.fillStyle = lg; c.fillRect(p.x0 - 30, POCKET_TOP - 50, w + 60, 140);
        c.restore();
        c.fillStyle = LAMP; c.font = '900 13px Georgia, serif'; c.textAlign = 'center';
        c.fillText(`×${PAY.lampX}`, (p.x0 + p.x1) / 2, POCKET_TOP - 6);
      }
      if (p.lamp) { // the lamp itself, dark unless it is the live one
        c.fillStyle = m.isLit(i) ? LAMP : i === lit ? '#5a4a1a' : '#2a1a10';
        c.beginPath(); c.arc((p.x0 + p.x1) / 2, POCKET_TOP + 8, 3.4, 0, Math.PI * 2); c.fill();
      }
      // Divider posts.
      c.fillStyle = '#c8962e'; c.fillRect(p.x0 - 1, POCKET_TOP - 4, 2, GH - POCKET_TOP + 4);
      const label = p.kind === 'attacker' ? (m.attackerOpen() ? 'V' : p.label) : p.label;
      c.fillStyle = p.kind === 'out' ? 'rgba(220,220,220,0.55)' : '#fff3cf';
      c.font = `700 ${w < 40 ? 10 : 12}px Georgia, serif`; c.textAlign = 'center';
      c.fillText(label, (p.x0 + p.x1) / 2, POCKET_TOP + 42);
    });
    // The attacker's doors: shut, a red lid; open, a black mouth with a beating V.
    const at = m.pockets.find(p => p.openBonus > 0);
    if (m.attackerOpen()) {
      c.fillStyle = `rgba(255,${130 + 100 * Math.sin(t * 12)},60,0.95)`; c.font = '900 12px Georgia, serif'; c.textAlign = 'center';
      c.fillText('▼ V ▼', (at.x0 + at.x1) / 2, POCKET_TOP + 24);
    }
  }

  function drawTulip(c, tu, i, t) {
    const half = m.tulipHalf(tu), live = m.fullBloom() || tu.open;
    c.save(); c.translate(tu.x, tu.y + tu.snap * 2);
    if (live) { // lit means live: an open tulip glows
      c.save(); c.globalCompositeOperation = 'lighter';
      const lg = c.createRadialGradient(0, -6, 2, 0, -6, 34);
      lg.addColorStop(0, `rgba(255,120,150,${0.4 + 0.2 * Math.sin(t * 8 + i)})`); lg.addColorStop(1, 'rgba(255,120,150,0)');
      c.fillStyle = lg; c.beginPath(); c.arc(0, -6, 34, 0, Math.PI * 2); c.fill();
      c.restore();
    }
    c.lineCap = 'round';
    for (const s of [-1, 1]) {
      const pg = c.createLinearGradient(0, -16, 0, 6);
      pg.addColorStop(0, '#ff8aa6'); pg.addColorStop(1, '#b8102a');
      c.strokeStyle = pg; c.lineWidth = PETAL_R * 2 + 2;
      c.beginPath(); c.moveTo(s * 8, 6); c.lineTo(s * half, -16); c.stroke();
      c.fillStyle = '#ffb0c4'; c.beginPath(); c.arc(s * half, -16, 2.6, 0, Math.PI * 2); c.fill();
    }
    // The cup and its lamp.
    c.fillStyle = '#7a0818'; rr(c, -8, 2, 16, 8, 3); c.fill();
    c.fillStyle = live ? `rgba(255,217,77,${0.7 + 0.3 * Math.sin(t * 10)})` : tu.flash > 0 ? `rgba(255,217,77,${tu.flash})` : '#3a1018';
    c.beginPath(); c.arc(0, 12, 2.8, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  function drawJaws(c, t) {
    for (const ch of m.layout.chuckers) {
      const open = m.jawOpen > 0.5;
      if (open) {
        c.save(); c.globalCompositeOperation = 'lighter';
        const lg = c.createRadialGradient(ch.x, ch.y - 10, 2, ch.x, ch.y - 10, 44);
        lg.addColorStop(0, `rgba(255,217,77,${0.45 * m.jawOpen})`); lg.addColorStop(1, 'rgba(255,217,77,0)');
        c.fillStyle = lg; c.beginPath(); c.arc(ch.x, ch.y - 10, 44, 0, Math.PI * 2); c.fill();
        c.restore();
      }
      for (const side of [-1, 1]) {
        const tip = m.jawTip(ch, side), bx = ch.x + side * POST_GAP, by = ch.y;
        const jg = c.createLinearGradient(bx, by, tip.x, tip.y);
        jg.addColorStop(0, '#8a5e18'); jg.addColorStop(0.5, '#ffe08a'); jg.addColorStop(1, '#c8962e');
        c.strokeStyle = jg; c.lineWidth = PETAL_R * 2 + 1.5; c.lineCap = 'round';
        c.beginPath(); c.moveTo(bx, by); c.lineTo(tip.x, tip.y); c.stroke();
        // Teeth on the inside of each jaw.
        const dx = tip.x - bx, dy = tip.y - by;
        c.fillStyle = '#fff6dc';
        for (let k = 1; k <= 3; k++) {
          const px = bx + dx * k / 4, py = by + dy * k / 4;
          c.beginPath(); c.moveTo(px, py); c.lineTo(px - side * 4, py + 1); c.lineTo(px - dy * 0.06, py + dx * 0.06); c.fill();
        }
        // An eye at the tip, red when the jaws are open.
        c.fillStyle = open ? HOT_RED : '#5a1a10'; c.beginPath(); c.arc(tip.x, tip.y, 2.2, 0, Math.PI * 2); c.fill();
      }
    }
  }

  function drawWindmill(c, w) {
    const a0 = w.spin * m.clock;
    c.save(); c.translate(w.x, w.y);
    const cols = ['#ff4a6a', '#ffd04a', '#4ad0ff', '#7aff7a'];
    for (let k = 0; k < 4; k++) {
      const a = a0 + k * Math.PI / 2;
      c.save(); c.rotate(a);
      c.fillStyle = cols[k]; c.globalAlpha = 0.8;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(w.length, -2.5); c.lineTo(w.length - 3, 6); c.closePath(); c.fill();
      c.globalAlpha = 1; c.strokeStyle = '#f8e098'; c.lineWidth = BLADE_R * 1.4; c.beginPath(); c.moveTo(0, 0); c.lineTo(w.length, 0); c.stroke();
      c.restore();
    }
    c.fillStyle = '#f8e098'; c.beginPath(); c.arc(0, 0, HUB_R, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  function drawDrum(c, t) {
    const d = DRUM, dr = m.drum, hot = dr.hot;
    c.save(); rr(c, d.x, d.y, d.w, d.h, 4); c.clip();
    c.fillStyle = '#05060c'; c.fillRect(d.x, d.y, d.w, d.h);
    const rw = (d.w - 8) / 3;
    for (let i = 0; i < 3; i++) {
      const rx = d.x + 4 + i * rw;
      const dg = c.createLinearGradient(0, d.y, 0, d.y + d.h);
      dg.addColorStop(0, '#3a3428'); dg.addColorStop(0.2, '#e8dcc0'); dg.addColorStop(0.5, '#fffaf0'); dg.addColorStop(0.8, '#e8dcc0'); dg.addColorStop(1, '#3a3428');
      c.fillStyle = dg; c.fillRect(rx + 1.5, d.y, rw - 3, d.h);
      const n = dr.shown[i], spinning = m.drumSpinning() && !dr.locked[i];
      c.font = `900 34px Georgia, "Times New Roman", serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 3; c.strokeStyle = '#1a1010'; c.strokeText(String(n), rx + rw / 2, d.y + d.h / 2 + 2);
      c.fillStyle = n === 7 ? '#e8303a' : n % 2 ? '#2a7ae0' : '#22a060'; c.fillText(String(n), rx + rw / 2, d.y + d.h / 2 + 2);
      if (spinning) { c.fillStyle = 'rgba(255,250,235,0.4)'; c.fillRect(rx + 1.5, d.y, rw - 3, d.h); }
    }
    if (m.inReach()) { c.fillStyle = 'rgba(160,0,0,0.25)'; c.fillRect(d.x, d.y, d.w, d.h); }
    if (m.fever()) { c.fillStyle = `hsla(${(t * 200) % 360},90%,50%,0.22)`; c.fillRect(d.x, d.y, d.w, d.h); }
    const gl = c.createLinearGradient(d.x, d.y, d.x + d.w * 0.6, d.y + d.h);
    gl.addColorStop(0, 'rgba(255,255,255,0.2)'); gl.addColorStop(0.4, 'rgba(255,255,255,0.02)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gl; c.fillRect(d.x, d.y, d.w, d.h);
    c.restore();
    // The frame's edge: red-gold beating in a reach, flickering while it spins, warm red while hot.
    const edge = m.inReach() ? (((t * 8) % 1) < 0.5 ? HOT_RED : LAMP) : m.drumSpinning() ? (hot ? '#ff8a6a' : '#fff3cf') : hot ? HOT_RED : 'rgba(232,184,74,0.6)';
    c.strokeStyle = edge; c.lineWidth = 2; rr(c, d.x - 1, d.y - 1, d.w + 2, d.h + 2, 5); c.stroke();
    // Banner over the drum.
    const banner = m.inReach() ? 'REACH!' : bannerText;
    if (banner) {
      c.save(); c.translate(d.x + d.w / 2, d.y + d.h / 2); const s = 1 + 0.06 * Math.sin(t * 12); c.scale(s, s);
      c.font = `900 22px ${JP}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 5; c.strokeStyle = '#1a0408'; c.strokeText(banner, 0, 0);
      c.fillStyle = m.inReach() ? (Math.sin(t * 18) > 0 ? LAMP : HOT_RED) : LAMP; c.fillText(banner, 0, 0);
      c.restore();
    }
    // Spins waiting (the reserve lamps) under the drum.
    for (let i = 0; i < MAX_RESERVE; i++) {
      const lit = i < dr.reserve, lx = d.x + d.w / 2 - 21 + i * 14, ly = d.y + d.h + 12;
      c.fillStyle = lit ? (hot ? HOT_RED : LAMP) : '#3a1a1a'; c.beginPath(); c.arc(lx, ly, 3, 0, Math.PI * 2); c.fill();
      if (lit) { c.fillStyle = hot ? 'rgba(255,60,40,0.35)' : 'rgba(255,217,77,0.35)'; c.beginPath(); c.arc(lx, ly, 6, 0, Math.PI * 2); c.fill(); }
    }
    // KAKUHEN plate, lit only while the drum is hot.
    c.font = '900 10px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = hot ? (Math.sin(t * 6) > -0.3 ? HOT_RED : '#ff9a7a') : '#3a1810';
    c.fillText(hot ? `確変 KAKUHEN · ${m.hotSpins}` : '確変 KAKUHEN', d.x + d.w / 2, d.y - 14);
  }
  let bannerText = '', bannerFor = 0;
  const setBanner = (s, sec) => { bannerText = s; bannerFor = sec; };

  function drawChainLamps(c, t) {
    // The chain plate: five lamps in the clear band under the drum. Lit means live.
    const cx = GW / 2, y = 208, n = m.chainNow(), bloom = m.fullBloom();
    for (let i = 0; i < CHAIN_MAX; i++) {
      const x = cx - 40 + i * 20, lit = i < n;
      c.fillStyle = lit ? (bloom ? `hsl(${(340 + 20 * Math.sin(t * 10 + i)) % 360},100%,70%)` : TULIP_PINK) : '#3a1018';
      c.beginPath(); c.arc(x, y, 4.5, 0, Math.PI * 2); c.fill();
      if (lit) { c.fillStyle = 'rgba(255,92,128,0.35)'; c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2); c.fill(); }
    }
    // The chain's fuse: how long before the tulips fold.
    const left = m.chainLeft();
    if (left > 0) { c.fillStyle = 'rgba(255,92,128,0.7)'; c.fillRect(cx - 44, y + 9, 88 * left / CHAIN_SECONDS, 2.5); }
  }

  function drawBalls(c) {
    for (const b of m.balls) {
      // Comet tail.
      const tr = b.trail, n = tr.length;
      if (!b.onRail && n > 1) {
        c.lineCap = 'round';
        for (let k = Math.max(1, n - 5); k < n; k++) {
          const a = (k - (n - 5)) / 5;
          c.strokeStyle = `rgba(255,240,200,${0.18 * a})`; c.lineWidth = BALL_R * 1.6 * a;
          c.beginPath(); c.moveTo(tr[k - 1].x, tr[k - 1].y); c.lineTo(tr[k].x, tr[k].y); c.stroke();
        }
        c.strokeStyle = 'rgba(255,240,200,0.12)'; c.lineWidth = BALL_R * 1.4;
        c.beginPath(); c.moveTo(tr[n - 1].x, tr[n - 1].y); c.lineTo(b.x, b.y); c.stroke();
      }
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.arc(b.x + 1.6, b.y + 2.2, BALL_R, 0, Math.PI * 2); c.fill();
      c.drawImage(ballSprite, b.x - BALL_R, b.y - BALL_R, BALL_R * 2, BALL_R * 2);
    }
  }

  function drawFx(c, dt) {
    // Nail glints.
    for (let i = glints.length - 1; i >= 0; i--) {
      const gl = glints[i]; gl.life -= dt * 3;
      if (gl.life <= 0) { glints.splice(i, 1); continue; }
      c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = `rgba(255,240,190,${gl.life * 0.8})`;
      c.beginPath(); c.arc(gl.x, gl.y, gl.r + 3 * (1 - gl.life) + 1, 0, Math.PI * 2); c.fill(); c.restore();
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]; s.life -= dt;
      if (s.life <= 0) { sparks.splice(i, 1); continue; }
      s.vy += s.g * dt; s.vx *= Math.exp(-1.5 * dt); s.x += s.vx * dt; s.y += s.vy * dt;
      c.globalAlpha = Math.min(1, s.life * 2); c.fillStyle = s.color;
      if (s.flake) { c.save(); c.translate(s.x, s.y); c.rotate(s.spin += dt * 6); c.fillRect(-3, -1.5, 6, 3); c.restore(); }
      else { c.beginPath(); c.arc(s.x, s.y, 1.8, 0, Math.PI * 2); c.fill(); }
    }
    c.globalAlpha = 1;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i]; p.age += dt;
      if (p.age >= p.life) { pops.splice(i, 1); continue; }
      const k = p.age / p.life, punch = k < 0.12 ? 1.35 - (k / 0.12) * 0.35 : 1;
      c.globalAlpha = Math.min(1, (1 - k) * 2.5);
      c.font = `900 ${Math.round(p.size * punch)}px Georgia, serif`; c.lineWidth = 4; c.strokeStyle = '#1a0408';
      c.strokeText(p.text, p.x, p.y - p.rise * k); c.fillStyle = p.color; c.fillText(p.text, p.x, p.y - p.rise * k);
    }
    c.globalAlpha = 1;
  }

  function drawPanel(c, t) {
    // Status plate under the glass.
    const ml = modeLine();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '700 12px Georgia, serif'; c.fillStyle = ml.color; c.fillText(ml.text, W / 2, 700);
    c.font = '11px Georgia, serif'; c.fillStyle = `rgba(255,230,190,${Math.max(0.45, 1 - lineAge / 6)})`; c.fillText(line, W / 2, 716);
    // Balls heaped in the tray, as many as fit.
    const shown = Math.min(m.credits, 52), per = 26;
    for (let i = 0; i < shown; i++) {
      const row = Math.floor(i / per), col = i % per;
      c.drawImage(ballSprite, 42 + col * 10.4 + (row % 2) * 5 - BALL_R, 786 - row * 11 - BALL_R, BALL_R * 2, BALL_R * 2);
    }
    // LED counter.
    c.fillStyle = '#1a0004'; rr(c, 120, 822, 92, 34, 4); c.fill();
    c.font = '700 26px ui-monospace, "SF Mono", Menlo, Consolas, monospace'; c.textAlign = 'right';
    c.fillStyle = 'rgba(255,40,40,0.15)'; c.fillText('8888', 206, 840);
    c.save(); c.shadowColor = '#ff2a2a'; c.shadowBlur = 8; c.fillStyle = '#ff4a3a'; c.fillText(String(Math.min(9999, m.credits)).padStart(4, ' '), 206, 840); c.restore();
    c.fillStyle = '#fff3cf'; c.font = '10px Georgia, serif'; c.textAlign = 'left';
    c.fillText(`Won  ${m.won}`, 228, 826); c.fillText(`Shot  ${m.fired}`, 228, 841); c.fillText(`大当り  ${m.jackpots}`, 228, 856);
    // The handle: a chrome knob that turns with the power, the red line marked on its dial.
    const hx = 410, hy = 800, a0 = -Math.PI * 1.25, span = Math.PI * 1.5, shot = m.shotPower();
    c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 7; c.beginPath(); c.arc(hx, hy, 50, a0, a0 + span); c.stroke();
    const pg = c.createLinearGradient(hx - 50, 0, hx + 50, 0);
    pg.addColorStop(0, '#4ad07a'); pg.addColorStop(0.5, '#ffd04a'); pg.addColorStop(1, '#ff8a4a');
    c.strokeStyle = pg; c.beginPath(); c.arc(hx, hy, 50, a0, a0 + Math.min(m.power, RIGHT_LINE) * span); c.stroke();
    if (m.power > RIGHT_LINE) { c.strokeStyle = HOT_RED; c.beginPath(); c.arc(hx, hy, 50, a0 + RIGHT_LINE * span, a0 + m.power * span); c.stroke(); }
    // The red line.
    const ra = a0 + RIGHT_LINE * span;
    c.strokeStyle = HOT_RED; c.lineWidth = 2.5; c.beginPath(); c.moveTo(hx + Math.cos(ra) * 42, hy + Math.sin(ra) * 42); c.lineTo(hx + Math.cos(ra) * 60, hy + Math.sin(ra) * 60); c.stroke();
    // Where the shot will actually go (the sway and the warm coil), a small tick.
    const sa = a0 + shot * span;
    c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 2; c.beginPath(); c.moveTo(hx + Math.cos(sa) * 55, hy + Math.sin(sa) * 55); c.lineTo(hx + Math.cos(sa) * 61, hy + Math.sin(sa) * 61); c.stroke();
    const kg = c.createRadialGradient(hx - 10, hy - 12, 4, hx, hy, 36);
    kg.addColorStop(0, '#ffffff'); kg.addColorStop(0.4, '#c8d0da'); kg.addColorStop(1, '#4a525e');
    c.fillStyle = kg; c.beginPath(); c.arc(hx, hy, 34, 0, Math.PI * 2); c.fill();
    c.save(); c.translate(hx, hy); c.rotate(a0 + m.power * span + Math.PI / 2);
    c.fillStyle = '#2a2e36'; rr(c, -5, -32, 10, 28, 4); c.fill();
    c.fillStyle = m.firing && m.credits > 0 ? '#ff4a4a' : '#8a1018'; c.beginPath(); c.arc(0, -26, 3.5, 0, Math.PI * 2); c.fill();
    c.restore();
    c.fillStyle = shot >= RIGHT_LINE ? '#ff8a6a' : '#ffe6b0'; c.font = '9px Georgia, serif'; c.textAlign = 'center';
    c.fillText(shot >= RIGHT_LINE ? 'RIGHT SHOT' : `POWER ${Math.round(m.power * 100)}`, hx, hy + 70);
  }

  function draw(t, dt) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    const sx = shake > 0 ? (Math.random() - 0.5) * shake : 0, sy = shake > 0 ? (Math.random() - 0.5) * shake * 0.6 : 0;
    g.drawImage(staticLayer, sx * dpr * scale, sy * dpr * scale);
    g.setTransform(scale * dpr, 0, 0, scale * dpr, (ox + sx * scale) * dpr, (oy + sy * scale) * dpr);
    drawMarquee(g, t);
    g.save(); g.translate(GX, GY);
    drawBurst(g);
    drawPockets(g, t);
    for (const w of m.layout.windmills) drawWindmill(g, w);
    m.tulips.forEach((tu, i) => drawTulip(g, tu, i, t));
    drawJaws(g, t);
    drawChainLamps(g, t);
    drawDrum(g, t);
    drawBalls(g);
    drawFx(g, dt);
    // Glass over the board, and the flash.
    const gl = g.createLinearGradient(40, 0, 300, 520);
    gl.addColorStop(0, 'rgba(255,255,255,0.10)'); gl.addColorStop(0.35, 'rgba(255,255,255,0.03)'); gl.addColorStop(0.5, 'rgba(255,255,255,0.07)'); gl.addColorStop(0.56, 'rgba(255,255,255,0)');
    g.fillStyle = gl; archPath(g, 0); g.fill();
    if (m.fever()) { g.fillStyle = `hsla(${(t * 200) % 360},100%,60%,${0.05 + 0.04 * Math.sin(t * 10)})`; archPath(g, 0); g.fill(); }
    if (flash > 0.01) { g.globalAlpha = flash * 0.55; g.fillStyle = flashColor; archPath(g, 0); g.fill(); g.globalAlpha = 1; }
    g.restore();
    drawPanel(g, t);
  }

  /* ---- Events from the machine ---- */
  let rewarded = false;
  function toast(html, ms = 4200) {
    toastEl.innerHTML = html; toastEl.hidden = false;
    clearTimeout(toast.timer); toast.timer = setTimeout(() => { toastEl.hidden = true; }, ms);
  }
  const chainPlate = { x: GW / 2, y: 208 };
  function handle(ev) {
    switch (ev.type) {
      case 'launch': audio.launch(); break;
      case 'pin': audio.ping(ev.v * 40); break;
      case 'glint': if (glints.length < 36) glints.push({ x: ev.x, y: ev.y, r: ev.r, life: 1 }); break;
      case 'pocket':
        audio.payout(ev.pay, ev.lit);
        pop(`+${ev.pay}`, ev.x, ev.y - 18, ev.lit ? LAMP : '#fff', ev.lit ? 26 : 18);
        if (ev.lit) { say('Under the lamp. That one counts three times.'); sparksAt(ev.x, POCKET_TOP, LAMP, 14, 220); starburst(LAMP, 0.5); doFlash(LAMP, 0.15); doShake(3); }
        else sparksAt(ev.x, POCKET_TOP, '#fff3cf', 5, 120);
        break;
      case 'out': break;
      case 'wasted':
        audio.drain(); sparksAt(CHUTE_WALL + CHUTE_W / 2, POCKET_TOP + 20, '#8a7070', 6, 90);
        if (!handle.wastedSaid) { handle.wastedSaid = true; say('Down the chute with the attacker shut. A wasted ball. Ease off the handle.'); }
        break;
      case 'start':
        audio.start(); sparksAt(ev.x, ev.y + 6, LAMP, 18, 230); doFlash(LAMP, 0.12); doShake(2.5);
        if (!m.hot()) say(ev.banked ? 'Through the dragon’s jaws. The drum spins.' : 'Through the jaws, but four spins are already waiting.');
        break;
      case 'jaws': audio.jaws(); sparksAt(m.layout.chuckers[0].x, m.layout.chuckers[0].y - 20, LAMP, 6, 140); break;
      case 'tulip': {
        const tu = m.tulips[ev.index];
        sparksAt(tu.x, tu.y - 8, ev.wasOpen ? LAMP : TULIP_PINK, ev.wasOpen ? 14 : 8, ev.wasOpen ? 260 : 190);
        doShake(ev.wasOpen ? 2.5 : 1.5);
        audio.clack(); audio.bell(ev.wasOpen ? ev.chain : 0);
        pop(`+${ev.pay}`, tu.x, tu.y - 30, ev.wasOpen ? LAMP : '#fff', ev.wasOpen ? 20 + ev.chain * 2 : 18);
        if (ev.wasOpen && ev.chain >= 2 && !m.fullBloom()) {
          // Each link lands bigger than the last: the run-up should feel like it is going somewhere.
          pop(`CHAIN ×${ev.chain}`, chainPlate.x, chainPlate.y - 30, ev.chain >= 4 ? HOT_RED : LAMP, 22 + ev.chain * 5, 1.1, 16);
          starburst(ev.chain >= 4 ? TULIP_PINK : LAMP, 0.3 + 0.15 * ev.chain); doFlash(LAMP, 0.07 * ev.chain); doShake(1.5 * ev.chain);
        }
        if (!m.fullBloom()) say(ev.wasOpen ? `Chain of ${ev.chain}. The bell climbs a note.` : 'The tulip snaps shut on your ball. Across the board, the other two open.');
        break;
      }
      case 'bloom':
        doFlash(TULIP_PINK, 0.85); doShake(9); m.slowLeft = Math.max(m.slowLeft, 0.25);
        confetti(chainPlate.x, chainPlate.y, 90);
        for (const tu of m.tulips) sparksAt(tu.x, tu.y - 8, TULIP_PINK, 22, 320);
        starburst(TULIP_PINK, 1.3); aftershocks(TULIP_PINK, 2, () => m.fullBloom());
        audio.bloom();
        pop('FULL BLOOM!', chainPlate.x, chainPlate.y - 30, '#fff', 40, 1.8, 14);
        say('Full bloom! Every tulip hangs open for 7 seconds. Pour it in.');
        break;
      case 'chainLost': audio.chainLost(); say('The tulips fold. Too slow.'); break;
      case 'bloomEnd': audio.chainLost(); say('The petals close. It was good while it lasted.'); break;
      case 'lamp': audio.relay(); break;
      case 'spin': setBanner('', 0); break;
      case 'reelstop': audio.tick(); break;
      case 'reach': audio.reach(); doFlash(HOT_RED, 0.18); doShake(2); starburst(HOT_RED, 0.6); break;
      case 'soClose': setBanner('So close.', 1.6); break;
      case 'jackpot': {
        audio.jackpot(); setBanner('大当り!', 3);
        doFlash(LAMP, 1); doShake(12); starburst(LAMP, 1.5);
        confetti(DRUM.x + DRUM.w / 2, DRUM.y + DRUM.h + 24, 140);
        spillQueue += 40;
        if (ev.renchan <= 1) {
          aftershocks(LAMP, 3, () => m.hot());
          after(1.3, () => { if (m.hot()) { audio.hotStart(); doFlash(HOT_RED, 0.35); pop('KAKUHEN!', DRUM.x + DRUM.w / 2, DRUM.y + 150, HOT_RED, 32, 1.7, 22); } });
          say(`Jackpot! ${PAY.jackpot} balls rattle into the tray. Crank it right while the attacker’s open. The drum stays hot for ${HOT_SPINS} spins.`);
        } else {
          aftershocks(HOT_RED, 3, () => m.hot());
          pop(`${ev.renchan} IN A ROW!`, DRUM.x + DRUM.w / 2, DRUM.y + 150, LAMP, 32, 1.7, 22);
          say(`Again! ${ev.renchan} in a row, another ${PAY.jackpot} balls. The whole row of seats has gone quiet.`);
        }
        const r = onJackpot();
        toast(r
          ? `<b>Quest complete</b><span>${r.title}</span><small>+${r.xp} XP${r.rank ? ` &middot; promoted to ${r.rank}` : ''}</small>`
          : ev.renchan > 1
            ? `<b>連チャン &middot; ${ev.renchan} in a row</b><span>Another ${PAY.jackpot} balls</span><small>The drum stays hot for ${HOT_SPINS} more spins</small>`
            : `<b>大当り &middot; jackpot</b><span>Three ${ev.symbol}s! ${PAY.jackpot} balls and the attacker opens</span><small>Turn the handle past the red line: shoot right</small>`, 5200);
        rewarded = rewarded || !!r;
        break;
      }
      case 'hotEnd': audio.hotEnd(); say('The red lamps go dark. Back to honest odds.'); break;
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
    if (e.target.closest?.('button') && (e.key === ' ' || e.key === 'Enter')) return;
    if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); keyHold = true; sync(); help.classList.add('fade'); }
    else if (turnKeys[e.code]) { e.preventDefault(); keyTurn = turnKeys[e.code]; }
    else if (e.code === 'KeyM') setSound(!audio.on);
  }, { capture: true });
  on(window, 'keyup', e => {
    if (e.code === 'Space' || e.key === ' ') { keyHold = false; sync(); }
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
    if (m.fever() && gained > 0) spillQueue += gained;
    const r = BALL_R * scale, w = el.clientWidth, h = el.clientHeight, maxHeap = h * 0.3;
    spillT -= dt;
    while (spillQueue > 0 && spillT <= 0 && spill.length < 400) {
      spillQueue--; spillT += 0.018;
      const lx = 40 + Math.random() * 270, ly = 760 + Math.random() * 20;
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
        pg2.drawImage(ballSprite, x - r, y - r, r * 2, r * 2);
      }
      if (Math.random() < 0.25) audio.ping(300);
      spill.splice(i, 1);
    }
  }
  function drawSpill() {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(pile, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const r = BALL_R * scale;
    for (const b of spill) g.drawImage(ballSprite, b.x - r, b.y - r, r * 2, r * 2);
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
    shake = Math.max(0, shake - dt * 18); flash = Math.max(0, flash - dt * 2.4); burst = Math.max(0, burst - dt * 0.9);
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
  el.querySelector('[data-pk="close"]').focus({ preventScroll: true });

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
