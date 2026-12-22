/**
 * Air hockey netcode helpers (pure): wire messages, snapshot buffer and
 * interpolation. The host simulates; the guest renders host snapshots
 * ~INTERP_DELAY_MS in the past, interpolating between the two surrounding
 * snapshots and extrapolating the puck briefly when snapshots run late.
 */
import { H, MAX_PUCK_SPEED, PUCK_R, W, fromNorm, toNorm, type Mode, type Sim, type Vec } from './airHockeyPhysics';

export const SNAP_HZ = 30;
export const PADDLE_HZ = 30;
export const INTERP_DELAY_MS = 100;
export const MAX_EXTRAP_MS = 150;
export const BUFFER_MAX = 12;
/** if no snapshot arrives for this long the guest assumes the host is gone */
export const STALE_MS = 1800;

export const eventName = (sessionId: string, kind: 'snap' | 'paddle'): string => `arcade:${sessionId}:${kind}`;

const MODE_CODE: Record<Mode, number> = { countdown: 0, play: 1, over: 2 };
const MODES: Mode[] = ['countdown', 'play', 'over'];

/** Host → guest, ~30 Hz. Positions normalised to 0..1 (host frame). */
export type SnapWire = {
  q: number; // sequence
  p: [number, number, number, number]; // puck x, y (normalised) and vx, vy (table units / s)
  h: [number, number]; // host paddle
  g: [number, number]; // guest paddle (as the host simulates it)
  m: number; // mode code
  c: number; // countdown seconds left
  s: [number, number]; // host score, guest score
  r: number; // round (rematch counter)
  z: 0 | 1; // 1 = host paused
};

/** Guest → host, ~30 Hz. Position in the guest's OWN view, normalised. */
export type PaddleWire = { q: number; x: number; y: number };

const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const r2 = (v: number) => Math.round(v * 1e2) / 1e2;

export function encodeSnap(sim: Sim, q: number, round: number, paused: boolean): SnapWire {
  const { puck, host, guest } = sim.world;
  const pn = toNorm(puck);
  const hn = toNorm(host);
  const gn = toNorm(guest);
  return {
    q,
    p: [r4(pn.x), r4(pn.y), r2(puck.vx), r2(puck.vy)],
    h: [r4(hn.x), r4(hn.y)],
    g: [r4(gn.x), r4(gn.y)],
    m: MODE_CODE[sim.mode],
    c: r2(sim.cd),
    s: [sim.hostScore, sim.guestScore],
    r: round,
    z: paused ? 1 : 0,
  };
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pair = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(num);

/** Validate and normalise an untrusted payload. Returns null for anything malformed. */
export function parseSnap(payload: Record<string, unknown>): SnapWire | null {
  const { q, p, h, g, m, c, s, r, z } = payload;
  if (!num(q) || !pair(p, 4) || !pair(h, 2) || !pair(g, 2) || !num(m) || !num(c) || !pair(s, 2) || !num(r)) return null;
  if (m < 0 || m > 2) return null;
  return { q, p: [p[0], p[1], p[2], p[3]], h: [h[0], h[1]], g: [g[0], g[1]], m: Math.round(m), c, s: [s[0], s[1]], r, z: z === 1 ? 1 : 0 };
}

export function parsePaddle(payload: Record<string, unknown>): PaddleWire | null {
  const { q, x, y } = payload;
  if (!num(q) || !num(x) || !num(y)) return null;
  return { q, x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
}

export const modeOf = (code: number): Mode => MODES[code] ?? 'countdown';

// ─── snapshot buffer ───────────────────────────────────────────────────────
/** A snapshot decoded into host-frame TABLE units, stamped with the local receive time (ms). */
export type Snap = {
  at: number;
  q: number;
  puck: { x: number; y: number; vx: number; vy: number };
  host: Vec;
  guest: Vec;
  mode: Mode;
  cd: number;
  score: [number, number];
  round: number;
  paused: boolean;
};

export function decodeSnap(w: SnapWire, at: number): Snap {
  const p = fromNorm({ x: w.p[0], y: w.p[1] });
  return {
    at,
    q: w.q,
    puck: { x: p.x, y: p.y, vx: w.p[2], vy: w.p[3] },
    host: fromNorm({ x: w.h[0], y: w.h[1] }),
    guest: fromNorm({ x: w.g[0], y: w.g[1] }),
    mode: modeOf(w.m),
    cd: w.c,
    score: [w.s[0], w.s[1]],
    round: w.r,
    paused: w.z === 1,
  };
}

/** Add a snapshot, dropping duplicates/out-of-order ones, keeping the buffer short. A new round clears the buffer. */
export function pushSnap(buf: Snap[], snap: Snap): Snap[] {
  const last = buf[buf.length - 1];
  if (last && snap.round === last.round && snap.q <= last.q) return buf;
  const base = last && snap.round !== last.round ? [] : buf;
  const next = [...base, snap];
  return next.length > BUFFER_MAX ? next.slice(next.length - BUFFER_MAX) : next;
}

export type Sample = { puck: Vec; host: Vec; guest: Vec; extrapolated: boolean; snap: Snap };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpV = (a: Vec, b: Vec, t: number): Vec => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
/** a puck that moved further than physics allows (or the score changed) was reset by a goal/serve: don't tween it */
const isReset = (a: Snap, b: Snap): boolean =>
  a.score[0] + a.score[1] !== b.score[0] + b.score[1] ||
  Math.hypot(b.puck.x - a.puck.x, b.puck.y - a.puck.y) > MAX_PUCK_SPEED * ((b.at - a.at) / 1000) * 1.5 + 0.08;

/**
 * Where things are at local time `renderAt` (already shifted by the interpolation delay).
 *  • between two snapshots → linear interpolation
 *  • before the first → the first
 *  • after the last → puck extrapolated by its velocity for at most MAX_EXTRAP_MS, paddles held
 */
export function sampleSnapshots(buf: Snap[], renderAt: number): Sample | null {
  if (buf.length === 0) return null;
  const first = buf[0];
  const last = buf[buf.length - 1];
  if (renderAt <= first.at) return { puck: { x: first.puck.x, y: first.puck.y }, host: first.host, guest: first.guest, extrapolated: false, snap: first };
  if (renderAt >= last.at) {
    const dt = Math.min(renderAt - last.at, MAX_EXTRAP_MS) / 1000;
    const moving = last.mode === 'play' && !last.paused;
    const x = last.puck.x + (moving ? last.puck.vx * dt : 0);
    const y = last.puck.y + (moving ? last.puck.vy * dt : 0);
    return {
      puck: { x: Math.min(W - PUCK_R, Math.max(PUCK_R, x)), y: Math.min(H + PUCK_R, Math.max(-PUCK_R, y)) },
      host: last.host,
      guest: last.guest,
      extrapolated: renderAt > last.at,
      snap: last,
    };
  }
  let i = 0;
  while (i < buf.length - 2 && buf[i + 1].at <= renderAt) i++;
  const a = buf[i];
  const b = buf[i + 1];
  const span = b.at - a.at;
  const t = span > 0 ? (renderAt - a.at) / span : 1;
  const jump = isReset(a, b);
  return {
    puck: jump ? { x: b.puck.x, y: b.puck.y } : lerpV(a.puck, b.puck, t),
    host: lerpV(a.host, b.host, t),
    guest: lerpV(a.guest, b.guest, t),
    extrapolated: false,
    snap: b,
  };
}

/** Rate limiter: true when at least `minMs` passed since `last` (and updates nothing — caller stores `now`). */
export const due = (now: number, last: number, minMs: number): boolean => now - last >= minMs;
