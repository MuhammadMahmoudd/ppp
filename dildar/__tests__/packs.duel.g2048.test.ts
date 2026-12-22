import {
  bestTile, canMove, emptyBoard, g2048Close, g2048Initial, g2048Report, g2048Start, g2048Winner, newGame, play, slide, spawnTile, GAME_MS, type Board, type Dir,
} from '../features/games/packs/duel/g2048Logic';

const P = { a: 'A', b: 'B' };
const B = (rows: number[][]): Board => rows.flat();

describe('2048 board', () => {
  it('slides and merges left', () => {
    const r = slide(B([[2, 2, 0, 0], [2, 2, 2, 2], [4, 0, 4, 8], [0, 0, 0, 2]]), 'left');
    expect(r.board).toEqual(B([[4, 0, 0, 0], [4, 4, 0, 0], [8, 8, 0, 0], [2, 0, 0, 0]]));
    expect(r.gained).toBe(4 + 8 + 8);
    expect(r.moved).toBe(true);
  });
  it('merges each tile once per move', () => {
    expect(slide(B([[4, 2, 2, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), 'left').board.slice(0, 4)).toEqual([4, 4, 0, 0]);
    expect(slide(B([[2, 2, 4, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), 'left').board.slice(0, 4)).toEqual([4, 4, 0, 0]);
  });
  it('right, up and down are mirrored', () => {
    const b = B([[2, 0, 0, 2], [0, 0, 0, 0], [0, 0, 0, 0], [2, 0, 0, 0]]);
    expect(slide(b, 'right').board).toEqual(B([[0, 0, 0, 4], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 2]]));
    expect(slide(b, 'up').board).toEqual(B([[4, 0, 0, 2], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]));
    expect(slide(b, 'down').board).toEqual(B([[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [4, 0, 0, 2]]));
  });
  it('a no-op move is not "moved"', () => {
    const b = B([[2, 4, 8, 16], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
    const r = slide(b, 'left');
    expect(r.moved).toBe(false);
    expect(r.gained).toBe(0);
    expect(r.moves).toEqual([]);
  });
  it('does not mutate its input', () => {
    const b = B([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
    const copy = b.slice();
    slide(b, 'left');
    expect(b).toEqual(copy);
  });
  it('moves describe where every tile goes', () => {
    const r = slide(B([[2, 2, 4, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), 'left');
    expect(r.moves).toEqual([
      { from: 0, to: 0, value: 2, merged: true },
      { from: 1, to: 0, value: 2, merged: true },
      { from: 2, to: 1, value: 4, merged: false },
    ]);
  });
  it('tile count and sum are conserved by moves', () => {
    const g = newGame('conserve');
    let b = g.board;
    const sum = (x: Board) => x.reduce((a, c) => a + c, 0);
    for (const d of ['left', 'up', 'right', 'down', 'left'] as Dir[]) {
      const r = slide(b, d);
      expect(sum(r.board)).toBe(sum(b));
      b = r.board;
    }
  });
  it('detects game over', () => {
    expect(canMove(B([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]]))).toBe(false);
    expect(canMove(B([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 4]]))).toBe(true);
    expect(canMove(emptyBoard())).toBe(true);
  });
  it('best tile', () => {
    expect(bestTile(B([[2, 4, 0, 0], [0, 0, 128, 0], [0, 0, 0, 0], [0, 0, 0, 0]]))).toBe(128);
  });
});

describe('2048 spawns are shared by seed', () => {
  it('same seed → same opening board', () => {
    expect(newGame('s').board).toEqual(newGame('s').board);
    expect(newGame('s').board.filter(Boolean)).toHaveLength(2);
    expect(newGame('s').board).not.toEqual(newGame('t').board);
  });
  it('spawn is deterministic, fills an empty cell and is mostly 2s', () => {
    const b = emptyBoard();
    expect(spawnTile(b, 'x', 3)).toEqual(spawnTile(b, 'x', 3));
    let fours = 0;
    for (let k = 0; k < 300; k++) {
      const sp = spawnTile(b, 'y', k)!;
      expect([2, 4]).toContain(sp.value);
      expect(sp.board[sp.index]).toBe(sp.value);
      if (sp.value === 4) fours++;
    }
    expect(fours).toBeGreaterThan(5);
    expect(fours).toBeLessThan(80);
  });
  it('no spawn on a full board', () => {
    expect(spawnTile(new Array(16).fill(2), 'x', 0)).toBeNull();
  });
  it('same move list gives the same game on two phones', () => {
    const run = () => {
      let g = newGame('race');
      const dirs: Dir[] = ['left', 'up', 'right', 'down'];
      for (let i = 0; i < 60; i++) g = play(g, dirs[i % 4], 'race').game;
      return g;
    };
    expect(run()).toEqual(run());
  });
  it('an invalid move does not spawn or change the counter', () => {
    const g = { board: B([[2, 4, 8, 16], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), score: 0, best: 16, spawns: 5, over: false };
    const r = play(g, 'left', 'z');
    expect(r.game).toBe(g);
    expect(r.spawned).toBeNull();
  });
  it('a valid move scores and spawns exactly one tile', () => {
    const g = { board: B([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), score: 10, best: 2, spawns: 2, over: false };
    const r = play(g, 'left', 'z');
    expect(r.game.score).toBe(14);
    expect(r.game.board.filter(Boolean)).toHaveLength(2);
    expect(r.game.spawns).toBe(3);
    expect(r.spawned).not.toBeNull();
  });
  it('finishes a random game without invalid states', () => {
    let g = newGame('long');
    const dirs: Dir[] = ['left', 'up', 'right', 'down'];
    for (let i = 0; i < 3000 && !g.over; i++) g = play(g, dirs[i % 4], 'long').game;
    expect(g.board.every((v) => v === 0 || (v & (v - 1)) === 0)).toBe(true);
  });
});

describe('2048 sync state', () => {
  it('uses an absolute 3-minute window', () => {
    const s = g2048Start(g2048Initial(P), 'seed', 1_700_000_000_000);
    expect(new Date(s.endsAt).getTime() - new Date(s.startAt).getTime()).toBe(GAME_MS);
    expect(new Date(s.startAt).getTime()).toBeGreaterThan(1_700_000_000_000);
  });
  it('scores never go down and final reports end the game; highest score wins', () => {
    let s = g2048Start(g2048Initial(P), 'seed', 0);
    s = g2048Report(s, 'A', { score: 500, best: 64, final: false });
    s = g2048Report(s, 'A', { score: 300, best: 32, final: false });
    expect(s.report.A).toEqual({ score: 500, best: 64, final: false });
    s = g2048Report(s, 'A', { score: 800, best: 128, final: true });
    expect(g2048Report(s, 'A', { score: 9999, best: 2048, final: true })).toBe(s);
    expect(s.phase).toBe('play');
    s = g2048Report(s, 'B', { score: 900, best: 128, final: true });
    expect(s.phase).toBe('done');
    expect(g2048Winner(s)).toBe('B');
    expect(s.scores).toEqual({ A: 0, B: 1 });
  });
  it('equal scores are a draw; close() ends early', () => {
    let s = g2048Start(g2048Initial(P), 'seed', 0);
    s = g2048Report(s, 'A', { score: 100, best: 16, final: true });
    s = g2048Close(s);
    expect(s.phase).toBe('done');
    expect(g2048Winner(s)).toBe('A');
    let t = g2048Start(g2048Initial(P), 'seed', 0);
    t = g2048Report(t, 'A', { score: 100, best: 16, final: true });
    t = g2048Report(t, 'B', { score: 100, best: 16, final: true });
    expect(g2048Winner(t)).toBe('draw');
  });
});
