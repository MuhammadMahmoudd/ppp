/**
 * What a game room tells the shell around it: whose turn it is and the points
 * for the score strip, and the result for the result card. It lives in a small
 * store, so updating it re-renders the strip and the card, never the game.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef } from 'react';
import { createStore, type Store } from '@/lib/store';
import type { Outcome } from '../stats';

export type StripInfo = {
  points?: Record<string, number>;
  /** rounds won so far, shown as 🏆 next to the points */
  wins?: Record<string, number>;
  turn?: string | null;
  /** colour of each player's pieces on the board */
  tint?: Record<string, string>;
  /** short line in the middle, e.g. "Round 2" */
  label?: string;
};
export type ResultInfo = { outcome: Outcome; notes?: string[]; rematch?: () => void };
export type RoomUi = { strip: StripInfo | null; result: ResultInfo | null };

export const createRoomUi = (): Store<RoomUi> => createStore<RoomUi>({ strip: null, result: null });
export const RoomUiContext = createContext<Store<RoomUi> | null>(null);

export function useRoomStrip(info: StripInfo): void {
  const store = useContext(RoomUiContext);
  const key = JSON.stringify(info);
  useLayoutEffect(() => {
    store?.set((p) => ({ ...p, strip: JSON.parse(key) as StripInfo }));
  }, [store, key]);
}

/**
 * Announce the end of a round (null while playing). `delayMs` leaves the last
 * move visible before the card covers the board. `rematch` starts the next round
 * in this same session, so both phones continue without a new invite.
 */
export function useRoomResult(outcome: Outcome | null, opts: { rematch?: () => void; notes?: string[]; delayMs?: number } = {}): void {
  const store = useContext(RoomUiContext);
  const rematch = useRef(opts.rematch);
  rematch.current = opts.rematch;
  const has = !!opts.rematch;
  const notes = JSON.stringify(opts.notes ?? []);
  const delay = opts.delayMs ?? 700;
  const shown = useRef(false);
  useEffect(() => {
    if (!store) return;
    if (!outcome) {
      shown.current = false;
      store.set((p) => (p.result ? { ...p, result: null } : p));
      return;
    }
    const show = () => {
      shown.current = true;
      store.set((p) => ({ ...p, result: { outcome, notes: JSON.parse(notes) as string[], rematch: has ? () => rematch.current?.() : undefined } }));
    };
    if (shown.current) return show();
    const id = setTimeout(show, delay);
    return () => clearTimeout(id);
  }, [store, outcome, notes, has, delay]);
  useEffect(() => () => store?.set((p) => ({ ...p, result: null })), [store]);
}

/** winner uid / 'draw' / null → outcome from my side */
export const outcomeOf = (winner: string | 'draw' | null | undefined, me: string): Outcome | null =>
  !winner ? null : winner === 'draw' ? 'draw' : winner === me ? 'win' : 'loss';
