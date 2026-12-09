import {
  initialState, todDraw, todSurprise, todSetFilter, GAME_ORDER, GAME_EMOJI, SPICY_GAMES,
  nhieDraw, nhieCommit, nhieReveal, nhieResult, nhieBothCommitted,
  whoDraw, whoCommit, whoReveal, whoResult,
  ttSubmit, ttGuess, ttReveal, ttNext, ttLieCommit, ttCorrect,
  tttMove, tttRematch, tttOutcome, tttEmpty,
  c4Drop, c4Rematch, c4Outcome, c4Landing, c4Empty, C4_COLS, C4_ROWS,
  dgPick, dgStroke, dgGuess, dgFinish, dgNext, dgUndo, dgClear, thin, normalizeGuess, isGuessMatch, MAX_STROKES, MAX_POINTS,
  dnPick, dnTick, dnFinish, dnBothCount, dnQuestion, dnStartTimer,
  type NhieState, type WhoState, type TwoTruthsState, type TttState, type C4State, type DrawState, type DateNightState, type TodState, type Cell,
} from '../features/games/logic';
import { poolFor, promptPool } from '../features/decks/pools';
import { STARTER_CARDS, STARTER_NHIE, STARTER_WHO, STARTER_WYR } from '../features/decks/starter';
import { DRAW_WORDS } from '../features/games/drawWords';
import { DATE_PLANS, DATE_QUESTIONS, planById } from '../features/games/dateNights';

const P = { a: 'A', b: 'B' };
const seq = (...vals: number[]) => { let i = 0; return (n: number) => vals[i++ % vals.length] % n; };
const bi = (t: { ckb: string; en: string }) => t.ckb.trim().length > 0 && t.en.trim().length > 0;

describe('game registry', () => {
  it('every new game has an emoji, a place in the picker and a valid initial state', () => {
    for (const g of ['never_have_i', 'two_truths', 'who_more', 'tictactoe', 'connect4', 'draw_guess', 'date_night'] as const) {
      expect(GAME_ORDER).toContain(g);
      expect(GAME_EMOJI[g]).toBeTruthy();
      expect(SPICY_GAMES).not.toContain(g);
      const st = initialState(g, P, 'A');
      expect(st.game).toBe(g);
      expect(st.scores).toEqual({ A: 0, B: 0 });
    }
    expect(new Set(GAME_ORDER).size).toBe(GAME_ORDER.length);
    expect(GAME_ORDER).toHaveLength(14);
  });
});

describe('never have I ever', () => {
  const cards = promptPool('never_have_i', 'sweet', false);
  const base = () => nhieDraw(initialState('never_have_i', P, 'A') as NhieState, cards, seq(0));

  it('hides answers until both are locked, then tallies', () => {
    let s = base();
    s = nhieCommit(s, 'A', 'have', 'sa');
    expect(JSON.stringify(s)).not.toContain('"answer"');
    expect(nhieBothCommitted(s)).toBe(false);
    expect(nhieReveal(s, 'A', 'have', 'sa').reveals).toEqual({}); // can't reveal before both committed
    s = nhieCommit(s, 'B', 'have', 'sb');
    s = nhieReveal(s, 'A', 'have', 'sa');
    expect(nhieResult(s).complete).toBe(false);
    s = nhieReveal(s, 'B', 'have', 'sb');
    const r = nhieResult(s);
    expect(r).toMatchObject({ complete: true, valid: true, both: true });
    expect(s.scores).toEqual({ A: 1, B: 1 });
    expect(s.both).toBe(1);
  });
  it('counts only "I have" and rejects a changed answer', () => {
    let s = base();
    s = nhieCommit(nhieCommit(s, 'A', 'have', 'sa'), 'B', 'not', 'sb');
    s = nhieReveal(nhieReveal(s, 'A', 'have', 'sa'), 'B', 'not', 'sb');
    expect(s.scores).toEqual({ A: 1, B: 0 });
    expect(s.both).toBe(0);
    let t = base();
    t = nhieCommit(nhieCommit(t, 'A', 'not', 'sa'), 'B', 'not', 'sb');
    t = nhieReveal(nhieReveal(t, 'A', 'have', 'sa'), 'B', 'not', 'sb'); // A lies in the reveal
    expect(nhieResult(t).valid).toBe(false);
    expect(t.scores).toEqual({ A: 0, B: 0 });
  });
  it('spicy statements are only offered when both opted in', () => {
    expect(promptPool('never_have_i', 'spicy', false)).toHaveLength(0);
    expect(promptPool('never_have_i', 'spicy', true).length).toBeGreaterThanOrEqual(20);
    expect(promptPool('never_have_i', 'sweet', false).length).toBeGreaterThanOrEqual(20);
  });
  it('does not repeat a statement until all are used', () => {
    let s = initialState('never_have_i', P, 'A') as NhieState;
    const seen = new Set<string>();
    for (let i = 0; i < 5; i++) { s = nhieDraw(s, cards, seq(0)); seen.add(s.statement!.id); }
    expect(seen.size).toBe(5);
  });
});

