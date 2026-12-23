/**
 * Air hockey netcode (pure, no React, no sockets).
 *
 * "The puck belongs to the half it is in": each phone simulates the puck itself while
 * it is on its own side, so a hit answers the finger at once for BOTH players. When the
 * puck crosses the middle, the owner hands it over by raising `epoch`; the phone that
 * receives it continues from exactly where it crossed. The time the message needed is
 * therefore never taken away from the defender.
 *
 *  • every packet carries the whole truth (owner, epoch, puck), so a lost one is harmless
 *  • the puck on the OTHER side is drawn from their packets, together with their paddle
 *  • corrections are blended away (`err`), never teleported, except after a goal
 *  • the host keeps countdown and score; the guest reports the goals it lets in
 */
import {
  H, MAX_DT, PUCK_R, W, capSpeed, clampPaddle, fromNorm, movePaddle, newSim, scoreGoal, stepPhysics, tickSim, toNorm,
  type Mode, type Puck, type Side, type Sim, type StepEvent, type Vec,
} from './airHockeyPhysics';

export const SEND_HZ = 30;
/** no packet for this long → the game pauses */
export const STALE_MS = 1500;
/** how long the other side's puck keeps gliding without news */
export const GLIDE_MS = 260;
const HANDOFF = 0.02; // past the middle by this much
const ERR_TAU = 0.09; // seconds; how fast a correction is blended away
const RESUME_CD = 1.5;

export const eventName = (sessionId: string): string => `arcade:${sessionId}:net`;

const MODES: Mode[] = ['countdown', 'play', 'over'];

export type Packet = {
  i: number; // sender's run id
  n: number; // the host's run id (guest: the one it follows, 0 = none yet)
  q: number; // sequence
  r: number; // round (rematch counter)
  e: number; // epoch of the puck
  o: 0 | 1; // owner: 1 = host
  p: [number, number, number, number]; // puck x, y (0..1, host frame) and velocity (table units / s)
  d: [number, number]; // the sender's paddle (0..1, host frame)
  m: number; // mode (host decides)
  c: number; // countdown seconds left
  s: [number, number]; // host score, guest score
  k: number; // guest: the host score it knows, +1 while it reports a goal it let in
  z: 0 | 1; // sender is paused
};

export type Peer = {
  side: Side;
  id: number;
  hostId: number;
  peerId: number;
  round: number;
  sim: Sim;
  epoch: number;
  owner: Side;
  /** host score this guest is claiming after letting one in */
  claim: number | null;
  /** where the other player's paddle is heading */
  other: Vec;
  err: Vec;
  /** last news about a puck that is not ours */
  newsAt: number;
  lastRecv: number;
  lastQ: number;
  q: number;
  peerPaused: boolean;
  halted: boolean;
};

export function newPeer(side: Side, id: number, round: number, hostScore: number, guestScore: number): Peer {
  const sim = newSim(hostScore, guestScore);
  return {
    side, id, hostId: side === 'host' ? id : 0, peerId: 0, round, sim, epoch: side === 'host' ? 1 : -1, owner: 'host', claim: null,
    other: side === 'host' ? sim.world.guest : sim.world.host, err: { x: 0, y: 0 }, newsAt: 0, lastRecv: -Infinity, lastQ: -1, q: 0, peerPaused: false, halted: true,
  };
}

const otherSide = (s: Side): Side => (s === 'host' ? 'guest' : 'host');
const halfOf = (y: number): Side => (y >= H / 2 ? 'host' : 'guest');

const setPuck = (p: Peer, puck: Puck) => { p.sim = { ...p.sim, world: { ...p.sim.world, puck } }; };

/** Replace the puck but keep it where the player sees it; the difference melts away. */
function correct(p: Peer, puck: Puck, snap: boolean): void {
  const old = p.sim.world.puck;
  p.err = snap ? { x: 0, y: 0 } : { x: p.err.x + old.x - puck.x, y: p.err.y + old.y - puck.y };
  setPuck(p, puck);
}

