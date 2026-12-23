import { computeStats, legacyCategory, outcomeFor, streaks, type GameRecord, type Outcome, type StatCategory } from '../features/games/stats';

const ME = 'me';
const THEM = 'them';
let n = 0;
const rec = (o: Outcome, p: Partial<GameRecord> = {}): GameRecord => ({
  id: `g${n++}`, type: 'tictactoe', cat: 'board', at: 1_000_000 + n * 1000, hour: 14, outcome: o, me: o === 'win' ? 1 : 0, them: o === 'loss' ? 1 : 0, ...p,
});
const earned = (s: ReturnType<typeof computeStats>, id: string) => s.trophies.find((t) => t.id === id)?.earned;

describe('outcomeFor', () => {
  it('uses the game winner rule when present', () => {
    expect(outcomeFor({ scores: { me: 0, them: 5 } }, ME, THEM, ME).outcome).toBe('win');
    expect(outcomeFor({ scores: { me: 9, them: 0 } }, ME, THEM, THEM).outcome).toBe('loss');
    expect(outcomeFor({ scores: { me: 9, them: 0 } }, ME, THEM, 'draw').outcome).toBe('draw');
  });
  it('falls back to the higher score, equal is a draw', () => {
    expect(outcomeFor({ scores: { me: 3, them: 1 } }, ME, THEM).outcome).toBe('win');
    expect(outcomeFor({ scores: { me: 1, them: 3 } }, ME, THEM, null).outcome).toBe('loss');
    expect(outcomeFor({ scores: { me: 2, them: 2 } }, ME, THEM).outcome).toBe('draw');
    expect(outcomeFor({}, ME, THEM)).toEqual({ outcome: 'draw', me: 0, them: 0 });
  });
});

describe('streaks', () => {
  it('counts current and best, loss resets, draw pauses', () => {
    expect(streaks(['win', 'win', 'loss', 'win'])).toEqual({ current: 1, best: 2 });
    expect(streaks(['win', 'draw', 'win'])).toEqual({ current: 2, best: 2 });
    expect(streaks([])).toEqual({ current: 0, best: 0 });
  });
});

describe('computeStats', () => {
  it('tallies overall and per game', () => {
    const s = computeStats([rec('win'), rec('loss'), rec('draw'), rec('win', { type: 'connect4' })]);
    expect(s.overall).toEqual({ played: 4, wins: 2, losses: 1, draws: 1 });
    expect(s.byGame.tictactoe.played).toBe(3);
    expect(s.favourite).toBe('tictactoe');
  });
  it('orders by time before streaking', () => {
    const s = computeStats([rec('win', { at: 3 }), rec('loss', { at: 2 }), rec('win', { at: 1 })]);
    expect(s.streak).toEqual({ current: 1, best: 1 });
  });
  it('awards first win, volume and streak trophies', () => {
    const none = computeStats([]);
    expect(none.trophies.every((t) => !t.earned)).toBe(true);
    const s = computeStats(Array.from({ length: 10 }, () => rec('win')));
    expect(earned(s, 'first_win')).toBe(true);
    expect(earned(s, 'games_10')).toBe(true);
    expect(earned(s, 'wins_10')).toBe(true);
    expect(earned(s, 'streak_5')).toBe(true);
    expect(earned(s, 'games_50')).toBe(false);
    expect(s.trophies.find((t) => t.id === 'games_50')?.progress).toBe(10);
  });
  it('variety and category trophies', () => {
    const cats: StatCategory[] = ['board', 'couple', 'duel', 'puzzle', 'arcade'];
    const s = computeStats(cats.map((cat, i) => rec('win', { type: `g${i}`, cat })));
    expect(earned(s, 'variety_5')).toBe(true);
    expect(earned(s, 'all_categories')).toBe(true);
    expect(earned(computeStats([rec('win'), rec('win', { type: 'x', cat: 'couple' })]), 'all_categories')).toBe(false);
  });
  it('night owl, comeback and perfect round', () => {
    expect(earned(computeStats([rec('draw', { hour: 1 })]), 'night_owl')).toBe(true);
    expect(earned(computeStats([rec('draw', { hour: 12 })]), 'night_owl')).toBe(false);
    expect(earned(computeStats([rec('loss', { at: 1 }), rec('win', { at: 2 })]), 'comeback')).toBe(true);
    expect(earned(computeStats([rec('loss', { at: 1, type: 'a' }), rec('win', { at: 2, type: 'b' })]), 'comeback')).toBe(false);
    expect(earned(computeStats([rec('win', { me: 5, them: 0 })]), 'perfect_round')).toBe(true);
    expect(earned(computeStats([rec('win', { me: 5, them: 1 })]), 'perfect_round')).toBe(false);
  });
  it('maps built-in games to categories', () => {
    expect(legacyCategory('connect4')).toBe('board');
    expect(legacyCategory('truth_dare')).toBe('couple');
  });
});

describe('rematches in one sitting', () => {
  it('uses the rounds won once more than one round was played', () => {
    const tally = { me: 3, them: 1 };
    // the last round went to them, but the evening went to me
    expect(outcomeFor({ scores: { me: 0, them: 2 } }, ME, THEM, THEM, tally).outcome).toBe('win');
    expect(outcomeFor({ scores: { me: 0, them: 2 } }, ME, THEM, THEM, { me: 0, them: 1 }).outcome).toBe('loss');
  });
});
