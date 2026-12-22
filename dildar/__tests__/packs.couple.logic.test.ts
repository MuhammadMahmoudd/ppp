import {
  compatDeal, compatInitial, compatMakeCommit, compatCommit, compatReveal, compatNext, compatStart, compatStats, compatVerdict, compatWinner,
  compatResolved, COMPAT_TOTAL, type CompatState,
} from '../features/games/packs/couple/compatLogic';
import { quizById, QUIZ_FLIRTY } from '../features/games/packs/couple/quizBank';
import {
  REACTIONS, sentenceCommit, sentenceDraw, sentenceInitial, sentenceMakeCommit, sentencePool, sentenceReact, sentenceReveal, sentenceWinner,
  SENTENCE_MAX, cleanSentence, type SentenceState,
} from '../features/games/packs/couple/sentenceLogic';
import {
  storyAdd, storyCanEnd, storyEnd, storyInitial, storyToText, STORY_MAX_CHARS, STORY_MAX_LINES, STORY_MIN_LINES, type StoryState,
} from '../features/games/packs/couple/storyLogic';
import {
  huntCommit, huntInitial, huntMakeCommit, huntRemainingSec, huntReveal, huntStage, huntStart, huntVote, huntWinner, HUNT_GRACE_MS, HUNT_SECONDS, type HuntState,
} from '../features/games/packs/couple/huntLogic';

const P = { a: 'A', b: 'B' };
const seq = (...v: number[]) => { let i = 0; return (n: number) => v[i++ % v.length] % n; };
const lcg = () => { let x = 7; return (n: number) => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x % n; }; };

