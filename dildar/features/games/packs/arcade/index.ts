import type { Locale } from '@/lib/settings';
import { localized } from '../../packText';
import { otherOf } from '../../packKit';
import type { GameDef, PackState } from '../../registry';
import { AirHockeyRoom } from './AirHockeyRoom';
import { FlickSoccerRoom } from './FlickSoccerRoom';
import { hockeyInitial, hockeyWinner, type HockeyState } from './airHockeyLogic';
import { flickInitial, flickWinner, type FlickState } from './flickLogic';

const score = (s: PackState, me: string): string => `${s.scores[me] ?? 0}–${s.scores[otherOf(s.players, me)] ?? 0}`;

const airHockey: GameDef = {
  type: 'air_hockey',
  emoji: '🏒',
  title: { ckb: 'هۆکی هەوایی', en: 'Air Hockey' },
  blurb: { ckb: 'یاریی ڕاستەوخۆ — یەکەم کەس بگاتە ٧ گۆڵ دەباتەوە', en: 'Live action — first to 7 goals wins' },
  category: 'arcade',
  style: 'realtime',
  initialState: (players, starter) => hockeyInitial(players, starter),
  Room: AirHockeyRoom,
  summary: (state, me, locale: Locale) => {
    const w = hockeyWinner(state as HockeyState);
    const title = localized({ ckb: 'هۆکی هەوایی', en: 'Air Hockey' }, locale);
    const tail = w === me ? (locale === 'en' ? ' · you won 🏆' : ' · تۆ بردتەوە 🏆') : '';
    return `${title} · ${score(state, me)}${tail}`;
  },
  winner: (state) => hockeyWinner(state as HockeyState),
};

const flickSoccer: GameDef = {
  type: 'flick_soccer',
  emoji: '⚽',
  title: { ckb: 'تۆپی پەنجە', en: 'Flick Soccer' },
  blurb: { ckb: 'پێنالتی — پەنجەت بکێشە بۆ تۆپەکە، دەروازەوان نهێنی هەڵدەبژێرێت', en: 'Penalty shootout — flick the ball, the keeper dives in secret' },
  category: 'arcade',
  style: 'turns',
  initialState: (players, starter) => flickInitial(players, starter),
  Room: FlickSoccerRoom,
  summary: (state, me, locale: Locale) => {
    const w = flickWinner(state as FlickState);
    const title = localized({ ckb: 'تۆپی پەنجە', en: 'Flick Soccer' }, locale);
    const tail = w === me ? (locale === 'en' ? ' · you won 🏆' : ' · تۆ بردتەوە 🏆') : '';
    return `${title} · ${score(state, me)}${tail}`;
  },
  winner: (state) => flickWinner(state as FlickState),
};

/** Games of the arcade pack. */
export const arcadeDefs: GameDef[] = [airHockey, flickSoccer];
