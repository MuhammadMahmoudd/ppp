import {
  ZONES, resolveShot, zoneOf, flickToShot, sanitizeShot, tally, shootoutWinner, flickInitial, shooterOf, keeperOf, pendingKick,
  pickDive, takeShot, revealDive, forfeitKeeper, flickRematch, flickWinner, diveCommit, verifyDive, WEAK_PACE,
  type FlickState, type Shot, type Zone, type Outcome, type Pt,
} from '../features/games/packs/arcade/flickLogic';

const P = { a: 'A', b: 'B' };
const shot = (x: number, h = 0.4, p = 0.6, c = 0): Shot => ({ x, h, p, c });

describe('flick soccer: resolveShot', () => {
  it('wide, over and post are misses regardless of the dive', () => {
    for (const z of ZONES) {
      expect(resolveShot(shot(1.5), z)).toEqual({ outcome: 'miss', reason: 'wide' });
      expect(resolveShot(shot(-1.2), z)).toEqual({ outcome: 'miss', reason: 'wide' });
      expect(resolveShot(shot(0, 1.2), z)).toEqual({ outcome: 'miss', reason: 'over' });
      expect(resolveShot(shot(1.03), z)).toEqual({ outcome: 'miss', reason: 'post' });
      expect(resolveShot(shot(-1.05), z)).toEqual({ outcome: 'miss', reason: 'post' });
    }
  });
  it('a dive to the right zone saves; every other zone concedes (mid-height, mid-pace)', () => {
    const cases: [number, Zone][] = [[-0.8, 'left'], [0, 'centre'], [0.8, 'right'], [-0.6, 'left'], [0.5, 'right']];
    for (const [x, zone] of cases) {
      expect(zoneOf(x)).toBe(zone);
      for (const dive of ZONES) {
        const r = resolveShot(shot(x, 0.4), dive);
        if (dive === zone) expect(r).toEqual({ outcome: 'saved', reason: 'dive' });
        else expect(r.outcome).toBe('goal');
      }
    }
  });
  it('full 3×3 matrix of zone centres is a diagonal of saves', () => {
    const out: Record<string, Outcome> = {};
    for (const x of [-0.7, 0, 0.7]) for (const d of ZONES) out[`${x}|${d}`] = resolveShot(shot(x, 0.4), d).outcome;
    expect(out).toEqual({
      '-0.7|left': 'saved', '-0.7|centre': 'goal', '-0.7|right': 'goal',
      '0|left': 'goal', '0|centre': 'saved', '0|right': 'goal',
      '0.7|left': 'goal', '0.7|centre': 'goal', '0.7|right': 'saved',
    });
  });
  it('keeper stretch: a dive reaches slightly into the neighbouring zone', () => {
    expect(resolveShot(shot(-0.3, 0.4), 'left').outcome).toBe('saved'); // zone centre, but within reach of left dive
    expect(resolveShot(shot(-0.2, 0.4), 'left').outcome).toBe('goal');
    expect(resolveShot(shot(0.35, 0.4), 'centre').outcome).toBe('saved');
  });
  it('top corners are unsaveable; low corners are not', () => {
    for (const z of ZONES) {
      expect(resolveShot(shot(0.9, 0.9), z)).toEqual({ outcome: 'goal', reason: 'corner' });
      expect(resolveShot(shot(-0.9, 0.85), z)).toEqual({ outcome: 'goal', reason: 'corner' });
    }
    expect(resolveShot(shot(0.9, 0.3), 'right').outcome).toBe('saved');
  });
  it('very weak shots are always saved', () => {
    for (const z of ZONES) expect(resolveShot(shot(0.9, 0.3, WEAK_PACE - 0.01), z)).toEqual({ outcome: 'saved', reason: 'weak' });
  });
  it('is deterministic and total (no throws) over a sweep', () => {
    for (let x = -2; x <= 2; x += 0.05) for (let h = 0; h <= 1.5; h += 0.1) for (const z of ZONES) {
      const a = resolveShot(shot(x, h, 0.5), z);
      expect(a).toEqual(resolveShot(shot(x, h, 0.5), z));
      expect(['goal', 'saved', 'miss']).toContain(a.outcome);
    }
  });
});

