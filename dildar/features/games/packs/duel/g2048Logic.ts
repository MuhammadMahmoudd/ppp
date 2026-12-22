/** 2048 Race: pure board rules + shared-seed spawns + sync state. No React. */
import { baseState, seededRng, type Players } from '../../packKit';
import type { PackState } from '../../registry';

export const SIZE = 4;
export const GAME_MS = 3 * 60 * 1000;
export const LEAD_MS = 4500;
export type Dir = 'left' | 'right' | 'up' | 'down';
export const DIRS: Dir[] = ['left', 'right', 'up', 'down'];

/** Row-major, 16 cells, 0 = empty. */
export type Board = number[];
export type Move = { from: number; to: number; value: number; merged: boolean };
export type SlideResult = { board: Board; gained: number; moved: boolean; moves: Move[] };

export const emptyBoard = (): Board => new Array(SIZE * SIZE).fill(0);

/** Cell indices of line `i` in reading order for the direction (index 0 = the wall tiles slide towards). */
function lineIndices(dir: Dir, i: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < SIZE; k++) {
    if (dir === 'left') out.push(i * SIZE + k);
    else if (dir === 'right') out.push(i * SIZE + (SIZE - 1 - k));
    else if (dir === 'up') out.push(k * SIZE + i);
    else out.push((SIZE - 1 - k) * SIZE + i);
  }
  return out;
}

export function slide(board: Board, dir: Dir): SlideResult {
  const next = emptyBoard();
  const moves: Move[] = [];
  let gained = 0;
  for (let i = 0; i < SIZE; i++) {
    const idx = lineIndices(dir, i);
    const tiles = idx.filter((c) => board[c] !== 0);
    let w = 0;
    let k = 0;
    while (k < tiles.length) {
      const from = tiles[k];
      const v = board[from];
      if (k + 1 < tiles.length && board[tiles[k + 1]] === v) {
        moves.push({ from, to: idx[w], value: v, merged: true }, { from: tiles[k + 1], to: idx[w], value: v, merged: true });
        next[idx[w]] = v * 2;
        gained += v * 2;
        k += 2;
      } else {
        moves.push({ from, to: idx[w], value: v, merged: false });
        next[idx[w]] = v;
        k += 1;
      }
      w++;
    }
  }
  const moved = next.some((v, c) => v !== board[c]);
  return { board: moved ? next : board.slice(), gained: moved ? gained : 0, moved, moves: moved ? moves : [] };
}

/** k-th spawn of a game: same seed + same k → same random numbers on both phones. */
export function spawnTile(board: Board, seed: string, k: number): { board: Board; index: number; value: number } | null {
  const empties: number[] = [];
  board.forEach((v, i) => { if (v === 0) empties.push(i); });
  if (!empties.length) return null;
  const r = seededRng(`2048|${seed}|${k}`);
  const index = empties[r(empties.length)];
  const value = r(10) === 0 ? 4 : 2;
  const b = board.slice();
  b[index] = value;
  return { board: b, index, value };
}

export type Game = { board: Board; score: number; best: number; spawns: number; over: boolean };

export function newGame(seed: string): Game {
  let board = emptyBoard();
  let spawns = 0;
  for (let i = 0; i < 2; i++) {
    const sp = spawnTile(board, seed, spawns++);
    if (sp) board = sp.board;
  }
  return { board, score: 0, best: bestTile(board), spawns, over: false };
}

export const bestTile = (b: Board): number => b.reduce((m, v) => (v > m ? v : m), 0);

export function canMove(b: Board): boolean {
  if (b.some((v) => v === 0)) return true;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const v = b[r * SIZE + c];
      if (c + 1 < SIZE && b[r * SIZE + c + 1] === v) return true;
      if (r + 1 < SIZE && b[(r + 1) * SIZE + c] === v) return true;
    }
  }
  return false;
}

/** One move: slide, then spawn the next seeded tile. Invalid moves return the same game. */
export function play(g: Game, dir: Dir, seed: string): { game: Game; slide: SlideResult; spawned: { index: number; value: number } | null } {
  const sl = slide(g.board, dir);
  if (!sl.moved || g.over) return { game: g, slide: { ...sl, moved: false, moves: [] }, spawned: null };
  const sp = spawnTile(sl.board, seed, g.spawns);
  const board = sp ? sp.board : sl.board;
  return {
    game: { board, score: g.score + sl.gained, best: bestTile(board), spawns: g.spawns + 1, over: !canMove(board) },
    slide: sl,
    spawned: sp ? { index: sp.index, value: sp.value } : null,
  };
}

// ─── shared state ───────────────────────────────────────────────────────────
export type Report = { score: number; best: number; final: boolean };

export type G2048State = PackState & {
  game: 'game_2048';
  phase: 'setup' | 'play' | 'done';
  seed: string;
  startAt: string;
  endsAt: string;
  report: Record<string, Report>;
};

export const g2048Initial = (players: Players): G2048State => ({
  ...baseState('game_2048', players),
  game: 'game_2048',
  phase: 'setup',
  seed: '',
  startAt: new Date(0).toISOString(),
  endsAt: new Date(0).toISOString(),
  report: {},
});

export function g2048Start(s: G2048State, seed: string, nowMs: number): G2048State {
  if (s.phase !== 'setup') return s;
  return {
    ...s, phase: 'play', seed, report: {},
    startAt: new Date(nowMs + LEAD_MS).toISOString(),
    endsAt: new Date(nowMs + LEAD_MS + GAME_MS).toISOString(),
    updatedAt: new Date(nowMs).toISOString(),
  };
}

export function g2048Report(s: G2048State, uid: string, r: Report): G2048State {
  if (s.phase !== 'play' || s.report[uid]?.final || (uid !== s.players.a && uid !== s.players.b)) return s;
  const cur = s.report[uid];
  // scores only go up
  const merged: Report = { score: Math.max(cur?.score ?? 0, r.score), best: Math.max(cur?.best ?? 0, r.best), final: r.final };
  const report = { ...s.report, [uid]: merged };
  const both = !!report[s.players.a]?.final && !!report[s.players.b]?.final;
  const next: G2048State = { ...s, report, phase: both ? 'done' : 'play', updatedAt: new Date().toISOString() };
  if (both) {
    const w = g2048Leader(next);
    if (w !== 'draw') next.scores = { ...s.scores, [w]: (s.scores[w] ?? 0) + 1 };
  }
  return next;
}

/** Partner never sent a final report: close the game with what we know. */
export function g2048Close(s: G2048State): G2048State {
  if (s.phase !== 'play') return s;
  const next: G2048State = { ...s, phase: 'done', updatedAt: new Date().toISOString() };
  const w = g2048Leader(next);
  if (w !== 'draw') next.scores = { ...s.scores, [w]: (s.scores[w] ?? 0) + 1 };
  return next;
}

export function g2048Leader(s: G2048State): string | 'draw' {
  const a = s.report[s.players.a]?.score ?? 0;
  const b = s.report[s.players.b]?.score ?? 0;
  return a === b ? 'draw' : a > b ? s.players.a : s.players.b;
}
export const g2048Winner = (s: PackState): string | 'draw' | null => ((s as G2048State).phase === 'done' ? g2048Leader(s as G2048State) : null);
