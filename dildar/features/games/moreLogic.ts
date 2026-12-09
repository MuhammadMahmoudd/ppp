/**
 * Pure logic for the second batch of games: Never Have I Ever, Two Truths and
 * a Lie, Who's More Likely, Tic-Tac-Toe, Connect Four, Draw & Guess and the
 * long-distance date night. Same rules as logic.ts: every action is
 * `(state, actor, …) → state`, randomness is decided by the acting phone and
 * shipped in the (E2E-encrypted) state, secrets use commit → reveal.
 *
 * This file must not import runtime values from logic.ts (logic.ts imports
 * from here), only types.
 */
import { commit, verifyCommit } from '@/lib/crypto';
import type { Txt } from '@/features/decks/text';
import type { Players, Rng } from './logic';

export type MoreCommon = {
  v: 1;
  players: Players;
  scores: Record<string, number>;
  round: number;
  updatedAt: string;
};

const now = () => new Date().toISOString();
const other = (p: Players, uid: string) => (p.a === uid ? p.b : p.a);
const bump = <S extends MoreCommon>(s: S, patch: Partial<S>): S => ({ ...s, ...patch, updatedAt: now() });
const inc = (scores: Record<string, number>, uid: string, n = 1) => ({ ...scores, [uid]: (scores[uid] ?? 0) + n });

function pickFresh<T extends { id: string }>(arr: T[], used: string[], rng: Rng): T | null {
  const fresh = arr.filter((c) => !used.includes(c.id));
  const from = fresh.length ? fresh : arr;
  return from.length ? from[rng(from.length)] : null;
}

// ═══ Never Have I Ever ═════════════════════════════════════════════════════
export type NhieAnswer = 'have' | 'not';
export type NhieState = MoreCommon & {
  game: 'never_have_i';
  pool: 'sweet' | 'spicy';
  statement: { id: string; text: Txt } | null;
  commits: Record<string, string>;
  reveals: Record<string, { answer: NhieAnswer; salt: string }>;
  /** rounds where both of us have */
  both: number;
  used: string[];
};

export const nhieCommitValue = (statementId: string, answer: NhieAnswer) => `${statementId}:${answer}`;

export function nhieSetPool(s: NhieState, pool: NhieState['pool']): NhieState {
  return bump(s, { pool });
}

export function nhieDraw(s: NhieState, cards: { id: string; text: Txt }[], rng: Rng): NhieState {
  const c = pickFresh(cards, s.used, rng);
  if (!c) return s;
  return bump(s, { statement: { id: c.id, text: c.text }, commits: {}, reveals: {}, used: [...s.used.slice(-200), c.id], round: s.statement ? s.round + 1 : s.round });
}

export function nhieCommit(s: NhieState, actor: string, answer: NhieAnswer, salt: string): NhieState {
  if (!s.statement || s.commits[actor]) return s;
  return bump(s, { commits: { ...s.commits, [actor]: commit(nhieCommitValue(s.statement.id, answer), salt) } });
}

export const nhieBothCommitted = (s: NhieState) => !!s.commits[s.players.a] && !!s.commits[s.players.b];

export function nhieResult(s: NhieState): { complete: boolean; valid: boolean; answers: Record<string, NhieAnswer>; both: boolean } {
  const answers: Record<string, NhieAnswer> = {};
  let valid = true;
  for (const uid of [s.players.a, s.players.b]) {
    const r = s.reveals[uid];
    if (!r) continue;
    answers[uid] = r.answer;
    if (!s.statement || !verifyCommit(nhieCommitValue(s.statement.id, r.answer), r.salt, s.commits[uid] ?? '')) valid = false;
  }
  const complete = Object.keys(answers).length === 2;
  return { complete, valid, answers, both: complete && answers[s.players.a] === 'have' && answers[s.players.b] === 'have' };
}

