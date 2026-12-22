/** Story Builder rules (pure, no React). */
import type { Players } from '../../logic';
import { baseState, bump, rng as defaultRng } from '../../packKit';
import type { PackState } from '../../registry';
import { OPENINGS, openingById } from './storyBank';

export const STORY_MAX_CHARS = 140;
export const STORY_MIN_LINES = 6;
export const STORY_MAX_LINES = 60;

export type StoryLine = { by: string; text: string };
export type StoryState = PackState & {
  game: 'story_builder';
  opening: string;
  turn: string;
  lines: StoryLine[];
  phase: 'play' | 'done';
};

const isMember = (s: PackState, uid: string) => s.players.a === uid || s.players.b === uid;
const other = (p: Players, uid: string) => (p.a === uid ? p.b : p.a);

export function storyInitial(players: Players, starter: string, rng: (n: number) => number = defaultRng): StoryState {
  return { ...baseState('story_builder', players), opening: OPENINGS[rng(OPENINGS.length)].id, turn: starter === players.b ? players.b : players.a, lines: [], phase: 'play' };
}

export const cleanStoryLine = (t: string): string => t.replace(/\s+/g, ' ').trim().slice(0, STORY_MAX_CHARS);

export const storyCanEnd = (s: StoryState): boolean => s.phase === 'play' && s.lines.length >= STORY_MIN_LINES;

/** Adds a sentence. Only the player whose turn it is; anything else is a no-op (also if replayed after the turn moved). */
export function storyAdd(s: StoryState, actor: string, text: string): StoryState {
  if (s.phase !== 'play' || !isMember(s, actor) || s.turn !== actor) return s;
  const clean = cleanStoryLine(text);
  if (!clean) return s;
  const lines = [...s.lines, { by: actor, text: clean }];
  const full = lines.length >= STORY_MAX_LINES;
  return bump(s, { lines, turn: other(s.players, actor), round: lines.length + 1, phase: full ? 'done' : 'play' });
}

/** Either player can close the story once it has enough sentences. */
export function storyEnd(s: StoryState, actor: string): StoryState {
  if (!isMember(s, actor) || !storyCanEnd(s)) return s;
  return bump(s, { phase: 'done' });
}

export const storyOpeningText = (s: StoryState, locale: 'ckb' | 'en'): string => openingById(s.opening)?.text[locale] ?? '';

/** The whole story as plain text (opening + sentences), for copying. */
export function storyToText(s: StoryState, locale: 'ckb' | 'en'): string {
  return [storyOpeningText(s, locale), ...s.lines.map((l) => l.text)].filter(Boolean).join(' ');
}

export const storyWinner = (s: StoryState): 'draw' | null => (s.phase === 'done' ? 'draw' : null);
