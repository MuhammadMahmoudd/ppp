import {
  W, H, PUCK_R, PADDLE_R, GOAL_W, MAX_PUCK_SPEED, MAX_PADDLE_SPEED, WIN_SCORE, COUNTDOWN_S,
  mirror, mirrorNorm, toNorm, fromNorm, viewToWorld, worldToView, clampPaddle, clampView, paddleBounds,
  newWorld, stepPhysics, collidePaddle, capSpeed, movePaddle, newSim, tickSim, type World, type Sim,
} from '../features/games/packs/arcade/airHockeyPhysics';
import {
  eventName, isAway, newPeer, packetOf, parsePacket, receive, shownPuck, tickPeer, STALE_MS, type Packet, type Peer,
} from '../features/games/packs/arcade/airHockeyNet';
import { hockeyInitial, hockeySync, hockeyRematch, hockeyWinner, hockeyScores } from '../features/games/packs/arcade/airHockeyLogic';

const away = { host: { x: 0.12, y: H - 0.12 }, guest: { x: 0.88, y: 0.12 } }; // paddles out of the way of the goals
const still = { host: { x: W / 2, y: H - 0.25 }, guest: { x: W / 2, y: 0.25 } };
const world = (puck: Partial<World['puck']>): World => ({ ...newWorld(), puck: { x: 0.5, y: 0.8, vx: 0, vy: 0, ...puck } });
const run = (w: World, secs: number, inputs = still) => {
  let cur = w;
  for (let i = 0; i < secs * 60; i++) {
    const r = stepPhysics(cur, 1 / 60, inputs);
    cur = r.world;
    if (r.goal) return { world: cur, goal: r.goal };
  }
  return { world: cur, goal: null };
};

describe('air hockey: coordinates', () => {
  it('mirror is an involution and maps host bottom to guest top', () => {
    const p = { x: 0.2, y: 1.3 };
    expect(mirror(mirror(p)).x).toBeCloseTo(p.x, 12);
    expect(mirror(mirror(p)).y).toBeCloseTo(p.y, 12);
    expect(mirror({ x: 0.5, y: H })).toEqual({ x: 0.5, y: 0 });
    expect(mirrorNorm({ x: 0.25, y: 0.75 })).toEqual({ x: 0.75, y: 0.25 });
  });
  it('normalised ⇄ table', () => {
    const p = { x: 0.3, y: 0.4 };
    const n = toNorm(fromNorm(p));
    expect(n.x).toBeCloseTo(0.3);
    expect(n.y).toBeCloseTo(0.4);
    expect(fromNorm({ x: 1, y: 1 })).toEqual({ x: W, y: H });
  });
  it('view ⇄ world round trip for both sides', () => {
    const v = { x: 0.3, y: 1.2 };
    expect(viewToWorld('host', v)).toEqual(v);
    expect(viewToWorld('guest', v)).toEqual(mirror(v));
    expect(worldToView('guest', viewToWorld('guest', v)).x).toBeCloseTo(v.x, 12);
  });
  it("a guest's own-bottom-half view lands in the top half of the host frame", () => {
    const v = clampView({ x: 0.5, y: 1.5 });
    expect(viewToWorld('guest', v).y).toBeLessThan(H / 2);
  });
  it('paddles stay in their own half and inside the walls', () => {
    const h = clampPaddle('host', { x: -5, y: -5 });
    expect(h.y).toBeGreaterThanOrEqual(H / 2);
    expect(h.x).toBeCloseTo(PADDLE_R);
    const g = clampPaddle('guest', { x: 9, y: 9 });
    expect(g.y).toBeLessThanOrEqual(H / 2);
    expect(g.x).toBeCloseTo(W - PADDLE_R);
    const b = paddleBounds('host');
    expect(b.y1).toBeLessThanOrEqual(H - PADDLE_R + 1e-9);
  });
});

