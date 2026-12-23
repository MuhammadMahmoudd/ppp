/**
 * Air hockey: pure, deterministic physics. No React, no clocks.
 *
 * Table coordinates: x ∈ [0, W], y ∈ [0, H] with W = 1 and H = 1.6 (a tall
 * table). This is the HOST frame: the host defends the bottom goal (y = H),
 * the guest defends the top goal (y = 0). The guest's screen is the same
 * table rotated 180° (`mirror`), so each player always sees their own paddle
 * at the bottom.
 *
 * Over the wire, positions are "normalised table coordinates" (x/W, y/H ∈ 0..1).
 * Big paddle, soft speed cap: quick enough to be exciting on a phone-sized table.
 */

export const W = 1;
export const H = 1.6;
export const PUCK_R = 0.045;
export const PADDLE_R = 0.085;
export const GOAL_W = 0.4;
export const MAX_PUCK_SPEED = 2.1; // table units / second
export const SERVE_SPEED = 0;
export const WALL_BOUNCE = 0.92;
export const PADDLE_BOUNCE = 0.95;
export const DAMPING = 0.12; // fraction of speed lost per second
export const MIN_HIT_SPEED = 0.35; // a paddle touch always gives the puck at least this
export const PADDLE_FOLLOW = 45; // 1/s, how fast a paddle chases its target
export const MAX_PADDLE_SPEED = 4.5;
/** the rim slopes gently inwards, so a puck never comes to rest where no paddle can get behind it */
export const RIM = 0.15;
export const RIM_SLOPE = 0.9; // table units / s²
export const WIN_SCORE = 7;
export const COUNTDOWN_S = 3;
export const MAX_DT = 1 / 20;
const SUBSTEP = 1 / 180;

export type Vec = { x: number; y: number };
export type Puck = { x: number; y: number; vx: number; vy: number };
export type Paddle = { x: number; y: number; vx: number; vy: number };
export type Side = 'host' | 'guest';

export type World = { puck: Puck; host: Paddle; guest: Paddle };
export type Inputs = { host: Vec; guest: Vec }; // desired paddle positions, HOST frame, table units

export type StepEvent = 'wall' | 'paddle' | null;
export type StepResult = { world: World; goal: Side | null; event: StepEvent };

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const len = (x: number, y: number) => Math.sqrt(x * x + y * y);

// ─── coordinate mapping ────────────────────────────────────────────────────
/** Rotate a point 180° around the table centre (host frame ⇄ guest view). */
export const mirror = (p: Vec): Vec => ({ x: W - p.x, y: H - p.y });
export const mirrorNorm = (p: Vec): Vec => ({ x: 1 - p.x, y: 1 - p.y });
export const toNorm = (p: Vec): Vec => ({ x: p.x / W, y: p.y / H });
export const fromNorm = (p: Vec): Vec => ({ x: p.x * W, y: p.y * H });
/** The paddle position a side sees on its own screen → the host-frame position. */
export const viewToWorld = (side: Side, v: Vec): Vec => (side === 'host' ? v : mirror(v));
export const worldToView = (side: Side, w: Vec): Vec => (side === 'host' ? w : mirror(w));

/** Where a side's paddle may be, in the HOST frame. */
export function paddleBounds(side: Side): { x0: number; x1: number; y0: number; y1: number } {
  const x0 = PADDLE_R;
  const x1 = W - PADDLE_R;
  return side === 'host' ? { x0, x1, y0: H / 2 + PADDLE_R * 0.4, y1: H - PADDLE_R } : { x0, x1, y0: PADDLE_R, y1: H / 2 - PADDLE_R * 0.4 };
}
export function clampPaddle(side: Side, p: Vec): Vec {
  const b = paddleBounds(side);
  return { x: clamp(p.x, b.x0, b.x1), y: clamp(p.y, b.y0, b.y1) };
}
/** Clamp a position given in the player's own view (their half is always the bottom). */
export const clampView = (p: Vec): Vec => clampPaddle('host', p);

export const isFiniteVec = (p: Vec): boolean => Number.isFinite(p.x) && Number.isFinite(p.y);

// ─── setup ─────────────────────────────────────────────────────────────────
export function startPositions(): { host: Vec; guest: Vec } {
  return { host: { x: W / 2, y: H - 0.25 }, guest: { x: W / 2, y: 0.25 } };
}

/** A fresh world with the puck resting on `serve`'s half. */
export function newWorld(serve: Side = 'host'): World {
  const s = startPositions();
  return {
    puck: { x: W / 2, y: serve === 'host' ? H * 0.62 : H * 0.38, vx: SERVE_SPEED, vy: 0 },
    host: { ...s.host, vx: 0, vy: 0 },
    guest: { ...s.guest, vx: 0, vy: 0 },
  };
}