export function nhieReveal(s: NhieState, actor: string, answer: NhieAnswer, salt: string): NhieState {
  if (!s.statement || !nhieBothCommitted(s) || s.reveals[actor]) return s;
  const reveals = { ...s.reveals, [actor]: { answer, salt } };
  const r = nhieResult({ ...s, reveals });
  let scores = s.scores;
  let both = s.both;
  if (r.complete && r.valid) {
    for (const uid of [s.players.a, s.players.b]) if (r.answers[uid] === 'have') scores = inc(scores, uid);
    if (r.both) both += 1;
  }
  return bump(s, { reveals, scores, both });
}

// ═══ Who's More Likely ═════════════════════════════════════════════════════
export type WhoState = MoreCommon & {
  game: 'who_more';
  pool: 'sweet' | 'spicy';
  prompt: { id: string; text: Txt } | null;
  commits: Record<string, string>;
  /** pick = the user id of the person each of us chose */
  reveals: Record<string, { pick: string; salt: string }>;
  /** rounds where we picked the same person */
  matches: number;
  used: string[];
};

export const whoCommitValue = (promptId: string, pick: string) => `${promptId}:${pick}`;

export function whoSetPool(s: WhoState, pool: WhoState['pool']): WhoState {
  return bump(s, { pool });
}

export function whoDraw(s: WhoState, cards: { id: string; text: Txt }[], rng: Rng): WhoState {
  const c = pickFresh(cards, s.used, rng);
  if (!c) return s;
  return bump(s, { prompt: { id: c.id, text: c.text }, commits: {}, reveals: {}, used: [...s.used.slice(-200), c.id], round: s.prompt ? s.round + 1 : s.round });
}

export function whoCommit(s: WhoState, actor: string, pick: string, salt: string): WhoState {
  if (!s.prompt || s.commits[actor] || (pick !== s.players.a && pick !== s.players.b)) return s;
  return bump(s, { commits: { ...s.commits, [actor]: commit(whoCommitValue(s.prompt.id, pick), salt) } });
}

export const whoBothCommitted = (s: WhoState) => !!s.commits[s.players.a] && !!s.commits[s.players.b];

export function whoResult(s: WhoState): { complete: boolean; valid: boolean; match: boolean; picks: Record<string, string> } {
  const picks: Record<string, string> = {};
  let valid = true;
  for (const uid of [s.players.a, s.players.b]) {
    const r = s.reveals[uid];
    if (!r) continue;
    picks[uid] = r.pick;
    if (!s.prompt || !verifyCommit(whoCommitValue(s.prompt.id, r.pick), r.salt, s.commits[uid] ?? '')) valid = false;
  }
  const complete = Object.keys(picks).length === 2;
  return { complete, valid, match: complete && picks[s.players.a] === picks[s.players.b], picks };
}

/** Scores count how often the other person picked you ("most likely" crown). */
export function whoReveal(s: WhoState, actor: string, pick: string, salt: string): WhoState {
  if (!s.prompt || !whoBothCommitted(s) || s.reveals[actor]) return s;
  const reveals = { ...s.reveals, [actor]: { pick, salt } };
  const r = whoResult({ ...s, reveals });
  let scores = s.scores;
  let matches = s.matches;
  if (r.complete && r.valid) {
    for (const uid of [s.players.a, s.players.b]) scores = inc(scores, r.picks[uid]);
    if (r.match) matches += 1;
  }
  return bump(s, { reveals, scores, matches });
}

// ═══ Two Truths and a Lie ══════════════════════════════════════════════════
export type TwoTruthsState = MoreCommon & {
  game: 'two_truths';
  author: string;
  phase: 'writing' | 'guessing' | 'revealed';
  statements: string[] | null;
  lieCommit: string | null;
  guess: number | null;
  lie: { index: number; salt: string } | null;
  verified: boolean | null;
};

export const ttLieCommit = (index: number, salt: string) => commit(`lie:${index}`, salt);

