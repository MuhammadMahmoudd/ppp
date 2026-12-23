/**
 * Flick Soccer: penalty shootout rules (pure, no React).
 *
 * Kick k is taken by `first` when k is even, by the other player when odd;
 * the other one keeps goal. Five kicks each, then sudden death in pairs.
 *
 * One kick:
 *   pick    keeper secretly commits to a dive zone  (commit = hash(zone|salt))
 *   shoot   shooter flicks; the shot vector goes into the state
 *   reveal  keeper's phone reveals zone + salt; everybody verifies the hash
 *   result  resolveShot(shot, dive) → goal / saved / miss, same on both phones
 * The keeper commits BEFORE seeing the shot, and the shooter never sees the
 * zone before shooting, so neither side can cheat.
 */
import { commit, verifyCommit } from '@/lib/crypto';
import type { Players } from '../../logic';
import { baseState, bump, otherOf } from '../../packKit';
import type { PackState } from '../../registry';

export type Zone = 'left' | 'centre' | 'right';
export const ZONES: Zone[] = ['left', 'centre', 'right'];
export type Outcome = 'goal' | 'saved' | 'miss';
export type Reason = 'wide' | 'over' | 'post' | 'weak' | 'corner' | 'dive' | 'beaten' | 'forfeit' | 'cheat';

/** x: where the ball crosses the goal line (goal mouth is −1…+1, |x|>1 is wide). h: height (bar at 1). p: pace 0…1. c: curve −1…1 (cosmetic bend). */
export type Shot = { x: number; h: number; p: number; c: number };
export type Result = { outcome: Outcome; reason: Reason };
export type KickRecord = { shooter: string; zone: Zone | null; shot: Shot; outcome: Outcome; reason: Reason };

export const KICKS_EACH = 5;
export const POST_BAND = 0.07; // within this of the post → hits the woodwork
export const CORNER_X = 0.72;
export const CORNER_H = 0.78;
export const WEAK_PACE = 0.2;
export const KEEPER_REACH = 0.08; // dive overlaps the neighbouring zone by this much

// ─── shot resolution ───────────────────────────────────────────────────────
export const zoneOf = (x: number): Zone => (x < -1 / 3 ? 'left' : x > 1 / 3 ? 'right' : 'centre');

const ZONE_RANGE: Record<Zone, [number, number]> = {
  left: [-1 - KEEPER_REACH, -1 / 3 + KEEPER_REACH],
  centre: [-1 / 3 - KEEPER_REACH, 1 / 3 + KEEPER_REACH],
  right: [1 / 3 - KEEPER_REACH, 1 + KEEPER_REACH],
};

/**
 * Deterministic: both phones call this with the same (shot, dive) and get the same answer.
 * Order of rules: off target → weak (keeper always gets it) → top corner (unsaveable)
 * → saved if the shot is inside the dive's reach → otherwise beaten.
 */
export function resolveShot(shot: Shot, dive: Zone): Result {
  const { x, h, p } = shot;
  if (Math.abs(x) > 1 + POST_BAND) return { outcome: 'miss', reason: 'wide' };
  if (h > 1) return { outcome: 'miss', reason: 'over' };
  if (Math.abs(x) > 1) return { outcome: 'miss', reason: 'post' };
  if (p < WEAK_PACE) return { outcome: 'saved', reason: 'weak' };
  if (Math.abs(x) >= CORNER_X && h >= CORNER_H) return { outcome: 'goal', reason: 'corner' };
  const [lo, hi] = ZONE_RANGE[dive];
  if (x >= lo && x <= hi) return { outcome: 'saved', reason: 'dive' };
  return { outcome: 'goal', reason: 'beaten' };
}

export const zoneCentre = (z: Zone): number => (z === 'left' ? -0.62 : z === 'right' ? 0.62 : 0);

// ─── flick gesture → shot ──────────────────────────────────────────────────
export type Pt = { x: number; y: number; t: number };

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Turn a swipe (points in pixels, t in ms; the ball starts near the bottom, up is negative y)
 * into a shot. `span` is the pixel width of the pitch, used to scale distances.
 *  • direction: sideways drift of the swipe → aim (x). A swipe that is 45° off the vertical aims at the post.
 *  • power: swipe speed (px/ms) → pace p, and height h (harder = higher; very hard goes over)
 *  • curve: how much the path bows sideways from the straight chord → bends the ball
 * Returns null for a tap or a swipe that doesn't go forward.
 */