describe('air hockey: physics', () => {
  it('puck bounces off the side walls and keeps moving', () => {
    const r = run(world({ x: 0.9, y: 0.8, vx: 0.8, vy: 0 }), 0.5);
    expect(r.world.puck.vx).toBeLessThan(0);
    expect(r.world.puck.x).toBeLessThanOrEqual(W - PUCK_R + 1e-9);
  });
  it('bounces off the end wall outside the goal mouth', () => {
    const r = run(world({ x: 0.1, y: 0.2, vx: 0, vy: -1 }), 0.6);
    expect(r.goal).toBeNull();
    expect(r.world.puck.vy).toBeGreaterThan(0);
  });
  it('a puck through the top mouth scores for the host, bottom mouth for the guest', () => {
    expect(run(world({ x: 0.5, y: 0.5, vx: 0, vy: -1.2 }), 2, away).goal).toBe('host');
    expect(run(world({ x: 0.5, y: 1.1, vx: 0, vy: 1.2 }), 2, away).goal).toBe('guest');
  });
  it('goal mouth width is respected (just outside = bounce)', () => {
    const x = W / 2 + GOAL_W / 2 + 0.05;
    expect(run(world({ x, y: 0.5, vx: 0, vy: -1.2 }), 2, { host: still.host, guest: { x: 0.1, y: 0.1 } }).goal).toBeNull();
  });
  it('friction slows the puck slowly', () => {
    const r = run(world({ vx: 0.4, vy: 0.4 }), 0.1);
    expect(Math.hypot(r.world.puck.vx, r.world.puck.vy)).toBeLessThan(Math.hypot(0.4, 0.4));
  });
  it('speed is capped', () => {
    const p = capSpeed({ x: 0.5, y: 0.5, vx: 9, vy: 9 });
    expect(Math.hypot(p.vx, p.vy)).toBeCloseTo(MAX_PUCK_SPEED);
    expect(capSpeed({ x: 0, y: 0, vx: 0.1, vy: 0 }).vx).toBe(0.1);
  });
  it('a hard paddle hit cannot exceed the cap, and sends the puck away', () => {
    const pad = { x: 0.5, y: 1.2, vx: 0, vy: -30 };
    const hit = collidePaddle({ x: 0.5, y: 1.2 - (PADDLE_R + PUCK_R) + 0.01, vx: 0, vy: 0 }, pad);
    expect(hit).not.toBeNull();
    expect(hit!.vy).toBeLessThan(0);
    expect(Math.hypot(hit!.vx, hit!.vy)).toBeLessThanOrEqual(MAX_PUCK_SPEED + 1e-9);
  });
  it('collision pushes the puck out of the paddle and reflects velocity along the normal', () => {
    const pad = { x: 0.5, y: 1.2, vx: 0, vy: 0 };
    const hit = collidePaddle({ x: 0.5, y: 1.2 - 0.1, vx: 0, vy: 1 }, pad)!;
    expect(Math.hypot(hit.x - pad.x, hit.y - pad.y)).toBeCloseTo(PADDLE_R + PUCK_R);
    expect(hit.vy).toBeLessThan(0);
    expect(Math.abs(hit.vx)).toBeLessThan(1e-9);
  });
  it('no collision when apart; an exactly overlapping puck still resolves', () => {
    expect(collidePaddle({ x: 0.1, y: 0.1, vx: 0, vy: 0 }, { x: 0.8, y: 1.2, vx: 0, vy: 0 })).toBeNull();
    const hit = collidePaddle({ x: 0.5, y: 1.2, vx: 0, vy: 0 }, { x: 0.5, y: 1.2, vx: 0, vy: 0 });
    expect(hit).not.toBeNull();
    expect(Number.isFinite(hit!.x + hit!.y + hit!.vx + hit!.vy)).toBe(true);
  });
  it('a stationary paddle returns a fast puck (no tunnelling at max speed)', () => {
    const w = world({ x: 0.5, y: 1.0, vx: 0, vy: MAX_PUCK_SPEED });
    const r = run(w, 0.25, { host: { x: 0.5, y: 1.3 }, guest: still.guest });
    expect(r.goal).toBeNull();
    expect(r.world.puck.vy).toBeLessThan(0);
  });
  it('the guest paddle also hits the puck back', () => {
    const w = { ...world({ x: 0.5, y: 0.5, vx: 0, vy: -1 }), guest: { x: 0.5, y: 0.3, vx: 0, vy: 0 } };
    const r = run(w, 0.5, { host: still.host, guest: { x: 0.5, y: 0.3 } });
    expect(r.goal).toBeNull();
    expect(r.world.puck.vy).toBeGreaterThan(0);
  });
  it('a paddle never leaves its half even if told to', () => {
    const p = movePaddle('host', { x: 0.5, y: 1.2, vx: 0, vy: 0 }, { x: 0.5, y: 0 }, 0.05);
    expect(p.y).toBeGreaterThanOrEqual(H / 2);
  });
  it('paddle velocity is limited', () => {
    const p = movePaddle('host', { x: 0.1, y: 1.2, vx: 0, vy: 0 }, { x: 0.9, y: 1.2 }, 1 / 60);
    expect(Math.hypot(p.vx, p.vy)).toBeLessThanOrEqual(MAX_PADDLE_SPEED + 1e-9);
  });
  it('is robust to NaN/huge dt and bad inputs', () => {
    const w = world({ vx: 0.3, vy: 0.3 });
    expect(stepPhysics(w, NaN, still).world).toBe(w);
    const r = stepPhysics(w, 10, { host: { x: NaN, y: NaN }, guest: still.guest });
    expect(Number.isFinite(r.world.puck.x + r.world.host.x)).toBe(true);
  });
  it('a puck left in a corner rolls back into play', () => {
    const r = run(world({ x: PUCK_R, y: H - PUCK_R }), 1.5, { host: { x: 0.8, y: 1.2 }, guest: { x: 0.8, y: 0.3 } });
    expect(r.world.puck.x).toBeGreaterThan(0.2);
    expect(r.world.puck.y).toBeLessThan(H - 0.2);
  });
  it('is deterministic', () => {
    const a = run(world({ vx: 0.7, vy: -0.9 }), 3);
    const b = run(world({ vx: 0.7, vy: -0.9 }), 3);
    expect(a).toEqual(b);
  });
  it('puck always remains inside the table for a long random-ish rally', () => {
    let w = world({ vx: 1.3, vy: 0.9 });
    for (let i = 0; i < 60 * 60; i++) {
      const r = stepPhysics(w, 1 / 60, { host: { x: 0.5 + 0.4 * Math.sin(i / 20), y: 1.3 }, guest: { x: 0.5 + 0.4 * Math.cos(i / 17), y: 0.3 } });
      w = r.world;
      if (r.goal) w = world({ vx: 1.1, vy: -0.5 });
      expect(w.puck.x).toBeGreaterThanOrEqual(0);
      expect(w.puck.x).toBeLessThanOrEqual(W);
      expect(Math.hypot(w.puck.vx, w.puck.vy)).toBeLessThanOrEqual(MAX_PUCK_SPEED + 1e-6);
    }
  });
});

