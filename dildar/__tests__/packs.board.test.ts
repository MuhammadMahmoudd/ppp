import { commit } from '../lib/crypto';
import { seededRng } from '../features/games/packKit';
import { outcomeFor, resultLine, shuffled } from '../features/games/packs/board/boardKit';
import { GM_SIZE, gmCount, gmFindLine, gmInitial, gmMove, gmRematch, type GomokuState } from '../features/games/packs/board/gomokuLogic';
import {
  DB_EDGES, DB_N, dbBoxEdges, dbBoxesOfEdge, dbInitial, dbMove, dbRematch, dbSidesDrawn, type DotsState,
} from '../features/games/packs/board/dotsLogic';
import {
  MM_EMOJI, MM_LEVELS, mmCount, mmDeck, mmFlip, mmInitial, mmRematch, mmResolve, mmStart, type MemoryState,
} from '../features/games/packs/board/memoryLogic';
import {
  LADDERS, SNAKES, slCoords, slInitial, slJump, slMove, slRematch, type SnakesState,
} from '../features/games/packs/board/snakesLogic';
import {
  bsAnswer, bsAnswerShot, bsAudit, bsCommit, bsEmptyLayout, bsFire, bsFleet, bsInitial, bsPlace, bsPlacedAll, bsRandomLayout,
  bsRematch, bsReveal, bsSetSize, bsShipCells, bsShipSpan, bsValidLayout, type BattleshipState,
} from '../features/games/packs/board/battleshipLogic';

const P = { a: 'A', b: 'B' };