export function flickToShot(points: Pt[], span: number): Shot | null {
  if (points.length < 2 || !(span > 0)) return null;
  const a = points[0];
  const b = points[points.length - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist < span * 0.08 || dy > -dist * 0.25) return null; // too short, or not forward
  const dt = Math.max(30, b.t - a.t);
  // use the last third of the swipe for speed: that's the "flick"
  const tail = points[Math.max(0, Math.floor(points.length * 0.66) - 1)];
  const tdt = Math.max(16, b.t - tail.t);
  const speed = Math.max(Math.hypot(b.x - tail.x, b.y - tail.y) / tdt, dist / dt); // px per ms
  const power = clamp((speed * 1000 - 0.25 * span) / (5.5 * span - 0.25 * span), 0, 1); // 0.25…5.5 spans/s: an ordinary flick (3-4) stays under the bar
  const angle = Math.atan2(dx, -dy); // 0 = straight up
  const aim = clamp(Math.tan(clamp(angle, -1.2, 1.2)), -3, 3); // 1 ≈ 45°
  // bow of the path: perpendicular distance of the farthest sample from the chord
  let bow = 0;
  for (const q of points) {
    const cross = (q.x - a.x) * dy - (q.y - a.y) * dx;
    const d = -cross / dist; // signed perpendicular distance (+ = bowed to the right of the chord)
    if (Math.abs(d) > Math.abs(bow)) bow = d;
  }
  const curve = clamp(bow / (span * 0.25), -1, 1);
  const x = clamp(aim + curve * 0.3, -1.6, 1.6);
  const h = clamp(0.12 + power * 0.95, 0, 1.4);
  return { x: r2(x), h: r2(h), p: r2(0.1 + power * 0.9), c: r2(curve) };
}

