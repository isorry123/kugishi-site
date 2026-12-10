/* Tsukikage (月影): an old-school pachinko machine for the Kugishi parlor.
   Originally from Spencer's site (isorry123.github.io/japan), reused here.
   Plain canvas 2D, no libraries.

   How it plays, like a real Showa-era machine:
     - Hold the handle (press and hold anywhere on the machine, or Space) and
       steel balls fire up the brass rail at about a hundred a minute.
       Slide up and down (or the arrow keys, or the mouse wheel) to turn the
       handle: more power sends the ball further round the rail.
     - Balls rattle down through the nails. Most fall out the bottom.
     - The tulips (red flowers) pay 3 balls, the green pockets 5. A ball in a
       closed tulip opens it wide; the next ball in closes it again.
     - The holes in the window's red pillars are warps: they drop the ball
       onto the stage right over the start pocket. Aim for them.
     - The start pocket under the centre window pays 3 balls and spins the
       three drums. Up to four spins wait their turn (the little lamps).
     - Three of a kind is a jackpot (大当り): the big gate at the bottom
       opens for six rounds, 10 balls for every ball that drops in.

   The sweet spot is about a quarter turn of the handle: balls land on the
   roof and roll into the warps. Too little power and they fall back (a
   foul, refunded); too much and they bounce off the rubber on the right.

   The machine logic (createMachine) touches no DOM, so it runs in Node for
   tests. openPachinko() wraps it in a full-screen canvas.

   Usage: openPachinko({ host, sound, onJackpot, onClose }) -> close(). */

/* ---- Board geometry (logical units; the canvas scales to fit) ---- */
export const W = 420, H = 720;
const CX = 210, CY = 262;           // centre of the round playfield
const R_OUT = 188, R_IN = 175;      // outer rail, inner rail (the launch channel runs between)
const BALL = 5, NAIL = 2;
const G = 720;                      // gravity, units/s^2 (the board leans back, so slower than free fall)
const RAIL_FROM = 100, RAIL_TO = 278; // the inner rail, in degrees (0 = right, 90 = down)
const GAP_FROM = 60, GAP_TO = 100;  // the open bottom of the outer ring: the out hole
const LAUNCH_AT = 106;
const BUMPER_AT = 344;              // the rubber at the end of the outer rail
const STEP = 1 / 240;
const FIRE_EVERY = 0.6;             // seconds between balls: 100 a minute
export const POWER_MIN = 752, POWER_MAX = 842;

const DEG = Math.PI / 180;
const polar = (r, deg) => [CX + Math.cos(deg * DEG) * r, CY + Math.sin(deg * DEG) * r];
const angOf = (x, y) => { let a = Math.atan2(y - CY, x - CX) / DEG; if (a < 0) a += 360; return a; };

/* The centre feature: a little temple roof over the drum window. */
const WIN = { x0: 150, x1: 270, y0: 172, y1: 252, roofY: 140 };
const CHUCKER = { x: CX, y: 320 };
const ATTACKER = { x0: 175, x1: 245, y: 374 };
const TULIPS = [[112, 306], [308, 306], [140, 396], [280, 396]];
const POCKETS = [[78, 352], [342, 352]];
const MILLS = [[112, 214], [308, 214]];
/* Warps: holes in the window's pillars that drop a ball onto the stage over the start pocket. */
const WARPS = [[WIN.x0 - 13, 206], [WIN.x1 + 13, 206]];

export const SYMBOLS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
export const PAY = { chucker: 3, tulip: 3, pocket: 5, attacker: 10 };
const ROUNDS = 6, ROUND_BALLS = 8, ROUND_TIME = 14;
const JACKPOT_ODDS = 1 / 8, REACH_ODDS = 0.22, MAX_HOLD = 4;

/* Seeded random for the nail layout, so the board is the same every visit. */
function seeded(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

function buildBoard() {
  const nails = [];
  const segs = [];
  const add = (x, y) => nails.push({ x, y });
  const near = (x, y, px, py, r) => Math.hypot(x - px, y - py) < r;
  const blockedAt = (x, y) =>
    Math.hypot(x - CX, y - CY) > R_IN - 13 ||
    y > 428 ||
    (x > WIN.x0 - 22 && x < WIN.x1 + 22 && y > WIN.roofY - 16 && y < WIN.y1 + 16) ||
    near(x, y, CHUCKER.x, CHUCKER.y, 26) ||
    (x > ATTACKER.x0 - 16 && x < ATTACKER.x1 + 16 && y > ATTACKER.y - 22 && y < ATTACKER.y + 16) ||
    TULIPS.some(([tx, ty]) => near(x, y, tx, ty - 4, 24)) ||
    POCKETS.some(([px, py]) => near(x, y, px, py - 2, 20)) ||
    MILLS.some(([mx, my]) => near(x, y, mx, my, 24)) ||
    WARPS.some(([wx, wy]) => near(x, y, wx, wy, 16)) ||
    // keep the top-right clear where balls come off the rail
    (angOf(x, y) > 284 && angOf(x, y) < 330 && Math.hypot(x - CX, y - CY) > R_IN - 34);
  // Heaven nails: a tight arch over the roof that splits the stream.
  for (let i = -3; i <= 3; i++) add(CX + i * 15, WIN.roofY - 20 + Math.abs(i) * 4);
  // Path nails steering balls in toward the start pocket, and its life nails.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) add(CX + s * (46 - i * 12), 280 + i * 9);
    add(CX + s * 8.5, 302);
  }
  // Guard nails for the tulips and pockets.
  for (const [tx, ty] of TULIPS) { add(tx - 9.5, ty - 1); add(tx + 9.5, ty - 1); }
  for (const [px, py] of POCKETS) { add(px - 9, py - 1); add(px + 9, py - 1); }
  // The start pocket's own posts.
  add(CHUCKER.x - 9, CHUCKER.y); add(CHUCKER.x + 9, CHUCKER.y);
  // A funnel of nails over the attacker.
  for (const s of [-1, 1]) { add(CX + s * 46, 350); }

  // Then a staggered field of nails, thinned a little so there are lanes.
  const rnd = seeded(7);
  for (let row = 0, y = 92; y < 430; row++, y += 16) {
    for (let x = 30 + (row % 2) * 10; x < 392; x += 20) {
      if (blockedAt(x, y)) continue;
      if (rnd() < 0.18 && y > 120) continue;
      // Never closer than a ball can squeeze past, so nothing gets wedged.
      if (nails.some(n => Math.hypot(n.x - x, n.y - y) < 15.5)) continue;
      add(x, y);
    }
  }
  // The centre roof and window: walls.
  const roof = [[WIN.x0 - 12, WIN.y0 + 2], [WIN.x0 + 8, WIN.y0 - 12], [CX - 26, WIN.roofY + 6], [CX, WIN.roofY], [CX + 26, WIN.roofY + 6], [WIN.x1 - 8, WIN.y0 - 12], [WIN.x1 + 12, WIN.y0 + 2]];
  for (let i = 0; i < roof.length - 1; i++) segs.push({ a: roof[i], b: roof[i + 1], e: 0.4 });
  segs.push({ a: roof[0], b: [WIN.x0 - 2, WIN.y1], e: 0.4 });
  segs.push({ a: roof[roof.length - 1], b: [WIN.x1 + 2, WIN.y1], e: 0.4 });
  segs.push({ a: [WIN.x0 - 2, WIN.y1], b: [WIN.x1 + 2, WIN.y1], e: 0.4 });
  // Rubber at the end of the outer rail: strong shots bounce back into play.
  segs.push({ a: polar(R_IN - 6, BUMPER_AT), b: polar(R_OUT + 2, BUMPER_AT), e: 0.7 });
  // The ends of the inner rail behave like posts.
  { const [x, y] = polar(R_IN, RAIL_FROM); nails.push({ x, y, r: 0.5, rail: true }); }
  return { nails, segs };
}

/* Collide a ball with a (possibly moving) point of radius pr. Returns the
   closing speed, or 0 if they don't touch. */