export function ttSubmit(s: TwoTruthsState, actor: string, statements: string[], lieCommit: string): TwoTruthsState {
  if (actor !== s.author || s.phase !== 'writing') return s;
  const clean = statements.map((x) => x.trim().slice(0, 200));
  if (clean.length !== 3 || clean.some((x) => !x)) return s;
  return bump(s, { phase: 'guessing', statements: clean, lieCommit, guess: null, lie: null, verified: null });
}

export function ttGuess(s: TwoTruthsState, actor: string, index: number): TwoTruthsState {
  if (s.phase !== 'guessing' || actor === s.author || !Number.isInteger(index) || index < 0 || index > 2 || s.guess !== null) return s;
  return bump(s, { guess: index });
}

/** The author reveals which one was the lie; the commitment proves it wasn't changed. */
export function ttReveal(s: TwoTruthsState, index: number, salt: string): TwoTruthsState {
  if (s.phase !== 'guessing' || s.guess === null || !s.lieCommit) return s;
  const ok = verifyCommit(`lie:${index}`, salt, s.lieCommit);
  const guesser = other(s.players, s.author);
  let scores = s.scores;
  if (ok) scores = s.guess === index ? inc(scores, guesser) : inc(scores, s.author);
  return bump(s, { phase: 'revealed', lie: { index, salt }, verified: ok, scores });
}

export function ttNext(s: TwoTruthsState): TwoTruthsState {
  if (s.phase !== 'revealed') return s;
  return bump(s, { author: other(s.players, s.author), phase: 'writing', statements: null, lieCommit: null, guess: null, lie: null, verified: null, round: s.round + 1 });
}

export const ttCorrect = (s: TwoTruthsState): boolean | null => (s.phase === 'revealed' && s.lie && s.guess !== null ? s.guess === s.lie.index : null);

// ═══ Tic-Tac-Toe ═══════════════════════════════════════════════════════════
/** 0 empty · 1 = player a · 2 = player b */
export type Cell = 0 | 1 | 2;
export type TttState = MoreCommon & {
  game: 'tictactoe';
  board: Cell[];
  first: string;
  turn: string;
  winner: string | 'draw' | null;
  line: number[] | null;
};

const TTT_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export function tttOutcome(board: Cell[]): { winner: 1 | 2 | null; line: number[] | null; draw: boolean } {
  for (const l of TTT_LINES) {
    const [a, b, c] = l;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return { winner: board[a] as 1 | 2, line: l, draw: false };
  }
  return { winner: null, line: null, draw: board.every((x) => x !== 0) };
}

export const tttEmpty = (): Cell[] => Array(9).fill(0) as Cell[];

export function tttMove(s: TttState, actor: string, idx: number): TttState {
  if (s.winner || actor !== s.turn || !Number.isInteger(idx) || idx < 0 || idx > 8 || s.board[idx] !== 0) return s;
  const board = s.board.slice() as Cell[];
  board[idx] = actor === s.players.a ? 1 : 2;
  const o = tttOutcome(board);
  if (o.winner) return bump(s, { board, winner: actor, line: o.line, scores: inc(s.scores, actor) });
  if (o.draw) return bump(s, { board, winner: 'draw', line: null });
  return bump(s, { board, turn: other(s.players, actor) });
}

export function tttRematch(s: TttState): TttState {
  if (!s.winner) return s;
  const first = other(s.players, s.first);
  return bump(s, { board: tttEmpty(), first, turn: first, winner: null, line: null, round: s.round + 1 });
}

// ═══ Connect Four ══════════════════════════════════════════════════════════
export const C4_COLS = 7;
export const C4_ROWS = 6;
export type C4State = MoreCommon & {
  game: 'connect4';
  /** row-major, row 0 is the top row */
  board: Cell[];
  first: string;
  turn: string;
  winner: string | 'draw' | null;
  line: number[] | null;
  lastDrop: number | null;
};

