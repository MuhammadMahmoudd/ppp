import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { tttMove, tttRematch, type TttState } from '../moreLogic';
import { outcomeOf, useRoomResult, useRoomStrip } from '../shell/roomUi';
import { Stage } from '../shell/Stage';
import type { RoomProps } from './types';

/** Player a plays ❌ (rose), player b plays ⭕ (ice). */
export function TicTacToeRoom({ state, apply, me, readOnly }: RoomProps<TttState>) {
  const myTurn = state.turn === me && !state.winner;
  useRoomStrip({ points: state.scores, turn: state.winner || readOnly ? null : state.turn, tint: { [state.players.a]: colors.rose, [state.players.b]: colors.ice } });
  useRoomResult(outcomeOf(state.winner, me), { delayMs: 900, rematch: readOnly ? undefined : () => apply((x) => tttRematch(x)) });

  return (
    <Stage>
      {({ w, h }) => {
        const size = Math.min(w, h, 420);
        const cell = Math.floor((size - space.sm * 2) / 3);
        return (
      <View style={[styles.board, { width: cell * 3 + space.sm * 2 }]}>
        {state.board.map((v, i) => {
          const win = state.line?.includes(i);
          return (
            <Pressy
              key={i}
              disabled={readOnly || !myTurn || v !== 0}
              hapticStyle="none"
              onPress={() => { haptic.send(); apply((x) => tttMove(x, me, i)); }}
              style={[styles.cell, { width: cell, height: cell }, win && styles.win]}
              accessibilityLabel={`${i + 1}`}
            >
              {v !== 0 && (
                <Animated.View entering={ZoomIn.springify()}>
                  <Txt style={[styles.mark, { fontSize: cell * 0.5, lineHeight: cell * 0.66, color: v === 1 ? colors.rose : colors.ice }]}>{v === 1 ? '✕' : '◯'}</Txt>
                </Animated.View>
              )}
            </Pressy>
          );
        })}
      </View>
        );
      }}
    </Stage>
  );
}

const styles = StyleSheet.create({
  board: { alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  cell: { borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  win: { backgroundColor: 'rgba(255,77,109,0.18)', borderColor: colors.accent },
  mark: { textAlign: 'center' },
});
