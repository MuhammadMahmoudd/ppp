/** Sudoku Duel: seeded generator with a unique solution, solver, validation. No React. */
import { baseState, seededRng, type Players, type Rng } from '../../packKit';
import type { PackState } from '../../registry';

export type Level = 'easy' | 'medium' | 'hard';
export const LEVELS: Level[] = ['easy', 'medium', 'hard'];
/** how many cells we try to blank */
const BLANKS: Record<Level, number> = { easy: 40, medium: 49, hard: 55 };
export type Grid = number[]; // 81 cells, 0 = empty

const BOX = (i: number) => Math.floor(i / 27) * 3 + Math.floor(((i % 9) / 3));
const ROW = (i: number) => Math.floor(i / 9);
const COL = (i: number) => i % 9;

function shuffle<T>(arr: T[], r: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = r(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** A valid full grid from the classic base pattern with shuffled digits, rows, columns and bands. */
export function fullGrid(r: Rng): Grid {
  const base = 3;
  const side = 9;
  const pattern = (rr: number, c: number) => (base * (rr % base) + Math.floor(rr / base) + c) % side;
  const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], r);
  const group = () => shuffle([0, 1, 2], r);
  const rows = group().flatMap((g) => group().map((x) => g * base + x));
  const cols = group().flatMap((g) => group().map((x) => g * base + x));
  const grid: Grid = [];
  for (const rr of rows) for (const c of cols) grid.push(digits[pattern(rr, c)]);
  return grid;
}

/** Counts solutions up to `limit` (2 is enough to prove uniqueness). Bitmask + fewest-candidates-first. */
export function countSolutions(puzzle: Grid, limit = 2): number {
  const g = puzzle.slice();
  const rows = new Array<number>(9).fill(0);
  const cols = new Array<number>(9).fill(0);
  const boxes = new Array<number>(9).fill(0);
  for (let i = 0; i < 81; i++) {
    const v = g[i];
    if (v) {
      const bit = 1 << v;
      if (rows[ROW(i)] & bit || cols[COL(i)] & bit || boxes[BOX(i)] & bit) return 0;
      rows[ROW(i)] |= bit; cols[COL(i)] |= bit; boxes[BOX(i)] |= bit;
    }
  }
  let count = 0;
  const pop = (m: number) => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
  const rec = (): void => {
    if (count >= limit) return;
    let best = -1;
    let bestMask = 0;
    let bestN = 10;
    for (let i = 0; i < 81; i++) {
      if (g[i]) continue;
      const mask = ~(rows[ROW(i)] | cols[COL(i)] | boxes[BOX(i)]) & 0x3fe;
      const n = pop(mask);
      if (n < bestN) {
        best = i; bestMask = mask; bestN = n;
        if (n <= 1) break;
      }
    }
    if (best === -1) { count++; return; }
    if (bestN === 0) return;
    for (let v = 1; v <= 9; v++) {
      const bit = 1 << v;
      if (!(bestMask & bit)) continue;
      g[best] = v;
      rows[ROW(best)] |= bit; cols[COL(best)] |= bit; boxes[BOX(best)] |= bit;
      rec();
      g[best] = 0;
      rows[ROW(best)] &= ~bit; cols[COL(best)] &= ~bit; boxes[BOX(best)] &= ~bit;
      if (count >= limit) return;
    }
  };
  rec();
  return count;
}

/** First solution, or null. */
export function solve(puzzle: Grid): Grid | null {
  const g = puzzle.slice();
  const ok = (i: number, v: number) => {
    for (let k = 0; k < 9; k++) {
      if (g[ROW(i) * 9 + k] === v || g[k * 9 + COL(i)] === v) return false;
    }
    const br = Math.floor(ROW(i) / 3) * 3;
    const bc = Math.floor(COL(i) / 3) * 3;
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (g[(br + a) * 9 + bc + b] === v) return false;
    return true;
  };
  const rec = (): boolean => {
    let best = -1;
    let bestC: number[] = [];
    for (let i = 0; i < 81 && bestC.length !== 1; i++) {
      if (g[i]) continue;
      const c: number[] = [];
      for (let v = 1; v <= 9; v++) if (ok(i, v)) c.push(v);
      if (best === -1 || c.length < bestC.length) { best = i; bestC = c; }
      if (c.length === 0) return false;
    }
    if (best === -1) return true;
    for (const v of bestC) {
      g[best] = v;
      if (rec()) return true;
      g[best] = 0;
    }
    return false;
  };
  // reject givens that already clash
  for (let i = 0; i < 81; i++) if (g[i]) { const v = g[i]; g[i] = 0; const fine = ok(i, v); g[i] = v; if (!fine) return null; }
  return rec() ? g : null;
}

