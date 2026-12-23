/** Pieces of the game room around the game itself: player strip and result view. */
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Txt } from '@/components/Txt';
import { colors, radius, space, springs } from '@/lib/theme';
import { fmt, num, useStrings } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useReducedMotion } from '@/lib/settings';
import { haptic } from '@/lib/haptics';
import { useStore, type Store } from '@/lib/store';
import type { Outcome } from '../stats';
import type { RoomUi } from './roomUi';

/**
 * The one score strip of every game: both players, live points, and whose turn
 * it is in the middle. Rooms feed it through useRoomStrip.
 */
export function PlayerStrip({ ui, scores, partnerHere, partnerName, syncing }: {
  ui: Store<RoomUi>; scores: Record<string, number>; partnerHere: boolean; partnerName: string; syncing: boolean;
}) {
  const s = useStrings();
  const { me, partner, userId } = useSession();
  const strip = useStore(ui, (u) => u.strip);
  const pid = partner?.user_id ?? '';
  const points = strip?.points ?? scores;
  const turn = strip?.turn ?? null;
  const side = (uid: string, profile: typeof me, name: string, online: boolean, end?: boolean) => {
    const wins = strip?.wins?.[uid] ?? 0;
    return (
      <View style={[styles.side, end && styles.sideEnd, turn === uid && styles.turn]} accessibilityLabel={`${name} ${num(points[uid] ?? 0)}`}>
        <View>
          <Avatar profile={profile} size={30} />
          <View style={[styles.dot, { backgroundColor: online ? colors.success : colors.textFaint }]} />
        </View>
        {strip?.tint?.[uid] ? <View style={[styles.tint, { backgroundColor: strip.tint[uid] }]} /> : null}
        <Txt variant="heading" style={styles.score}>{num(points[uid] ?? 0)}</Txt>
        {wins ? <Txt variant="tiny" muted>🏆{num(wins)}</Txt> : null}
      </View>
    );
  };
  const mine = turn === userId;
  return (
    <View style={styles.strip}>
      {side(userId ?? '', me, s.games.room.you, true)}
      <View style={styles.mid}>
        {turn ? (
          <View style={[styles.pill, mine && styles.pillMine]}>
            <Txt variant="tiny" center numberOfLines={1}>{mine ? s.games.yourTurn : fmt(s.games.theirTurn, { name: partnerName })}</Txt>
          </View>
        ) : null}
        {strip?.label ? <Txt variant="tiny" muted center numberOfLines={1}>{strip.label}</Txt> : null}
        <View style={[styles.sync, syncing && styles.syncOn]} />
      </View>
      {side(pid, partner, partnerName, partnerHere, true)}
    </View>
  );
}

/** Card over the board (result, "finish?"): the game underneath never moves or scrolls. */
export function RoomOverlay({ children, onDismiss }: { children: React.ReactNode; onDismiss?: () => void }) {
  const reduce = useReducedMotion();
  return (
    <View style={styles.overlay}>
      <Animated.View entering={reduce ? undefined : FadeIn.duration(180)} style={StyleSheet.absoluteFill}>
        <Pressable style={styles.dim} onPress={onDismiss} disabled={!onDismiss} accessibilityElementsHidden importantForAccessibility="no" />
      </Animated.View>
      <Animated.View entering={reduce ? undefined : ZoomIn.springify().damping(16)} style={styles.card}>{children}</Animated.View>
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
  outcome, decisive, meScore, themScore, partnerName, busy, notes, onRematch, onBack, onPeek,
}: {
  outcome: Outcome;
  /** false when the game has no winner rule and nobody scored: show a neutral "game over" */
  decisive: boolean;
  meScore: number;
  themScore: number;
  partnerName: string;
  busy: boolean;
  notes?: string[];
  onRematch: () => void;
  onBack: () => void;
  /** hide the card to look at the final board */
  onPeek?: () => void;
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
    <View style={styles.result}>
      <View style={styles.celebrate}>
        {outcome === 'win' && decisive ? CONFETTI.map((_, i) => <Piece key={i} i={i} reduce={reduce} />) : null}
        <Animated.View style={trophy}><Txt style={styles.trophy}>{emoji}</Txt></Animated.View>
      </View>
      <Txt variant="title" center>{title}</Txt>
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
      {notes?.map((n) => <Txt key={n} variant="small" muted center>{n}</Txt>)}
      <Button title={s.games.room.rematch} onPress={onRematch} loading={busy} disabled={busy} />
      <View style={styles.links}>
        {onPeek ? <Button title={s.games.room.peek} variant="glass" small style={styles.link} onPress={onPeek} /> : null}
        <Button title={s.games.room.backToGames} variant="glass" small style={styles.link} onPress={onBack} disabled={busy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, paddingVertical: 6, gap: space.sm },
  side: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: 3, paddingEnd: space.md, minWidth: 84, borderRadius: radius.pill, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: colors.surface },
  sideEnd: { flexDirection: 'row-reverse', paddingEnd: 3, paddingStart: space.md },
  turn: { borderColor: colors.accent, backgroundColor: 'rgba(255,77,109,0.16)' },
  mid: { flex: 1, minHeight: 34, alignItems: 'center', justifyContent: 'center', gap: 1 },
  pill: { paddingHorizontal: space.md, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.surface, maxWidth: '100%' },
  pillMine: { backgroundColor: colors.accent },
  sync: { position: 'absolute', bottom: -3, width: 18, height: 2, borderRadius: 1, backgroundColor: 'transparent' },
  syncOn: { backgroundColor: 'rgba(255,255,255,0.35)' },
  score: { lineHeight: 26 },
  tint: { width: 10, height: 10, borderRadius: 5 },
  dot: { position: 'absolute', end: -1, bottom: -1, width: 11, height: 11, borderRadius: 6, borderWidth: 2, borderColor: colors.bg },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: space.lg, zIndex: 20 },
  dim: { flex: 1, backgroundColor: 'rgba(11,7,9,0.72)' },
  card: { width: '100%', maxWidth: 360, padding: space.lg, borderRadius: radius.xl, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.border },
  result: { gap: space.sm, alignItems: 'stretch' },
  celebrate: { height: 72, alignItems: 'center', justifyContent: 'center' },
  trophy: { fontSize: 52, lineHeight: 68 },
  piece: { position: 'absolute' },
  pieceEmoji: { fontSize: 24, lineHeight: 32 },
  finalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xl },
  finalSide: { alignItems: 'center', minWidth: 80 },
  links: { flexDirection: 'row', gap: space.sm },
  link: { flex: 1 },
});
