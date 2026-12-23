/**
 * Scoreboard, streaks and trophies. Pure functions only (no React, no network):
 * the loader in shell/useGameStats.ts decrypts finished sessions and feeds
 * GameRecords in here.
 */

export type Outcome = 'win' | 'loss' | 'draw';
export type StatCategory = 'board' | 'couple' | 'duel' | 'puzzle' | 'arcade';
export const STAT_CATEGORIES: StatCategory[] = ['board', 'couple', 'duel', 'puzzle', 'arcade'];

/** One finished game from my point of view. */
export type GameRecord = {
  id: string;
  type: string;
  cat: StatCategory;
  /** finish time, ms since epoch */
  at: number;
  /** local hour of day (0–23) when it finished */
  hour: number;
  outcome: Outcome;
  me: number;
  them: number;
};

export type Tally = { played: number; wins: number; losses: number; draws: number };

export type TrophyId =
  | 'first_win' | 'games_10' | 'games_50' | 'games_100' | 'streak_3' | 'streak_5' | 'wins_10'
  | 'variety_5' | 'all_categories' | 'night_owl' | 'comeback' | 'perfect_round';

export const TROPHY_IDS: TrophyId[] = [
  'first_win', 'games_10', 'games_50', 'games_100', 'streak_3', 'streak_5', 'wins_10',
  'variety_5', 'all_categories', 'night_owl', 'comeback', 'perfect_round',
];

export const TROPHY_EMOJI: Record<TrophyId, string> = {
  first_win: '🥇', games_10: '🎯', games_50: '🏅', games_100: '💞', streak_3: '🔥', streak_5: '⚡', wins_10: '🏆',
  variety_5: '🎲', all_categories: '🧭', night_owl: '🦉', comeback: '💪', perfect_round: '✨',
};

export type Trophy = { id: TrophyId; emoji: string; progress: number; target: number; earned: boolean };

export type Stats = {
  overall: Tally;
  byGame: Record<string, Tally>;
  streak: { current: number; best: number };
  favourite: string | null;
  trophies: Trophy[];
};

const LEGACY_CATEGORY: Record<string, StatCategory> = {
  tictactoe: 'board', connect4: 'board', draw_guess: 'arcade',
};

/** Category of a built-in game (pack games bring their own in the registry). */
export const legacyCategory = (type: string): StatCategory => LEGACY_CATEGORY[type] ?? 'couple';

type ScoreState = { scores?: Record<string, number> };

/**
 * Who won? `defWinner` is the registry's winner(state) result (uid, 'draw', or
 * null/undefined when the game has no rule or is undecided): then the higher
 * entry in state.scores decides, equal = draw.
 */
export function outcomeFor(
  state: ScoreState,
  me: string,
  partner: string,
  defWinner?: string | 'draw' | null,
  /** rounds won in this session; decides once more than one round was played */
  tally?: Record<string, number>,
): { outcome: Outcome; me: number; them: number } {
  const rm = tally?.[me] ?? 0;
  const rt = tally?.[partner] ?? 0;
  if (rm + rt > 1) return { outcome: rm > rt ? 'win' : rm < rt ? 'loss' : 'draw', me: rm, them: rt };
  const mine = state.scores?.[me] ?? 0;
  const theirs = state.scores?.[partner] ?? 0;
  let outcome: Outcome;
  if (defWinner === 'draw') outcome = 'draw';
  else if (defWinner === me) outcome = 'win';
  else if (defWinner) outcome = 'loss';
  else outcome = mine > theirs ? 'win' : mine < theirs ? 'loss' : 'draw';
  return { outcome, me: mine, them: theirs };
}

const empty = (): Tally => ({ played: 0, wins: 0, losses: 0, draws: 0 });
function add(t: Tally, o: Outcome): void {
  t.played++;
  if (o === 'win') t.wins++;
  else if (o === 'loss') t.losses++;
  else t.draws++;
}

/** Wins in a row; a loss resets it, a draw leaves it as it was. */
export function streaks(outcomes: Outcome[]): { current: number; best: number } {
  let cur = 0;
  let best = 0;
  for (const o of outcomes) {
    if (o === 'win') best = Math.max(best, ++cur);
    else if (o === 'loss') cur = 0;
  }
  return { current: cur, best };
}

const trophy = (id: TrophyId, progress: number, target: number): Trophy => ({
  id, emoji: TROPHY_EMOJI[id], progress: Math.min(progress, target), target, earned: progress >= target,
});

export function computeStats(records: GameRecord[]): Stats {
  const list = [...records].sort((a, b) => a.at - b.at);
  const overall = empty();
  const byGame: Record<string, Tally> = {};
  const winGames = new Set<string>();
  const cats = new Set<StatCategory>();
  const lastByType = new Map<string, Outcome>();
  let nightOwl = false;
  let comeback = false;
  let perfect = false;

  for (const r of list) {
    add(overall, r.outcome);
    add((byGame[r.type] ??= empty()), r.outcome);
    cats.add(r.cat);
    if (r.hour < 5) nightOwl = true;
    if (r.outcome === 'win') {
      winGames.add(r.type);
      if (lastByType.get(r.type) === 'loss') comeback = true;
      if (r.them === 0 && r.me >= 3) perfect = true;
    }
    lastByType.set(r.type, r.outcome);
  }

  const streak = streaks(list.map((r) => r.outcome));
  let favourite: string | null = null;
  let top = 0;
  for (const [type, t] of Object.entries(byGame)) {
    if (t.played > top) {
      top = t.played;
      favourite = type;
    }
  }

  return {
    overall,
    byGame,
    streak,
    favourite,
    trophies: [
      trophy('first_win', overall.wins, 1),
      trophy('games_10', overall.played, 10),
      trophy('games_50', overall.played, 50),
      trophy('games_100', overall.played, 100),
      trophy('streak_3', streak.best, 3),
      trophy('streak_5', streak.best, 5),
      trophy('wins_10', overall.wins, 10),
      trophy('variety_5', winGames.size, 5),
      trophy('all_categories', cats.size, STAT_CATEGORIES.length),
      trophy('night_owl', nightOwl ? 1 : 0, 1),
      trophy('comeback', comeback ? 1 : 0, 1),
      trophy('perfect_round', perfect ? 1 : 0, 1),
    ],
  };
}
