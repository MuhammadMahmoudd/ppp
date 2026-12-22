import {
  accuracyOf, cleanInput, emptyStats, makeResult, pickSentence, progressPct, sentenceList, typeStep, typingInitial, typingProgress, typingReport, typingStart, typingWinner, wpmOf,
  type TypingResult,
} from '../features/games/packs/duel/typingLogic';
import { SENTENCES_CKB, SENTENCES_EN } from '../features/games/packs/duel/typingText';

const P = { a: 'A', b: 'B' };
const res = (o: Partial<TypingResult>): TypingResult => ({ done: true, ms: 20000, acc: 1, wpm: 40, pct: 100, ...o });

describe('typing race', () => {
  it('has 20+ sentences per language, no digits, no duplicates', () => {
    for (const l of [SENTENCES_CKB, SENTENCES_EN]) {
      expect(l.length).toBeGreaterThanOrEqual(20);
      expect(new Set(l).size).toBe(l.length);
      l.forEach((t) => expect(/[0-9٠-٩۰-۹]/.test(t)).toBe(false));
    }
  });
  it('seed + language pick the same sentence everywhere', () => {
    expect(pickSentence('abc', 'en')).toEqual(pickSentence('abc', 'en'));
    expect(pickSentence('abc', 'ckb').text).toBe(sentenceList('ckb')[pickSentence('abc', 'ckb').idx]);
    const idxs = new Set(Array.from({ length: 60 }, (_, i) => pickSentence(`s${i}`, 'en').idx));
    expect(idxs.size).toBeGreaterThan(5);
  });
  it('wpm uses 5 chars per word', () => {
    expect(wpmOf(50, 60000)).toBe(10);
    expect(wpmOf(100, 30000)).toBe(40);
    expect(wpmOf(10, 0)).toBe(0);
  });
  it('accuracy counts wrong keystrokes even if fixed later', () => {
    const t = 'hello';
    let st = emptyStats();
    let prev = '';
    for (const next of ['h', 'he', 'hex', 'he', 'hel', 'hell', 'hello']) {
      st = typeStep(t, prev, next, st);
      prev = next;
    }
    expect(st).toEqual({ keys: 6, errors: 1 });
    expect(accuracyOf(st)).toBeCloseTo(5 / 6);
  });
  it('pasting several wrong chars counts each', () => {
    expect(typeStep('abc', '', 'xyz', emptyStats())).toEqual({ keys: 3, errors: 3 });
  });
  it('progress is the correct prefix', () => {
    expect(progressPct('abcd', 'ab')).toBe(50);
    expect(progressPct('abcd', 'axcd')).toBe(25);
    expect(progressPct('abcd', 'abcd')).toBe(100);
    expect(progressPct('', '')).toBe(0);
  });
  it('cleans input', () => {
    expect(cleanInput('a\nb')).toBe('a b');
  });
  it('makeResult for finished and given-up', () => {
    const r = makeResult('hello world', 'hello world', { keys: 11, errors: 0 }, 6000, true);
    expect(r).toMatchObject({ done: true, acc: 1, pct: 100, wpm: 22 });
    const g = makeResult('hello world', 'hello', { keys: 5, errors: 0 }, 6000, false);
    expect(g.done).toBe(false);
    expect(g.pct).toBe(45);
  });
  it('winner: faster accurate finisher', () => {
    expect(typingWinner(P, { A: res({ ms: 15000 }), B: res({ ms: 18000 }) })).toBe('A');
  });
  it('winner: inaccurate fast finisher loses to accurate slower one', () => {
    expect(typingWinner(P, { A: res({ ms: 10000, acc: 0.85 }), B: res({ ms: 30000, acc: 0.95 }) })).toBe('B');
  });
  it('winner: nobody accurate → higher wpm × accuracy', () => {
    expect(typingWinner(P, { A: res({ acc: 0.8, wpm: 60 }), B: res({ acc: 0.7, wpm: 50 }) })).toBe('A');
    expect(typingWinner(P, { A: res({ acc: 0.8, wpm: 40 }), B: res({ acc: 0.8, wpm: 40 }) })).toBe('draw');
  });
  it('exactly 90% accuracy is accepted', () => {
    expect(typingWinner(P, { A: res({ ms: 9000, acc: 0.9 }), B: res({ ms: 12000, acc: 1 }) })).toBe('A');
  });
  it('waiting for the partner gives no winner', () => {
    expect(typingWinner(P, { A: res({}) })).toBeNull();
  });
  it('state flow: start, progress only rises, reports end the game', () => {
    let s = typingStart(typingInitial(P), 'en', 'seed', 1_700_000_000_000);
    expect(s.phase).toBe('play');
    expect(new Date(s.startAt).getTime()).toBeGreaterThan(1_700_000_000_000);
    s = typingProgress(s, 'A', 40);
    s = typingProgress(s, 'A', 20);
    expect(s.progress.A).toBe(40);
    s = typingReport(s, 'A', res({ ms: 12000 }));
    expect(s.phase).toBe('play');
    expect(typingProgress(s, 'A', 10)).toBe(s);
    s = typingReport(s, 'B', res({ ms: 14000 }));
    expect(s.phase).toBe('done');
    expect(s.scores).toEqual({ A: 1, B: 0 });
    expect(typingReport(s, 'B', res({}))).toBe(s);
  });
});
