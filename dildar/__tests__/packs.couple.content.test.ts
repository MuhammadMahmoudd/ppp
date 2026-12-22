jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../features/games/packs/couple/rooms/CompatQuizRoom', () => ({ CompatQuizRoom: () => null }));
jest.mock('../features/games/packs/couple/rooms/FinishSentenceRoom', () => ({ FinishSentenceRoom: () => null }));
jest.mock('../features/games/packs/couple/rooms/StoryBuilderRoom', () => ({ StoryBuilderRoom: () => null }));
jest.mock('../features/games/packs/couple/rooms/PhotoHuntRoom', () => ({ PhotoHuntRoom: () => null }));

import { QUIZ_ALL, QUIZ_FLIRTY, QUIZ_SWEET } from '../features/games/packs/couple/quizBank';
import { STARTERS_ALL, STARTERS_FLIRTY, STARTERS_SWEET } from '../features/games/packs/couple/sentenceBank';
import { OPENINGS } from '../features/games/packs/couple/storyBank';
import { HUNT_PROMPTS } from '../features/games/packs/couple/huntBank';
import { coupleDefs } from '../features/games/packs/couple';
import { SENTENCE_MAX } from '../features/games/packs/couple/sentenceLogic';

const ok = (t: { ckb: string; en: string }) => t.ckb.trim().length > 0 && t.en.trim().length > 0;
const unique = (ids: string[]) => new Set(ids).size === ids.length;

describe('couple pack content', () => {
  it('quiz bank has enough sweet + flirty questions with 3-4 options', () => {
    expect(QUIZ_SWEET.length).toBeGreaterThanOrEqual(60);
    expect(QUIZ_FLIRTY.length).toBeGreaterThanOrEqual(30);
    expect(unique(QUIZ_ALL.map((q) => q.id))).toBe(true);
    for (const q of QUIZ_ALL) {
      expect(ok(q.text)).toBe(true);
      expect(q.options.length).toBeGreaterThanOrEqual(3);
      expect(q.options.length).toBeLessThanOrEqual(4);
      q.options.forEach((o) => expect(ok(o)).toBe(true));
      expect(unique(q.options.map((o) => o.en))).toBe(true);
    }
    expect(QUIZ_SWEET.every((q) => !q.flirty)).toBe(true);
    expect(QUIZ_FLIRTY.every((q) => q.flirty)).toBe(true);
  });

  it('sentence starters', () => {
    expect(STARTERS_SWEET.length).toBeGreaterThanOrEqual(50);
    expect(STARTERS_FLIRTY.length).toBeGreaterThanOrEqual(25);
    expect(unique(STARTERS_ALL.map((s) => s.id))).toBe(true);
    STARTERS_ALL.forEach((s) => {
      expect(ok(s.text)).toBe(true);
      expect(s.text.en.length).toBeLessThan(SENTENCE_MAX);
    });
  });

  it('story openings and hunt prompts', () => {
    expect(OPENINGS.length).toBeGreaterThanOrEqual(25);
    expect(unique(OPENINGS.map((o) => o.id))).toBe(true);
    OPENINGS.forEach((o) => expect(ok(o.text)).toBe(true));
    expect(HUNT_PROMPTS.length).toBeGreaterThanOrEqual(40);
    expect(unique(HUNT_PROMPTS.map((p) => p.id))).toBe(true);
    HUNT_PROMPTS.forEach((p) => expect(ok(p.text)).toBe(true));
  });

  it('defs are complete', () => {
    expect(coupleDefs.map((d) => d.type).sort()).toEqual(['compat_quiz', 'finish_sentence', 'photo_hunt', 'story_builder']);
    for (const d of coupleDefs) {
      expect(d.category).toBe('couple');
      expect(d.emoji).toBeTruthy();
      expect(ok(d.title)).toBe(true);
      expect(ok(d.blurb)).toBe(true);
      const st = d.initialState({ a: 'A', b: 'B' }, 'A');
      expect(st.game).toBe(d.type);
      expect(st.scores).toEqual({ A: 0, B: 0 });
      expect(JSON.parse(JSON.stringify(st))).toEqual(st);
      expect(typeof d.summary?.(st, 'A', 'en')).toBe('string');
    }
    expect(coupleDefs.find((d) => d.type === 'story_builder')?.winner?.(coupleDefs[2].initialState({ a: 'A', b: 'B' }, 'A'))).toBeNull();
  });
});