describe("who's more likely", () => {
  const cards = promptPool('who_more', 'sweet', false);
  const base = () => whoDraw(initialState('who_more', P, 'A') as WhoState, cards, seq(2));
  it('commit/reveal of a chosen person, matches and "crown" tally', () => {
    let s = base();
    s = whoCommit(s, 'A', 'B', 'sa');
    s = whoCommit(s, 'B', 'B', 'sb');
    s = whoReveal(whoReveal(s, 'A', 'B', 'sa'), 'B', 'B', 'sb');
    expect(whoResult(s)).toMatchObject({ complete: true, valid: true, match: true });
    expect(s.matches).toBe(1);
    expect(s.scores).toEqual({ A: 0, B: 2 }); // both chose B
  });
  it('different picks do not match; invalid picks are ignored', () => {
    let s = base();
    expect(whoCommit(s, 'A', 'C', 'x').commits).toEqual({}); // not one of us
    s = whoCommit(whoCommit(s, 'A', 'A', 'sa'), 'B', 'B', 'sb');
    s = whoReveal(whoReveal(s, 'A', 'A', 'sa'), 'B', 'B', 'sb');
    expect(whoResult(s).match).toBe(false);
    expect(s.scores).toEqual({ A: 1, B: 1 });
    expect(s.matches).toBe(0);
  });
  it('rejects a swapped pick at reveal time', () => {
    let s = base();
    s = whoCommit(whoCommit(s, 'A', 'A', 'sa'), 'B', 'A', 'sb');
    s = whoReveal(whoReveal(s, 'A', 'B', 'sa'), 'B', 'A', 'sb');
    expect(whoResult(s).valid).toBe(false);
    expect(s.matches).toBe(0);
  });
});

