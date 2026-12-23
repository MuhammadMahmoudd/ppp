import type { ComponentType } from 'react';
import type { GameDef, PackState } from '../../registry';
import type { RoomProps } from '../../rooms/types';
import { resultLine, type Winner } from './boardKit';
import { BattleshipRoom } from './BattleshipRoom';
import { bsInitial, type BattleshipState } from './battleshipLogic';
import { DotsRoom } from './DotsRoom';
import { dbInitial, type DotsState } from './dotsLogic';
import { GomokuRoom } from './GomokuRoom';
import { gmInitial, type GomokuState } from './gomokuLogic';
import { MemoryRoom } from './MemoryRoom';
import { mmInitial, type MemoryState } from './memoryLogic';
import { SnakesRoom } from './SnakesRoom';
import { slInitial, type SnakesState } from './snakesLogic';

/** The registry stores rooms for the generic PackState; each room only ever sees its own game's state. */
const asRoom = <S extends PackState>(c: ComponentType<RoomProps<S>>): GameDef['Room'] => c as unknown as GameDef['Room'];
const winnerOf = (s: PackState): Winner => ((s as { winner?: Winner }).winner ?? null);

function def(d: Omit<GameDef, 'summary' | 'winner' | 'tally'>): GameDef {
  return {
    ...d,
    summary: (s, me, locale) => resultLine(d.title, d.emoji, winnerOf(s), me, locale),
    winner: (s) => winnerOf(s),
    // Dots and Memory keep rounds apart from points; the others count rounds in scores
    tally: (s) => (s as { wins?: Record<string, number> }).wins ?? s.scores,
  };
}

/** Games of the board pack. */
export const boardDefs: GameDef[] = [
  def({
    type: 'battleship', emoji: '🚢', category: 'board', style: 'turns',
    title: { ckb: 'کەشتی تێکشکاندن', en: 'Battleship' },
    blurb: { ckb: 'کەشتییەکانت بشارەوە و ئەوی تر نوقم بکە', en: 'Hide your fleet and sink theirs' },
    initialState: (p, starter) => bsInitial(p, starter),
    Room: asRoom<BattleshipState>(BattleshipRoom),
  }),
  def({
    type: 'dots_boxes', emoji: '🔲', category: 'board', style: 'turns',
    title: { ckb: 'خاڵ و چوارگۆشە', en: 'Dots & Boxes' },
    blurb: { ckb: 'هێڵ بکێشە و چوارگۆشە کۆبکەرەوە', en: 'Draw lines, claim the most boxes' },
    initialState: (p, starter) => dbInitial(p, starter),
    Room: asRoom<DotsState>(DotsRoom),
  }),
  def({
    type: 'gomoku', emoji: '⚫', category: 'board', style: 'turns',
    title: { ckb: 'پێنج لە ڕیز', en: 'Gomoku' },
    blurb: { ckb: 'پێنج بەرد لە ڕیز دابنێ و ببەرەوە', en: 'Get five in a row to win' },
    initialState: (p, starter) => gmInitial(p, starter),
    Room: asRoom<GomokuState>(GomokuRoom),
  }),
  def({
    type: 'memory_match', emoji: '🃏', category: 'board', style: 'turns',
    title: { ckb: 'یاری بیرەوەری', en: 'Memory Match' },
    blurb: { ckb: 'کارتە وەک یەکەکان بدۆزەوە', en: 'Find the matching pairs' },
    initialState: (p, starter) => mmInitial(p, starter),
    Room: asRoom<MemoryState>(MemoryRoom),
  }),
  def({
    type: 'snakes_ladders', emoji: '🐍', category: 'board', style: 'turns',
    title: { ckb: 'مار و پەیژە', en: 'Snakes & Ladders' },
    blurb: { ckb: 'زار بهاوێژە و پێش ئەو بگەیتە ١٠٠', en: 'Roll the dice and race to 100' },
    initialState: (p, starter) => slInitial(p, starter),
    Room: asRoom<SnakesState>(SnakesRoom),
  }),
];