describe('flick soccer: gesture → shot', () => {
  const span = 300;
  const swipe = (dx: number, dy: number, ms: number, bow = 0, n = 10): Pt[] =>
    Array.from({ length: n }, (_, i) => {
      const f = i / (n - 1);
      return { x: 150 + dx * f + bow * Math.sin(Math.PI * f), y: 400 + dy * f, t: ms * f };
    });
  it('rejects taps, short and backwards swipes', () => {
    expect(flickToShot([], span)).toBeNull();
    expect(flickToShot(swipe(2, -2, 50), span)).toBeNull();
    expect(flickToShot(swipe(0, 120, 100), span)).toBeNull();
    expect(flickToShot(swipe(200, -10, 100), span)).toBeNull();
    expect(flickToShot(swipe(0, -100, 100), 0)).toBeNull();
  });
  it('straight up aims at the middle; right/left aim to the sides', () => {
    expect(Math.abs(flickToShot(swipe(0, -200, 150), span)!.x)).toBeLessThan(0.05);
    expect(flickToShot(swipe(80, -200, 150), span)!.x).toBeGreaterThan(0.2);
    expect(flickToShot(swipe(-80, -200, 150), span)!.x).toBeLessThan(-0.2);
    expect(flickToShot(swipe(200, -200, 150), span)!.x).toBeGreaterThan(0.9); // 45° ≈ the post
  });
  it('faster flick = more pace and height; bounded', () => {
    const slow = flickToShot(swipe(0, -200, 900), span)!;
    const fast = flickToShot(swipe(0, -200, 80), span)!;
    const crazy = flickToShot(swipe(0, -280, 10), span)!;
    expect(fast.p).toBeGreaterThan(slow.p);
    expect(fast.h).toBeGreaterThan(slow.h);
    for (const s of [slow, fast, crazy]) {
      expect(s.p).toBeLessThanOrEqual(1);
      expect(s.p).toBeGreaterThanOrEqual(0);
      expect(s.h).toBeLessThanOrEqual(1.4);
    }
    expect(crazy.h).toBeGreaterThan(1); // blasted over
  });
  it('curve follows the bow of the swipe and bends the landing point', () => {
    const left = flickToShot(swipe(0, -200, 200, -60), span)!;
    const right = flickToShot(swipe(0, -200, 200, 60), span)!;
    expect(left.c).toBeLessThan(0);
    expect(right.c).toBeGreaterThan(0);
    expect(right.x).toBeGreaterThan(left.x);
  });
  it('sanitizeShot rejects junk and clamps', () => {
    expect(sanitizeShot(null)).toBeNull();
    expect(sanitizeShot({ x: 'a', h: 1, p: 1, c: 0 })).toBeNull();
    expect(sanitizeShot({ x: NaN, h: 1, p: 1, c: 0 })).toBeNull();
    expect(sanitizeShot({ x: 9, h: -3, p: 4, c: 8 })).toEqual({ x: 2, h: 0, p: 1, c: 1 });
  });
});

describe('flick soccer: shootout sequencing', () => {
  const H = (s: string) => [...s].map((c) => ({ outcome: (c === 'G' ? 'goal' : 'saved') as Outcome }));
  it('alternates shooters; keeper is the other', () => {
    const s = flickInitial(P, 'B');
    expect([0, 1, 2, 3].map((k) => shooterOf(s, k))).toEqual(['B', 'A', 'B', 'A']);
    expect(keeperOf(s, 0)).toBe('A');
    expect(keeperOf(s, 1)).toBe('B');
  });
  it('tally counts per player', () => {
    expect(tally(H('GXGX'))).toEqual({ first: 2, second: 0, takenFirst: 2, takenSecond: 2 });
  });
  it('undecided during the first five each when still catchable', () => {
    expect(shootoutWinner(H('G'))).toBeNull();
    expect(shootoutWinner(H('GXGX'))).toBeNull();
    expect(shootoutWinner(H('GGGGGGGGG'))).toBeNull();
  });
  it('early finish when the trailer cannot catch up', () => {
    // first 3, second 0 after 3 kicks each: second has 2 left → 2 < 3 → first wins (after kick 6)
    expect(shootoutWinner(H('GXGXGX'))).toBe(0);
    expect(shootoutWinner(H('GXGXGXG'))).toBe(0);
    // second leads unreachably: first 0 of 3, second 3 of 3 → after kick 6 first has 2 left, 0+2<3
    expect(shootoutWinner(H('XGXGXG'))).toBe(1);
  });
  it('after 10 kicks a lead wins; a tie goes to sudden death', () => {
    expect(shootoutWinner(H('GGGGGGGGGG'))).toBeNull(); // 5–5
    expect(shootoutWinner(H('GGGGGGGGGX'))).toBe(0); // 5–4
    expect(shootoutWinner(H('GXGXGXGXGX'))).toBe(0);
  });
  it('sudden death resolves only at the end of a pair', () => {
    const tie = 'GGGGGGGGGG';
    expect(shootoutWinner(H(tie + 'G'))).toBeNull(); // second still to shoot
    expect(shootoutWinner(H(tie + 'GG'))).toBeNull();
    expect(shootoutWinner(H(tie + 'GX'))).toBe(0);
    expect(shootoutWinner(H(tie + 'XG'))).toBe(1);
    expect(shootoutWinner(H(tie + 'XX'))).toBeNull();
    expect(shootoutWinner(H(tie + 'XX' + 'GX'))).toBe(0);
  });
  it('the first-5 rule never declares a winner too early (brute force over all 5+5 sequences)', () => {
    for (let m = 0; m < 1024; m++) {
      const seq = Array.from({ length: 10 }, (_, i) => ({ outcome: ((m >> i) & 1 ? 'goal' : 'saved') as Outcome }));
      for (let n = 1; n <= 10; n++) {
        const w = shootoutWinner(seq.slice(0, n));
        if (w === null) continue;
        const t = tally(seq);
        // the declared winner must also be ahead (or tied-broken) in the full 5+5 outcome → result never flips
        if (w === 0) expect(t.first).toBeGreaterThanOrEqual(t.second);
        else expect(t.second).toBeGreaterThanOrEqual(t.first);
      }
    }
  });
});