describe('two truths and a lie', () => {
  const start = () => initialState('two_truths', P, 'A') as TwoTruthsState;
  const submit = (s: TwoTruthsState, lie = 1, salt = 'salt') => ttSubmit(s, 'A', ['one', 'two', 'three'], ttLieCommit(lie, salt));
  it('only the author submits, all three statements needed; the lie stays out of the state', () => {
    expect(ttSubmit(start(), 'B', ['a', 'b', 'c'], 'x').phase).toBe('writing');
    expect(ttSubmit(start(), 'A', ['a', '', 'c'], 'x').phase).toBe('writing');
    const s = submit(start());
    expect(s.phase).toBe('guessing');
    expect(JSON.stringify(s)).not.toContain('"lie":{');
    expect(s.lie).toBeNull();
  });
  it('scores the guesser for spotting the lie and the author for fooling them', () => {
    let s = ttGuess(submit(start(), 1), 'B', 1);
    s = ttReveal(s, 1, 'salt');
    expect(s.verified).toBe(true);
    expect(ttCorrect(s)).toBe(true);
    expect(s.scores).toEqual({ A: 0, B: 1 });
    let t = ttReveal(ttGuess(submit(start(), 2), 'B', 0), 2, 'salt');
    expect(ttCorrect(t)).toBe(false);
    expect(t.scores).toEqual({ A: 1, B: 0 });
  });
  it('a changed lie fails verification and scores nothing', () => {
    const s = ttReveal(ttGuess(submit(start(), 1), 'B', 0), 0, 'salt');
    expect(s.verified).toBe(false);
    expect(s.scores).toEqual({ A: 0, B: 0 });
  });
  it('author cannot guess own statements; guess only once; roles swap, next is idempotent', () => {
    let s = submit(start());
    expect(ttGuess(s, 'A', 0).guess).toBeNull();
    s = ttGuess(s, 'B', 0);
    expect(ttGuess(s, 'B', 2).guess).toBe(0);
    s = ttReveal(s, 1, 'salt');
    const n = ttNext(s);
    expect(n.author).toBe('B');
    expect(n.phase).toBe('writing');
    expect(n.round).toBe(2);
    expect(ttNext(n).author).toBe('B'); // second press is a no-op (both phones tapped "next")
  });
});

describe('tic-tac-toe', () => {
  it('detects every winning line and a draw', () => {
    const lines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
    for (const l of lines) {
      const b = tttEmpty();
      for (const i of l) b[i] = 2;
      expect(tttOutcome(b)).toEqual({ winner: 2, line: l, draw: false });
    }
    const draw: Cell[] = [1, 2, 1, 1, 2, 2, 2, 1, 1];
    expect(tttOutcome(draw)).toEqual({ winner: null, line: null, draw: true });
    expect(tttOutcome(tttEmpty()).draw).toBe(false);
  });
  it('enforces turns and empty cells, plays to a win, scores, rematch alternates the starter', () => {
    let s = initialState('tictactoe', P, 'A') as TttState;
    expect(tttMove(s, 'B', 0)).toBe(s); // not B's turn
    s = tttMove(s, 'A', 0);
    expect(s.board[0]).toBe(1);
    expect(tttMove(s, 'B', 0).board[0]).toBe(1); // occupied
    s = tttMove(tttMove(tttMove(tttMove(tttMove(s, 'B', 3), 'A', 1), 'B', 4), 'A', 2), 'B', 5);
    expect(s.winner).toBe('A');
    expect(s.line).toEqual([0, 1, 2]);
    expect(s.scores).toEqual({ A: 1, B: 0 });
    expect(tttMove(s, 'B', 8)).toBe(s); // game over
    const r = tttRematch(s);
    expect(r.first).toBe('B');
    expect(r.turn).toBe('B');
    expect(r.board.every((c) => c === 0)).toBe(true);
    expect(r.round).toBe(2);
    expect(tttRematch(r)).toBe(r); // nothing to rematch yet
  });
  it('finishes in a draw', () => {
    let s = initialState('tictactoe', P, 'A') as TttState;
    for (const [who, i] of [['A', 0], ['B', 1], ['A', 2], ['B', 4], ['A', 3], ['B', 5], ['A', 7], ['B', 6], ['A', 8]] as [string, number][]) s = tttMove(s, who, i);
    expect(s.winner).toBe('draw');
    expect(s.scores).toEqual({ A: 0, B: 0 });
  });
});

