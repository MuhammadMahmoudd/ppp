import { addScore, baseState, bump, type Players } from '../../packKit';
import type { PackState } from '../../registry';
import { other, setAt, sideOf, type Winner } from './boardKit';

export const DB_N = 5; // boxes per side
export const DB_H = (DB_N + 1) * DB_N; // 30 horizontal edges
export const DB_EDGES = DB_H * 2; // 60

export type DotsState = PackState & {
  game: 'dots_boxes';
  /** 60 chars: 0..29 horizontal (row-major, 6 rows x 5), 30..59 vertical (5 rows x 6). '0' free, '1'/'2' drawn by */
  edges: string;
  /** 25 chars: owner of each box */
  boxes: string;
  turn: string;
  starter: string;
  last: number;
  winner: Winner;
  /** rounds won, across rematches (scores = boxes in the current round) */
  wins: Record<string, number>;
};

export const dbH = (r: number, c: number): number => r * DB_N + c;
export const dbV = (r: number, c: number): number => DB_H + r * (DB_N + 1) + c;
/** top, bottom, left, right edges of box (r,c) */
export const dbBoxEdges = (r: number, c: number): number[] => [dbH(r, c), dbH(r + 1, c), dbV(r, c), dbV(r, c + 1)];

export function dbInitial(players: Players, starter: string): DotsState {
  return { ...baseState('dots_boxes', players), edges: '0'.repeat(DB_EDGES), boxes: '0'.repeat(DB_N * DB_N), turn: starter, starter, last: -1, winner: null, wins: { [players.a]: 0, [players.b]: 0 } };
}

/** Boxes touching an edge (1 or 2). */
export function dbBoxesOfEdge(e: number): number[] {
  const out: number[] = [];
  if (e < DB_H) {
    const r = Math.floor(e / DB_N);
    const c = e % DB_N;
    if (r > 0) out.push((r - 1) * DB_N + c);
    if (r < DB_N) out.push(r * DB_N + c);
  } else {
    const k = e - DB_H;
    const r = Math.floor(k / (DB_N + 1));
    const c = k % (DB_N + 1);
    if (c > 0) out.push(r * DB_N + c - 1);
    if (c < DB_N) out.push(r * DB_N + c);
  }
  return out;
}

export const dbBoxDone = (edges: string, box: number): boolean => dbBoxEdges(Math.floor(box / DB_N), box % DB_N).every((e) => edges[e] !== '0');
export const dbSidesDrawn = (edges: string, box: number): number => dbBoxEdges(Math.floor(box / DB_N), box % DB_N).filter((e) => edges[e] !== '0').length;

export function dbMove(s: DotsState, actor: string, e: number): DotsState {
  if (s.winner || s.turn !== actor || !Number.isInteger(e) || e < 0 || e >= DB_EDGES || s.edges[e] !== '0') return s;
  const side = sideOf(s.players, actor);
  const edges = setAt(s.edges, e, side);
  let boxes = s.boxes;
  let gained = 0;
  for (const b of dbBoxesOfEdge(e)) {
    if (boxes[b] === '0' && dbBoxDone(edges, b)) {
      boxes = setAt(boxes, b, side);
      gained++;
    }
  }
  if (gained === 0) return bump(s, { edges, last: e, turn: other(s.players, actor) });
  const scores = addScore(s.scores, actor, gained);
  if (boxes.includes('0')) return bump(s, { edges, boxes, last: e, scores });
  const mine = scores[actor] ?? 0;
  const theirs = scores[other(s.players, actor)] ?? 0;
  const winner: Winner = mine === theirs ? 'draw' : mine > theirs ? actor : other(s.players, actor);
  const wins = winner === 'draw' ? s.wins : addScore(s.wins, winner);
  return bump(s, { edges, boxes, last: e, scores, winner, wins });
}

export function dbRematch(s: DotsState): DotsState {
  if (!s.winner) return s;
  const starter = other(s.players, s.starter);
  return bump(s, {
    edges: '0'.repeat(DB_EDGES), boxes: '0'.repeat(DB_N * DB_N), turn: starter, starter, last: -1, winner: null, round: s.round + 1,
    scores: { [s.players.a]: 0, [s.players.b]: 0 },
  });
}
