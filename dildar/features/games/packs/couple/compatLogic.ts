/** Compatibility Quiz rules (pure, no React). */
import { commit, verifyCommit } from '@/lib/crypto';
import type { Players, Rng } from '../../logic';
import type { Localized } from '../../packText';
import { addScore, baseState, bump } from '../../packKit';
import type { PackState } from '../../registry';
import { QUIZ_FLIRTY, QUIZ_SWEET, quizById } from './quizBank';

export const COMPAT_TOTAL = 10;
export type CompatMode = 'sweet' | 'mixed';
export type CompatReveal = { own: number; guess: number; salt: string };
export type CompatRound = {
  q: string;
  own: Record<string, number>;
  guess: Record<string, number>;
  /** players whose reveal did not match their commitment */
  bad: string[];
};
export type CompatState = PackState & {
  game: 'compat_quiz';
  phase: 'lobby' | 'play' | 'done';
  mode: CompatMode;
  total: number;
  qs: string[];
  commits: Record<string, string>;
  reveals: Record<string, CompatReveal>;
  history: CompatRound[];
};

const other = (p: Players, uid: string) => (p.a === uid ? p.b : p.a);
const isMember = (s: PackState, uid: string) => s.players.a === uid || s.players.b === uid;

export function compatInitial(players: Players): CompatState {
  return { ...baseState('compat_quiz', players), phase: 'lobby', mode: 'sweet', total: COMPAT_TOTAL, qs: [], commits: {}, reveals: {}, history: [] };
}

export const compatCommitValue = (qid: string, own: number, guess: number) => `${qid}:${own}:${guess}`;
export const compatMakeCommit = (qid: string, own: number, guess: number, salt: string) => commit(compatCommitValue(qid, own, guess), salt);

/** Picks the question ids for a game. 'mixed' (only if spicy is active) adds flirty ones. */
export function compatDeal(mode: CompatMode, total: number, rng: Rng): string[] {
  const shuffle = <T,>(a: T[]): T[] => {
    const x = a.slice();
    for (let i = x.length - 1; i > 0; i--) {
      const j = rng(i + 1);
      [x[i], x[j]] = [x[j], x[i]];
    }
    return x;
  };
  const sweet = shuffle(QUIZ_SWEET);
  if (mode === 'sweet') return sweet.slice(0, total).map((q) => q.id);
  const nFlirty = Math.min(Math.round(total * 0.4), QUIZ_FLIRTY.length);
  const picked = [...sweet.slice(0, total - nFlirty), ...shuffle(QUIZ_FLIRTY).slice(0, nFlirty)];
  return shuffle(picked).map((q) => q.id);
}

export function compatStart(s: CompatState, mode: CompatMode, qs: string[]): CompatState {
  if (s.phase !== 'lobby' && s.phase !== 'done') return s;
  return bump(s, { phase: 'play', mode, qs, total: qs.length, round: 1, commits: {}, reveals: {}, history: [], scores: { [s.players.a]: 0, [s.players.b]: 0 } });
}

export const compatQuestionId = (s: CompatState): string | null => (s.phase === 'play' ? s.qs[s.round - 1] ?? null : null);
export const compatResolved = (s: CompatState): boolean => s.phase === 'play' && s.history.length >= s.round;
export const compatBothCommitted = (s: CompatState): boolean => !!s.commits[s.players.a] && !!s.commits[s.players.b];

export function compatCommit(s: CompatState, actor: string, commitment: string, expectRound: number): CompatState {
  if (s.phase !== 'play' || !isMember(s, actor) || s.round !== expectRound || compatResolved(s) || s.commits[actor]) return s;
  return bump(s, { commits: { ...s.commits, [actor]: commitment } });
}