export function capSpeed(p: Puck, max = MAX_PUCK_SPEED): Puck {
  const s = len(p.vx, p.vy);
  if (s <= max || s === 0) return p;
  const k = max / s;
  return { ...p, vx: p.vx * k, vy: p.vy * k };
}

// ─── paddles ───────────────────────────────────────────────────────────────
/** Move a paddle toward its target with smoothing and a speed limit. Velocity comes from the actual motion. */
export function movePaddle(side: Side, pad: Paddle, target: Vec, dt: number): Paddle {
  if (dt <= 0) return pad;
  const t = isFiniteVec(target) ? clampPaddle(side, target) : { x: pad.x, y: pad.y };
  const k = Math.min(1, dt * PADDLE_FOLLOW);
  let dx = (t.x - pad.x) * k;
  let dy = (t.y - pad.y) * k;
  const max = MAX_PADDLE_SPEED * dt;
  const d = len(dx, dy);
  if (d > max) {
    dx *= max / d;
    dy *= max / d;
  }
  const c = clampPaddle(side, { x: pad.x + dx, y: pad.y + dy });
  return { x: c.x, y: c.y, vx: (c.x - pad.x) / dt, vy: (c.y - pad.y) / dt };
}

// ─── puck vs paddle ────────────────────────────────────────────────────────
/** Resolve a circle–circle hit. Returns null when not touching. */
export function collidePaddle(puck: Puck, pad: Paddle): Puck | null {
  const dx = puck.x - pad.x;
  const dy = puck.y - pad.y;
  const minD = PUCK_R + PADDLE_R;
  const d2 = dx * dx + dy * dy;
  if (d2 >= minD * minD) return null;
  let d = Math.sqrt(d2);
  let nx: number;
  let ny: number;
  if (d < 1e-9) {
    // exact overlap: push along the paddle's motion, or straight up the table
    const m = len(pad.vx, pad.vy);
    nx = m > 1e-9 ? pad.vx / m : 0;
    ny = m > 1e-9 ? pad.vy / m : -1;
    d = 0;
  } else {
    nx = dx / d;
    ny = dy / d;
  }
  // push the puck out of the paddle
  const out = { x: pad.x + nx * minD, y: pad.y + ny * minD };
  // relative velocity along the normal
  const rvx = puck.vx - pad.vx;
  const rvy = puck.vy - pad.vy;
  const vn = rvx * nx + rvy * ny;
  let vx = puck.vx;
  let vy = puck.vy;
  if (vn < 0) {
    vx -= (1 + PADDLE_BOUNCE) * vn * nx;
    vy -= (1 + PADDLE_BOUNCE) * vn * ny;
  }
  // a touch always moves the puck away at a minimum speed
  const away = vx * nx + vy * ny;
  if (away < MIN_HIT_SPEED) {
    vx += (MIN_HIT_SPEED - away) * nx;
    vy += (MIN_HIT_SPEED - away) * ny;
  }
  return capSpeed({ x: out.x, y: out.y, vx, vy });
}

// ─── one sub-step ──────────────────────────────────────────────────────────
const BOTH: readonly Side[] = ['host', 'guest'];

function substep(world: World, dt: number, hitters: readonly Side[]): StepResult {
  let { puck } = world;
  let event: StepEvent = null;
  const drag = Math.max(0, 1 - DAMPING * dt);
  puck = { x: puck.x + puck.vx * dt, y: puck.y + puck.vy * dt, vx: puck.vx * drag, vy: puck.vy * drag };

  const mouth = Math.abs(puck.x - W / 2) < GOAL_W / 2;
  const ax = puck.x < RIM ? RIM_SLOPE : puck.x > W - RIM ? -RIM_SLOPE : 0;
  const ay = mouth ? 0 : puck.y < RIM ? RIM_SLOPE : puck.y > H - RIM ? -RIM_SLOPE : 0;
  if (ax || ay) puck = { ...puck, vx: puck.vx + ax * dt, vy: puck.vy + ay * dt };

  // side walls
  if (puck.x < PUCK_R) {
    puck = { ...puck, x: PUCK_R, vx: Math.abs(puck.vx) * WALL_BOUNCE };
    event = 'wall';
  } else if (puck.x > W - PUCK_R) {
    puck = { ...puck, x: W - PUCK_R, vx: -Math.abs(puck.vx) * WALL_BOUNCE };
    event = 'wall';
  }

  // end walls, with the goal mouth open in the middle
  const inMouth = Math.abs(puck.x - W / 2) < GOAL_W / 2 - PUCK_R * 0.5;
  if (puck.y < PUCK_R) {
    if (inMouth) {
      if (puck.y < -PUCK_R) return { world: { ...world, puck }, goal: 'host', event }; // host scored in the top goal
    } else {
      puck = { ...puck, y: PUCK_R, vy: Math.abs(puck.vy) * WALL_BOUNCE };
      event = 'wall';
    }
  } else if (puck.y > H - PUCK_R) {
    if (inMouth) {
      if (puck.y > H + PUCK_R) return { world: { ...world, puck }, goal: 'guest', event };
    } else {
      puck = { ...puck, y: H - PUCK_R, vy: -Math.abs(puck.vy) * WALL_BOUNCE };
      event = 'wall';
    }
  }

  // paddles
  for (const side of hitters) {
    const hit = collidePaddle(puck, world[side]);
    if (hit) {
      puck = hit;
      event = 'paddle';
      // a paddle pinned against a wall can squash the puck out of the table
      puck = { ...puck, x: clamp(puck.x, PUCK_R, W - PUCK_R) };
      if (!(Math.abs(puck.x - W / 2) < GOAL_W / 2)) puck = { ...puck, y: clamp(puck.y, PUCK_R, H - PUCK_R) };
    }
  }
  return { world: { ...world, puck: capSpeed(puck) }, goal: null, event };
}

