import { verifyCommit } from '@/lib/crypto';
import { addScore, baseState, bump, type Players } from '../../packKit';
import type { PackState } from '../../registry';
import { other, setAt, sideOf, uidOfSide, type Side, type Winner } from './boardKit';

export type BsSize = 8 | 10;
export const BS_SIZES: BsSize[] = [8, 10];
export const bsFleet = (size: number): number[] => (size === 8 ? [4, 3, 3, 2, 2] : [5, 4, 3, 3, 2]);

export type BsRes = 'hit' | 'miss' | 'sunk';
/** One shot. `by` is the attacker's side; `res` null = the defender's phone has not answered yet. */
export type BsShot = { by: Side; at: number; res: BsRes | null; cells?: number[] };
export type BsReveal = { layout: string; salt: string };

export type BattleshipState = PackState & {
  game: 'battleship';
  size: BsSize;
  phase: 'place' | 'battle' | 'reveal' | 'done';
  /** hash of (layout, salt) per uid — the layout itself never enters the shared state until the end */
  commits: Record<string, string>;
  reveals: Record<string, BsReveal>;
  shots: BsShot[];
  turn: string;
  starter: string;
  winner: Winner;
};

export function bsInitial(players: Players, starter: string): BattleshipState {
  return { ...baseState('battleship', players), size: 8, phase: 'place', commits: {}, reveals: {}, shots: [], turn: starter, starter, winner: null };
}

// ─── layouts: size*size chars, '0' water, '1'..'5' = ship index + 1 ───────────
export const bsEmptyLayout = (size: number): string => '0'.repeat(size * size);

/** Cells a ship would cover from `cell` (right or down), or null if it leaves the board. */
export function bsShipSpan(size: number, cell: number, len: number, horizontal: boolean): number[] | null {
  const r = Math.floor(cell / size);
  const c = cell % size;
  if (cell < 0 || cell >= size * size) return null;
  if (horizontal ? c + len > size : r + len > size) return null;
  return Array.from({ length: len }, (_, k) => (horizontal ? r * size + c + k : (r + k) * size + c));
}

export const bsShipCells = (layout: string, shipIdx: number): number[] => {
  const id = String(shipIdx + 1);
  const out: number[] = [];
  for (let i = 0; i < layout.length; i++) if (layout[i] === id) out.push(i);
  return out;
};

export function bsRemoveShip(layout: string, shipIdx: number): string {
  const id = String(shipIdx + 1);
  return layout.split('').map((ch) => (ch === id ? '0' : ch)).join('');
}

/** Places (or moves) ship `shipIdx`; null if it does not fit or overlaps another ship. */
export function bsPlace(layout: string, size: number, shipIdx: number, cell: number, horizontal: boolean): string | null {
  const fleet = bsFleet(size);
  if (shipIdx < 0 || shipIdx >= fleet.length) return null;
  const span = bsShipSpan(size, cell, fleet[shipIdx], horizontal);
  if (!span) return null;
  let next = bsRemoveShip(layout, shipIdx);
  if (span.some((i) => next[i] !== '0')) return null;
  for (const i of span) next = setAt(next, i, String(shipIdx + 1));
  return next;
}

export const bsPlacedAll = (layout: string, size: number): boolean => bsFleet(size).every((len, k) => bsShipCells(layout, k).length === len);

export function bsRandomLayout(size: number, rnd: (n: number) => number): string {
  const fleet = bsFleet(size);
  for (let attempt = 0; attempt < 200; attempt++) {
    let layout = bsEmptyLayout(size);
    let ok = true;
    for (let k = 0; k < fleet.length && ok; k++) {
      let placed = false;
      for (let t = 0; t < 80 && !placed; t++) {
        const next = bsPlace(layout, size, k, rnd(size * size), rnd(2) === 0);
        if (next) {
          layout = next;
          placed = true;
        }
      }
      ok = placed;
    }
    if (ok) return layout;
  }
  // Deterministic fallback: one ship per row (always fits).
  let layout = bsEmptyLayout(size);
  fleet.forEach((_, k) => {
    layout = bsPlace(layout, size, k, k * size * 2, true) ?? layout;
  });
  return layout;
}

/** Full check used both locally and by the end-of-game audit. */
export function bsValidLayout(layout: string, size: number): boolean {
  if (typeof layout !== 'string' || layout.length !== size * size || !/^[0-5]+$/.test(layout)) return false;
  const fleet = bsFleet(size);
  for (let k = 0; k < fleet.length; k++) {
    const cells = bsShipCells(layout, k);
    if (cells.length !== fleet[k]) return false;
    const rows = new Set(cells.map((i) => Math.floor(i / size)));
    const cols = new Set(cells.map((i) => i % size));
    if (rows.size === 1) {
      if (cells[cells.length - 1] - cells[0] !== cells.length - 1) return false;
    } else if (cols.size === 1) {
      if (cells[cells.length - 1] - cells[0] !== (cells.length - 1) * size) return false;
    } else return false;
  }
  return true;
}