describe('air hockey: match flow', () => {
  const idle = away;
  it('counts down 3-2-1 before play, puck frozen', () => {
    let s = newSim();
    expect(s.mode).toBe('countdown');
    expect(s.cd).toBe(COUNTDOWN_S);
    const y0 = s.world.puck.y;
    let digits = 0;
    for (let i = 0; i < 60 * 2; i++) {
      const t = tickSim(s, 1 / 60, idle);
      if (t.digit) digits++;
      s = t.sim;
    }
    expect(s.mode).toBe('countdown');
    expect(s.world.puck.y).toBe(y0);
    expect(digits).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < 60 * 2; i++) s = tickSim(s, 1 / 60, idle).sim;
    expect(s.mode).toBe('play');
  });
  it('a goal scores, restarts a countdown and the conceder serves', () => {
    let s: Sim = { ...newSim(), mode: 'play', cd: 0, world: world({ x: 0.5, y: 0.5, vy: -1.2 }) };
    let goal: string | null = null;
    for (let i = 0; i < 200 && !goal; i++) {
      const t = tickSim(s, 1 / 60, idle);
      s = t.sim;
      goal = t.goal;
    }
    expect(goal).toBe('host');
    expect(s.hostScore).toBe(1);
    expect(s.mode).toBe('countdown');
    expect(s.world.puck.y).toBeLessThan(H / 2); // guest conceded → their half
    expect(s.world.puck.vy).toBe(0);
  });
  it('first to 7 ends the game and it stays over', () => {
    let s: Sim = { ...newSim(WIN_SCORE - 1, 3), mode: 'play', cd: 0, world: world({ x: 0.5, y: 0.5, vy: -1.2 }) };
    for (let i = 0; i < 200 && s.mode !== 'over'; i++) s = tickSim(s, 1 / 60, idle).sim;
    expect(s.mode).toBe('over');
    expect(s.hostScore).toBe(WIN_SCORE);
    expect(tickSim(s, 1 / 60, idle).sim).toBe(s);
  });
  it('newSim from persisted over-scores starts over', () => {
    expect(newSim(0, 7).mode).toBe('over');
    expect(newSim(2, 3).goals).toBe(5);
  });
});