/** Make sure a shot that arrives over the wire is sane (numbers, bounded). */
export function sanitizeShot(s: unknown): Shot | null {
  if (!s || typeof s !== 'object') return null;
  const { x, h, p, c } = s as Record<string, unknown>;
  if (![x, h, p, c].every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  return { x: clamp(x as number, -2, 2), h: clamp(h as number, 0, 2), p: clamp(p as number, 0, 1), c: clamp(c as number, -1, 1) };
}

// ─── shootout sequencing ───────────────────────────────────────────────────
export const shooterIndex = (kick: number): 0 | 1 => (kick % 2 === 0 ? 0 : 1);

export type Tally = { first: number; second: number; takenFirst: number; takenSecond: number };

export function tally(history: { outcome: Outcome }[]): Tally {
  let first = 0, second = 0, takenFirst = 0, takenSecond = 0;
  history.forEach((k, i) => {
    if (i % 2 === 0) {
      takenFirst++;
      if (k.outcome === 'goal') first++;
    } else {
      takenSecond++;
      if (k.outcome === 'goal') second++;
    }
  });
  return { first, second, takenFirst, takenSecond };
}

/** 0 = `first` has won, 1 = the other, null = undecided. Early finish in the first 5 each; pairs in sudden death. */
export function shootoutWinner(history: { outcome: Outcome }[]): 0 | 1 | null {
  const t = tally(history);
  const n = history.length;
  if (n <= KICKS_EACH * 2) {
    const remFirst = KICKS_EACH - t.takenFirst;
    const remSecond = KICKS_EACH - t.takenSecond;
    if (t.first > t.second + remSecond) return 0;
    if (t.second > t.first + remFirst) return 1;
    if (n === KICKS_EACH * 2 && t.first !== t.second) return t.first > t.second ? 0 : 1;
    return null;
  }
  if (n % 2 === 1) return null; // sudden death: the pair must finish
  return t.first === t.second ? null : t.first > t.second ? 0 : 1;
}

// ─── state ─────────────────────────────────────────────────────────────────
export type FlickPhase = 'pick' | 'shoot' | 'reveal' | 'result' | 'over';

export type FlickState = PackState & {
  game: 'flick_soccer';
  /** uid who shoots kick 0, 2, 4 … */
  first: string;
  /** index of the kick being played, or the one just resolved (phase 'result'/'over') */
  kick: number;
  phase: FlickPhase;
  /** keeper's commitment for the current kick */
  commit: string | null;
  shot: Shot | null;
  /** revealed dive for the current kick, set at reveal */
  dive: { zone: Zone; salt: string } | null;
  history: KickRecord[];
  winner: string | null;
};

export function flickInitial(players: Players, starter: string): FlickState {
  const first = starter === players.a || starter === players.b ? starter : players.a;
  return { ...baseState('flick_soccer', players), first, kick: 0, phase: 'pick', commit: null, shot: null, dive: null, history: [], winner: null };
}

export const shooterOf = (s: FlickState, kick: number = s.kick): string => (shooterIndex(kick) === 0 ? s.first : otherOf(s.players, s.first));
export const keeperOf = (s: FlickState, kick: number = s.kick): string => otherOf(s.players, shooterOf(s, kick));
/** the kick a "pick" would start: the next one after a result, otherwise the current one */
export const pendingKick = (s: FlickState): number => (s.phase === 'result' ? s.kick + 1 : s.kick);
export const canPick = (s: FlickState): boolean => s.phase === 'pick' || s.phase === 'result';

export const diveCommit = (zone: Zone, salt: string): string => commit(zone, salt);

/** Keeper commits (and, after a result, starts the next kick). Ignores stale or duplicate calls. */
export function pickDive(s: FlickState, by: string, forKick: number, commitment: string): FlickState {
  if (!canPick(s) || forKick !== pendingKick(s) || keeperOf(s, forKick) !== by || !commitment) return s;
  return bump(s, { kick: forKick, phase: 'shoot', commit: commitment, shot: null, dive: null });
}

/** Shooter flicks. */
export function takeShot(s: FlickState, by: string, forKick: number, shot: Shot): FlickState {
  if (s.phase !== 'shoot' || forKick !== s.kick || shooterOf(s) !== by || !s.commit) return s;
  const clean = sanitizeShot(shot);
  return clean ? bump(s, { phase: 'reveal', shot: clean }) : s;
}

export function verifyDive(commitment: string | null, dive: { zone: string; salt: string } | null): dive is { zone: Zone; salt: string } {
  return !!commitment && !!dive && ZONES.includes(dive.zone as Zone) && verifyCommit(dive.zone, dive.salt, commitment);
}

function finishKick(s: FlickState, result: Result, zone: Zone | null, dive: { zone: Zone; salt: string } | null): FlickState {
  if (!s.shot) return s;
  const shooter = shooterOf(s);
  const rec: KickRecord = { shooter, zone, shot: s.shot, outcome: result.outcome, reason: result.reason };
  const history = [...s.history, rec];
  const scores = result.outcome === 'goal' ? { ...s.scores, [shooter]: (s.scores[shooter] ?? 0) + 1 } : s.scores;
  const w = shootoutWinner(history);
  return bump(s, {
    phase: w === null ? 'result' : 'over',
    dive,
    history,
    scores,
    winner: w === null ? null : w === 0 ? s.first : otherOf(s.players, s.first),
  });
}

/**
 * Keeper reveals. A missing or non-matching reveal is a forfeit: the shot counts
 * as a goal (reason 'forfeit' if nothing was sent, 'cheat' if the hash didn't match).
 */
export function revealDive(s: FlickState, by: string, forKick: number, dive: { zone: string; salt: string } | null): FlickState {
  if (s.phase !== 'reveal' || forKick !== s.kick || keeperOf(s) !== by || !s.shot) return s;
  if (verifyDive(s.commit, dive)) return finishKick(s, resolveShot(s.shot, dive.zone), dive.zone, dive);
  return finishKick(s, { outcome: 'goal', reason: dive ? 'cheat' : 'forfeit' }, null, null);
}

/** The shooter gives up waiting for an absent keeper: counts as a goal. */
export function forfeitKeeper(s: FlickState, by: string, forKick: number): FlickState {
  if (s.phase !== 'reveal' || forKick !== s.kick || shooterOf(s) !== by || !s.shot) return s;
  return finishKick(s, { outcome: 'goal', reason: 'forfeit' }, null, null);
}

/** Start over after a finished shootout; the other player shoots first. */
export function flickRematch(s: FlickState, round: number): FlickState {
  if (s.phase !== 'over' || s.round !== round) return s;
  return bump(s, {
    first: otherOf(s.players, s.first),
    kick: 0,
    phase: 'pick',
    commit: null,
    shot: null,
    dive: null,
    history: [],
    winner: null,
    scores: { [s.players.a]: 0, [s.players.b]: 0 },
    round: s.round + 1,
  });
}

export const flickWinner = (s: FlickState): string | 'draw' | null => (s.phase === 'over' ? s.winner : null);
