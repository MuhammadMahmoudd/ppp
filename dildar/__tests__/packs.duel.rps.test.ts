import { commit } from '../lib/crypto';
import {
  rpsBothCommitted, rpsCommitPick, rpsCommitment, rpsCompare, rpsInitial, rpsNeed, rpsRematch, rpsReveal, rpsStart, rpsWinner, type RpsPick, type RpsState,
} from '../features/games/packs/duel/rpsLogic';

const P = { a: 'A', b: 'B' };
const play = (s: RpsState, pa: RpsPick, pb: RpsPick): RpsState => {
  const r = s.round;
  let x = rpsCommitPick(s, 'A', rpsCommitment(pa, 'sa'), r);
  x = rpsCommitPick(x, 'B', rpsCommitment(pb, 'sb'), r);
  x = rpsReveal(x, 'A', pa, 'sa', r);
  return rpsReveal(x, 'B', pb, 'sb', r);
};

describe('rps', () => {
  it('compare table', () => {
    expect(rpsCompare('rock', 'scissors')).toBe(1);
    expect(rpsCompare('scissors', 'rock')).toBe(-1);
    expect(rpsCompare('paper', 'rock')).toBe(1);
    expect(rpsCompare('scissors', 'paper')).toBe(1);
    expect(rpsCompare('paper', 'paper')).toBe(0);
  });
  it('need wins', () => {
    expect([3, 5, 7].map(rpsNeed)).toEqual([2, 3, 4]);
  });
  it('starts once and only with a valid best-of', () => {
    const s = rpsStart(rpsInitial(P), 7);
    expect(s.phase).toBe('play');
    expect(s.bestOf).toBe(7);
    expect(rpsStart(s, 3).bestOf).toBe(7);
  });
  it('does not accept picks before start', () => {
    const s = rpsInitial(P);
    expect(rpsCommitPick(s, 'A', 'x', 1)).toBe(s);
  });
  it('commit then reveal resolves the round and clears secrets', () => {
    let s = rpsStart(rpsInitial(P), 5);
    s = rpsCommitPick(s, 'A', rpsCommitment('rock', 's1'), 1);
    expect(rpsBothCommitted(s)).toBe(false);
    s = rpsCommitPick(s, 'B', rpsCommitment('scissors', 's2'), 1);
    expect(rpsBothCommitted(s)).toBe(true);
    s = rpsReveal(s, 'A', 'rock', 's1', 1);
    expect(s.history.length).toBe(0);
    s = rpsReveal(s, 'B', 'scissors', 's2', 1);
    expect(s.scores).toEqual({ A: 1, B: 0 });
    expect(s.history[0]).toEqual({ picks: { A: 'rock', B: 'scissors' }, winner: 'A' });
    expect(s.commits).toEqual({});
    expect(s.round).toBe(2);
  });
  it('cannot reveal before both committed or change a commit', () => {
    let s = rpsStart(rpsInitial(P), 5);
    s = rpsCommitPick(s, 'A', rpsCommitment('rock', 's'), 1);
    expect(rpsReveal(s, 'A', 'rock', 's', 1)).toBe(s);
    expect(rpsCommitPick(s, 'A', rpsCommitment('paper', 's'), 1)).toBe(s);
  });
  it('a cheating reveal forfeits the round', () => {
    let s = rpsStart(rpsInitial(P), 5);
    s = rpsCommitPick(s, 'A', rpsCommitment('rock', 's1'), 1);
    s = rpsCommitPick(s, 'B', rpsCommitment('paper', 's2'), 1);
    s = rpsReveal(s, 'A', 'rock', 's1', 1);
    s = rpsReveal(s, 'B', 'scissors', 's2', 1); // lied: committed paper
    expect(s.history[0].winner).toBe('A');
  });
  it('stale mutators (old round) are ignored', () => {
    let s = rpsStart(rpsInitial(P), 5);
    s = play(s, 'rock', 'rock');
    expect(s.round).toBe(2);
    expect(rpsCommitPick(s, 'A', 'x', 1)).toBe(s);
    expect(rpsReveal(s, 'A', 'rock', 's', 1)).toBe(s);
  });
  it('draws do not score and the match continues', () => {
    let s = rpsStart(rpsInitial(P), 3);
    s = play(s, 'rock', 'rock');
    expect(s.scores).toEqual({ A: 0, B: 0 });
    expect(s.phase).toBe('play');
    expect(rpsWinner(s)).toBeNull();
  });
  it('best of 3 ends at 2 wins; best of 5 at 3', () => {
    let s = rpsStart(rpsInitial(P), 3);
    s = play(s, 'rock', 'scissors');
    s = play(s, 'rock', 'scissors');
    expect(s.phase).toBe('done');
    expect(rpsWinner(s)).toBe('A');
    let t = rpsStart(rpsInitial(P), 5);
    t = play(t, 'rock', 'paper');
    t = play(t, 'rock', 'paper');
    expect(t.phase).toBe('play');
    t = play(t, 'paper', 'rock');
    t = play(t, 'rock', 'paper');
    expect(t.phase).toBe('done');
    expect(rpsWinner(t)).toBe('B');
  });
  it('rematch resets scores and keeps bestOf', () => {
    let s = rpsStart(rpsInitial(P), 3);
    s = play(s, 'rock', 'scissors');
    s = play(s, 'rock', 'scissors');
    const r = rpsRematch(s);
    expect(r.phase).toBe('setup');
    expect(r.scores).toEqual({ A: 0, B: 0 });
    expect(r.bestOf).toBe(3);
  });
  it('commitment is salted', () => {
    expect(commit('rock', 'a')).not.toBe(commit('rock', 'b'));
  });
});