// helpers to play a kick through the real mutators
const SALT = 'c2FsdA==';
function playKick(s0: FlickState, x: number, dive: Zone, h = 0.4): FlickState {
  const k = pendingKick(s0);
  const keeper = keeperOf(s0, k);
  const shooter = shooterOf(s0, k);
  let s = pickDive(s0, keeper, k, diveCommit(dive, SALT));
  s = takeShot(s, shooter, k, shot(x, h));
  return revealDive(s, keeper, k, { zone: dive, salt: SALT });
}

describe('flick soccer: state machine', () => {
  it('starts in pick for kick 0 with the opener shooting', () => {
    const s = flickInitial(P, 'A');
    expect(s.phase).toBe('pick');
    expect(shooterOf(s)).toBe('A');
    expect(s.scores).toEqual({ A: 0, B: 0 });
  });
  it('a full kick: goal increments the shooter score and moves to result', () => {
    const s = playKick(flickInitial(P, 'A'), -0.8, 'right');
    expect(s.phase).toBe('result');
    expect(s.history).toHaveLength(1);
    expect(s.history[0]).toMatchObject({ shooter: 'A', zone: 'right', outcome: 'goal' });
    expect(s.scores).toEqual({ A: 1, B: 0 });
  });
  it('a save leaves the score; then the next kick swaps roles', () => {
    let s = playKick(flickInitial(P, 'A'), 0, 'centre');
    expect(s.scores).toEqual({ A: 0, B: 0 });
    expect(pendingKick(s)).toBe(1);
    expect(shooterOf(s, 1)).toBe('B');
    s = playKick(s, 0.8, 'left');
    expect(s.kick).toBe(1);
    expect(s.scores).toEqual({ A: 0, B: 1 });
    expect(s.history.map((k) => k.shooter)).toEqual(['A', 'B']);
  });
  it('wrong player, wrong kick or wrong phase is ignored (stale/double actions)', () => {
    const s0 = flickInitial(P, 'A');
    const c = diveCommit('left', SALT);
    expect(pickDive(s0, 'A', 0, c)).toBe(s0); // shooter can't commit
    expect(pickDive(s0, 'B', 1, c)).toBe(s0); // wrong kick
    expect(pickDive(s0, 'B', 0, '')).toBe(s0);
    const s1 = pickDive(s0, 'B', 0, c);
    expect(s1.phase).toBe('shoot');
    expect(pickDive(s1, 'B', 0, c)).toBe(s1); // double tap
    expect(takeShot(s1, 'B', 0, shot(0))).toBe(s1); // keeper can't shoot
    expect(takeShot(s1, 'A', 5, shot(0))).toBe(s1);
    expect(takeShot(s0, 'A', 0, shot(0))).toBe(s0); // nothing committed yet
    const s2 = takeShot(s1, 'A', 0, shot(0));
    expect(s2.phase).toBe('reveal');
    expect(takeShot(s2, 'A', 0, shot(0.5))).toBe(s2); // can't re-shoot
    expect(takeShot(s1, 'A', 0, { x: NaN, h: 0, p: 0, c: 0 })).toBe(s1);
    expect(revealDive(s2, 'A', 0, { zone: 'left', salt: SALT })).toBe(s2); // shooter can't reveal
    const s3 = revealDive(s2, 'B', 0, { zone: 'left', salt: SALT });
    expect(s3.phase).toBe('result');
    expect(revealDive(s3, 'B', 0, { zone: 'left', salt: SALT })).toBe(s3); // replay
  });
  it('a stale mutator replayed on a newer state does nothing', () => {
    let s = playKick(flickInitial(P, 'A'), 0, 'centre'); // kick 0 done
    const replay = (st: FlickState) => pickDive(st, 'B', 0, diveCommit('left', SALT));
    expect(replay(s)).toBe(s);
    s = pickDive(s, 'A', 1, diveCommit('left', SALT));
    expect(replay(s)).toBe(s);
  });
  it('cheat detection: a reveal that does not match the commitment counts as a goal', () => {
    const k = 0;
    let s = pickDive(flickInitial(P, 'A'), 'B', k, diveCommit('left', SALT));
    s = takeShot(s, 'A', k, shot(-0.7)); // would have been saved by 'left'
    const lie = revealDive(s, 'B', k, { zone: 'right', salt: SALT });
    expect(lie.history[0]).toMatchObject({ outcome: 'goal', reason: 'cheat' });
    const wrongSalt = revealDive(s, 'B', k, { zone: 'left', salt: 'eHh4' });
    expect(wrongSalt.history[0].reason).toBe('cheat');
    const junkZone = revealDive(s, 'B', k, { zone: 'up', salt: SALT });
    expect(junkZone.history[0].reason).toBe('cheat');
    const honest = revealDive(s, 'B', k, { zone: 'left', salt: SALT });
    expect(honest.history[0]).toMatchObject({ outcome: 'saved', reason: 'dive' });
  });
  it('verifyDive', () => {
    const c = diveCommit('centre', SALT);
    expect(verifyDive(c, { zone: 'centre', salt: SALT })).toBe(true);
    expect(verifyDive(c, { zone: 'left', salt: SALT })).toBe(false);
    expect(verifyDive(null, { zone: 'centre', salt: SALT })).toBe(false);
    expect(verifyDive(c, null)).toBe(false);
  });
  it('no reveal at all (lost secret) = forfeit goal; shooter can force it', () => {
    let s = pickDive(flickInitial(P, 'A'), 'B', 0, diveCommit('left', SALT));
    s = takeShot(s, 'A', 0, shot(0));
    expect(revealDive(s, 'B', 0, null).history[0]).toMatchObject({ outcome: 'goal', reason: 'forfeit' });
    expect(forfeitKeeper(s, 'B', 0)).toBe(s); // keeper can't use the shooter's shortcut
    expect(forfeitKeeper(s, 'A', 0).history[0].reason).toBe('forfeit');
    expect(forfeitKeeper(forfeitKeeper(s, 'A', 0), 'A', 0).history).toHaveLength(1);
  });
  it('a full shootout: 3–0 after three kicks each ends early; winner reported', () => {
    let s = flickInitial(P, 'A');
    // A scores every time (B keeps diving to the wrong side), B misses wide every time
    for (let i = 0; i < 6 && s.phase !== 'over'; i++) {
      s = i % 2 === 0 ? playKick(s, -0.8, 'right') : playKick(s, 1.5, 'left');
    }
    expect(s.phase).toBe('over');
    expect(s.history).toHaveLength(6);
    expect(s.scores).toEqual({ A: 3, B: 0 });
    expect(flickWinner(s)).toBe('A');
    // nothing further is accepted
    expect(pickDive(s, 'B', 6, diveCommit('left', SALT))).toBe(s);
  });
  it('tied after 5 each goes to sudden death and is decided in the pair', () => {
    let s = flickInitial(P, 'A');
    for (let i = 0; i < 10; i++) s = playKick(s, -0.8, 'right'); // everyone scores
    expect(s.phase).toBe('result');
    expect(s.history).toHaveLength(10);
    expect(flickWinner(s)).toBeNull();
    s = playKick(s, -0.8, 'right'); // A scores
    expect(s.phase).toBe('result');
    s = playKick(s, 0, 'centre'); // B saved
    expect(s.phase).toBe('over');
    expect(flickWinner(s)).toBe('A');
    expect(s.history).toHaveLength(12);
  });
  it('rematch swaps who shoots first and resets', () => {
    let s = flickInitial(P, 'A');
    for (let i = 0; i < 6; i++) s = playKick(s, i % 2 === 0 ? -0.8 : 1.5, i % 2 === 0 ? 'right' : 'left');
    expect(s.phase).toBe('over');
    const r = flickRematch(s, s.round);
    expect(r.first).toBe('B');
    expect(r.phase).toBe('pick');
    expect(r.history).toEqual([]);
    expect(r.scores).toEqual({ A: 0, B: 0 });
    expect(flickRematch(r, r.round)).toBe(r);
    expect(flickWinner(r)).toBeNull();
  });
  it('state stays small plain JSON', () => {
    let s = flickInitial(P, 'A');
    for (let i = 0; i < 12; i++) s = playKick(s, -0.8, 'right');
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    expect(JSON.stringify(s).length).toBeLessThan(4000);
  });
});
