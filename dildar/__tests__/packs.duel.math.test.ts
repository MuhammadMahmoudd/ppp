import { genQuestions, mathAnswer, mathForce, mathInitial, mathStart, mathWinner, parseAnswer, MATH_QUESTIONS, type MathLevel, type MathState } from '../features/games/packs/duel/mathLogic';

const P = { a: 'A', b: 'B' };
const T = 1_700_000_000_000;
const started = (): MathState => mathStart(mathInitial(P), 2, 'seed1', T);

describe('math race', () => {
  it('same seed gives identical questions; different seed differs', () => {
    expect(genQuestions('x', 2)).toEqual(genQuestions('x', 2));
    expect(genQuestions('x', 2)).not.toEqual(genQuestions('y', 2));
    expect(genQuestions('x', 2)).toHaveLength(MATH_QUESTIONS);
  });
  it('answers are correct, non-negative integers for every level', () => {
    for (const level of [1, 2, 3] as MathLevel[]) {
      for (let k = 0; k < 40; k++) {
        for (const q of genQuestions(`s${k}`, level)) {
          const [x, op, y] = q.text.split(' ');
          const a = Number(x), b = Number(y);
          const want = op === '+' ? a + b : op === '−' ? a - b : op === '×' ? a * b : a / b;
          expect(q.answer).toBe(want);
          expect(Number.isInteger(q.answer)).toBe(true);
          expect(q.answer).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });
  it('higher levels use bigger numbers', () => {
    const max = (l: MathLevel) => Math.max(...genQuestions('m', l, 200).map((q) => q.answer));
    expect(max(3)).toBeGreaterThan(max(1));
  });
  it('parses digits incl. Arabic-Indic', () => {
    expect(parseAnswer(' 42 ')).toBe(42);
    expect(parseAnswer('١٢')).toBe(12);
    expect(parseAnswer('۷')).toBe(7);
    expect(parseAnswer('')).toBeNull();
    expect(parseAnswer('4a')).toBeNull();
    expect(parseAnswer('-3')).toBeNull();
  });
  it('faster correct answer wins the point', () => {
    let s = started();
    s = mathAnswer(s, 'A', 0, 2400, T + 5000);
    expect(s.q).toBe(0);
    s = mathAnswer(s, 'B', 0, 1800, T + 5200);
    expect(s.q).toBe(1);
    expect(s.scores).toEqual({ A: 0, B: 1 });
    expect(s.history[0].winner).toBe('B');
    expect(s.answers).toEqual({});
  });
  it('a missing answer loses to a correct one; both missing = no point', () => {
    let s = started();
    s = mathAnswer(s, 'A', 0, -1, T);
    s = mathAnswer(s, 'B', 0, 9000, T);
    expect(s.scores.B).toBe(1);
    s = mathAnswer(s, 'A', 1, -1, T);
    s = mathAnswer(s, 'B', 1, -1, T);
    expect(s.scores).toEqual({ A: 0, B: 1 });
    expect(s.history[1].winner).toBe('none');
  });
  it('equal times are a draw without points', () => {
    let s = started();
    s = mathAnswer(s, 'A', 0, 1000, T);
    s = mathAnswer(s, 'B', 0, 1000, T);
    expect(s.history[0].winner).toBe('draw');
    expect(s.scores).toEqual({ A: 0, B: 0 });
  });
  it('replayed / stale answers are ignored', () => {
    let s = started();
    s = mathAnswer(s, 'A', 0, 1000, T);
    expect(mathAnswer(s, 'A', 0, 1, T)).toBe(s);
    s = mathAnswer(s, 'B', 0, 2000, T);
    expect(mathAnswer(s, 'B', 0, 1, T)).toBe(s); // question 0 is over
  });
  it('force moves on when the partner is gone', () => {
    let s = started();
    s = mathAnswer(s, 'A', 0, 3000, T);
    s = mathForce(s, 'B', 0, T);
    expect(s.q).toBe(1);
    expect(s.scores.A).toBe(1);
  });
  it('finishes after ten questions with a winner', () => {
    let s = started();
    for (let q = 0; q < MATH_QUESTIONS; q++) {
      s = mathAnswer(s, 'A', q, 500, T);
      s = mathAnswer(s, 'B', q, q < 3 ? 400 : 900, T);
    }
    expect(s.phase).toBe('done');
    expect(s.scores).toEqual({ A: 7, B: 3 });
    expect(mathWinner(s)).toBe('A');
  });
  it('next question appears after the absolute pause', () => {
    let s = started();
    s = mathAnswer(s, 'A', 0, 100, T + 1000);
    s = mathAnswer(s, 'B', 0, 200, T + 1000);
    expect(new Date(s.at).getTime()).toBeGreaterThan(T + 1000);
  });
});
