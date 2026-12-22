/** Tiny pure helpers shared by the board games (no React). */
import type { Players } from '../../packKit';

export type Side = '1' | '2';
export type Winner = string | 'draw' | null;

/** '1' = player a, '2' = player b — keeps board strings short. */
export const sideOf = (p: Players, uid: string): Side => (p.a === uid ? '1' : '2');
export const uidOfSide = (p: Players, s: string): string => (s === '1' ? p.a : p.b);
export const isPlayer = (p: Players, uid: string): boolean => uid === p.a || uid === p.b;
export const other = (p: Players, uid: string): string => (p.a === uid ? p.b : p.a);
export const setAt = (str: string, i: number, ch: string): string => str.slice(0, i) + ch + str.slice(i + 1);

export type Outcome = 'win' | 'lose' | 'draw' | null;
export const outcomeFor = (w: Winner, me: string): Outcome => (w === null ? null : w === 'draw' ? 'draw' : w === me ? 'win' : 'lose');

/** Fisher–Yates with an injected rng so it is deterministic from a seed. */
export function shuffled<T>(items: readonly T[], rnd: (n: number) => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Text for the chat result card, shared by every board game. */
export function resultLine(title: { ckb: string; en: string }, emoji: string, w: Winner, me: string, locale: 'ckb' | 'en'): string {
  const t = locale === 'en' ? title.en : title.ckb;
  const o = outcomeFor(w, me);
  const tail =
    o === 'win' ? (locale === 'en' ? 'you won 🏆' : 'تۆ بردتەوە 🏆')
    : o === 'lose' ? (locale === 'en' ? 'they won' : 'ئەو بردیەوە')
    : o === 'draw' ? (locale === 'en' ? 'a draw' : 'یەکسان')
    : (locale === 'en' ? 'in progress' : 'بەردەوامە');
  return `${emoji} ${t} · ${tail}`;
}