describe('compat quiz', () => {
  const started = (): CompatState => compatStart(compatInitial(P), 'sweet', compatDeal('sweet', COMPAT_TOTAL, lcg()));
  const lock = (s: CompatState, who: string, own: number, guess: number, salt: string) =>
    compatCommit(s, who, compatMakeCommit(s.qs[s.round - 1], own, guess, salt), s.round);

  it('deals 10 unique questions; flirty only in mixed', () => {
    const sweet = compatDeal('sweet', 10, lcg());
    expect(sweet).toHaveLength(10);
    expect(new Set(sweet).size).toBe(10);
    expect(sweet.every((id) => !quizById(id)?.flirty)).toBe(true);
    const mixed = compatDeal('mixed', 10, lcg());
    expect(new Set(mixed).size).toBe(10);
    expect(mixed.filter((id) => quizById(id)?.flirty).length).toBe(4);
    expect(QUIZ_FLIRTY.length).toBeGreaterThan(4);
  });

  it('state is plain JSON and keeps no unrevealed answer', () => {
    let s = started();
    s = lock(s, 'A', 1, 2, 'sa');
    const json = JSON.stringify(s);
    expect(JSON.parse(json)).toEqual(s);
    expect(s.reveals).toEqual({});
    expect(Object.values(s.commits)[0]).toMatch(/^[0-9a-f]+$/);
  });

  it('commit → reveal → scoring', () => {
    let s = started();
    s = lock(s, 'A', 1, 2, 'sa');
    // reveal before both committed does nothing
    expect(compatReveal(s, 'A', 1, 2, 'sa', 1)).toBe(s);
    s = lock(s, 'B', 2, 1, 'sb');
    s = compatReveal(s, 'A', 1, 2, 'sa', 1);
    expect(compatResolved(s)).toBe(false);
    s = compatReveal(s, 'B', 2, 1, 'sb', 1);
    expect(compatResolved(s)).toBe(true);
    // A guessed B=2 ✓ , B guessed A=1 ✓
    expect(s.scores).toEqual({ A: 1, B: 1 });
    expect(s.history[0]).toMatchObject({ own: { A: 1, B: 2 }, guess: { A: 2, B: 1 }, bad: [] });
    // double commit / reveal is ignored
    expect(lock(s, 'A', 0, 0, 'x')).toBe(s);
    expect(compatReveal(s, 'A', 1, 2, 'sa', 1)).toBe(s);
  });

  it('detects a cheating reveal (different pick or salt) and scores it zero', () => {
    let s = started();
    s = lock(s, 'A', 1, 2, 'sa');
    s = lock(s, 'B', 2, 1, 'sb');
    s = compatReveal(s, 'A', 1, 2, 'WRONG', 1); // wrong salt
    s = compatReveal(s, 'B', 0, 1, 'sb', 1); // changed own answer after seeing nothing
    expect(s.history[0].bad.sort()).toEqual(['A', 'B']);
    expect(s.scores).toEqual({ A: 0, B: 0 });
  });

  it('rejects out-of-range picks and stale rounds', () => {
    let s = started();
    s = lock(s, 'A', 9, 0, 'sa');
    s = lock(s, 'B', 0, 0, 'sb');
    expect(compatCommit(s, 'C', 'x', 1)).toBe(s);
    const r = compatReveal(s, 'A', 9, 0, 'sa', 1);
    expect(r.reveals.A.own).toBe(-1);
    expect(compatReveal(s, 'B', 0, 0, 'sb', 7)).toBe(s);
  });

  it('plays 10 rounds, next is idempotent per round, ends with %', () => {
    let s = started();
    for (let r = 1; r <= COMPAT_TOTAL; r++) {
      expect(s.round).toBe(r);
      s = lock(s, 'A', 0, 0, `a${r}`);
      s = lock(s, 'B', 0, 1, `b${r}`);
      s = compatReveal(s, 'A', 0, 0, `a${r}`, r);
      s = compatReveal(s, 'B', 0, 1, `b${r}`, r);
      const n = compatNext(s, r);
      expect(compatNext(n, r)).toBe(n); // stale second tap
      s = n;
    }
    expect(s.phase).toBe('done');
    // A always guesses B=0 (B answers 0 ✓); B guesses A=1 (A answers 0 ✗)
    expect(s.scores).toEqual({ A: 10, B: 0 });
    expect(compatStats(s).pct).toBe(50);
    expect(compatWinner(s)).toBe('A');
  });

  it('skip records an empty round that does not count for %', () => {
    let s = started();
    expect(compatNext(s, 1)).toBe(s); // cannot advance an unresolved round without skip
    s = compatNext(s, 1, true);
    expect(s.round).toBe(2);
    expect(compatStats(s)).toMatchObject({ possible: 0, pct: 0 });
  });

  it('verdict thresholds and 0% safe', () => {
    expect(compatVerdict(100).en).toMatch(/Soulmates/);
    expect(compatVerdict(0).en).toMatch(/fresh start/i);
    for (const p of [0, 34, 35, 54, 55, 74, 75, 89, 90, 100]) expect(compatVerdict(p).ckb.length).toBeGreaterThan(0);
    expect(compatWinner(started())).toBeNull();
  });
});

describe('finish my sentence', () => {
  const drawn = (): SentenceState => sentenceDraw(sentenceInitial(P), sentencePool('sweet', false), 'sweet', seq(3), 1);
  it('pool excludes flirty unless mixed + spicy', () => {
    expect(sentencePool('mixed', false).some((id) => id.startsWith('f'))).toBe(false);
    expect(sentencePool('sweet', true).some((id) => id.startsWith('f'))).toBe(false);
    expect(sentencePool('mixed', true).some((id) => id.startsWith('f'))).toBe(true);
  });
  it('draw is idempotent per round and no repeats until exhausted', () => {
    let s = drawn();
    expect(s.sid).toBeTruthy();
    expect(sentenceDraw(s, sentencePool('sweet', false), 'sweet', seq(0), 1)).toBe(s); // unfinished, not forced
    const seen = new Set<string>([s.sid as string]);
    for (let i = 0; i < 20; i++) {
      s = sentenceDraw(s, sentencePool('sweet', false), 'sweet', seq(0), s.round, true);
      seen.add(s.sid as string);
    }
    expect(seen.size).toBe(21);
  });
  it('commit → reveal verifies text; cheater is flagged', () => {
    let s = drawn();
    const sid = s.sid as string;
    s = sentenceCommit(s, 'A', sentenceMakeCommit(sid, 'I miss your laugh', 'sa'), 1);
    expect(JSON.stringify(s)).not.toContain('laugh');
    expect(sentenceReveal(s, 'A', 'I miss your laugh', 'sa', 1)).toBe(s); // partner has not committed
    s = sentenceCommit(s, 'B', sentenceMakeCommit(sid, 'your hugs', 'sb'), 1);
    s = sentenceReveal(s, 'A', 'I miss your laugh', 'sa', 1);
    s = sentenceReveal(s, 'B', 'something else', 'sb', 1);
    expect(s.reveals.A).toMatchObject({ ok: true, text: 'I miss your laugh' });
    expect(s.reveals.B.ok).toBe(false);
    // cannot react to an invalid answer
    expect(sentenceReact(s, 'A', '❤️', 1)).toBe(s);
    // but B can react to A's
    const r = sentenceReact(s, 'B', '🔥', 1);
    expect(r.reactions.B).toBe('🔥');
    expect(r.scores.A).toBe(1);
    // changing reaction does not give another point
    expect(sentenceReact(r, 'B', '😂', 1).scores.A).toBe(1);
    expect(sentenceReact(r, 'B', '👎', 1)).toBe(r);
  });
  it('winner and text limits', () => {
    expect(sentenceWinner(drawn())).toBeNull();
    expect(cleanSentence('  a   b  '.padEnd(500, 'x')).length).toBe(SENTENCE_MAX);
    expect(REACTIONS).toHaveLength(3);
  });
});

