import { fmt, useStrings } from '@/lib/i18n';
import { useRoomStrip } from '../shell/roomUi';

/** Feeds the room's score strip (points, whose turn, round). Draws nothing itself. */
export function Scoreboard({ scores, turn, round, label }: { scores: Record<string, number>; turn?: string | null; round?: number; label?: string }) {
  const s = useStrings();
  const parts = [round ? fmt(s.games.round, { n: round }) : null, label ?? null].filter(Boolean);
  useRoomStrip({ points: scores, turn, label: parts.join(' · ') || undefined });
  return null;
}
