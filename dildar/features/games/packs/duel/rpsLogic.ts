/** Rock Paper Scissors: best-of-N with commit → reveal. Pure, no React. */
import { commit, verifyCommit } from '@/lib/crypto';
import { baseState, otherOf, type Players } from '../../packKit';
import type { PackState } from '../../registry';

export type RpsPick = 'rock' | 'paper' | 'scissors';
export const RPS_PICKS: RpsPick[] = ['rock', 'paper', 'scissors'];
export const RPS_BEST_OF = [3, 5, 7] as const;
export type RpsBestOf = (typeof RPS_BEST_OF)[number];

export type RpsRound = { picks: Record<string, RpsPick | 'none'>; winner: string | 'draw' };

export type RpsState = PackState & {
  game: 'rps';
  phase: 'setup' | 'play' | 'done';
  bestOf: RpsBestOf;
  commits: Record<string, string>;
  reveals: Record<string, { pick: RpsPick; salt: string }>;
  history: RpsRound[];
};

export const rpsInitial = (players: Players): RpsState => ({
  ...baseState('rps', players),
  game: 'rps',
  phase: 'setup',
  bestOf: 5,
  commits: {},
  reveals: {},
  history: [],
});

export const rpsNeed = (bestOf: number): number => Math.floor(bestOf / 2) + 1;

/** 1 if a beats b, -1 if b beats a, 0 for a draw. */
export function rpsCompare(a: RpsPick, b: RpsPick): 1 | -1 | 0 {
  if (a === b) return 0;
  return (a === 'rock' && b === 'scissors') || (a === 'paper' && b === 'rock') || (a === 'scissors' && b === 'paper') ? 1 : -1;
}

export const rpsCommitment = (pick: RpsPick, salt: string): string => commit(pick, salt);
const isPick = (p: unknown): p is RpsPick => p === 'rock' || p === 'paper' || p === 'scissors';

/** Only valid before the first round. */
export function rpsStart(s: RpsState, bestOf: RpsBestOf): RpsState {
  if (s.phase !== 'setup' || !RPS_BEST_OF.includes(bestOf)) return s;
  return { ...s, phase: 'play', bestOf, updatedAt: new Date().toISOString() };
}

export function rpsCommitPick(s: RpsState, uid: string, commitment: string, round: number): RpsState {
  if (s.phase !== 'play' || s.round !== round || s.commits[uid] || !(uid === s.players.a || uid === s.players.b)) return s;
  return { ...s, commits: { ...s.commits, [uid]: commitment }, updatedAt: new Date().toISOString() };
}

export const rpsBothCommitted = (s: RpsState): boolean => !!s.commits[s.players.a] && !!s.commits[s.players.b];

export function rpsLeader(s: RpsState): string | 'draw' {
  const a = s.scores[s.players.a] ?? 0;
  const b = s.scores[s.players.b] ?? 0;
  return a === b ? 'draw' : a > b ? s.players.a : s.players.b;
}

/** Resolve the round once both reveals are in. A bad reveal forfeits the round. */
function resolve(s: RpsState): RpsState {
  const { a, b } = s.players;
  const picks: Record<string, RpsPick | 'none'> = {};
  for (const uid of [a, b]) {
    const r = s.reveals[uid];
    picks[uid] = r && isPick(r.pick) && verifyCommit(r.pick, r.salt, s.commits[uid] ?? '') ? r.pick : 'none';
  }
  let winner: string | 'draw' = 'draw';
  if (picks[a] === 'none' && picks[b] !== 'none') winner = b;
  else if (picks[b] === 'none' && picks[a] !== 'none') winner = a;
  else if (picks[a] !== 'none' && picks[b] !== 'none') {
    const c = rpsCompare(picks[a] as RpsPick, picks[b] as RpsPick);
    winner = c === 0 ? 'draw' : c > 0 ? a : b;
  }
  const scores = winner === 'draw' ? s.scores : { ...s.scores, [winner]: (s.scores[winner] ?? 0) + 1 };
  const done = Object.values(scores).some((n) => n >= rpsNeed(s.bestOf));
  return {
    ...s,
    scores,
    history: [...s.history, { picks, winner }],
    commits: {},
    reveals: {},
    round: s.round + 1,
    phase: done ? 'done' : 'play',
    updatedAt: new Date().toISOString(),
  };
}

export function rpsReveal(s: RpsState, uid: string, pick: RpsPick, salt: string, round: number): RpsState {
  if (s.phase !== 'play' || s.round !== round || !rpsBothCommitted(s) || s.reveals[uid]) return s;
  const next: RpsState = { ...s, reveals: { ...s.reveals, [uid]: { pick, salt } } };
  return next.reveals[s.players.a] && next.reveals[s.players.b] ? resolve(next) : { ...next, updatedAt: new Date().toISOString() };
}

/** Back to setup with a fresh score; keeps who plays. */
export function rpsRematch(s: RpsState): RpsState {
  return { ...rpsInitial(s.players), bestOf: s.bestOf };
}

export function rpsWinner(s: PackState): string | 'draw' | null {
  const r = s as RpsState;
  return r.phase === 'done' ? rpsLeader(r) : null;
}

export const rpsOpponent = (s: RpsState, uid: string): string => otherOf(s.players, uid);
