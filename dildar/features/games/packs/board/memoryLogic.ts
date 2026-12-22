import { addScore, baseState, bump, seededRng, type Players } from '../../packKit';
import type { PackState } from '../../registry';
import { other, setAt, shuffled, sideOf, type Winner } from './boardKit';

export type MmLevel = 'easy' | 'medium' | 'hard';
export const MM_LEVELS: Record<MmLevel, { rows: number; cols: number }> = {
  easy: { rows: 4, cols: 4 },
  medium: { rows: 4, cols: 5 },
  hard: { rows: 5, cols: 6 },
};
export const MM_EMOJI = ['🍓', '🌹', '🦋', '🍒', '🌙', '⭐', '🐱', '🐶', '🍕', '🎈', '🎧', '🍩', '🌈', '🐼', '🦄', '🍉', '🧸', '💎', '🎁', '🌻'];

export type MemoryState = PackState & {
  game: 'memory_match';
  phase: 'setup' | 'play';
  level: MmLevel;
  seed: string;
  /** owner of each card ('0' = still hidden) */
  owner: string;
  /** currently face-up, unresolved cards (max 2) */
  flipped: number[];
  turn: string;
  starter: string;
  winner: Winner;
  wins: Record<string, number>;
};

export const mmCount = (level: MmLevel): number => MM_LEVELS[level].rows * MM_LEVELS[level].cols;

/** Same seed → same board on both phones. */
export function mmDeck(seed: string, level: MmLevel): string[] {
  const rnd = seededRng(seed);
  const pairs = mmCount(level) / 2;
  const pick = shuffled(MM_EMOJI, rnd).slice(0, pairs);
  return shuffled([...pick, ...pick], rnd);
}

export function mmInitial(players: Players, starter: string): MemoryState {
  return {
    ...baseState('memory_match', players), phase: 'setup', level: 'easy', seed: '', owner: '', flipped: [], turn: starter, starter, winner: null,
    wins: { [players.a]: 0, [players.b]: 0 },
  };
}

export function mmStart(s: MemoryState, level: MmLevel, seed: string): MemoryState {
  if (s.phase !== 'setup' || !MM_LEVELS[level] || !seed) return s;
  return bump(s, { phase: 'play', level, seed, owner: '0'.repeat(mmCount(level)), flipped: [], turn: s.starter });
}

export function mmFlip(s: MemoryState, actor: string, i: number): MemoryState {
  if (s.phase !== 'play' || s.winner || s.turn !== actor || s.flipped.length >= 2) return s;
  if (!Number.isInteger(i) || i < 0 || i >= s.owner.length || s.owner[i] !== '0' || s.flipped.includes(i)) return s;
  return bump(s, { flipped: [...s.flipped, i] });
}

/** Judges the two face-up cards. Anyone may call it; a no-op if nothing is pending. */
export function mmResolve(s: MemoryState): MemoryState {
  if (s.phase !== 'play' || s.winner || s.flipped.length !== 2) return s;
  const [a, b] = s.flipped;
  const deck = mmDeck(s.seed, s.level);
  if (deck[a] !== deck[b]) return bump(s, { flipped: [], turn: other(s.players, s.turn) });
  const side = sideOf(s.players, s.turn);
  const owner = setAt(setAt(s.owner, a, side), b, side);
  const scores = addScore(s.scores, s.turn);
  if (owner.includes('0')) return bump(s, { flipped: [], owner, scores });
  const mine = scores[s.players.a] ?? 0;
  const theirs = scores[s.players.b] ?? 0;
  const winner: Winner = mine === theirs ? 'draw' : mine > theirs ? s.players.a : s.players.b;
  return bump(s, { flipped: [], owner, scores, winner, wins: winner === 'draw' ? s.wins : addScore(s.wins, winner) });
}

export function mmRematch(s: MemoryState, level: MmLevel, seed: string): MemoryState {
  if (!s.winner || !seed) return s;
  const starter = other(s.players, s.starter);
  return bump(s, {
    phase: 'play', level, seed, owner: '0'.repeat(mmCount(level)), flipped: [], turn: starter, starter, winner: null, round: s.round + 1,
    scores: { [s.players.a]: 0, [s.players.b]: 0 },
  });
}

/** Cards that match each other: for tests/consistency. */
export const mmPairsLeft = (s: MemoryState): number => (s.owner.split('').filter((c) => c === '0').length) / 2;
