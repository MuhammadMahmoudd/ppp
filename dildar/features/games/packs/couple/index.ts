import type { GameDef, PackState } from '../../registry';
import { localized } from '../../packText';
import { compatInitial, compatStats, compatWinner, type CompatState } from './compatLogic';
import { huntInitial, huntWinner, type HuntState } from './huntLogic';
import { sentenceInitial, sentenceWinner, type SentenceState } from './sentenceLogic';
import { storyInitial, storyWinner, type StoryState } from './storyLogic';
import { CompatQuizRoom } from './rooms/CompatQuizRoom';
import { FinishSentenceRoom } from './rooms/FinishSentenceRoom';
import { PhotoHuntRoom } from './rooms/PhotoHuntRoom';
import { StoryBuilderRoom } from './rooms/StoryBuilderRoom';

const mePart = (s: PackState, me: string) => `${s.scores[me] ?? 0}–${s.scores[s.players.a === me ? s.players.b : s.players.a] ?? 0}`;

const compat: GameDef = {
  type: 'compat_quiz',
  emoji: '🧩',
  title: { ckb: 'تاقیکردنەوەی گونجان', en: 'Compatibility Quiz' },
  blurb: { ckb: 'وەڵامی خۆت بدە و وەڵامی ئەویتر بخمێنە', en: 'Answer about yourself, guess your partner’s' },
  category: 'couple',
  style: 'simultaneous',
  initialState: (players) => compatInitial(players),
  Room: CompatQuizRoom,
  summary: (state, me, locale) => {
    const s = state as CompatState;
    const title = locale === 'en' ? 'Compatibility Quiz' : 'تاقیکردنەوەی گونجان';
    return s.phase === 'done' ? `${title} · ${compatStats(s).pct}%` : `${title} · ${mePart(s, me)}`;
  },
  winner: (state) => compatWinner(state as CompatState),
};

const sentence: GameDef = {
  type: 'finish_sentence',
  emoji: '✍️',
  title: { ckb: 'ڕستەکە تەواو بکە', en: 'Finish My Sentence' },
  blurb: { ckb: 'هەردووکمان ڕستەیەک تەواو دەکەین و پێکەوە دەیبینین', en: 'Both finish a sentence, then reveal together' },
  category: 'couple',
  style: 'simultaneous',
  initialState: (players) => sentenceInitial(players),
  Room: FinishSentenceRoom,
  summary: (state, me, locale) => {
    const s = state as SentenceState;
    const title = locale === 'en' ? 'Finish My Sentence' : 'ڕستەکە تەواو بکە';
    return `${title} · ${mePart(s, me)}`;
  },
  winner: (state) => sentenceWinner(state as SentenceState),
};

const story: GameDef = {
  type: 'story_builder',
  emoji: '📖',
  title: { ckb: 'چیرۆکسازی', en: 'Story Builder' },
  blurb: { ckb: 'بە نۆرە ڕستە زیاد دەکەین بۆ چیرۆکێکی هاوبەش', en: 'Take turns writing a story together' },
  category: 'couple',
  style: 'turns',
  initialState: (players, starter) => storyInitial(players, starter),
  Room: StoryBuilderRoom,
  summary: (state, _me, locale) => {
    const s = state as StoryState;
    const title = locale === 'en' ? 'Story Builder' : 'چیرۆکسازی';
    return `${title} · ${s.lines.length} ${locale === 'en' ? 'sentences' : 'ڕستە'}`;
  },
  winner: (state) => storyWinner(state as StoryState),
};

const hunt: GameDef = {
  type: 'photo_hunt',
  emoji: '📸',
  title: { ckb: 'ڕاوی وێنە', en: 'Photo Scavenger Hunt' },
  blurb: { ckb: 'لە ٣ خولەکدا وێنەی ئەو شتە بگرە کە دەخوازرێت', en: 'Snap the prompt in 3 minutes, vote on the best' },
  category: 'couple',
  style: 'simultaneous',
  initialState: (players) => huntInitial(players),
  Room: PhotoHuntRoom,
  summary: (state, me, locale) => {
    const s = state as HuntState;
    return `${localized({ ckb: 'ڕاوی وێنە', en: 'Photo Hunt' }, locale)} · ${mePart(s, me)}`;
  },
  winner: (state) => huntWinner(state as HuntState),
};

/** Games of the couple pack. */
export const coupleDefs: GameDef[] = [compat, sentence, story, hunt];
