/** Typing Race maths. Pure, no React. */
import { baseState, seededRng, type Players } from '../../packKit';
import type { PackState } from '../../registry';
import { SENTENCES_CKB, SENTENCES_EN } from './typingText';

export type TypingLang = 'ckb' | 'en';
export const TYPING_LEAD_MS = 4500;
export const MIN_ACCURACY = 0.9;

export type TypingResult = {
  /** finished the sentence (false = gave up) */
  done: boolean;
  /** this phone's own measured time, ms */
  ms: number;
  /** 0..1 */
  acc: number;
  wpm: number;
  /** percent of the sentence that was correct when reporting */
  pct: number;
};

export type TypingState = PackState & {
  game: 'typing_race';
  phase: 'setup' | 'play' | 'done';
  seed: string;
  lang: TypingLang;
  /** index in the sentence list */
  idx: number;
  /** absolute start (ISO) */
  startAt: string;
  progress: Record<string, number>;
  results: Record<string, TypingResult>;
};

export const typingInitial = (players: Players): TypingState => ({
  ...baseState('typing_race', players),
  game: 'typing_race',
  phase: 'setup',
  seed: '',
  lang: 'en',
  idx: 0,
  startAt: new Date(0).toISOString(),
  progress: {},
  results: {},
});

export const sentenceList = (lang: TypingLang): string[] => (lang === 'ckb' ? SENTENCES_CKB : SENTENCES_EN);
export function pickSentence(seed: string, lang: TypingLang): { idx: number; text: string } {
  const list = sentenceList(lang);
  const idx = seededRng(`typing|${seed}`)(list.length);
  return { idx, text: list[idx] };
}
export const sentenceOf = (s: TypingState): string => sentenceList(s.lang)[s.idx] ?? '';

export type TypeStats = { keys: number; errors: number };
export const emptyStats = (): TypeStats => ({ keys: 0, errors: 0 });

/** Tidy what the keyboard produced (NFC, no line breaks). */
export const cleanInput = (t: string): string => t.normalize('NFC').replace(/[\r\n]+/g, ' ');

/** Update keystroke stats after the input box changed from `prev` to `next` (only growth counts). */
export function typeStep(target: string, prev: string, next: string, st: TypeStats): TypeStats {
  if (next.length <= prev.length) return st;
  let { keys, errors } = st;
  for (let i = prev.length; i < next.length; i++) {
    keys++;
    if (next[i] !== target[i]) errors++;
  }
  return { keys, errors };
}

export const accuracyOf = (st: TypeStats): number => (st.keys === 0 ? 1 : Math.max(0, (st.keys - st.errors) / st.keys));
/** Length of the correct prefix as a percentage of the target. */
export const progressPct = (target: string, typed: string): number => {
  let i = 0;
  while (i < typed.length && i < target.length && typed[i] === target[i]) i++;
  return target.length ? Math.round((i / target.length) * 100) : 0;
};
export const isComplete = (target: string, typed: string): boolean => typed === target;

/** Standard words per minute: 5 characters = 1 word. */
export function wpmOf(chars: number, ms: number): number {
  if (ms <= 0) return 0;
  return Math.round((chars / 5 / (ms / 60000)) * 10) / 10;
}

export function makeResult(target: string, typed: string, st: TypeStats, ms: number, done: boolean): TypingResult {
  return {
    done,
    ms: Math.max(0, Math.round(ms)),
    acc: Math.round(accuracyOf(st) * 1000) / 1000,
    wpm: wpmOf(done ? target.length : Math.round((progressPct(target, typed) / 100) * target.length), ms),
    pct: done ? 100 : progressPct(target, typed),
  };
}

const score = (r: TypingResult): number => r.wpm * r.acc * (r.done ? 1 : r.pct / 100);

/** Finished first with ≥ 90 % accuracy wins; otherwise the higher score (wpm × accuracy). */
export function typingWinner(players: Players, results: Record<string, TypingResult>): string | 'draw' | null {
  const a = results[players.a];
  const b = results[players.b];
  if (!a || !b) return null;
  const ok = (r: TypingResult) => r.done && r.acc >= MIN_ACCURACY;
  if (ok(a) && ok(b)) return a.ms === b.ms ? 'draw' : a.ms < b.ms ? players.a : players.b;
  if (ok(a)) return players.a;
  if (ok(b)) return players.b;
  const sa = score(a);
  const sb = score(b);
  return sa === sb ? 'draw' : sa > sb ? players.a : players.b;
}

export function typingStart(s: TypingState, lang: TypingLang, seed: string, nowMs: number): TypingState {
  if (s.phase !== 'setup') return s;
  const { idx } = pickSentence(seed, lang);
  return { ...s, phase: 'play', seed, lang, idx, startAt: new Date(nowMs + TYPING_LEAD_MS).toISOString(), progress: {}, results: {}, updatedAt: new Date(nowMs).toISOString() };
}

export function typingProgress(s: TypingState, uid: string, pct: number): TypingState {
  if (s.phase !== 'play' || s.results[uid] || (uid !== s.players.a && uid !== s.players.b)) return s;
  const p = Math.max(s.progress[uid] ?? 0, Math.min(100, Math.round(pct)));
  return p === s.progress[uid] ? s : { ...s, progress: { ...s.progress, [uid]: p } };
}

export function typingReport(s: TypingState, uid: string, r: TypingResult): TypingState {
  if (s.phase !== 'play' || s.results[uid] || (uid !== s.players.a && uid !== s.players.b)) return s;
  const results = { ...s.results, [uid]: r };
  const progress = { ...s.progress, [uid]: r.pct };
  const both = !!results[s.players.a] && !!results[s.players.b];
  const w = both ? typingWinner(s.players, results) : null;
  const scores = w && w !== 'draw' ? { ...s.scores, [w]: (s.scores[w] ?? 0) + 1 } : s.scores;
  return { ...s, results, progress, scores, phase: both ? 'done' : 'play', updatedAt: new Date().toISOString() };
}

export function typingWinnerOf(s: PackState): string | 'draw' | null {
  const t = s as TypingState;
  return t.phase === 'done' ? typingWinner(t.players, t.results) : null;
}