describe('connect four', () => {
  const play = (s: C4State, moves: [string, number][]) => moves.reduce((st, [who, col]) => c4Drop(st, who, col), s);
  const start = () => initialState('connect4', P, 'A') as C4State;
  it('discs fall to the lowest free row', () => {
    const b = c4Empty();
    expect(c4Landing(b, 3)).toBe(C4_ROWS - 1);
    const s = play(start(), [['A', 3], ['B', 3]]);
    expect(s.board[(C4_ROWS - 1) * C4_COLS + 3]).toBe(1);
    expect(s.board[(C4_ROWS - 2) * C4_COLS + 3]).toBe(2);
    expect(c4Drop(s, 'B', 9)).toBe(s);
  });
  it('wins horizontally, vertically and on both diagonals', () => {
    let s = play(start(), [['A', 0], ['B', 0], ['A', 1], ['B', 1], ['A', 2], ['B', 2], ['A', 3]]);
    expect(s.winner).toBe('A');
    expect(s.line).toHaveLength(4);
    s = play(start(), [['A', 0], ['B', 1], ['A', 0], ['B', 1], ['A', 0], ['B', 1], ['A', 0]]);
    expect(s.winner).toBe('A');
    // diagonal ↗ for A: (5,0) (4,1) (3,2) (2,3)
    s = play(start(), [['A', 0], ['B', 1], ['A', 1], ['B', 2], ['A', 6], ['B', 2], ['A', 2], ['B', 3], ['A', 6], ['B', 3], ['A', 3], ['B', 6], ['A', 3]]);
    expect(s.winner).toBe('A');
    // diagonal ↖ for A mirrored
    s = play(start(), [['A', 6], ['B', 5], ['A', 5], ['B', 4], ['A', 0], ['B', 4], ['A', 4], ['B', 3], ['A', 0], ['B', 3], ['A', 3], ['B', 0], ['A', 3]]);
    expect(s.winner).toBe('A');
  });
  it('blocks moves after the end and on full columns; rematch swaps the first player', () => {
    let s = play(start(), [['A', 0], ['B', 1], ['A', 0], ['B', 1], ['A', 0], ['B', 1], ['A', 0]]);
    expect(c4Drop(s, 'B', 5)).toBe(s);
    expect(s.scores).toEqual({ A: 1, B: 0 });
    const r = c4Rematch(s);
    expect(r.first).toBe('B');
    expect(r.board.every((c) => c === 0)).toBe(true);
    expect(c4Rematch(r)).toBe(r);
    let f = start();
    const alt = ['A', 'B'];
    for (let i = 0; i < C4_ROWS; i++) f = c4Drop(f, alt[i % 2], 6);
    expect(c4Landing(f.board, 6)).toBe(-1);
    expect(c4Drop(f, f.turn, 6)).toBe(f);
  });
  it('outcome of an empty board and a full board without four', () => {
    expect(c4Outcome(c4Empty())).toEqual({ winner: null, line: null, draw: false });
    const full: Cell[] = [];
    for (let r = 0; r < C4_ROWS; r++) for (let c = 0; c < C4_COLS; c++) full.push((((c >> 1) + r) % 2 === 0 ? 1 : 2) as Cell);
    const o = c4Outcome(full);
    expect(o.draw || o.winner !== null).toBe(true);
  });
});