describe('story builder', () => {
  const fresh = (): StoryState => storyInitial(P, 'A', seq(0));
  it('starts with a bundled opening and the starter first', () => {
    const s = fresh();
    expect(s.opening).toBe('o1');
    expect(s.turn).toBe('A');
    expect(storyInitial(P, 'B', seq(0)).turn).toBe('B');
  });
  it('enforces turns, also on a stale replay', () => {
    let s = fresh();
    expect(storyAdd(s, 'B', 'nope')).toBe(s);
    s = storyAdd(s, 'A', 'First.');
    expect(s.turn).toBe('B');
    expect(storyAdd(s, 'A', 'again')).toBe(s);
    expect(storyAdd(s, 'C', 'x')).toBe(s);
    expect(storyAdd(s, 'B', '   ')).toBe(s);
  });
  it('caps a sentence at 140 chars', () => {
    const s = storyAdd(fresh(), 'A', 'x'.repeat(400));
    expect(s.lines[0].text).toHaveLength(STORY_MAX_CHARS);
  });
  it('can end only after 6 sentences, by either player; then read-only', () => {
    let s = fresh();
    for (let i = 0; i < STORY_MIN_LINES - 1; i++) s = storyAdd(s, s.turn, `line ${i}.`);
    expect(storyCanEnd(s)).toBe(false);
    expect(storyEnd(s, 'A')).toBe(s);
    s = storyAdd(s, s.turn, 'last.');
    expect(storyCanEnd(s)).toBe(true);
    const notTurn = s.turn === 'A' ? 'B' : 'A';
    const done = storyEnd(s, notTurn);
    expect(done.phase).toBe('done');
    expect(storyAdd(done, done.turn, 'more')).toBe(done);
    expect(storyEnd(done, 'A')).toBe(done);
    expect(storyToText(done, 'en')).toContain('line 0. line 1.');
  });
  it('auto-ends at the max length', () => {
    let s = fresh();
    for (let i = 0; i < STORY_MAX_LINES; i++) s = storyAdd(s, s.turn, `l${i}`);
    expect(s.phase).toBe('done');
  });
});

