import {
  completion, conflicts, countSolutions, fullGrid, generateSudoku, isSolvedFrom, isValidSolution, mistakes, solve, sudokuInitial, sudokuProgress, sudokuSolved, sudokuStart, sudokuWinner, LEVELS,
} from '../features/games/packs/duel/sudokuLogic';
import { seededRng } from '../features/games/packKit';

const P = { a: 'A', b: 'B' };

describe('sudoku generator', () => {
  it('full grids are valid', () => {
    for (let i = 0; i < 20; i++) expect(isValidSolution(fullGrid(seededRng(`g${i}`)))).toBe(true);
  });
  it('is deterministic per seed and level', () => {
    expect(generateSudoku('abc', 'medium')).toEqual(generateSudoku('abc', 'medium'));
    expect(generateSudoku('abc', 'medium').puzzle).not.toEqual(generateSudoku('abd', 'medium').puzzle);
  });
  it.each(LEVELS)('%s: valid puzzle, unique solution, solution consistent', (level) => {
    for (let i = 0; i < 4; i++) {
      const { puzzle, solution } = generateSudoku(`u${i}`, level);
      expect(isValidSolution(solution)).toBe(true);
      expect(puzzle.every((v, k) => v === 0 || v === solution[k])).toBe(true);
      expect(countSolutions(puzzle, 2)).toBe(1);
      expect(solve(puzzle)).toEqual(solution);
    }
  });
  it('difficulty means fewer clues', () => {
    const clues = (l: 'easy' | 'medium' | 'hard') => generateSudoku('clues', l).puzzle.filter(Boolean).length;
    expect(clues('easy')).toBeGreaterThan(clues('medium'));
    expect(clues('medium')).toBeGreaterThanOrEqual(clues('hard'));
    expect(clues('hard')).toBeGreaterThanOrEqual(17);
  });
  it('generates in under 300 ms (average)', () => {
    const t = Date.now();
    for (const l of LEVELS) for (let i = 0; i < 5; i++) generateSudoku(`speed${i}`, l);
    expect((Date.now() - t) / 15).toBeLessThan(300);
  });
});

describe('sudoku solver and validation', () => {
  const sol = generateSudoku('val', 'easy');
  it('counts multiple solutions and none', () => {
    expect(countSolutions(new Array(81).fill(0), 2)).toBe(2);
    const bad = sol.puzzle.slice();
    const i = bad.findIndex((v) => v === 0);
    bad[i] = sol.solution[i] === 1 ? 2 : 1;
    // wrong given: either unsolvable or at least not equal to the solution
    expect(solve(bad)).not.toEqual(sol.solution);
  });
  it('solver rejects clashing givens', () => {
    const g = new Array(81).fill(0);
    g[0] = 5; g[1] = 5;
    expect(solve(g)).toBeNull();
    expect(countSolutions(g)).toBe(0);
  });
  it('validates solutions strictly', () => {
    expect(isValidSolution(sol.solution)).toBe(true);
    const broken = sol.solution.slice();
    [broken[0], broken[1]] = [broken[1], broken[0]];
    expect(isValidSolution(broken)).toBe(false);
    expect(isValidSolution(sol.puzzle)).toBe(false);
    expect(isValidSolution([1, 2, 3])).toBe(false);
  });
  it('isSolvedFrom requires the givens untouched', () => {
    expect(isSolvedFrom(sol.puzzle, sol.solution)).toBe(true);
    const other = generateSudoku('other', 'easy');
    expect(isSolvedFrom(sol.puzzle, other.solution)).toBe(false);
  });
  it('conflicts and mistakes', () => {
    const g = new Array(81).fill(0);
    g[0] = 3; g[8] = 3; g[40] = 3;
    expect([...conflicts(g)].sort((a, b) => a - b)).toEqual([0, 8]);
    const mine = sol.puzzle.slice();
    const blank = mine.findIndex((v) => v === 0);
    mine[blank] = sol.solution[blank] === 9 ? 1 : 9;
    expect(mistakes(mine, sol.solution)).toEqual([blank]);
    expect(mistakes(sol.puzzle, sol.solution)).toEqual([]);
  });
  it('completion percentage', () => {
    expect(completion(sol.puzzle, sol.puzzle, sol.solution)).toBe(0);
    expect(completion(sol.puzzle, sol.solution, sol.solution)).toBe(100);
    const half = sol.puzzle.slice();
    let n = 0, total = sol.puzzle.filter((v) => !v).length;
    for (let i = 0; i < 81 && n < total / 2; i++) if (!sol.puzzle[i]) { half[i] = sol.solution[i]; n++; }
    expect(completion(sol.puzzle, half, sol.solution)).toBe(Math.floor((n / total) * 100));
    // wrong digits do not count
    const wrong = sol.puzzle.slice();
    const i = wrong.findIndex((v) => !v);
    wrong[i] = sol.solution[i] === 9 ? 1 : 9;
    expect(completion(sol.puzzle, wrong, sol.solution)).toBe(0);
  });
});

describe('sudoku state', () => {
  it('start sets level/seed once; progress is clamped; first solver wins', () => {
    let s = sudokuStart(sudokuInitial(P), 'hard', false, 'seed');
    expect(s).toMatchObject({ phase: 'play', level: 'hard', showMistakes: false, seed: 'seed' });
    expect(sudokuStart(s, 'easy', true, 'other')).toBe(s);
    s = sudokuProgress(s, 'A', 140);
    expect(s.progress.A).toBe(100);
    s = sudokuProgress(s, 'B', 33.4);
    expect(s.progress.B).toBe(33);
    s = sudokuSolved(s, 'B');
    expect(s.phase).toBe('done');
    expect(sudokuWinner(s)).toBe('B');
    expect(s.scores).toEqual({ A: 0, B: 1 });
    expect(sudokuSolved(s, 'A')).toBe(s);
    expect(sudokuProgress(s, 'A', 50)).toBe(s);
  });
});
