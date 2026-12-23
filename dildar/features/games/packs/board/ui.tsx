import React from 'react';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Txt } from '@/components/Txt';
import { colors } from '@/lib/theme';
import { outcomeOf, useRoomResult, useRoomStrip } from '../../shell/roomUi';

/** Viewer-relative colours: me = rose, partner = ice. */
export const MINE = colors.rose;
export const THEIRS = colors.ice;

/** Score strip + end-of-round card for a turn-based board game. */
export function useBoardShell({ me, partnerId, points, wins, turn, winner, rematch, readOnly, notes, delayMs, tint = true }: {
  me: string; partnerId: string; points: Record<string, number>; wins?: Record<string, number>; turn: string | null;
  winner: string | 'draw' | null | undefined; rematch?: () => void; readOnly: boolean; notes?: string[]; delayMs?: number; tint?: boolean;
}): void {
  useRoomStrip({ points, wins, turn: winner || readOnly ? null : turn, tint: tint ? { [me]: MINE, [partnerId]: THEIRS } : undefined });
  useRoomResult(outcomeOf(winner, me), { rematch: readOnly ? undefined : rematch, notes, delayMs });
}

export function Hint({ children }: { children: string }) {
  return (
    <Animated.View entering={FadeIn}>
      <Txt variant="small" muted center numberOfLines={2}>{children}</Txt>
    </Animated.View>
  );
}
