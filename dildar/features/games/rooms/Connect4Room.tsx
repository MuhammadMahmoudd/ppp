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
import { C4_COLS, C4_ROWS, c4Drop, c4Landing, c4Rematch, type C4State } from '../moreLogic';
import { Scoreboard, TurnPill } from '../ui/Scoreboard';
import type { RoomProps } from './types';

/** Player a = rose discs, player b = gold discs. Tap a column to drop. */
export function Connect4Room({ state, apply, me, partnerName, readOnly }: RoomProps<C4State>) {
  const s = useStrings();
  const { width } = useFrame();
  const gap = 5;
  const size = Math.min(width - space.lg * 2, 380);
  const cell = (size - gap * (C4_COLS + 1)) / C4_COLS;
  const myTurn = state.turn === me && !state.winner;
  const result = state.winner === 'draw' ? s.games.board.draw : state.winner === me ? s.games.board.youWin : state.winner ? fmt(s.games.board.theyWin, { name: partnerName }) : null;

  return (
    <View style={styles.gap}>
      <Scoreboard scores={state.scores} turn={state.winner ? null : state.turn} round={state.round} />
      {!state.winner && <TurnPill mine={myTurn} name={partnerName} />}
      <View style={[styles.board, { width: size, padding: gap, gap }]}>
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
                      <Animated.View
                        key={`${i}:${state.round}`}
                        entering={state.lastDrop === i ? ZoomIn.springify() : undefined}
                        style={[styles.disc, { width: cell - 6, height: cell - 6, borderRadius: (cell - 6) / 2, backgroundColor: v === 1 ? colors.rose : colors.warning }]}
                      />
                    )}
                  </View>
                );
              })}
            </Pressy>
          );
        })}
      </View>
      {result && (
        <Animated.View entering={ZoomIn.springify()} style={styles.gap}>
          <Txt variant="title" center color={state.winner === me ? colors.rose : colors.text}>{result}</Txt>
          {!readOnly && <Button title={s.games.board.rematch} onPress={() => apply((x) => c4Rematch(x))} />}
        </Animated.View>
      )}
      {!result && !readOnly && myTurn && <Txt variant="small" muted center>{s.games.board.pickColumn}</Txt>}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  board: { alignSelf: 'center', flexDirection: 'row', borderRadius: radius.lg, backgroundColor: '#2B1A4A', borderWidth: 1, borderColor: colors.border },
  col: { flexDirection: 'column' },
  hole: { backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  holeWin: { borderColor: colors.text, borderWidth: 2 },
  disc: {},
});