describe('draw & guess', () => {
  const start = () => initialState('draw_guess', P, 'A') as DrawState;
  const picked = () => dgPick(start(), 'A', 's:dw:1', 'salt', 5);
  it('only the drawer picks; the word is committed, not stored', () => {
    expect(dgPick(start(), 'B', 's:dw:1', 'salt', 5).phase).toBe('pick');
    const s = picked();
    expect(s.phase).toBe('drawing');
    expect(s.wordCommit).toBeTruthy();
    expect(JSON.stringify(s)).not.toContain('s:dw:1'); // neither the id nor the word appear anywhere in the shared state
    expect(s.word).toBeNull();
  });
  it('a new word can be picked only before any stroke or guess', () => {
    let s = picked();
    expect(dgPick(s, 'A', 's:dw:2', 'salt2', 4).wordCommit).not.toBe(s.wordCommit);
    s = dgStroke(s, 'A', { c: 0, w: 6, p: [1, 2, 3, 4] });
    expect(dgPick(s, 'A', 's:dw:2', 'salt2', 4)).toBe(s);
  });
  it('strokes: only the drawer draws, capped and thinned; undo and clear', () => {
    let s = picked();
    expect(dgStroke(s, 'B', { c: 0, w: 6, p: [1, 2, 3, 4] })).toBe(s);
    const long = Array.from({ length: 2000 }, (_, i) => i % 1000);
    expect(thin(long).length / 2).toBeLessThanOrEqual(MAX_POINTS);
    expect(thin(long).slice(-2)).toEqual(long.slice(-2)); // the end point is kept
    s = dgStroke(s, 'A', { c: 1, w: 14, p: long });
    expect(s.strokes[0].p.length / 2).toBeLessThanOrEqual(MAX_POINTS);
    for (let i = 0; i < MAX_STROKES + 10; i++) s = dgStroke(s, 'A', { c: 0, w: 6, p: [1, 1, 2, 2] });
    expect(s.strokes).toHaveLength(MAX_STROKES);
    expect(dgUndo(s, 'A').strokes).toHaveLength(MAX_STROKES - 1);
    expect(dgClear(s, 'A').strokes).toHaveLength(0);
    expect(dgStroke(s, 'A', { c: 0, w: 6, p: [1] })).toBe(s); // too short
  });
  it('guesses come from the other player only; both score when solved; wrong salt fails verification', () => {
    let s = picked();
    expect(dgGuess(s, 'A', 'cat')).toBe(s);
    s = dgGuess(s, 'B', ' cat ');
    expect(s.guesses).toEqual(['cat']);
    const solved = dgFinish(s, 'A', true, { id: 's:dw:1', text: DRAW_WORDS[0].text, salt: 'salt' });
    expect(solved).toMatchObject({ phase: 'done', result: 'solved', verified: true });
    expect(solved.scores).toEqual({ A: 1, B: 1 });
    const cheat = dgFinish(s, 'A', true, { id: 's:dw:2', text: DRAW_WORDS[1].text, salt: 'salt' });
    expect(cheat.verified).toBe(false);
    expect(cheat.scores).toEqual({ A: 0, B: 0 });
    const gaveUp = dgFinish(s, 'A', false, { id: 's:dw:1', text: DRAW_WORDS[0].text, salt: 'salt' });
    expect(gaveUp.scores).toEqual({ A: 0, B: 0 });
  });
  it('rotates the drawer and clears the board; next is idempotent', () => {
    const s = dgFinish(dgGuess(picked(), 'B', 'x'), 'A', false, { id: 's:dw:1', text: DRAW_WORDS[0].text, salt: 'salt' });
    const n = dgNext(s);
    expect(n.drawer).toBe('B');
    expect(n).toMatchObject({ phase: 'pick', strokes: [], guesses: [], word: null, round: 2 });
    expect(dgNext(n)).toBe(n);
  });
  it('typed guesses match leniently in Sorani and English', () => {
    const w = { ckb: 'ڕەنگینکەوان', en: 'rainbow' };
    expect(isGuessMatch('Rainbow ', w)).toBe(true);
    expect(isGuessMatch('rain-bow', w)).toBe(true);
    expect(isGuessMatch('ڕەنگینکەوان', w)).toBe(true);
    expect(isGuessMatch('رەنگینکەوان', w)).toBe(true); // plain ر for ڕ
    expect(isGuessMatch('rain', w)).toBe(false);
    expect(isGuessMatch('', w)).toBe(false);
    expect(isGuessMatch('كاتژمێر', { ckb: 'کاتژمێر', en: 'clock' })).toBe(true); // Arabic kaf
    expect(isGuessMatch('پشیلە', { ckb: 'پشیلە', en: 'cat' })).toBe(true);
    expect(isGuessMatch('پشیلە', 'پشیلە')).toBe(true);
    expect(normalizeGuess('١٢٣ abc')).toBe('123abc');
  });
});