/** Reveals my pick. Verifies against my commitment; a cheat/mismatch scores nothing. */
export function compatReveal(s: CompatState, actor: string, own: number, guess: number, salt: string, expectRound: number): CompatState {
  if (s.phase !== 'play' || s.round !== expectRound || !isMember(s, actor) || compatResolved(s)) return s;
  if (!compatBothCommitted(s) || s.reveals[actor]) return s;
  const qid = compatQuestionId(s);
  const q = qid ? quizById(qid) : undefined;
  if (!qid || !q) return s;
  const n = q.options.length;
  const valid = Number.isInteger(own) && Number.isInteger(guess) && own >= 0 && guess >= 0 && own < n && guess < n && verifyCommit(compatCommitValue(qid, own, guess), salt, s.commits[actor]);
  const reveals = { ...s.reveals, [actor]: valid ? { own, guess, salt } : { own: -1, guess: -1, salt: '' } };
  const p = other(s.players, actor);
  if (!reveals[p]) return bump(s, { reveals });
  const round: CompatRound = { q: qid, own: {}, guess: {}, bad: [] };
  let scores = s.scores;
  for (const u of [s.players.a, s.players.b]) {
    round.own[u] = reveals[u].own;
    round.guess[u] = reveals[u].guess;
    if (reveals[u].own < 0) round.bad.push(u);
  }
  for (const u of [s.players.a, s.players.b]) {
    if (compatHit(round, u, other(s.players, u))) scores = addScore(scores, u, 1);
  }
  return bump(s, { reveals, scores, history: [...s.history, round] });
}

/** Did `guesser` guess `target`'s answer? */
export const compatHit = (r: CompatRound, guesser: string, target: string): boolean => r.guess[guesser] >= 0 && r.guess[guesser] === r.own[target];

/** Moves on once the round is resolved (or skips a stuck round). */
export function compatNext(s: CompatState, expectRound: number, skip = false): CompatState {
  if (s.phase !== 'play' || s.round !== expectRound) return s;
  if (!compatResolved(s) && !skip) return s;
  // a skipped round is recorded as empty so history length stays equal to round
  let history = s.history;
  if (!compatResolved(s)) {
    const qid = compatQuestionId(s);
    if (!qid) return s;
    history = [...history, { q: qid, own: { [s.players.a]: -1, [s.players.b]: -1 }, guess: { [s.players.a]: -1, [s.players.b]: -1 }, bad: [] }];
  }
  if (s.round >= s.total) return bump(s, { history, phase: 'done', commits: {}, reveals: {} });
  return bump(s, { history, round: s.round + 1, commits: {}, reveals: {} });
}

/** A round that was skipped (nobody revealed) has no answers and no flagged cheater. */
export const compatSkipped = (r: CompatRound): boolean => r.bad.length === 0 && Object.values(r.own).every((v) => v === -1);

export type CompatStats = { hits: Record<string, number>; possible: number; pct: number };
/** Compatibility % = correct guesses / all guesses made, skipped rounds excluded. */
export function compatStats(s: CompatState): CompatStats {
  const hits: Record<string, number> = { [s.players.a]: 0, [s.players.b]: 0 };
  let possible = 0;
  for (const r of s.history) {
    if (compatSkipped(r)) continue;
    possible += 2;
    for (const u of [s.players.a, s.players.b]) if (compatHit(r, u, other(s.players, u))) hits[u] += 1;
  }
  const total = hits[s.players.a] + hits[s.players.b];
  return { hits, possible, pct: possible ? Math.round((total / possible) * 100) : 0 };
}

const VERDICTS: { min: number; text: Localized }[] = [
  { min: 90, text: { ckb: 'ڕۆحی دووانەن! یەکتر وەک کتێبی کراوە دەخوێننەوە 💞', en: 'Soulmates! You read each other like an open book 💞' } },
  { min: 75, text: { ckb: 'زۆر نزیکن! بەتەواوی یەکتر دەناسن ✨', en: 'So in sync! You know each other really well ✨' } },
  { min: 55, text: { ckb: 'جووتێکی جوان! هێشتا شتی خۆشی زۆر هەیە بۆ دۆزینەوە 🌷', en: 'A lovely match! Still plenty of sweet things to discover 🌷' } },
  { min: 35, text: { ckb: 'سەرسوڕهێنەر! ئێوە هێشتا زۆر شتتان بۆ یەکتر ماوە 🔍', en: 'Full of surprises! You still have so much to learn about each other 🔍' } },
  { min: 0, text: { ckb: 'ئەمە دەست پێکە! زۆر پرسیار بکەن و یەکتر بناسن 🌱', en: 'A fresh start! Ask lots of questions and get to know each other 🌱' } },
];
export const compatVerdict = (pct: number): Localized => (VERDICTS.find((v) => pct >= v.min) ?? VERDICTS[VERDICTS.length - 1]).text;
export const COMPAT_VERDICTS = VERDICTS;

export function compatWinner(s: CompatState): string | 'draw' | null {
  if (s.phase !== 'done') return null;
  const a = s.scores[s.players.a] ?? 0;
  const b = s.scores[s.players.b] ?? 0;
  return a === b ? 'draw' : a > b ? s.players.a : s.players.b;
}
