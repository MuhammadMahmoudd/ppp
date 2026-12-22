/** Math Race: seeded questions, both phones get the same ten. Pure, no React. */
import { baseState, seededRng, type Players } from '../../packKit';
import type { PackState } from '../../registry';

export type MathLevel = 1 | 2 | 3;
export const MATH_LEVELS: MathLevel[] = [1, 2, 3];
export const MATH_QUESTIONS = 10;
export const MATH_PAUSE_MS = 2600;

export type MathQuestion = { text: string; answer: number };
/** ms = this phone's own measured time for a correct answer; -1 = no (correct) answer. */
export type MathEntry = { ms: number };
export type MathRound = { q: number; winner: string | 'draw' | 'none'; ms: Record<string, number> };

export type MathState = PackState & {
  game: 'math_race';
  phase: 'setup' | 'play' | 'done';
  level: MathLevel;
  seed: string;
  /** index of the current question */
  q: number;
  /** absolute time the current question appears (ISO) */
  at: string;
  answers: Record<string, MathEntry>;
  history: MathRound[];
};

export const mathInitial = (players: Players): MathState => ({
  ...baseState('math_race', players),
  game: 'math_race',
  phase: 'setup',
  level: 1,
  seed: '',
  q: 0,
  at: new Date(0).toISOString(),
  answers: {},
  history: [],
});

/** The same seed always gives the same list. */
export function genQuestions(seed: string, level: MathLevel, n = MATH_QUESTIONS): MathQuestion[] {
  const r = seededRng(`math|${level}|${seed}`);
  const between = (lo: number, hi: number) => lo + r(hi - lo + 1);
  const out: MathQuestion[] = [];
  for (let i = 0; i < n; i++) {
    // kinds: 0 +, 1 −, 2 ×, 3 ÷ (easy mostly + −)
    const kind = level === 1 ? r(5) % 2 : level === 2 ? r(4) : r(8) % 4;
    let text: string;
    let answer: number;
    if (kind === 0) {
      const [lo, hi] = level === 1 ? [3, 20] : level === 2 ? [12, 90] : [120, 780];
      const a = between(lo, hi);
      const b = between(lo, hi);
      text = `${a} + ${b}`;
      answer = a + b;
    } else if (kind === 1) {
      const [lo, hi] = level === 1 ? [3, 20] : level === 2 ? [12, 90] : [120, 780];
      const x = between(lo, hi);
      const y = between(lo, hi);
      const a = Math.max(x, y);
      const b = Math.min(x, y);
      text = `${a} − ${b}`;
      answer = a - b;
    } else if (kind === 2) {
      const [alo, ahi, blo, bhi] = level === 1 ? [2, 5, 2, 5] : level === 2 ? [3, 9, 3, 12] : [6, 19, 4, 15];
      const a = between(alo, ahi);
      const b = between(blo, bhi);
      text = `${a} × ${b}`;
      answer = a * b;
    } else {
      const [blo, bhi, qlo, qhi] = level === 1 ? [2, 5, 2, 5] : level === 2 ? [2, 9, 3, 12] : [3, 15, 4, 19];
      const b = between(blo, bhi);
      const quo = between(qlo, qhi);
      text = `${b * quo} ÷ ${b}`;
      answer = quo;
    }
    out.push({ text, answer });
  }
  return out;
}

/** Digits only (accepts Arabic-Indic and Persian digits typed on a Kurdish keyboard). */
export function parseAnswer(raw: string): number | null {
  const ascii = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .trim();
  return /^\d{1,7}$/.test(ascii) ? Number(ascii) : null;
}

export function mathStart(s: MathState, level: MathLevel, seed: string, atMs: number): MathState {
  if (s.phase !== 'setup') return s;
  return { ...s, phase: 'play', level, seed, q: 0, at: new Date(atMs + 3500).toISOString(), answers: {}, history: [], updatedAt: new Date(atMs).toISOString() };
}

function resolve(s: MathState, nowMs: number): MathState {
  const { a, b } = s.players;
  const ma = s.answers[a]?.ms ?? -1;
  const mb = s.answers[b]?.ms ?? -1;
  let winner: MathRound['winner'] = 'none';
  if (ma >= 0 && (mb < 0 || ma < mb)) winner = a;
  else if (mb >= 0 && (ma < 0 || mb < ma)) winner = b;
  else if (ma >= 0 && ma === mb) winner = 'draw';
  const scores = winner === a || winner === b ? { ...s.scores, [winner]: (s.scores[winner] ?? 0) + 1 } : s.scores;
  const q = s.q + 1;
  return {
    ...s,
    scores,
    history: [...s.history, { q: s.q, winner, ms: { [a]: ma, [b]: mb } }],
    answers: {},
    q,
    at: new Date(nowMs + MATH_PAUSE_MS).toISOString(),
    phase: q >= MATH_QUESTIONS ? 'done' : 'play',
    round: q + 1,
    updatedAt: new Date(nowMs).toISOString(),
  };
}

/** Record this phone's result for question `q` (ms < 0 = gave up / timed out). Replay-safe. */
export function mathAnswer(s: MathState, uid: string, q: number, ms: number, nowMs: number): MathState {
  if (s.phase !== 'play' || s.q !== q || s.answers[uid] || !(uid === s.players.a || uid === s.players.b)) return s;
  const next: MathState = { ...s, answers: { ...s.answers, [uid]: { ms: Math.max(-1, Math.round(ms)) } } };
  return next.answers[s.players.a] && next.answers[s.players.b] ? resolve(next, nowMs) : { ...next, updatedAt: new Date(nowMs).toISOString() };
}

/** Partner is gone: give them "no answer" and move on. */
export function mathForce(s: MathState, other: string, q: number, nowMs: number): MathState {
  return mathAnswer(s, other, q, -1, nowMs);
}

export function mathLeader(s: MathState): string | 'draw' {
  const a = s.scores[s.players.a] ?? 0;
  const b = s.scores[s.players.b] ?? 0;
  return a === b ? 'draw' : a > b ? s.players.a : s.players.b;
}

export const mathWinner = (s: PackState): string | 'draw' | null => ((s as MathState).phase === 'done' ? mathLeader(s as MathState) : null);
