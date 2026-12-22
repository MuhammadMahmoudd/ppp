/**
 * Air hockey persisted state. Only phase, score and winner go through the
 * (encrypted, versioned) game state — the 60 Hz action runs over the live
 * channel. The HOST is the player who opened the game (`initialState`'s
 * `starter`): their phone is the authoritative simulation.
 */
import type { Players } from '../../logic';
import { baseState, bump, otherOf } from '../../packKit';
import type { PackState } from '../../registry';
import { WIN_SCORE } from './airHockeyPhysics';

export type HockeyState = PackState & {
  game: 'air_hockey';
  host: string;
  phase: 'playing' | 'over';
  winner: string | null;
};

export function hockeyInitial(players: Players, starter: string): HockeyState {
  const host = starter === players.a || starter === players.b ? starter : players.a;
  return { ...baseState('air_hockey', players), host, phase: 'playing', winner: null };
}

export const hockeyHost = (s: HockeyState): string => s.host;
export const hockeyGuest = (s: HockeyState): string => otherOf(s.players, s.host);
export const hockeyScores = (s: HockeyState): { host: number; guest: number } => ({
  host: s.scores[s.host] ?? 0,
  guest: s.scores[hockeyGuest(s)] ?? 0,
});

/**
 * Host reports the running score. Idempotent and monotonic: stale or duplicate
 * reports (a replayed mutator, a retried write) never move the score backwards
 * and never touch a finished game or another round.
 */
export function hockeySync(s: HockeyState, by: string, round: number, host: number, guest: number): HockeyState {
  if (by !== s.host || s.phase !== 'playing' || s.round !== round) return s;
  const cur = hockeyScores(s);
  const h = Math.min(WIN_SCORE, Math.max(0, Math.floor(host)));
  const g = Math.min(WIN_SCORE, Math.max(0, Math.floor(guest)));
  if (h < cur.host || g < cur.guest || h + g <= cur.host + cur.guest) return s;
  const scores = { ...s.scores, [s.host]: h, [hockeyGuest(s)]: g };
  const done = h >= WIN_SCORE || g >= WIN_SCORE;
  return bump(s, { scores, phase: done ? 'over' : 'playing', winner: done ? (h > g ? s.host : hockeyGuest(s)) : null });
}

/** Either player can start a rematch once the game is over. The host role stays with the opener. */
export function hockeyRematch(s: HockeyState, round: number): HockeyState {
  if (s.phase !== 'over' || s.round !== round) return s;
  return bump(s, { scores: { [s.players.a]: 0, [s.players.b]: 0 }, phase: 'playing', winner: null, round: s.round + 1 });
}

export function hockeyWinner(s: HockeyState): string | 'draw' | null {
  return s.phase === 'over' ? s.winner : null;
}