describe('air hockey: netcode', () => {
  type Opts = { ms: number; jitter?: number; loss?: number; seconds: number; seed?: number; restartGuestAt?: number };
  /** Two phones with a delayed, jittery line between them; simple players chase the puck. */
  function match({ ms, jitter = 0, loss = 0, seconds, seed = 7, restartGuestAt }: Opts) {
    let r = seed;
    const rnd = () => ((r = (r * 48271) % 2147483647) / 2147483647);
    const host = newPeer('host', 11, 1, 0, 0);
    let guest = newPeer('guest', 22, 1, 0, 0);
    const wire: { at: number; to: 'host' | 'guest'; pk: Packet }[] = [];
    const goals: string[] = [];
    const hits = { host: 0, guest: 0 };
    let maxJump = 0;
    let bothOwn = 0;
    let lastArrive = { host: 0, guest: 0 };
    const send = (from: Peer, to: 'host' | 'guest', now: number) => {
      const pk = parsePacket(JSON.parse(JSON.stringify(packetOf(from, now))))!;
      expect(pk).not.toBeNull();
      if (rnd() < loss) return;
      const at = Math.max(lastArrive[to], now + ms + rnd() * jitter); // the socket keeps the order
      lastArrive = { ...lastArrive, [to]: at };
      wire.push({ at, to, pk });
    };
    /** get behind the puck, then strike it towards the other goal; otherwise wait in front of the own goal */
    const player = (p: Peer, t: number) => {
      const puck = shownPuck(p);
      const pad = p.sim.world[p.side];
      const back = p.side === 'host' ? 1 : -1;
      const mineHalf = (puck.y - H / 2) * back > -0.05;
      const wait = { x: W / 2 + Math.sin(t / 370 + p.id) * 0.15, y: H / 2 + back * 0.5 };
      if ((t + p.id * 210) % 5000 < 2000) return { x: 0.15, y: wait.y }; // not paying attention: that is when goals happen
      if (!mineHalf) return wait;
      const behind = (pad.y - puck.y) * back > 0.05 && Math.abs(pad.x - puck.x) < 0.09;
      return behind ? { x: puck.x + Math.sin(t / 211) * 0.03, y: puck.y - back * 0.1 } : { x: puck.x, y: puck.y + back * 0.2 };
    };
    const last: Record<string, { x: number; y: number; g: number }> = {};
    for (let now = 0, i = 0; now < seconds * 1000; now += 1000 / 60, i++) {
      if (restartGuestAt && Math.abs(now - restartGuestAt) < 8.4) guest = newPeer('guest', 33, 1, 0, 0);
      for (const m of wire.splice(0).sort((a, b) => a.at - b.at)) {
        if (m.at > now) wire.push(m);
        else if (receive(m.to === 'host' ? host : guest, m.pk, now) && m.to === 'host') goals.push('host');
      }
      for (const p of [host, guest]) {
        const tick = tickPeer(p, now, 1 / 60, player(p, now));
        if (tick.event === 'paddle') hits[p.side]++;
        if (tick.goal) goals.push(tick.goal);
        if (tick.urgent || i % 2 === 0) send(p, p === host ? 'guest' : 'host', now);
        const sp = shownPuck(p);
        const total = p.sim.hostScore + p.sim.guestScore;
        const l = last[p.side];
        if (l && l.g === total && p.sim.mode === 'play' && !(restartGuestAt && p.side === 'guest')) maxJump = Math.max(maxJump, Math.hypot(sp.x - l.x, sp.y - l.y));
        last[p.side] = { x: sp.x, y: sp.y, g: total };
        expect(Number.isFinite(sp.x + sp.y)).toBe(true);
      }
      if (host.owner === 'host' && guest.owner === 'guest' && host.sim.mode === 'play' && guest.sim.mode === 'play') bothOwn++;
    }
    return { host, guest, goals, hits, maxJump, bothOwn };
  }

  it.each([
    { ms: 5, jitter: 0, loss: 0 },
    { ms: 60, jitter: 20, loss: 0 },
    { ms: 150, jitter: 60, loss: 0 },
    { ms: 80, jitter: 40, loss: 0.15 },
  ])('a match stays in step with $ms ms delay, $jitter ms jitter, $loss loss', (o) => {
    const m = match({ ...o, seconds: 90 });
    console.log(o.ms, m.goals.join(), JSON.stringify(m.hits), m.maxJump);
    expect(m.goals.length).toBeGreaterThan(0);
    expect(m.hits.host).toBeGreaterThan(2);
    expect(m.hits.guest).toBeGreaterThan(2); // the guest really plays, not only the host
    // every goal is counted exactly once, and both agree on the score
    expect(m.goals.length).toBe(m.host.sim.hostScore + m.host.sim.guestScore);
    expect(Math.abs(m.guest.sim.goals - m.host.sim.goals)).toBeLessThanOrEqual(1);
    // the puck never teleports on either screen (it can cross about 0.035 per frame at full speed)
    expect(m.maxJump).toBeLessThan(0.16);
  });
  it('one phone owns the puck at a time', () => {
    expect(match({ ms: 60, jitter: 20, seconds: 60 }).bothOwn).toBe(0);
  });
  it('a guest that reloads mid-game gets back into the same match', () => {
    const m = match({ ms: 60, seconds: 40, restartGuestAt: 12000 });
    expect(m.guest.epoch).toBeGreaterThan(0);
    expect(Math.abs(m.guest.epoch - m.host.epoch)).toBeLessThanOrEqual(1);
    expect(m.hits.guest).toBeGreaterThan(2);
  });
  it('pauses without the partner and continues with a short countdown', () => {
    const p = newPeer('host', 1, 1, 0, 0);
    const g = newPeer('guest', 2, 1, 0, 0);
    receive(g, packetOf(p, 0), 0);
    receive(p, packetOf(g, 0), 0);
    tickPeer(p, 5, 1 / 60, { x: 0.1, y: 1.5 });
    p.sim = { ...p.sim, mode: 'play' };
    tickPeer(p, 10, 1 / 60, { x: 0.1, y: 1.5 });
    expect(p.sim.mode).toBe('play');
    const before = p.sim.world.puck;
    expect(isAway(p, STALE_MS + 1)).toBe(true);
    tickPeer(p, STALE_MS + 1, 1 / 60, { x: 0.1, y: 1.5 });
    expect(p.sim.world.puck).toEqual(before);
    receive(p, packetOf(g, 5000), 5000);
    tickPeer(p, 5001, 1 / 60, { x: 0.1, y: 1.5 });
    expect(p.sim.mode).toBe('countdown');
  });
  it('rejects malformed payloads and other rounds', () => {
    const good = packetOf(newPeer('guest', 2, 1, 0, 0), 0) as unknown as Record<string, unknown>;
    expect(parsePacket(good)).not.toBeNull();
    expect(parsePacket({})).toBeNull();
    expect(parsePacket({ ...good, p: [1, 2, 3] })).toBeNull();
    expect(parsePacket({ ...good, p: [1, 2, 3, NaN] })).toBeNull();
    expect(parsePacket({ ...good, m: 7 })).toBeNull();
    const h = newPeer('host', 1, 2, 0, 0);
    receive(h, parsePacket(good)!, 10);
    expect(isAway(h, 10)).toBe(true);
  });
  it('event names are namespaced by session', () => {
    expect(eventName('abc')).not.toBe(eventName('xyz'));
  });
});

