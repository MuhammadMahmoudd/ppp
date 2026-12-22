import { goDelayMs, reactionBegin, reactionInitial, reactionNeed, reactionRematch, reactionReport, reactionWinner, roundWinner, REACTION_LEAD_MIN_MS, type ReactionState } from '../features/games/packs/duel/reactionLogic';

const P = { a: 'A', b: 'B' };
const T = 1_700_000_000_000;
const live = (): ReactionState => reactionBegin(reactionInitial(P), T, 0.5);

describe('reaction race', () => {
  it('go time has at least the lead and is absolute', () => {
    expect(goDelayMs(0)).toBe(REACTION_LEAD_MIN_MS);
    expect(goDelayMs(0.999)).toBeLessThan(REACTION_LEAD_MIN_MS + 4000);
    const s = live();
    expect(s.phase).toBe('live');
    expect(new Date(s.goAt).getTime()).toBe(T + goDelayMs(0.5));
  });
  it('begin only from setup/ready', () => {
    const s = live();
    expect(reactionBegin(s, T + 1, 0.1)).toBe(s);
  });
  it('lower time wins', () => {
    let s = live();
    s = reactionReport(s, 'A', 1, { ms: 310 });
    expect(s.phase).toBe('live');
    s = reactionReport(s, 'B', 1, { ms: 250 });
    expect(s.scores).toEqual({ A: 0, B: 1 });
    expect(s.phase).toBe('ready');
    expect(s.round).toBe(2);
    expect(s.history[0].winner).toBe('B');
  });
  it('early tap loses immediately, without waiting for the partner', () => {
    let s = live();
    s = reactionReport(s, 'A', 1, { early: true });
    expect(s.scores).toEqual({ A: 0, B: 1 });
    expect(s.phase).toBe('ready');
  });
  it('early tap loses even if the partner already reacted', () => {
    let s = live();
    s = reactionReport(s, 'B', 1, { ms: 200 });
    s = reactionReport(s, 'A', 1, { early: true });
    expect(s.scores.B).toBe(1);
  });
  it('roundWinner edge cases', () => {
    expect(roundWinner(P, { A: { early: true }, B: { early: true } })).toBe('draw');
    expect(roundWinner(P, { A: { ms: 200 }, B: { ms: 200 } })).toBe('draw');
    expect(roundWinner(P, { A: { miss: true }, B: { ms: 900 } })).toBe('B');
    expect(roundWinner(P, { A: { miss: true }, B: { miss: true } })).toBe('draw');
    expect(roundWinner(P, { A: { ms: 200 } })).toBeNull();
  });
  it('stale reports are ignored', () => {
    let s = live();
    s = reactionReport(s, 'A', 1, { ms: 200 });
    expect(reactionReport(s, 'A', 1, { ms: 100 })).toBe(s);
    s = reactionReport(s, 'B', 1, { ms: 300 });
    expect(reactionReport(s, 'B', 1, { early: true })).toBe(s); // round 1 is over
  });
  it('best of five: first to three', () => {
    expect(reactionNeed()).toBe(3);
    let s = reactionInitial(P);
    for (let i = 0; i < 3; i++) {
      s = reactionBegin(s, T, 0);
      s = reactionReport(s, 'A', s.round, { ms: 200 });
      s = reactionReport(s, 'B', s.round, { ms: 300 });
    }
    expect(s.phase).toBe('done');
    expect(reactionWinner(s)).toBe('A');
    expect(reactionBegin(s, T, 0)).toBe(s);
    expect(reactionRematch(s).phase).toBe('setup');
  });
  it('draw rounds give no point', () => {
    let s = live();
    s = reactionReport(s, 'A', 1, { ms: 200 });
    s = reactionReport(s, 'B', 1, { ms: 200 });
    expect(s.scores).toEqual({ A: 0, B: 0 });
    expect(s.round).toBe(2);
  });
});
