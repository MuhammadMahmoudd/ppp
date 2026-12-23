import type { Locale } from '@/lib/settings';
import { localized, type Localized } from '../../packText';
import type { GameDef, PackState } from '../../registry';
import { g2048Initial, g2048Winner, type G2048State } from './g2048Logic';
import { Game2048Room } from './Game2048Room';
import { MathRaceRoom } from './MathRaceRoom';
import { mathInitial, mathWinner, type MathState } from './mathLogic';
import { ReactionRaceRoom } from './ReactionRaceRoom';
import { reactionInitial, reactionWinner, type ReactionState } from './reactionLogic';
import { RpsRoom } from './RpsRoom';
import { rpsInitial, rpsWinner, type RpsState } from './rpsLogic';
import { SudokuRoom } from './SudokuRoom';
import { sudokuInitial, sudokuWinner, type SudokuState } from './sudokuLogic';
import { TypingRaceRoom } from './TypingRaceRoom';
import { typingInitial, typingWinnerOf, type TypingState } from './typingLogic';

const youThem = (s: PackState, me: string): string => {
  const mine = s.scores[me] ?? 0;
  const theirs = Object.entries(s.scores).filter(([k]) => k !== me).reduce((a, [, v]) => a + v, 0);
  return `${mine}–${theirs}`;
};

const result = (title: Localized, emoji: string, s: PackState, me: string, locale: Locale, w: string | 'draw' | null): string => {
  const head = `${emoji} ${localized(title, locale)}`;
  if (w === null) return head;
  const tail = w === 'draw' ? (locale === 'en' ? 'draw' : 'یەکسان') : w === me ? (locale === 'en' ? 'you won' : 'تۆ بردتەوە') : locale === 'en' ? 'they won' : 'بردیەوە';
  return `${head} · ${youThem(s, me)} · ${tail}`;
};

const T = {
  rps: { ckb: 'بەرد، کاغەز، مقەست', en: 'Rock Paper Scissors' },
  math: { ckb: 'پێشبڕکێی ژمێریاری', en: 'Math Race' },
  typing: { ckb: 'پێشبڕکێی نووسین', en: 'Typing Race' },
  reaction: { ckb: 'پێشبڕکێی خێرایی', en: 'Reaction Race' },
  g2048: { ckb: '2048', en: '2048 Race' },
  sudoku: { ckb: 'سودوکو', en: 'Sudoku Duel' },
} satisfies Record<string, Localized>;

export const duelDefs: GameDef[] = [
  {
    type: 'rps',
    emoji: '✊',
    title: T.rps,
    blurb: { ckb: 'هەڵبژاردنی نهێنی، پاشان پێکەوە دەرکەون', en: 'Secret picks, revealed together' },
    category: 'duel',
    style: 'simultaneous',
    initialState: (players) => rpsInitial(players),
    Room: RpsRoom,
    summary: (s, me, locale) => result(T.rps, '✊', s, me, locale, rpsWinner(s)),
    winner: rpsWinner,
  },
  {
    type: 'math_race',
    emoji: '🧮',
    title: T.math,
    blurb: { ckb: '١٠ پرسیار، خێراترین وەڵامی ڕاست دەبات', en: '10 questions, fastest correct answer wins' },
    category: 'duel',
    style: 'realtime',
    initialState: (players) => mathInitial(players),
    Room: MathRaceRoom,
    summary: (s, me, locale) => result(T.math, '🧮', s, me, locale, mathWinner(s)),
    winner: mathWinner,
  },
  {
    type: 'typing_race',
    emoji: '⌨️',
    title: T.typing,
    blurb: { ckb: 'هەمان ڕستە بنووسە، خێراتر و بێ هەڵە', en: 'Type the same sentence, fast and clean' },
    category: 'duel',
    style: 'realtime',
    initialState: (players) => typingInitial(players),
    Room: TypingRaceRoom,
    summary: (s, me, locale) => result(T.typing, '⌨️', s, me, locale, typingWinnerOf(s)),
    winner: typingWinnerOf,
    tally: (s) => s.scores,
  },
  {
    type: 'reaction_race',
    emoji: '⚡',
    title: T.reaction,
    blurb: { ckb: 'کە سەوز بوو، زوو دەستی لێ بدە', en: 'Tap the moment it turns green' },
    category: 'duel',
    style: 'realtime',
    initialState: (players) => reactionInitial(players),
    Room: ReactionRaceRoom,
    summary: (s, me, locale) => result(T.reaction, '⚡', s, me, locale, reactionWinner(s)),
    winner: reactionWinner,
  },
  {
    type: 'game_2048',
    emoji: '🔢',
    title: T.g2048,
    blurb: { ckb: 'سێ خولەک، بەرزترین خاڵ دەبات', en: 'Three minutes, highest score wins' },
    category: 'puzzle',
    style: 'realtime',
    initialState: (players) => g2048Initial(players),
    Room: Game2048Room,
    summary: (s, me, locale) => {
      const g = s as G2048State;
      const base = result(T.g2048, '🔢', s, me, locale, g2048Winner(s));
      return g.phase === 'done' ? `${base} (${g.report[me]?.score ?? 0})` : base;
    },
    winner: g2048Winner,
    tally: (s) => s.scores,
  },
  {
    type: 'sudoku',
    emoji: '🧩',
    title: T.sudoku,
    blurb: { ckb: 'هەمان پەزڵ، یەکەم کەس تەواوی بکات دەبات', en: 'Same puzzle, first to solve it wins' },
    category: 'puzzle',
    style: 'realtime',
    initialState: (players) => sudokuInitial(players),
    Room: SudokuRoom,
    summary: (s, me, locale) => result(T.sudoku, '🧩', s, me, locale, sudokuWinner(s)),
    winner: sudokuWinner,
    tally: (s) => s.scores,
  },
];

export type { RpsState, MathState, TypingState, ReactionState, G2048State, SudokuState };
