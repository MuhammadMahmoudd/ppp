import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { usePackText } from '../../packText';
import type { RoomProps } from '../../rooms/types';
import { outcomeFor } from './boardKit';
import { DB_H, DB_N, dbMove, dbRematch, dbSidesDrawn, type DotsState } from './dotsLogic';
import { Hint, MINE, PlayerStrip, ResultBanner, THEIRS, TurnLine, useBoardWidth } from './ui';

const DOT = 10;
const HIT = 28;

export function DotsRoom({ state, apply, me, partnerId, partnerName, readOnly }: RoomProps<DotsState>) {
  const t = usePackText({
    ckb: { hint: 'هێڵێک بکێشە؛ چوارگۆشەیەک تەواو بکەیت، نۆرەیەکی تر وەردەگریت', again: 'چوارگۆشەت تەواو کرد — دووبارە بکێشە!', boxes: 'چوارگۆشە' },
    en: { hint: 'Draw a line — complete a box and you go again', again: 'Box complete — go again!', boxes: 'boxes' },
  });
  const W = useBoardWidth(400);
  const step = (W - DOT) / DB_N;
  const myTurn = state.turn === me && !state.winner && !readOnly;
  const myCh = state.players.a === me ? '1' : '2';
  const col = (ch: string) => (ch === myCh ? MINE : THEIRS);
  const prevLast = useRef(state.last);

  useEffect(() => {
    if (state.last !== prevLast.current) {
      prevLast.current = state.last;
      if (state.last >= 0 && state.edges[state.last] !== myCh) haptic.soft();
    }
  }, [state.last, state.edges, myCh]);

  const draw = (e: number) => {
    if (!myTurn || state.edges[e] !== '0') return;
    haptic.send();
    apply((x) => dbMove(x, me, e));
  };

  const edgeView = (e: number, horizontal: boolean, r: number, c: number) => {
    const ch = state.edges[e];
    const drawn = ch !== '0';
    const lineStyle = {
      backgroundColor: drawn ? col(ch) : 'rgba(255,255,255,0.14)',
      ...(horizontal ? { height: e === state.last ? 7 : 5, width: '100%' as const } : { width: e === state.last ? 7 : 5, height: '100%' as const }),
      borderRadius: 3,
    };
    const pos = horizontal
      ? { start: c * step + DOT, top: r * step + DOT / 2 - HIT / 2, width: step - DOT, height: HIT }
      : { start: c * step + DOT / 2 - HIT / 2, top: r * step + DOT, width: HIT, height: step - DOT };
    return (
      <Pressable key={e} disabled={!myTurn || drawn} onPress={() => draw(e)} accessibilityLabel={`${e + 1}`} style={[styles.edge, pos]}>
        <View pointerEvents="none" style={lineStyle} />
      </Pressable>
    );
  };

  return (
    <View style={styles.gap}>
      <PlayerStrip me={me} partnerId={partnerId} partnerName={partnerName} points={state.scores} wins={state.wins} turn={state.winner ? null : state.turn} pointsLabel={t.boxes} />
      <TurnLine turn={state.turn} me={me} partnerName={partnerName} over={!!state.winner} />
      <View style={[styles.board, { width: W, height: W }]}>
        {Array.from({ length: DB_N * DB_N }, (_, b) => {
          const owner = state.boxes[b];
          const r = Math.floor(b / DB_N);
          const c = b % DB_N;
          const almost = owner === '0' && dbSidesDrawn(state.edges, b) === 3;
          return (
            <View key={b} style={[styles.box, { start: c * step + DOT / 2, top: r * step + DOT / 2, width: step, height: step }, almost && styles.almost]}>
              {owner !== '0' && (
                <Animated.View entering={ZoomIn.springify()} style={[styles.fill, { backgroundColor: col(owner) }]}>
                  <Txt style={styles.heart}>♥</Txt>
                </Animated.View>
              )}
            </View>
          );
        })}
        {Array.from({ length: DB_N + 1 }, (_, r) => Array.from({ length: DB_N }, (_, c) => edgeView(r * DB_N + c, true, r, c)))}
        {Array.from({ length: DB_N }, (_, r) => Array.from({ length: DB_N + 1 }, (_, c) => edgeView(DB_H + r * (DB_N + 1) + c, false, r, c)))}
        {Array.from({ length: (DB_N + 1) * (DB_N + 1) }, (_, k) => (
          <View key={k} pointerEvents="none" style={[styles.dot, { start: (k % (DB_N + 1)) * step, top: Math.floor(k / (DB_N + 1)) * step }]} />
        ))}
      </View>
      {state.winner ? (
        <ResultBanner outcome={outcomeFor(state.winner, me)} partnerName={partnerName} readOnly={readOnly} onRematch={() => apply((x) => dbRematch(x))} />
      ) : (
        <Hint>{myTurn && state.last >= 0 && state.edges[state.last] === myCh ? t.again : t.hint}</Hint>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  board: { alignSelf: 'center' },
  box: { position: 'absolute', padding: 3, borderRadius: radius.sm },
  almost: { backgroundColor: 'rgba(255,200,97,0.12)' },
  fill: { flex: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center', opacity: 0.85 },
  heart: { fontSize: 20, lineHeight: 26, color: 'rgba(255,255,255,0.85)' },
  edge: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.text },
});