/** What the defender must answer for a shot at `at`, given earlier shots (cells) at the same fleet. */
export function bsAnswer(layout: string, size: number, priorCells: number[], at: number): { res: BsRes; cells?: number[] } {
  const ch = layout[at];
  if (!ch || ch === '0') return { res: 'miss' };
  const cells = bsShipCells(layout, Number(ch) - 1);
  const hit = new Set([...priorCells, at]);
  return cells.every((i) => hit.has(i)) ? { res: 'sunk', cells } : { res: 'hit' };
}

// ─── state transitions (all replay-safe) ────────────────────────────────────
export function bsSetSize(s: BattleshipState, size: BsSize): BattleshipState {
  if (s.phase !== 'place' || Object.keys(s.commits).length > 0 || !BS_SIZES.includes(size) || s.size === size) return s;
  return bump(s, { size });
}

export function bsCommit(s: BattleshipState, actor: string, commitHash: string): BattleshipState {
  if (s.phase !== 'place' || s.commits[actor] || !commitHash) return s;
  const commits = { ...s.commits, [actor]: commitHash };
  const both = !!commits[s.players.a] && !!commits[s.players.b];
  return bump(s, { commits, phase: both ? 'battle' : 'place', turn: s.starter });
}

export const bsPending = (s: BattleshipState): BsShot | null => {
  const last = s.shots[s.shots.length - 1];
  return last && last.res === null ? last : null;
};

export function bsFire(s: BattleshipState, actor: string, at: number): BattleshipState {
  if (s.phase !== 'battle' || s.turn !== actor || bsPending(s) || !Number.isInteger(at) || at < 0 || at >= s.size * s.size) return s;
  const by = sideOf(s.players, actor);
  if (s.shots.some((x) => x.by === by && x.at === at)) return s;
  return bump(s, { shots: [...s.shots, { by, at, res: null }] });
}

/** The defender's phone answers the pending shot (idx) from its private layout. */
export function bsAnswerShot(s: BattleshipState, responder: string, idx: number, res: BsRes, cells?: number[]): BattleshipState {
  const shot = s.shots[idx];
  if (s.phase !== 'battle' || !shot || shot.res !== null || shot.by === sideOf(s.players, responder)) return s;
  const shots = s.shots.map((x, i) => (i === idx ? { ...x, res, ...(res === 'sunk' && cells ? { cells } : {}) } : x));
  const attacker = uidOfSide(s.players, shot.by);
  const sunk = shots.filter((x) => x.by === shot.by && x.res === 'sunk').length;
  if (sunk >= bsFleet(s.size).length) return bump(s, { shots, phase: 'reveal', winner: attacker, scores: addScore(s.scores, attacker) });
  return bump(s, { shots, turn: responder });
}

export function bsReveal(s: BattleshipState, actor: string, layout: string, salt: string): BattleshipState {
  if ((s.phase !== 'reveal' && s.phase !== 'done') || s.reveals[actor]) return s;
  const reveals = { ...s.reveals, [actor]: { layout, salt } };
  const both = !!reveals[s.players.a] && !!reveals[s.players.b];
  return bump(s, { reveals, phase: both ? 'done' : 'reveal' });
}

export function bsRematch(s: BattleshipState): BattleshipState {
  if (s.phase !== 'done') return s;
  const starter = other(s.players, s.starter);
  return bump(s, { phase: 'place', commits: {}, reveals: {}, shots: [], turn: starter, starter, winner: null, round: s.round + 1 });
}

// ─── end-of-game audit ──────────────────────────────────────────────────────
export type BsAudit =
  | { status: 'pending' }
  | { status: 'ok' }
  | { status: 'cheat'; cheater: string; reason: 'commit' | 'layout' | 'answer' };

/** Each phone verifies the commitments and every answer against the revealed fleets. */
export function bsAudit(s: BattleshipState): BsAudit {
  const { a, b } = s.players;
  if (!s.reveals[a] || !s.reveals[b]) return { status: 'pending' };
  for (const uid of [a, b]) {
    const r = s.reveals[uid];
    const c = s.commits[uid];
    if (!c || !verifyCommit(r.layout, r.salt, c)) return { status: 'cheat', cheater: uid, reason: 'commit' };
    if (!bsValidLayout(r.layout, s.size)) return { status: 'cheat', cheater: uid, reason: 'layout' };
    const defSide = sideOf(s.players, uid);
    const prior: number[] = [];
    for (const shot of s.shots) {
      if (shot.by === defSide || shot.res === null) continue;
      const want = bsAnswer(r.layout, s.size, prior, shot.at);
      const sameCells = want.res !== 'sunk' || [...(shot.cells ?? [])].sort((x, y) => x - y).join() === (want.cells ?? []).join();
      if (want.res !== shot.res || !sameCells) return { status: 'cheat', cheater: uid, reason: 'answer' };
      prior.push(shot.at);
    }
  }
  return { status: 'ok' };
}

/** Cells of my fleet that are hit so far (for drawing my own board). */
export const bsShotsAt = (s: BattleshipState, defender: string): BsShot[] => {
  const side = sideOf(s.players, defender);
  return s.shots.filter((x) => x.by !== side);
};