describe('date night', () => {
  const start = () => initialState('date_night', P, 'A') as DateNightState;
  it('plans exist in both languages with steps; questions are bilingual', () => {
    expect(DATE_PLANS.length).toBeGreaterThanOrEqual(8);
    expect(new Set(DATE_PLANS.map((p) => p.id)).size).toBe(DATE_PLANS.length);
    for (const p of DATE_PLANS) {
      expect(bi(p.title) && bi(p.blurb)).toBe(true);
      expect(p.steps.length).toBeGreaterThanOrEqual(4);
      expect(p.steps.every(bi)).toBe(true);
      expect(p.minutes).toBeGreaterThan(0);
      expect(/[؀-ۿ]/.test(p.title.ckb)).toBe(true);
    }
    expect(DATE_QUESTIONS).toHaveLength(12);
    expect(DATE_QUESTIONS.every(bi)).toBe(true);
    expect(planById('questions')?.questions).toBe(DATE_QUESTIONS);
    expect(planById('nope')).toBeNull();
  });
  it('ticks per player, counts steps both completed, resets on a new plan', () => {
    let s = dnPick(start(), 'cook');
    s = dnTick(dnTick(dnTick(s, 'A', 0, true), 'B', 0, true), 'A', 1, true);
    expect(dnBothCount(s)).toBe(1);
    expect(s.scores).toEqual({ A: 2, B: 1 });
    s = dnTick(s, 'A', 0, false);
    expect(dnBothCount(s)).toBe(0);
    expect(dnTick(start(), 'A', 0, true).ticks).toEqual({}); // no plan yet
    expect(dnPick(s, 'movie').ticks).toEqual({});
  });
  it('timer, questions are clamped, finishing locks ticks', () => {
    let s = dnPick(start(), 'questions');
    s = dnQuestion(s, -1, 12);
    expect(s.qIndex).toBe(0);
    for (let i = 0; i < 20; i++) s = dnQuestion(s, 1, 12);
    expect(s.qIndex).toBe(11);
    const t = dnStartTimer(s, 30, new Date('2026-01-01T10:00:00Z'));
    expect(t.endsAt).toBe('2026-01-01T10:30:00.000Z');
    const f = dnFinish(t);
    expect(f.done).toBe(true);
    expect(dnTick(f, 'A', 0, true)).toBe(f);
  });
});

describe('truth or dare: long-distance filter, proof and surprise', () => {
  const tod = () => initialState('truth_dare', P, 'A', { heat: 2 }) as TodState;
  it('long-distance cards only, with proof carried into the drawn card', () => {
    const ld = poolFor('dare', [], { heat: 2, category: 'ld' });
    expect(ld.length).toBeGreaterThanOrEqual(10);
    expect(ld.every((c) => c.category === 'ld')).toBe(true);
    const withProof = ld.findIndex((c) => c.proof);
    expect(withProof).toBeGreaterThanOrEqual(0);
    const s = todDraw(tod(), 'dare', ld, seq(withProof));
    expect(s.current?.card.proof).toBe(ld[withProof].proof);
    expect(s.current?.card.ld).toBe(true);
    expect(poolFor('dare', [], { heat: 2 }).length).toBeGreaterThan(ld.length);
    expect(todSetFilter(tod(), 'ld').filter).toBe('ld');
  });
  it('surprise me picks a kind at random from all unlocked levels', () => {
    const truths = poolFor('truth', [], { maxHeat: 2 });
    const dares = poolFor('dare', [], { maxHeat: 2 });
    expect(truths.some((c) => c.heat === 1) && truths.some((c) => c.heat === 2)).toBe(true);
    expect(truths.every((c) => c.heat <= 2)).toBe(true); // level 3 stays locked without Spicy Mode
    const t = todSurprise(tod(), truths, dares, seq(0, 0));
    expect(t.current?.kind).toBe('truth');
    const d = todSurprise(tod(), truths, dares, seq(1, 0));
    expect(d.current?.kind).toBe('dare');
    expect(todSurprise(tod(), truths, [], seq(1, 0)).current?.kind).toBe('truth');
    expect(todSurprise(tod(), [], [], seq(0))).toEqual(tod());
    const unlocked = poolFor('dare', [], { maxHeat: 4 });
    expect(unlocked.some((c) => c.heat === 3)).toBe(true);
  });
});

