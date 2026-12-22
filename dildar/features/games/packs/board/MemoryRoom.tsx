import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { newSeed } from '../../packKit';
import { usePackText } from '../../packText';
import { Segmented } from '../../ui/Segmented';
import type { RoomProps } from '../../rooms/types';
import { outcomeFor } from './boardKit';
import { MM_LEVELS, mmDeck, mmFlip, mmRematch, mmResolve, mmStart, type MemoryState, type MmLevel } from './memoryLogic';
import { Hint, MINE, PlayerStrip, ResultBanner, THEIRS, TurnLine, useBoardWidth } from './ui';

const GAP = 8;

function Card({ up, emoji, size, color, disabled, onPress, label }: { up: boolean; emoji: string; size: number; color: string | null; disabled: boolean; onPress: () => void; label: string }) {
  const p = useSharedValue(up ? 1 : 0);
  useEffect(() => {
    p.value = withSpring(up ? 1 : 0, { damping: 14, stiffness: 160 });
  }, [up, p]);
  const wrap = useAnimatedStyle(() => ({ transform: [{ perspective: 700 }, { rotateY: `${p.value * 180}deg` }] }));
  return (
    <Pressable disabled={disabled} onPress={onPress} accessibilityLabel={label} style={{ width: size, height: size * 1.1 }}>
      <Animated.View style={[styles.flip, wrap]}>
        <View style={[styles.face, styles.back]}><Txt style={styles.q}>?</Txt></View>
        <View style={[styles.face, styles.front, color ? { borderColor: color, borderWidth: 2, backgroundColor: 'rgba(255,255,255,0.12)' } : null]}>
          <Txt style={[styles.emoji, { fontSize: size * 0.5, lineHeight: size * 0.62 }]}>{emoji}</Txt>
        </View>
      </Animated.View>
    </Pressable>
  );
}

export function MemoryRoom({ state, apply, me, partnerId, partnerName, readOnly }: RoomProps<MemoryState>) {
  const t = usePackText({
    ckb: {
      setup: 'قەبارەی یاری هەڵبژێرە', easy: 'ئاسان ٤×٤', medium: 'ناوەند ٤×٥', hard: 'قورس ٥×٦', start: 'دەستپێبکە',
      hint: 'دوو کارت بکەرەوە؛ ئەگەر وەک یەک بوون، نۆرەیەکی تر وەردەگریت', pairs: 'جووت',
    },
    en: {
      setup: 'Pick a board size', easy: 'Easy 4×4', medium: 'Medium 4×5', hard: 'Hard 5×6', start: 'Start',
      hint: 'Flip two cards — a match earns another turn', pairs: 'pairs',
    },
  });
  const W = useBoardWidth(420);
  const [level, setLevel] = useState<MmLevel>('easy');
  const play = state.phase === 'play';
  const lv = MM_LEVELS[play ? state.level : level];
  const deck = useMemo(() => (play ? mmDeck(state.seed, state.level) : []), [play, state.seed, state.level]);
  const size = Math.floor((W - GAP * (lv.cols - 1)) / lv.cols);
  const myTurn = play && state.turn === me && !state.winner && !readOnly;
  const resolving = useRef(false);

  // Whoever flipped the second card judges the pair after a beat; the partner's phone is a slower backup.
  useEffect(() => {
    if (!play || readOnly || state.flipped.length !== 2) return;
    const delay = state.turn === me ? 1100 : 3200;
    const id = setTimeout(() => {
      if (resolving.current) return;
      resolving.current = true;
      apply((x) => mmResolve(x)).finally(() => {
        resolving.current = false;
      });
    }, delay);
    return () => clearTimeout(id);
  }, [play, readOnly, state.flipped, state.turn, me, apply]);

  // haptic feedback when a pair is claimed
  const owned = state.owner.split('').filter((c) => c !== '0').length;
  const prevOwned = useRef(owned);
  useEffect(() => {
    if (owned > prevOwned.current) haptic.success();
    prevOwned.current = owned;
  }, [owned]);

  const myCh = state.players.a === me ? '1' : '2';
  const flip = (i: number) => {
    if (!myTurn || state.flipped.length >= 2) return;
    haptic.select();
    apply((x) => mmFlip(x, me, i));
  };

  if (!play) {
    return (
      <View style={styles.gap}>
        <PlayerStrip me={me} partnerId={partnerId} partnerName={partnerName} points={state.scores} wins={state.wins} turn={null} />
        <Txt variant="heading" center>{t.setup}</Txt>
        <Segmented value={level} disabled={readOnly} onChange={setLevel} options={[{ value: 'easy', label: t.easy }, { value: 'medium', label: t.medium }, { value: 'hard', label: t.hard }]} />
        {!readOnly && <Button title={t.start} onPress={() => { const seed = newSeed(); apply((x) => mmStart(x, level, seed)); }} />}
      </View>
    );
  }

  return (
    <View style={styles.gap}>
      <PlayerStrip me={me} partnerId={partnerId} partnerName={partnerName} points={state.scores} wins={state.wins} turn={state.winner ? null : state.turn} pointsLabel={t.pairs} />
      <TurnLine turn={state.turn} me={me} partnerName={partnerName} over={!!state.winner} />
      <View style={[styles.grid, { width: W }]}>
        {deck.map((emoji, i) => {
          const o = state.owner[i];
          const up = o !== '0' || state.flipped.includes(i);
          return (
            <Card
              key={`${state.round}:${i}`}
              up={up}
              emoji={emoji}
              size={size}
              color={o === '0' ? null : o === myCh ? MINE : THEIRS}
              disabled={!myTurn || up || state.flipped.length >= 2}
              onPress={() => flip(i)}
              label={`${i + 1}`}
            />
          );
        })}
      </View>
      {state.winner ? (
        <ResultBanner outcome={outcomeFor(state.winner, me)} partnerName={partnerName} readOnly={readOnly} onRematch={() => { const seed = newSeed(); apply((x) => mmRematch(x, x.level, seed)); }} />
      ) : (
        <Hint>{t.hint}</Hint>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  grid: { alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: GAP, justifyContent: 'center' },
  flip: { flex: 1 },
  face: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backfaceVisibility: 'hidden', borderWidth: 1, borderColor: colors.border },
  back: { backgroundColor: colors.surfaceStrong },
  front: { backgroundColor: colors.surface, transform: [{ rotateY: '180deg' }] },
  q: { fontSize: 22, lineHeight: 30, color: colors.textFaint },
  emoji: { textAlign: 'center' },
});
