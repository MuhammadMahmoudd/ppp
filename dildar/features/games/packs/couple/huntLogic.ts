/** Photo Scavenger Hunt rules (pure, no React). */
import { commit, verifyCommit } from '@/lib/crypto';
import type { Players, Rng } from '../../logic';
import { addScore, baseState, bump } from '../../packKit';
import type { PackState } from '../../registry';
import { HUNT_PROMPTS } from './huntBank';

export const HUNT_SECONDS = 180;
/** Time allowed to finish an upload that started before the timer ended. */
export const HUNT_GRACE_MS = 20_000;

export type HuntReveal = { path: string; nonce: string; salt: string; ok: boolean };
export type HuntState = PackState & {
  game: 'photo_hunt';
  prompt: string | null;
  /** absolute ISO time the round ends */
  endsAt: string | null;
  used: string[];
  commits: Record<string, string>;
  reveals: Record<string, HuntReveal>;
  /** who each player 👍'd (uid of the photo's owner) */
  votes: Record<string, string>;
};
export type HuntStage = 'lobby' | 'shoot' | 'reveal';

const isMember = (s: PackState, uid: string) => s.players.a === uid || s.players.b === uid;
const other = (p: Players, uid: string) => (p.a === uid ? p.b : p.a);

export function huntInitial(players: Players): HuntState {
  return { ...baseState('photo_hunt', players), prompt: null, endsAt: null, used: [], commits: {}, reveals: {}, votes: {} };
}

export const huntCommitValue = (promptId: string, path: string, nonce: string) => `${promptId}|${path}|${nonce}`;
export const huntMakeCommit = (promptId: string, path: string, nonce: string, salt: string) => commit(huntCommitValue(promptId, path, nonce), salt);

export const huntEndsMs = (s: HuntState): number => (s.endsAt ? Date.parse(s.endsAt) : NaN);
export const huntRemainingSec = (s: HuntState, nowMs: number): number => {
  const e = huntEndsMs(s);
  return Number.isFinite(e) ? Math.max(0, Math.ceil((e - nowMs) / 1000)) : 0;
};
export const huntExpired = (s: HuntState, nowMs: number): boolean => {
  const e = huntEndsMs(s);
  return !Number.isFinite(e) || nowMs >= e;
};
export const huntBothCommitted = (s: HuntState): boolean => !!s.commits[s.players.a] && !!s.commits[s.players.b];

export function huntStage(s: HuntState, nowMs: number): HuntStage {
  if (!s.prompt) return 'lobby';
  return huntBothCommitted(s) || huntExpired(s, nowMs) ? 'reveal' : 'shoot';
}

/** Starts a round (first or next). `expectRound` makes a duplicate tap a no-op. `force` skips an unfinished round. */
export function huntStart(s: HuntState, rng: Rng, nowMs: number, expectRound: number, force = false): HuntState {
  if (s.round !== expectRound) return s;
  if (s.prompt && !force && huntStage(s, nowMs) !== 'reveal') return s;
  let fresh = HUNT_PROMPTS.map((p) => p.id).filter((id) => !s.used.includes(id));
  let used = s.used;
  if (fresh.length === 0) {
    fresh = HUNT_PROMPTS.map((p) => p.id);
    used = [];
  }
  const prompt = fresh[rng(fresh.length)];
  return bump(s, { prompt, used: [...used, prompt], endsAt: new Date(nowMs + HUNT_SECONDS * 1000).toISOString(), round: s.prompt ? s.round + 1 : s.round, commits: {}, reveals: {}, votes: {} });
}

/** Records that I submitted a photo (hash only). Too late after the timer plus grace. */
export function huntCommit(s: HuntState, actor: string, commitment: string, nowMs: number, expectRound: number): HuntState {
  if (!s.prompt || !isMember(s, actor) || s.round !== expectRound || s.commits[actor]) return s;
  if (nowMs > huntEndsMs(s) + HUNT_GRACE_MS) return s;
  return bump(s, { commits: { ...s.commits, [actor]: commitment } });
}

/** Opens my photo once both submitted, or the time is over. Verifies against my commitment. */
export function huntReveal(s: HuntState, actor: string, path: string, nonce: string, salt: string, nowMs: number, expectRound: number): HuntState {
  if (!s.prompt || !isMember(s, actor) || s.round !== expectRound || !s.commits[actor] || s.reveals[actor]) return s;
  if (huntStage(s, nowMs) !== 'reveal') return s;
  const ok = !!path && !!nonce && verifyCommit(huntCommitValue(s.prompt, path, nonce), salt, s.commits[actor]);
  return bump(s, { reveals: { ...s.reveals, [actor]: ok ? { path, nonce, salt, ok } : { path: '', nonce: '', salt: '', ok: false } } });
}

/** 👍 for one of the photos. One vote per player; the photo's owner gets a point. */
export function huntVote(s: HuntState, actor: string, forUid: string, expectRound: number): HuntState {
  if (!s.prompt || !isMember(s, actor) || !isMember(s, forUid) || s.round !== expectRound || s.votes[actor]) return s;
  if (!s.reveals[forUid]?.ok) return s;
  return bump(s, { votes: { ...s.votes, [actor]: forUid }, scores: addScore(s.scores, forUid, 1) });
}

/** Photos that can be shown (valid reveals). */
export const huntShown = (s: HuntState): string[] => [s.players.a, s.players.b].filter((u) => s.reveals[u]?.ok);
/** I can vote only when at least one photo is valid and I have not voted. */
export const huntCanVote = (s: HuntState, uid: string): boolean => huntShown(s).length > 0 && !s.votes[uid];
/** Waiting for the partner's photo to open (committed but not yet revealed)? */
export const huntWaitingReveal = (s: HuntState, uid: string): boolean => !!s.commits[uid] && !s.reveals[uid];

export function huntWinner(s: HuntState): string | 'draw' | null {
  const a = s.scores[s.players.a] ?? 0;
  const b = s.scores[s.players.b] ?? 0;
  if (a + b === 0) return null;
  return a === b ? 'draw' : a > b ? s.players.a : s.players.b;
}
