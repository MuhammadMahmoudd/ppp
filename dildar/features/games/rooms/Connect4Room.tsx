import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { colors, radius } from '@/lib/theme';
import { useStrings } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { C4_COLS, C4_ROWS, c4Drop, c4Landing, c4Rematch, type C4State } from '../moreLogic';
import { outcomeOf, useRoomResult, useRoomStrip } from '../shell/roomUi';
import { Stage } from '../shell/Stage';
import type { RoomProps } from './types';

/** A disc; the newest one falls from the top of its column and bounces. */
function Disc({ d, color, fall }: { d: number; color: string; fall: number }) {
  const y = useSharedValue(-fall);
  useEffect(() => {
    if (fall) y.value = withTiming(0, { duration: 260 + fall * 0.9, easing: Easing.bounce });
  }, [fall, y]);
  const st = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[styles.disc, { width: d, height: d, borderRadius: d / 2, backgroundColor: color }, st]} />;
}

/** Player a = rose discs, player b = gold discs. Tap a column to drop. */
export function Connect4Room({ state, apply, me, readOnly }: RoomProps<C4State>) {
  const s = useStrings();
  const gap = 5;
  const myTurn = state.turn === me && !state.winner;
  useRoomStrip({ points: state.scores, turn: state.winner || readOnly ? null : state.turn, tint: { [state.players.a]: colors.rose, [state.players.b]: colors.warning } });
  useRoomResult(outcomeOf(state.winner, me), { delayMs: 1300, rematch: readOnly ? undefined : () => apply((x) => c4Rematch(x)) });

  return (
    <Stage footerHeight={28} footer={myTurn && !readOnly ? <Txt variant="small" muted center>{s.games.board.pickColumn}</Txt> : null}>
      {({ w, h }) => {
        const cell = Math.floor(Math.min((Math.min(w, 480) - gap * (C4_COLS + 1)) / C4_COLS, (h - gap * (C4_ROWS + 1)) / C4_ROWS));
        return (
      <View style={[styles.board, { padding: gap, gap }]}>
        {Array.from({ length: C4_COLS }, (_, c) => {
          const full = c4Landing(state.board, c) < 0;
          return (
            <Pressy
              key={c}
              disabled={readOnly || !myTurn || full}
              hapticStyle="none"
              onPress={() => { haptic.send(); apply((x) => c4Drop(x, me, c)); }}
              accessibilityLabel={`${s.games.board.pickColumn} ${c + 1}`}
              style={[styles.col, { gap }]}
              scaleTo={0.98}
            >
              {Array.from({ length: C4_ROWS }, (_, r) => {
                const i = r * C4_COLS + c;
                const v = state.board[i];
                const win = state.line?.includes(i);
                return (
                  <View key={r} style={[styles.hole, { width: cell, height: cell, borderRadius: cell / 2 }, win && styles.holeWin]}>
                    {v !== 0 && (
                      <Disc key={`${i}:${state.round}`} d={cell - 6} color={v === 1 ? colors.rose : colors.warning} fall={state.lastDrop === i ? (r + 1) * (cell + gap) : 0} />
                    )}
                  </View>
                );
              })}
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
  board: { alignSelf: 'center', flexDirection: 'row', borderRadius: radius.lg, backgroundColor: '#2B1A4A', borderWidth: 1, borderColor: colors.border, overflow: 'hidden', direction: 'ltr' },
  col: { flexDirection: 'column' },
  hole: { backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  holeWin: { borderColor: colors.text, borderWidth: 2 },
  disc: { borderWidth: 3, borderColor: 'rgba(0,0,0,0.18)' },
});