export const c4Empty = (): Cell[] => Array(C4_COLS * C4_ROWS).fill(0) as Cell[];

export function c4Outcome(board: Cell[]): { winner: 1 | 2 | null; line: number[] | null; draw: boolean } {
  const at = (r: number, c: number) => (r >= 0 && r < C4_ROWS && c >= 0 && c < C4_COLS ? board[r * C4_COLS + c] : 0);
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let r = 0; r < C4_ROWS; r++) {
    for (let c = 0; c < C4_COLS; c++) {
      const v = at(r, c);
      if (!v) continue;
      for (const [dr, dc] of dirs) {
        const line = [r * C4_COLS + c];
        for (let k = 1; k < 4 && at(r + dr * k, c + dc * k) === v; k++) line.push((r + dr * k) * C4_COLS + (c + dc * k));
        if (line.length === 4) return { winner: v as 1 | 2, line, draw: false };
      }
    }
  }
  return { winner: null, line: null, draw: board.every((x) => x !== 0) };
}

/** Row a disc would land in for a column, or -1 when the column is full. */
export function c4Landing(board: Cell[], col: number): number {
  for (let r = C4_ROWS - 1; r >= 0; r--) if (board[r * C4_COLS + col] === 0) return r;
  return -1;
}

export function c4Drop(s: C4State, actor: string, col: number): C4State {
  if (s.winner || actor !== s.turn || !Number.isInteger(col) || col < 0 || col >= C4_COLS) return s;
  const r = c4Landing(s.board, col);
  if (r < 0) return s;
  const board = s.board.slice() as Cell[];
  board[r * C4_COLS + col] = actor === s.players.a ? 1 : 2;
  const o = c4Outcome(board);
  if (o.winner) return bump(s, { board, winner: actor, line: o.line, lastDrop: r * C4_COLS + col, scores: inc(s.scores, actor) });
  if (o.draw) return bump(s, { board, winner: 'draw', line: null, lastDrop: r * C4_COLS + col });
  return bump(s, { board, turn: other(s.players, actor), lastDrop: r * C4_COLS + col });
}

export function c4Rematch(s: C4State): C4State {
  if (!s.winner) return s;
  const first = other(s.players, s.first);
  return bump(s, { board: c4Empty(), first, turn: first, winner: null, line: null, lastDrop: null, round: s.round + 1 });
}

// ═══ Draw & Guess ══════════════════════════════════════════════════════════
/** Points are flat [x0, y0, x1, y1, …] in a 0‥1000 square, so every screen size draws the same picture. */
export type Stroke = { c: number; w: number; p: number[] };
export const MAX_STROKES = 120;
export const MAX_POINTS = 360;

export type DrawState = MoreCommon & {
  game: 'draw_guess';
  drawer: string;
  phase: 'pick' | 'drawing' | 'done';
  wordCommit: string | null;
  /** letters in the word (a hint for the guesser) */
  wordLength: number | null;
  strokes: Stroke[];
  guesses: string[];
  result: 'solved' | 'gave_up' | null;
  word: { id: string; text: Txt; salt: string } | null;
  verified: boolean | null;
};

export const dgCommitValue = (wordId: string) => `word:${wordId}`;

export function dgPick(s: DrawState, actor: string, wordId: string, salt: string, wordLength: number): DrawState {
  // a new word may be picked before the first stroke or guess
  const fresh = s.phase === 'pick' || (s.phase === 'drawing' && !s.strokes.length && !s.guesses.length);
  if (actor !== s.drawer || !fresh) return s;
  return bump(s, {
    phase: 'drawing', wordCommit: commit(dgCommitValue(wordId), salt), wordLength, strokes: [], guesses: [],
    result: null, word: null, verified: null,
  });
}