export type Puzzle = { puzzle: Grid; solution: Grid };

/** Same seed + level → same puzzle with exactly one solution. */
export function generateSudoku(seed: string, level: Level): Puzzle {
  const r = seededRng(`sudoku|${level}|${seed}`);
  const solution = fullGrid(r);
  const puzzle = solution.slice();
  const order = shuffle(Array.from({ length: 81 }, (_, i) => i), r);
  let removed = 0;
  for (const i of order) {
    if (removed >= BLANKS[level]) break;
    const keep = puzzle[i];
    puzzle[i] = 0;
    if (countSolutions(puzzle, 2) === 1) removed++;
    else puzzle[i] = keep;
  }
  return { puzzle, solution };
}

export const isFilled = (g: Grid): boolean => g.length === 81 && g.every((v) => v >= 1 && v <= 9);

/** True when every row, column and box holds 1-9 exactly once. */
export function isValidSolution(g: Grid): boolean {
  if (g.length !== 81 || !isFilled(g)) return false;
  for (let k = 0; k < 9; k++) {
    let row = 0, col = 0, box = 0;
    for (let j = 0; j < 9; j++) {
      row |= 1 << g[k * 9 + j];
      col |= 1 << g[j * 9 + k];
      box |= 1 << g[(Math.floor(k / 3) * 3 + Math.floor(j / 3)) * 9 + (k % 3) * 3 + (j % 3)];
    }
    if (row !== 0x3fe || col !== 0x3fe || box !== 0x3fe) return false;
  }
  return true;
}

/** Complete, valid, and the given cells were not changed. */
export const isSolvedFrom = (puzzle: Grid, g: Grid): boolean => isValidSolution(g) && puzzle.every((v, i) => v === 0 || g[i] === v);

/** Cells that clash with another cell in the same row/column/box. */
export function conflicts(g: Grid): Set<number> {
  const bad = new Set<number>();
  for (let i = 0; i < 81; i++) {
    if (!g[i]) continue;
    for (let j = i + 1; j < 81; j++) {
      if (g[j] === g[i] && (ROW(i) === ROW(j) || COL(i) === COL(j) || BOX(i) === BOX(j))) { bad.add(i); bad.add(j); }
    }
  }
  return bad;
}

/** Cells whose value differs from the solution. */
export const mistakes = (g: Grid, solution: Grid): number[] => g.flatMap((v, i) => (v && v !== solution[i] ? [i] : []));

/** Percent of the blank cells that are correctly filled. */
export function completion(puzzle: Grid, g: Grid, solution: Grid): number {
  let blanks = 0;
  let right = 0;
  for (let i = 0; i < 81; i++) {
    if (puzzle[i]) continue;
    blanks++;
    if (g[i] === solution[i]) right++;
  }
  return blanks ? Math.floor((right / blanks) * 100) : 100;
}

// ─── shared state ───────────────────────────────────────────────────────────
export type SudokuState = PackState & {
  game: 'sudoku';
  phase: 'setup' | 'play' | 'done';
  level: Level;
  seed: string;
  showMistakes: boolean;
  /** live completion % per player */
  progress: Record<string, number>;
  /** uid of whoever completed the grid first */
  solvedBy: string | null;
};

export const sudokuInitial = (players: Players): SudokuState => ({
  ...baseState('sudoku', players),
  game: 'sudoku',
  phase: 'setup',
  level: 'easy',
  seed: '',
  showMistakes: true,
  progress: {},
  solvedBy: null,
});

export function sudokuStart(s: SudokuState, level: Level, showMistakes: boolean, seed: string): SudokuState {
  if (s.phase !== 'setup' || !LEVELS.includes(level)) return s;
  return { ...s, phase: 'play', level, showMistakes, seed, progress: {}, solvedBy: null, updatedAt: new Date().toISOString() };
}

export function sudokuProgress(s: SudokuState, uid: string, pct: number): SudokuState {
  if (s.phase !== 'play' || (uid !== s.players.a && uid !== s.players.b)) return s;
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  return p === s.progress[uid] ? s : { ...s, progress: { ...s.progress, [uid]: p } };
}

/** First phone to land here wins; later (replayed) calls change nothing. */
export function sudokuSolved(s: SudokuState, uid: string): SudokuState {
  if (s.phase !== 'play' || s.solvedBy || (uid !== s.players.a && uid !== s.players.b)) return s;
  return { ...s, phase: 'done', solvedBy: uid, progress: { ...s.progress, [uid]: 100 }, scores: { ...s.scores, [uid]: (s.scores[uid] ?? 0) + 1 }, updatedAt: new Date().toISOString() };
}

export const sudokuWinner = (s: PackState): string | 'draw' | null => (s as SudokuState).solvedBy ?? null;
