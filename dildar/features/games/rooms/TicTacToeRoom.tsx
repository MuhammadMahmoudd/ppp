import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useFrame } from '@/components/AppFrame';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Pressy } from '@/components/Pressy';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { fmt, useStrings } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { tttMove, tttRematch, type TttState } from '../moreLogic';
import { Scoreboard, TurnPill } from '../ui/Scoreboard';
import type { RoomProps } from './types';

/** Player a plays ❌ (rose), player b plays ⭕ (ice). */
export function TicTacToeRoom({ state, apply, me, partnerName, readOnly }: RoomProps<TttState>) {
  const s = useStrings();
  const { width } = useFrame();
  const size = Math.min(width - space.lg * 2, 360);
  const cell = (size - space.sm * 2) / 3;
  const myTurn = state.turn === me && !state.winner;
  const result = state.winner === 'draw' ? s.games.board.draw : state.winner === me ? s.games.board.youWin : state.winner ? fmt(s.games.board.theyWin, { name: partnerName }) : null;

  return (
    <View style={styles.gap}>
      <Scoreboard scores={state.scores} turn={state.winner ? null : state.turn} round={state.round} />
      {!state.winner && <TurnPill mine={myTurn} name={partnerName} />}
      <View style={[styles.board, { width: size, height: size }]}>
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
                  <Txt style={[styles.mark, { color: v === 1 ? colors.rose : colors.ice }]}>{v === 1 ? '✕' : '◯'}</Txt>
                </Animated.View>
              )}
            </Pressy>
          );
        })}
      </View>
      {result && (
        <Animated.View entering={ZoomIn.springify()} style={styles.gap}>
          <Txt variant="title" center color={state.winner === me ? colors.rose : colors.text}>{result}</Txt>
          {!readOnly && <Button title={s.games.board.rematch} onPress={() => apply((x) => tttRematch(x))} />}
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  board: { alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  cell: { borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  win: { backgroundColor: 'rgba(255,77,109,0.18)', borderColor: colors.accent },
  mark: { fontSize: 54, lineHeight: 70 },
});