/** A puck on the other side: glides and bounces off walls, never scores. */
function glide(puck: Puck, dt: number): Puck {
  let { x, y, vx, vy } = puck;
  x += vx * dt;
  y += vy * dt;
  if (x < PUCK_R || x > W - PUCK_R) { x = Math.min(W - PUCK_R, Math.max(PUCK_R, x)); vx = -vx; }
  if (y < PUCK_R || y > H - PUCK_R) { y = Math.min(H - PUCK_R, Math.max(PUCK_R, y)); vy = 0; vx = 0; }
  return { x, y, vx, vy };
}

export type PeerTick = { goal: Side | null; event: StepEvent; /** send a packet now instead of waiting */ urgent: boolean };

export const isAway = (p: Peer, now: number): boolean => now - p.lastRecv > STALE_MS;

/** Advance by `dt` seconds. `mine` is where my finger wants my paddle (host frame). */
export function tickPeer(p: Peer, now: number, dt: number, mine: Vec): PeerTick {
  const out: PeerTick = { goal: null, event: null, urgent: false };
  const d = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), MAX_DT);
  const inputs = p.side === 'host' ? { host: mine, guest: p.other } : { host: p.other, guest: mine };
  const fade = Math.exp(-d / ERR_TAU);
  p.err = { x: p.err.x * fade, y: p.err.y * fade };

  const halt = isAway(p, now) || (p.side === 'guest' && (p.peerPaused || !p.hostId));
  if (halt) {
    p.halted = true;
    return out;
  }
  if (p.halted) {
    p.halted = false;
    // give both a moment to find their paddle again
    if (p.side === 'host' && p.sim.mode === 'play') p.sim = { ...p.sim, mode: 'countdown', cd: RESUME_CD };
  }

  const playing = p.sim.mode === 'play';
  if (!playing) {
    if (p.side === 'host') {
      p.sim = tickSim(p.sim, d, inputs).sim;
    } else if (p.sim.mode === 'countdown') {
      const w = p.sim.world;
      p.sim = { ...p.sim, cd: Math.max(0.01, p.sim.cd - d), world: { ...w, host: movePaddle('host', w.host, inputs.host, d), guest: movePaddle('guest', w.guest, inputs.guest, d) } };
    }
    return out;
  }

  if (p.owner === p.side && p.claim === null) {
    const r = stepPhysics(p.sim.world, d, inputs, [p.side]);
    p.sim = { ...p.sim, world: r.world };
    out.event = r.event;
    if (r.goal) {
      out.urgent = true;
      if (p.side === 'host') {
        concede(p, r.goal);
        out.goal = r.goal;
      } else {
        p.claim = p.sim.hostScore + 1;
      }
      return out;
    }
    const { puck } = r.world;
    const past = p.side === 'host' ? H / 2 - puck.y : puck.y - H / 2;
    if (past > HANDOFF && (p.side === 'host' ? puck.vy <= 0 : puck.vy >= 0)) {
      p.owner = otherSide(p.side);
      p.epoch += 1;
      p.newsAt = now;
      out.urgent = true;
    }
    return out;
  }

  const w = p.sim.world;
  const moving = p.claim === null && now - p.newsAt < GLIDE_MS;
  p.sim = {
    ...p.sim,
    world: { puck: moving ? glide(w.puck, d) : w.puck, host: movePaddle('host', w.host, inputs.host, d), guest: movePaddle('guest', w.guest, inputs.guest, d) },
  };
  return out;
}

/** host only: count a goal and set up the next serve */
function concede(p: Peer, goal: Side): void {
  p.sim = scoreGoal(p.sim, goal);
  p.epoch += 1;
  p.owner = halfOf(p.sim.world.puck.y);
  p.err = { x: 0, y: 0 };
}

const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

