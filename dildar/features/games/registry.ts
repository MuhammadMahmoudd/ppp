/**
 * Game registry: how a game group ("pack") plugs into the app without editing
 * shared files. A pack lives in features/games/packs/<pack>/ and exports
 * `defs: GameDef[]` from its index.ts. The registry gives the games home, the
 * room screen, invites and chat cards everything they need (title, emoji,
 * starting state, room component, result summary).
 *
 * Rules for pack code:
 *  • state is plain JSON; every action is (state, actor, …) → new state; the
 *    acting phone decides any randomness and ships it in the state
 *  • secrets (hidden boards, secret words) use commit → reveal (lib/crypto commit/verifyCommit)
 *  • pack text lives in the pack (usePackText) in Sorani + English
 */
import type { ComponentType } from 'react';
import type { GameType } from '@/lib/database.types';
import type { Locale } from '@/lib/settings';
import { localized, type Localized } from './packText';
import type { RoomProps } from './rooms/types';
import type { Players } from './logic';
import { boardDefs } from './packs/board';
import { coupleDefs } from './packs/couple';
import { duelDefs } from './packs/duel';
import { arcadeDefs } from './packs/arcade';

export const PACK_GAME_TYPES = [
  'battleship', 'dots_boxes', 'gomoku', 'memory_match', 'snakes_ladders',
  'compat_quiz', 'finish_sentence', 'story_builder', 'photo_hunt',
  'rps', 'math_race', 'typing_race', 'reaction_race', 'game_2048', 'sudoku',
  'air_hockey', 'flick_soccer',
] as const satisfies readonly GameType[];
export type PackGameType = (typeof PACK_GAME_TYPES)[number];

/** Every pack game stores at least this; add your own fields freely. */
export type PackState = {
  v: 1;
  game: PackGameType;
  players: Players;
  scores: Record<string, number>;
  round: number;
  updatedAt: string;
  [field: string]: unknown;
};

export type { Localized };
export { localized, usePackText, tpl } from './packText';
export type GameCategory = 'board' | 'couple' | 'duel' | 'puzzle' | 'arcade';

export type GameDef = {
  type: PackGameType;
  emoji: string;
  title: Localized;
  /** one short line shown on the game card */
  blurb: Localized;
  category: GameCategory;
  /** shown on the card: 'turns' (take turns), 'simultaneous' (both at once), 'realtime' (live action) */
  style: 'turns' | 'simultaneous' | 'realtime';
  spicy?: boolean;
  /** starting state; `starter` is the player who opened the game */
  initialState: (players: Players, starter: string) => PackState;
  Room: ComponentType<RoomProps<PackState>>;
  /** result text for the chat card; default: "<title> · me–them" */
  summary?: (state: PackState, me: string, locale: Locale) => string;
  /** uid of the winner, 'draw', or null while undecided. Feeds the scoreboard and trophies. */
  winner?: (state: PackState) => string | 'draw' | null;
  /** rounds won per player, for games that play several rounds in one session */
  tally?: (state: PackState) => Record<string, number> | undefined;
};

export const PACK_DEFS: GameDef[] = [...boardDefs, ...coupleDefs, ...duelDefs, ...arcadeDefs];
const BY_TYPE = new Map<string, GameDef>(PACK_DEFS.map((d) => [d.type, d]));

export const isPackGame = (t: string): t is PackGameType => BY_TYPE.has(t);
export const packDef = (t: string): GameDef | undefined => BY_TYPE.get(t);

// ─── lookups that work for built-in games and pack games ──────────────────
type LegacyStrings = { games: { names: Record<string, string>; descs: Record<string, string> } };

/** Display name of any game (built-in games come from i18n, pack games from their def). */
export function gameTitle(type: GameType, s: LegacyStrings, locale: Locale): string {
  const d = packDef(type);
  return d ? localized(d.title, locale) : s.games.names[type] ?? type;
}
export function gameBlurb(type: GameType, s: LegacyStrings, locale: Locale): string {
  const d = packDef(type);
  return d ? localized(d.blurb, locale) : s.games.descs[type] ?? '';
}

export function gameEmoji(type: GameType, legacy: Record<string, string>): string {
  return packDef(type)?.emoji ?? legacy[type] ?? '🎮';
}