describe('air hockey: persisted state', () => {
  const P = { a: 'A', b: 'B' };
  it('opener is host; fresh state is valid', () => {
    const s = hockeyInitial(P, 'B');
    expect(s.host).toBe('B');
    expect(s.game).toBe('air_hockey');
    expect(s.phase).toBe('playing');
    expect(hockeyScores(s)).toEqual({ host: 0, guest: 0 });
    expect(hockeyInitial(P, 'zzz').host).toBe('A');
  });
  it('sync is monotonic, host-only, idempotent and round-bound', () => {
    let s = hockeyInitial(P, 'A');
    s = hockeySync(s, 'A', 1, 1, 0);
    expect(s.scores).toEqual({ A: 1, B: 0 });
    expect(hockeySync(s, 'A', 1, 1, 0)).toBe(s); // duplicate
    expect(hockeySync(s, 'A', 1, 0, 0)).toBe(s); // stale replay
    expect(hockeySync(s, 'B', 1, 5, 0)).toBe(s); // not the host
    expect(hockeySync(s, 'A', 2, 5, 0)).toBe(s); // other round
    s = hockeySync(s, 'A', 1, 1, 1);
    expect(s.scores).toEqual({ A: 1, B: 1 });
  });
  it('7 wins and finishes; no more changes; winner & rematch', () => {
    let s = hockeyInitial(P, 'A');
    s = hockeySync(s, 'A', 1, 3, 7);
    expect(s.phase).toBe('over');
    expect(hockeyWinner(s)).toBe('B');
    expect(hockeySync(s, 'A', 1, 4, 7)).toBe(s);
    const r = hockeyRematch(s, 1);
    expect(r.phase).toBe('playing');
    expect(r.round).toBe(2);
    expect(r.scores).toEqual({ A: 0, B: 0 });
    expect(r.host).toBe('A');
    expect(hockeyRematch(r, 2)).toBe(r); // not over
    expect(hockeyWinner(r)).toBeNull();
  });
  it('clamps absurd scores', () => {
    const s = hockeySync(hockeyInitial(P, 'A'), 'A', 1, 99, 0);
    expect(s.scores.A).toBe(WIN_SCORE);
  });
});
