/** Small helpers every game pack uses (kept here so packs don't depend on each other). */
import { secureRandomInt } from '@/lib/crypto';
import type { Players, Rng } from './logic';
import type { PackState } from './registry';

export type { Rng, Players };

/** Cryptographic randomness. The acting phone rolls and stores the result in the state. */
export const rng: Rng = (n) => secureRandomInt(n);

export const nowIso = (): string => new Date().toISOString();
export const otherOf = (p: Players, uid: string): string => (p.a === uid ? p.b : p.a);

/** Start every pack state with this, then spread your own fields in. */
export function baseState<G extends PackState['game']>(game: G, players: Players): PackState & { game: G } {
  return { v: 1, game, players, scores: { [players.a]: 0, [players.b]: 0 }, round: 1, updatedAt: nowIso() };
}

/** Returns a copy of the state with `patch` applied and updatedAt refreshed. */
export function bump<S extends PackState>(s: S, patch: Partial<S>): S {
  return { ...s, ...patch, updatedAt: nowIso() };
}

export const addScore = (scores: Record<string, number>, uid: string, n = 1): Record<string, number> => ({ ...scores, [uid]: (scores[uid] ?? 0) + n });

/** Deterministic PRNG from a string seed, so both phones can build the same board from a shared seed. */
export function seededRng(seed: string): Rng {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return (n: number) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

export const newSeed = (): string => `${Date.now().toString(36)}${secureRandomInt(1e9).toString(36)}`;
