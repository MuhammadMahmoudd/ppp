import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useFrame } from '@/components/AppFrame';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { Button } from '@/components/Button';
import { Txt } from '@/components/Txt';
import { colors, radius, space } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { tpl, usePackText } from '../../packText';
import type { Outcome } from './boardKit';

/** Viewer-relative colours: me = rose, partner = ice. */
export const MINE = colors.rose;
export const THEIRS = colors.ice;

export function useBoardText() {
  return usePackText({
    ckb: {
      you: 'تۆ', yourTurn: 'نۆرەی تۆیە', theirTurn: 'نۆرەی {name}', win: 'تۆ بردتەوە! 🏆', lose: '{name} بردیەوە', draw: 'یەکسان بوون 🤝',
      rematch: 'دووبارە یاری بکەین', waiting: 'چاوەڕێی {name}…', wins: 'بردنەوە',
    },
    en: {
      you: 'You', yourTurn: 'Your turn', theirTurn: "{name}'s turn", win: 'You won! 🏆', lose: '{name} won', draw: "It's a draw 🤝",
      rematch: 'Play again', waiting: 'Waiting for {name}…', wins: 'wins',
    },
  });
}

/** Available width for a board: screen minus the room padding, capped for desktop. */
export function useBoardWidth(max = 420): number {
  const { width } = useFrame();
  return Math.max(240, Math.min(width - space.lg * 2, max));
}

export function PlayerStrip({ me, partnerId, partnerName, points, wins, turn, pointsLabel }: {
  me: string; partnerId: string; partnerName: string; points: Record<string, number>; wins?: Record<string, number>; turn: string | null; pointsLabel?: string;
}) {
  const t = useBoardText();
  const chip = (uid: string, name: string, color: string) => (
    <View style={[styles.chip, turn === uid && { borderColor: color, backgroundColor: 'rgba(255,255,255,0.08)' }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <View style={styles.flex}>
        <Txt variant="small" numberOfLines={1}>{name}</Txt>
        {wins ? <Txt variant="tiny" muted>🏆 {wins[uid] ?? 0}</Txt> : null}
      </View>
      <Txt variant="heading" color={color}>{points[uid] ?? 0}</Txt>
    </View>
  );
  return (
    <View style={styles.strip} accessibilityLabel={pointsLabel}>
      {chip(me, t.you, MINE)}
      {chip(partnerId, partnerName, THEIRS)}
    </View>
  );
}

export function TurnLine({ turn, me, partnerName, over }: { turn: string; me: string; partnerName: string; over?: boolean }) {
  const t = useBoardText();
  if (over) return null;
  const mine = turn === me;
  return (
    <View style={[styles.pill, mine && styles.pillMine]}>
      <Txt variant="small" center>{mine ? t.yourTurn : tpl(t.theirTurn, { name: partnerName })}</Txt>
    </View>
  );
}

export function ResultBanner({ outcome, partnerName, readOnly, onRematch, children }: {
  outcome: Outcome; partnerName: string; readOnly: boolean; onRematch?: () => void; children?: React.ReactNode;
}) {
  const t = useBoardText();
  const shown = React.useRef(false);
  React.useEffect(() => {
    if (!outcome || shown.current) return;
    shown.current = true;
    if (outcome === 'win') haptic.success();
    else if (outcome === 'lose') haptic.warning();
    else haptic.tap();
  }, [outcome]);
  if (!outcome) return null;
  const text = outcome === 'win' ? t.win : outcome === 'draw' ? t.draw : tpl(t.lose, { name: partnerName });
  return (
    <Animated.View entering={ZoomIn.springify()} style={styles.result}>
      <Txt variant="title" center color={outcome === 'win' ? colors.rose : colors.text}>{text}</Txt>
      {children}
      {!readOnly && onRematch ? <Button title={t.rematch} onPress={onRematch} /> : null}
    </Animated.View>
  );
}

export function Hint({ children }: { children: string }) {
  return (
    <Animated.View entering={FadeIn}>
      <Txt variant="small" muted center>{children}</Txt>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  strip: { flexDirection: 'row', gap: space.sm },
  chip: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.lg, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: colors.surface },
  dot: { width: 12, height: 12, borderRadius: 6 },
  pill: { alignSelf: 'center', paddingHorizontal: space.lg, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.surface },
  pillMine: { backgroundColor: colors.accent },
  result: { gap: space.md, alignItems: 'stretch' },
});