describe('photo hunt', () => {
  const T0 = Date.parse('2026-01-01T10:00:00Z');
  const running = (): HuntState => huntStart(huntInitial(P), seq(5), T0, 1);
  const photoCommit = (s: HuntState, who: string, path: string, now: number) =>
    huntCommit(s, who, huntMakeCommit(s.prompt as string, path, `n-${path}`, `salt-${who}`), now, s.round);

  it('starts a 3-minute round with an absolute endsAt', () => {
    const s = running();
    expect(s.prompt).toBe('p6');
    expect(Date.parse(s.endsAt as string) - T0).toBe(HUNT_SECONDS * 1000);
    expect(huntRemainingSec(s, T0)).toBe(180);
    expect(huntRemainingSec(s, T0 + 61_500)).toBe(119);
    expect(huntRemainingSec(s, T0 + 999_999)).toBe(0);
    expect(huntStage(huntInitial(P), T0)).toBe('lobby');
    expect(huntStage(s, T0 + 1000)).toBe('shoot');
    expect(huntStage(s, T0 + 180_000)).toBe('reveal');
  });
  it('state keeps no photo location before reveal', () => {
    const s = photoCommit(running(), 'A', 'secret/path', T0 + 1000);
    expect(JSON.stringify(s)).not.toContain('secret/path');
  });
  it('both submitted ends the shoot early; reveal verifies the commitment', () => {
    let s = photoCommit(running(), 'A', 'pa', T0 + 5000);
    expect(huntStage(s, T0 + 6000)).toBe('shoot');
    expect(huntReveal(s, 'A', 'pa', 'n-pa', 'salt-A', T0 + 6000, 1)).toBe(s); // too early
    s = photoCommit(s, 'B', 'pb', T0 + 7000);
    expect(huntStage(s, T0 + 8000)).toBe('reveal');
    s = huntReveal(s, 'A', 'pa', 'n-pa', 'salt-A', T0 + 8000, 1);
    s = huntReveal(s, 'B', 'swapped', 'n-pb', 'salt-B', T0 + 8000, 1); // path differs from commitment
    expect(s.reveals.A.ok).toBe(true);
    expect(s.reveals.B.ok).toBe(false);
    expect(s.reveals.B.path).toBe('');
  });
  it('timeout reveals with one photo; late commit rejected after grace', () => {
    let s = photoCommit(running(), 'A', 'pa', T0 + 10_000);
    const late = T0 + 180_000 + HUNT_GRACE_MS + 1;
    expect(photoCommit(s, 'B', 'pb', late)).toBe(s);
    expect(photoCommit(s, 'B', 'pb', T0 + 180_000 + 5000)).not.toBe(s); // within grace
    expect(huntStage(s, T0 + 180_001)).toBe('reveal');
    s = huntReveal(s, 'A', 'pa', 'n-pa', 'salt-A', T0 + 181_000, 1);
    expect(s.reveals.A.ok).toBe(true);
    expect(huntReveal(s, 'B', 'x', 'y', 'z', T0 + 181_000, 1)).toBe(s); // B never committed
  });
  it('votes: one per player, only for shown photos, owner scores', () => {
    let s = photoCommit(photoCommit(running(), 'A', 'pa', T0 + 1), 'B', 'pb', T0 + 2);
    s = huntReveal(s, 'A', 'pa', 'n-pa', 'salt-A', T0 + 3, 1);
    expect(huntVote(s, 'B', 'B', 1)).toBe(s); // B's photo not revealed yet
    s = huntReveal(s, 'B', 'pb', 'n-pb', 'salt-B', T0 + 3, 1);
    s = huntVote(s, 'A', 'B', 1);
    expect(s.scores).toEqual({ A: 0, B: 1 });
    expect(huntVote(s, 'A', 'A', 1)).toBe(s); // already voted
    s = huntVote(s, 'B', 'B', 1);
    expect(s.scores.B).toBe(2);
    expect(huntWinner(s)).toBe('B');
    expect(huntWinner(huntInitial(P))).toBeNull();
  });
  it('next prompt: needs reveal stage, is idempotent per round, resets the round', () => {
    let s = running();
    expect(huntStart(s, seq(0), T0 + 1000, 1)).toBe(s); // still shooting
    const skipped = huntStart(s, seq(0), T0 + 1000, 1, true);
    expect(skipped.round).toBe(2);
    expect(skipped.commits).toEqual({});
    expect(huntStart(skipped, seq(0), T0 + 2000, 1, true)).toBe(skipped); // stale tap
    s = photoCommit(photoCommit(s, 'A', 'pa', T0 + 1), 'B', 'pb', T0 + 2);
    const next = huntStart(s, seq(9), T0 + 3000, 1);
    expect(next.round).toBe(2);
    expect(next.prompt).not.toBe(s.prompt);
    expect(Date.parse(next.endsAt as string)).toBe(T0 + 3000 + 180_000);
  });
});