/** Keeps a stroke within the point budget by dropping every other point. */
export function thin(points: number[], max = MAX_POINTS): number[] {
  let p = points;
  while (p.length / 2 > max) {
    const q: number[] = [];
    for (let i = 0; i < p.length; i += 4) q.push(p[i], p[i + 1]);
    q.push(p[p.length - 2], p[p.length - 1]);
    p = q;
  }
  return p;
}

export function dgStroke(s: DrawState, actor: string, stroke: Stroke): DrawState {
  if (actor !== s.drawer || s.phase !== 'drawing' || stroke.p.length < 2) return s;
  const clean: Stroke = { c: stroke.c, w: stroke.w, p: thin(stroke.p) };
  return bump(s, { strokes: [...s.strokes, clean].slice(-MAX_STROKES) });
}

export function dgUndo(s: DrawState, actor: string): DrawState {
  if (actor !== s.drawer || s.phase !== 'drawing' || !s.strokes.length) return s;
  return bump(s, { strokes: s.strokes.slice(0, -1) });
}

export function dgClear(s: DrawState, actor: string): DrawState {
  if (actor !== s.drawer || s.phase !== 'drawing') return s;
  return bump(s, { strokes: [] });
}

export function dgGuess(s: DrawState, actor: string, text: string): DrawState {
  const t = text.trim().slice(0, 60);
  if (actor === s.drawer || s.phase !== 'drawing' || !t) return s;
  return bump(s, { guesses: [...s.guesses, t].slice(-8) });
}

export function dgFinish(s: DrawState, actor: string, solved: boolean, word: { id: string; text: Txt; salt: string }): DrawState {
  if (actor !== s.drawer || s.phase !== 'drawing' || !s.wordCommit) return s;
  const ok = verifyCommit(dgCommitValue(word.id), word.salt, s.wordCommit);
  let scores = s.scores;
  if (solved && ok) scores = inc(inc(scores, s.drawer), other(s.players, s.drawer)); // cooperative: both score
  return bump(s, { phase: 'done', result: solved ? 'solved' : 'gave_up', word, verified: ok, scores });
}

export function dgNext(s: DrawState): DrawState {
  if (s.phase !== 'done') return s;
  return bump(s, {
    drawer: other(s.players, s.drawer), phase: 'pick', wordCommit: null, wordLength: null, strokes: [], guesses: [],
    result: null, word: null, verified: null, round: s.round + 1,
  });
}

/** Lenient comparison for typed guesses (Kurdish/Arabic spelling variants, case, spaces, punctuation). */
export function normalizeGuess(input: string): string {
  let t = input.normalize('NFKC').toLowerCase();
  t = t.replace(/[\u064B-\u065F\u0670\u0640]/g, ''); // harakat, dagger alif, tatweel
  t = t.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)); // Arabic-Indic digits
  t = t.replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0)); // Persian digits
  const map: Record<string, string> = {
    '\u0643': '\u06A9', // ك → ک
    '\u064A': '\u06CC', '\u0649': '\u06CC', '\u0626': '\u06CC', '\u06CE': '\u06CC', // ي ى ئ ێ → ی
    '\u0647': '\u06D5', '\u06BE': '\u06D5', '\u06C1': '\u06D5', // ه ھ ہ → ە
    '\u06C6': '\u0648', '\u0624': '\u0648', // ۆ ؤ → و
    '\u0695': '\u0631', '\u06B5': '\u0644', // ڕ → ر , ڵ → ل
    '\u0623': '\u0627', '\u0625': '\u0627', '\u0622': '\u0627', // أ إ آ → ا
  };
  t = t.replace(/./gu, (ch) => map[ch] ?? ch);
  return t.replace(/[^\p{L}\p{N}]/gu, '');
}

export function isGuessMatch(guess: string, word: Txt): boolean {
  const g = normalizeGuess(guess);
  if (!g) return false;
  const variants = typeof word === 'string' ? [word] : [word.ckb, word.en];
  return variants.some((v) => normalizeGuess(v) === g);
}

