import { addScore, baseState, bump, type Players } from '../../packKit';
import type { PackState } from '../../registry';
import { other, type Winner } from './boardKit';

export const SL_END = 100;
export const LADDERS: Record<number, number> = { 1: 38, 4: 14, 9: 31, 21: 42, 28: 84, 36: 44, 51: 67, 71: 91, 80: 100 };
export const SNAKES: Record<number, number> = { 16: 6, 47: 26, 49: 11, 56: 53, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 98: 78 };

export type SlLast = { by: string; n: number; from: number; land: number; end: number; seq: number };

export type SnakesState = PackState & {
  game: 'snakes_ladders';
  /** square per uid, 0 = not started */
  pos: Record<string, number>;
  turn: string;
  starter: string;
  last: SlLast | null;
  winner: Winner;
};

export function slInitial(players: Players, starter: string): SnakesState {
  return { ...baseState('snakes_ladders', players), pos: { [players.a]: 0, [players.b]: 0 }, turn: starter, starter, last: null, winner: null };
}

export const slJump = (sq: number): number => LADDERS[sq] ?? SNAKES[sq] ?? sq;

/** Square number (1..100) → row from the bottom + column (boustrophedon). */
export function slCoords(sq: number): { row: number; col: number } {
  const k = sq - 1;
  const row = Math.floor(k / 10);
  const c = k % 10;
  return { row, col: row % 2 === 0 ? c : 9 - c };
}

/** `n` is rolled by the acting phone (1..6) and shipped here. Overshooting 100 = stay. */
export function slMove(s: SnakesState, actor: string, n: number): SnakesState {
  if (s.winner || s.turn !== actor || !Number.isInteger(n) || n < 1 || n > 6) return s;
  const from = s.pos[actor] ?? 0;
  const land = from + n > SL_END ? from : from + n;
  const end = slJump(land);
  const last: SlLast = { by: actor, n, from, land, end, seq: (s.last?.seq ?? 0) + 1 };
  const pos = { ...s.pos, [actor]: end };
  if (end === SL_END) return bump(s, { pos, last, winner: actor, scores: addScore(s.scores, actor) });
  return bump(s, { pos, last, turn: other(s.players, actor) });
}

export function slRematch(s: SnakesState): SnakesState {
  if (!s.winner) return s;
  const starter = other(s.players, s.starter);
  return bump(s, { pos: { [s.players.a]: 0, [s.players.b]: 0 }, turn: starter, starter, last: null, winner: null, round: s.round + 1 });
}
