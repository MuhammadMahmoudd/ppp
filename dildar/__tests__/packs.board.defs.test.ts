jest.mock('../features/games/packs/board/BattleshipRoom', () => ({ BattleshipRoom: () => null }));
jest.mock('../features/games/packs/board/DotsRoom', () => ({ DotsRoom: () => null }));
jest.mock('../features/games/packs/board/GomokuRoom', () => ({ GomokuRoom: () => null }));
jest.mock('../features/games/packs/board/MemoryRoom', () => ({ MemoryRoom: () => null }));
jest.mock('../features/games/packs/board/SnakesRoom', () => ({ SnakesRoom: () => null }));

import { boardDefs } from '../features/games/packs/board';

const P = { a: 'A', b: 'B' };

describe('pack wiring', () => {
  test('exports the five games with complete bilingual text', () => {
    expect(boardDefs.map((d) => d.type).sort()).toEqual(['battleship', 'dots_boxes', 'gomoku', 'memory_match', 'snakes_ladders']);
    for (const d of boardDefs) {
      expect(d.category).toBe('board');
      expect(d.emoji.length).toBeGreaterThan(0);
      for (const t of [d.title, d.blurb]) {
        expect(t.ckb.trim().length).toBeGreaterThan(0);
        expect(t.en.trim().length).toBeGreaterThan(0);
      }
      const st = d.initialState(P, 'A');
      expect(st.game).toBe(d.type);
      expect(JSON.parse(JSON.stringify(st))).toEqual(st);
      expect(d.winner?.(st)).toBeNull();
      expect(d.summary?.(st, 'A', 'en')).toContain(d.title.en);
      expect(d.summary?.(st, 'A', 'ckb')).toContain(d.title.ckb);
    }
  });
  test('winner and summary follow the state', () => {
    for (const d of boardDefs) {
      const st = { ...d.initialState(P, 'A'), winner: 'B' };
      expect(d.winner?.(st)).toBe('B');
      expect(d.summary?.(st, 'B', 'en')).toContain('won');
      expect(d.summary?.(st, 'A', 'en')).toContain('they won');
      expect(d.winner?.({ ...st, winner: 'draw' })).toBe('draw');
    }
  });
});