/**
 * Advance the world by `dt` seconds. Paddles chase `inputs`; the puck is
 * integrated in small sub-steps so a fast puck never tunnels through a paddle.
 * `hitters`: whose paddles touch the puck (online, a phone only judges its own).
 * Returns the first goal (the world is returned as it was at that moment).
 */
export function stepPhysics(world: World, dt: number, inputs: Inputs, hitters: readonly Side[] = BOTH): StepResult {
  const d = clamp(Number.isFinite(dt) ? dt : 0, 0, MAX_DT);
  if (d === 0) return { world, goal: null, event: null };
  let w: World = world;
  let event: StepEvent = null;
  const n = Math.max(1, Math.ceil(d / SUBSTEP));
  const h = d / n;
  for (let i = 0; i < n; i++) {
    w = { ...w, host: movePaddle('host', w.host, inputs.host, h), guest: movePaddle('guest', w.guest, inputs.guest, h) };
    const r = substep(w, h, hitters);
    w = r.world;
    if (r.event) event = r.event === 'paddle' || !event ? r.event : event;
    if (r.goal) return { world: w, goal: r.goal, event };
  }
  return { world: w, goal: null, event };
}

// ─── match flow (countdown → play → goal → countdown → … → over) ─────────
export type Mode = 'countdown' | 'play' | 'over';
export type Sim = {
  world: World;
  mode: Mode;
  /** seconds left in the countdown (only while mode === 'countdown') */
  cd: number;
  hostScore: number;
  guestScore: number;
  /** goals scored so far (hostScore + guestScore) — used to dedupe saves */
  goals: number;
};

export function newSim(hostScore = 0, guestScore = 0, serve: Side = 'host'): Sim {
  const over = hostScore >= WIN_SCORE || guestScore >= WIN_SCORE;
  return { world: newWorld(serve), mode: over ? 'over' : 'countdown', cd: COUNTDOWN_S, hostScore, guestScore, goals: hostScore + guestScore };
}

/** Count a goal; the player who conceded serves. Paddles stay where the players have them. */
export function scoreGoal(sim: Sim, goal: Side): Sim {
  const hostScore = sim.hostScore + (goal === 'host' ? 1 : 0);
  const guestScore = sim.guestScore + (goal === 'guest' ? 1 : 0);
  const next = newSim(hostScore, guestScore, goal === 'host' ? 'guest' : 'host');
  return { ...next, world: { ...next.world, host: { ...sim.world.host, vx: 0, vy: 0 }, guest: { ...sim.world.guest, vx: 0, vy: 0 } } };
}

export type Tick = { sim: Sim; goal: Side | null; event: StepEvent; /** countdown digit changed */ digit: boolean };

/** Advance the whole match. While counting down, paddles move but the puck stays put. */
export function tickSim(sim: Sim, dt: number, inputs: Inputs): Tick {
  if (sim.mode === 'over') return { sim, goal: null, event: null, digit: false };
  const d = clamp(Number.isFinite(dt) ? dt : 0, 0, MAX_DT);
  if (sim.mode === 'countdown') {
    const w = sim.world;
    const world: World = { ...w, host: movePaddle('host', w.host, inputs.host, d), guest: movePaddle('guest', w.guest, inputs.guest, d) };
    const cd = sim.cd - d;
    if (cd <= 0) return { sim: { ...sim, world, mode: 'play', cd: 0 }, goal: null, event: null, digit: true };
    return { sim: { ...sim, world, cd }, goal: null, event: null, digit: Math.ceil(cd) !== Math.ceil(sim.cd) };
  }
  const r = stepPhysics(sim.world, d, inputs);
  if (!r.goal) return { sim: { ...sim, world: r.world }, goal: null, event: r.event, digit: false };
  return { sim: scoreGoal({ ...sim, world: r.world }, r.goal), goal: r.goal, event: r.event, digit: false };
}
