import { addScore, baseState, bump, type Players } from '../../packKit';
import type { PackState } from '../../registry';
import { other, setAt, sideOf, type Winner } from './boardKit';

export const GM_SIZE = 15;
export const GM_WIN = 5;

export type GomokuState = PackState & {
  game: 'gomoku';
  size: number;
  /** size*size chars: '0' empty, '1' player a, '2' player b */
  board: string;
  turn: string;
  starter: string;
  last: number;
  winner: Winner;
  line: number[] | null;
};

export function gmInitial(players: Players, starter: string): GomokuState {
  return { ...baseState('gomoku', players), size: GM_SIZE, board: '0'.repeat(GM_SIZE * GM_SIZE), turn: starter, starter, last: -1, winner: null, line: null };
}

const DIRS: [number, number][] = [[1, 0], [0, 1], [1, 1], [1, -1]];

/** The run (>= 5) of equal stones through cell i, or null. */
export function gmFindLine(board: string, size: number, i: number): number[] | null {
  const v = board[i];
  if (!v || v === '0') return null;
  const r0 = Math.floor(i / size);
  const c0 = i % size;
  for (const [dr, dc] of DIRS) {
    const cells = [i];
    for (const sgn of [1, -1]) {
      let r = r0 + dr * sgn;
      let c = c0 + dc * sgn;
      while (r >= 0 && r < size && c >= 0 && c < size && board[r * size + c] === v) {
        cells.push(r * size + c);
        r += dr * sgn;
        c += dc * sgn;
      }
    }
    if (cells.length >= GM_WIN) return cells.sort((x, y) => x - y);
  }
  return null;
}

/** Pure + replay-safe: an illegal move returns the same state. */
export function gmMove(s: GomokuState, actor: string, i: number): GomokuState {
  if (s.winner || s.turn !== actor || !Number.isInteger(i) || i < 0 || i >= s.size * s.size || s.board[i] !== '0') return s;
  const board = setAt(s.board, i, sideOf(s.players, actor));
  const line = gmFindLine(board, s.size, i);
  if (line) return bump(s, { board, last: i, line, winner: actor, scores: addScore(s.scores, actor) });
  if (!board.includes('0')) return bump(s, { board, last: i, winner: 'draw' });
  return bump(s, { board, last: i, turn: other(s.players, actor) });
}

/** New round; the other player opens. Ignored unless the round is over. */
export function gmRematch(s: GomokuState): GomokuState {
  if (!s.winner) return s;
  const starter = other(s.players, s.starter);
  return bump(s, { board: '0'.repeat(s.size * s.size), turn: starter, starter, last: -1, winner: null, line: null, round: s.round + 1 });
}

export const gmCount = (s: GomokuState): number => s.board.length - s.board.replace(/[12]/g, '').length;