describe('boardKit', () => {
  test('outcomeFor / resultLine', () => {
    expect(outcomeFor(null, 'A')).toBeNull();
    expect(outcomeFor('A', 'A')).toBe('win');
    expect(outcomeFor('B', 'A')).toBe('lose');
    expect(outcomeFor('draw', 'A')).toBe('draw');
    expect(resultLine({ ckb: 'x', en: 'y' }, '🎲', 'A', 'A', 'en')).toContain('won');
    expect(resultLine({ ckb: 'x', en: 'y' }, '🎲', null, 'A', 'ckb')).toContain('x');
  });
  test('shuffled keeps every item and is deterministic by seed', () => {
    const a = shuffled([1, 2, 3, 4, 5, 6], seededRng('s'));
    const b = shuffled([1, 2, 3, 4, 5, 6], seededRng('s'));
    expect(a).toEqual(b);
    expect([...a].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('gomoku', () => {
  const play = (s: GomokuState, moves: [string, number][]) => moves.reduce((st, [who, i]) => gmMove(st, who, i), s);
  const at = (r: number, c: number) => r * GM_SIZE + c;

  test('turns alternate and illegal moves are ignored', () => {
    let s = gmInitial(P, 'A');
    expect(gmMove(s, 'B', 0)).toBe(s);
    s = gmMove(s, 'A', 0);
    expect(s.turn).toBe('B');
    expect(gmMove(s, 'B', 0)).toBe(s); // occupied
    expect(gmMove(s, 'B', -1)).toBe(s);
    expect(gmMove(s, 'B', GM_SIZE * GM_SIZE)).toBe(s);
    expect(gmMove(s, 'B', 1.5)).toBe(s);
    expect(s.last).toBe(0);
    expect(gmCount(s)).toBe(1);
  });
  test('horizontal win with line + score; no moves after', () => {
    const s = play(gmInitial(P, 'A'), [['A', at(7, 3)], ['B', at(0, 0)], ['A', at(7, 4)], ['B', at(0, 1)], ['A', at(7, 5)], ['B', at(0, 2)], ['A', at(7, 6)], ['B', at(0, 3)], ['A', at(7, 7)]]);
    expect(s.winner).toBe('A');
    expect(s.line).toEqual([at(7, 3), at(7, 4), at(7, 5), at(7, 6), at(7, 7)]);
    expect(s.scores.A).toBe(1);
    expect(gmMove(s, 'B', at(10, 10))).toBe(s);
  });
  test('vertical, diagonal, anti-diagonal and overline', () => {
    const mk = (cells: number[], v: string) => cells.reduce((b, i) => b.slice(0, i) + v + b.slice(i + 1), '0'.repeat(GM_SIZE * GM_SIZE));
    const vert = [2, 3, 4, 5, 6].map((r) => at(r, 5));
    expect(gmFindLine(mk(vert, '1'), GM_SIZE, at(4, 5))).toEqual(vert);
    const diag = [0, 1, 2, 3, 4].map((k) => at(k + 3, k + 3));
    expect(gmFindLine(mk(diag, '2'), GM_SIZE, at(3, 3))).toEqual(diag);
    const anti = [0, 1, 2, 3, 4].map((k) => at(k + 2, 10 - k));
    expect(gmFindLine(mk(anti, '1'), GM_SIZE, at(4, 8))).toEqual(anti);
    const six = [0, 1, 2, 3, 4, 5].map((c) => at(1, c));
    expect(gmFindLine(mk(six, '1'), GM_SIZE, at(1, 2))).toHaveLength(6);
    expect(gmFindLine(mk(six.slice(0, 4), '1'), GM_SIZE, at(1, 2))).toBeNull();
    expect(gmFindLine('0'.repeat(225), GM_SIZE, 0)).toBeNull();
  });
  test('edge-of-board runs do not wrap', () => {
    const wrap = [at(0, 13), at(0, 14), at(1, 0), at(1, 1), at(1, 2)];
    const b = wrap.reduce((x, i) => x.slice(0, i) + '1' + x.slice(i + 1), '0'.repeat(225));
    expect(gmFindLine(b, GM_SIZE, at(0, 14))).toBeNull();
  });
  test('a different line through the same stone does not count 4+3', () => {
    const cells = [at(5, 5), at(5, 6), at(5, 7), at(6, 5), at(7, 5)];
    const b = cells.reduce((x, i) => x.slice(0, i) + '1' + x.slice(i + 1), '0'.repeat(225));
    expect(gmFindLine(b, GM_SIZE, at(5, 5))).toBeNull();
  });
  test('rematch swaps the starter and keeps score; ignored mid-game', () => {
    const mid = gmMove(gmInitial(P, 'A'), 'A', 5);
    expect(gmRematch(mid)).toBe(mid);
    const won = play(gmInitial(P, 'A'), [['A', at(7, 3)], ['B', at(0, 0)], ['A', at(7, 4)], ['B', at(0, 1)], ['A', at(7, 5)], ['B', at(0, 2)], ['A', at(7, 6)], ['B', at(0, 3)], ['A', at(7, 7)]]);
    const r = gmRematch(won);
    expect(r.turn).toBe('B');
    expect(r.winner).toBeNull();
    expect(r.scores.A).toBe(1);
    expect(r.round).toBe(2);
    expect(gmCount(r)).toBe(0);
    expect(gmRematch(r)).toBe(r); // double tap is harmless
  });
  test('state is plain JSON', () => {
    const s = gmMove(gmInitial(P, 'A'), 'A', 3);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});

describe('dots & boxes', () => {
  const edge = (s: DotsState, who: string, e: number) => dbMove(s, who, e);
  test('geometry: 60 edges, boxes have 4 edges, borders touch 1 box, inner touch 2', () => {
    expect(DB_EDGES).toBe(60);
    const all = new Set<number>();
    for (let r = 0; r < DB_N; r++) for (let c = 0; c < DB_N; c++) dbBoxEdges(r, c).forEach((e) => all.add(e));
    expect(all.size).toBe(60);
    let one = 0;
    let two = 0;
    for (let e = 0; e < 60; e++) (dbBoxesOfEdge(e).length === 1 ? one++ : two++);
    expect(one).toBe(20);
    expect(two).toBe(40);
  });
  test('no box → turn passes; box → extra turn and score', () => {
    let s = dbInitial(P, 'A');
    const [top, bottom, left, right] = dbBoxEdges(0, 0);
    s = edge(s, 'A', top);
    expect(s.turn).toBe('B');
    s = edge(s, 'B', bottom);
    s = edge(s, 'A', left);
    expect(dbSidesDrawn(s.edges, 0)).toBe(3);
    s = edge(s, 'B', right);
    expect(s.boxes[0]).toBe('2');
    expect(s.scores.B).toBe(1);
    expect(s.turn).toBe('B'); // extra turn
  });
  test('double box with one line scores 2', () => {
    let s = dbInitial(P, 'A');
    // boxes 0 and 1 share vertical edge dbBoxEdges(0,0)[3]
    const a = dbBoxEdges(0, 0);
    const b = dbBoxEdges(0, 1);
    const shared = a[3];
    expect(b[2]).toBe(shared);
    const rest = [a[0], a[1], a[2], b[0], b[1], b[3]];
    rest.forEach((e, i) => {
      s = { ...s, turn: i % 2 ? 'B' : 'A' };
      s = dbMove(s, s.turn, e);
    });
    s = { ...s, turn: 'A' };
    s = dbMove(s, 'A', shared);
    expect(s.scores.A).toBe(2);
    expect(s.turn).toBe('A');
  });
  test('illegal moves ignored', () => {
    const s = dbInitial(P, 'A');
    expect(dbMove(s, 'B', 0)).toBe(s);
    expect(dbMove(s, 'A', 60)).toBe(s);
    expect(dbMove(s, 'A', -1)).toBe(s);
    const s2 = dbMove(s, 'A', 3);
    expect(dbMove({ ...s2, turn: 'A' }, 'A', 3)).toEqual({ ...s2, turn: 'A' });
  });
  test('full game: all 60 edges, scores sum to 25, winner decided, rematch', () => {
    let s = dbInitial(P, 'A');
    for (let e = 0; e < 60 && !s.winner; e++) s = dbMove(s, s.turn, e);
    expect(s.boxes.includes('0')).toBe(false);
    expect((s.scores.A ?? 0) + (s.scores.B ?? 0)).toBe(25);
    expect(s.winner === 'A' || s.winner === 'B').toBe(true);
    expect(s.wins[s.winner as string]).toBe(1);
    const r = dbRematch(s);
    expect(r.winner).toBeNull();
    expect(r.scores).toEqual({ A: 0, B: 0 });
    expect(r.turn).toBe('B');
    expect(r.wins[s.winner as string]).toBe(1);
    expect(dbRematch(r)).toBe(r);
  });
});

describe('memory match', () => {
  test('sizes', () => {
    expect(mmCount('easy')).toBe(16);
    expect(mmCount('medium')).toBe(20);
    expect(mmCount('hard')).toBe(30);
    expect(MM_EMOJI.length).toBeGreaterThanOrEqual(15);
    expect(new Set(MM_EMOJI).size).toBe(MM_EMOJI.length);
  });
  test.each(Object.keys(MM_LEVELS) as (keyof typeof MM_LEVELS)[])('deck %s: every emoji exactly twice, same seed same board', (lvl) => {
    const d = mmDeck('seed1', lvl);
    expect(d).toHaveLength(mmCount(lvl));
    const counts = new Map<string, number>();
    d.forEach((e) => counts.set(e, (counts.get(e) ?? 0) + 1));
    expect([...counts.values()].every((n) => n === 2)).toBe(true);
    expect(mmDeck('seed1', lvl)).toEqual(d);
    expect(mmDeck('seed2', lvl)).not.toEqual(d);
  });
  const started = (): MemoryState => mmStart(mmInitial(P, 'A'), 'easy', 'seed1');
  const findPair = (s: MemoryState, matching: boolean): [number, number] => {
    const d = mmDeck(s.seed, s.level);
    for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) if ((d[i] === d[j]) === matching && s.owner[i] === '0' && s.owner[j] === '0') return [i, j];
    throw new Error('none');
  };
  test('setup → start once', () => {
    const s0 = mmInitial(P, 'A');
    expect(s0.phase).toBe('setup');
    expect(mmFlip(s0, 'A', 0)).toBe(s0);
    const s = mmStart(s0, 'hard', 'x');
    expect(s.owner).toHaveLength(30);
    expect(mmStart(s, 'easy', 'y')).toBe(s);
  });
  test('match → score + same player continues', () => {
    let s = started();
    const [i, j] = findPair(s, true);
    s = mmFlip(s, 'A', i);
    expect(mmResolve(s)).toBe(s); // only one up
    s = mmFlip(s, 'A', j);
    expect(mmFlip(s, 'A', 5)).toBe(s); // third flip blocked
    s = mmResolve(s);
    expect(s.flipped).toEqual([]);
    expect(s.owner[i]).toBe('1');
    expect(s.scores.A).toBe(1);
    expect(s.turn).toBe('A');
    expect(mmResolve(s)).toBe(s); // replay harmless
  });
  test('mismatch → turn passes, cards hidden again', () => {
    let s = started();
    const [i, j] = findPair(s, false);
    s = mmFlip(mmFlip(s, 'A', i), 'A', j);
    s = mmResolve(s);
    expect(s.turn).toBe('B');
    expect(s.owner[i]).toBe('0');
    expect(s.scores.A).toBe(0);
  });
  test('wrong player, same card twice, matched card are ignored', () => {
    let s = started();
    expect(mmFlip(s, 'B', 0)).toBe(s);
    s = mmFlip(s, 'A', 0);
    expect(mmFlip(s, 'A', 0)).toBe(s);
    expect(mmFlip(s, 'A', 99)).toBe(s);
  });
  test('whole game plays out, winner by pairs, rematch with new seed', () => {
    let s = started();
    const deck = mmDeck(s.seed, s.level);
    // A takes the first 5 pairs, B the rest
    const pairs = new Map<string, number[]>();
    deck.forEach((e, i) => pairs.set(e, [...(pairs.get(e) ?? []), i]));
    let n = 0;
    for (const [, [i, j]] of pairs) {
      const who = n < 5 ? 'A' : 'B';
      s = { ...s, turn: who };
      s = mmResolve(mmFlip(mmFlip(s, who, i), who, j));
      n++;
    }
    expect(s.winner).toBe('A');
    expect(s.scores).toEqual({ A: 5, B: 3 });
    expect(s.wins.A).toBe(1);
    const r = mmRematch(s, 'hard', 'seed9');
    expect(r.level).toBe('hard');
    expect(r.owner).toHaveLength(30);
    expect(r.scores).toEqual({ A: 0, B: 0 });
    expect(r.turn).toBe('B');
    expect(mmRematch(r, 'easy', 'z')).toBe(r);
  });
  test('draw on equal pairs', () => {
    let s = started();
    const pairs = new Map<string, number[]>();
    mmDeck(s.seed, s.level).forEach((e, i) => pairs.set(e, [...(pairs.get(e) ?? []), i]));
    let n = 0;
    for (const [, [i, j]] of pairs) {
      const who = n % 2 ? 'B' : 'A';
      s = { ...s, turn: who };
      s = mmResolve(mmFlip(mmFlip(s, who, i), who, j));
      n++;
    }
    expect(s.winner).toBe('draw');
  });
});

describe('snakes & ladders', () => {
  test('board data is sane', () => {
    for (const [from, to] of Object.entries(LADDERS)) expect(to).toBeGreaterThan(Number(from));
    for (const [from, to] of Object.entries(SNAKES)) expect(to).toBeLessThan(Number(from));
    const starts = new Set([...Object.keys(LADDERS), ...Object.keys(SNAKES)].map(Number));
    for (const to of [...Object.values(LADDERS), ...Object.values(SNAKES)]) expect(starts.has(to)).toBe(false);
    expect(Object.keys(LADDERS).some((k) => k in SNAKES)).toBe(false);
    expect(starts.has(100)).toBe(false);
  });
  test('coordinates snake back and forth', () => {
    expect(slCoords(1)).toEqual({ row: 0, col: 0 });
    expect(slCoords(10)).toEqual({ row: 0, col: 9 });
    expect(slCoords(11)).toEqual({ row: 1, col: 9 });
    expect(slCoords(20)).toEqual({ row: 1, col: 0 });
    expect(slCoords(100)).toEqual({ row: 9, col: 0 });
    const seen = new Set<string>();
    for (let q = 1; q <= 100; q++) seen.add(JSON.stringify(slCoords(q)));
    expect(seen.size).toBe(100);
  });
  test('move, turn passing, snakes and ladders', () => {
    let s = slInitial(P, 'A');
    expect(slMove(s, 'B', 3)).toBe(s);
    expect(slMove(s, 'A', 0)).toBe(s);
    expect(slMove(s, 'A', 7)).toBe(s);
    s = slMove(s, 'A', 3);
    expect(s.pos.A).toBe(3);
    expect(s.turn).toBe('B');
    expect(s.last).toMatchObject({ by: 'A', n: 3, from: 0, land: 3, end: 3, seq: 1 });
    s = slMove(s, 'B', 1); // ladder 1 → 38
    expect(s.pos.B).toBe(38);
    expect(s.last).toMatchObject({ land: 1, end: 38, seq: 2 });
    s = { ...s, pos: { ...s.pos, A: 13 }, turn: 'A' };
    s = slMove(s, 'A', 3); // 16 → 6
    expect(s.pos.A).toBe(6);
    expect(slJump(17)).toBe(17);
  });
  test('overshoot stays, exact 100 wins (also via ladder), rematch', () => {
    let s: SnakesState = { ...slInitial(P, 'A'), pos: { A: 98 + 0, B: 0 } };
    s = { ...s, pos: { A: 99, B: 0 } };
    const over = slMove(s, 'A', 2);
    expect(over.pos.A).toBe(99);
    expect(over.turn).toBe('B');
    const win = slMove(s, 'A', 1);
    expect(win.winner).toBe('A');
    expect(win.scores.A).toBe(1);
    expect(slMove(win, 'B', 2)).toBe(win);
    const lad = slMove({ ...s, pos: { A: 77, B: 0 } }, 'A', 3); // 80 → 100
    expect(lad.winner).toBe('A');
    const r = slRematch(win);
    expect(r.pos).toEqual({ A: 0, B: 0 });
    expect(r.turn).toBe('B');
    expect(r.scores.A).toBe(1);
    expect(slRematch(r)).toBe(r);
  });
  test('a random game always terminates', () => {
    const rnd = seededRng('sl');
    let s = slInitial(P, 'A');
    for (let k = 0; k < 5000 && !s.winner; k++) s = slMove(s, s.turn, rnd(6) + 1);
    expect(s.winner).not.toBeNull();
  });
});

describe('battleship', () => {
  test('fleets', () => {
    expect(bsFleet(10)).toEqual([5, 4, 3, 3, 2]);
    expect(bsFleet(8)).toEqual([4, 3, 3, 2, 2]);
  });
  test('placement: bounds, overlap, move, rotate', () => {
    let l = bsEmptyLayout(8);
    expect(bsShipSpan(8, 6, 4, true)).toBeNull();
    expect(bsShipSpan(8, 6, 4, false)).toEqual([6, 14, 22, 30]);
    expect(bsPlace(l, 8, 0, 6, true)).toBeNull();
    l = bsPlace(l, 8, 0, 0, true) as string;
    expect(bsShipCells(l, 0)).toEqual([0, 1, 2, 3]);
    expect(bsPlace(l, 8, 1, 2, false)).toBeNull(); // overlaps ship 0
    l = bsPlace(l, 8, 0, 0, false) as string; // rotate the same ship in place
    expect(bsShipCells(l, 0)).toEqual([0, 8, 16, 24]);
    expect(bsPlacedAll(l, 8)).toBe(false);
    expect(bsPlace(l, 8, 9, 0, true)).toBeNull();
  });
  test.each([8, 10] as const)('random layouts are valid (%i)', (size) => {
    for (let k = 0; k < 40; k++) {
      const l = bsRandomLayout(size, seededRng(`r${k}`));
      expect(bsValidLayout(l, size)).toBe(true);
      expect(bsPlacedAll(l, size)).toBe(true);
    }
  });
  test('invalid layouts are rejected', () => {
    const good = bsRandomLayout(8, seededRng('g'));
    expect(bsValidLayout(good.slice(1), 8)).toBe(false);
    expect(bsValidLayout(good.replace(/1/g, '0'), 8)).toBe(false);
    expect(bsValidLayout('x'.repeat(64), 8)).toBe(false);
    // bent ship
    let bent = bsEmptyLayout(8).split('');
    [0, 1, 9, 10].forEach((i) => (bent[i] = '1'));
    expect(bsValidLayout(bent.join(''), 8)).toBe(false);
    // gap in a ship
    bent = bsEmptyLayout(8).split('');
    [0, 1, 3, 4].forEach((i) => (bent[i] = '1'));
    expect(bsValidLayout(bent.join(''), 8)).toBe(false);
  });
  test('bsAnswer: miss, hit, sunk only when all cells hit', () => {
    let l = bsEmptyLayout(8);
    for (let k = 0; k < 5; k++) l = bsPlace(l, 8, k, k * 8, true) as string;
    expect(bsValidLayout(l, 8)).toBe(true);
    expect(bsAnswer(l, 8, [], 63).res).toBe('miss');
    expect(bsAnswer(l, 8, [], 0).res).toBe('hit');
    expect(bsAnswer(l, 8, [0, 1], 3).res).toBe('hit');
    expect(bsAnswer(l, 8, [0, 1, 2], 3)).toEqual({ res: 'sunk', cells: [0, 1, 2, 3] });
  });

  // a full honest game between A and B
  const layouts = { A: bsRandomLayout(8, seededRng('A')), B: bsRandomLayout(8, seededRng('B')) };
  const salts = { A: 'saltA', B: 'saltB' };
  function setup(): BattleshipState {
    let s = bsInitial(P, 'A');
    s = bsCommit(s, 'A', commit(layouts.A, salts.A));
    expect(s.phase).toBe('place');
    expect(bsCommit(s, 'A', 'other')).toBe(s);
    s = bsCommit(s, 'B', commit(layouts.B, salts.B));
    expect(s.phase).toBe('battle');
    return s;
  }
  /** one honest round trip: attacker fires, defender answers from their layout */
  function shoot(s: BattleshipState, by: 'A' | 'B', at: number, cheat?: (r: ReturnType<typeof bsAnswer>) => ReturnType<typeof bsAnswer>): BattleshipState {
    const def = by === 'A' ? 'B' : 'A';
    const fired = bsFire(s, by, at);
    expect(fired.shots.length).toBe(s.shots.length + 1);
    const idx = fired.shots.length - 1;
    const prior = fired.shots.slice(0, idx).filter((x) => x.by === fired.shots[idx].by && x.res !== null).map((x) => x.at);
    let ans = bsAnswer(layouts[def], 8, prior, at);
    if (cheat) ans = cheat(ans);
    return bsAnswerShot(fired, def, idx, ans.res, ans.cells);
  }
  const shipCells = (l: string) => l.split('').map((c, i) => (c === '0' ? -1 : i)).filter((i) => i >= 0);

  test('the shared state never contains a layout before the end', () => {
    const s = setup();
    const json = JSON.stringify(s);
    expect(json).not.toContain(layouts.A);
    expect(json).not.toContain(layouts.B);
  });
  test('fire rules: turn, pending, duplicates, bounds, phase', () => {
    let s = setup();
    expect(bsFire(s, 'B', 0)).toBe(s);
    expect(bsFire(s, 'A', 64)).toBe(s);
    expect(bsFire(bsInitial(P, 'A'), 'A', 0)).toEqual(bsInitial(P, 'A'));
    const fired = bsFire(s, 'A', 5);
    expect(bsFire(fired, 'A', 6)).toBe(fired); // pending
    expect(bsAnswerShot(fired, 'A', 0, 'miss')).toBe(fired); // attacker can't answer own shot
    s = bsAnswerShot(fired, 'B', 0, 'miss');
    expect(s.turn).toBe('B');
    expect(bsAnswerShot(s, 'B', 0, 'hit')).toBe(s); // already answered
    expect(bsFire(s, 'A', 6)).toBe(s);
    const b = bsFire(s, 'B', 5); // same cell, other attacker: allowed
    expect(b).not.toBe(s);
    const a2 = bsAnswerShot(b, 'A', 1, 'miss');
    expect(bsFire(a2, 'A', 5)).toBe(a2); // duplicate by same attacker
  });
  test('size can only change before anyone commits', () => {
    const s = bsInitial(P, 'A');
    expect(bsSetSize(s, 10).size).toBe(10);
    expect(bsSetSize(s, 8)).toBe(s);
    const c = bsCommit(s, 'A', 'h');
    expect(bsSetSize(c, 10)).toBe(c);
  });
  test('honest game → winner, both reveal, audit ok, rematch', () => {
    let s = setup();
    const aTargets = shipCells(layouts.B);
    const bTargets = [0, 1, 2].map((i) => i); // B shoots mostly water
    let k = 0;
    for (const t of aTargets) {
      s = shoot(s, 'A', t);
      if (s.phase !== 'battle') break;
      s = shoot(s, 'B', bTargets[k++ % 3] + 8 * Math.floor(k / 3));
    }
    expect(s.phase).toBe('reveal');
    expect(s.winner).toBe('A');
    expect(s.scores.A).toBe(1);
    expect(s.shots.filter((x) => x.by === '1' && x.res === 'sunk')).toHaveLength(5);
    expect(bsFire(s, 'A', 60)).toBe(s);
    expect(bsAudit(s).status).toBe('pending');
    s = bsReveal(s, 'A', layouts.A, salts.A);
    expect(s.phase).toBe('reveal');
    expect(bsReveal(s, 'A', 'zzz', 'zzz')).toBe(s);
    s = bsReveal(s, 'B', layouts.B, salts.B);
    expect(s.phase).toBe('done');
    expect(bsAudit(s)).toEqual({ status: 'ok' });
    const r = bsRematch(s);
    expect(r.phase).toBe('place');
    expect(r.shots).toEqual([]);
    expect(r.commits).toEqual({});
    expect(r.turn).toBe('B');
    expect(r.scores.A).toBe(1);
    expect(bsRematch(r)).toBe(r);
  });
  function finished(cheat?: (at: number, r: ReturnType<typeof bsAnswer>) => ReturnType<typeof bsAnswer>, reveals = layouts, salt = salts): BattleshipState {
    let s = setup();
    let spare = 0;
    for (const t of shipCells(layouts.B)) {
      s = shoot(s, 'A', t);
      if (s.phase !== 'battle') break;
      s = shoot(s, 'B', spare++, cheat ? (r) => cheat(spare - 1, r) : undefined);
    }
    s = bsReveal(s, 'A', reveals.A, salt.A);
    return bsReveal(s, 'B', reveals.B, salt.B);
  }
  test('audit catches a defender who lied about a hit', () => {
    const lieAt = shipCells(layouts.A);
    let s = setup();
    // B (attacker) hits A's ship; A answers "miss" (a lie).
    s = bsAnswerShot(bsFire(bsAnswerShot(bsFire(s, 'A', 0), 'B', 0, bsAnswer(layouts.B, 8, [], 0).res), 'B', lieAt[0]), 'A', 1, 'miss');
    s = { ...s, phase: 'reveal', winner: 'B' };
    s = bsReveal(bsReveal(s, 'A', layouts.A, salts.A), 'B', layouts.B, salts.B);
    expect(bsAudit(s)).toEqual({ status: 'cheat', cheater: 'A', reason: 'answer' });
  });
  test('audit catches a fake "sunk" and wrong cell lists', () => {
    const cells = shipCells(layouts.A);
    let s = setup();
    s = bsAnswerShot(bsFire(bsAnswerShot(bsFire(s, 'A', 0), 'B', 0, 'miss'), 'B', cells[0]), 'A', 1, 'sunk', [cells[0]]);
    s = { ...s, phase: 'reveal' };
    s = bsReveal(bsReveal(s, 'A', layouts.A, salts.A), 'B', layouts.B, salts.B);
    const audit = bsAudit(s);
    expect(audit.status === 'cheat' && audit.cheater).toBe('A');
  });
  test('audit catches a changed layout (commit mismatch) and an invalid layout', () => {
    const other = bsRandomLayout(8, seededRng('other'));
    const swapped = finished(undefined, { A: other, B: layouts.B });
    expect(bsAudit(swapped)).toEqual({ status: 'cheat', cheater: 'A', reason: 'commit' });
    const wrongSalt = finished(undefined, layouts, { A: 'nope', B: salts.B });
    expect(bsAudit(wrongSalt)).toEqual({ status: 'cheat', cheater: 'A', reason: 'commit' });
    // invalid layout but honest commit
    const bad = bsEmptyLayout(8);
    let s = bsInitial(P, 'A');
    s = bsCommit(bsCommit(s, 'A', commit(bad, 'x')), 'B', commit(layouts.B, salts.B));
    s = { ...s, phase: 'reveal' };
    s = bsReveal(bsReveal(s, 'A', bad, 'x'), 'B', layouts.B, salts.B);
    expect(bsAudit(s)).toEqual({ status: 'cheat', cheater: 'A', reason: 'layout' });
  });
  test('audit catches a defender who calls hits where there is water', () => {
    const s = finished((_, r) => (r.res === 'miss' ? { res: 'hit' } : r));
    expect(bsAudit(s)).toEqual({ status: 'cheat', cheater: 'A', reason: 'answer' });
  });
});