describe('starter content: long distance', () => {
  const ld = STARTER_CARDS.filter((c) => c.category === 'ld');
  it('ships at least 40 long-distance truths and 40 dares across levels 1–3', () => {
    for (const kind of ['truth', 'dare'] as const) {
      const cards = ld.filter((c) => c.kind === kind);
      expect(cards.length).toBeGreaterThanOrEqual(40);
      for (const h of [1, 2, 3]) expect(cards.filter((c) => c.heat === h).length).toBeGreaterThanOrEqual(13);
    }
  });
  it('photo and voice dares carry a proof type', () => {
    const dares = ld.filter((c) => c.kind === 'dare');
    expect(dares.filter((c) => c.proof === 'snap').length).toBeGreaterThanOrEqual(8);
    expect(dares.filter((c) => c.proof === 'voice').length).toBeGreaterThanOrEqual(8);
    expect(ld.filter((c) => c.kind === 'truth').every((c) => !c.proof)).toBe(true);
  });
  it('level 4 stays empty everywhere', () => {
    const all = [...STARTER_CARDS.map((c) => c.heat), ...STARTER_NHIE.map((c) => c.heat), ...STARTER_WHO.map((c) => c.heat), ...STARTER_WYR.map((c) => c.heat)] as number[];
    expect(all.some((h) => h === 4)).toBe(false);
    expect(all.every((h) => h >= 1 && h <= 3)).toBe(true);
    expect(poolFor('truth', [], { heat: 4 })).toHaveLength(0);
    expect(poolFor('dare', [], { heat: 4, category: 'ld' })).toHaveLength(0);
  });
  it('never have I ever: 20 sweet + 20 spicy, who is more likely: 25, 25 more would-you-rather, 20 more forfeits', () => {
    expect(STARTER_NHIE.filter((c) => c.heat === 1)).toHaveLength(20);
    expect(STARTER_NHIE.filter((c) => c.heat >= 2)).toHaveLength(20);
    expect(STARTER_WHO).toHaveLength(25);
    expect(STARTER_WHO.some((c) => c.heat === 1) && STARTER_WHO.some((c) => c.heat >= 2)).toBe(true);
    expect(STARTER_WYR.filter((w) => w.id.startsWith('s:wl:'))).toHaveLength(25);
    expect(STARTER_CARDS.filter((c) => c.id.startsWith('s:fx:'))).toHaveLength(20);
    expect(STARTER_CARDS.filter((c) => c.kind === 'forfeit').length).toBeGreaterThanOrEqual(32);
  });
  it('everything exists in Sorani and English; ids are unique; Sorani uses Kurdish script', () => {
    const items = [...STARTER_CARDS, ...STARTER_NHIE, ...STARTER_WHO];
    expect(items.every((c) => bi(c.text))).toBe(true);
    expect(STARTER_WYR.every((w) => bi(w.a) && bi(w.b))).toBe(true);
    expect(items.every((c) => /[؀-ۿ]/.test(c.text.ckb))).toBe(true);
    const ids = [...items.map((c) => c.id), ...STARTER_WYR.map((w) => w.id), ...DRAW_WORDS.map((w) => w.id)];
    expect(new Set(ids).size).toBe(ids.length);
    const ckbTexts = items.map((c) => c.text.ckb);
    expect(new Set(ckbTexts).size).toBe(ckbTexts.length); // no accidental duplicates
  });
  it('draw words: at least 40, bilingual, unique', () => {
    expect(DRAW_WORDS.length).toBeGreaterThanOrEqual(40);
    expect(DRAW_WORDS.every((w) => bi(w.text))).toBe(true);
    expect(new Set(DRAW_WORDS.map((w) => w.text.en)).size).toBe(DRAW_WORDS.length);
  });
});