// ═══ Long-distance date night ══════════════════════════════════════════════
export type DateNightState = MoreCommon & {
  game: 'date_night';
  planId: string | null;
  /** step index → user ids who ticked it */
  ticks: Record<string, string[]>;
  endsAt: string | null;
  qIndex: number;
  done: boolean;
};

export function dnPick(s: DateNightState, planId: string): DateNightState {
  return bump(s, { planId, ticks: {}, endsAt: null, qIndex: 0, done: false, scores: { [s.players.a]: 0, [s.players.b]: 0 } });
}

function dnScores(s: DateNightState, ticks: Record<string, string[]>): Record<string, number> {
  const out = { [s.players.a]: 0, [s.players.b]: 0 };
  for (const uids of Object.values(ticks)) for (const u of uids) if (u in out) out[u] += 1;
  return out;
}

export function dnTick(s: DateNightState, actor: string, step: number, on: boolean): DateNightState {
  if (s.done || !s.planId) return s;
  const key = String(step);
  const cur = s.ticks[key] ?? [];
  const next = on ? (cur.includes(actor) ? cur : [...cur, actor]) : cur.filter((u) => u !== actor);
  const ticks = { ...s.ticks, [key]: next };
  return bump(s, { ticks, scores: dnScores(s, ticks) });
}

export function dnStartTimer(s: DateNightState, minutes: number, at: Date = new Date()): DateNightState {
  return bump(s, { endsAt: new Date(at.getTime() + minutes * 60_000).toISOString() });
}

export function dnStopTimer(s: DateNightState): DateNightState {
  return bump(s, { endsAt: null });
}

export function dnQuestion(s: DateNightState, delta: 1 | -1, count: number): DateNightState {
  return bump(s, { qIndex: Math.max(0, Math.min(Math.max(0, count - 1), s.qIndex + delta)) });
}

export function dnFinish(s: DateNightState): DateNightState {
  return bump(s, { done: true });
}

/** Steps both of us ticked. */
export function dnBothCount(s: DateNightState): number {
  return Object.values(s.ticks).filter((u) => u.includes(s.players.a) && u.includes(s.players.b)).length;
}

// ═══ initial states ════════════════════════════════════════════════════════
export type MoreGame = 'never_have_i' | 'two_truths' | 'who_more' | 'tictactoe' | 'connect4' | 'draw_guess' | 'date_night';
export type MoreState = NhieState | TwoTruthsState | WhoState | TttState | C4State | DrawState | DateNightState;

export const MORE_GAMES: MoreGame[] = ['never_have_i', 'two_truths', 'who_more', 'tictactoe', 'connect4', 'draw_guess', 'date_night'];

export function moreInitialState(game: MoreGame, players: Players, starter: string): MoreState {
  const base: MoreCommon = { v: 1, players, scores: { [players.a]: 0, [players.b]: 0 }, round: 1, updatedAt: now() };
  switch (game) {
    case 'never_have_i':
      return { ...base, game, pool: 'sweet', statement: null, commits: {}, reveals: {}, both: 0, used: [] };
    case 'who_more':
      return { ...base, game, pool: 'sweet', prompt: null, commits: {}, reveals: {}, matches: 0, used: [] };
    case 'two_truths':
      return { ...base, game, author: starter, phase: 'writing', statements: null, lieCommit: null, guess: null, lie: null, verified: null };
    case 'tictactoe':
      return { ...base, game, board: tttEmpty(), first: starter, turn: starter, winner: null, line: null };
    case 'connect4':
      return { ...base, game, board: c4Empty(), first: starter, turn: starter, winner: null, line: null, lastDrop: null };
    case 'draw_guess':
      return { ...base, game, drawer: starter, phase: 'pick', wordCommit: null, wordLength: null, strokes: [], guesses: [], result: null, word: null, verified: null };
    case 'date_night':
      return { ...base, game, planId: null, ticks: {}, endsAt: null, qIndex: 0, done: false };
  }
}
