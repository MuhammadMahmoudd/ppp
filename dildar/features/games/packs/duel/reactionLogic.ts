/** Reaction Race rules. Pure, no React. */
import { baseState, type Players } from '../../packKit';
import type { PackState } from '../../registry';

export const REACTION_BEST_OF = 5;
export const REACTION_LEAD_MIN_MS = 3000;
export const REACTION_LEAD_SPAN_MS = 4000;
/** nobody tapped this long after green → counts as a miss */
export const REACTION_MISS_MS = 3000;

/** early = tapped before green; ms = reaction time measured on that phone; miss = never tapped. */
export type ReactionEntry = { early: true } | { ms: number } | { miss: true };
export type ReactionRound = { entries: Record<string, ReactionEntry>; winner: string | 'draw' };

export type ReactionState = PackState & {
  game: 'reaction_race';
  phase: 'setup' | 'ready' | 'live' | 'done';
  /** absolute ISO time the screen turns green */
  goAt: string;
  entries: Record<string, ReactionEntry>;
  history: ReactionRound[];
};

export const reactionInitial = (players: Players): ReactionState => ({
  ...baseState('reaction_race', players),
  game: 'reaction_race',
  phase: 'setup',
  goAt: new Date(0).toISOString(),
  entries: {},
  history: [],
});

export const reactionNeed = (): number => Math.floor(REACTION_BEST_OF / 2) + 1;

/** Delay between "start" and green, decided by the starter. rand01 ∈ [0,1). */
export const goDelayMs = (rand01: number): number => REACTION_LEAD_MIN_MS + Math.floor(rand01 * REACTION_LEAD_SPAN_MS);

export function reactionBegin(s: ReactionState, nowMs: number, rand01: number): ReactionState {
  if (s.phase !== 'setup' && s.phase !== 'ready') return s;
  return { ...s, phase: 'live', goAt: new Date(nowMs + goDelayMs(rand01)).toISOString(), entries: {}, updatedAt: new Date(nowMs).toISOString() };
}

const isEarly = (e: ReactionEntry | undefined): boolean => !!e && 'early' in e;
const msOf = (e: ReactionEntry | undefined): number | null => (e && 'ms' in e ? e.ms : null);

/** Winner of one round from both entries (an early tap loses straight away). */
export function roundWinner(players: Players, entries: Record<string, ReactionEntry>): string | 'draw' | null {
  const { a, b } = players;
  const ea = entries[a];
  const eb = entries[b];
  if (isEarly(ea) && isEarly(eb)) return 'draw';
  if (isEarly(ea)) return b;
  if (isEarly(eb)) return a;
  if (!ea || !eb) return null;
  const ma = msOf(ea);
  const mb = msOf(eb);
  if (ma === null && mb === null) return 'draw';
  if (ma === null) return b;
  if (mb === null) return a;
  return ma === mb ? 'draw' : ma < mb ? a : b;
}

/** Report this phone's result for round `round`. Replay-safe: stale rounds are ignored. */
export function reactionReport(s: ReactionState, uid: string, round: number, e: ReactionEntry): ReactionState {
  if (s.phase !== 'live' || s.round !== round || s.entries[uid] || (uid !== s.players.a && uid !== s.players.b)) return s;
  const entries = { ...s.entries, [uid]: e };
  const w = roundWinner(s.players, entries);
  // an early tap decides at once: the partner does not need to react any more
  const early = Object.values(entries).some((x) => 'early' in x);
  if (w === null && !early) return { ...s, entries, updatedAt: new Date().toISOString() };
  const winner = w ?? otherOfUid(s.players, uid);
  const scores = winner === 'draw' ? s.scores : { ...s.scores, [winner]: (s.scores[winner] ?? 0) + 1 };
  const done = Object.values(scores).some((n) => n >= reactionNeed());
  return {
    ...s,
    scores,
    entries,
    history: [...s.history, { entries, winner }],
    round: s.round + 1,
    phase: done ? 'done' : 'ready',
    updatedAt: new Date().toISOString(),
  };
}

const otherOfUid = (p: Players, uid: string): string => (p.a === uid ? p.b : p.a);

/** Back to the lobby with a fresh score. */
export const reactionRematch = (s: ReactionState): ReactionState => reactionInitial(s.players);

export function reactionLeader(s: ReactionState): string | 'draw' {
  const a = s.scores[s.players.a] ?? 0;
  const b = s.scores[s.players.b] ?? 0;
  return a === b ? 'draw' : a > b ? s.players.a : s.players.b;
}
export const reactionWinner = (s: PackState): string | 'draw' | null => ((s as ReactionState).phase === 'done' ? reactionLeader(s as ReactionState) : null);

/** The last finished round (to show both times). */
export const lastRound = (s: ReactionState): ReactionRound | null => s.history[s.history.length - 1] ?? null;
