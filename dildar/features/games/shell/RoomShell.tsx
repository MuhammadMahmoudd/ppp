/** Pieces of the game room around the game itself: player strip and result view. */
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Glass } from '@/components/Glass';
import { Txt } from '@/components/Txt';
import { colors, radius, space, springs } from '@/lib/theme';
import { fmt, num, useStrings } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useReducedMotion } from '@/lib/settings';
import { haptic } from '@/lib/haptics';
import type { Outcome } from '../stats';

/** Both players: avatar, name, live score and a presence dot. */
export function PlayerStrip({ scores, partnerHere, partnerName, turn }: { scores: Record<string, number>; partnerHere: boolean; partnerName: string; turn?: string | null }) {
  const s = useStrings();
  const { me, partner, userId } = useSession();
  const pid = partner?.user_id ?? '';
  const Side = ({ uid, profile, name, online, mine }: { uid: string; profile: typeof me; name: string; online: boolean; mine?: boolean }) => (
    <View style={[styles.side, turn === uid && styles.turn]} accessibilityLabel={`${name} ${num(scores[uid] ?? 0)}`}>
      <View>
        <Avatar profile={profile} size={36} />
        <View style={[styles.dot, { backgroundColor: online ? colors.success : colors.textFaint }]} />
      </View>
      <View style={styles.nameCol}>
        <Txt variant="tiny" muted numberOfLines={1}>{name}</Txt>
        <Txt variant="heading" style={styles.score}>{num(scores[uid] ?? 0)}</Txt>
      </View>
    </View>
  );
  return (
    <View style={styles.strip}>
      <Side uid={userId ?? ''} profile={me} name={s.games.room.you} online mine />
      <Txt variant="heading" muted>–</Txt>
      <Side uid={pid} profile={partner} name={partnerName} online={partnerHere} />
    </View>
  );
}

const CONFETTI = ['🎉', '✨', '💖', '🎊', '⭐', '💫', '🎈', '❤️'];

function Piece({ i, reduce }: { i: number; reduce: boolean }) {
  const p = useSharedValue(0);
  useEffect(() => {
    if (!reduce) p.value = withDelay(i * 90, withTiming(1, { duration: 1800, easing: Easing.out(Easing.cubic) }));
  }, [p, i, reduce]);
  const dir = i % 2 === 0 ? 1 : -1;
  const style = useAnimatedStyle(() => ({
    opacity: p.value === 0 ? 0 : 1 - p.value,
    transform: [{ translateX: dir * (20 + i * 14) * p.value }, { translateY: -90 * p.value + 60 * p.value * p.value }, { scale: 0.6 + 0.6 * (1 - p.value) }],
  }));
  if (reduce) return null;
  return <Animated.View pointerEvents="none" style={[styles.piece, style]}><Txt style={styles.pieceEmoji}>{CONFETTI[i % CONFETTI.length]}</Txt></Animated.View>;
}

/** Winner / draw, final scores, rematch. */
export function ResultView({
  outcome, decisive, meScore, themScore, partnerName, busy, onRematch, onBack,
}: {
  outcome: Outcome;
  /** false when the game has no winner rule and nobody scored: show a neutral "game over" */
  decisive: boolean;
  meScore: number;
  themScore: number;
  partnerName: string;
  busy: boolean;
  onRematch: () => void;
  onBack: () => void;
}) {
  const s = useStrings();
  const reduce = useReducedMotion();
  const pop = useSharedValue(reduce ? 1 : 0.4);
  useEffect(() => {
    if (outcome === 'win') haptic.success();
    pop.value = reduce ? 1 : withSequence(withSpring(1.15, springs.bouncy), withSpring(1, springs.soft));
  }, [outcome, pop, reduce]);
  const trophy = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const title = !decisive ? s.games.room.over : outcome === 'win' ? s.games.room.youWon : outcome === 'loss' ? fmt(s.games.room.theyWon, { name: partnerName }) : s.games.room.draw;
  const emoji = !decisive ? '🎲' : outcome === 'win' ? '🏆' : outcome === 'loss' ? '🥈' : '🤝';
  return (
    <Glass style={styles.result}>
      <View style={styles.celebrate}>
        {outcome === 'win' && decisive ? CONFETTI.map((_, i) => <Piece key={i} i={i} reduce={reduce} />) : null}
        <Animated.View style={trophy}><Txt style={styles.trophy}>{emoji}</Txt></Animated.View>
      </View>
      <Txt variant="title" center>{title}</Txt>
      <Txt variant="tiny" muted center>{s.games.room.finalScore}</Txt>
      <View style={styles.finalRow}>
        <View style={styles.finalSide}>
          <Txt variant="tiny" muted>{s.games.room.you}</Txt>
          <Txt variant="hero" color={outcome === 'win' && decisive ? colors.success : colors.text}>{num(meScore)}</Txt>
        </View>
        <Txt variant="title" muted>–</Txt>
        <View style={styles.finalSide}>
          <Txt variant="tiny" muted numberOfLines={1}>{partnerName}</Txt>
          <Txt variant="hero" color={outcome === 'loss' && decisive ? colors.success : colors.text}>{num(themScore)}</Txt>
        </View>
      </View>
      <Button title={s.games.room.rematch} onPress={onRematch} loading={busy} disabled={busy} />
      <Button title={s.games.room.backToGames} variant="ghost" small onPress={onBack} disabled={busy} />
    </Glass>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.sm },
  side: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.xs, paddingEnd: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: 'transparent' },
  turn: { borderColor: colors.accent, backgroundColor: 'rgba(255,77,109,0.12)' },
  nameCol: { flexShrink: 1 },
  score: { lineHeight: 24 },
  dot: { position: 'absolute', end: -1, bottom: -1, width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.bg },
  result: { gap: space.md, alignItems: 'stretch' },
  celebrate: { height: 96, alignItems: 'center', justifyContent: 'center' },
  trophy: { fontSize: 64, lineHeight: 80 },
  piece: { position: 'absolute' },
  pieceEmoji: { fontSize: 24, lineHeight: 32 },
  finalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xl },
  finalSide: { alignItems: 'center', minWidth: 80 },
});