export function packetOf(p: Peer, now: number): Packet {
  const { puck } = p.sim.world;
  const pn = toNorm(puck);
  const d = toNorm(p.sim.world[p.side]);
  return {
    i: p.id, n: p.hostId, q: ++p.q, r: p.round, e: p.epoch, o: p.owner === 'host' ? 1 : 0,
    p: [r4(pn.x), r4(pn.y), r4(puck.vx), r4(puck.vy)],
    d: [r4(d.x), r4(d.y)],
    m: MODES.indexOf(p.sim.mode), c: r4(p.sim.cd), s: [p.sim.hostScore, p.sim.guestScore],
    k: p.claim ?? p.sim.hostScore,
    z: isAway(p, now) ? 1 : 0,
  };
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const nums = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(num);

/** Validate an untrusted payload. Returns null for anything malformed. */
export function parsePacket(x: Record<string, unknown>): Packet | null {
  const { i, n, q, r, e, o, p, d, m, c, s, k, z } = x;
  if (![i, n, q, r, e, m, c, k].every(num) || !nums(p, 4) || !nums(d, 2) || !nums(s, 2)) return null;
  if (!MODES[m as number]) return null;
  return { i, n, q, r, e, o: o === 1 ? 1 : 0, p, d, m, c, s, k, z: z === 1 ? 1 : 0 } as Packet;
}

/** Take in a packet. Returns the side that scored if this packet settled a goal. */
export function receive(p: Peer, k: Packet, now: number): Side | null {
  if (k.r !== p.round) return null;
  if (k.i !== p.peerId) { // the other phone (re)started
    p.peerId = k.i;
    p.lastQ = -1;
    if (p.side === 'guest') {
      p.epoch = -1;
      p.claim = null;
    }
  }
  if (k.q <= p.lastQ) return null;
  p.lastQ = k.q;
  p.lastRecv = now;
  p.peerPaused = k.z === 1;
  p.other = clampPaddle(otherSide(p.side), fromNorm({ x: k.d[0], y: k.d[1] }));
  const at = fromNorm({ x: Math.min(1, Math.max(0, k.p[0])), y: Math.min(1, Math.max(0, k.p[1])) });
  const puck = capSpeed({ x: at.x, y: at.y, vx: k.p[2], vy: k.p[3] });
  const owner: Side = k.o === 1 ? 'host' : 'guest';

  if (p.side === 'host') {
    if (k.n !== p.id || p.sim.mode !== 'play') return null;
    if (p.owner === 'guest' && k.e === p.epoch && k.k === p.sim.hostScore + 1) {
      concede(p, 'host');
      return 'host';
    }
    // only the owner may hand the puck over
    if (p.owner === 'guest' && (k.e === p.epoch || (k.e === p.epoch + 1 && owner === 'host'))) {
      p.epoch = k.e;
      p.owner = owner;
      p.newsAt = now;
      correct(p, puck, false);
    }
    return null;
  }

  // guest: score, mode and countdown are the host's
  p.hostId = k.i;
  const before = p.sim;
  const goal: Side | null = k.s[0] > before.hostScore ? 'host' : k.s[1] > before.guestScore ? 'guest' : null;
  const mode = MODES[k.m];
  p.sim = { ...before, mode, cd: k.c, hostScore: k.s[0], guestScore: k.s[1], goals: k.s[0] + k.s[1] };
  if (p.claim !== null && k.s[0] >= p.claim) p.claim = null;
  if (k.e > p.epoch || (k.e === p.epoch && p.owner === 'host')) {
    const first = p.epoch < 0;
    p.epoch = k.e;
    p.owner = owner;
    p.newsAt = now;
    correct(p, puck, first || goal !== null || mode !== 'play');
  }
  return goal;
}

/** Where to draw the puck (host frame). */
export const shownPuck = (p: Peer): Vec => ({ x: p.sim.world.puck.x + p.err.x, y: p.sim.world.puck.y + p.err.y });
