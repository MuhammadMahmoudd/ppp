import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Txt } from '@/components/Txt';
import { colors, radius } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { usePackText } from '../../packText';
import type { RoomProps } from '../../rooms/types';
import { Stage } from '../../shell/Stage';
import { gmMove, gmRematch, type GomokuState } from './gomokuLogic';
import { Hint, MINE, THEIRS, useBoardShell } from './ui';

export function GomokuRoom({ state, apply, me, partnerId, readOnly }: RoomProps<GomokuState>) {
  const t = usePackText({
    ckb: { tap: 'خاڵێک هەڵبژێرە، پاشان دووبارە لێی بدە بۆ دانانی بەرد', place: 'بەرد دابنێ', five: 'پێنج بەرد لە ڕیز ببەیتەوە' },
    en: { tap: 'Tap a spot, then tap again to place your stone', place: 'Place stone', five: 'Get five in a row to win' },
  });
  const size = state.size;
  useBoardShell({ me, partnerId, points: state.scores, turn: state.turn, winner: state.winner, readOnly, delayMs: 1300, rematch: () => apply((x) => gmRematch(x)) });
  const myTurn = state.turn === me && !state.winner && !readOnly;
  const [sel, setSel] = useState<number | null>(null);
  const lastSeen = useRef(state.last);

  // A selection belongs to one turn: drop it when anything changes under us.
  useEffect(() => {
    setSel(null);
    if (state.last !== lastSeen.current) {
      lastSeen.current = state.last;
      if (state.last >= 0 && state.board[state.last] === (state.players.a === me ? '2' : '1')) haptic.soft();
    }
  }, [state.last, state.round, state.turn, state.board, state.players.a, me]);

  const confirm = (i: number) => {
    if (!myTurn || state.board[i] !== '0') return;
    haptic.send();
    setSel(null);
    apply((x) => gmMove(x, me, i));
  };
  const onCell = (i: number) => {
    if (!myTurn || state.board[i] !== '0') return;
    if (sel === i) confirm(i);
    else {
      haptic.select();
      setSel(i);
    }
  };
  const myCh = state.players.a === me ? '1' : '2';
  const color = (ch: string) => (ch === myCh ? MINE : THEIRS);

  return (
    <Stage
      footerHeight={54}
      footer={state.winner ? null : myTurn && sel !== null ? <Button title={t.place} onPress={() => confirm(sel)} /> : <Hint>{myTurn ? t.tap : t.five}</Hint>}
    >
      {({ w, h }) => {
        const cell = Math.floor((Math.min(w, h, 520) - 2) / size);
        const side = cell * size + 2;
        const stone = cell - Math.max(3, Math.round(cell * 0.16));
        return (
      <View style={[styles.board, { width: side, height: side }]}>
        {Array.from({ length: size }, (_, r) => (
          <View key={r} style={styles.row}>
            {Array.from({ length: size }, (_, c) => {
              const i = r * size + c;
              const ch = state.board[i];
              const win = state.line?.includes(i);
              return (
                <Pressable key={c} disabled={!myTurn || ch !== '0'} onPress={() => onCell(i)} accessibilityLabel={`${r + 1},${c + 1}`} style={[styles.cell, { width: cell, height: cell }]}>
                  <View pointerEvents="none" style={[styles.lineH, { top: cell / 2 }]} />
                  <View pointerEvents="none" style={[styles.lineV, { start: cell / 2 }]} />
                  {ch !== '0' && (
                    <Animated.View
                      entering={i === state.last ? ZoomIn.springify() : undefined}
                      style={[styles.stone, { width: stone, height: stone, borderRadius: stone / 2, backgroundColor: color(ch) }, win && styles.win]}
                    >
                      {i === state.last && <View style={styles.lastDot} />}
                    </Animated.View>
                  )}
                  {sel === i && ch === '0' && <View style={[styles.stone, styles.ghost, { width: stone, height: stone, borderRadius: stone / 2, borderColor: MINE }]} />}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
        );
      }}
    </Stage>
  );
}

const styles = StyleSheet.create({
  board: { alignSelf: 'center', backgroundColor: '#2A1A22', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row' },
  cell: { alignItems: 'center', justifyContent: 'center' },
  lineH: { position: 'absolute', start: 0, end: 0, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.28)' },
  lineV: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.28)' },
  stone: { alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } },
  ghost: { position: 'absolute', borderWidth: 2, backgroundColor: 'rgba(255,107,139,0.25)' },
  win: { borderWidth: 2, borderColor: colors.warning },
  lastDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.bg },
});
