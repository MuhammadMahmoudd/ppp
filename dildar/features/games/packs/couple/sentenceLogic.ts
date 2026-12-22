/** Finish My Sentence rules (pure, no React). */
import { verifyCommit, commit } from '@/lib/crypto';
import type { Players, Rng } from '../../logic';
import { addScore, baseState, bump } from '../../packKit';
import type { PackState } from '../../registry';
import { STARTERS_FLIRTY, STARTERS_SWEET } from './sentenceBank';

export const SENTENCE_MAX = 140;
export const REACTIONS = ['❤️', '😂', '🔥'] as const;
export type SentenceMode = 'sweet' | 'mixed';
export type SentenceReveal = { text: string; salt: string; ok: boolean };
export type SentenceState = PackState & {
  game: 'finish_sentence';
  mode: SentenceMode;
  /** current starter id; null in the lobby */
  sid: string | null;
  used: string[];
  commits: Record<string, string>;
  reveals: Record<string, SentenceReveal>;
  /** reaction each player gave to the OTHER player's answer */
  reactions: Record<string, string>;
};

const isMember = (s: PackState, uid: string) => s.players.a === uid || s.players.b === uid;
const other = (p: Players, uid: string) => (p.a === uid ? p.b : p.a);

export function sentenceInitial(players: Players): SentenceState {
  return { ...baseState('finish_sentence', players), mode: 'sweet', sid: null, used: [], commits: {}, reveals: {}, reactions: {} };
}

export const cleanSentence = (t: string): string => t.replace(/\s+/g, ' ').trim().slice(0, SENTENCE_MAX);
export const sentenceCommitValue = (sid: string, text: string) => `${sid}:${text}`;
export const sentenceMakeCommit = (sid: string, text: string, salt: string) => commit(sentenceCommitValue(sid, text), salt);

export function sentencePool(mode: SentenceMode, spicyActive: boolean): string[] {
  const ids = STARTERS_SWEET.map((s) => s.id);
  return mode === 'mixed' && spicyActive ? [...ids, ...STARTERS_FLIRTY.map((s) => s.id)] : ids;
}

export const sentenceBothCommitted = (s: SentenceState): boolean => !!s.commits[s.players.a] && !!s.commits[s.players.b];
export const sentenceBothRevealed = (s: SentenceState): boolean => !!s.reveals[s.players.a] && !!s.reveals[s.players.b];

/** Draws a starter. `expectRound` makes a stale/duplicate tap a no-op. Allowed when idle, finished, or `force` (skip). */
export function sentenceDraw(s: SentenceState, pool: string[], mode: SentenceMode, rng: Rng, expectRound: number, force = false): SentenceState {
  if (s.round !== expectRound || pool.length === 0) return s;
  if (s.sid && !sentenceBothRevealed(s) && !force) return s;
  let fresh = pool.filter((id) => !s.used.includes(id));
  let used = s.used;
  if (fresh.length === 0) {
    fresh = pool;
    used = [];
  }
  const sid = fresh[rng(fresh.length)];
  return bump(s, { mode, sid, used: [...used, sid], round: s.sid ? s.round + 1 : s.round, commits: {}, reveals: {}, reactions: {} });
}

export function sentenceCommit(s: SentenceState, actor: string, commitment: string, expectRound: number): SentenceState {
  if (!s.sid || !isMember(s, actor) || s.round !== expectRound || s.commits[actor]) return s;
  return bump(s, { commits: { ...s.commits, [actor]: commitment } });
}

export function sentenceReveal(s: SentenceState, actor: string, text: string, salt: string, expectRound: number): SentenceState {
  if (!s.sid || !isMember(s, actor) || s.round !== expectRound || !sentenceBothCommitted(s) || s.reveals[actor]) return s;
  const clean = cleanSentence(text);
  const ok = clean.length > 0 && verifyCommit(sentenceCommitValue(s.sid, text), salt, s.commits[actor]);
  return bump(s, { reveals: { ...s.reveals, [actor]: ok ? { text, salt, ok } : { text: '', salt: '', ok: false } } });
}

/** A reaction to the partner's answer. The first reaction gives the partner a point. */
export function sentenceReact(s: SentenceState, actor: string, emoji: string, expectRound: number): SentenceState {
  if (!isMember(s, actor) || s.round !== expectRound || !sentenceBothRevealed(s)) return s;
  if (!(REACTIONS as readonly string[]).includes(emoji)) return s;
  if (!s.reveals[other(s.players, actor)]?.ok) return s;
  const first = !s.reactions[actor];
  return bump(s, { reactions: { ...s.reactions, [actor]: emoji }, scores: first ? addScore(s.scores, other(s.players, actor)) : s.scores });
}

export function sentenceWinner(s: SentenceState): string | 'draw' | null {
  const a = s.scores[s.players.a] ?? 0;
  const b = s.scores[s.players.b] ?? 0;
  if (a + b === 0) return null;
  return a === b ? 'draw' : a > b ? s.players.a : s.players.b;
}