function hitPoint(b, px, py, pr, e, pvx = 0, pvy = 0) {
  const dx = b.x - px, dy = b.y - py, min = pr + BALL, d2 = dx * dx + dy * dy;
  if (d2 >= min * min) return 0;
  const d = Math.sqrt(d2) || 1e-6, nx = dx / d, ny = dy / d;
  b.x += nx * (min - d); b.y += ny * (min - d);
  const vn = (b.vx - pvx) * nx + (b.vy - pvy) * ny;
  if (vn >= 0) return 0;
  b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny;
  // Nails are never quite straight: a touch of chaos so no two balls fall alike.
  b.vx += (Math.random() - 0.5) * 6; b.vy += (Math.random() - 0.5) * 2;
  return -vn;
}
function hitSeg(b, s) {
  const [ax, ay] = s.a, [bx, by] = s.b, ex = bx - ax, ey = by - ay;
  const t = Math.max(0, Math.min(1, ((b.x - ax) * ex + (b.y - ay) * ey) / (ex * ex + ey * ey)));
  return hitPoint(b, ax + ex * t, ay + ey * t, 0, s.e);
}
function inArc(a, from, to) { return a >= from && a <= to; }

export function createMachine({ rand = Math.random } = {}) {
  const board = buildBoard();
  // A grid of nails for quick lookups.
  const CELL = 16, grid = new Map();
  for (const n of board.nails) {
    const k = `${Math.floor(n.x / CELL)},${Math.floor(n.y / CELL)}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(n);
  }
  const m = {
    board, balls: [], credits: 250, bought: 250, fired: 0, won: 0,
    power: 0.5, firing: false, fireClock: FIRE_EVERY,
    tulips: TULIPS.map(([x, y]) => ({ x, y, open: false, flap: 0 })),
    mills: MILLS.map(([x, y]) => ({ x, y, a: 0, w: 1.2 })),
    holds: 0, reels: [0, 0, 0].map(() => ({ pos: Math.floor(rand() * SYMBOLS.length), speed: 0, state: 'still', from: 0, to: 0, t: 0, dur: 0 })),
    spin: null, reach: false,
    fever: null, jackpots: 0,
    events: [], // { type, x, y, pay } for the screen to show (and tests to count)
    time: 0,
  };
  const emit = ev => m.events.push(ev);

  function launch() {
    if (m.credits <= 0) return false;
    m.credits--; m.fired++;
    const r = (R_IN + R_OUT) / 2, [x, y] = polar(r, LAUNCH_AT);
    // A real handle is never perfectly steady.
    const v = (POWER_MIN + (POWER_MAX - POWER_MIN) * m.power) * (1 + (rand() - 0.5) * 0.012);
    const tx = -Math.sin(LAUNCH_AT * DEG), ty = Math.cos(LAUNCH_AT * DEG);
    m.balls.push({ x, y, vx: tx * v, vy: ty * v, still: 0, id: m.fired });
    emit({ type: 'launch' });
    return true;
  }

  function pay(kind, x, y) {
    const n = PAY[kind];
    m.credits += n; m.won += n;
    emit({ type: kind, x, y, pay: n });
  }

  function startSpin() {
    const jackpot = rand() < JACKPOT_ODDS;
    const n = SYMBOLS.length;
    let result;
    if (jackpot) { const s = Math.floor(rand() * n); result = [s, s, s]; }
    else if (rand() < REACH_ODDS) {
      const s = Math.floor(rand() * n), off = rand() < 0.5 ? 1 : n - 1; // miss by one: the cruellest
      result = [s, (s + off) % n, s];
    } else {
      const a = Math.floor(rand() * n);
      let c = Math.floor(rand() * n); if (c === a) c = (c + 1 + Math.floor(rand() * (n - 1))) % n;
      result = [a, Math.floor(rand() * n), c];
    }
    const reach = result[0] === result[2];
    // Left stops first, then right; the middle last, slowly if it's a reach.
    m.spin = { result, t: 0, stops: [1.1, reach ? 4.6 : 2.3, 1.7], jackpot, reach };
    m.reach = false;
    for (const r of m.reels) { r.state = 'spin'; r.speed = 16 + rand() * 3; }
    emit({ type: 'spin' });
  }

  function updateReels(dt) {
    if (!m.spin && m.holds > 0 && !m.fever) { m.holds--; startSpin(); }
    const n = SYMBOLS.length;
    for (const r of m.reels) {
      if (r.state === 'spin') r.pos = (r.pos + r.speed * dt) % n;
      else if (r.state === 'stop') {
        r.t += dt;
        const k = Math.min(1, r.t / r.dur), c = 1.7; // ease out with a little overshoot
        const e = 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2);
        r.pos = r.from + (r.to - r.from) * e;
        if (k >= 1) { r.state = 'still'; r.pos = ((r.to % n) + n) % n; emit({ type: 'reelstop' }); }
      }
    }
    if (!m.spin) return;
    const s = m.spin;
    s.t += dt;
    m.reels.forEach((r, i) => {
      if (r.state !== 'spin' || s.t < s.stops[i]) return;
      // Slow the middle drum to a crawl during a reach.
      if (i === 1 && s.reach && s.t < s.stops[1] - 0.2) return;
      let to = Math.ceil(r.pos) + 2;
      while (((to % n) + n) % n !== s.result[i]) to++;
      Object.assign(r, { state: 'stop', from: r.pos, to, t: 0, dur: i === 1 && s.reach ? 0.9 : 0.45 });
    });
    if (s.reach && !m.reach && m.reels[0].state !== 'spin' && m.reels[2].state !== 'spin') {
      m.reach = true; m.reels[1].speed = 5; emit({ type: 'reach' });
    }
    if (m.reels.every(r => r.state === 'still')) {
      m.spin = null; m.reach = false;
      if (s.jackpot) {
        m.jackpots++;
        m.fever = { round: 1, count: 0, t: 0, open: false, pause: 1.6, symbol: s.result[0] };
        emit({ type: 'jackpot', symbol: s.result[0] });
      } else emit({ type: 'miss' });
    }
  }

  function updateFever(dt) {
    const f = m.fever;
    if (!f) return;
    if (!f.open) {
      f.pause -= dt;
      if (f.pause <= 0) { f.open = true; f.t = 0; f.count = 0; emit({ type: 'round', round: f.round }); }
      return;
    }
    f.t += dt;
    if (f.count >= ROUND_BALLS || f.t >= ROUND_TIME) {
      f.open = false;
      if (f.round >= ROUNDS) { m.fever = null; emit({ type: 'feverEnd' }); return; }
      f.round++; f.pause = 1.2;
    }
  }

  function stepBall(b, h) {
    b.vy += G * h;
    b.x += b.vx * h; b.y += b.vy * h;
    const dx = b.x - CX, dy = b.y - CY, d = Math.hypot(dx, dy), a = angOf(b.x, b.y);
    let bump = 0;
    // Outer ring (open at the bottom).
    if (d > R_OUT - BALL && !inArc(a, GAP_FROM, GAP_TO)) {
      const nx = dx / d, ny = dy / d;
      b.x = CX + nx * (R_OUT - BALL); b.y = CY + ny * (R_OUT - BALL);
      const vn = b.vx * nx + b.vy * ny;
      if (vn > 0) { b.vx -= 1.25 * vn * nx; b.vy -= 1.25 * vn * ny; if (vn > 60) bump = vn; }
    }
    // Inner rail: a thin wall from both sides.
    if (inArc(a, RAIL_FROM, RAIL_TO) && Math.abs(d - R_IN) < BALL) {
      const side = d > R_IN ? 1 : -1, nx = dx / d, ny = dy / d;
      const want = R_IN + side * BALL;
      b.x = CX + nx * want; b.y = CY + ny * want;
      const vn = (b.vx * nx + b.vy * ny) * side;
      if (vn < 0) { b.vx -= 1.3 * vn * nx * side; b.vy -= 1.3 * vn * ny * side; }
    }
    // Rolling along the rail costs a little.
    if (d > R_IN) { b.vx *= 0.9996; b.vy *= 0.9996; }
    // Foul: too weak to clear the rail, it rolls back to the tray.
    if (d > R_IN && inArc(a, RAIL_FROM - 2, LAUNCH_AT - 2) && b.vy > 0) return 'foul';
    if (b.y > CY + R_OUT + 8) return 'out';
    // Nails.
    const gx = Math.floor(b.x / CELL), gy = Math.floor(b.y / CELL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const list = grid.get(`${gx + i},${gy + j}`);
      if (list) for (const n of list) bump = Math.max(bump, hitPoint(b, n.x, n.y, n.r || NAIL, 0.45));
    }
    for (const s of board.segs) bump = Math.max(bump, hitSeg(b, s));
    // Tulip wings, when open.
    for (const t of m.tulips) if (t.flap > 0.5) {
      for (const s of [-1, 1]) bump = Math.max(bump, hitSeg(b, { a: [t.x + s * 9.5, t.y - 1], b: [t.x + s * 19, t.y - 15], e: 0.35 }));
    }
    // Windmills: four spinning arms round a hub.
    for (const ml of m.mills) {
      if (Math.abs(b.x - ml.x) > 20 || Math.abs(b.y - ml.y) > 20) continue;
      bump = Math.max(bump, hitPoint(b, ml.x, ml.y, 3, 0.4));
      for (let k = 0; k < 4; k++) {
        const ang = ml.a + k * Math.PI / 2, ex = Math.cos(ang) * 11, ey = Math.sin(ang) * 11;
        const t = Math.max(0, Math.min(1, ((b.x - ml.x) * ex + (b.y - ml.y) * ey) / 121));
        const px = ml.x + ex * t, py = ml.y + ey * t, rx = px - ml.x, ry = py - ml.y;
        const bvx = b.vx, bvy = b.vy;
        const v = hitPoint(b, px, py, 1.4, 0.35, -ml.w * ry, ml.w * rx);
        if (v) { ml.w += (rx * -(b.vy - bvy) - ry * -(b.vx - bvx)) * 0.0009; ml.w = Math.max(-30, Math.min(30, ml.w)); bump = Math.max(bump, v); }
      }
    }
    // Closed attacker: a shallow ridge balls roll off.
    if (!(m.fever && m.fever.open)) {
      bump = Math.max(bump, hitSeg(b, { a: [ATTACKER.x0, ATTACKER.y + 3], b: [CX, ATTACKER.y - 2], e: 0.3 }));
      bump = Math.max(bump, hitSeg(b, { a: [CX, ATTACKER.y - 2], b: [ATTACKER.x1, ATTACKER.y + 3], e: 0.3 }));
    }
    if (bump > 40) b.bump = bump;
    // Pockets: falling into the mouth of one.
    if (b.vy > 0) {
      for (const [wx, wy] of WARPS) if (Math.abs(b.x - wx) < 2.5 && Math.abs(b.y - wy) < 4) {
        b.x = CX + (rand() - 0.5) * 44; b.y = WIN.y1 + 9; b.vx = (rand() - 0.5) * 110; b.vy = 30;
        emit({ type: 'warp', x: wx, y: wy });
      }
      for (const t of m.tulips) {
        if (Math.abs(b.x - t.x) < (t.open ? 6.5 : 3) && b.y > t.y - 3 && b.y < t.y + 5) {
          t.open = !t.open; return { pocket: 'tulip', x: t.x, y: t.y };
        }
      }
      for (const [px, py] of POCKETS) if (Math.abs(b.x - px) < 3 && b.y > py - 3 && b.y < py + 5) return { pocket: 'pocket', x: px, y: py };
      if (Math.abs(b.x - CHUCKER.x) < 4 && b.y > CHUCKER.y - 2 && b.y < CHUCKER.y + 6) return { pocket: 'chucker', x: CHUCKER.x, y: CHUCKER.y };
      if (m.fever && m.fever.open && b.x > ATTACKER.x0 && b.x < ATTACKER.x1 && b.y > ATTACKER.y - 2 && b.y < ATTACKER.y + 8) return { pocket: 'attacker', x: b.x, y: ATTACKER.y };
    }
    return null;
  }

  function step(h) {
    m.time += h;
    if (m.firing) {
      m.fireClock += h;
      if (m.fireClock >= FIRE_EVERY && launch()) m.fireClock = 0;
    } else m.fireClock = Math.min(m.fireClock + h, FIRE_EVERY);
    for (const ml of m.mills) { ml.a += ml.w * h; ml.w *= Math.pow(0.6, h); if (Math.abs(ml.w) < 0.6) ml.w = 0.6 * Math.sign(ml.w || 1); }
    for (const t of m.tulips) t.flap += ((t.open ? 1 : 0) - t.flap) * Math.min(1, h * 14);
    // Balls touching balls (equal masses, a soft knock).
    const bs = m.balls;
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const p = bs[i], q = bs[j], dx = q.x - p.x, dy = q.y - p.y, d2 = dx * dx + dy * dy;
      if (d2 >= 4 * BALL * BALL || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, o = (2 * BALL - d) / 2;
      p.x -= nx * o; p.y -= ny * o; q.x += nx * o; q.y += ny * o;
      const vn = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
      if (vn < 0) { const j2 = -0.75 * vn; p.vx -= j2 * nx; p.vy -= j2 * ny; q.vx += j2 * nx; q.vy += j2 * ny; }
    }
    for (let i = bs.length - 1; i >= 0; i--) {
      const b = bs[i], r = stepBall(b, h);
      // A ball that somehow comes to rest gets a nudge.
      if (Math.hypot(b.vx, b.vy) < 25) { b.still += h; if (b.still > 0.8) { b.kicks = (b.kicks || 0) + 1; b.y -= 2; b.vx += (rand() < 0.5 ? -1 : 1) * (60 + 40 * b.kicks); b.vy -= 30 * b.kicks; b.still = 0; } } else b.still = 0;
      if (!r) continue;
      bs.splice(i, 1);
      if (r === 'out') emit({ type: 'out' });
      else if (r === 'foul') { m.credits++; m.fired--; emit({ type: 'foul' }); }
      else {
        pay(r.pocket, r.x, r.y);
        if (r.pocket === 'chucker') { if (m.holds < MAX_HOLD) m.holds++; }
        if (r.pocket === 'attacker' && m.fever) m.fever.count++;
      }
    }
    updateReels(h);
    updateFever(h);
  }

  m.update = dt => {
    m.acc = (m.acc || 0) + Math.min(dt, 0.1);
    while (m.acc >= STEP) { step(STEP); m.acc -= STEP; }
  };
  m.buy = (n = 250) => { m.credits += n; m.bought += n; };
  m.launch = launch;
  return m;
}

/* ================= The screen ================= */

const css = `
.pk { position: absolute; inset: 0; z-index: 8; background: radial-gradient(ellipse at 50% 30%, #2a0d22 0%, #0c0610 70%); touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; overflow: hidden; }
.pk canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
.pk-top { position: absolute; top: max(0.75rem, env(safe-area-inset-top)); left: max(0.75rem, env(safe-area-inset-left)); right: max(0.75rem, env(safe-area-inset-right)); display: flex; justify-content: space-between; gap: 0.5rem; pointer-events: none; z-index: 2; }
.pk-top > * { pointer-events: auto; }
.pk-btn { font-family: var(--font-mono, ui-monospace, monospace); font-size: 0.88rem; color: #ffe2b8; background: rgba(30, 8, 20, 0.72); border: 1px solid rgba(255, 140, 120, 0.75); border-radius: 8px; padding: 0.55rem 0.85rem; cursor: pointer; backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); }
.pk-btn:hover, .pk-btn:focus-visible { border-color: #ffe2b8; box-shadow: 0 0 12px rgba(255, 120, 120, 0.5); outline: none; }
.pk-btn[aria-pressed="true"] { color: #b8e8ff; border-color: #b8e8ff; }
.pk-help { position: absolute; left: 50%; bottom: max(0.8rem, env(safe-area-inset-bottom)); transform: translateX(-50%); width: max-content; max-width: calc(100vw - 2rem); text-align: center; font-family: var(--font-mono, ui-monospace, monospace); font-size: 0.8rem; color: #f6ecd8; background: rgba(30, 8, 20, 0.74); border: 1px solid rgba(255, 140, 120, 0.45); border-radius: 8px; padding: 0.45rem 0.85rem; pointer-events: none; transition: opacity 0.8s; z-index: 2; }
.pk-help.fade { opacity: 0; }
.pk-buy { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); display: grid; gap: 0.6rem; justify-items: center; text-align: center; padding: 1.1rem 1.4rem; background: rgba(30, 8, 20, 0.9); border: 1px solid #ff8a7a; border-radius: 10px; font-family: Georgia, serif; color: #ffe2b8; z-index: 3; }
.pk-buy[hidden], .pk-toast[hidden] { display: none; }
.pk-buy p { margin: 0; }
.pk-toast { position: absolute; left: 50%; top: max(4rem, calc(env(safe-area-inset-top) + 3.2rem)); transform: translateX(-50%); display: grid; gap: 0.15rem; text-align: center; padding: 0.7rem 1.2rem; min-width: 14rem; background: linear-gradient(180deg, rgba(60, 40, 8, 0.95), rgba(30, 18, 4, 0.95)); border: 1px solid #f2c45a; border-radius: 10px; color: #fff3cf; font-family: var(--font-mono, ui-monospace, monospace); z-index: 3; box-shadow: 0 0 24px rgba(242, 196, 90, 0.45); animation: pk-in 0.4s ease-out; }
.pk-toast b { font-size: 0.72rem; letter-spacing: 0.2em; text-transform: uppercase; color: #f2c45a; }
.pk-toast span { font-family: Georgia, serif; font-size: 1.05rem; }
.pk-toast small { color: #f2c45a; }
@keyframes pk-in { from { opacity: 0; transform: translate(-50%, -8px); } }
`;

const GOLD = '#e8b84a';
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }

class ParlorAudio {
  constructor() { this.ctx = null; this.on = false; this.lastPing = 0; }
  enable() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination);
    }
    this.ctx.resume?.(); this.on = true; return true;
  }
  disable() { this.on = false; }
  tone(f, dur, { type = 'sine', vol = 0.2, at = 0, slide = 0 } = {}) {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  ping(strength) { // steel on brass
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime; if (now - this.lastPing < 0.025) return; this.lastPing = now;
    const v = Math.min(0.05, strength / 6000);
    this.tone(2400 + Math.random() * 1800, 0.05, { type: 'triangle', vol: v });
  }
  launch() { this.tone(180, 0.06, { type: 'square', vol: 0.03, slide: 2.5 }); }
  win(n) { [0, 0.06, 0.12].forEach((at, i) => this.tone(880 * Math.pow(1.26, i) * (n > 10 ? 1.5 : 1), 0.12, { type: 'square', vol: 0.05, at })); }
  tick() { this.tone(1300, 0.025, { type: 'square', vol: 0.025 }); }
  reach() { [0, 0.15, 0.3, 0.45].forEach((at, i) => this.tone(i % 2 ? 660 : 880, 0.13, { type: 'sawtooth', vol: 0.05, at })); }
  jackpot() { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.22, { type: 'square', vol: 0.06, at: i * 0.11 })); }
  close() { try { this.ctx?.close(); } catch (e) { /* already closed */ } }
}

export function openPachinko({ host, sound = false, onJackpot = () => {}, onFeverEnd = () => {}, onClose = () => {} }) {
  const ac = new AbortController();
  const on = (el, ev, fn, opt = {}) => el.addEventListener(ev, fn, { ...opt, signal: ac.signal });
  const touch = matchMedia('(pointer: coarse)').matches;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = document.createElement('div');
  el.className = 'pk';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Pachinko machine. Hold to shoot balls, slide up or down to change the power. Escape to leave.');
  el.innerHTML = `<style>${css}</style>
    <canvas aria-hidden="true"></canvas>
    <div class="pk-top">
      <button type="button" class="pk-btn" data-pk="close">&larr; Back to the floor</button>
      <button type="button" class="pk-btn" data-pk="sound" aria-pressed="false">&#128263; Sound off</button>
    </div>
    <div class="pk-help">${touch ? 'Hold to shoot &middot; slide up or down to turn the handle' : 'Hold the mouse or Space to shoot &middot; drag, wheel or &uarr;&darr; to turn the handle &middot; Esc to leave'}</div>
    <div class="pk-buy" hidden><p>Out of balls.</p><p><small>The attendant tops up your tray. It&rsquo;s on the house.</small></p><button type="button" class="pk-btn" data-pk="buy">Another 250 balls</button></div>
    <div class="pk-toast" hidden role="status"></div>`;
  host.appendChild(el);
  const cv = el.querySelector('canvas'), g = cv.getContext('2d');
  const help = el.querySelector('.pk-help'), buyEl = el.querySelector('.pk-buy'), toastEl = el.querySelector('.pk-toast'), soundBtn = el.querySelector('[data-pk="sound"]');
  setTimeout(() => help.classList.add('fade'), 8000);

  const m = createMachine();
  try { const p = parseFloat(localStorage.getItem('pachinko-power')); if (p >= 0 && p <= 1) m.power = p; } catch (e) { /* fine */ }
  const audio = new ParlorAudio();
  const setSound = v => {
    if (v) audio.enable(); else audio.disable();
    soundBtn.setAttribute('aria-pressed', String(audio.on));
    soundBtn.innerHTML = audio.on ? '&#128266; Sound on' : '&#128263; Sound off';
  };
  if (sound) setSound(true);

  /* ---- Layout ---- */
  let scale = 1, ox = 0, oy = 0, dpr = 1;
  const staticLayer = document.createElement('canvas'), sg = staticLayer.getContext('2d');
  const ballSprite = document.createElement('canvas');
  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    const w = el.clientWidth, h = el.clientHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const top = 56, bottom = 30;
    scale = Math.min(w / W, (h - top - bottom) / H);
    ox = (w - W * scale) / 2; oy = top + Math.max(0, (h - top - bottom - H * scale) / 2);
    paintStatic();
    paintBall();
    resetPile();
  }

  function paintBall() {
    const s = Math.ceil(BALL * 2 * scale * dpr) + 2;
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
    // Cabinet: red lacquer with gold trim.
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.7)'; c.shadowBlur = 30; c.shadowOffsetY = 12;
    const body = c.createLinearGradient(0, 0, W, 0);
    body.addColorStop(0, '#5a0a10'); body.addColorStop(0.5, '#9a1620'); body.addColorStop(1, '#4a080c');
    c.fillStyle = body; rr(c, 0, 0, W, H, 18); c.fill();
    c.restore();
    c.strokeStyle = GOLD; c.lineWidth = 3; rr(c, 4, 4, W - 8, H - 8, 15); c.stroke();
    c.strokeStyle = 'rgba(232,184,74,0.4)'; c.lineWidth = 1; rr(c, 10, 10, W - 20, H - 20, 12); c.stroke();
    // Marquee.
    const mq = c.createLinearGradient(0, 14, 0, 58);
    mq.addColorStop(0, '#120a10'); mq.addColorStop(1, '#2a0e18');
    c.fillStyle = mq; rr(c, 24, 14, W - 48, 44, 10); c.fill();
    c.strokeStyle = GOLD; c.lineWidth = 1.5; c.stroke();
    // Chrome bezel round the playfield.
    const bez = c.createLinearGradient(CX - 200, CY - 200, CX + 200, CY + 200);
    bez.addColorStop(0, '#f4f6fa'); bez.addColorStop(0.3, '#8a929e'); bez.addColorStop(0.55, '#e8ecf2'); bez.addColorStop(0.8, '#5a626e'); bez.addColorStop(1, '#c8d0da');
    c.fillStyle = bez; c.beginPath(); c.arc(CX, CY, R_OUT + 12, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#1a1014'; c.beginPath(); c.arc(CX, CY, R_OUT + 4, 0, Math.PI * 2); c.fill();
    // The board: indigo night, a gold moon, waves.
    c.save();
    c.beginPath(); c.arc(CX, CY, R_OUT + 3, 0, Math.PI * 2); c.clip();
    const sky = c.createRadialGradient(CX, CY - 60, 20, CX, CY, R_OUT + 20);
    sky.addColorStop(0, '#2b4a8a'); sky.addColorStop(0.6, '#16264e'); sky.addColorStop(1, '#0a1230');
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    // Moon behind the top-left nails.
    const moon = c.createRadialGradient(118, 128, 4, 118, 128, 46);
    moon.addColorStop(0, 'rgba(255,240,190,0.95)'); moon.addColorStop(0.7, 'rgba(255,214,120,0.75)'); moon.addColorStop(1, 'rgba(255,214,120,0)');
    c.fillStyle = moon; c.beginPath(); c.arc(118, 128, 46, 0, Math.PI * 2); c.fill();
    // Seigaiha waves across the lower board.
    c.lineWidth = 1.2;
    for (let row = 0, y = 330; y < 470; row++, y += 11) {
      for (let x = (row % 2) * 11 - 11; x < W + 22; x += 22) {
        for (let k = 3; k >= 1; k--) {
          c.strokeStyle = `rgba(140,190,255,${0.07 + k * 0.035})`;
          c.fillStyle = k === 3 ? '#122450' : 'transparent';
          c.beginPath(); c.arc(x, y, k * 3.6, Math.PI, 0); if (k === 3) c.fill(); c.stroke();
        }
      }
    }
    // A few cherry petals painted on.
    const petal = (x, y, r, rot) => { c.save(); c.translate(x, y); c.rotate(rot); c.fillStyle = 'rgba(255,170,200,0.55)'; c.beginPath(); c.ellipse(0, 0, r, r * 0.55, 0, 0, Math.PI * 2); c.fill(); c.restore(); };
    [[300, 120, 4, 0.4], [330, 170, 3, 1.2], [70, 250, 3.5, 2], [355, 270, 3, 0.2], [60, 190, 2.5, 1], [250, 112, 2.5, 2.4]].forEach(p => petal(...p));
    c.restore();
    // Brass rails.
    const brass = c.createLinearGradient(0, 70, 0, 460);
    brass.addColorStop(0, '#fff0b8'); brass.addColorStop(0.5, '#c8962e'); brass.addColorStop(1, '#f0d27a');
    c.strokeStyle = brass; c.lineWidth = 3.4;
    c.beginPath(); c.arc(CX, CY, R_OUT + 1.5, GAP_TO * DEG, (GAP_FROM + 360) * DEG); c.stroke();
    c.lineWidth = 2.6;
    c.beginPath(); c.arc(CX, CY, R_IN, RAIL_FROM * DEG, RAIL_TO * DEG); c.stroke();
    // The rubber stop at the end of the outer rail.
    const [b1x, b1y] = polar(R_IN - 6, BUMPER_AT), [b2x, b2y] = polar(R_OUT + 2, BUMPER_AT);
    c.strokeStyle = '#1a1a1a'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(b1x, b1y); c.lineTo(b2x, b2y); c.stroke(); c.lineCap = 'butt';
    // Out hole.
    const outG = c.createRadialGradient(CX, CY + R_OUT - 4, 2, CX, CY + R_OUT - 4, 26);
    outG.addColorStop(0, '#000'); outG.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = outG; c.beginPath(); c.arc(CX, CY + R_OUT - 4, 26, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(232,184,74,0.75)'; c.font = `700 9px ${'Georgia, serif'}`; c.textAlign = 'center'; c.fillText('OUT', CX, CY + R_OUT - 8);
    // Side pockets: little brass cups.
    for (const [px, py] of POCKETS) cup(c, px, py, '#2e8a5a', String(PAY.pocket));
    // Start pocket.
    cup(c, CHUCKER.x, CHUCKER.y, '#d8a020', 'START');
    // The roof over the drum window.
    roofArt(c);
    // Nails, each with its shadow on the board.
    for (const n of m.board.nails) {
      if (n.rail) continue;
      c.fillStyle = 'rgba(0,0,0,0.45)'; c.beginPath(); c.arc(n.x + 1.4, n.y + 1.8, NAIL + 0.3, 0, Math.PI * 2); c.fill();
      const ng = c.createRadialGradient(n.x - 0.7, n.y - 0.7, 0.2, n.x, n.y, NAIL + 0.4);
      ng.addColorStop(0, '#fff6d0'); ng.addColorStop(0.5, '#d4a440'); ng.addColorStop(1, '#6a4a12');
      c.fillStyle = ng; c.beginPath(); c.arc(n.x, n.y, NAIL + 0.4, 0, Math.PI * 2); c.fill();
    }
    // Lower panel: tray, counter plate, handle plate.
    const tray = c.createLinearGradient(0, 480, 0, 600);
    tray.addColorStop(0, '#f2f4f8'); tray.addColorStop(0.45, '#a8b0bc'); tray.addColorStop(1, '#5a626e');
    c.fillStyle = tray; rr(c, 30, 484, 260, 92, 20); c.fill();
    c.fillStyle = '#20242c'; rr(c, 40, 494, 240, 64, 14); c.fill();
    c.fillStyle = '#0c0608'; rr(c, 30, 600, 170, 60, 10); c.fill();
    c.strokeStyle = GOLD; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = GOLD; c.font = `700 10px Georgia, serif`; c.textAlign = 'left';
    c.fillText('玉  BALLS', 42, 616);
    c.fillStyle = 'rgba(232,184,74,0.75)'; c.font = `9px Georgia, serif`; c.textAlign = 'center';
    c.fillText(`START ${PAY.chucker}  ·  TULIP ${PAY.tulip}  ·  POCKET ${PAY.pocket}  ·  GATE ${PAY.attacker}`, W / 2, 700);
    // Handle plate.
    const hp = c.createRadialGradient(350, 618, 10, 350, 618, 56);
    hp.addColorStop(0, '#3a0a10'); hp.addColorStop(1, '#1a0408');
    c.fillStyle = hp; c.beginPath(); c.arc(350, 618, 54, 0, Math.PI * 2); c.fill();
    c.strokeStyle = GOLD; c.lineWidth = 1.5; c.stroke();
  }
  function cup(c, x, y, color, label) {
    c.fillStyle = 'rgba(0,0,0,0.5)'; rr(c, x - 9, y - 1, 18, 12, 4); c.fill();
    const g2 = c.createLinearGradient(x - 10, y, x + 10, y);
    g2.addColorStop(0, '#6a4a12'); g2.addColorStop(0.5, '#f8e098'); g2.addColorStop(1, '#6a4a12');
    c.fillStyle = g2; rr(c, x - 10, y + 2, 20, 9, 3); c.fill();
    c.fillStyle = color; rr(c, x - 7, y + 4, 14, 5, 2); c.fill();
    c.fillStyle = '#fff3cf'; c.font = `700 ${label.length > 2 ? 5 : 6}px Georgia, serif`; c.textAlign = 'center'; c.fillText(label, x, y + 8.4);
  }
  function roofArt(c) {
    // Gold frame round the window.
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 8; c.shadowOffsetY = 3;
    const fr = c.createLinearGradient(WIN.x0, WIN.y0, WIN.x1, WIN.y1);
    fr.addColorStop(0, '#fff0b8'); fr.addColorStop(0.4, '#b8862a'); fr.addColorStop(0.7, '#f4d47a'); fr.addColorStop(1, '#8a5e18');
    c.fillStyle = fr; rr(c, WIN.x0 - 6, WIN.y0 - 4, WIN.x1 - WIN.x0 + 12, WIN.y1 - WIN.y0 + 8, 6); c.fill();
    c.restore();
    // Red pillars.
    c.fillStyle = '#b81e24';
    c.fillRect(WIN.x0 - 6, WIN.y0, 6, WIN.y1 - WIN.y0); c.fillRect(WIN.x1, WIN.y0, 6, WIN.y1 - WIN.y0);
    // The curved temple roof.
    c.fillStyle = '#1c2230';
    c.beginPath();
    c.moveTo(WIN.x0 - 14, WIN.y0 + 3);
    c.quadraticCurveTo(WIN.x0 + 4, WIN.y0 - 8, CX - 26, WIN.roofY + 6);
    c.lineTo(CX, WIN.roofY - 2); c.lineTo(CX + 26, WIN.roofY + 6);
    c.quadraticCurveTo(WIN.x1 - 4, WIN.y0 - 8, WIN.x1 + 14, WIN.y0 + 3);
    c.lineTo(WIN.x1 + 6, WIN.y0 + 2); c.lineTo(WIN.x0 - 6, WIN.y0 + 2); c.closePath(); c.fill();
    c.strokeStyle = GOLD; c.lineWidth = 1.6; c.stroke();
    // Roof tiles.
    c.strokeStyle = 'rgba(232,184,74,0.35)'; c.lineWidth = 0.8;
    for (let x = WIN.x0; x <= WIN.x1; x += 8) { c.beginPath(); c.moveTo(x, WIN.y0 + 1); c.lineTo(CX + (x - CX) * 0.4, WIN.roofY + 6); c.stroke(); }
    // The warp holes beside the window: a gold-rimmed mouth on each side.
    for (const [wx, wy] of WARPS) {
      c.fillStyle = '#05060c'; c.beginPath(); c.arc(wx, wy, 5, 0, Math.PI * 2); c.fill();
      c.strokeStyle = GOLD; c.lineWidth = 1.6; c.beginPath(); c.arc(wx, wy, 6, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = 'rgba(232,184,74,0.6)'; c.lineWidth = 1; c.beginPath(); c.moveTo(wx, wy + 6); c.lineTo(wx + (wx < CX ? 7 : -7), wy + 30); c.stroke();
    }
    // Name plaque.
    c.fillStyle = '#120a10'; rr(c, CX - 22, WIN.roofY + 9, 44, 15, 3); c.fill();
    c.strokeStyle = GOLD; c.lineWidth = 1; c.stroke();
    c.fillStyle = GOLD; c.font = `700 10px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif`; c.textAlign = 'center'; c.fillText('月影', CX, WIN.roofY + 20.5);
  }

  /* ---- Dynamic drawing ---- */
  const floaters = []; // "+10" numbers that drift up from pockets
  const flashes = [];  // pocket glows
  let lights = 0, shake = 0;
  const symColor = i => ['#e8303a', '#2a7ae0', '#e8303a', '#22a060', '#e8a020', '#2a7ae0', '#e8303a', '#22a060', '#a040d0'][i];

  function drawReels(c, t) {
    const x0 = WIN.x0, y0 = WIN.y0, w = WIN.x1 - WIN.x0, h = WIN.y1 - WIN.y0;
    c.save();
    rr(c, x0, y0, w, h, 3); c.clip();
    c.fillStyle = '#05060c'; c.fillRect(x0, y0, w, h);
    const rw = (w - 8) / 3, n = SYMBOLS.length;
    m.reels.forEach((r, i) => {
      const rx = x0 + 4 + i * rw;
      // The drum: a cream strip, shaded like a cylinder.
      const dg = c.createLinearGradient(0, y0, 0, y0 + h);
      dg.addColorStop(0, '#3a3428'); dg.addColorStop(0.2, '#e8dcc0'); dg.addColorStop(0.5, '#fffaf0'); dg.addColorStop(0.8, '#e8dcc0'); dg.addColorStop(1, '#3a3428');
      c.fillStyle = dg; c.fillRect(rx + 1.5, y0, rw - 3, h);
      const base = Math.floor(r.pos), frac = r.pos - base, rowH = h / 2.3;
      for (let k = -2; k <= 2; k++) {
        const idx = (((base + k) % n) + n) % n;
        const yy = y0 + h / 2 + (k - frac) * rowH;
        const off = (yy - (y0 + h / 2)) / (h / 2);
        if (Math.abs(off) > 1.25) continue;
        const sy = Math.cos(Math.min(1.3, Math.abs(off)) * 1.1);
        c.save(); c.translate(rx + rw / 2, yy); c.scale(1, Math.max(0.2, sy));
        const big = m.fever && i >= 0;
        c.font = `900 ${rowH * 0.82}px Georgia, "Times New Roman", serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.lineWidth = 3; c.strokeStyle = '#1a1010'; c.strokeText(SYMBOLS[idx], 0, 1);
        c.fillStyle = symColor(idx); c.fillText(SYMBOLS[idx], 0, 1);
        if (big && Math.abs(off) < 0.2 && Math.sin(t * 10) > 0) { c.fillStyle = 'rgba(255,255,200,0.35)'; c.fillText(SYMBOLS[idx], 0, 1); }
        c.restore();
      }
      // Motion blur while spinning.
      if (r.state === 'spin' && r.speed > 8) { c.fillStyle = 'rgba(255,250,235,0.35)'; c.fillRect(rx + 1.5, y0, rw - 3, h); }
    });
    // Payline and glass.
    c.strokeStyle = m.reach ? `rgba(255,60,60,${0.5 + 0.5 * Math.sin(t * 14)})` : 'rgba(255,60,60,0.55)';
    c.lineWidth = 1.2; c.beginPath(); c.moveTo(x0, y0 + h / 2); c.lineTo(x0 + w, y0 + h / 2); c.stroke();
    const gl = c.createLinearGradient(x0, y0, x0 + w * 0.6, y0 + h);
    gl.addColorStop(0, 'rgba(255,255,255,0.18)'); gl.addColorStop(0.4, 'rgba(255,255,255,0.02)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gl; c.fillRect(x0, y0, w, h);
    // Banners.
    const banner = (text, color, size = 22) => {
      c.save(); c.translate(CX, y0 + h / 2); const s = 1 + 0.06 * Math.sin(t * 12); c.scale(s, s);
      c.font = `900 ${size}px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 5; c.strokeStyle = '#1a0408'; c.strokeText(text, 0, 0); c.fillStyle = color; c.fillText(text, 0, 0); c.restore();
    };
    if (m.reach) { c.fillStyle = 'rgba(120,0,0,0.25)'; c.fillRect(x0, y0, w, h); banner('リーチ!', '#ffe14a'); }
    if (m.fever) {
      c.fillStyle = `hsla(${(t * 200) % 360},90%,50%,0.25)`; c.fillRect(x0, y0, w, h);
      banner(m.fever.open ? `ROUND ${m.fever.round}/${ROUNDS}` : '大当り!', m.fever.open ? '#fff3cf' : '#ffe14a', m.fever.open ? 16 : 26);
      if (m.fever.open) { c.font = '700 9px Georgia, serif'; c.textAlign = 'center'; c.fillStyle = '#fff3cf'; c.fillText(`${m.fever.count}/${ROUND_BALLS} in the gate`, CX, y0 + h - 7); }
    }
    c.restore();
    // Hold lamps under the window.
    for (let i = 0; i < MAX_HOLD; i++) {
      const lit = i < m.holds, lx = CX - 21 + i * 14, ly = WIN.y1 + 9;
      c.fillStyle = lit ? '#ff4a4a' : '#3a1a1a'; c.beginPath(); c.arc(lx, ly, 3, 0, Math.PI * 2); c.fill();
      if (lit) { c.fillStyle = 'rgba(255,80,80,0.35)'; c.beginPath(); c.arc(lx, ly, 6, 0, Math.PI * 2); c.fill(); }
    }
  }

  function drawTulip(c, tl, t) {
    const { x, y } = tl, f = tl.flap;
    c.save(); c.translate(x, y);
    // Stem and leaves.
    c.fillStyle = '#1e7a3a'; c.fillRect(-1, 2, 2, 9);
    // Petals: the two sides swing out as it opens.
    for (const s of [-1, 1]) {
      c.save(); c.translate(s * 9.5, -1); c.rotate(s * (0.15 + f * 0.75));
      const pg = c.createLinearGradient(0, -16, 0, 0);
      pg.addColorStop(0, '#ff7a9a'); pg.addColorStop(1, '#c81830');
      c.fillStyle = pg; c.beginPath();
      c.moveTo(0, 0); c.quadraticCurveTo(s * 6, -6, s * 1, -17); c.quadraticCurveTo(-s * 4, -8, 0, 0); c.fill();
      c.restore();
    }
    // The middle petal (the cup itself).
    const cg = c.createRadialGradient(0, -2, 1, 0, 0, 10);
    cg.addColorStop(0, tl.open ? '#ffe14a' : '#ff5a7a'); cg.addColorStop(1, '#a01028');
    c.fillStyle = cg; c.beginPath(); c.moveTo(-7, -4); c.quadraticCurveTo(0, 12, 7, -4); c.quadraticCurveTo(0, 0, -7, -4); c.fill();
    if (tl.open) { c.fillStyle = `rgba(255,230,120,${0.3 + 0.2 * Math.sin(t * 8)})`; c.beginPath(); c.arc(0, -2, 10, 0, Math.PI * 2); c.fill(); }
    c.restore();
  }

  function drawMill(c, ml) {
    c.save(); c.translate(ml.x, ml.y); c.rotate(ml.a);
    const cols = ['#ff4a6a', '#ffd04a', '#4ad0ff', '#7aff7a'];
    for (let k = 0; k < 4; k++) {
      c.rotate(Math.PI / 2);
      c.fillStyle = cols[k]; c.globalAlpha = 0.85;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(11, -1.5); c.lineTo(9, 5); c.closePath(); c.fill();
      c.globalAlpha = 1; c.strokeStyle = '#f8e098'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, 0); c.lineTo(11, 0); c.stroke();
    }
    c.fillStyle = '#f8e098'; c.beginPath(); c.arc(0, 0, 3, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  function drawAttacker(c, t) {
    const open = m.fever && m.fever.open, { x0, x1, y } = ATTACKER;
    c.fillStyle = 'rgba(0,0,0,0.55)'; rr(c, x0 - 4, y - 4, x1 - x0 + 8, 18, 4); c.fill();
    if (open) {
      c.fillStyle = '#05060c'; rr(c, x0, y - 1, x1 - x0, 12, 3); c.fill();
      c.fillStyle = `rgba(255,${120 + 100 * Math.sin(t * 12)},60,0.9)`;
      c.font = '900 9px Georgia, serif'; c.textAlign = 'center'; c.fillText('▼ V ▼', CX, y + 8);
    } else {
      const pg = c.createLinearGradient(0, y - 3, 0, y + 8);
      pg.addColorStop(0, '#ff6a5a'); pg.addColorStop(1, '#8a1018');
      c.fillStyle = pg; c.beginPath(); c.moveTo(x0, y + 4); c.lineTo(CX, y - 2); c.lineTo(x1, y + 4); c.lineTo(x1, y + 9); c.lineTo(x0, y + 9); c.closePath(); c.fill();
      c.strokeStyle = GOLD; c.lineWidth = 1; c.stroke();
    }
    c.strokeStyle = GOLD; c.lineWidth = 1.2; rr(c, x0 - 4, y - 4, x1 - x0 + 8, 18, 4); c.stroke();
  }

  function drawBulbs(c, t) {
    // Bulbs round the bezel and the marquee. Calm when idle, quick on a reach, a riot in fever.
    const N = 32, speed = m.fever ? 18 : m.reach ? 12 : 3;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, x = CX + Math.cos(a) * (R_OUT + 8), y = CY + Math.sin(a) * (R_OUT + 8);
      const phase = (i - t * speed) % 4;
      const lit = m.fever ? Math.sin(t * 20 + i) > 0 : ((phase + 4) % 4) < 1.2;
      const hue = m.fever ? (i * 30 + t * 300) % 360 : m.reach ? 0 : 42;
      c.fillStyle = lit ? `hsl(${hue},100%,${m.fever ? 62 : 70}%)` : 'rgba(60,30,20,0.9)';
      c.beginPath(); c.arc(x, y, 2.6, 0, Math.PI * 2); c.fill();
      if (lit) { c.fillStyle = `hsla(${hue},100%,60%,0.3)`; c.beginPath(); c.arc(x, y, 6, 0, Math.PI * 2); c.fill(); }
    }
    for (let i = 0; i < 24; i++) {
      const x = 32 + i * ((W - 64) / 23);
      for (const y of [18, 54]) {
        const lit = m.fever ? Math.sin(t * 16 + i * 0.7) > 0 : ((i + Math.floor(t * speed * 2)) % 3) === 0;
        c.fillStyle = lit ? (m.fever ? `hsl(${(i * 20 + t * 300) % 360},100%,65%)` : '#ffd77a') : '#3a1a14';
        c.beginPath(); c.arc(x, y, 1.6, 0, Math.PI * 2); c.fill();
      }
    }
    // The name in the marquee, glowing.
    c.save();
    c.shadowColor = m.fever ? `hsl(${(t * 300) % 360},100%,60%)` : '#ff6a4a'; c.shadowBlur = 12 + 6 * Math.sin(t * 3);
    c.fillStyle = '#ffe6b0'; c.font = `900 22px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('月影  パチンコ', CX, 36);
    c.restore();
  }

  function drawTray(c, t) {
    // Balls heaped in the tray, as many as fit.
    const shown = Math.min(m.credits, 66), per = 22;
    for (let i = 0; i < shown; i++) {
      const row = Math.floor(i / per), col = i % per;
      const x = 52 + col * 10.4 + (row % 2) * 5, y = 548 - row * 8;
      c.drawImage(ballSprite, x - BALL, y - BALL, BALL * 2, BALL * 2);
    }
    // LED counter.
    c.fillStyle = '#1a0004'; rr(c, 104, 620, 86, 30, 4); c.fill();
    c.font = '700 24px ui-monospace, "SF Mono", Menlo, Consolas, monospace'; c.textAlign = 'right'; c.textBaseline = 'middle';
    c.fillStyle = 'rgba(255,40,40,0.15)'; c.fillText('8888', 184, 636);
    c.save(); c.shadowColor = '#ff2a2a'; c.shadowBlur = 8; c.fillStyle = '#ff4a3a'; c.fillText(String(Math.min(9999, m.credits)).padStart(4, ' '), 184, 636); c.restore();
    // Tally beside the tray.
    c.fillStyle = '#fff3cf'; c.font = '10px Georgia, serif'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.fillText(`Won  ${m.won}`, 220, 616);
    c.fillText(`Shot  ${m.fired}`, 220, 632);
    c.fillText(`大当り  ${m.jackpots}`, 220, 648);
    // The handle: a chrome knob that turns with the power.
    const hx = 350, hy = 618, ang = -Math.PI * 0.75 + m.power * Math.PI * 1.5;
    c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 6; c.beginPath(); c.arc(hx, hy, 44, -Math.PI * 1.25, Math.PI * 0.25); c.stroke();
    const pg = c.createLinearGradient(hx - 44, 0, hx + 44, 0);
    pg.addColorStop(0, '#4ad07a'); pg.addColorStop(0.5, '#ffd04a'); pg.addColorStop(1, '#ff4a4a');
    c.strokeStyle = pg; c.beginPath(); c.arc(hx, hy, 44, -Math.PI * 1.25, -Math.PI * 1.25 + m.power * Math.PI * 1.5); c.stroke();
    const kg = c.createRadialGradient(hx - 10, hy - 12, 4, hx, hy, 34);
    kg.addColorStop(0, '#ffffff'); kg.addColorStop(0.4, '#c8d0da'); kg.addColorStop(1, '#4a525e');
    c.fillStyle = kg; c.beginPath(); c.arc(hx, hy, 32, 0, Math.PI * 2); c.fill();
    c.save(); c.translate(hx, hy); c.rotate(ang + Math.PI / 2);
    c.fillStyle = '#2a2e36'; rr(c, -5, -30, 10, 26, 4); c.fill();
    c.fillStyle = m.firing && m.credits > 0 ? '#ff4a4a' : '#8a1018'; c.beginPath(); c.arc(0, -24, 3.5, 0, Math.PI * 2); c.fill();
    c.restore();
    c.fillStyle = '#ffe6b0'; c.font = '9px Georgia, serif'; c.textAlign = 'center';
    c.fillText(`POWER ${Math.round(m.power * 100)}`, hx, hy + 52);
  }

  function draw(t, dt) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    const sx = shake > 0 && !reduceMotion ? (Math.random() - 0.5) * shake * 6 : 0;
    g.drawImage(staticLayer, sx * dpr * scale, 0);
    g.setTransform(scale * dpr, 0, 0, scale * dpr, (ox + sx * scale) * dpr, oy * dpr);
    drawBulbs(g, t);
    drawReels(g, t);
    for (const tl of m.tulips) drawTulip(g, tl, t);
    for (const ml of m.mills) drawMill(g, ml);
    drawAttacker(g, t);
    // Pocket glows.
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i]; f.life -= dt;
      if (f.life <= 0) { flashes.splice(i, 1); continue; }
      g.fillStyle = `rgba(255,230,120,${f.life * 0.8})`; g.beginPath(); g.arc(f.x, f.y + 3, 14 * (1.4 - f.life), 0, Math.PI * 2); g.fill();
    }
    // Balls, with a soft shadow on the board.
    for (const b of m.balls) {
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.arc(b.x + 1.6, b.y + 2.2, BALL, 0, Math.PI * 2); g.fill();
      g.drawImage(ballSprite, b.x - BALL, b.y - BALL, BALL * 2, BALL * 2);
    }
    // Floating payouts.
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i]; f.life -= dt; f.y -= dt * 22;
      if (f.life <= 0) { floaters.splice(i, 1); continue; }
      g.globalAlpha = Math.min(1, f.life * 2);
      g.font = '900 11px Georgia, serif'; g.lineWidth = 3; g.strokeStyle = '#1a0408'; g.strokeText(f.text, f.x, f.y); g.fillStyle = '#ffe14a'; g.fillText(f.text, f.x, f.y);
      g.globalAlpha = 1;
    }
    // Glass over the board.
    const gl = g.createLinearGradient(CX - 150, CY - 190, CX + 60, CY + 120);
    gl.addColorStop(0, 'rgba(255,255,255,0.10)'); gl.addColorStop(0.35, 'rgba(255,255,255,0.03)'); gl.addColorStop(0.5, 'rgba(255,255,255,0.08)'); gl.addColorStop(0.56, 'rgba(255,255,255,0)');
    g.fillStyle = gl; g.beginPath(); g.arc(CX, CY, R_OUT + 3, 0, Math.PI * 2); g.fill();
    if (m.fever) { g.fillStyle = `hsla(${(t * 200) % 360},100%,60%,${0.05 + 0.04 * Math.sin(t * 10)})`; g.beginPath(); g.arc(CX, CY, R_OUT + 3, 0, Math.PI * 2); g.fill(); }
    drawTray(g, t);
  }

  /* ---- Events from the machine ---- */
  let rewarded = false;
  function toast(html, ms = 4200) {
    toastEl.innerHTML = html; toastEl.hidden = false;
    clearTimeout(toast.timer); toast.timer = setTimeout(() => { toastEl.hidden = true; }, ms);
  }
  function handle(ev) {
    switch (ev.type) {
      case 'launch': audio.launch(); break;
      case 'tulip': case 'pocket': case 'chucker': case 'attacker':
        floaters.push({ x: ev.x, y: ev.y - 10, text: `+${ev.pay}`, life: 1.1 });
        flashes.push({ x: ev.x, y: ev.y, life: 0.6 });
        audio.win(ev.pay);
        break;
      case 'spin': break;
      case 'reelstop': audio.tick(); break;
      case 'reach': audio.reach(); break;
      case 'jackpot': {
        audio.jackpot(); shake = 1; spillQueue += 60;
        const r = onJackpot();
        toast(r
          ? `<b>Quest complete</b><span>${r.title}</span><small>+${r.xp} XP${r.rank ? ` &middot; promoted to ${r.rank}` : ''}</small>`
          : `<b>大当り &middot; jackpot</b><span>Three ${SYMBOLS[ev.symbol]}s! The gate is opening</span><small>Keep shooting: ${PAY.attacker} balls for every ball in the gate</small>`, 5200);
        rewarded = rewarded || !!r;
        break;
      }
      case 'round': audio.tone(1046, 0.2, { type: 'square', vol: 0.05 }); break;
      case 'feverEnd': toast(`<b>Fever over</b><span>${m.won} balls won so far</span><small>Back to the nails</small>`, 3600); onFeverEnd({ won: m.won, jackpots: m.jackpots }); break;
    }
  }

  /* ---- Input ---- */
  let holding = false, keyHold = false, dragY = null;
  const setPower = p => { m.power = Math.max(0, Math.min(1, p)); try { localStorage.setItem('pachinko-power', m.power.toFixed(3)); } catch (e) { /* fine */ } };
  const sync = () => { m.firing = holding || keyHold; };
  on(cv, 'pointerdown', e => {
    e.preventDefault();
    cv.setPointerCapture(e.pointerId);
    holding = true; dragY = e.clientY; sync();
    help.classList.add('fade');
    if (sound && !audio.ctx) setSound(true);
  });
  on(cv, 'pointermove', e => {
    if (dragY === null) return;
    setPower(m.power - (e.clientY - dragY) / (220 * Math.max(0.6, scale)));
    dragY = e.clientY;
  });
  const up = () => { holding = false; dragY = null; sync(); };
  on(cv, 'pointerup', up); on(cv, 'pointercancel', up); on(cv, 'lostpointercapture', up);
  on(cv, 'wheel', e => { e.preventDefault(); setPower(m.power - Math.sign(e.deltaY) * 0.03); }, { passive: false });
  on(cv, 'contextmenu', e => e.preventDefault());
  on(window, 'keydown', e => {
    const k = e.key;
    if (k === 'Escape') { e.preventDefault(); close(); return; }
    if (e.target.closest?.('button') && (k === ' ' || k === 'Enter')) return;
    if (k === ' ') { e.preventDefault(); keyHold = true; sync(); help.classList.add('fade'); }
    else if (k === 'ArrowUp' || k === 'ArrowRight') { e.preventDefault(); setPower(m.power + 0.02); }
    else if (k === 'ArrowDown' || k === 'ArrowLeft') { e.preventDefault(); setPower(m.power - 0.02); }
    else if (k.toLowerCase() === 'm') setSound(!audio.on);
  }, { capture: true });
  on(window, 'keyup', e => { if (e.key === ' ') { keyHold = false; sync(); } }, { capture: true });
  on(window, 'blur', () => { holding = keyHold = false; sync(); });
  on(el, 'click', e => {
    const act = e.target.closest('[data-pk]')?.dataset.pk;
    if (act === 'close') close();
    else if (act === 'sound') setSound(!audio.on);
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
    if (m.fever && gained > 0) spillQueue += gained;
    const r = BALL * scale, w = el.clientWidth, h = el.clientHeight, maxHeap = h * 0.3;
    spillT -= dt;
    while (spillQueue > 0 && spillT <= 0 && spill.length < 400) {
      spillQueue--; spillT += 0.018;
      const lx = 52 + Math.random() * 230, ly = 520 + Math.random() * 20;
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
      // roll downhill a little before settling, so the balls form a heap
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
      if (Math.random() < 0.25) audio.ping?.(0.3);
      spill.splice(i, 1);
    }
  }
  function drawSpill() {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(pile, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const r = BALL * scale;
    for (const b of spill) g.drawImage(ballSprite, b.x - r, b.y - r, r * 2, r * 2);
  }

  /* ---- Loop ---- */
  let raf = 0, last = performance.now(), t = 0, closed = false;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    m.update(dt);
    for (const ev of m.events) handle(ev);
    m.events.length = 0;
    for (const b of m.balls) if (b.bump) { audio.ping(b.bump); b.bump = 0; }
    shake = Math.max(0, shake - dt * 1.5);
    buyEl.hidden = !(m.credits <= 0 && m.balls.length === 0 && !m.fever);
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
  // ?debug: poke the machine from the console.
  if (new URLSearchParams(location.search).has('debug')) window.__pachinko = m;
  return close;
}
